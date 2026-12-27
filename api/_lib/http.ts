import type { ZodType } from 'zod';
import { logStructured, resolveRequestId } from './logger';
import { reportTelemetry } from './telemetry';

export interface VercelLikeRequest {
  method?: string;
  headers?: Record<string, string | string[] | undefined> | Headers;
  body?: unknown;
  text?: () => Promise<string>;
  json?: () => Promise<unknown>;
  [Symbol.asyncIterator]?: () => AsyncIterator<Buffer | string>;
}

export interface VercelLikeResponse {
  statusCode: number;
  headersSent?: boolean;
  writableEnded?: boolean;
  setHeader(name: string, value: string | number | readonly string[]): unknown;
  getHeader?(name: string): string | number | string[] | undefined;
  end(chunk?: string | Buffer): void;
}

export type ApiRequest = VercelLikeRequest | Request;
export type ApiResponse = VercelLikeResponse;

const MAX_BODY_BYTES = 4_500_000;
const RESPONSE_SENT = Symbol('rupeewise.responseSent');
const CACHE_CONTROL = Symbol('rupeewise.cacheControl');
const REQUEST_ID = Symbol('rupeewise.requestId');

export function getRequestId(req: ApiRequest, res?: ApiResponse): string {
  const r = req as unknown as Record<PropertyKey, unknown>;
  if (typeof r[REQUEST_ID] === 'string') return r[REQUEST_ID] as string;
  const id = resolveRequestId(req as { headers?: unknown });
  r[REQUEST_ID] = id;
  if (res) res.setHeader('X-Request-Id', id);
  return id;
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://localhost',
  'capacitor://localhost',
  'http://localhost',
  'http://localhost:3000',
  'http://localhost:5173',
];

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, message: string, code = 'HTTP_ERROR', details?: unknown) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Read a header from Node/IncomingMessage or Fetch Request style objects. */
export function getHeader(req: ApiRequest, name: string): string | undefined {
  const headers = (req as unknown as { headers?: unknown }).headers;
  if (!headers || typeof headers !== 'object') return undefined;

  if (typeof (headers as Headers).get === 'function') {
    const value = (headers as Headers).get(name);
    return value ?? undefined;
  }

  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
    if (key.toLowerCase() !== target) continue;
    if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : undefined;
    return typeof value === 'string' ? value : undefined;
  }
  return undefined;
}

function isResponseSent(res: ApiResponse): boolean {
  const r = res as unknown as Record<PropertyKey, unknown>;
  return Boolean(r[RESPONSE_SENT] || r.writableEnded || r.headersSent);
}

export function sendJson(res: ApiResponse, status: number, body: unknown): void {
  if (isResponseSent(res)) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const preset = (res as unknown as Record<PropertyKey, unknown>)[CACHE_CONTROL];
  const cacheControl = typeof preset === 'string' ? preset : 'no-store';
  res.setHeader('Cache-Control', cacheControl);
  res.end(body === undefined ? '' : JSON.stringify(body));
  (res as unknown as Record<PropertyKey, unknown>)[RESPONSE_SENT] = true;
}

/** Write a binary response and mark it sent so withHandler will not overwrite statusCode with 204. */
export function sendBinary(
  res: ApiResponse,
  status: number,
  body: Buffer,
  contentType: string,
  headers: Record<string, string> = {}
): void {
  if (isResponseSent(res)) return;
  res.statusCode = status;
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Length', String(body.byteLength));
  for (const [name, value] of Object.entries(headers)) {
    res.setHeader(name, value);
  }
  res.end(body);
  (res as unknown as Record<PropertyKey, unknown>)[RESPONSE_SENT] = true;
}

/** Set a Cache-Control policy that sendJson preserves (e.g. public CDN caching). */
export function setCacheControl(res: ApiResponse, value: string): void {
  res.setHeader('Cache-Control', value);
  (res as unknown as Record<PropertyKey, unknown>)[CACHE_CONTROL] = value;
}

