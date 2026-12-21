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
  type mapTransactionRow as MapTx,
} from '../_lib/rowMappers';
import { asNumber } from '../_lib/rest';
import type { TransactionRow } from '../../lib/mappers';

type Row = Record<string, any>;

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

export default withHandler(async (req, _res) => {
  requireMethod(req, 'GET');
  const auth = await requireAuth(req);
  const userId = auth.userId;
  const sql = getDb();

  const [
    profileRows,
    prefRows,
    unreadRows,
    txRows,
    accountRows,
    loanRows,
    goalRows,
    snapshotRows,
    investedRows,
    holdingsCountRows,
  ] = await Promise.all([
    sql`
      select * from public.profiles where id = ${userId} limit 1
    `,
    sql`
      select * from public.user_preferences where user_id = ${userId} limit 1
    `,
    sql`
      select count(*)::int as count from public.notifications
      where user_id = ${userId} and is_read = false
    `,
    sql`
      select * from public.transactions
      where user_id = ${userId}
      order by date desc, created_at desc
      limit 5
    `,
    sql`
      select * from public.bank_accounts
      where user_id = ${userId}
      order by created_at asc
    `,
    sql`
      select * from public.loans
      where user_id = ${userId}
      order by created_at asc
    `,
    sql`
      select * from public.goals
      where user_id = ${userId}
      order by created_at asc
    `,
    sql`
      select * from public.portfolio_snapshots
      where user_id = ${userId}
      order by snapshot_date desc
      limit 1
    `,
    sql`
      select coalesce(sum(quantity * avg_price), 0)::numeric as invested
      from public.portfolio_holdings
      where user_id = ${userId}
    `,
    sql`
      select count(*)::int as count from public.portfolio_holdings
      where user_id = ${userId}
    `,
  ]) as [
    Row[],
    Row[],
    Array<{ count?: number }>,
    TransactionRow[],
    Row[],
    Row[],
    Row[],
    Row[],
    Array<{ invested?: string | number }>,
    Array<{ count?: number }>,
  ];

  const profile = mapProfileView(
    (profileRows[0] ?? {
      id: userId,
      primary_goal: 'wealth',
      experience_level: 'beginner',
      income_type: 'salaried',
      monthly_income: 0,
      default_fy: '2026-27',
      default_regime: 'auto',
      onboarding_completed: false,
      is_sample_seeded: false,
    }) as any
  );
  const preferences = mapPreferenceView(
    (prefRows[0] ?? { user_id: userId }) as any
  );

  const accounts = accountRows.map(mapAccountRow);
  const loans = loanRows.map(mapLoanRow);
  const goals = goalRows.map((row) => mapGoalView(row));
  const recentTransactions = txRows.map((row) => mapTransactionRow(row));

  const cashBalance = accounts
    .filter((account) => account.accountType !== 'credit_card')
    .reduce((sum, account) => sum + account.balance, 0);
  const creditCardDues = accounts
    .filter((account) => account.accountType === 'credit_card')
    .reduce((sum, account) => sum + account.balance, 0);
  const liabilities =
    loans.reduce((sum, loan) => sum + loan.outstanding, 0) + creditCardDues;
  const investedValue = asNumber(investedRows[0]?.invested, 0);
  const latestSnapshot = mapSnapshotRow(snapshotRows[0] ?? null);
  const computedNetWorth = cashBalance - liabilities + investedValue;

  return {
    user: { id: userId, email: auth.email ?? null },
    profile,
    preferences,
    unreadNotifications: asNumber(unreadRows[0]?.count, 0),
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
      holdingsCount: asNumber(holdingsCountRows[0]?.count, 0),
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
