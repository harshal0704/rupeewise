import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from '@/api/_lib/http';
import { forecastCashflow90d } from '@/lib/cashflowForecast';
import { createFakeSql, createRes } from './testUtils';

const H = vi.hoisted(() => ({
  userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
  getHistory: vi.fn(),
  getQuotes: vi.fn(),
  getMutualFund: vi.fn(),
  fetchNews: vi.fn(),
}));

vi.mock('@/api/_lib/auth', async () => {
  const actual = await vi.importActual<typeof import('@/api/_lib/auth')>('@/api/_lib/auth');
  return {
    ...actual,
    requireAuth: vi.fn(async () => ({ userId: H.userId, email: 'test@example.com' })),
  };
});

vi.mock('@/api/_lib/db', () => ({ getDb: () => H.sql }));

vi.mock('@/api/_lib/marketProviders', async () => {
  const actual = await vi.importActual<typeof import('@/api/_lib/marketProviders')>(
    '@/api/_lib/marketProviders'
  );
  return {
    ...actual,
    getHistory: (...args: unknown[]) => H.getHistory(...args),
    getQuotes: (...args: unknown[]) => H.getQuotes(...args),
    getMutualFund: (...args: unknown[]) => H.getMutualFund(...args),
    fetchNews: (...args: unknown[]) => H.fetchNews(...args),
  };
});

vi.mock('@/api/_lib/rateLimit', async () => {
  const actual = await vi.importActual<typeof import('@/api/_lib/rateLimit')>(
    '@/api/_lib/rateLimit'
  );
  return {
    ...actual,
    checkRateLimit: vi.fn(async (input: { limit: number; windowSeconds: number }) => ({
      allowed: true,
      limit: input.limit,
      remaining: Math.max(0, input.limit - 1),
      resetAt: new Date(Date.now() + input.windowSeconds * 1000),
    })),
    enforcePublicRateLimit: vi.fn(async () => undefined),
  };
});

vi.mock('@/api/_lib/cache', async () => {
  const actual = await vi.importActual<typeof import('@/api/_lib/cache')>('@/api/_lib/cache');
  return {
    ...actual,
    getCached: vi.fn(async () => null),
    setCached: vi.fn(async () => true),
  };
});

import portfolioQuantHandler from '@/api/_routes/portfolio/quant';
import healthHandler from '@/api/_routes/health';
import chatHandler from '@/api/_routes/ai/chat';
import briefHandler from '@/api/_routes/ai/brief';
import { withIdempotency } from '@/api/_lib/idempotency';

function makeCandles(days: number, drift: number) {
  const out = [];
  let price = 100;
  const start = Date.UTC(2026, 0, 1);
  for (let i = 0; i < days; i += 1) {
    price *= 1 + drift + ((i % 3) - 1) * 0.008;
    out.push({
      time: new Date(start + i * 86_400_000).toISOString(),
      open: price,
      high: price * 1.01,
      low: price * 0.99,
      close: Number(price.toFixed(2)),
      volume: 100000,
    });
  }
  return out;
}

