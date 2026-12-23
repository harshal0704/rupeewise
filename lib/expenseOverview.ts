export interface OverviewTransaction {
  date?: string | null;
  type?: string | null;
  amount?: number | string | null;
  category?: string | null;
  merchant?: string | null;
  [key: string]: unknown;
}

export interface OverviewBudget {
  category?: string | null;
  spent?: number | string | null;
  monthlyLimit?: number | string | null;
  pct?: number | string | null;
  [key: string]: unknown;
}

export interface CategorySlice {
  category: string;
  amount: number;
  /** Percentage of the month's total debit spend (0–100). */
  share: number;
}

export interface BudgetProgress {
  category: string;
  spent: number;
  limit: number;
  /** Spend as a percentage of the limit (can exceed 100 when over budget). */
  pct: number;
  over: boolean;
}

export interface ExpenseOverview {
  monthKey: string;
  totalSpent: number;
  totalIncome: number;
  net: number;
  totalLimit: number;
  totalBudgetSpent: number;
  budgetRemaining: number;
  budgetPct: number;
  categories: CategorySlice[];
  budgets: BudgetProgress[];
  recentTransactions: OverviewTransaction[];
  monthTransactionCount: number;
}

function toAmount(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function normalizeCategory(value: unknown): string {
  const label = String(value ?? '').trim();
  return label || 'Other';
}

function compareDateDesc(a: OverviewTransaction, b: OverviewTransaction): number {
  return String(b.date ?? '').localeCompare(String(a.date ?? ''));
}

/**
 * Pure summary used by the Expense Book overview tab. Keeps all aggregation
 * logic testable without touching React or the network.
 */
export function buildExpenseOverview(
  transactions: OverviewTransaction[],
  budgets: OverviewBudget[],
  monthKey: string
): ExpenseOverview {
  const safeTransactions = Array.isArray(transactions) ? transactions : [];
  const safeBudgets = Array.isArray(budgets) ? budgets : [];

  const monthTransactions = safeTransactions.filter(
    (tx) => String(tx.date ?? '').slice(0, 7) === monthKey
  );

  let totalSpent = 0;
  let totalIncome = 0;
  const categoryTotals = new Map<string, number>();

  for (const tx of monthTransactions) {
    const amount = toAmount(tx.amount);
    if (amount <= 0) continue;
    if (String(tx.type ?? 'debit').toLowerCase() === 'credit') {
      totalIncome += amount;
      continue;
    }
    totalSpent += amount;
    const category = normalizeCategory(tx.category);
    categoryTotals.set(category, (categoryTotals.get(category) ?? 0) + amount);
  }

  const categories: CategorySlice[] = Array.from(categoryTotals.entries())
    .map(([category, amount]) => ({
      category,
      amount,
      share: totalSpent > 0 ? (amount / totalSpent) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));

  const budgetsProgress: BudgetProgress[] = safeBudgets.map((budget) => {
    const category = normalizeCategory(budget.category);
    const limit = toAmount(budget.monthlyLimit);
    const hasSpentField = budget.spent !== null && budget.spent !== undefined && budget.spent !== '';
    const spent = hasSpentField
      ? toAmount(budget.spent)
      : (categoryTotals.get(category) ?? 0);
    const pct = limit > 0 ? (spent / limit) * 100 : 0;
    return { category, spent, limit, pct, over: limit > 0 && spent > limit };
  });

  const totalLimit = budgetsProgress.reduce((sum, b) => sum + b.limit, 0);
  const totalBudgetSpent = budgetsProgress.reduce((sum, b) => sum + b.spent, 0);
  const budgetRemaining = Math.max(0, totalLimit - totalBudgetSpent);
  const budgetPct = totalLimit > 0 ? (totalBudgetSpent / totalLimit) * 100 : 0;

  const recentTransactions = [...safeTransactions].sort(compareDateDesc).slice(0, 5);

  return {
    monthKey,
    totalSpent,
    totalIncome,
    net: totalIncome - totalSpent,
    totalLimit,
    totalBudgetSpent,
    budgetRemaining,
    budgetPct,
    categories,
    budgets: budgetsProgress,
    recentTransactions,
    monthTransactionCount: monthTransactions.length,
  };
}
