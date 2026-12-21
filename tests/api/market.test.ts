import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkPublicRateLimit,
  resetPublicRateLimitsForTests,
} from '@/api/_lib/rateLimit';
import {
  getQuote,
  normalizeSymbol,
  type CacheAdapter,
} from '@/api/_lib/marketProviders';
import quoteHandler from '@/api/_routes/market/quote';
import indicesHandler from '@/api/_routes/market/indices';
import historyHandler from '@/api/_routes/market/history';
import actionsHandler from '@/api/_routes/market/actions';
import searchHandler from '@/api/_routes/market/search';
import mfSearchHandler from '@/api/_routes/mf/search';
import mfDetailHandler from '@/api/_routes/mf/[code]';

const OPEN_TIME = new Date('2026-12-21T06:00:00.000Z'); // Mon 11:30 IST
const QUOTE_TS_SEC = Math.floor(new Date('2026-12-21T05:59:30.000Z').getTime() / 1000);
const QUOTE_TS_ISO = new Date(QUOTE_TS_SEC * 1000).toISOString();
let ipCounter = 10;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function yahooChart(symbol: string, overrides: Record<string, unknown> = {}) {
  return {
    chart: {
      result: [
        {
          meta: {
            symbol,
            shortName: 'Reliance Industries',
            longName: 'Reliance Industries Limited',
            regularMarketPrice: 2890.5,
            chartPreviousClose: 2875,
            regularMarketTime: QUOTE_TS_SEC,
            currency: 'INR',
            exchangeName: 'NSI',
            timezone: 'Asia/Kolkata',
            ...overrides,
          },
          timestamp: [QUOTE_TS_SEC],
          indicators: { quote: [{ close: [2890.5] }] },
        },
      ],
      error: null,
    },
  };
}

function createRes() {
  const headers: Record<string, string> = {};
  let body = '';
  let ended = false;
  const res = {
    statusCode: 200,
    get headersSent() {
      return ended;
    },
    get writableEnded() {
      return ended;
    },
    setHeader(name: string, value: string | number | readonly string[]) {
      headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
    },
    getHeader(name: string) {
      return headers[name.toLowerCase()];
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) body += chunk.toString();
      ended = true;
    },
    get body() {
      return body;
    },
    get json() {
      return body ? JSON.parse(body) : undefined;
    },
    get headers() {
      return headers;
    },
  };
  return res;
}

async function call(
  handler: (req: any, res: any) => Promise<void> | void,
  path: string,
  method = 'GET'
) {
  const req = new Request(`https://app.example.test${path}`, {
    method,
    headers: { 'x-forwarded-for': `10.0.0.${ipCounter++}` },
  });
  const res = createRes();
  await handler(req, res);
  return res;
}

function createMemoryCache() {
  const store = new Map<
    string,
    { payload: unknown; source: string | null; fetchedAt: string; expiresAt: string }
  >();
  const adapter: CacheAdapter = {
    async get<T>(key: string) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        ...entry,
        payload: entry.payload as T,
        isStale: new Date(entry.expiresAt).getTime() <= Date.now(),
      };
    },
    async set(key, payload, ttlSeconds, source = null) {
      const now = Date.now();
      store.set(key, {
        payload: structuredClone(payload),
        source: source ?? null,
        fetchedAt: new Date(now).toISOString(),
        expiresAt: new Date(now + ttlSeconds * 1000).toISOString(),
      });
      return true;
    },
  };
  return {
    adapter,
    expireAll() {
      for (const entry of store.values()) {
        entry.expiresAt = new Date(Date.now() - 1000).toISOString();
      }
    },
    get size() {
      return store.size;
    },
    keys: () => [...store.keys()],
  };
}

