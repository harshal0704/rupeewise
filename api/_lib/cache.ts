import { getDb } from './db';
import { logStructured } from './logger';

export interface CacheEntry<T = unknown> {
  payload: T;
  source: string | null;
  fetchedAt: string;
  expiresAt: string;
  isStale: boolean;
}

export interface GetCachedOptions {
  /** Return expired rows marked isStale instead of null. Defaults to true. */
  allowStale?: boolean;
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

/**
 * Read a market_cache entry. Stale rows are returned by default with
 * isStale: true so callers can serve last-known data during upstream outages.
 * Cache failures fail open (return null) so upstream fetches are never blocked.
 */
export async function getCached<T = unknown>(
  cacheKey: string,
  opts: GetCachedOptions = {}
): Promise<CacheEntry<T> | null> {
  const allowStale = opts.allowStale ?? true;
  if (!process.env.DATABASE_URL?.trim()) return null;
  try {
    const sql = getDb();
    const rows = (await sql`
      select payload, source, fetched_at, expires_at
      from public.market_cache
      where cache_key = ${cacheKey}
      limit 1
    `) as Array<{
      payload: T;
      source: string | null;
      fetched_at: string | Date;
      expires_at: string | Date;
    }>;

    const row = rows[0];
    if (!row) return null;

    const expiresAt = new Date(row.expires_at);
    const isStale = !Number.isFinite(expiresAt.getTime()) || expiresAt.getTime() <= Date.now();
    if (isStale && !allowStale) return null;

    let payload = row.payload;
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload) as T;
      } catch {
        // keep raw string payload
      }
    }

    return {
      payload,
      source: row.source ?? null,
      fetchedAt: toIso(row.fetched_at),
      expiresAt: toIso(row.expires_at),
      isStale,
    };
  } catch (err) {
    logStructured('warn', 'cache.get_failed', { error: err });
    return null;
  }
}

/**
 * Upsert a market_cache entry with a TTL. Cache failures fail open and never
 * break the API response.
 */
export async function setCached(
  cacheKey: string,
  payload: unknown,
  ttlSeconds: number,
  source: string | null = null
): Promise<boolean> {
  if (!process.env.DATABASE_URL?.trim()) return false;
  try {
    const sql = getDb();
    const ttl = Math.max(1, Math.floor(Number.isFinite(ttlSeconds) ? ttlSeconds : 60));
    await sql`
      insert into public.market_cache (cache_key, payload, source, fetched_at, expires_at)
      values (
        ${cacheKey},
        ${JSON.stringify(payload)}::jsonb,
        ${source},
        now(),
        now() + make_interval(secs => ${ttl})
      )
      on conflict (cache_key) do update
        set payload = excluded.payload,
            source = excluded.source,
            fetched_at = excluded.fetched_at,
            expires_at = excluded.expires_at
    `;
    return true;
  } catch (err) {
    logStructured('warn', 'cache.set_failed', { error: err });
    return false;
  }
}

/**
 * Batch-read multiple market_cache keys in a single SQL query.
 */
export async function getCachedMany<T = unknown>(
  cacheKeys: string[],
  opts: GetCachedOptions = {}
): Promise<Map<string, CacheEntry<T>>> {
  const result = new Map<string, CacheEntry<T>>();
  const unique = [...new Set(cacheKeys.filter(Boolean))];
  if (unique.length === 0 || !process.env.DATABASE_URL?.trim()) return result;
  const allowStale = opts.allowStale ?? true;
  try {
    const sql = getDb();
    const rows = (await sql`
      select cache_key, payload, source, fetched_at, expires_at
      from public.market_cache
      where cache_key in (
        select jsonb_array_elements_text(${JSON.stringify(unique)}::jsonb)
      )
    `) as Array<{
      cache_key: string;
      payload: T;
      source: string | null;
      fetched_at: string | Date;
      expires_at: string | Date;
    }>;

    const nowMs = Date.now();
    for (const row of rows) {
      const expiresAt = new Date(row.expires_at);
      const isStale = !Number.isFinite(expiresAt.getTime()) || expiresAt.getTime() <= nowMs;
      if (isStale && !allowStale) continue;
      let payload = row.payload;
      if (typeof payload === 'string') {
        try {
          payload = JSON.parse(payload) as T;
        } catch {
          // keep raw payload
        }
      }
      result.set(row.cache_key, {
        payload,
        source: row.source ?? null,
        fetchedAt: toIso(row.fetched_at),
        expiresAt: toIso(row.expires_at),
        isStale,
      });
    }
  } catch (err) {
    logStructured('warn', 'cache.get_many_failed', { error: err });
  }
  return result;
}

/**
 * Batch-upsert multiple market_cache entries in a single SQL statement.
 */
export async function setCachedMany(
  entries: Array<{ key: string; payload: unknown; ttlSeconds: number; source?: string | null }>
): Promise<boolean> {
  if (entries.length === 0 || !process.env.DATABASE_URL?.trim()) return false;
  try {
    const sql = getDb();
    const normalized = entries.map((e) => ({
      cache_key: e.key,
      payload: e.payload,
      source: e.source ?? null,
      ttl: Math.max(1, Math.floor(Number.isFinite(e.ttlSeconds) ? e.ttlSeconds : 60)),
    }));
    await sql`
      insert into public.market_cache (cache_key, payload, source, fetched_at, expires_at)
      select
        item->>'cache_key',
        item->'payload',
        nullif(item->>'source', ''),
        now(),
        now() + make_interval(secs => (item->>'ttl')::int)
      from jsonb_array_elements(${JSON.stringify(normalized)}::jsonb) as item
      on conflict (cache_key) do update
        set payload = excluded.payload,
            source = excluded.source,
            fetched_at = excluded.fetched_at,
            expires_at = excluded.expires_at
    `;
    return true;
  } catch (err) {
    logStructured('warn', 'cache.set_many_failed', { error: err });
    return false;
  }
}
