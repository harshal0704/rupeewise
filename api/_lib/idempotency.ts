import { createHash } from 'node:crypto';
import { getDb } from './db';
import { getHeader, HttpError, type ApiRequest, type ApiResponse } from './http';

const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;

interface StoredIdempotencyRow {
  request_hash?: string;
  status?: 'in_progress' | 'completed';
  response_status?: number | null;
  response_body?: unknown;
  expires_at?: string | Date | null;
}

function stableNormalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableNormalize);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const next = (value as Record<string, unknown>)[key];
      if (next !== undefined) out[key] = stableNormalize(next);
    }
    return out;
  }
  return value;
}

/** Deterministic SHA-256 hash over key-sorted JSON payload. */
export function canonicalJsonHash(payload: unknown): string {
  const serialized = JSON.stringify(stableNormalize(payload ?? null));
  return createHash('sha256').update(serialized).digest('hex');
}

/** Extract and validate the optional Idempotency-Key request header. */
export function readIdempotencyKey(req: ApiRequest): string | null {
  const raw = getHeader(req, 'idempotency-key');
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!IDEMPOTENCY_KEY_RE.test(trimmed)) {
    throw new HttpError(
      400,
      'Idempotency-Key must be 8-128 chars of [A-Za-z0-9._:-]',
      'INVALID_IDEMPOTENCY_KEY'
    );
  }
  return trimmed;
}

export interface IdempotencyOptions {
  userId: string;
  endpoint: string;
  payload: unknown;
  ttlSeconds?: number;
}

/**
 * Wrap a financial write handler with atomic Postgres-backed idempotency.
 * If no `Idempotency-Key` header is present, executes directly for backwards compatibility.
 */
export async function withIdempotency<T>(
  req: ApiRequest,
  res: ApiResponse,
  options: IdempotencyOptions,
  execute: () => Promise<{ status?: number; body: T }>
): Promise<T> {
  const key = readIdempotencyKey(req);
  if (!key) {
    const out = await execute();
    if (out.status && out.status !== 200) {
      res.statusCode = out.status;
    }
    return out.body;
  }

  const sql = getDb();
  const requestHash = canonicalJsonHash(options.payload);
  const ttlSeconds = Math.max(60, Math.min(7 * 86_400, Math.floor(options.ttlSeconds ?? 86_400)));

  const attemptClaim = async (): Promise<boolean> => {
    const claimed = (await sql`
      insert into public.idempotency_keys (
        user_id, endpoint, idempotency_key, request_hash, status, expires_at
      )
      values (
        ${options.userId},
        ${options.endpoint},
        ${key},
        ${requestHash},
        'in_progress',
        now() + make_interval(secs => ${ttlSeconds})
      )
      on conflict (user_id, endpoint, idempotency_key) do nothing
      returning idempotency_key
    `) as Array<{ idempotency_key?: string }>;
    return claimed.length > 0;
  };

  let claimed = await attemptClaim();
  if (!claimed) {
    const existingRows = (await sql`
      select request_hash, status, response_status, response_body, expires_at
      from public.idempotency_keys
      where user_id = ${options.userId}
        and endpoint = ${options.endpoint}
        and idempotency_key = ${key}
      limit 1
    `) as StoredIdempotencyRow[];
    let existing = existingRows[0];

    if (existing?.expires_at && new Date(existing.expires_at).getTime() <= Date.now()) {
      await sql`
        delete from public.idempotency_keys
        where user_id = ${options.userId}
          and endpoint = ${options.endpoint}
          and idempotency_key = ${key}
      `;
      claimed = await attemptClaim();
      if (!claimed) {
        // Re-read the newly claimed row in case a concurrent request won the race.
        const refreshed = (await sql`
          select request_hash, status, response_status, response_body, expires_at
          from public.idempotency_keys
          where user_id = ${options.userId}
            and endpoint = ${options.endpoint}
            and idempotency_key = ${key}
          limit 1
        `) as StoredIdempotencyRow[];
        existing = refreshed[0];
      }
    }

    if (!claimed && existing) {
      if (existing.request_hash !== requestHash) {
        throw new HttpError(
          409,
          'Idempotency-Key reused with different payload',
          'IDEMPOTENCY_CONFLICT'
        );
      }
      if (existing.status === 'in_progress') {
        res.setHeader('Retry-After', '2');
        throw new HttpError(
          409,
          'Request with this Idempotency-Key is already in progress',
          'IDEMPOTENCY_IN_FLIGHT'
        );
      }
      res.setHeader('Idempotency-Replayed', 'true');
      if (typeof existing.response_status === 'number' && existing.response_status !== 200) {
        res.statusCode = existing.response_status;
      }
      return existing.response_body as T;
    }
  }

  try {
    const out = await execute();
    const responseStatus = out.status ?? 200;
    await sql`
      update public.idempotency_keys
      set status = 'completed',
          response_status = ${responseStatus},
          response_body = ${JSON.stringify(out.body)}::jsonb
      where user_id = ${options.userId}
        and endpoint = ${options.endpoint}
        and idempotency_key = ${key}
    `;
    // Opportunistic 1% pruning of expired idempotency rows.
    if (Math.random() < 0.01) {
      void sql`delete from public.idempotency_keys where expires_at < now()`.catch(() => {});
    }
    if (responseStatus !== 200) {
      res.statusCode = responseStatus;
    }
    return out.body;
  } catch (err) {
    await sql`
      delete from public.idempotency_keys
      where user_id = ${options.userId}
        and endpoint = ${options.endpoint}
        and idempotency_key = ${key}
    `.catch(() => {});
    throw err;
  }
}