beforeEach(() => {
  resetPublicRateLimitsForTests();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(OPEN_TIME);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('public rate limiting', () => {
  it('enforces per-IP buckets and resets after the window', () => {
    resetPublicRateLimitsForTests();
    const req = { headers: { 'x-forwarded-for': '198.51.100.7, 10.0.0.1' } };
    expect(checkPublicRateLimit(req, 'market:test', 2, 60).allowed).toBe(true);
    expect(checkPublicRateLimit(req, 'market:test', 2, 60).allowed).toBe(true);
    expect(checkPublicRateLimit(req, 'market:test', 2, 60).allowed).toBe(false);
    const other = { headers: { 'x-forwarded-for': '198.51.100.8' } };
    expect(checkPublicRateLimit(other, 'market:test', 2, 60).allowed).toBe(true);
  });
});

describe('normalizeSymbol', () => {
  it('accepts NSE/BSE/US and index symbols and uppercases them', () => {
    expect(normalizeSymbol('reliance.ns')).toBe('RELIANCE.NS');
    expect(normalizeSymbol(' TCS.BO ')).toBe('TCS.BO');
    expect(normalizeSymbol('^nsei')).toBe('^NSEI');
    expect(normalizeSymbol('aapl')).toBe('AAPL');
    expect(normalizeSymbol('m&m.ns')).toBe('M&M.NS');
    expect(normalizeSymbol('bajaj-auto.ns')).toBe('BAJAJ-AUTO.NS');
  });

  it('rejects injection-like and malformed symbols', () => {
    for (const bad of [
      '',
      '   ',
      '../etc/passwd',
      'javascript:alert(1)',
      'reliance ns',
      'a/b',
      'x'.repeat(40),
      'RELIANCE.NS?x=1',
      'RELIANCE.NS&foo=bar',
    ]) {
      expect(normalizeSymbol(bad), bad).toBeNull();
    }
  });
});

describe('GET /api/market/quote', () => {
  it('returns a normalized live quote from Yahoo chart data with public cache headers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(yahooChart('RELIANCE.NS')))
    );
    const res = await call(quoteHandler, '/api/market/quote?symbols=reliance.ns');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toContain('public');
    expect(res.headers['cache-control']).toContain('s-maxage=60');
    expect(res.body).not.toContain('23151.09');
    expect(res.body).not.toContain('74563.92');
    expect(res.json).toMatchObject({
      source: 'yahoo',
      isStale: false,
      quotes: [
        {
          symbol: 'RELIANCE.NS',
          name: 'Reliance Industries',
          price: 2890.5,
          previousClose: 2875,
          currency: 'INR',
          asOf: QUOTE_TS_ISO,
          source: 'yahoo',
          isStale: false,
          status: 'live',
        },
      ],
    });
    expect(res.json.quotes[0].change).toBeCloseTo(15.5, 5);
    expect(res.json.quotes[0].changePercent).toBeCloseTo((15.5 / 2875) * 100, 5);
  });

  it('returns unavailable with null price when the upstream returns 429 and cache is empty', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Too Many Requests', { status: 429 }))
    );
    const res = await call(quoteHandler, '/api/market/quote?symbols=RELIANCE.NS');
    expect(res.statusCode).toBe(200);
    expect(res.json.quotes[0]).toMatchObject({
      symbol: 'RELIANCE.NS',
      price: null,
      previousClose: null,
      change: null,
      changePercent: null,
      asOf: null,
      status: 'unavailable',
      isStale: false,
    });
    // No fabricated fallback numbers anywhere in the payload.
    expect(res.body).not.toMatch(/23151\.09|74563\.92|1000\b/);
  });

  it('rejects missing, invalid, or too many symbols with 400', async () => {
    const missing = await call(quoteHandler, '/api/market/quote');
    expect(missing.statusCode).toBe(400);
    expect(missing.json.code).toBe('VALIDATION_ERROR');

    const invalid = await call(quoteHandler, '/api/market/quote?symbols=../evil');
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json.code).toBe('VALIDATION_ERROR');

    const tooMany = await call(
      quoteHandler,
      `/api/market/quote?symbols=${Array.from({ length: 21 }, (_, i) => `SYM${i}.NS`).join(',')}`
    );
    expect(tooMany.statusCode).toBe(400);
  });

  it('rejects non-GET methods', async () => {
    const res = await call(quoteHandler, '/api/market/quote?symbols=RELIANCE.NS', 'POST');
    expect(res.statusCode).toBe(405);
  });
});

