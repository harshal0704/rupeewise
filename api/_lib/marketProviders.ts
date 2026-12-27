import { XMLParser } from 'fast-xml-parser';
import { getCached, getCachedMany, setCached, setCachedMany } from './cache';
import { getISTParts, getNseMarketStatus, isMarketOpenIST, safeUrl } from '../../lib/format';

export type QuoteStatus = 'live' | 'delayed' | 'last_close' | 'unavailable';

export interface MarketQuote {
  symbol: string;
  name: string | null;
  price: number | null;
  previousClose: number | null;
  change: number | null;
  changePercent: number | null;
  currency: string;
  exchange: string | null;
  asOf: string | null;
  source: 'yahoo';
  isStale: boolean;
  status: QuoteStatus;
}

export interface CacheLookup<T> {
  payload: T;
  source: string | null;
  fetchedAt: string;
  expiresAt: string;
  isStale: boolean;
}

export interface CacheAdapter {
  get<T>(key: string): Promise<CacheLookup<T> | null>;
  set(
    key: string,
    payload: unknown,
    ttlSeconds: number,
    source?: string | null
  ): Promise<boolean>;
  getMany?<T>(keys: string[]): Promise<Map<string, CacheLookup<T>>>;
  setMany?(
    entries: Array<{ key: string; payload: unknown; ttlSeconds: number; source?: string | null }>
  ): Promise<boolean>;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ProviderOptions {
  fetchImpl?: FetchLike;
  now?: Date;
  cache?: CacheAdapter;
  timeoutMs?: number;
}

const defaultCache: CacheAdapter = {
  async get<T>(key: string) {
    const entry = await getCached<T>(key, { allowStale: true });
    if (!entry) return null;
    return {
      payload: entry.payload,
      source: entry.source,
      fetchedAt: entry.fetchedAt,
      expiresAt: entry.expiresAt,
      isStale: entry.isStale,
    };
  },
  async set(key, payload, ttlSeconds, source = null) {
    return setCached(key, payload, ttlSeconds, source);
  },
  async getMany<T>(keys: string[]) {
    const entries = await getCachedMany<T>(keys, { allowStale: true });
    const out = new Map<string, CacheLookup<T>>();
    for (const [k, entry] of entries) {
      out.set(k, {
        payload: entry.payload,
        source: entry.source,
        fetchedAt: entry.fetchedAt,
        expiresAt: entry.expiresAt,
        isStale: entry.isStale,
      });
    }
    return out;
  },
  async setMany(entries) {
    return setCachedMany(entries);
  },
};

function defaultFetch(input: string, init?: RequestInit): Promise<Response> {
  return fetch(input, init);
}

const YAHOO_CHART_BASE = 'https://query1.finance.yahoo.com/v8/finance/chart/';
const YAHOO_SEARCH_URL = 'https://query1.finance.yahoo.com/v1/finance/search';
const AMFI_SEARCH_BASE = 'https://api.mfapi.in/mf/search';
const AMFI_DETAIL_BASE = 'https://api.mfapi.in/mf/';
const MAX_UPSTREAM_CHARS = 2_000_000;
const USER_AGENT = 'Mozilla/5.0 (compatible; RupeeWise/2.0; +https://rupeewise.harshal.pro)';
const DEFAULT_TIMEOUT_MS = 8_000;

export const INDEX_SYMBOLS = [
  '^NSEI',
  '^BSESN',
  '^NSEBANK',
  '^CNXMIDCAP',
  '^INDIAVIX',
] as const;

const SYMBOL_RE = /^[A-Z0-9^][A-Z0-9.&\-]{0,28}$/;

/** Validate and uppercase a market symbol; rejects URL/injection characters. */
export function normalizeSymbol(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed || trimmed.includes('..') || !SYMBOL_RE.test(trimmed)) return null;
  return trimmed;
}

