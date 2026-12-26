import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from '@/api/_lib/http';
import { createFakeSql, createRes, type RecordedQuery } from './testUtils';

const H = vi.hoisted(() => ({
  userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
  calls: [] as RecordedQuery[],
}));

vi.mock('@/api/_lib/auth', () => ({
  requireAuth: vi.fn(async () => ({ userId: H.userId })),
}));
vi.mock('@/api/_lib/db', () => ({ getDb: () => H.sql }));

import paperTradesHandler from '@/api/_routes/paper-trades';

describe('/api/paper-trades', () => {
  beforeEach(() => {
    const fake = createFakeSql((text) => {
      if (/from public\.paper_trades/i.test(text) && /^select/i.test(text)) {
        return [
          {
            id: '11111111-1111-4111-8111-111111111111',
            user_id: H.userId,
            symbol: 'TCS.NS',
            exchange: 'NSE',
            position_type: 'long',
            entry_price: '3800',
            exit_price: '4000',
            quantity: '10',
            fees: '50',
            status: 'closed',
            entry_date: '2026-12-01T00:00:00.000Z',
            exit_date: '2026-12-10T00:00:00.000Z',
          },
          {
            id: '22222222-2222-4222-8222-222222222222',
            user_id: H.userId,
            symbol: 'INFY.NS',
            exchange: 'NSE',
            position_type: 'short',
            entry_price: '1600',
            exit_price: '1500',
            quantity: '5',
            fees: '20',
            status: 'closed',
            entry_date: '2026-12-02T00:00:00.000Z',
            exit_date: '2026-12-09T00:00:00.000Z',
          },
          {
            id: '33333333-3333-4333-8333-333333333333',
            user_id: H.userId,
            symbol: 'HDFCBANK.NS',
            exchange: 'NSE',
            position_type: 'long',
            entry_price: '1700',
            exit_price: null,
            quantity: '4',
            fees: '0',
            status: 'open',
            entry_date: '2026-12-15T00:00:00.000Z',
            exit_date: null,
          },
        ];
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;
  });

  it('computes realized long+short P&L, fees, and expectancy without overwriting totalPnl', async () => {
    const res = createRes();
    await paperTradesHandler(
      { method: 'GET', headers: { authorization: 'Bearer tok' } } as unknown as ApiRequest,
      res
    );

    expect(res.statusCode).toBe(200);
    // Long: (4000-3800)*10 - 50 = 1950; Short: (1600-1500)*5 - 20 = 480; Total = 2430
    expect(res.json.summary).toMatchObject({
      totalTrades: 3,
      openTrades: 1,
      closedTrades: 2,
      totalPnl: 2430,
      totalFees: 70,
    });
    expect(res.json.expectancy.winRate).toBe(1);
  });
});