/** Public CDN cache headers for unauthenticated market/MF/news endpoints. */
export function setPublicCache(
  res: ApiResponse,
  maxAgeSeconds: number,
  staleWhileRevalidateSeconds = maxAgeSeconds * 4
): void {
  const maxAge = Math.max(0, Math.floor(maxAgeSeconds));
  const swr = Math.max(0, Math.floor(staleWhileRevalidateSeconds));
  setCacheControl(res, `public, s-maxage=${maxAge}, stale-while-revalidate=${swr}`);
}

/** Read a query parameter from a Vercel (req.query) or Fetch Request (req.url). */
export function getQueryParam(req: ApiRequest, name: string): string | undefined {
  const r = req as unknown as {
    query?: Record<string, unknown>;
    url?: string;
  };
  if (r.query && typeof r.query === 'object') {
    const value = r.query[name];
    if (Array.isArray(value)) {
      if (typeof value[0] === 'string') return value[0];
    } else if (typeof value === 'string') {
      return value;
    } else if (typeof value === 'number') {
      return String(value);
    }
  }
  if (typeof r.url === 'string') {
    try {
      const parsed = new URL(r.url, 'https://localhost');
      return parsed.searchParams.get(name) ?? undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function requireMethod(req: ApiRequest, ...allowed: string[]): string {
  const method = (req.method ?? 'GET').toUpperCase();
  if (!allowed.map((m) => m.toUpperCase()).includes(method)) {
    throw new HttpError(405, 'Method not allowed', 'METHOD_NOT_ALLOWED');
  }
  return method;
}

function allowedOrigins(): Set<string> {
  const fromEnv = (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...fromEnv]);
}

/**
 * Apply an explicit-origin CORS allowlist for the Capacitor shells. Same-origin
 * web requests need no header. Returns true when an OPTIONS preflight was handled.
 */
export function applyCors(req: ApiRequest, res: ApiResponse): boolean {
  const origin = getHeader(req, 'origin');
  if (!origin || !allowedOrigins().has(origin)) return false;

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Vary', 'Origin');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Authorization, Content-Type, Idempotency-Key, x-user-ai-key, X-Neon-Client-Info, X-Requested-With'
  );
  res.setHeader(
    'Access-Control-Expose-Headers',
    'set-auth-jwt, set-auth-token, Idempotency-Replayed, Server-Timing'
  );
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Max-Age', '600');

  if ((req.method ?? '').toUpperCase() === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    (res as unknown as Record<PropertyKey, unknown>)[RESPONSE_SENT] = true;
    return true;
  }
  return false;
}

async function readStream(stream: AsyncIterable<Buffer | string>): Promise<string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request body too large', 'PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Parse and validate a JSON request body with Zod. Supports pre-parsed
 * Vercel req.body, Fetch Request bodies, and raw Node streams.
 */
export async function parseBody<T>(req: ApiRequest, schema: ZodType<T>): Promise<T> {
  const r = req as unknown as {
    body?: unknown;
    text?: () => Promise<string>;
    json?: () => Promise<unknown>;
    [Symbol.asyncIterator]?: unknown;
  };

  let raw: unknown;
  if (Object.prototype.hasOwnProperty.call(r, 'body') && r.body !== undefined) {
    raw = r.body;
  } else if (typeof r.text === 'function') {
    raw = await r.text();
  } else if (typeof r.json === 'function') {
    raw = await r.json();
  } else if (typeof r[Symbol.asyncIterator] === 'function') {
    raw = await readStream(r as unknown as AsyncIterable<Buffer | string>);
  } else {
    throw new HttpError(400, 'Request body is required', 'INVALID_BODY');
  }

  if (Buffer.isBuffer(raw)) {
    if (raw.length > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request body too large', 'PAYLOAD_TOO_LARGE');
    }
    raw = raw.toString('utf8');
  }

  if (typeof raw === 'string') {
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request body too large', 'PAYLOAD_TOO_LARGE');
    }
    if (raw.trim() === '') {
      throw new HttpError(400, 'Request body is required', 'INVALID_BODY');
    }
  }

  let value: unknown;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      throw new HttpError(400, 'Invalid JSON body', 'INVALID_JSON');
    }
  } else if (raw === undefined || raw === null) {
    throw new HttpError(400, 'Request body is required', 'INVALID_BODY');
  } else {
    let serialized: string;
    try {
      serialized = JSON.stringify(raw) ?? '';
    } catch {
      throw new HttpError(400, 'Invalid JSON body', 'INVALID_JSON');
    }
    if (Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request body too large', 'PAYLOAD_TOO_LARGE');
    }
    value = raw;
  }

  const result = schema.safeParse(value);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: issue.path.map(String).join('.'),
      message: issue.message,
      code: issue.code,
    }));
    throw new HttpError(400, 'Validation failed', 'VALIDATION_ERROR', issues);
  }
  return result.data;
}

