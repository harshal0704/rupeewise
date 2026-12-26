import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from '@/api/_lib/http';
import { createFakeSql, createRes, type RecordedQuery } from './testUtils';

const H = vi.hoisted(() => ({
  userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
  calls: [] as RecordedQuery[],
  getQuotes: vi.fn(),
  getMutualFund: vi.fn(),
}));

vi.mock('@/api/_lib/auth', () => ({
  requireAuth: vi.fn(async () => ({ userId: H.userId })),
}));
vi.mock('@/api/_lib/db', () => ({ getDb: () => H.sql }));
vi.mock('@/api/_lib/marketProviders', () => ({
  getQuotes: (...args: unknown[]) => H.getQuotes(...args),
  getMutualFund: (...args: unknown[]) => H.getMutualFund(...args),
}));

import healthScoreHandler from '@/api/_routes/health-score';

describe('GET /api/health-score', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const fake = createFakeSql((text) => {
      if (/from public\.profiles/i.test(text)) {
        return [{ primary_goal: 'wealth', income_type: 'salaried', monthly_income: 100000, default_fy: '2026-27', is_sample_seeded: false }];
      }
      if (/from public\.bank_accounts/i.test(text)) {
        return [{ account_type: 'savings', balance: 200000 }];
      }
      if (/from public\.portfolio_holdings/i.test(text)) {
        return [
          {
            symbol: 'TCS.NS',
            name: 'TCS',
            type: 'stock',
            exchange: 'NSE',
            scheme_code: null,
            quantity: 10,
            avg_price: 3800,
            sector: 'IT',
            target_allocation_pct: null,
          },
        ];
      }
      if (/from public\.tax_records/i.test(text)) {
        return [{ financial_year: '2026-27', income: {}, deductions: { section80C: 150000 }, regime_override: null }];
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;
  });

  it('flags isStale=true when a live quote is unavailable and avgPrice fallback is used', async () => {
    H.getQuotes.mockResolvedValue([{ symbol: 'TCS.NS', price: null, isStale: false, status: 'unavailable' }]);
    const res = createRes();
    await healthScoreHandler({ method: 'GET', headers: { authorization: 'Bearer tok' } } as unknown as ApiRequest, res);

    expect(res.statusCode).toBe(200);
    expect(res.json.isStale).toBe(true);
    expect(res.json.metrics.portfolioValue).toBe(38000);
    expect(res.json.metrics.taxOptimized).toBe(true);
  });

  it('returns isStale=false when all holdings have fresh live prices', async () => {
    H.getQuotes.mockResolvedValue([{ symbol: 'TCS.NS', price: 4100, isStale: false, status: 'live' }]);
    const res = createRes();
    await healthScoreHandler({ method: 'GET', headers: { authorization: 'Bearer tok' } } as unknown as ApiRequest, res);

    expect(res.statusCode).toBe(200);
    expect(res.json.isStale).toBe(false);
    expect(res.json.metrics.portfolioValue).toBe(41000);
    expect(res.json.metrics.portfolioPnl).toBe(3000);
  });
});
