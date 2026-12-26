import {
  getHeader,
  getRequestId,
  HttpError,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../../_lib/http';

const FORWARD_REQUEST_HEADERS = [
  'content-type',
  'authorization',
  'cookie',
  'accept',
  'user-agent',
  'x-requested-with',
  'x-neon-client-info',
] as const;

const FORWARD_RESPONSE_HEADERS = [
  'content-type',
  'date',
  'set-auth-jwt',
  'set-auth-token',
  'x-neon-ret-request-id',
] as const;

const CROSS_ORIGIN_APP_ORIGINS = new Set([
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
  'http://localhost:3000',
  'http://localhost:5173',
]);

const UPSTREAM_TIMEOUT_MS = 15_000;
const MAX_AUTH_BODY_BYTES = 256_000;

export interface AuthProxyDeps {
  fetchImpl?: typeof fetch;
  neonAuthUrl?: string;
}

function getUpstreamBaseUrl(override?: string): string {
  const raw = (override ?? process.env.NEON_AUTH_URL ?? '').trim().replace(/\/+$/, '');
  if (!raw || !raw.startsWith('http')) {
    throw new HttpError(500, 'Authentication service is not configured', 'AUTH_NOT_CONFIGURED');
  }
  return raw;
}

const TRUSTED_PROXY_HOSTS = new Set([
  'rupeewise.harshal.pro',
  'rupeewise.app',
  'localhost',
  '127.0.0.1',
]);

function isTrustedProxyHost(hostHeader: string): boolean {
  const hostname = hostHeader.trim().toLowerCase().split(':')[0] ?? '';
  if (!hostname || hostname.includes('/') || hostname.includes('@') || hostname.includes('\\')) {
    return false;
  }
  if (TRUSTED_PROXY_HOSTS.has(hostname) || hostname.endsWith('.vercel.app')) {
    return true;
  }
  const extra = (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  for (const origin of extra) {
    try {
      if (new URL(origin).hostname.toLowerCase() === hostname) return true;
    } catch {
      // ignore malformed env entry
    }
  }
  return false;
}

function getProxyOrigin(req: ApiRequest): string {
  const forwardedProto = getHeader(req, 'x-forwarded-proto')?.split(',')[0]?.trim();
  const forwardedHost = getHeader(req, 'x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || getHeader(req, 'host')?.trim();
  if (host && isTrustedProxyHost(host)) {
    const isLocal = host.startsWith('localhost') || host.startsWith('127.');
    const proto = forwardedProto === 'http' || forwardedProto === 'https'
      ? forwardedProto
      : isLocal
        ? 'http'
        : 'https';
    return `${proto}://${host}`;
  }
  const rawUrl = (req as { url?: string }).url;
  if (rawUrl && /^https?:\/\//i.test(rawUrl)) {
    const parsed = new URL(rawUrl);
    if (isTrustedProxyHost(parsed.host)) return parsed.origin;
  }
  return 'https://rupeewise.harshal.pro';
}

function getEffectiveOrigin(req: ApiRequest, proxyOrigin: string): string {
  const origin = getHeader(req, 'origin')?.trim();
  if (origin) return origin;
  const referer = getHeader(req, 'referer')?.trim();
  if (referer) {
    try {
      return new URL(referer).origin;
    } catch {
      // Ignore malformed Referer header.
    }
  }
  return proxyOrigin;
}

function extractAuthSubpath(req: ApiRequest): { subpath: string; search: string } {
  const rawUrl = (req as { url?: string }).url ?? '/api/auth';
  const parsed = new URL(rawUrl, 'https://localhost');
  const pathname = parsed.pathname;

  if (!pathname.startsWith('/api/auth')) {
    throw new HttpError(400, 'Invalid auth proxy path', 'INVALID_AUTH_PATH');
  }

  const rawSub = pathname.slice('/api/auth'.length).replace(/^\/+/, '');
  let decoded = rawSub;
  try {
    decoded = decodeURIComponent(rawSub);
  } catch {
    throw new HttpError(400, 'Malformed auth proxy path', 'INVALID_AUTH_PATH');
  }

  if (!rawSub || decoded.includes('..') || rawSub.includes('\\') || decoded.includes('\\')) {
    throw new HttpError(400, 'Invalid auth proxy path', 'INVALID_AUTH_PATH');
  }

  return { subpath: rawSub, search: parsed.search };
}

async function readRawBody(req: ApiRequest): Promise<string | undefined> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return undefined;

  const r = req as unknown as {
    body?: unknown;
    text?: () => Promise<string>;
    [Symbol.asyncIterator]?: () => AsyncIterator<Buffer | string>;
  };

  if (typeof r.body === 'string') return r.body;
  if (Buffer.isBuffer(r.body)) return r.body.toString('utf8');
  if (r.body && typeof r.body === 'object') return JSON.stringify(r.body);
  if (typeof r.text === 'function') return r.text();

  if (typeof r[Symbol.asyncIterator] === 'function') {
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of r as AsyncIterable<Buffer | string>) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > MAX_AUTH_BODY_BYTES) {
        throw new HttpError(413, 'Request body too large', 'PAYLOAD_TOO_LARGE');
      }
      chunks.push(buf);
    }
    return chunks.length > 0 ? Buffer.concat(chunks).toString('utf8') : undefined;
  }

  return undefined;
}

