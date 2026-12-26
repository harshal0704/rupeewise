import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import { requireMethod, withHandler } from '../_lib/http';
import {
  mapAccountRow,
  mapGoalView,
  mapLoanRow,
  mapPreferenceView,
  mapProfileView,
  mapTransactionRow,
} from '../_lib/rowMappers';
import { asNumber } from '../_lib/rest';
import type { TransactionRow } from '../../lib/mappers';

type Row = Record<string, unknown>;

interface BootstrapCteRow {
  profile: Row | null;
  preferences: Row | null;
  unread_notifications: number | string | null;
  recent_transactions: TransactionRow[] | string | null;
  accounts: Row[] | string | null;
  loans: Row[] | string | null;
  goals: Row[] | string | null;
  latest_snapshot: Row | null;
  invested_value: number | string | null;
  holdings_count: number | string | null;
}

function parseJsonArrayField<T>(value: T[] | string | null | undefined): T[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (Array.isArray(parsed)) return parsed as T[];
    } catch {
      return [];
    }
  }
  return [];
}

function parseJsonObjectField(value: Row | string | null | undefined): Row | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Row;
    } catch {
      return null;
    }
  }
  return null;
}

function mapSnapshotRow(row: Row | null) {
  if (!row) return null;
  return {
    id: row.id,
    totalValue: asNumber(row.total_value),
    totalInvested: asNumber(row.total_invested),
    cashBalance: asNumber(row.cash_balance),
    liabilities: asNumber(row.liabilities),
    netWorth: asNumber(row.net_worth),
    dayChange: asNumber(row.day_change),
    dayChangePercent: asNumber(row.day_change_percent),
    snapshotDate: row.snapshot_date ? String(row.snapshot_date).slice(0, 10) : null,
  };
}

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');
  const auth = await requireAuth(req);
  const userId = auth.userId;
  const sql = getDb();

  const dbStart = Date.now();
  // Single round-trip CTE consolidation (down from 10 parallel HTTP SQL round-trips).
  const cteRows = (await sql`
    with
      p as (select row_to_json(t) as v from public.profiles t where t.id = ${userId} limit 1),
      pref as (select row_to_json(t) as v from public.user_preferences t where t.user_id = ${userId} limit 1),
      unread as (select count(*)::int as c from public.notifications where user_id = ${userId} and is_read = false),
      tx as (
        select coalesce(jsonb_agg(row_to_json(t) order by t.date desc, t.created_at desc), '[]'::jsonb) as v
        from (select * from public.transactions where user_id = ${userId} order by date desc, created_at desc limit 5) t
      ),
      acc as (select coalesce(jsonb_agg(row_to_json(t) order by t.created_at asc), '[]'::jsonb) as v from public.bank_accounts t where t.user_id = ${userId}),
      ln as (select coalesce(jsonb_agg(row_to_json(t) order by t.created_at asc), '[]'::jsonb) as v from public.loans t where t.user_id = ${userId}),
      gl as (select coalesce(jsonb_agg(row_to_json(t) order by t.created_at asc), '[]'::jsonb) as v from public.goals t where t.user_id = ${userId}),
      snap as (select row_to_json(t) as v from public.portfolio_snapshots t where t.user_id = ${userId} order by snapshot_date desc limit 1),
      hold as (select coalesce(sum(quantity * avg_price), 0)::numeric as invested, count(*)::int as cnt from public.portfolio_holdings where user_id = ${userId})
    select
      (select v from p) as profile,
      (select v from pref) as preferences,
      (select c from unread) as unread_notifications,
      (select v from tx) as recent_transactions,
      (select v from acc) as accounts,
      (select v from ln) as loans,
      (select v from gl) as goals,
      (select v from snap) as latest_snapshot,
      (select invested from hold) as invested_value,
      (select cnt from hold) as holdings_count
  `) as BootstrapCteRow[];
  const dbDur = Date.now() - dbStart;
  res.setHeader('Server-Timing', `db;dur=${dbDur}`);

  const row = cteRows[0];
  const profileRaw = parseJsonObjectField(row?.profile);
  const prefRaw = parseJsonObjectField(row?.preferences);
  const txRows = parseJsonArrayField<TransactionRow>(row?.recent_transactions);
  const accountRows = parseJsonArrayField<Row>(row?.accounts);
  const loanRows = parseJsonArrayField<Row>(row?.loans);
  const goalRows = parseJsonArrayField<Row>(row?.goals);
  const snapshotRaw = parseJsonObjectField(row?.latest_snapshot);

  const profile = mapProfileView(
    profileRaw ?? {
      id: userId,
      primary_goal: 'wealth',
      experience_level: 'beginner',
      income_type: 'salaried',
      monthly_income: 0,
      default_fy: '2026-27',
      default_regime: 'auto',
      onboarding_completed: false,
      is_sample_seeded: false,
    }
  );
  const preferences = mapPreferenceView(prefRaw ?? { user_id: userId });

  const accounts = accountRows.map(mapAccountRow);
  const loans = loanRows.map(mapLoanRow);
  const goals = goalRows.map((g) => mapGoalView(g));
  const recentTransactions = txRows.map((tx) => mapTransactionRow(tx));

  const cashBalance = accounts
    .filter((account) => account.accountType !== 'credit_card')
    .reduce((sum, account) => sum + account.balance, 0);
  const creditCardDues = accounts
    .filter((account) => account.accountType === 'credit_card')
    .reduce((sum, account) => sum + account.balance, 0);
  const liabilities =
    loans.reduce((sum, loan) => sum + loan.outstanding, 0) + creditCardDues;
  const investedValue = asNumber(row?.invested_value, 0);
  const latestSnapshot = mapSnapshotRow(snapshotRaw);
  const computedNetWorth = cashBalance - liabilities + investedValue;

  return {
    user: { id: userId, email: auth.email ?? null },
    profile,
    preferences,
    unreadNotifications: asNumber(row?.unread_notifications, 0),
    recentTransactions,
    accounts,
    loans,
    goals,
    summary: {
      netWorth:
        latestSnapshot && latestSnapshot.snapshotDate
          ? latestSnapshot.netWorth
          : computedNetWorth,
      estimatedNetWorth: computedNetWorth,
      cashBalance,
      liabilities,
      investedValue,
      holdingsCount: asNumber(row?.holdings_count, 0),
      accountsCount: accounts.length,
      loansCount: loans.length,
      goalsCount: goals.length,
      isSampleSeeded: profile.isSampleSeeded,
      onboardingCompleted: profile.onboardingCompleted,
      latestSnapshot,
      generatedAt: new Date().toISOString(),
    },
  };
});
