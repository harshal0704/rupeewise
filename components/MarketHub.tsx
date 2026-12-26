import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  LineChart,
  Newspaper,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  MutualFundDetailResponse,
  MutualFundResult,
  NewsFeedItem,
  QuoteSummary,
  RouteLocationState,
  SearchResultItem,
} from '../lib/uiTypes';
import { aiClient, type AiScreenerResponse } from '../services/aiClient';
import { useDialog } from '../context/DialogContext';
import { listHolidaysForYear } from '../lib/holidays';
import { safeUrl, formatINR } from '../lib/format';
import { computeDirectVsRegularDrag, computeStepUpSip } from '../lib/wealthTools';
import { AmountText } from './ui/AmountText';
import { FreshnessBadge } from './ui/FreshnessBadge';
import { MarketStatusPill } from './ui/MarketStatusPill';
import { PageHeader } from './ui/PageHeader';
import { EmptyState } from './ui/EmptyState';

type TabId = 'overview' | 'funds' | 'compare' | 'screener';

const POPULAR_SYMBOLS = [
  'RELIANCE.NS',
  'TCS.NS',
  'HDFCBANK.NS',
  'INFY.NS',
  'ICICIBANK.NS',
  'ITC.NS',
];

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'funds', label: 'Mutual Funds' },
  { id: 'compare', label: 'Compare' },
  { id: 'screener', label: 'AI Screener' },
];

const inputClass =
  'w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm text-text-main outline-none focus:border-primary';
const labelClass = 'block text-xs font-medium text-text-muted mb-1.5';

function ChangeBadge({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className="text-xs text-text-muted">—</span>;
  }
  const positive = value >= 0;
  return (
    <span
      className={`text-xs font-semibold tabular-nums ${positive ? 'text-success' : 'text-error'}`}
    >
      {positive ? '+' : ''}
      {value.toFixed(2)}%
    </span>
  );
}

