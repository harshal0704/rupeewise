import { getDb } from './db';
import { HttpError, type ApiRequest, type ApiResponse } from './http';

export interface RateLimitInput {
  userId: string;
  endpoint: string;
  limit: number;
  windowSeconds: number;
  provider?: string;
  model?: string;
  tokensEst?: number;
  /** When true, only counts requests without logging this attempt. */
  countOnly?: boolean;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: Date;
}

/**
 * Sliding-window per-user rate limit backed by public.ai_usage_log.
 * Logs allowed requests (unless countOnly) so limits survive serverless cold starts.
 */
export async function checkRateLimit(input: RateLimitInput): Promise<RateLimitResult> {
  const { userId, endpoint } = input;
  const limit = Math.max(0, Math.floor(Number.isFinite(input.limit) ? input.limit : 0));
  const windowSeconds = Math.max(1, Math.ceil(Number.isFinite(input.windowSeconds) ? input.windowSeconds : 60));
  const now = Date.now();
  const fallbackResetAt = new Date(now + windowSeconds * 1000);

  if (limit <= 0) {
    return { allowed: false, limit: 0, remaining: 0, resetAt: fallbackResetAt };
  }

  const sql = getDb();
  const rows = (await sql`
    select count(*)::int as count, min(created_at) as oldest
    from public.ai_usage_log
    where user_id = ${userId}
      and endpoint = ${endpoint}
      and created_at >= now() - make_interval(secs => ${windowSeconds})
  `) as Array<{ count: number; oldest: string | Date | null }>;

  const row = rows[0];
  const count = Number(row?.count ?? 0);
  const oldestMs = row?.oldest ? new Date(row.oldest).getTime() : NaN;
  const resetAt = Number.isFinite(oldestMs)
    ? new Date(oldestMs + windowSeconds * 1000)
    : fallbackResetAt;

  if (count >= limit) {
    return { allowed: false, limit, remaining: 0, resetAt };
  }

  const consume = input.countOnly !== true;
  if (!consume) {
    return { allowed: true, limit, remaining: Math.max(0, limit - count), resetAt };
  }

  const tokensEst = Math.max(0, Math.floor(Number.isFinite(input.tokensEst ?? 0) ? (input.tokensEst ?? 0) : 0));
  await sql`
    insert into public.ai_usage_log (user_id, endpoint, provider, model, tokens_est)
    values (
      ${userId},
      ${endpoint},
      ${input.provider ?? null},
      ${input.model ?? null},
      ${tokensEst}
    )
  `;

  const used = count + 1;
  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - used),
    resetAt: count === 0 ? fallbackResetAt : resetAt,
  };
}

interface PublicWindow {
  count: number;
  resetAt: number;
}

const publicWindows = new Map<string, PublicWindow>();

export function getClientIp(req: { headers?: unknown }): string {
  const headers = req.headers;
  let forwarded: string | undefined;
  if (headers && typeof headers === 'object') {
    const h = headers as Record<string, unknown> & { get?: (name: string) => string | null };
    if (typeof h.get === 'function') {
      forwarded = h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? undefined;
    } else {
      const raw = h['x-forwarded-for'] ?? h['X-Forwarded-For'] ?? h['x-real-ip'] ?? h['X-Real-IP'];
      if (Array.isArray(raw)) forwarded = typeof raw[0] === 'string' ? raw[0] : undefined;
      else if (typeof raw === 'string') forwarded = raw;
    }
  }
  const first = forwarded?.split(',')[0]?.trim();
  return first || 'unknown';
}

/**
 * Best-effort in-memory IP rate limit for public read endpoints. Protects
 * upstream providers per warm serverless instance; CDN caching sits in front.
 */
export function checkPublicRateLimit(
  req: { headers?: unknown },
  bucket: string,
  limit = 120,
  windowSeconds = 60
): { allowed: boolean; remaining: number; resetAt: Date } {
  const key = `${bucket}:${getClientIp(req)}`;
  const now = Date.now();
  const windowMs = Math.max(1, windowSeconds) * 1000;

  // Opportunistically prune expired windows so the map cannot grow unbounded.
  if (publicWindows.size > 5000) {
    for (const [k, w] of publicWindows) {
      if (w.resetAt <= now) publicWindows.delete(k);
    }
  }

  let entry = publicWindows.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowMs };
    publicWindows.set(key, entry);
  }
  if (entry.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: new Date(entry.resetAt) };
  }
  entry.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - entry.count),
    resetAt: new Date(entry.resetAt),
  };
}

/** Test helper to clear in-memory public rate limit windows. */
export function resetPublicRateLimitsForTests(): void {
  publicWindows.clear();
}

/** Throw a 429 HttpError (with Retry-After header) when a public IP exceeds its window. */
export function enforcePublicRateLimit(
  req: ApiRequest,
  res: ApiResponse,
  bucket: string,
  limit = 120,
  windowSeconds = 60
): void {
  const result = checkPublicRateLimit(req, bucket, limit, windowSeconds);
  if (result.allowed) return;
  const retryAfterSec = Math.max(
    1,
    Math.ceil((result.resetAt.getTime() - Date.now()) / 1000)
  );
  res.setHeader('Retry-After', String(retryAfterSec));
  throw new HttpError(429, 'Too many requests', 'RATE_LIMITED', { retryAfterSec });
}
