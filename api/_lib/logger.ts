import { randomUUID } from 'node:crypto';

const SAFE_REQUEST_ID_RE = /^[a-zA-Z0-9._-]{8,64}$/;
const SECRET_VALUE_RE = /(?:Bearer\s+\S+|gsk_[A-Za-z0-9_-]+|AIza[0-9A-Za-z_-]+|sk-[A-Za-z0-9_-]+|postgres(?:ql)?:\/\/[^\s"']+)/gi;

export type LogLevel = 'info' | 'warn' | 'error';

function readHeaderValue(req: { headers?: unknown }, name: string): string | undefined {
  const headers = req.headers;
  if (!headers || typeof headers !== 'object') return undefined;
  const h = headers as Record<string, unknown> & { get?: (key: string) => string | null };
  if (typeof h.get === 'function') return h.get(name) ?? undefined;
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(h)) {
    if (k.toLowerCase() !== target) continue;
    if (Array.isArray(v)) return typeof v[0] === 'string' ? v[0] : undefined;
    return typeof v === 'string' ? v : undefined;
  }
  return undefined;
}

/** Validate an incoming x-request-id or mint a fresh UUIDv4 trace id. */
export function resolveRequestId(req: { headers?: unknown }): string {
  const raw = readHeaderValue(req, 'x-request-id')?.trim();
  if (raw && SAFE_REQUEST_ID_RE.test(raw)) return raw;
  return randomUUID();
}

/** Redact bearer tokens, API keys, and DB URLs before emitting log lines. */
export function sanitizeLogString(input: string): string {
  return input.replace(SECRET_VALUE_RE, '[REDACTED]').slice(0, 500);
}

export function sanitizeError(err: unknown): { name: string; message: string } {
  if (err instanceof Error) {
    return {
      name: err.name || 'Error',
      message: sanitizeLogString(err.message || 'Unknown error'),
    };
  }
  return { name: 'UnknownError', message: sanitizeLogString(String(err)) };
}

export function logStructured(
  level: LogLevel,
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const safeMeta: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v === undefined) continue;
    if (typeof v === 'string') safeMeta[k] = sanitizeLogString(v);
    else if (v instanceof Error) safeMeta[k] = sanitizeError(v);
    else safeMeta[k] = v;
  }
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...safeMeta,
  });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.info(line);
}
