import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import { requireMethod, withHandler } from '../_lib/http';
import { getMutualFund, getQuotes, type MarketQuote } from '../_lib/marketProviders';
import {
  asBoolean,
  asNumber,
  asString,
  istDaysAgo,
  istMonthRange,
  parseJsonObject,
  toIsoDate,
} from '../_lib/rest';
import {
  analyzePortfolioConcentration,
  type ConcentrationHolding,
} from '../../lib/portfolioMath';
import {
  computeEmergencyRunway,
  computeHealthScore,
  computeSafeToSpend,
  type IncomeType,
} from '../../lib/wealthTools';

type Row = Record<string, unknown>;

const INCOME_TYPES: IncomeType[] = ['salaried', 'freelance', 'business', 'student'];
const NON_ESSENTIAL_CATEGORIES = new Set([
  'investment',
  'investments',
  'savings',
  'transfer',
  'cash',
  'salary',
]);

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function toIncomeType(value: unknown): IncomeType {
  const raw = asString(value)?.toLowerCase() ?? '';
  return (INCOME_TYPES as string[]).includes(raw) ? (raw as IncomeType) : 'salaried';
}

function addDays(ymd: string, days: number): string {
  const date = new Date(`${ymd}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function hasPositiveValue(obj: Record<string, unknown>): boolean {
  for (const value of Object.values(obj)) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return true;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if (hasPositiveValue(value as Record<string, unknown>)) return true;
    }
  }
  return false;
}

function normalizeYahooSymbol(symbol: string, exchange: string | null): string {
  const raw = symbol.trim().toUpperCase();
  if (!raw) return raw;
  if (raw.startsWith('^') || raw.includes('.')) return raw;
  if (exchange === 'BSE') return `${raw}.BO`;
  if (exchange === 'NSE') return `${raw}.NS`;
  return raw;
}

export default withHandler(async (req, _res) => {
  requireMethod(req, 'GET');
  const { userId } = await requireAuth(req);
  const sql = getDb();
  const now = new Date();
  const month = istMonthRange(now);
  const since90 = istDaysAgo(90, now);
  const today = toIsoDate(now) ?? month.ymd;
  const in30Days = addDays(today, 30);

  const [
    profileRows,
    accountRows,
    loanRows,
    txRows,
    budgetRows,
    recurringRows,
    holdingRows,
    allTaxRows,
  ] = await Promise.all([
    sql`
      select primary_goal, income_type, monthly_income, default_fy, is_sample_seeded
      from public.profiles
      where id = ${userId}
      limit 1
    `,
    sql`
      select account_type, balance
      from public.bank_accounts
      where user_id = ${userId}
    `,
    sql`
      select loan_type, outstanding, emi
      from public.loans
      where user_id = ${userId}
    `,
    sql`
      select date, amount, category, type
      from public.transactions
      where user_id = ${userId}
        and date >= ${since90}::date
        and date <= ${today}::date
      order by date asc
      limit 5000
    `,
    sql`
      select category, monthly_limit
      from public.budgets
      where user_id = ${userId}
    `,
    sql`
      select amount, type, kind, next_due_date
      from public.recurring_transactions
      where user_id = ${userId}
        and is_active = true
        and type = 'debit'
        and next_due_date >= ${today}::date
        and next_due_date <= ${in30Days}::date
    `,
    sql`
      select symbol, name, type, exchange, scheme_code, quantity, avg_price, sector, target_allocation_pct
      from public.portfolio_holdings
      where user_id = ${userId}
      order by created_at asc
    `,
    sql`
      select financial_year, income, deductions, regime_override
      from public.tax_records
      where user_id = ${userId}
    `,
  ]) as [Row[], Row[], Row[], Row[], Row[], Row[], Row[], Row[]];

  const profile = profileRows[0] ?? {};
  const financialYear = asString(profile.default_fy) ?? '2026-27';
  const taxRows = allTaxRows.filter(
    (row) => asString(row.financial_year) === financialYear
  );

  // ── Cash & liabilities ───────────────────────────────────────
  let liquidCash = 0;
  let creditCardDues = 0;
  for (const account of accountRows) {
    const balance = asNumber(account.balance);
    const accountType = asString(account.account_type) ?? 'savings';
    if (accountType === 'credit_card') {
      creditCardDues += balance;
    } else if (['savings', 'current', 'cash'].includes(accountType)) {
      liquidCash += balance;
    }
  }
  liquidCash = round2(Math.max(0, liquidCash));
  creditCardDues = round2(Math.max(0, creditCardDues));

  let totalMonthlyEmi = 0;
  let loanOutstanding = 0;
  for (const loan of loanRows) {
    totalMonthlyEmi += asNumber(loan.emi);
    loanOutstanding += asNumber(loan.outstanding);
  }
  totalMonthlyEmi = round2(totalMonthlyEmi);

  // ── Cash-flow metrics over trailing 90 days ──────────────────
  let credits90 = 0;
  let debits90 = 0;
  let essentialDebits90 = 0;
  let mtdDebitsByCategory = new Map<string, number>();
  for (const tx of txRows) {
    const amount = asNumber(tx.amount);
    if (amount <= 0) continue;
    const date = toIsoDate(tx.date) ?? '';
    const category = (asString(tx.category) ?? 'Other').trim().toLowerCase();
    if (asString(tx.type) === 'credit') {
      credits90 += amount;
      continue;
    }
    debits90 += amount;
    if (!NON_ESSENTIAL_CATEGORIES.has(category)) {
      essentialDebits90 += amount;
    }
    if (date >= month.start && date <= month.end) {
      mtdDebitsByCategory.set(
        category,
        (mtdDebitsByCategory.get(category) ?? 0) + amount
      );
    }
  }

  const profileIncome = asNumber(profile.monthly_income);
  const avgMonthlyCredits = credits90 / 3;
  const monthlyIncome =
    profileIncome > 0 ? profileIncome : round2(avgMonthlyCredits);
  const avgMonthlyExpenses = round2(debits90 / 3);
  const essentialMonthlySpend = round2(essentialDebits90 / 3);
  const incomeType = toIncomeType(profile.income_type);

  const savingsRatePct =
    monthlyIncome > 0
      ? round2(Math.max(0, ((monthlyIncome - avgMonthlyExpenses) / monthlyIncome) * 100))
      : 0;

  const runway = computeEmergencyRunway(
    liquidCash,
    essentialMonthlySpend > 0 ? essentialMonthlySpend : avgMonthlyExpenses,
    incomeType
  );

  // ── Budgets remaining this month ─────────────────────────────
  let remainingBudgets = 0;
  for (const budget of budgetRows) {
    const limit = asNumber(budget.monthly_limit);
    const category = (asString(budget.category) ?? 'Other').trim().toLowerCase();
    const spent = mtdDebitsByCategory.get(category) ?? 0;
    remainingBudgets += Math.max(0, limit - spent);
  }
  remainingBudgets = round2(remainingBudgets);

  // ── Upcoming 30-day commitments ──────────────────────────────
  let commitments30d = 0;
  let hasRecurringEmi = false;
  for (const item of recurringRows) {
    commitments30d += asNumber(item.amount);
    if (asString(item.kind) === 'emi') hasRecurringEmi = true;
  }
  if (!hasRecurringEmi) commitments30d += totalMonthlyEmi;
  commitments30d = round2(commitments30d);

  const safeToSpendResult = computeSafeToSpend({
    liquidCash,
    upcomingCommitments30d: commitments30d,
    remainingBudgets,
    bufferAmount: 0,
  });

  // ── Portfolio concentration with live/cached prices ──────────
  const stockHoldings = holdingRows.filter((row) => {
    const type = String(row.type ?? '').toLowerCase();
    return (
      type !== 'mutual_fund' &&
      asString(row.exchange)?.toUpperCase() !== 'AMFI' &&
      !row.scheme_code
    );
  });
  const fundHoldings = holdingRows.filter(
    (row) => !stockHoldings.includes(row)
  );

  let isStale = false;
  const stockSymbols = [
    ...new Set(
      stockHoldings.map((row) =>
        normalizeYahooSymbol(
          String(row.symbol ?? ''),
          asString(row.exchange)?.toUpperCase() ?? null
        )
      )
    ),
  ].filter(Boolean);

  const quotePromise = stockSymbols.length
    ? getQuotes(stockSymbols, { now }).catch(() => [])
    : Promise.resolve([]);
  const fundPromise = Promise.all(
    fundHoldings.map(async (row) => {
      const code = row.scheme_code ?? row.symbol;
      try {
        return await getMutualFund(String(code), { now });
      } catch {
        return null;
      }
    })
  );
  const [quotes, funds] = await Promise.all([quotePromise, fundPromise]);

  const quoteBySymbol = new Map<string, MarketQuote>(
    quotes.map((q) => [q.symbol, q])
  );
  const concentrationInput: ConcentrationHolding[] = [];
  let portfolioValue = 0;
  let portfolioInvested = 0;

  for (const row of stockHoldings) {
    const symbol = normalizeYahooSymbol(
      String(row.symbol ?? ''),
      asString(row.exchange)?.toUpperCase() ?? null
    );
    const quote = quoteBySymbol.get(symbol);
    const hasLivePrice =
      quote?.price !== null && quote?.price !== undefined && Number.isFinite(quote.price);
    if (!hasLivePrice || quote?.isStale) isStale = true;
    const quantity = asNumber(row.quantity);
    const avgPrice = asNumber(row.avg_price);
    const currentPrice = hasLivePrice && quote?.price !== null && quote?.price !== undefined
      ? quote.price
      : avgPrice;
    const value = quantity * currentPrice;
    portfolioInvested += quantity * avgPrice;
    portfolioValue += value;
    concentrationInput.push({
      symbol: String(row.symbol ?? symbol),
      name: asString(row.name) ?? undefined,
      sector: asString(row.sector),
      currentValue: value,
      targetAllocationPct:
        row.target_allocation_pct === null || row.target_allocation_pct === undefined
          ? null
          : asNumber(row.target_allocation_pct),
    });
  }

  for (let i = 0; i < fundHoldings.length; i++) {
    const row = fundHoldings[i];
    const fund = funds[i];
    const hasLiveNav =
      fund !== null &&
      fund.nav !== null &&
      fund.nav !== undefined &&
      Number.isFinite(fund.nav);
    if (!hasLiveNav || fund?.isStale) isStale = true;
    const quantity = asNumber(row.quantity);
    const avgPrice = asNumber(row.avg_price);
    const currentPrice = hasLiveNav && fund?.nav !== null && fund?.nav !== undefined ? fund.nav : avgPrice;
    const value = quantity * currentPrice;
    portfolioInvested += quantity * avgPrice;
    portfolioValue += value;
    concentrationInput.push({
      symbol: String(row.symbol ?? row.scheme_code ?? ''),
      name: asString(row.name) ?? undefined,
      sector: asString(row.sector) ?? 'Mutual Funds',
      currentValue: value,
      targetAllocationPct:
        row.target_allocation_pct === null || row.target_allocation_pct === undefined
          ? null
          : asNumber(row.target_allocation_pct),
    });
  }

  portfolioValue = round2(portfolioValue);
  portfolioInvested = round2(portfolioInvested);
  const concentration = analyzePortfolioConcentration(concentrationInput);
  const pricedTotal = concentrationInput.reduce(
    (sum, h) => sum + (h.currentValue ?? 0),
    0
  );
  const largestHolding = concentrationInput.reduce(
    (max, h) => Math.max(max, h.currentValue ?? 0),
    0
  );
  const topHoldingPct =
    pricedTotal > 0 ? round2((largestHolding / pricedTotal) * 100) : 0;

  const debtToIncomePct =
    monthlyIncome > 0 ? round2((totalMonthlyEmi / monthlyIncome) * 100) : 0;

  const taxRecord = taxRows[0];
  const taxOptimized = Boolean(
    taxRecord && hasPositiveValue(parseJsonObject(taxRecord.deductions))
  );

  const healthScore = computeHealthScore({
    savingsRatePct,
    runwayMonths: runway.months,
    targetRunwayMonths: runway.targetMonths,
    debtToIncomePct,
    topHoldingPct,
    taxOptimized,
  });

  return {
    generatedAt: now.toISOString(),
    financialYear,
    isSampleSeeded: asBoolean(profile.is_sample_seeded),
    isStale,
    safeToSpend: {
      ...safeToSpendResult,
      inputs: {
        liquidCash,
        upcomingCommitments30d: commitments30d,
        remainingBudgets,
        bufferAmount: 0,
      },
    },
    emergencyRunway: {
      ...runway,
      liquidCash,
      monthlyEssentialSpend: essentialMonthlySpend,
      incomeType,
    },
    healthScore,
    metrics: {
      monthlyIncome: round2(monthlyIncome),
      avgMonthlyExpenses,
      essentialMonthlySpend,
      savingsRatePct,
      debtToIncomePct,
      totalMonthlyEmi,
      loanOutstanding: round2(loanOutstanding),
      creditCardDues,
      liabilities: round2(loanOutstanding + creditCardDues),
      liquidCash,
      portfolioValue,
      portfolioInvested,
      portfolioPnl: round2(portfolioValue - portfolioInvested),
      topHoldingPct,
      taxOptimized,
    },
    concentration,
  };
});