describe('Audit regression fixes', () => {
  const savedGroq = process.env.GROQ_API_KEY;
  const savedGemini = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.GROQ_API_KEY;
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    if (savedGroq === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = savedGroq;
    if (savedGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedGemini;
  });

  it('maps HistoryCandle.time properly in GET /api/portfolio/quant (no perpetual insufficient_history)', async () => {
    H.sql = createFakeSql((query) => {
      if (query.includes('portfolio_holdings')) {
        return [
          { symbol: 'TCS', name: 'TCS', type: 'stock', exchange: 'NSE', scheme_code: null, quantity: 10, avg_price: 3500 },
        ];
      }
      return [];
    }).sql;
    H.getQuotes.mockResolvedValue([{ symbol: 'TCS.NS', price: 3800, status: 'live', isStale: false }]);
    H.getHistory.mockImplementation(async (sym: string) => ({
      candles: makeCandles(45, sym === '^NSEI' ? 0.001 : 0.0015),
    }));

    const res = createRes();
    await portfolioQuantHandler({ method: 'GET', headers: { authorization: 'Bearer tok' } } as unknown as ApiRequest, res);
    expect(res.statusCode).toBe(200);
    expect(res.json.quant.status).toBe('ok');
    expect(res.json.quant.alignedDays).toBeGreaterThanOrEqual(30);
    expect(typeof res.json.quant.betaVsNifty).toBe('number');
    expect(res.json.valuationBasis).toBe('live_or_cached');
  });

  it('avoids sparse-day survivorship bias in forecastCashflow90d variable spend', () => {
    const out = forecastCashflow90d({
      startDate: '2026-12-01',
      startingBalance: 100_000,
      recurring: [],
      recentTransactions: [
        { date: '2026-11-01', amount: 1_000, type: 'debit' },
        { date: '2026-11-30', amount: 1_000, type: 'debit' },
      ],
      horizonDays: 30,
    });
    // 2000 total across 30 calendar days ≈ 66.67/day, NOT 1000/day!
    expect(out.avgDailyVariableSpend).toBeGreaterThan(50);
    expect(out.avgDailyVariableSpend).toBeLessThan(80);
  });

  it('accepts POST /api/health?client_err=1 while rejecting plain POST /api/health with 405', async () => {
    const okRes = createRes();
    await healthHandler(
      {
        method: 'POST',
        url: '/api/health?client_err=1',
        headers: {},
        body: { message: 'Render crash PAN ABCDE1234F', route: '/expenses?token=x', component: 'ExpenseBook' },
      } as unknown as ApiRequest,
      okRes
    );
    expect(okRes.statusCode).toBe(200);
    expect(okRes.json.accepted).toBe(true);

    const badRes = createRes();
    await healthHandler({ method: 'POST', url: '/api/health', headers: {} } as unknown as ApiRequest, badRes);
    expect(badRes.statusCode).toBe(405);
  });

  it('returns deterministic calculator reply for tax/loan queries when AI is unconfigured, preserving 503 for generic chat', async () => {
    const taxRes = createRes();
    await chatHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok' },
        body: { messages: [{ role: 'user', content: 'Compare old vs new tax regime for 15 lakh with 80C' }] },
      } as unknown as ApiRequest,
      taxRes
    );
    expect(taxRes.statusCode).toBe(200);
    expect(taxRes.json.grounded).toBe(true);
    expect(taxRes.json.aiGenerated).toBe(false);
    expect(taxRes.json.toolCalls[0].tool).toBe('compare_tax_regimes');

    const helloRes = createRes();
    await chatHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok' },
        body: { messages: [{ role: 'user', content: 'Hello' }] },
      } as unknown as ApiRequest,
      helloRes
    );
    expect(helloRes.statusCode).toBe(503);
    expect(helloRes.json.code).toBe('AI_NOT_CONFIGURED');
  });

  it('computes real category_spike and subscription_hike anomalies in /api/ai/brief', async () => {
    const now = new Date();
    const mtd = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-05`;
    const prevDate = (monthsAgo: number) => {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 5));
      return d.toISOString().slice(0, 10);
    };

    H.sql = createFakeSql((query) => {
      if (query.includes('from public.transactions')) {
        return [
          { date: prevDate(2), merchant: 'Swiggy', amount: 2000, category: 'Food', type: 'debit', is_recurring: false },
          { date: prevDate(1), merchant: 'Swiggy', amount: 2000, category: 'Food', type: 'debit', is_recurring: false },
          { date: mtd, merchant: 'Swiggy', amount: 6000, category: 'Food', type: 'debit', is_recurring: false },
          { date: prevDate(1), merchant: 'Netflix', amount: 499, category: 'Entertainment', type: 'debit', is_recurring: true },
          { date: mtd, merchant: 'Netflix', amount: 649, category: 'Entertainment', type: 'debit', is_recurring: true },
        ];
      }
      return [];
    }).sql;
    H.getQuotes.mockResolvedValue([]);
    H.fetchNews.mockResolvedValue({ items: [], sources: [], fetchedAt: now.toISOString(), status: 'ok', isStale: false });

    const res = createRes();
    await briefHandler(
      { method: 'GET', url: '/api/ai/brief?edition=morning&refresh=1', headers: { authorization: 'Bearer tok' } } as unknown as ApiRequest,
      res
    );
    expect(res.statusCode).toBe(200);
    const codes = (res.json.anomalies as Array<{ code: string }>).map((a) => a.code);
    expect(codes).toContain('category_spike');
    expect(codes).toContain('subscription_hike');
  });

  it('re-reads newly claimed idempotency row after expired key deletion race', async () => {
    let selectCount = 0;
    H.sql = createFakeSql((query) => {
      if (query.includes('insert into public.idempotency_keys')) return [];
      if (query.includes('select request_hash')) {
        selectCount += 1;
        if (selectCount === 1) {
          return [{
            request_hash: 'old-hash',
            status: 'completed',
            response_status: 200,
            response_body: { stale: true },
            expires_at: '2020-01-01T00:00:00.000Z',
          }];
        }
        return [{
          request_hash: 'b10b6b77f863b52f59f9dc6cf3df00a38800c704f7be20f35742c572fb434766',
          status: 'in_progress',
          response_status: null,
          response_body: null,
          expires_at: '2099-01-01T00:00:00.000Z',
        }];
      }
      return [];
    }).sql;

    const res = createRes();
    await expect(
      withIdempotency(
        { method: 'POST', headers: { 'idempotency-key': 'race-key-123456' } } as unknown as ApiRequest,
        res,
        { userId: H.userId, endpoint: 'transactions:POST', payload: { amount: 100 } },
        async () => ({ status: 201, body: { ok: true } })
      )
    ).rejects.toMatchObject({ status: 409 });
    expect(selectCount).toBe(2);
  });
});
