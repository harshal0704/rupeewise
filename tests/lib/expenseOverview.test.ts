import { describe, it, expect } from 'vitest';
import { buildExpenseOverview } from '@/lib/expenseOverview';

describe('buildExpenseOverview', () => {
  const transactions = [
    { id: '1', date: '2026-12-02', merchant: 'Swiggy', amount: 400, type: 'debit', category: 'Food' },
    { id: '2', date: '2026-12-05', merchant: 'Salary', amount: 100000, type: 'credit', category: 'Income' },
    { id: '3', date: '2026-12-08', merchant: 'Zerodha SIP', amount: 10000, type: 'debit', category: 'Investment' },
    { id: '4', date: '2026-12-09', merchant: 'BigBasket', amount: 2000, type: 'debit', category: 'Groceries' },
    { id: '5', date: '2026-12-10', merchant: 'Cafe', amount: 600, type: 'debit', category: 'Food' },
    { id: '6', date: '2026-11-28', merchant: 'Old rent', amount: 20000, type: 'debit', category: 'Rent' },
    { id: '7', date: '2026-12-11', merchant: 'Bad row', amount: 'not-a-number', type: 'debit', category: 'Other' },
  ];

  it('sums only the requested month and separates debits from credits', () => {
    const result = buildExpenseOverview(transactions, [], '2026-12');
    expect(result.totalSpent).toBe(13000);
    expect(result.totalIncome).toBe(100000);
    expect(result.net).toBe(87000);
    expect(result.monthTransactionCount).toBe(6);
  });

  it('groups spending by category sorted by amount with shares', () => {
    const result = buildExpenseOverview(transactions, [], '2026-12');
    expect(result.categories.map((c) => c.category)).toEqual(['Investment', 'Groceries', 'Food']);
    expect(result.categories[0]).toMatchObject({ category: 'Investment', amount: 10000 });
    expect(result.categories[2].amount).toBe(1000);
    expect(result.categories[2].share).toBeCloseTo((1000 / 13000) * 100, 5);
  });

  it('handles budgets with provided spend or category fallback', () => {
    const result = buildExpenseOverview(
      transactions,
      [
        { category: 'Food', monthlyLimit: 9000, spent: 8700 },
        { category: 'Groceries', monthlyLimit: 2000 },
        { category: 'Rent', monthlyLimit: 5000, spent: 6000 },
      ],
      '2026-12'
    );
    expect(result.budgets).toEqual([
      { category: 'Food', spent: 8700, limit: 9000, pct: (8700 / 9000) * 100, over: false },
      { category: 'Groceries', spent: 2000, limit: 2000, pct: 100, over: false },
      { category: 'Rent', spent: 6000, limit: 5000, pct: 120, over: true },
    ]);
    expect(result.totalLimit).toBe(16000);
    expect(result.totalBudgetSpent).toBe(16700);
    expect(result.budgetRemaining).toBe(0);
    expect(result.budgetPct).toBeCloseTo((16700 / 16000) * 100, 5);
  });

  it('returns the five most recent transactions across all months', () => {
    const result = buildExpenseOverview(transactions, [], '2026-12');
    expect(result.recentTransactions.map((t) => t.id)).toEqual(['7', '5', '4', '3', '2']);
  });

  it('normalizes empty input and invalid budgets', () => {
    const result = buildExpenseOverview([], [{ category: '', monthlyLimit: 'abc' }], '2026-12');
    expect(result.totalSpent).toBe(0);
    expect(result.categories).toEqual([]);
    expect(result.budgetPct).toBe(0);
    expect(result.budgets[0]).toMatchObject({ category: 'Other', spent: 0, limit: 0, over: false });
    expect(result.recentTransactions).toEqual([]);
  });
});
