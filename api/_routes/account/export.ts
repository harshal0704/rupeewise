import { requireAuth } from '../../_lib/auth';
import { getDb } from '../../_lib/db';
import { HttpError, requireMethod, withHandler } from '../../_lib/http';
import { checkRateLimit } from '../../_lib/rateLimit';
import { mapRowKeys } from '../../../lib/mappers';

type Row = Record<string, unknown>;

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');
  const auth = await requireAuth(req);
  const userId = auth.userId;

  const limit = await checkRateLimit({
    userId,
    endpoint: 'account-export',
    limit: 1,
    windowSeconds: 60,
  });
  if (!limit.allowed) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((limit.resetAt.getTime() - Date.now()) / 1000)
    );
    res.setHeader('Retry-After', String(retryAfterSec));
    throw new HttpError(429, 'Too many export requests', 'RATE_LIMITED', {
      retryAfterSec,
    });
  }

  const sql = getDb();

  const loaders: Record<string, () => Promise<Row[]>> = {
    profile: async () =>
      (await sql`select * from public.profiles where id = ${userId} limit 1`) as Row[],
    preferences: async () =>
      (await sql`select * from public.user_preferences where user_id = ${userId} limit 1`) as Row[],
    accounts: async () =>
      (await sql`select * from public.bank_accounts where user_id = ${userId} order by created_at asc`) as Row[],
    loans: async () =>
      (await sql`select * from public.loans where user_id = ${userId} order by created_at asc`) as Row[],
    transactions: async () =>
      (await sql`select * from public.transactions where user_id = ${userId} order by date desc limit 10000`) as Row[],
    splits: async () =>
      (await sql`select * from public.split_entries where user_id = ${userId} order by created_at desc`) as Row[],
    budgets: async () =>
      (await sql`select * from public.budgets where user_id = ${userId} order by category asc`) as Row[],
    recurring: async () =>
      (await sql`select * from public.recurring_transactions where user_id = ${userId} order by next_due_date asc`) as Row[],
    goals: async () =>
      (await sql`select * from public.goals where user_id = ${userId} order by created_at asc`) as Row[],
    portfolioHoldings: async () =>
      (await sql`select * from public.portfolio_holdings where user_id = ${userId} order by created_at asc`) as Row[],
    portfolioSnapshots: async () =>
      (await sql`select * from public.portfolio_snapshots where user_id = ${userId} order by snapshot_date desc`) as Row[],
    watchlist: async () =>
      (await sql`select * from public.watchlist where user_id = ${userId} order by created_at asc`) as Row[],
    priceAlerts: async () =>
      (await sql`select * from public.price_alerts where user_id = ${userId} order by created_at desc`) as Row[],
    paperTrades: async () =>
      (await sql`select * from public.paper_trades where user_id = ${userId} order by entry_date desc`) as Row[],
    strategies: async () =>
      (await sql`select * from public.strategies where user_id = ${userId} order by created_at desc`) as Row[],
    taxRecords: async () =>
      (await sql`select * from public.tax_records where user_id = ${userId} order by financial_year asc`) as Row[],
    itrDocuments: async () =>
      (await sql`select * from public.itr_documents where user_id = ${userId} order by created_at desc`) as Row[],
    invoices: async () =>
      (await sql`select * from public.invoices where user_id = ${userId} order by created_at desc`) as Row[],
    chatMessages: async () =>
      (await sql`select * from public.chat_messages where user_id = ${userId} order by timestamp asc limit 10000`) as Row[],
    courses: async () =>
      (await sql`select * from public.courses where user_id = ${userId} order by created_at asc`) as Row[],
    challenges: async () =>
      (await sql`select * from public.challenges where user_id = ${userId} order by created_at desc`) as Row[],
    notifications: async () =>
      (await sql`select * from public.notifications where user_id = ${userId} order by created_at desc`) as Row[],
    tradeLots: async () =>
      (await sql`select * from public.trade_lots where user_id = ${userId} order by trade_date asc`) as Row[],
    replaySessions: async () =>
      (await sql`select * from public.replay_sessions where user_id = ${userId} order by created_at desc`) as Row[],
    devicePushTokens: async () =>
      (await sql`select id, user_id, platform, is_active, created_at, updated_at from public.device_push_tokens where user_id = ${userId} order by created_at desc`) as Row[],
  };

  const data: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};

  const entries = await Promise.all(
    Object.entries(loaders).map(async ([key, load]) => [key, (await load()) ?? []] as const)
  );

  for (const [key, rows] of entries) {
    // Never leak internal object-storage keys or user ownership ids in exports.
    const cleaned = rows.map((row) => {
      const copy = mapRowKeys<Row>(row);
      delete copy.blobKey;
      if (key !== 'profile') delete copy.userId;
      return copy;
    });
    data[key] = cleaned;
    counts[key] = cleaned.length;
  }

  const exportedAt = new Date().toISOString();
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="rupeewise-export-${exportedAt.slice(0, 10)}.json"`
  );

  return {
    exportedAt,
    version: 2,
    user: { id: userId, email: auth.email ?? null },
    tables: data,
    counts,
  };
});