/** Validate an AMFI scheme code (1–8 digits). */
export function normalizeSchemeCode(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const value = String(raw).trim();
  if (!/^\d{1,8}$/.test(value)) return null;
  const code = Number(value);
  return Number.isSafeInteger(code) && code > 0 ? code : null;
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function finitePositive(value: unknown): number | null {
  const n = finiteNumber(value);
  return n !== null && n > 0 ? n : null;
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function inferCurrency(symbol: string): string {
  if (symbol.startsWith('^') || /\.(NS|BO)$/i.test(symbol)) return 'INR';
  return 'USD';
}

function lastFiniteNumber(values: unknown): number | null {
  if (!Array.isArray(values)) return null;
  for (let i = values.length - 1; i >= 0; i--) {
    const n = finiteNumber(values[i]);
    if (n !== null) return n;
  }
  return null;
}

function lastPositive(values: unknown): number | null {
  if (!Array.isArray(values)) return null;
  for (let i = values.length - 1; i >= 0; i--) {
    const n = finitePositive(values[i]);
    if (n !== null) return n;
  }
  return null;
}

function ymdIST(date: Date): string {
  return getISTParts(date).ymd;
}

const TRANSIENT_UPSTREAM_STATUSES = new Set([429, 502, 503, 504]);

async function fetchText(
  fetchImpl: FetchLike,
  url: string,
  opts: { timeoutMs?: number; accept?: string; retries?: number } = {}
): Promise<string | null> {
  // Default 0 retries to stay polite to upstream rate limits and fall back immediately to stale cache.
  const maxAttempts = Math.max(1, (opts.retries ?? 0) + 1);
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: opts.accept ?? 'application/json, text/plain, */*',
          'Accept-Language': 'en-IN,en;q=0.9',
        },
      });
      if (!res) return null;
      if (!res.ok) {
        if (TRANSIENT_UPSTREAM_STATUSES.has(res.status) && attempt < maxAttempts - 1) {
          await new Promise((r) => setTimeout(r, 120 * (attempt + 1)));
          continue;
        }
        return null;
      }
      const text = await res.text();
      if (!text || text.length > MAX_UPSTREAM_CHARS) return null;
      return text;
    } catch {
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 120 * (attempt + 1)));
        continue;
      }
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function fetchJson<T = unknown>(
  fetchImpl: FetchLike,
  url: string,
  opts: { timeoutMs?: number } = {}
): Promise<T | null> {
  const text = await fetchText(fetchImpl, url, opts);
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

const inflightResolves = new Map<string, Promise<unknown>>();

async function resolveCached<T>(
  key: string,
  ttlSeconds: number,
  source: string,
  opts: ProviderOptions,
  fetcher: (fetchImpl: FetchLike) => Promise<T | null>,
  decorateFresh: (payload: T) => T,
  decorateStale: (payload: T) => T
): Promise<{ data: T | null; isStale: boolean }> {
  const cache = opts.cache ?? defaultCache;
  let entry: CacheLookup<T> | null = null;
  try {
    entry = await cache.get<T>(key);
  } catch {
    entry = null;
  }

  if (entry && !entry.isStale) {
    return { data: decorateFresh(entry.payload), isStale: false };
  }

  // Only singleflight-coalesce default production fetches so isolated unit tests with custom fetchImpl never share state.
  const canCoalesce = !opts.fetchImpl && !opts.cache;
  const runFetch = async (): Promise<T | null> => {
    const fetchImpl = opts.fetchImpl ?? defaultFetch;
    let fresh: T | null = null;
    try {
      fresh = await fetcher(fetchImpl);
    } catch {
      fresh = null;
    }
    if (fresh !== null) {
      try {
        await cache.set(key, fresh, ttlSeconds, source);
      } catch {
        // Cache write failures are non-fatal.
      }
    }
    return fresh;
  };

  let fresh: T | null = null;
  if (canCoalesce) {
    let inflight = inflightResolves.get(key) as Promise<T | null> | undefined;
    if (!inflight) {
      inflight = runFetch().finally(() => {
        inflightResolves.delete(key);
      });
      inflightResolves.set(key, inflight);
    }
    fresh = await inflight;
  } else {
    fresh = await runFetch();
  }

  if (fresh !== null) {
    return { data: decorateFresh(fresh), isStale: false };
  }

  if (entry) {
    return { data: decorateStale(entry.payload), isStale: true };
  }

  return { data: null, isStale: false };
}

/* ------------------------------------------------------------------ */
/* Quotes                                                              */
/* ------------------------------------------------------------------ */

export function quoteTtlSeconds(now: Date = new Date()): number {
  return isMarketOpenIST(now) ? 60 : 900;
}

function resolveQuoteStatus(
  asOf: string | null,
  now: Date,
  isStale: boolean
): QuoteStatus {
  if (!isMarketOpenIST(now)) return 'last_close';
  if (isStale) return 'delayed';
  if (!asOf) return 'delayed';
  const timestamp = new Date(asOf).getTime();
  if (!Number.isFinite(timestamp)) return 'delayed';
  const ageMs = now.getTime() - timestamp;
  if (ageMs <= 5 * 60_000) return 'live';
  if (ageMs <= 60 * 60_000) return 'delayed';
  return 'last_close';
}

function unavailableQuote(symbol: string): MarketQuote {
  return {
    symbol,
    name: null,
    price: null,
    previousClose: null,
    change: null,
    changePercent: null,
    currency: inferCurrency(symbol),
    exchange: null,
    asOf: null,
    source: 'yahoo',
    isStale: false,
    status: 'unavailable',
  };
}

async function fetchYahooChartResult(
  symbol: string,
  query: string,
  fetchImpl: FetchLike,
  timeoutMs?: number
): Promise<Record<string, unknown> | null> {
  const url = `${YAHOO_CHART_BASE}${encodeURIComponent(symbol)}?${query}`;
  const json = await fetchJson<{
    chart?: { result?: unknown[] | null };
  }>(fetchImpl, url, { timeoutMs });
  const results = json?.chart?.result;
  if (!Array.isArray(results) || results.length === 0) return null;
  const first = results[0];
  return first && typeof first === 'object' ? (first as Record<string, unknown>) : null;
}

function parseChartQuote(
  symbol: string,
  result: Record<string, unknown>,
  now: Date
): MarketQuote | null {
  const meta = result.meta;
  if (!meta || typeof meta !== 'object') return null;
  const m = meta as Record<string, unknown>;

  const price =
    finitePositive(m.regularMarketPrice) ??
    lastPositive(
      (result.indicators as { quote?: Array<{ close?: unknown }> } | undefined)?.quote?.[0]
        ?.close
    );
  if (price === null) return null;

  const previousClose =
    finitePositive(m.chartPreviousClose) ?? finitePositive(m.previousClose);
  const change = previousClose !== null ? price - previousClose : null;
  const changePercent =
    previousClose !== null && change !== null ? (change / previousClose) * 100 : null;

  const marketTime =
    finiteNumber(m.regularMarketTime) ?? lastFiniteNumber(result.timestamp);
  const asOf =
    marketTime !== null && marketTime > 0
      ? new Date(marketTime * 1000).toISOString()
      : now.toISOString();

  return {
    symbol,
    name: nonEmptyString(m.shortName) ?? nonEmptyString(m.longName),
    price,
    previousClose,
    change,
    changePercent,
    currency: nonEmptyString(m.currency) ?? inferCurrency(symbol),
    exchange: nonEmptyString(m.exchangeName) ?? nonEmptyString(m.fullExchangeName),
    asOf,
    source: 'yahoo',
    isStale: false,
    status: resolveQuoteStatus(asOf, now, false),
  };
}

export async function getQuote(
  symbol: string,
  options: ProviderOptions = {}
): Promise<MarketQuote> {
  const normalized = normalizeSymbol(symbol);
  if (!normalized) return unavailableQuote(typeof symbol === 'string' ? symbol.slice(0, 30) : '');

  const now = options.now ?? new Date();
  const ttl = quoteTtlSeconds(now);
  const key = `quote:v1:${normalized}`;

  const { data } = await resolveCached<MarketQuote>(
    key,
    ttl,
    'yahoo',
    options,
    async (fetchImpl) => {
      const result = await fetchYahooChartResult(
        normalized,
        'range=1d&interval=1d',
        fetchImpl,
        options.timeoutMs
      );
      if (!result) return null;
      return parseChartQuote(normalized, result, now);
    },
    (quote) => ({
      ...quote,
      isStale: false,
      status: resolveQuoteStatus(quote.asOf, now, false),
    }),
    (quote) => ({
      ...quote,
      isStale: true,
      status: resolveQuoteStatus(quote.asOf, now, true),
    })
  );

  return data ?? unavailableQuote(normalized);
}

export async function getQuotes(
  symbols: string[],
  options: ProviderOptions = {}
): Promise<MarketQuote[]> {
  if (symbols.length === 0) return [];
  const cache = options.cache ?? defaultCache;
  // When a custom cache adapter omits getMany/setMany, delegate directly to getQuote.
  if (symbols.length === 1 || typeof cache.getMany !== 'function') {
    return Promise.all(symbols.map((symbol) => getQuote(symbol, options)));
  }

  const now = options.now ?? new Date();
  const ttl = quoteTtlSeconds(now);
  const normalizedList = symbols.map((s) => normalizeSymbol(s));
  const uniqueSymbols = [...new Set(normalizedList.filter((s): s is string => s !== null))];
  const keys = uniqueSymbols.map((s) => `quote:v1:${s}`);

  let cachedMap = new Map<string, CacheLookup<MarketQuote>>();
  try {
    cachedMap = await cache.getMany<MarketQuote>(keys);
  } catch {
    cachedMap = new Map();
  }

  const resolved = new Map<string, MarketQuote>();
  const misses: string[] = [];
  for (const sym of uniqueSymbols) {
    const entry = cachedMap.get(`quote:v1:${sym}`);
    if (entry && !entry.isStale) {
      resolved.set(sym, {
        ...entry.payload,
        isStale: false,
        status: resolveQuoteStatus(entry.payload.asOf, now, false),
      });
    } else {
      misses.push(sym);
    }
  }

  if (misses.length > 0) {
    const fetchImpl = options.fetchImpl ?? defaultFetch;
    const canCoalesce = !options.fetchImpl && !options.cache;
    const fetchedEntries: Array<{ key: string; payload: MarketQuote; ttlSeconds: number; source: string }> = [];

    await Promise.all(
      misses.map(async (sym) => {
        const key = `quote:v1:${sym}`;
        const runMiss = async (): Promise<MarketQuote | null> => {
          try {
            const result = await fetchYahooChartResult(sym, 'range=1d&interval=1d', fetchImpl, options.timeoutMs);
            if (!result) return null;
            return parseChartQuote(sym, result, now);
          } catch {
            return null;
          }
        };

        let fresh: MarketQuote | null = null;
        if (canCoalesce) {
          let inflight = inflightResolves.get(key) as Promise<MarketQuote | null> | undefined;
          if (!inflight) {
            inflight = runMiss().finally(() => {
              inflightResolves.delete(key);
            });
            inflightResolves.set(key, inflight);
          }
          fresh = await inflight;
        } else {
          fresh = await runMiss();
        }

        if (fresh) {
          fetchedEntries.push({ key, payload: fresh, ttlSeconds: ttl, source: 'yahoo' });
          resolved.set(sym, {
            ...fresh,
            isStale: false,
            status: resolveQuoteStatus(fresh.asOf, now, false),
          });
        } else {
          const staleEntry = cachedMap.get(key);
          if (staleEntry) {
            resolved.set(sym, {
              ...staleEntry.payload,
              isStale: true,
              status: resolveQuoteStatus(staleEntry.payload.asOf, now, true),
            });
          } else {
            resolved.set(sym, unavailableQuote(sym));
          }
        }
      })
    );

    if (fetchedEntries.length > 0) {
      try {
        if (typeof cache.setMany === 'function') {
          await cache.setMany(fetchedEntries);
        } else {
          await Promise.all(fetchedEntries.map((e) => cache.set(e.key, e.payload, e.ttlSeconds, e.source)));
        }
      } catch {
        // Cache write failures are non-fatal.
      }
    }
  }

  return symbols.map((raw, i) => {
    const norm = normalizedList[i];
    if (!norm) return unavailableQuote(typeof raw === 'string' ? raw.slice(0, 30) : '');
    return resolved.get(norm) ?? unavailableQuote(norm);
  });
}

function latestAsOf(quotes: MarketQuote[]): string | null {
  let latest = -Infinity;
  for (const quote of quotes) {
    if (!quote.asOf) continue;
    const ms = new Date(quote.asOf).getTime();
    if (Number.isFinite(ms) && ms > latest) latest = ms;
  }
  return Number.isFinite(latest) ? new Date(latest).toISOString() : null;
}

export interface IndicesResponse {
  indices: MarketQuote[];
  asOf: string | null;
  source: 'yahoo';
  isStale: boolean;
  marketStatus: ReturnType<typeof getNseMarketStatus>;
}

export async function getIndices(options: ProviderOptions = {}): Promise<IndicesResponse> {
  const now = options.now ?? new Date();
  const indices = await getQuotes([...INDEX_SYMBOLS], { ...options, now });
  return {
    indices,
    asOf: latestAsOf(indices),
    source: 'yahoo',
    isStale: indices.some((quote) => quote.isStale),
    marketStatus: getNseMarketStatus(now),
  };
}

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

export const HISTORY_PERIODS = [
  '1d',
  '5d',
  '1mo',
  '3mo',
  '6mo',
  '1y',
  '2y',
  '5y',
  '10y',
  'ytd',
  'max',
] as const;

export const HISTORY_INTERVALS = [
  '1m',
  '2m',
  '5m',
  '15m',
  '30m',
  '60m',
  '90m',
  '1h',
  '1d',
  '5d',
  '1wk',
  '1mo',
  '3mo',
] as const;

export type HistoryPeriod = (typeof HISTORY_PERIODS)[number];
export type HistoryInterval = (typeof HISTORY_INTERVALS)[number];

export function isHistoryPeriod(value: string): value is HistoryPeriod {
  return (HISTORY_PERIODS as readonly string[]).includes(value);
}

export function isHistoryInterval(value: string): value is HistoryInterval {
  return (HISTORY_INTERVALS as readonly string[]).includes(value);
}

export function historyCacheSeconds(interval: HistoryInterval): number {
  if (interval === '1d') return 21_600;
  if (interval === '5d' || interval === '1wk' || interval === '1mo' || interval === '3mo') {
    return 86_400;
  }
  return 3_600;
}

export interface HistoryCandle {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

export interface HistoryResponse {
  symbol: string;
  period: HistoryPeriod;
  interval: HistoryInterval;
  candles: HistoryCandle[];
  meta: { currency: string; exchange: string | null; timezone: string | null } | null;
  asOf: string | null;
  status: 'ok' | 'unavailable';
  source: 'yahoo';
  isStale: boolean;
}

function unavailableHistory(
  symbol: string,
  period: HistoryPeriod,
  interval: HistoryInterval
): HistoryResponse {
  return {
    symbol,
    period,
    interval,
    candles: [],
    meta: null,
    asOf: null,
    status: 'unavailable',
    source: 'yahoo',
    isStale: false,
  };
}

export async function getHistory(
  symbol: string,
  period: HistoryPeriod = '1y',
  interval: HistoryInterval = '1d',
  options: ProviderOptions = {}
): Promise<HistoryResponse> {
  const normalized = normalizeSymbol(symbol);
  if (!normalized) return unavailableHistory('', period, interval);
  if (!isHistoryPeriod(period) || !isHistoryInterval(interval)) {
    return unavailableHistory(normalized, period, interval);
  }

  const ttl = historyCacheSeconds(interval);
  const key = `history:v1:${normalized}:${period}:${interval}`;

  const { data } = await resolveCached<HistoryResponse>(
    key,
    ttl,
    'yahoo',
    options,
    async (fetchImpl) => {
      const result = await fetchYahooChartResult(
        normalized,
        `range=${period}&interval=${interval}&includePrePost=false`,
        fetchImpl,
        options.timeoutMs
      );
      if (!result) return null;

      const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
      const quotes = (result.indicators as {
        quote?: Array<{
          open?: unknown[];
          high?: unknown[];
          low?: unknown[];
          close?: unknown[];
          volume?: unknown[];
        }>;
      } | undefined)?.quote?.[0];
      const rows: Array<{ ts: number; candle: HistoryCandle }> = [];
      for (let i = 0; i < timestamps.length; i++) {
        const ts = finiteNumber(timestamps[i]);
        const open = finitePositive(quotes?.open?.[i]);
        const high = finitePositive(quotes?.high?.[i]);
        const low = finitePositive(quotes?.low?.[i]);
        const close = finitePositive(quotes?.close?.[i]);
        if (ts === null || ts <= 0 || open === null || high === null || low === null || close === null) {
          continue;
        }
        const rawVolume = finiteNumber(quotes?.volume?.[i]);
        const volume = rawVolume !== null && rawVolume >= 0 ? rawVolume : null;
        rows.push({
          ts,
          candle: {
            time: new Date(ts * 1000).toISOString(),
            open,
            high,
            low,
            close,
            volume,
          },
        });
      }
      rows.sort((a, b) => a.ts - b.ts);
      if (rows.length === 0) return null;

      const meta = result.meta && typeof result.meta === 'object'
        ? (result.meta as Record<string, unknown>)
        : {};
      return {
        symbol: normalized,
        period,
        interval,
        candles: rows.map((row) => row.candle),
        meta: {
          currency: nonEmptyString(meta.currency) ?? inferCurrency(normalized),
          exchange: nonEmptyString(meta.exchangeName) ?? null,
          timezone: nonEmptyString(meta.timezone) ?? null,
        },
        asOf: rows[rows.length - 1].candle.time,
        status: 'ok' as const,
        source: 'yahoo' as const,
        isStale: false,
      };
    },
    (payload) => ({ ...payload, isStale: false }),
    (payload) => ({ ...payload, isStale: true })
  );

  return data ?? unavailableHistory(normalized, period, interval);
}

/* ------------------------------------------------------------------ */
/* Corporate actions                                                   */
/* ------------------------------------------------------------------ */

export interface DividendAction {
  date: string;
  amount: number;
}

export interface SplitAction {
  date: string;
  numerator: number;
  denominator: number;
  ratio: string;
}

export interface CorporateActionSummary {
  symbol: string;
  dividends: DividendAction[];
  splits: SplitAction[];
  asOf: string | null;
  status: 'ok' | 'unavailable';
  source: 'yahoo';
  isStale: boolean;
}

function unavailableActions(symbol: string): CorporateActionSummary {
  return {
    symbol,
    dividends: [],
    splits: [],
    asOf: null,
    status: 'unavailable',
    source: 'yahoo',
    isStale: false,
  };
}

function eventEntries(raw: unknown): Array<{ key: string; value: Record<string, unknown> }> {
  if (Array.isArray(raw)) {
    return raw
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((value, index) => ({ key: String(index), value }));
  }
  if (raw && typeof raw === 'object') {
    return Object.entries(raw as Record<string, unknown>).map(([key, value]) => ({
      key,
      value: value && typeof value === 'object' ? (value as Record<string, unknown>) : {},
    }));
  }
  return [];
}

function parseDividendEvents(raw: unknown): DividendAction[] {
  const seen = new Set<string>();
  const rows: Array<{ ts: number; item: DividendAction }> = [];
  for (const { key, value } of eventEntries(raw)) {
    const ts = finiteNumber(value.date) ?? finiteNumber(key);
    const amount = finitePositive(value.amount);
    if (ts === null || ts <= 0 || amount === null) continue;
    const date = ymdIST(new Date(ts * 1000));
    const dedupe = `${date}:${amount}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    rows.push({ ts, item: { date, amount } });
  }
  rows.sort((a, b) => b.ts - a.ts);
  return rows.map((row) => row.item);
}

function parseSplitEvents(raw: unknown): SplitAction[] {
  const seen = new Set<string>();
  const rows: Array<{ ts: number; item: SplitAction }> = [];
  for (const { key, value } of eventEntries(raw)) {
    const ts = finiteNumber(value.date) ?? finiteNumber(key);
    const numerator = finitePositive(value.numerator);
    const denominator = finitePositive(value.denominator);
    if (ts === null || ts <= 0 || numerator === null || denominator === null) continue;
    const date = ymdIST(new Date(ts * 1000));
    const dedupe = `${date}:${numerator}:${denominator}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    rows.push({
      ts,
      item: {
        date,
        numerator,
        denominator,
        ratio: `${numerator}:${denominator}`,
      },
    });
  }
  rows.sort((a, b) => b.ts - a.ts);
  return rows.map((row) => row.item);
}

async function getCorporateActionSummary(
  symbol: string,
  options: ProviderOptions
): Promise<CorporateActionSummary> {
  const normalized = normalizeSymbol(symbol);
  if (!normalized) return unavailableActions(typeof symbol === 'string' ? symbol.slice(0, 30) : '');
  const now = options.now ?? new Date();
  const cacheKey = `actions:v1:${normalized}`;

  const { data } = await resolveCached<CorporateActionSummary>(
    cacheKey,
    86_400,
    'yahoo',
    options,
    async (fetchImpl) => {
      const result = await fetchYahooChartResult(
        normalized,
        'range=5y&interval=1d&events=div%2Csplits',
        fetchImpl,
        options.timeoutMs
      );
      if (!result) return null;
      const meta =
        result.meta && typeof result.meta === 'object'
          ? (result.meta as Record<string, unknown>)
          : {};
      const events =
        result.events && typeof result.events === 'object'
          ? (result.events as Record<string, unknown>)
          : meta.events && typeof meta.events === 'object'
            ? (meta.events as Record<string, unknown>)
            : {};
      return {
        symbol: normalized,
        dividends: parseDividendEvents(events.dividends),
        splits: parseSplitEvents(events.splits),
        asOf: now.toISOString(),
        status: 'ok' as const,
        source: 'yahoo' as const,
        isStale: false,
      };
    },
    (payload) => ({ ...payload, isStale: false }),
    (payload) => ({ ...payload, isStale: true })
  );

  return data ?? unavailableActions(normalized);
}

export async function getActions(
  symbols: string[],
  options: ProviderOptions = {}
): Promise<CorporateActionSummary[]> {
  return Promise.all(symbols.map((symbol) => getCorporateActionSummary(symbol, options)));
}

/* ------------------------------------------------------------------ */
/* Mutual funds (AMFI via api.mfapi.in)                                */
/* ------------------------------------------------------------------ */

export interface MutualFundSearchItem {
  schemeCode: number;
  schemeName: string;
  isinGrowth: string | null;
  isinDivReinvestment: string | null;
}

export interface MutualFundSearchResponse {
  query: string;
  results: MutualFundSearchItem[];
  status: 'ok' | 'unavailable';
  isStale: boolean;
  source: 'amfi';
}

function parseAmfiSearch(json: unknown): MutualFundSearchItem[] | null {
  if (!Array.isArray(json)) return null;
  const seen = new Set<number>();
  const results: MutualFundSearchItem[] = [];
  for (const raw of json) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const schemeCode = normalizeSchemeCode(
      typeof item.schemeCode === 'number' || typeof item.schemeCode === 'string'
        ? item.schemeCode
        : null
    );
    const schemeName = nonEmptyString(item.schemeName);
    if (schemeCode === null || !schemeName || seen.has(schemeCode)) continue;
    seen.add(schemeCode);
    results.push({
      schemeCode,
      schemeName,
      isinGrowth: nonEmptyString(item.isinGrowth),
      isinDivReinvestment: nonEmptyString(item.isinDivReinvestment),
    });
    if (results.length >= 100) break;
  }
  return results;
}

export async function searchMutualFunds(
  query: string,
  options: ProviderOptions = {}
): Promise<MutualFundSearchResponse> {
  const q = typeof query === 'string' ? query.trim() : '';
  if (!q) {
    return { query: '', results: [], status: 'unavailable', isStale: false, source: 'amfi' };
  }
  const key = `mf:search:v1:${q.toLowerCase()}`;
  const { data, isStale } = await resolveCached<MutualFundSearchItem[]>(
    key,
    86_400,
    'amfi',
    options,
    async (fetchImpl) => {
      const url = `${AMFI_SEARCH_BASE}?q=${encodeURIComponent(q)}`;
      const json = await fetchJson<unknown>(fetchImpl, url, { timeoutMs: options.timeoutMs });
      return parseAmfiSearch(json);
    },
    (payload) => payload,
    (payload) => payload
  );

  return {
    query: q,
    results: data ?? [],
    status: data !== null ? 'ok' : 'unavailable',
    isStale: data !== null ? isStale : false,
    source: 'amfi',
  };
}

export interface MutualFundHistoryPoint {
  date: string;
  nav: number;
}

export interface MutualFundDetail {
  schemeCode: number;
  schemeName: string | null;
  schemeCategory: string | null;
  fundHouse: string | null;
  schemeType: string | null;
  isinGrowth: string | null;
  nav: number | null;
  navDate: string | null;
  history: MutualFundHistoryPoint[];
  asOf: string | null;
  status: 'ok' | 'unavailable';
  source: 'amfi';
  isStale: boolean;
}

function unavailableFund(code: number): MutualFundDetail {
  return {
    schemeCode: code,
    schemeName: null,
    schemeCategory: null,
    fundHouse: null,
    schemeType: null,
    isinGrowth: null,
    nav: null,
    navDate: null,
    history: [],
    asOf: null,
    status: 'unavailable',
    source: 'amfi',
    isStale: false,
  };
}

function amfiDateSortKey(date: string): number | null {
  const match = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(date);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const ms = Date.UTC(year, month - 1, day);
  return Number.isFinite(ms) ? ms : null;
}

function parseAmfiDetail(
  code: number,
  json: unknown,
  fetchedAt: string
): MutualFundDetail | null {
  if (!json || typeof json !== 'object') return null;
  const raw = json as Record<string, unknown>;
  const meta =
    raw.meta && typeof raw.meta === 'object'
      ? (raw.meta as Record<string, unknown>)
      : null;
  if (!meta) return null;
  const schemeName = nonEmptyString(meta.scheme_name);
  if (!schemeName) return null;
  if (!Array.isArray(raw.data)) return null;

  const rows: Array<{ sortKey: number; point: MutualFundHistoryPoint }> = [];
  const seen = new Set<string>();
  for (const entry of raw.data) {
    if (!entry || typeof entry !== 'object') continue;
    const point = entry as Record<string, unknown>;
    const date = nonEmptyString(point.date);
    const nav = finitePositive(point.nav);
    if (!date || nav === null) continue;
    const sortKey = amfiDateSortKey(date);
    if (sortKey === null) continue;
    const dedupe = `${date}:${nav}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    rows.push({ sortKey, point: { date, nav } });
  }
  if (rows.length === 0) return null;
  rows.sort((a, b) => b.sortKey - a.sortKey);
  const history = rows.map((row) => row.point);

  return {
    schemeCode: code,
    schemeName,
    schemeCategory: nonEmptyString(meta.scheme_category),
    fundHouse: nonEmptyString(meta.fund_house),
    schemeType: nonEmptyString(meta.scheme_type),
    isinGrowth: nonEmptyString(meta.isin_growth),
    nav: history[0].nav,
    navDate: history[0].date,
    history,
    asOf: fetchedAt,
    status: 'ok',
    source: 'amfi',
    isStale: false,
  };
}

export async function getMutualFund(
  codeInput: string | number,
  options: ProviderOptions = {}
): Promise<MutualFundDetail> {
  const code = normalizeSchemeCode(codeInput);
  if (code === null) {
    const fallback = Number(codeInput);
    return unavailableFund(Number.isFinite(fallback) ? fallback : 0);
  }
  const now = options.now ?? new Date();

  const { data } = await resolveCached<MutualFundDetail>(
    `mf:detail:v1:${code}`,
    21_600,
    'amfi',
    options,
    async (fetchImpl) => {
      const json = await fetchJson<unknown>(
        fetchImpl,
        `${AMFI_DETAIL_BASE}${code}`,
        { timeoutMs: options.timeoutMs }
      );
      return parseAmfiDetail(code, json, now.toISOString());
    },
    (payload) => ({ ...payload, isStale: false }),
    (payload) => ({ ...payload, isStale: true })
  );

  return data ?? unavailableFund(code);
}

/* ------------------------------------------------------------------ */
/* Unified search                                                      */
/* ------------------------------------------------------------------ */

export interface UnifiedSearchResult {
  id: string;
  symbol: string;
  name: string;
  exchange: string | null;
  type: string;
  source: 'yahoo' | 'amfi';
  schemeCode?: number;
}

export interface MarketSearchResponse {
  query: string;
  results: UnifiedSearchResult[];
  sources: { yahoo: boolean; amfi: boolean };
  status: 'ok' | 'unavailable';
  isStale: boolean;
}

const ALLOWED_YAHOO_QUOTE_TYPES = new Set(['EQUITY', 'ETF', 'INDEX', 'MUTUALFUND']);

function parseYahooSearch(json: unknown): UnifiedSearchResult[] | null {
  if (!json || typeof json !== 'object') return null;
  const quotes = (json as { quotes?: unknown }).quotes;
  if (!Array.isArray(quotes)) return null;
  const seen = new Set<string>();
  const results: UnifiedSearchResult[] = [];
  for (const raw of quotes) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const symbol = normalizeSymbol(typeof item.symbol === 'string' ? item.symbol : '');
    if (!symbol || seen.has(symbol)) continue;
    const type = nonEmptyString(item.quoteType)?.toUpperCase() ?? '';
    if (!ALLOWED_YAHOO_QUOTE_TYPES.has(type)) continue;
    seen.add(symbol);
    results.push({
      id: `yahoo:${symbol}`,
      symbol,
      name:
        nonEmptyString(item.shortname) ??
        nonEmptyString(item.longname) ??
        nonEmptyString(item.longName) ??
        symbol,
      exchange: nonEmptyString(item.exchDisp) ?? nonEmptyString(item.exchange),
      type,
      source: 'yahoo',
    });
    if (results.length >= 12) break;
  }
  return results;
}

export async function searchAll(
  query: string,
  options: ProviderOptions = {}
): Promise<MarketSearchResponse> {
  const q = typeof query === 'string' ? query.trim() : '';
  if (!q) {
    return {
      query: '',
      results: [],
      sources: { yahoo: false, amfi: false },
      status: 'unavailable',
      isStale: false,
    };
  }

  const yahooKey = `search:yahoo:v1:${q.toLowerCase()}`;
  const [yahoo, funds] = await Promise.all([
    resolveCached<UnifiedSearchResult[]>(
      yahooKey,
      86_400,
      'yahoo',
      options,
      async (fetchImpl) => {
        const params = new URLSearchParams({
          q,
          quotesCount: '12',
          newsCount: '0',
          listsCount: '0',
          region: 'IN',
          lang: 'en-IN',
          enableFuzzyQuery: 'false',
        });
        const json = await fetchJson<unknown>(
          fetchImpl,
          `${YAHOO_SEARCH_URL}?${params.toString()}`,
          { timeoutMs: options.timeoutMs }
        );
        return parseYahooSearch(json);
      },
      (payload) => payload,
      (payload) => payload
    ),
    searchMutualFunds(q, options),
  ]);

  const yahooOk = yahoo.data !== null;
  const amfiOk = funds.status === 'ok';
  const combined: UnifiedSearchResult[] = [];
  if (yahooOk && yahoo.data) combined.push(...yahoo.data);
  if (amfiOk) {
    for (const fund of funds.results) {
      combined.push({
        id: `amfi:${fund.schemeCode}`,
        symbol: String(fund.schemeCode),
        name: fund.schemeName,
        exchange: 'AMFI',
        type: 'MUTUAL_FUND',
        source: 'amfi',
        schemeCode: fund.schemeCode,
      });
    }
  }

  return {
    query: q,
    results: combined,
    sources: { yahoo: yahooOk, amfi: amfiOk },
    status: yahooOk || amfiOk ? 'ok' : 'unavailable',
    isStale: yahooOk || amfiOk ? Boolean(yahoo.isStale || (amfiOk && funds.isStale)) : false,
  };
}

/* ------------------------------------------------------------------ */
/* Indian finance RSS news                                             */
/* ------------------------------------------------------------------ */

export interface NewsFeedSource {
  id: string;
  name: string;
  url: string;
}

export const RSS_FEEDS: NewsFeedSource[] = [
  {
    id: 'moneycontrol',
    name: 'Moneycontrol',
    url: 'https://www.moneycontrol.com/rss/MCtopnews.xml',
  },
  {
    id: 'livemint',
    name: 'LiveMint',
    url: 'https://www.livemint.com/rss/markets',
  },
  {
    id: 'economictimes',
    name: 'Economic Times',
    url: 'https://economictimes.indiatimes.com/markets/rssfeeds/19770215.cms',
  },
  {
    id: 'businessstandard',
    name: 'Business Standard',
    url: 'https://www.business-standard.com/rss/markets-106.rss',
  },
  {
    id: 'cnbctv18',
    name: 'CNBC-TV18',
    url: 'https://www.cnbctv18.com/rss/market.xml',
  },
];

export interface NewsItem {
  id: string;
  title: string;
  link: string;
  source: string;
  publishedAt: string | null;
  summary: string | null;
}

export interface NewsResponse {
  items: NewsItem[];
  sources: string[];
  fetchedAt: string;
  status: 'ok' | 'unavailable';
  isStale: boolean;
}

const rssParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: false,
  processEntities: false,
  cdataPropName: '#cdata',
});

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X';
      const code = Number.parseInt(hex ? body.slice(2) : body.slice(1), hex ? 16 : 10);
      if (!Number.isFinite(code) || code < 1 || code > 0x10ffff) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

function nodeToText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(nodeToText).join(' ');
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (obj['#cdata'] !== undefined) return nodeToText(obj['#cdata']);
    const parts: string[] = [];
    for (const [key, child] of Object.entries(obj)) {
      if (key.startsWith('@_')) continue;
      if (key === '#text' || !key.startsWith('#')) {
        const text = nodeToText(child);
        if (text) parts.push(text);
      }
    }
    if (parts.length > 0) return parts.join(' ');
    if (obj['@_href'] !== undefined) return nodeToText(obj['@_href']);
  }
  return '';
}

function cleanText(value: unknown): string {
  let text = nodeToText(value);
  if (!text.trim()) return '';
  text = decodeEntities(text);
  text = text
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');
  text = decodeEntities(text);
  return text.replace(/\s+/g, ' ').trim();
}

function extractLink(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  if (Array.isArray(value)) {
    for (const item of value) {
      const link = extractLink(item);
      if (link) return link;
    }
    return null;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj['@_href'] === 'string' && obj['@_href'].trim()) return obj['@_href'].trim();
    if (obj['#text'] !== undefined) return nodeToText(obj['#text']).trim();
    if (obj['#cdata'] !== undefined) return nodeToText(obj['#cdata']).trim();
  }
  return null;
}

function parseDateToIso(value: unknown): string | null {
  const raw = nodeToText(value).trim();
  if (!raw) return null;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function normalizeHeadline(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function hashId(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash * 33) ^ input.charCodeAt(i)) >>> 0;
  }
  return `n_${hash.toString(16)}`;
}

function toArray(value: unknown): unknown[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function mapFeedItem(raw: unknown, source: string): NewsItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const title = cleanText(item.title);
  if (!title) return null;
  const rawLink = extractLink(item.link);
  if (!rawLink) return null;
  const link = safeUrl(decodeEntities(rawLink));
  if (!link) return null;

  const summaryText = cleanText(
    item.description ?? item.summary ?? item['content:encoded'] ?? item.content
  );
  const summary = summaryText
    ? summaryText.length > 280
      ? `${summaryText.slice(0, 277).trimEnd()}…`
      : summaryText
    : null;
  const publishedAt = parseDateToIso(
    item.pubDate ?? item.published ?? item.updated ?? item['dc:date']
  );
  const titleKey = normalizeHeadline(title) || title.toLowerCase();
  return {
    id: hashId(titleKey),
    title,
    link,
    source,
    publishedAt,
    summary,
  };
}

function parseFeed(xml: string, source: string): NewsItem[] | null {
  if (!xml.trim()) return null;
  let doc: unknown;
  try {
    doc = rssParser.parse(xml);
  } catch {
    return null;
  }
  if (!doc || typeof doc !== 'object') return null;
  const root = doc as {
    rss?: { channel?: { item?: unknown } };
    feed?: { entry?: unknown };
    channel?: { item?: unknown };
  };
  let rawItems: unknown[] | null = null;
  if (root.rss && typeof root.rss === 'object') {
    const channel = root.rss.channel;
    if (!channel || typeof channel !== 'object') return null;
    rawItems = toArray(channel.item);
  } else if (root.feed && typeof root.feed === 'object') {
    rawItems = toArray(root.feed.entry);
  } else if (root.channel && typeof root.channel === 'object') {
    rawItems = toArray(root.channel.item);
  }
  if (rawItems === null) return null;
  const items: NewsItem[] = [];
  for (const rawItem of rawItems) {
    const mapped = mapFeedItem(rawItem, source);
    if (mapped) items.push(mapped);
  }
  return items;
}

function canonicalLink(link: string): string {
  try {
    const url = new URL(link);
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$|ref$|source$)/i.test(key)) url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return link;
  }
}

function dedupeNews(items: NewsItem[]): NewsItem[] {
  const sorted = [...items].sort((a, b) => {
    const aTime = a.publishedAt ? Date.parse(a.publishedAt) : -Infinity;
    const bTime = b.publishedAt ? Date.parse(b.publishedAt) : -Infinity;
    if (bTime !== aTime) return bTime - aTime;
    return a.title.localeCompare(b.title);
  });
  const seenTitles = new Set<string>();
  const seenLinks = new Set<string>();
  const result: NewsItem[] = [];
  for (const item of sorted) {
    const titleKey = normalizeHeadline(item.title) || item.title.toLowerCase();
    const linkKey = canonicalLink(item.link);
    if (seenTitles.has(titleKey) || seenLinks.has(linkKey)) continue;
    seenTitles.add(titleKey);
    seenLinks.add(linkKey);
    result.push(item);
  }
  return result;
}

export async function fetchNews(options: ProviderOptions = {}): Promise<NewsResponse> {
  const now = options.now ?? new Date();

  const { data } = await resolveCached<NewsResponse>(
    'news:india:v1',
    600,
    'rss',
    options,
    async (fetchImpl) => {
      const outcomes = await Promise.all(
        RSS_FEEDS.map(async (feed) => {
          const xml = await fetchText(fetchImpl, feed.url, {
            timeoutMs: options.timeoutMs,
            accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
          });
          if (!xml) return { feed, ok: false, items: [] as NewsItem[] };
          const items = parseFeed(xml, feed.name);
          if (items === null) return { feed, ok: false, items: [] as NewsItem[] };
          return { feed, ok: true, items };
        })
      );
      const successful = outcomes.filter((outcome) => outcome.ok);
      if (successful.length === 0) return null;
      const allItems = successful.flatMap((outcome) => outcome.items);
      return {
        items: dedupeNews(allItems).slice(0, 40),
        sources: successful.map((outcome) => outcome.feed.name),
        fetchedAt: now.toISOString(),
        status: 'ok' as const,
        isStale: false,
      };
    },
    (payload) => ({ ...payload, isStale: false, status: 'ok' as const }),
    (payload) => ({ ...payload, isStale: true, status: 'ok' as const })
  );

  if (data) return data;
  return {
    items: [],
    sources: [],
    fetchedAt: now.toISOString(),
    status: 'unavailable',
    isStale: false,
  };
}