const MarketHub: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { toast } = useDialog();

  const [tab, setTab] = useState<TabId>('overview');
  const [indices, setIndices] = useState<QuoteSummary[]>([]);
  const [indicesLoading, setIndicesLoading] = useState(true);
  const [indicesError, setIndicesError] = useState('');
  const [news, setNews] = useState<NewsFeedItem[]>([]);
  const [newsLoading, setNewsLoading] = useState(true);
  const [popularQuotes, setPopularQuotes] = useState<QuoteSummary[]>([]);
  const [popularLoading, setPopularLoading] = useState(true);
  const [popularError, setPopularError] = useState('');

  const [searchQuery, setSearchQuery] = useState(searchParams.get('search') ?? '');
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [searching, setSearching] = useState(false);

  const [holidaysOpen, setHolidaysOpen] = useState(false);
  const holidayYear = new Date().getFullYear();
  const holidays = useMemo(() => listHolidaysForYear(holidayYear), [holidayYear]);

  // Mutual funds
  const [mfQuery, setMfQuery] = useState('');
  const [mfResults, setMfResults] = useState<MutualFundResult[]>([]);
  const [mfSearching, setMfSearching] = useState(false);
  const [mfDetail, setMfDetail] = useState<MutualFundDetailResponse | null>(null);
  const [mfLoading, setMfLoading] = useState(false);
  const [mfError, setMfError] = useState('');

  const [dragForm, setDragForm] = useState({
    monthlySip: '15000',
    years: '20',
    grossReturnPct: '12',
    regularTerPct: '1.8',
    directTerPct: '0.6',
  });
  const [stepUpForm, setStepUpForm] = useState({
    initialMonthlySip: '10000',
    stepUpPctAnnual: '10',
    years: '15',
    expectedReturnPct: '12',
    inflationPct: '6',
  });

  // Compare
  const [compareA, setCompareA] = useState('RELIANCE.NS');
  const [compareB, setCompareB] = useState('TCS.NS');
  const [compareQuotes, setCompareQuotes] = useState<QuoteSummary[]>([]);
  const [comparing, setComparing] = useState(false);

  // Screener
  const [screenerQuery, setScreenerQuery] = useState('');
  const [screenerResult, setScreenerResult] = useState<AiScreenerResponse | null>(null);
  const [screening, setScreenerLoading] = useState(false);

  const loadMfDetail = useCallback(async (code: string) => {
    setMfLoading(true);
    setMfError('');
    try {
      const res = await api.mf.get(code);
      setMfDetail(res);
    } catch (err) {
      setMfDetail(null);
      setMfError(err instanceof Error ? err.message : 'Could not load fund details.');
    } finally {
      setMfLoading(false);
    }
  }, []);

  const loadIndices = useCallback(async () => {
    setIndicesLoading(true);
    setIndicesError('');
    try {
      const res = await api.market.indices();
      setIndices(Array.isArray(res.indices) ? res.indices : []);
    } catch (err) {
      setIndicesError(err instanceof Error ? err.message : 'Market indices unavailable.');
      setIndices([]);
    } finally {
      setIndicesLoading(false);
    }
  }, []);

  const loadNews = useCallback(async () => {
    setNewsLoading(true);
    try {
      const res = await api.news.get();
      setNews(Array.isArray(res.items) ? res.items.slice(0, 12) : []);
    } catch {
      setNews([]);
    } finally {
      setNewsLoading(false);
    }
  }, []);

  const loadPopular = useCallback(async () => {
    setPopularLoading(true);
    setPopularError('');
    try {
      const res = await api.market.quote(POPULAR_SYMBOLS);
      setPopularQuotes(Array.isArray(res.quotes) ? res.quotes : []);
    } catch (err) {
      setPopularError(
        err instanceof Error ? err.message : 'Watchlist quotes are unavailable right now.'
      );
      setPopularQuotes([]);
    } finally {
      setPopularLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadIndices();
    void loadNews();
    void loadPopular();
  }, [loadIndices, loadNews, loadPopular]);

  // Read incoming search / ticker state.
  useEffect(() => {
    const stateSearch = (location.state as RouteLocationState)?.search;
    const stateTicker = (location.state as RouteLocationState)?.ticker;
    if (stateSearch) {
      setSearchQuery(String(stateSearch));
      setTab('overview');
    }
    if (stateTicker) {
      navigate(`/stock/${encodeURIComponent(String(stateTicker))}`);
    }
    const mfParam = searchParams.get('mf');
    if (mfParam) {
      setTab('funds');
      void loadMfDetail(mfParam);
    }
  }, [location.state, navigate, searchParams, loadMfDetail]);

  // Live search when query changes.
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.market.search(q);
        if (!cancelled) setSearchResults(Array.isArray(res.results) ? res.results.slice(0, 10) : []);
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  const openSearchResult = (item: SearchResultItem) => {
    if (item.schemeCode || item.type === 'MUTUAL_FUND' || item.type === 'mf') {
      setTab('funds');
      setMfDetail(null);
      void loadMfDetail(String(item.schemeCode ?? item.symbol));
      return;
    }
    navigate(`/stock/${encodeURIComponent(String(item.symbol))}`);
  };

  const runMfSearch = async () => {
    const q = mfQuery.trim();
    if (q.length < 1) return;
    setMfSearching(true);
    setMfError('');
    try {
      const res = await api.mf.search(q);
      setMfResults(Array.isArray(res.results) ? res.results.slice(0, 15) : []);
      if ((res.results ?? []).length === 0) setMfError('No matching schemes found.');
    } catch (err) {
      setMfError(err instanceof Error ? err.message : 'Fund search failed.');
    } finally {
      setMfSearching(false);
    }
  };

  const dragResult = useMemo(
    () =>
      computeDirectVsRegularDrag({
        monthlySip: Number(dragForm.monthlySip) || 0,
        years: Number(dragForm.years) || 0,
        grossReturnPct: Number(dragForm.grossReturnPct) || 0,
        regularTerPct: Number(dragForm.regularTerPct) || 0,
        directTerPct: Number(dragForm.directTerPct) || 0,
      }),
    [dragForm]
  );

  const stepUpResult = useMemo(
    () =>
      computeStepUpSip({
        initialMonthlySip: Number(stepUpForm.initialMonthlySip) || 0,
        stepUpPctAnnual: Number(stepUpForm.stepUpPctAnnual) || 0,
        years: Number(stepUpForm.years) || 0,
        expectedReturnPct: Number(stepUpForm.expectedReturnPct) || 0,
        inflationPct: Number(stepUpForm.inflationPct) || 0,
      }),
    [stepUpForm]
  );

  const runCompare = async () => {
    const symbols = [compareA.trim(), compareB.trim()].filter(Boolean);
    if (symbols.length < 2) {
      toast('Enter two symbols to compare (e.g. RELIANCE.NS and TCS.NS).', 'warning');
      return;
    }
    setComparing(true);
    try {
      const res = await api.market.quote(symbols);
      setCompareQuotes(res.quotes ?? []);
      if ((res.quotes ?? []).every((q) => q.price === null)) {
        toast('Quotes unavailable right now — try again after a moment.', 'warning');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Compare failed.', 'error');
    } finally {
      setComparing(false);
    }
  };

  const runScreener = async () => {
    const query = screenerQuery.trim();
    if (query.length < 2) {
      toast('Describe what you are screening for.', 'warning');
      return;
    }
    setScreenerLoading(true);
    try {
      const res = await aiClient.screener(query);
      setScreenerResult(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Screener unavailable.', 'error');
    } finally {
      setScreenerLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={LineChart}
        title="Market Hub"
        subtitle="Live NSE/BSE quotes, AMFI mutual funds, Indian news and calculators."
        actions={<MarketStatusPill />}
      />

      <div
        role="tablist"
        aria-label="Market Hub sections"
        className="segmented-tabs flex gap-1.5 overflow-x-auto rounded-2xl border border-surface-3 bg-surface-1 p-1.5"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            id={`market-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            aria-controls={`market-panel-${item.id}`}
            onClick={() => setTab(item.id)}
            className={`flex-1 min-w-[110px] rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
              tab === item.id ? 'bg-primary text-primary-foreground' : 'text-text-secondary hover:bg-surface-2 hover:text-text-main'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div
          role="tabpanel"
          id="market-panel-overview"
          aria-labelledby="market-tab-overview"
          className="space-y-5"
        >
          <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search NSE/BSE stocks, indices or mutual funds…"
                className="w-full rounded-2xl border border-surface-3 bg-surface-2 pl-11 pr-4 py-3 text-sm outline-none focus:border-primary"
              />
            </div>
            {searching && <p className="mt-2 text-xs text-text-muted">Searching…</p>}
            {searchResults.length > 0 && (
              <ul className="mt-3 divide-y divide-surface-3 rounded-2xl border border-surface-3 overflow-hidden">
                {searchResults.map((item) => (
                  <li key={`${item.id ?? item.symbol ?? item.schemeCode}`}>
                    <button
                      type="button"
                      onClick={() => openSearchResult(item)}
                      className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-surface-2"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{item.symbol ?? item.schemeCode}</p>
                        <p className="text-xs text-text-muted truncate">{item.name}</p>
                      </div>
                      <span className="text-[10px] uppercase rounded-full bg-surface-2 px-2 py-0.5 text-text-muted shrink-0">
                        {item.exchange ?? (item.source === 'amfi' ? 'AMFI' : item.type)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Indices */}
          <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <LineChart size={16} className="text-primary" /> Indices
              </h2>
              <button
                type="button"
                onClick={() => void loadIndices()}
                className="text-xs text-text-muted hover:text-text-main flex items-center gap-1"
              >
                <RefreshCw size={13} className={indicesLoading ? 'animate-spin' : ''} /> Refresh
              </button>
            </div>
            {indicesLoading ? (
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="skeleton h-24 rounded-2xl" />
                ))}
              </div>
            ) : indicesError ? (
              <p className="mt-3 text-xs text-text-muted">{indicesError}</p>
            ) : indices.length === 0 ? (
              <EmptyState className="mt-3" title="Indices unavailable" description="Upstream market data is temporarily unavailable." />
            ) : (
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {indices.map((quote) => (
                  <div key={quote.symbol} className="rounded-2xl border border-surface-3 bg-surface-2 p-3">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-semibold truncate">
                        {quote.name ?? quote.symbol}
                      </p>
                    </div>
                    <p className="mt-2 text-lg font-bold tabular-nums">
                      {quote.price !== null && quote.price !== undefined ? (
                        <AmountText
                          value={quote.price}
                          currency={quote.currency === 'USD' ? 'USD' : 'INR'}
                          decimals={2}
                        />
                      ) : (
                        '—'
                      )}
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-1">
                      <ChangeBadge value={quote.changePercent} />
                      <FreshnessBadge status={quote.status} isStale={quote.isStale} asOf={quote.asOf} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Most traded stocks */}
          <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <TrendingUp size={16} className="text-primary" /> Most traded
              </h2>
              <button
                type="button"
                onClick={() => void loadPopular()}
                className="text-xs text-text-muted hover:text-text-main flex items-center gap-1"
              >
                <RefreshCw size={13} className={popularLoading ? 'animate-spin' : ''} /> Refresh
              </button>
            </div>
            {popularLoading ? (
              <div className="mt-4 space-y-3">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="skeleton h-11 rounded-xl" />
                ))}
              </div>
            ) : popularError ? (
              <p className="mt-3 text-xs text-text-muted">{popularError}</p>
            ) : popularQuotes.length === 0 ? (
              <EmptyState
                className="mt-3"
                title="Quotes unavailable"
                description="Popular stock quotes could not be loaded right now."
              />
            ) : (
              <ul className="mt-2 divide-y divide-surface-3/70">
                {popularQuotes.map((quote) => (
                  <li key={quote.symbol}>
                    <Link
                      to={`/stock/${encodeURIComponent(String(quote.symbol))}`}
                      className="group flex items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-text-main transition-colors group-hover:text-primary">
                          {String(quote.symbol).replace(/\.(NS|BO)$/, '')}
                        </p>
                        <p className="truncate text-[11px] text-text-muted">
                          {quote.name ?? quote.symbol}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 text-right">
                        <div>
                          <p className="text-sm font-bold tabular-nums text-text-main">
                            {quote.price !== null && quote.price !== undefined ? (
                              <AmountText
                                value={quote.price}
                                currency={quote.currency === 'USD' ? 'USD' : 'INR'}
                                decimals={2}
                              />
                            ) : (
                              '—'
                            )}
                          </p>
                          <div className="mt-0.5 flex justify-end">
                            <ChangeBadge value={quote.changePercent} />
                          </div>
                        </div>
                        <ArrowUpRight
                          size={14}
                          className="text-text-muted transition-[transform,color] group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary"
                        />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Holiday calendar */}
          <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
            <button
              type="button"
              onClick={() => setHolidaysOpen((open) => !open)}
              className="w-full flex items-center justify-between text-left"
            >
              <span className="text-sm font-bold flex items-center gap-2">
                <CalendarDays size={16} className="text-primary" /> NSE/BSE holiday calendar {holidayYear}
              </span>
              {holidaysOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            {holidaysOpen && (
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {holidays.map((holiday) => (
                  <div
                    key={holiday.date}
                    className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs"
                  >
                    <span className="text-text-muted tabular-nums">{holiday.date}</span>
                    <span className="font-medium text-text-main truncate">{holiday.name}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* News */}
          <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Newspaper size={16} className="text-primary" /> Indian market news
            </h2>
            {newsLoading ? (
              <div className="mt-4 space-y-2">
                <div className="skeleton h-4 w-2/3" />
                <div className="skeleton h-4 w-1/2" />
              </div>
            ) : news.length === 0 ? (
              <p className="mt-3 text-xs text-text-muted">News feeds unavailable right now.</p>
            ) : (
              <ul className="mt-3 divide-y divide-surface-3">
                {news.map((item) => {
                  const href = safeUrl(String(item.link ?? ''));
                  return (
                    <li key={item.id ?? item.link} className="py-3">
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="text-sm font-medium text-text-main hover:text-primary transition-colors"
                        >
                          {item.title}
                        </a>
                      ) : (
                        <span className="text-sm font-medium text-text-main">{item.title}</span>
                      )}
                      <p className="mt-1 text-[11px] text-text-muted">
                        {item.source}
                        {item.publishedAt ? ` · ${String(item.publishedAt).slice(0, 16).replace('T', ' ')}` : ''}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {tab === 'funds' && (
        <div
          role="tabpanel"
          id="market-panel-funds"
          aria-labelledby="market-tab-funds"
          className="space-y-5"
        >
          <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Wallet size={16} className="text-primary" /> AMFI Mutual Fund Explorer
            </h2>
            <p className="mt-1 text-xs text-text-muted">
              Official daily NAVs from AMFI via api.mfapi.in — zero fake data.
            </p>
            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={mfQuery}
                onChange={(e) => setMfQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void runMfSearch();
                }}
                placeholder="e.g. Parag Parikh Flexi Cap, Axis ELSS…"
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => void runMfSearch()}
                disabled={mfSearching}
                className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50"
              >
                {mfSearching ? '…' : 'Search'}
              </button>
            </div>
            {mfError && <p className="mt-2 text-xs text-error">{mfError}</p>}
            {mfResults.length > 0 && (
              <ul className="mt-3 divide-y divide-surface-3 rounded-2xl border border-surface-3 overflow-hidden">
                {mfResults.map((fund) => (
                  <li key={fund.schemeCode}>
                    <button
                      type="button"
                      onClick={() => void loadMfDetail(String(fund.schemeCode))}
                      className="w-full px-4 py-3 text-left hover:bg-surface-2 flex items-center justify-between gap-3"
                    >
                      <span className="text-sm font-medium text-text-main truncate">
                        {fund.schemeName}
                      </span>
                      <span className="text-[10px] text-text-muted shrink-0">#{fund.schemeCode}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {mfLoading && <div className="mt-4 skeleton h-24 rounded-2xl" />}
            {mfDetail && !mfLoading && (
              <div className="mt-4 rounded-2xl border border-surface-3 bg-surface-2 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-text-main">{mfDetail.schemeName ?? mfDetail.schemeCode}</p>
                    <p className="text-xs text-text-muted">
                      {[mfDetail.fundHouse, mfDetail.schemeCategory, mfDetail.schemeType]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <FreshnessBadge
                    status={mfDetail.status === 'ok' ? 'delayed' : 'unavailable'}
                    isStale={mfDetail.isStale}
                    asOf={mfDetail.asOf}
                    navDate={mfDetail.navDate}
                    source="amfi"
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-baseline gap-3">
                  <p className="text-2xl font-bold tabular-nums">
                    {mfDetail.nav !== null && mfDetail.nav !== undefined ? (
                      <AmountText value={mfDetail.nav} decimals={2} />
                    ) : (
                      'NAV unavailable'
                    )}
                  </p>
                  {mfDetail.navDate && (
                    <span className="text-xs text-text-muted">NAV date {mfDetail.navDate}</span>
                  )}
                </div>
                {Array.isArray(mfDetail.history) && mfDetail.history.length > 1 && (
                  <div className="mt-3">
                    <MfSparkline history={mfDetail.history} />
                    <p className="mt-1 text-[11px] text-text-muted">
                      {mfDetail.history.length} NAV data points from AMFI.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
              <h2 className="text-sm font-bold">Direct vs Regular fee drag</h2>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Monthly SIP (₹)</label>
                  <input
                    type="number"
                    value={dragForm.monthlySip}
                    onChange={(e) => setDragForm({ ...dragForm, monthlySip: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Years</label>
                  <input
                    type="number"
                    value={dragForm.years}
                    onChange={(e) => setDragForm({ ...dragForm, years: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Gross return (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={dragForm.grossReturnPct}
                    onChange={(e) => setDragForm({ ...dragForm, grossReturnPct: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Regular TER (%)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={dragForm.regularTerPct}
                    onChange={(e) => setDragForm({ ...dragForm, regularTerPct: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Direct TER (%)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={dragForm.directTerPct}
                    onChange={(e) => setDragForm({ ...dragForm, directTerPct: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-2xl bg-surface-2 p-3">
                  <p className="text-[11px] text-text-muted">Direct plan value</p>
                  <p className="font-bold text-success tabular-nums">
                    <AmountText value={dragResult.directValue} compact />
                  </p>
                </div>
                <div className="rounded-2xl bg-surface-2 p-3">
                  <p className="text-[11px] text-text-muted">Regular plan value</p>
                  <p className="font-bold tabular-nums">
                    <AmountText value={dragResult.regularValue} compact />
                  </p>
                </div>
              </div>
              <p className="mt-2 text-xs text-text-secondary">
                Choosing Direct saves{' '}
                <span className="font-semibold text-success">
                  <AmountText value={dragResult.commissionLost} compact />
                </span>{' '}
                in commissions over {dragForm.years || 0} years.
              </p>
            </div>

            <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
              <h2 className="text-sm font-bold">Step-Up SIP calculator</h2>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Initial SIP (₹)</label>
                  <input
                    type="number"
                    value={stepUpForm.initialMonthlySip}
                    onChange={(e) => setStepUpForm({ ...stepUpForm, initialMonthlySip: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Annual step-up (%)</label>
                  <input
                    type="number"
                    value={stepUpForm.stepUpPctAnnual}
                    onChange={(e) => setStepUpForm({ ...stepUpForm, stepUpPctAnnual: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Years</label>
                  <input
                    type="number"
                    value={stepUpForm.years}
                    onChange={(e) => setStepUpForm({ ...stepUpForm, years: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Expected return (%)</label>
                  <input
                    type="number"
                    value={stepUpForm.expectedReturnPct}
                    onChange={(e) => setStepUpForm({ ...stepUpForm, expectedReturnPct: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Inflation (%)</label>
                  <input
                    type="number"
                    value={stepUpForm.inflationPct}
                    onChange={(e) => setStepUpForm({ ...stepUpForm, inflationPct: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-2xl bg-surface-2 p-3">
                  <p className="text-[11px] text-text-muted">Step-Up SIP value</p>
                  <p className="font-bold text-primary tabular-nums">
                    <AmountText value={stepUpResult.stepUpFutureValue} compact />
                  </p>
                </div>
                <div className="rounded-2xl bg-surface-2 p-3">
                  <p className="text-[11px] text-text-muted">Flat SIP value</p>
                  <p className="font-bold tabular-nums">
                    <AmountText value={stepUpResult.flatFutureValue} compact />
                  </p>
                </div>
              </div>
              <p className="mt-2 text-xs text-text-secondary">
                Invested <AmountText value={stepUpResult.invested} compact /> · real purchasing power{' '}
                <AmountText value={stepUpResult.realPurchasingPower} compact />.
              </p>
            </div>
          </div>
        </div>
      )}

      {tab === 'compare' && (
        <div
          role="tabpanel"
          id="market-panel-compare"
          aria-labelledby="market-tab-compare"
          className="rounded-3xl border border-surface-3 bg-surface-1 p-5"
        >
          <h2 className="text-sm font-bold">Compare two securities</h2>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={compareA}
              onChange={(e) => setCompareA(e.target.value)}
              placeholder="RELIANCE.NS"
              className={inputClass}
            />
            <input
              type="text"
              value={compareB}
              onChange={(e) => setCompareB(e.target.value)}
              placeholder="TCS.NS"
              className={inputClass}
            />
            <button
              type="button"
              onClick={() => void runCompare()}
              disabled={comparing}
              className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50"
            >
              {comparing ? 'Comparing…' : 'Compare'}
            </button>
          </div>
          {compareQuotes.length > 0 && (
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {compareQuotes.map((quote) => (
                <div key={quote.symbol} className="rounded-2xl border border-surface-3 bg-surface-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold">{quote.name ?? quote.symbol}</p>
                      <p className="text-[11px] text-text-muted">{quote.symbol}</p>
                    </div>
                    <FreshnessBadge status={quote.status} isStale={quote.isStale} asOf={quote.asOf} />
                  </div>
                  <p className="mt-3 text-2xl font-bold tabular-nums">
                    {quote.price !== null ? (
                      <AmountText
                        value={quote.price}
                        currency={quote.currency === 'USD' ? 'USD' : 'INR'}
                        decimals={2}
                      />
                    ) : (
                      'Unavailable'
                    )}
                  </p>
                  <div className="mt-1 flex items-center justify-between text-xs">
                    <ChangeBadge value={quote.changePercent} />
                    <span className="text-text-muted">
                      Prev close{' '}
                      {quote.previousClose !== null ? (
                        <AmountText
                          value={quote.previousClose}
                          currency={quote.currency === 'USD' ? 'USD' : 'INR'}
                          decimals={2}
                        />
                      ) : (
                        '—'
                      )}
                    </span>
                  </div>
                  <Link
                    to={`/stock/${encodeURIComponent(quote.symbol)}`}
                    className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary"
                  >
                    Open details <ArrowUpRight size={13} />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'screener' && (
        <div
          role="tabpanel"
          id="market-panel-screener"
          aria-labelledby="market-tab-screener"
          className="rounded-3xl border border-surface-3 bg-surface-1 p-5"
        >
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Sparkles size={16} className="text-primary" /> Natural-language stock screener
          </h2>
          <p className="mt-1 text-xs text-text-muted">
            AI interprets your query, then prices are fetched from live/cached market data — AI never invents prices.
          </p>
          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={screenerQuery}
              onChange={(e) => setScreenerQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runScreener();
              }}
              placeholder="e.g. profitable large-cap IT stocks with low debt"
              className={inputClass}
            />
            <button
              type="button"
              onClick={() => void runScreener()}
              disabled={screening}
              className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50"
            >
              {screening ? 'Screening…' : 'Screen'}
            </button>
          </div>

          {screenerResult && (
            <div className="mt-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-primary">
                  {screenerResult.badge}
                </span>
                <span className="text-xs text-text-muted">Prices are live/cached quotes</span>
              </div>
              <p className="mt-3 text-sm text-text-secondary leading-relaxed">{screenerResult.summary}</p>
              <div className="mt-4 space-y-2">
                {screenerResult.results.map((item) => (
                  <div
                    key={item.symbol}
                    className="rounded-2xl border border-surface-3 bg-surface-2 p-4 flex flex-wrap items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold">
                        {item.symbol}{' '}
                        <span className="text-xs font-normal text-text-muted">{item.name}</span>
                      </p>
                      {item.reasoning && (
                        <p className="mt-1 text-xs text-text-secondary">{item.reasoning}</p>
                      )}
                      {item.risk && (
                        <p className="mt-1 text-[11px] text-warning">Risk: {item.risk}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold tabular-nums">
                        {item.price !== null ? (
                          <AmountText
                            value={item.price}
                            currency={item.currency === 'USD' ? 'USD' : 'INR'}
                            decimals={2}
                          />
                        ) : (
                          'Unavailable'
                        )}
                      </p>
                      <FreshnessBadge
                        status={item.quoteStatus}
                        isStale={item.isStale}
                        asOf={item.asOf}
                        className="mt-1"
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-text-muted">{screenerResult.disclaimer}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

function MfSparkline({ history }: { history: Array<{ date: string; nav: number }> }) {
  const points = useMemo(() => {
    const ordered = [...history].reverse().slice(-180);
    if (ordered.length < 2) return '';
    const values = ordered.map((p) => p.nav);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    return ordered
      .map((p, i) => {
        const x = (i / (ordered.length - 1)) * 300;
        const y = 80 - ((p.nav - min) / range) * 70;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [history]);

  if (!points) return null;
  return (
    <svg viewBox="0 0 300 90" className="w-full h-20" preserveAspectRatio="none">
      <polyline
        points={points}
        fill="none"
        stroke="var(--primary)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default MarketHub;
