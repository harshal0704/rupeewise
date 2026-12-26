import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from '@/api/_lib/http';
import { createFakeSql, createRes, type RecordedQuery } from './testUtils';

const H = vi.hoisted(() => ({
  userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
  calls: [] as RecordedQuery[],
}));

vi.mock('@/api/_lib/auth', () => ({
  requireAuth: vi.fn(async () => ({ userId: H.userId, email: 'asha@example.in' })),
}));
vi.mock('@/api/_lib/db', () => ({ getDb: () => H.sql }));

import bootstrapHandler from '@/api/_routes/bootstrap';

describe('GET /api/bootstrap', () => {
  beforeEach(() => {
    const fake = createFakeSql((text) => {
      if (/from public\.profiles/i.test(text)) {
        return [{ id: H.userId, primary_goal: 'wealth', monthly_income: '120000', onboarding_completed: true, is_sample_seeded: false }];
      }
      if (/from public\.user_preferences/i.test(text)) {
        return [{ user_id: H.userId, theme: 'obsidian', display_mode: 'dark' }];
      }
      if (/from public\.notifications/i.test(text)) return [{ count: 3 }];
      if (/from public\.bank_accounts/i.test(text)) {
        return [
          { id: 'a1', name: 'HDFC', account_type: 'savings', balance: '250000' },
          { id: 'a2', name: 'Card', account_type: 'credit_card', balance: '20000' },
        ];
      }
      if (/from public\.loans/i.test(text)) return [{ id: 'l1', name: 'Auto', outstanding: '100000' }];
      if (/sum\(quantity \* avg_price\)/i.test(text)) return [{ invested: '300000' }];
      if (/count\(\*\)::int as count from public\.portfolio_holdings/i.test(text)) return [{ count: 4 }];
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;
  });

  it('computes net worth, liabilities, and unread notification counts in one payload', async () => {
    const res = createRes();
    await bootstrapHandler({ method: 'GET', headers: { authorization: 'Bearer tok' } } as unknown as ApiRequest, res);

    expect(res.statusCode).toBe(200);
    expect(res.json.unreadNotifications).toBe(3);
    expect(res.json.summary).toMatchObject({
      cashBalance: 250000,
      liabilities: 120000, // 100k loan + 20k credit card
      investedValue: 300000,
      netWorth: 430000,
      estimatedNetWorth: 430000,
      holdingsCount: 4,
      accountsCount: 2,
      loansCount: 1,
      onboardingCompleted: true,
    });
  });

  it('rejects POST with 405', async () => {
    const res = createRes();
    await bootstrapHandler({ method: 'POST' } as unknown as ApiRequest, res);
    expect(res.statusCode).toBe(405);
  });
});