export type ApiHandler<T = unknown> = (
  req: ApiRequest,
  res: ApiResponse
) => Promise<T | void> | T | void;

/** Wrap a Vercel handler with CORS, trace IDs, error mapping, and safe JSON serialization. */
export function withHandler<T = unknown>(
  handler: ApiHandler<T>
): (req: ApiRequest, res: ApiResponse) => Promise<void> {
  return async function wrappedHandler(req, res) {
    const apiReq = req as unknown as ApiRequest;
    const apiRes = res as unknown as ApiResponse;
    const requestId = getRequestId(apiReq, apiRes);
    const startedAt = Date.now();
    const method = (apiReq.method ?? 'GET').toUpperCase();
    const rawUrl = (apiReq as { url?: string }).url ?? '';
    const pathname = rawUrl ? rawUrl.split('?')[0] : '';

    try {
      if (applyCors(apiReq, apiRes)) return;
      const result = await handler(apiReq, apiRes);
      if (isResponseSent(apiRes)) return;
      if (result !== undefined) {
        sendJson(apiRes, 200, result);
      } else {
        apiRes.statusCode = 204;
        apiRes.end();
        (apiRes as unknown as Record<PropertyKey, unknown>)[RESPONSE_SENT] = true;
      }
    } catch (err) {
      if (isResponseSent(apiRes)) return;
      const durationMs = Date.now() - startedAt;
      if (err instanceof HttpError) {
        if (err.status >= 500) {
          logStructured('error', 'api.http_error', {
            requestId,
            method,
            path: pathname,
            status: err.status,
            code: err.code,
            durationMs,
            error: err.message,
          });
          void reportTelemetry({
            level: 'error',
            event: 'api.http_error',
            requestId,
            path: pathname,
            status: err.status,
            durationMs,
            errorName: err.code,
            message: err.message,
          }).catch(() => undefined);
        }
        sendJson(apiRes, err.status, {
          error: err.message,
          message: err.message,
          code: err.code,
          requestId,
          ...(err.details !== undefined ? { details: err.details } : {}),
        });
        return;
      }
      logStructured('error', 'api.unhandled_error', {
        requestId,
        method,
        path: pathname,
        status: 500,
        code: 'INTERNAL_ERROR',
        durationMs,
        error: err instanceof Error ? err : new Error(String(err)),
      });
      void reportTelemetry({
        level: 'error',
        event: 'api.unhandled_error',
        requestId,
        path: pathname,
        status: 500,
        durationMs,
        errorName: err instanceof Error ? err.name : 'Error',
        message: err instanceof Error ? err.message : String(err),
      }).catch(() => undefined);
      sendJson(apiRes, 500, {
        error: 'Internal server error',
        message: 'Internal server error',
        code: 'INTERNAL_ERROR',
        requestId,
      });
    }
  };
}
