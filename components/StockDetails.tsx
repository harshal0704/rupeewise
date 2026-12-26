import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarClock,
  LineChart as LineChartIcon,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { api } from '../services/api';
import type { CandlePoint, CorporateActionsData, QuoteSummary } from '../lib/uiTypes';
import { aiClient, type AiScreenerResponse } from '../services/aiClient';
import { useDialog } from '../context/DialogContext';
import { AmountText } from './ui/AmountText';
import { FreshnessBadge } from './ui/FreshnessBadge';
import { SkeletonCard } from './ui/Skeleton';
import { EmptyState } from './ui/EmptyState';

function toYahooSymbol(raw: string): string {
  const upper = raw.trim().toUpperCase();
  if (!upper) return upper;
  if (upper.startsWith('^') || upper.includes('.')) return upper;
  return `${upper}.NS`;
}

const StockDetails: React.FC = () => {
  const { symbol: rawSymbol = '' } = useParams();
  const navigate = useNavigate();
  const { toast } = useDialog();
  const symbol = useMemo(() => toYahooSymbol(decodeURIComponent(rawSymbol)), [rawSymbol]);

  const [quote, setQuote] = useState<QuoteSummary | null>(null);
  const [candles, setCandles] = useState<CandlePoint[]>([]);
  const [actions, setActions] = useState<CorporateActionsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState('6mo');
  const [historyLoading, setHistoryLoading] = useState(false);

  const [screener, setScreener] = useState<AiScreenerResponse | null>(null);
  const [screening, setScreening] = useState(false);

  const loadHistory = useCallback(
    async (range: string) => {
      setHistoryLoading(true);
      try {
        const res = await api.market.history(symbol, range, '1d');
        setCandles(Array.isArray(res.candles) ? res.candles : []);
      } catch {
        setCandles([]);
      } finally {
        setHistoryLoading(false);
      }
    },
    [symbol]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [quoteRes, actionsRes] = await Promise.all([
        api.market.quote(symbol),
        api.market.actions(symbol).catch(() => null),
      ]);
      const first = quoteRes.quotes?.[0] ?? null;
      setQuote(first);
      if (first && first.price === null) {
        setError('Live quote is unavailable for this symbol right now.');
      }
      if (actionsRes) setActions(actionsRes.actions?.[0] ?? null);
      await loadHistory(period);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load stock details.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, loadHistory]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol]);

  const changePeriod = (next: string) => {
    setPeriod(next);
    void loadHistory(next);
  };

  const runScreener = async () => {
    setScreening(true);
    try {
      const res = await aiClient.screener(`Analyse ${symbol} fundamentals and risks`);
      setScreener(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'AI summary unavailable.', 'error');
    } finally {
      setScreening(false);
    }
  };

  const currency = quote?.currency === 'USD' ? 'USD' : 'INR';

  const chart = useMemo(() => {
    if (candles.length < 2) return null;
    const closes = candles.map((c) => Number(c.close));
    const min = Math.min(...closes);
    const max = Math.max(...closes);
    const range = max - min || 1;
    const points = closes
      .map((close, index) => {
        const x = (index / (closes.length - 1)) * 600;
        const y = 180 - ((close - min) / range) * 160;
        return { x, y };
      });
    const path = points
      .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
      .join(' ');
    const up = closes[closes.length - 1] >= closes[0];
    return { path, min, max, up };
  }, [candles]);

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="group flex items-center gap-1.5 rounded-xl border border-surface-3 bg-surface-1 px-3 py-2 text-xs font-semibold text-text-secondary transition-colors hover:text-text-main"
        >
          <ArrowLeft size={15} className="transition-transform group-hover:-translate-x-0.5" /> Back
        </button>
        <span className="rounded-full border border-surface-3 bg-surface-2 px-3 py-1 text-[11px] font-bold tracking-wider text-text-muted">
          {symbol}
        </span>
      </div>

      {error && !quote?.price && (
        <EmptyState
          icon={<LineChartIcon size={20} />}
          title="Quote unavailable"
          description={error}
          action={
            <Link to="/stocks" className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">
              Back to Invest Hub
            </Link>
          }
        />
      )}

      {quote && (
        <>
          <section className="relative overflow-hidden rounded-3xl border border-surface-3 bg-surface-1 p-5 md:p-6">
            <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
            <div className="relative flex flex-wrap items-start justify-between gap-5">
              <div className="min-w-0">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_8px_24px_-12px_var(--primary-glow)]">
                    <LineChartIcon size={22} />
                  </span>
                  <div className="min-w-0">
                    <h1 className="truncate text-2xl font-black tracking-tight md:text-[2rem]">
                      <span className="gradient-text-hero">{quote.name ?? quote.symbol}</span>
                    </h1>
                    <p className="mt-0.5 text-xs font-medium text-text-muted">
                      {quote.symbol} · {quote.exchange ?? 'NSE'}
                    </p>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap items-baseline gap-3">
                  <span className="text-4xl font-black tabular-nums tracking-tight">
                    {quote.price !== null && quote.price !== undefined ? (
                      <AmountText value={quote.price} currency={currency} decimals={2} />
                    ) : (
                      '—'
                    )}
                  </span>
                  {quote.change !== null && quote.change !== undefined && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-sm font-bold tabular-nums ${
                        Number(quote.change) >= 0
                          ? 'border-success/25 bg-success/10 text-success'
                          : 'border-error/25 bg-error/10 text-error'
                      }`}
                    >
                      <TrendingUp
                        size={14}
                        className={Number(quote.change) >= 0 ? '' : 'rotate-180'}
                      />
                      {Number(quote.change) >= 0 ? '+' : ''}
                      {Number(quote.change).toFixed(2)} (
                      {Number(quote.changePercent) >= 0 ? '+' : ''}
                      {Number(quote.changePercent).toFixed(2)}%)
                    </span>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <FreshnessBadge
                    status={quote.status}
                    isStale={quote.isStale}
                    asOf={quote.asOf}
                    source={quote.source}
                  />
                  {quote.previousClose !== null && quote.previousClose !== undefined && (
                    <span className="text-xs text-text-muted">
                      Prev close{' '}
                      <AmountText value={quote.previousClose} currency={currency} decimals={2} />
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Link
                  to="/portfolio"
                  className="rounded-xl bg-primary px-3.5 py-2.5 text-xs font-bold text-primary-foreground"
                >
                  Add to Portfolio
                </Link>
                <Link
                  to="/invest"
                  state={{ ticker: quote.symbol }}
                  className="flex items-center gap-1.5 rounded-xl border border-surface-3 bg-surface-2 px-3.5 py-2.5 text-xs font-semibold"
                >
                  <TrendingUp size={14} /> Simulate SIP
                </Link>
              </div>
            </div>
          </section>

          <section className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold">Price history</h2>
              <div className="flex gap-1 rounded-xl border border-surface-3 bg-surface-2 p-1">
                {['1mo', '3mo', '6mo', '1y'].map((range) => (
                  <button
                    key={range}
                    type="button"
                    onClick={() => changePeriod(range)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                      period === range
                        ? 'bg-primary text-primary-foreground'
                        : 'text-text-muted hover:bg-surface-3 hover:text-text-main'
                    }`}
                  >
                    {range.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {historyLoading ? (
              <div className="mt-4 skeleton h-48 rounded-2xl" />
            ) : chart ? (
              <div className="mt-4">
                <svg viewBox="0 0 600 190" className="w-full h-48" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="priceArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.25" />
                      <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    d={`${chart.path} L 600 190 L 0 190 Z`}
                    fill="url(#priceArea)"
                  />
                  <path
                    d={chart.path}
                    fill="none"
                    stroke={chart.up ? 'var(--success)' : 'var(--error)'}
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </svg>
                <div className="flex justify-between text-[11px] text-text-muted">
                  <span>
                    Low <AmountText value={chart.min} currency={currency} decimals={2} />
                  </span>
                  <span>
                    High <AmountText value={chart.max} currency={currency} decimals={2} />
                  </span>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs text-text-muted">
                Historical candles unavailable right now.
              </p>
            )}
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <CalendarClock size={15} className="text-primary" /> Dividends & splits
              </h2>
              {!actions ||
              ((actions.dividends?.length ?? 0) === 0 && (actions.splits?.length ?? 0) === 0) ? (
                <p className="mt-3 text-xs text-text-muted">
                  No recent corporate actions reported for this symbol.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {(actions.dividends ?? []).slice(0, 6).map((div) => (
                    <li
                      key={`div-${div.date}-${div.amount}`}
                      className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-xs"
                    >
                      <span className="text-text-muted">{div.date}</span>
                      <span className="font-semibold text-success">
                        Dividend <AmountText value={div.amount} currency={currency} decimals={2} />
                      </span>
                    </li>
                  ))}
                  {(actions.splits ?? []).slice(0, 6).map((split) => (
                    <li
                      key={`split-${split.date}-${split.ratio}`}
                      className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-xs"
                    >
                      <span className="text-text-muted">{split.date}</span>
                      <span className="font-semibold text-info">Split {split.ratio}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Sparkles size={15} className="text-primary" /> AI research note
                </h2>
                <button
                  type="button"
                  onClick={() => void runScreener()}
                  disabled={screening}
                  className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                >
                  {screening ? 'Analysing…' : 'Generate'}
                </button>
              </div>
              {screener ? (
                <div className="mt-3">
                  <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-primary">
                    {screener.badge}
                  </span>
                  <p className="mt-2 text-xs text-text-secondary leading-relaxed">
                    {screener.summary}
                  </p>
                  {screener.results?.[0]?.reasoning && (
                    <p className="mt-2 text-xs text-text-main">{screener.results[0].reasoning}</p>
                  )}
                  <p className="mt-2 text-[11px] text-text-muted">{screener.disclaimer}</p>
                </div>
              ) : (
                <p className="mt-3 text-xs text-text-muted">
                  Generate a clearly-badged AI note. Prices always come from live/cached market data.
                </p>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
};

export default StockDetails;