/**
 * Rewrite an upstream Neon Auth Set-Cookie header so it binds cleanly as a
 * first-party cookie on the proxy origin (strips Domain= and Partitioned).
 */
export function rewriteSetCookie(cookieHeader: string, isCrossOriginApp: boolean): string {
  const parts = cookieHeader.split(';').map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) return cookieHeader;

  const [nameValue, ...attrs] = parts;
  const kept: string[] = [nameValue];
  let hasSecure = false;
  let hasSameSite = false;

  for (const attr of attrs) {
    const lower = attr.toLowerCase();
    if (lower.startsWith('domain=')) continue;
    if (lower === 'partitioned') continue;
    if (lower === 'secure') {
      hasSecure = true;
      kept.push('Secure');
      continue;
    }
    if (lower.startsWith('samesite=')) {
      hasSameSite = true;
      kept.push(isCrossOriginApp ? 'SameSite=None' : 'SameSite=Lax');
      continue;
    }
    kept.push(attr);
  }

  if (!hasSecure) kept.push('Secure');
  if (!hasSameSite) kept.push(isCrossOriginApp ? 'SameSite=None' : 'SameSite=Lax');
  return kept.join('; ');
}

function rewriteUpstreamUrl(value: string, upstreamBase: string, proxyBase: string): string {
  if (value.startsWith(upstreamBase)) {
    return `${proxyBase}${value.slice(upstreamBase.length)}`;
  }
  return value;
}

function readSetCookies(headers: Headers): string[] {
  const withGetSetCookie = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof withGetSetCookie.getSetCookie === 'function') {
    return withGetSetCookie.getSetCookie();
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

/**
 * Same-origin reverse proxy for Neon Auth (Managed Better Auth).
 * Eliminates client-side DNS failures on networks that fail to resolve
 * *.aws.neon.tech (e.g. Jio) and keeps auth cookies first-party.
 */
export async function handleAuthProxy(
  req: ApiRequest,
  res: ApiResponse,
  deps: AuthProxyDeps = {}
): Promise<void> {
  const requestId = getRequestId(req, res);
  try {
    const upstreamBase = getUpstreamBaseUrl(deps.neonAuthUrl);
    const { subpath, search } = extractAuthSubpath(req);
    const proxyOrigin = getProxyOrigin(req);
    const proxyBase = `${proxyOrigin}/api/auth`;
    const effectiveOrigin = getEffectiveOrigin(req, proxyOrigin);
    const isCrossOriginApp = CROSS_ORIGIN_APP_ORIGINS.has(effectiveOrigin);

    const method = (req.method ?? 'GET').toUpperCase();
    const headers = new Headers();
    for (const name of FORWARD_REQUEST_HEADERS) {
      const value = getHeader(req, name);
      if (value) headers.set(name, value);
    }
    headers.set('Origin', effectiveOrigin);
    headers.set('x-neon-auth-middleware', 'true');

    const body = await readRawBody(req);
    if (body !== undefined && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }

    const fetchFn = deps.fetchImpl ?? fetch;
    const upstreamUrl = `${upstreamBase}/${subpath}${search}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    let upstreamRes: Response;
    try {
      upstreamRes = await fetchFn(upstreamUrl, {
        method,
        headers,
        body,
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch {
      throw new HttpError(
        502,
        'Unable to reach the authentication service. Please try again shortly.',
        'AUTH_UPSTREAM_ERROR'
      );
    } finally {
      clearTimeout(timeout);
    }

    res.statusCode = upstreamRes.status;
    res.setHeader('Cache-Control', 'no-store');

    for (const name of FORWARD_RESPONSE_HEADERS) {
      const value = upstreamRes.headers.get(name);
      if (value) res.setHeader(name, value);
    }

    const location = upstreamRes.headers.get('location');
    if (location) {
      // Preserve Neon Auth broker redirects (e.g. /auth/oauth/callback/google) so
      // __Secure-neon-auth.state stays bound to the domain Google redirects back to.
      const keepDirect =
        subpath.startsWith('sign-in/social') ||
        location.includes('/oauth/') ||
        location.includes('/sign-in/social/init');
      res.setHeader(
        'Location',
        keepDirect ? location : rewriteUpstreamUrl(location, upstreamBase, proxyBase)
      );
    }

    const rewrittenCookies = readSetCookies(upstreamRes.headers).map((cookie) =>
      rewriteSetCookie(cookie, isCrossOriginApp)
    );
    if (rewrittenCookies.length > 0) {
      res.setHeader('Set-Cookie', rewrittenCookies);
    }

    if (upstreamRes.status === 204 || upstreamRes.status === 304 || method === 'HEAD') {
      res.end();
      return;
    }

    const buf = Buffer.from(await upstreamRes.arrayBuffer());
    res.end(buf);
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(res, error.status, {
        error: error.code,
        code: error.code,
        message: error.message,
        requestId,
      });
      return;
    }
    sendJson(res, 500, {
      error: 'INTERNAL_ERROR',
      code: 'INTERNAL_ERROR',
      message: 'Authentication request failed.',
      requestId,
    });
  }
}

export default function authProxy(req: ApiRequest, res: ApiResponse): Promise<void> {
  return handleAuthProxy(req, res);
}