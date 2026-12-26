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

describe('GET /api/bootstrap (single-CTE consolidated query)', () => {
  beforeEach(() => {
    const fake = createFakeSql(() => [
      {
        profile: {
          id: H.userId,
          primary_goal: 'wealth',
          monthly_income: '120000',
          onboarding_completed: true,
          is_sample_seeded: false,
        },
        preferences: { user_id: H.userId, theme: 'obsidian', display_mode: 'dark' },
        unread_notifications: 3,
        recent_transactions: [],
        accounts: [
          { id: 'a1', name: 'HDFC', account_type: 'savings', balance: '250000' },
          { id: 'a2', name: 'Card', account_type: 'credit_card', balance: '20000' },
        ],
        loans: [{ id: 'l1', name: 'Auto', outstanding: '100000' }],
        goals: [],
        latest_snapshot: null,
        invested_value: '300000',
        holdings_count: 4,
      },
    ]);
    H.sql = fake.sql;
    H.calls = fake.calls;
  });

  it('executes exactly 1 SQL round-trip, emits Server-Timing, and computes net worth', async () => {
    const res = createRes();
    await bootstrapHandler(
      { method: 'GET', headers: { authorization: 'Bearer tok' } } as unknown as ApiRequest,
      res
    );

    expect(res.statusCode).toBe(200);
    expect(H.calls).toHaveLength(1);
    expect(res.headers['server-timing']).toMatch(/^db;dur=\d+/);
    expect(res.json.unreadNotifications).toBe(3);
    expect(res.json.summary).toMatchObject({
      cashBalance: 250000,
      liabilities: 120000,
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