describe('market quote resilience', () => {
  it('serves the last cached quote with isStale=true and original asOf after upstream 429', async () => {
    const cache = createMemoryCache();
    let fail = false;
    const fetchImpl = vi.fn(async () => {
      if (fail) return new Response('rate limited', { status: 429 });
      return jsonResponse(yahooChart('RELIANCE.NS'));
    });

    const fresh = await getQuote('RELIANCE.NS', {
      fetchImpl,
      cache: cache.adapter,
      now: OPEN_TIME,
    });
    expect(fresh).toMatchObject({
      price: 2890.5,
      status: 'live',
      isStale: false,
      asOf: QUOTE_TS_ISO,
    });
    expect(cache.size).toBe(1);

    cache.expireAll();
    fail = true;
    const later = new Date(OPEN_TIME.getTime() + 5 * 60_000);
    const stale = await getQuote('RELIANCE.NS', {
      fetchImpl,
      cache: cache.adapter,
      now: later,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(stale.price).toBe(2890.5);
    expect(stale.asOf).toBe(QUOTE_TS_ISO);
    expect(stale.isStale).toBe(true);
    expect(stale.status).toBe('delayed');
  });

  it('does not cache unavailable results and treats malformed upstream payloads as unavailable', async () => {
    const cache = createMemoryCache();
    const fetchImpl = vi.fn(async () => jsonResponse({ chart: { result: [{ meta: {} }] } }));
    const quote = await getQuote('TCS.NS', {
      fetchImpl,
      cache: cache.adapter,
      now: OPEN_TIME,
    });
    expect(quote).toMatchObject({
      symbol: 'TCS.NS',
      price: null,
      status: 'unavailable',
      isStale: false,
      asOf: null,
    });
    expect(cache.size).toBe(0);
  });

  it('marks fresh quotes as last_close when NSE is closed', async () => {
    const cache = createMemoryCache();
    const sunday = new Date('2026-12-20T06:00:00.000Z');
    const fetchImpl = vi.fn(async () => jsonResponse(yahooChart('RELIANCE.NS')));
    const quote = await getQuote('RELIANCE.NS', {
      fetchImpl,
      cache: cache.adapter,
      now: sunday,
    });
    expect(quote.price).toBe(2890.5);
    expect(quote.status).toBe('last_close');
    expect(quote.isStale).toBe(false);
  });
});

describe('GET /api/market/indices', () => {
  it('returns all five benchmark indices with live IST market status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        const symbol = decodeURIComponent(url.pathname.split('/').pop() ?? '');
        const price = symbol === '^NSEI' ? 25840.25 : 1000 + symbol.length;
        return jsonResponse(
          yahooChart(symbol, {
            shortName: symbol,
            regularMarketPrice: price,
            chartPreviousClose: price - 10,
          })
        );
      })
    );
    const res = await call(indicesHandler, '/api/market/indices');
    expect(res.statusCode).toBe(200);
    expect(res.json.source).toBe('yahoo');
    expect(res.json.isStale).toBe(false);
    expect(res.json.marketStatus.status).toBe('open');
    expect(res.json.indices).toHaveLength(5);
    expect(res.json.indices.map((q: any) => q.symbol)).toEqual([
      '^NSEI',
      '^BSESN',
      '^NSEBANK',
      '^CNXMIDCAP',
      '^INDIAVIX',
    ]);
    expect(res.json.indices[0].price).toBe(25840.25);
    expect(res.json.indices[0].status).toBe('live');
  });

  it('returns unavailable indices instead of fake values when all upstreams fail', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })));
    const res = await call(indicesHandler, '/api/market/indices');
    expect(res.statusCode).toBe(200);
    expect(res.json.indices).toHaveLength(5);
    for (const quote of res.json.indices) {
      expect(quote.price).toBeNull();
      expect(quote.status).toBe('unavailable');
    }
  });
});

