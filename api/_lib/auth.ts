import { timingSafeEqual } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { getHeader, HttpError, requireMethod, type ApiRequest } from './http';

export type AuthRequest = ApiRequest;

export interface AuthUser {
  userId: string;
  email?: string;
}

export interface AuthOptions {
  /** Injected JWKS resolver or local key set (tests / custom deployments). */
  jwks?: JWTVerifyGetKey;
  /** Override JWKS endpoint instead of deriving from NEON_AUTH_URL. */
  jwksUrl?: string | URL;
  /** Expected JWT issuer; defaults to NEON_AUTH_ISSUER or NEON_AUTH_URL. */
  issuer?: string;
  clockToleranceSec?: number;
}

const remoteJwksCache = new Map<string, JWTVerifyGetKey>();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeIssuer(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

export function extractBearerToken(req: AuthRequest): string | null {
  const raw = getHeader(req, 'authorization');
  if (!raw) return null;
  const match = /^Bearer\s+(.+)$/i.exec(raw.trim());
  const token = match?.[1]?.trim();
  return token ? token : null;
}

function resolveJwks(options?: AuthOptions): JWTVerifyGetKey {
  if (options?.jwks) return options.jwks;

  const envUrl = process.env.NEON_AUTH_URL?.trim();
  const url = options?.jwksUrl
    ? String(options.jwksUrl)
    : envUrl
      ? `${envUrl.replace(/\/+$/, '')}/.well-known/jwks.json`
      : '';
  if (!url) {
    throw new HttpError(500, 'Authentication is not configured', 'AUTH_NOT_CONFIGURED');
  }

  let cached = remoteJwksCache.get(url);
  if (!cached) {
    cached = createRemoteJWKSet(new URL(url));
    remoteJwksCache.set(url, cached);
  }
  return cached;
}

function resolveAllowedIssuers(options?: AuthOptions): Set<string> {
  if (options?.issuer) {
    return new Set([normalizeIssuer(options.issuer)]);
  }
  const allowed = new Set<string>();
  const envIssuer = process.env.NEON_AUTH_ISSUER?.trim();
  const envUrl = process.env.NEON_AUTH_URL?.trim();
  if (envIssuer) allowed.add(normalizeIssuer(envIssuer));
  if (envUrl) {
    allowed.add(normalizeIssuer(envUrl));
    try {
      allowed.add(normalizeIssuer(new URL(envUrl).origin));
    } catch {
      // Ignore malformed URL.
    }
  }
  if (allowed.size === 0) {
    throw new HttpError(500, 'Authentication is not configured', 'AUTH_NOT_CONFIGURED');
  }
  return allowed;
}

/**
 * Verify a Neon Auth EdDSA (Ed25519) JWT from the Authorization: Bearer header.
 * Returns null for missing/invalid tokens; throws HttpError(500) if the server
 * has no JWKS/issuer configuration (fails closed rather than trusting tokens).
 */
export async function verifyAuth(
  req: AuthRequest,
  options?: AuthOptions
): Promise<AuthUser | null> {
  const token = extractBearerToken(req);
  if (!token) return null;

  const key = resolveJwks(options);
  const allowedIssuers = resolveAllowedIssuers(options);

  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['EdDSA'],
      clockTolerance: options?.clockToleranceSec ?? 5,
    });

    if (typeof payload.exp !== 'number') return null;
    if (typeof payload.iss !== 'string') return null;
    if (!allowedIssuers.has(normalizeIssuer(payload.iss))) return null;
    if (typeof payload.sub !== 'string' || !UUID_RE.test(payload.sub)) return null;

    const email = typeof payload.email === 'string' && payload.email ? payload.email : undefined;
    return email ? { userId: payload.sub, email } : { userId: payload.sub };
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: AuthRequest,
  options?: AuthOptions
): Promise<AuthUser> {
  const user = await verifyAuth(req, options);
  if (!user) {
    throw new HttpError(401, 'Authentication required', 'UNAUTHORIZED');
  }
  return user;
}

/**
 * Constant-time CRON_SECRET bearer guard shared across scheduled endpoints.
 * Fails closed with 503 if CRON_SECRET is unset and 401 on mismatch.
 */
export function requireCronAuth(req: AuthRequest): void {
  requireMethod(req, 'GET');
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    throw new HttpError(503, 'Cron secret is not configured', 'CRON_NOT_CONFIGURED');
  }
  const auth = getHeader(req, 'authorization')?.trim() ?? '';
  const expected = `Bearer ${secret}`;
  const actualBuf = Buffer.from(auth, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (
    actualBuf.length !== expectedBuf.length ||
    !timingSafeEqual(actualBuf, expectedBuf)
  ) {
    throw new HttpError(401, 'Unauthorized', 'UNAUTHORIZED');
  }
}
