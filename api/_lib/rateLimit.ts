import { getDb } from './db';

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