describe('GET /api/market/history', () => {
  it('returns sanitized OHLCV candles and drops incomplete rows', async () => {
    const t1 = 1798000000;
    const t2 = 1798086400;
    const t3 = 1798172800;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          chart: {
            result: [
              {
                meta: {
                  symbol: 'RELIANCE.NS',
                  currency: 'INR',
                  exchangeName: 'NSI',
                  timezone: 'Asia/Kolkata',
                },
                timestamp: [t3, t1, t2],
                indicators: {
                  quote: [
                    {
                      open: [2900, 2850, 2860],
                      high: [2910, 2870, 2880],
                      low: [2890, 2840, 2855],
                      close: [2905, 2865, 2870],
                      volume: [1200000, 900000, null],
                    },
                  ],
                },
              },
            ],
            error: null,
          },
        })
      )
    );
    const res = await call(historyHandler, '/api/market/history?period=1mo&interval=1d&symbol=reliance.ns');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toContain('s-maxage=21600');
    expect(res.json).toMatchObject({
      symbol: 'RELIANCE.NS',
      period: '1mo',
      interval: '1d',
      status: 'ok',
      isStale: false,
      source: 'yahoo',
    });
    expect(res.json.candles).toHaveLength(3);
    expect(res.json.candles.map((c: any) => c.time)).toEqual([
      new Date(t1 * 1000).toISOString(),
      new Date(t2 * 1000).toISOString(),
      new Date(t3 * 1000).toISOString(),
    ]);
    expect(res.json.candles[0]).toMatchObject({
      open: 2850,
      high: 2870,
      low: 2840,
      close: 2865,
      volume: 900000,
    });
    expect(res.json.candles[1].volume).toBeNull();
    expect(res.json.candles[2]).toMatchObject({
      open: 2900,
      high: 2910,
      low: 2890,
      close: 2905,
      volume: 1200000,
    });
  });

  it('returns unavailable with empty candles when upstream fails and cache is empty', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 429 })));
    const res = await call(historyHandler, '/api/market/history?symbol=RELIANCE.NS');
    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      symbol: 'RELIANCE.NS',
      candles: [],
      status: 'unavailable',
      isStale: false,
      asOf: null,
    });
  });

  it('rejects invalid symbol, period, or interval with 400', async () => {
    const badSymbol = await call(historyHandler, '/api/market/history?symbol=../x');
    expect(badSymbol.statusCode).toBe(400);
    const badPeriod = await call(historyHandler, '/api/market/history?symbol=RELIANCE.NS&period=999y');
    expect(badPeriod.statusCode).toBe(400);
    const badInterval = await call(historyHandler, '/api/market/history?symbol=RELIANCE.NS&interval=7s');
    expect(badInterval.statusCode).toBe(400);
  });
});

