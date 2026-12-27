import { describe, expect, it, vi } from 'vitest';
import { getQuotes, type CacheAdapter, type CacheLookup, type MarketQuote } from '@/api/_lib/marketProviders';

function sampleQuote(symbol: string, price: number): MarketQuote {
  return {
    symbol,
    name: symbol,
    price,
    previousClose: price - 10,
    change: 10,
    changePercent: (10 / (price - 10)) * 100,
    currency: 'INR',
    exchange: 'NSE',
    asOf: new Date().toISOString(),
    source: 'yahoo',
    isStale: false,
    status: 'live',
  };
}

describe('getQuotes batched cache IO', () => {
  it('uses one getMany call and one setMany call for mixed cache hits and misses', async () => {
    const now = new Date('2026-12-27T05:00:00.000Z');
    const cachedHit = sampleQuote('RELIANCE.NS', 2500);
    const getMany = vi.fn(async <T>(_keys: string[]): Promise<Map<string, CacheLookup<T>>> => {
      const m = new Map<string, CacheLookup<T>>();
      m.set('quote:v1:RELIANCE.NS', {
        payload: cachedHit as unknown as T,
        source: 'yahoo',
        fetchedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 60_000).toISOString(),
        isStale: false,
      });
      return m;
    });
    const setMany = vi.fn(async () => true);
    const cache: CacheAdapter = {
      get: vi.fn(async () => null),
      set: vi.fn(async () => true),
      getMany: getMany as CacheAdapter['getMany'],
      setMany,
    };

    const fetchImpl = vi.fn(async (url: string) => {
      const sym = url.includes('TCS.NS') ? 'TCS.NS' : 'INFY.NS';
      const price = sym === 'TCS.NS' ? 3900 : 1800;
      return new Response(
        JSON.stringify({
          chart: {
            result: [
              {
                meta: {
                  symbol: sym,
                  shortName: sym,
                  regularMarketPrice: price,
                  chartPreviousClose: price - 20,
                  currency: 'INR',
                  exchangeName: 'NSI',
                  regularMarketTime: Math.floor(now.getTime() / 1000),
                },
                timestamp: [Math.floor(now.getTime() / 1000)],
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });

    const quotes = await getQuotes(['RELIANCE.NS', 'TCS.NS', 'INFY.NS', 'TCS.NS'], {
      cache,
      fetchImpl,
      now,
    });

    expect(getMany).toHaveBeenCalledTimes(1);
    expect(getMany).toHaveBeenCalledWith([
      'quote:v1:RELIANCE.NS',
      'quote:v1:TCS.NS',
      'quote:v1:INFY.NS',
    ]);
    expect(setMany).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2); // duplicate TCS.NS coalesced, RELIANCE.NS hit cache
    expect(cache.get).not.toHaveBeenCalled();
    expect(quotes.map((q) => [q.symbol, q.price])).toEqual([
      ['RELIANCE.NS', 2500],
      ['TCS.NS', 3900],
      ['INFY.NS', 1800],
      ['TCS.NS', 3900],
    ]);
  });
});
