import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from '@/api/_lib/http';
import { createFakeSql, createRes } from './testUtils';

const H = vi.hoisted(() => ({
  userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
  getQuotes: vi.fn(),
  getMutualFund: vi.fn(),
}));

vi.mock('@/api/_lib/auth', async () => {
  const { HttpError } = await import('@/api/_lib/http');
  return {
    requireAuth: vi.fn(async (req: any) => {
      if (!req?.headers?.authorization) {
        throw new HttpError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      return { userId: H.userId };
    }),
  };
});

vi.mock('@/api/_lib/db', () => ({
  getDb: () => H.sql,
}));

vi.mock('@/api/_lib/marketProviders', () => ({
  getQuotes: H.getQuotes,
  getMutualFund: H.getMutualFund,
}));

import harvestHandler from '@/api/_routes/tax/harvest';

const AUTH_HEADERS = { authorization: 'Bearer test-token' };

describe('GET /api/tax/harvest', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T06:00:00.000Z'));

    const fake = createFakeSql((text) => {
      if (/from public\.portfolio_holdings/i.test(text)) {
        return [
          {
            id: 'h1',
            user_id: H.userId,
            symbol: 'RELIANCE.NS',
            name: 'Reliance Industries',
            type: 'stock',
            exchange: 'NSE',
            scheme_code: null,
            quantity: '10',
            avg_price: '1400',
            acquired_at: '2025-01-10',
          },
          {
            id: 'h2',
            user_id: H.userId,
            symbol: 'TCS.NS',
            name: 'TCS',
            type: 'stock',
            exchange: 'NSE',
            scheme_code: null,
            quantity: '2',
            avg_price: '4000',
            acquired_at: '2025-05-01',
          },
          {
            id: 'h3',
            user_id: H.userId,
            symbol: 'Parag Parikh Flexi Cap Direct Growth',
            name: 'Parag Parikh Flexi Cap Direct Growth',
            type: 'mutual_fund',
            exchange: 'AMFI',
            scheme_code: '122639',
            quantity: '100',
            avg_price: '100',
            acquired_at: '2024-02-01',
          },
          {
            id: 'h4',
            user_id: H.userId,
            symbol: 'INFY.NS',
            name: 'Infosys',
            type: 'stock',
            exchange: 'NSE',
            scheme_code: null,
            quantity: '5',
            avg_price: '1500',
            acquired_at: '2025-03-01',
          },
        ];
      }
      if (/from public\.tax_records/i.test(text)) {
        return [
          {
            financial_year: '2026-27',
            income: { capitalGains: { ltcg: 25000 } },
            deductions: {},
            regime_override: null,
          },
        ];
      }
      return [];
    });
    H.sql = fake.sql;

    H.getQuotes.mockReset();
    H.getMutualFund.mockReset();
    H.getQuotes.mockImplementation(async (symbols: string[]) =>
      symbols.map((symbol) => {
        if (symbol === 'RELIANCE.NS') {
          return {
            symbol,
            name: 'Reliance Industries',
            price: 1200,
            previousClose: 1210,
            change: -10,
            changePercent: -0.83,
            currency: 'INR',
            exchange: 'NSE',
            asOf: '2026-12-20T05:59:00.000Z',
            source: 'yahoo',
            isStale: false,
            status: 'last_close',
          };
        }
        if (symbol === 'TCS.NS') {
          return {
            symbol,
            name: 'TCS',
            price: 4100,
            previousClose: 4080,
            change: 20,
            changePercent: 0.49,
            currency: 'INR',
            exchange: 'NSE',
            asOf: '2026-12-20T05:59:00.000Z',
            source: 'yahoo',
            isStale: false,
            status: 'last_close',
          };
        }
        return {
          symbol,
          name: null,
          price: null,
          previousClose: null,
          change: null,
          changePercent: null,
          currency: 'INR',
          exchange: null,
          asOf: null,
          source: 'yahoo',
          isStale: false,
          status: 'unavailable',
        };
      })
    );
    H.getMutualFund.mockImplementation(async (code: string | number) => ({
      schemeCode: Number(code),
      schemeName: 'Parag Parikh Flexi Cap Direct Growth',
      schemeCategory: 'Flexi Cap',
      fundHouse: 'PPFAS',
      schemeType: 'Open Ended',
      isinGrowth: null,
      nav: 80,
      navDate: '19-12-2026',
      history: [],
      asOf: '2026-12-20T06:00:00.000Z',
      status: 'ok',
      source: 'amfi',
      isStale: false,
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const req = { method: 'GET', headers: AUTH_HEADERS } as unknown as ApiRequest;

  it('scans holdings with live/cached prices and computes ₹1.25L LTCG room', async () => {
    const res = createRes();
    await harvestHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      financialYear: '2026-27',
      realizedLtcgYtd: 25000,
      ltcgExemptionLimit: 125000,
      ltcgExemptionUsed: 25000,
      ltcgRoomRemaining: 100000,
      holdingsScanned: 4,
      pricedHoldings: 3,
    });
    expect(res.json.totalPotentialSavings).toBe(500);
    const candidates = res.json.candidates as Array<Record<string, any>>;
    expect(candidates).toHaveLength(2);
    expect(candidates.map((c) => c.symbol).sort()).toEqual(
      ['Parag Parikh Flexi Cap Direct Growth', 'RELIANCE.NS'].sort()
    );
    for (const candidate of candidates) {
      expect(candidate.holdingTerm).toBe('LTCG');
      expect(candidate.unrealizedLoss).toBe(2000);
      expect(candidate.estimatedTaxSaved).toBe(250);
    }
    expect(res.json.unpricedHoldings).toEqual(['INFY.NS']);
    expect(res.json.isStale).toBe(false);
    expect(H.getQuotes).toHaveBeenCalledTimes(1);
    expect(H.getQuotes.mock.calls[0][0]).toEqual(
      expect.arrayContaining(['RELIANCE.NS', 'TCS.NS', 'INFY.NS'])
    );
    expect(H.getMutualFund).toHaveBeenCalledWith('122639', expect.anything());
  });

  it('uses an explicit realizedLtcgYtd query override and reports stale quotes', async () => {
    H.getQuotes.mockImplementation(async (symbols: string[]) =>
      symbols.map((symbol) => ({
        symbol,
        name: null,
        price: symbol === 'RELIANCE.NS' ? 1200 : symbol === 'TCS.NS' ? 4100 : null,
        previousClose: null,
        change: null,
        changePercent: null,
        currency: 'INR',
        exchange: 'NSE',
        asOf: '2026-12-19T10:00:00.000Z',
        source: 'yahoo',
        isStale: true,
        status: 'delayed',
      }))
    );
    const res = createRes();
    await harvestHandler(
      {
        method: 'GET',
        url: 'https://app.test/api/tax/harvest?realizedLtcgYtd=50000',
        headers: AUTH_HEADERS,
      } as unknown as ApiRequest,
      res
    );
    expect(res.statusCode).toBe(200);
    expect(res.json.realizedLtcgYtd).toBe(50000);
    expect(res.json.ltcgRoomRemaining).toBe(75000);
    expect(res.json.isStale).toBe(true);
  });
});