describe('GET /api/market/actions', () => {
  it('returns normalized dividends and splits sorted newest first', async () => {
    const divNew = Math.floor(new Date('2026-08-14T06:30:00Z').getTime() / 1000);
    const divOld = Math.floor(new Date('2026-05-01T06:30:00Z').getTime() / 1000);
    const splitTs = Math.floor(new Date('2024-10-28T06:30:00Z').getTime() / 1000);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          chart: {
            result: [
              {
                meta: { symbol: 'RELIANCE.NS', currency: 'INR' },
                events: {
                  dividends: {
                    [divOld]: { amount: 5, date: divOld },
                    [divNew]: { amount: 6, date: divNew },
                  },
                  splits: {
                    [splitTs]: { numerator: 2, denominator: 1, date: splitTs, splitRatio: '2:1' },
                  },
                },
              },
            ],
            error: null,
          },
        })
      )
    );
    const res = await call(actionsHandler, '/api/market/actions?symbols=RELIANCE.NS');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toContain('s-maxage=86400');
    expect(res.json.isStale).toBe(false);
    expect(res.json.actions).toHaveLength(1);
    expect(res.json.actions[0]).toMatchObject({
      symbol: 'RELIANCE.NS',
      status: 'ok',
      source: 'yahoo',
      isStale: false,
    });
    expect(res.json.actions[0].dividends).toEqual([
      { date: '2026-08-14', amount: 6 },
      { date: '2026-05-01', amount: 5 },
    ]);
    expect(res.json.actions[0].splits).toEqual([
      { date: '2024-10-28', numerator: 2, denominator: 1, ratio: '2:1' },
    ]);
  });

  it('returns unavailable when upstream is rate limited and cache is empty', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('429', { status: 429 })));
    const res = await call(actionsHandler, '/api/market/actions?symbols=INFY.NS');
    expect(res.statusCode).toBe(200);
    expect(res.json.actions[0]).toMatchObject({
      symbol: 'INFY.NS',
      dividends: [],
      splits: [],
      status: 'unavailable',
      asOf: null,
    });
  });

  it('rejects invalid symbols with 400', async () => {
    const res = await call(actionsHandler, '/api/market/actions?symbols=javascript:alert(1)');
    expect(res.statusCode).toBe(400);
  });
});

describe('GET /api/mf/search', () => {
  it('returns normalized AMFI search results', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse([
          {
            schemeCode: 122639,
            schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
            isinGrowth: 'INF879O01019',
            isinDivReinvestment: null,
          },
        ])
      )
    );
    const res = await call(mfSearchHandler, '/api/mf/search?q=parag');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toContain('s-maxage=86400');
    expect(res.json).toMatchObject({
      query: 'parag',
      source: 'amfi',
      status: 'ok',
      isStale: false,
      results: [
        {
          schemeCode: 122639,
          schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
          isinGrowth: 'INF879O01019',
          isinDivReinvestment: null,
        },
      ],
    });
  });

  it('returns unavailable empty results when AMFI fails and rejects missing query', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })));
    const res = await call(mfSearchHandler, '/api/mf/search?q=axis');
    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      query: 'axis',
      results: [],
      status: 'unavailable',
      isStale: false,
    });
    const missing = await call(mfSearchHandler, '/api/mf/search');
    expect(missing.statusCode).toBe(400);
  });
});

describe('GET /api/mf/[code]', () => {
  const detailPayload = {
    meta: {
      fund_house: 'PPFAS Mutual Fund',
      scheme_type: 'Open Ended Schemes',
      scheme_category: 'Equity Scheme - Flexi Cap Fund',
      scheme_code: 122639,
      scheme_name: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
      isin_growth: 'INF879O01019',
      isin_div_reinvestment: null,
    },
    data: [
      { date: '18-12-2026', nav: '42.4012' },
      { date: '19-12-2026', nav: '42.5678' },
      { date: '17-12-2026', nav: 'not-a-number' },
    ],
  };

  it('returns normalized latest NAV and history from AMFI', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(detailPayload)));
    const res = await call(mfDetailHandler, '/api/mf/122639');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toContain('s-maxage=21600');
    expect(res.json).toMatchObject({
      schemeCode: 122639,
      schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
      schemeCategory: 'Equity Scheme - Flexi Cap Fund',
      fundHouse: 'PPFAS Mutual Fund',
      schemeType: 'Open Ended Schemes',
      isinGrowth: 'INF879O01019',
      nav: 42.5678,
      navDate: '19-12-2026',
      status: 'ok',
      source: 'amfi',
      isStale: false,
    });
    expect(res.json.history).toEqual([
      { date: '19-12-2026', nav: 42.5678 },
      { date: '18-12-2026', nav: 42.4012 },
    ]);
  });

  it('supports Vercel-style req.query.code', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(detailPayload)));
    const res = createRes();
    await (mfDetailHandler as any)(
      { method: 'GET', headers: {}, query: { code: '122639' } },
      res
    );
    expect(res.statusCode).toBe(200);
    expect(res.json.schemeCode).toBe(122639);
  });

  it('returns unavailable without fake NAV when upstream fails and cache is empty', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('429', { status: 429 })));
    const res = await call(mfDetailHandler, '/api/mf/120503');
    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      schemeCode: 120503,
      schemeName: null,
      nav: null,
      navDate: null,
      history: [],
      status: 'unavailable',
      isStale: false,
      asOf: null,
    });
  });

  it('rejects non-numeric scheme codes with 400', async () => {
    const res = await call(mfDetailHandler, '/api/mf/../etc');
    expect([400, 404]).toContain(res.statusCode);
    const bad = createRes();
    await (mfDetailHandler as any)({ method: 'GET', headers: {}, query: { code: 'abc' } }, bad);
    expect(bad.statusCode).toBe(400);
    expect(bad.json.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/market/search', () => {
  it('combines Yahoo and AMFI results and filters unsafe symbols', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('query1.finance.yahoo.com/v1/finance/search')) {
          return jsonResponse({
            quotes: [
              {
                symbol: 'RELIANCE.NS',
                shortname: 'Reliance Industries',
                exchange: 'NSI',
                exchDisp: 'NSE',
                quoteType: 'EQUITY',
              },
              {
                symbol: 'javascript:alert(1)',
                shortname: 'Evil',
                quoteType: 'EQUITY',
              },
              {
                symbol: 'RELIANCE.NS',
                shortname: 'Reliance duplicate',
                quoteType: 'EQUITY',
              },
            ],
          });
        }
        if (url.includes('api.mfapi.in/mf/search')) {
          return jsonResponse([
            { schemeCode: 122639, schemeName: 'Parag Parikh Flexi Cap Fund', isinGrowth: null },
          ]);
        }
        return new Response('not found', { status: 404 });
      })
    );
    const res = await call(searchHandler, '/api/market/search?q=reliance');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toContain('s-maxage=86400');
    expect(res.json).toMatchObject({
      query: 'reliance',
      status: 'ok',
      isStale: false,
      sources: { yahoo: true, amfi: true },
    });
    expect(res.json.results.some((r: any) => r.symbol === 'javascript:alert(1)')).toBe(false);
    const yahoo = res.json.results.filter((r: any) => r.source === 'yahoo');
    expect(yahoo).toHaveLength(1);
    expect(yahoo[0]).toMatchObject({
      id: 'yahoo:RELIANCE.NS',
      symbol: 'RELIANCE.NS',
      name: 'Reliance Industries',
      type: 'EQUITY',
    });
    const amfi = res.json.results.find((r: any) => r.source === 'amfi');
    expect(amfi).toMatchObject({
      id: 'amfi:122639',
      symbol: '122639',
      schemeCode: 122639,
      type: 'MUTUAL_FUND',
    });
  });

  it('degrades gracefully when one source fails and reports unavailable when all fail', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('api.mfapi.in/mf/search')) {
          return jsonResponse([{ schemeCode: 120503, schemeName: 'Axis ELSS Tax Saver' }]);
        }
        return new Response('rate limited', { status: 429 });
      })
    );
    const partial = await call(searchHandler, '/api/market/search?q=axis');
    expect(partial.statusCode).toBe(200);
    expect(partial.json).toMatchObject({
      status: 'ok',
      sources: { yahoo: false, amfi: true },
      isStale: false,
    });
    expect(partial.json.results).toHaveLength(1);

    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })));
    const down = await call(searchHandler, '/api/market/search?q=yes');
    expect(down.statusCode).toBe(200);
    expect(down.json).toMatchObject({
      results: [],
      status: 'unavailable',
      sources: { yahoo: false, amfi: false },
    });
  });

  it('rejects missing query with 400', async () => {
    const res = await call(searchHandler, '/api/market/search');
    expect(res.statusCode).toBe(400);
  });
});
