import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, BellPlus, LineChart, Plus, Search, Trash2, TrendingUp } from 'lucide-react';
import { api } from '../services/api';
import { useDialog } from '../context/DialogContext';
import { AmountText } from './ui/AmountText';
import { FreshnessBadge } from './ui/FreshnessBadge';
import { EmptyState } from './ui/EmptyState';
import { Sheet } from './ui/Sheet';
import { SkeletonCard } from './ui/Skeleton';
import { PageHeader } from './ui/PageHeader';
import type { AlertCondition, CandlePoint, SearchResultItem, WatchlistRecord } from '../lib/uiTypes';

function Sparkline({ candles }: { candles: CandlePoint[] }) {
  const points = useMemo(() => {
    if (!Array.isArray(candles) || candles.length < 2) return '';
    const closes = candles.map((c) => Number(c.close)).filter(Number.isFinite);
    if (closes.length < 2) return '';
    const min = Math.min(...closes);
    const max = Math.max(...closes);
    const range = max - min || 1;
    return closes
      .map(
        (value, index) =>
          `${((index / (closes.length - 1)) * 100).toFixed(1)},${(30 - ((value - min) / range) * 26).toFixed(1)}`
      )
      .join(' ');
  }, [candles]);

  if (!points) return <div className="h-8 w-24 rounded bg-surface-2" />;
  const first = Number(candles[0]?.close);
  const last = Number(candles[candles.length - 1]?.close);
  const up = last >= first;
  return (
    <svg viewBox="0 0 100 34" className="h-8 w-24" preserveAspectRatio="none" aria-hidden>
      <polyline
        points={points}
        fill="none"
        stroke={up ? 'var(--success)' : 'var(--error)'}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const Watchlist: React.FC = () => {
  const { toast, confirm: confirmAction } = useDialog();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<WatchlistRecord[]>([]);
  const [sparklines, setSparklines] = useState<Record<string, CandlePoint[]>>({});

  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [adding, setAdding] = useState(false);

  const [alertTarget, setAlertTarget] = useState<any | null>(null);
  const [alertForm, setAlertForm] = useState({ condition: 'above' as 'above' | 'below', targetPrice: '', notes: '' });
  const [alertSaving, setAlertSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.watchlist.list();
      const list = res.watchlist ?? res.items ?? [];
      setItems(list);

      // Load tiny sparklines for equity symbols (best effort, limited to 6).
      const equities = list
        .filter((item) => item.exchange !== 'AMFI' && item.assetType !== 'mf')
        .slice(0, 6);
      const results = await Promise.all(
        equities.map(async (item) => {
          try {
            const raw = String(item.symbol ?? '').trim().toUpperCase();
            const historySymbol =
              raw.startsWith('^') || raw.includes('.')
                ? raw
                : item.exchange === 'BSE'
                  ? `${raw}.BO`
                  : item.exchange === 'NSE'
                    ? `${raw}.NS`
                    : raw;
            const history = await api.market.history(historySymbol, '1mo', '1d');
            return { symbol: item.symbol, candles: history.candles ?? [] };
          } catch {
            return { symbol: item.symbol, candles: [] };
          }
        })
      );
      const map: Record<string, CandlePoint[]> = {};
      results.forEach((r) => {
        map[r.symbol] = r.candles;
      });
      setSparklines(map);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not load watchlist.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.market.search(q);
        if (!cancelled) setSearchResults(Array.isArray(res.results) ? res.results.slice(0, 8) : []);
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
  }, [query]);

  const addItem = async (result: SearchResultItem) => {
    setAdding(true);
    try {
      const isFund = result.source === 'amfi' || result.schemeCode;
      await api.watchlist.add({
        symbol: String(result.schemeCode ?? result.symbol),
        exchange: isFund ? 'AMFI' : result.exchange === 'BSE' ? 'BSE' : result.exchange === 'US' ? 'US' : 'NSE',
        name: result.name,
        assetType: isFund ? 'mf' : result.type === 'INDEX' ? 'index' : result.type === 'ETF' ? 'etf' : 'stock',
      });
      setAddOpen(false);
      setQuery('');
      setSearchResults([]);
      await load();
      toast('Added to watchlist.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not add to watchlist.', 'error');
    } finally {
      setAdding(false);
    }
  };

  const removeItem = async (item: WatchlistRecord) => {
    const ok = await confirmAction({
      title: `Remove ${item.symbol}?`,
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.watchlist.remove({ symbol: item.symbol, exchange: item.exchange });
      setItems((prev) => prev.filter((i) => i.id !== item.id));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove item.', 'error');
    }
  };

  const createAlert = async () => {
    if (!alertTarget) return;
    const price = Number(alertForm.targetPrice);
    if (!Number.isFinite(price) || price <= 0) {
      toast('Enter a target price above 0.', 'warning');
      return;
    }
    setAlertSaving(true);
    try {
      await api.alerts.create({
        symbol: alertTarget.symbol,
        exchange: alertTarget.exchange === 'AMFI' ? 'NSE' : alertTarget.exchange,
        condition: alertForm.condition,
        targetPrice: price,
        notes: alertForm.notes.trim() || undefined,
      });
      toast(`Alert set for ${alertTarget.symbol} ${alertForm.condition} ₹${price}.`, 'success');
      setAlertTarget(null);
      setAlertForm({ condition: 'above', targetPrice: '', notes: '' });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create alert.', 'error');
    } finally {
      setAlertSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Activity}
        title="Market Pulse"
        subtitle="Track live quotes, sparklines and set price alerts in one tap."
        actions={
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="flex items-center gap-2 rounded-xl bg-primary px-3.5 py-2.5 text-sm font-bold text-primary-foreground"
          >
            <Plus size={16} /> Add symbol
          </button>
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<LineChart size={20} />}
          title="Your watchlist is empty"
          description="Add NSE/BSE stocks or mutual funds to track quotes and alerts."
          action={
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
            >
              Add symbol
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {items.map((item) => {
            const currency = item.currency === 'USD' ? 'USD' : 'INR';
            const changePct = item.changePercent;
            return (
              <div key={item.id} className="rounded-3xl border border-surface-3 bg-surface-1 p-4 transition-colors hover:border-primary/25">
                <div className="flex items-start justify-between gap-3">
                  <Link
                    to={item.exchange === 'AMFI' ? '/stocks' : `/stock/${encodeURIComponent(item.symbol)}`}
                    className="min-w-0"
                  >
                    <p className="text-sm font-bold text-text-main truncate hover:text-primary">
                      {item.symbol}
                    </p>
                    <p className="text-[11px] text-text-muted truncate">
                      {item.name} · {item.exchange}
                    </p>
                  </Link>
                  <button
                    type="button"
                    aria-label={`Remove ${item.symbol}`}
                    onClick={() => removeItem(item)}
                    className="rounded-lg p-1.5 text-text-muted hover:bg-error/10 hover:text-error"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                <div className="mt-3 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xl font-bold tabular-nums">
                      {item.price !== null && item.price !== undefined ? (
                        <AmountText value={item.price} currency={currency} decimals={2} />
                      ) : (
                        '—'
                      )}
                    </p>
                    <div className="mt-1 flex items-center gap-2">
                      {changePct !== null && changePct !== undefined ? (
                        <span
                          className={`text-xs font-semibold tabular-nums ${
                            changePct >= 0 ? 'text-success' : 'text-error'
                          }`}
                        >
                          {changePct >= 0 ? '+' : ''}
                          {Number(changePct).toFixed(2)}%
                        </span>
                      ) : (
                        <span className="text-xs text-text-muted">NAV</span>
                      )}
                      <FreshnessBadge
                        status={item.status}
                        isStale={item.isStale}
                        asOf={item.asOf}
                        navDate={item.navDate}
                        source={item.source}
                      />
                    </div>
                  </div>
                  {sparklines[item.symbol] && <Sparkline candles={sparklines[item.symbol]} />}
                </div>

                <div className="mt-4 flex gap-2">
                  <Link
                    to="/invest"
                    state={{ ticker: item.symbol }}
                    className="flex-1 rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-center text-xs font-semibold text-text-main hover:border-primary/40 hover:text-primary flex items-center justify-center gap-1.5"
                  >
                    <TrendingUp size={13} /> Simulate
                  </Link>
                  <button
                    type="button"
                    disabled={item.exchange === 'AMFI'}
                    onClick={() => {
                      setAlertTarget(item);
                      setAlertForm({
                        condition: 'above',
                        targetPrice: item.price ? String(Math.round(Number(item.price) * 1.05)) : '',
                        notes: '',
                      });
                    }}
                    className="flex-1 rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold text-text-main hover:border-primary/40 hover:text-primary disabled:opacity-40 flex items-center justify-center gap-1.5"
                  >
                    <BellPlus size={13} /> Create alert
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => navigate('/stocks')}
          className="rounded-xl border border-surface-3 bg-surface-1 px-3 py-2 text-xs font-semibold text-text-secondary"
        >
          Open Market Hub
        </button>
        <Link
          to="/alerts"
          className="rounded-xl border border-surface-3 bg-surface-1 px-3 py-2 text-xs font-semibold text-text-secondary"
        >
          Manage all alerts
        </Link>
      </div>

      <Sheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add to watchlist"
        size="sm"
      >
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" size={16} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
            placeholder="Search NSE/BSE stocks or AMFI funds…"
            className="w-full rounded-xl border border-surface-3 bg-surface-2 pl-10 pr-3 py-2.5 text-sm outline-none focus:border-primary"
          />
        </div>
        {searching && <p className="mt-2 text-xs text-text-muted">Searching…</p>}
        {searchResults.length > 0 && (
          <ul className="mt-3 divide-y divide-surface-3 rounded-2xl border border-surface-3 overflow-hidden">
            {searchResults.map((result) => (
              <li key={result.id ?? result.symbol ?? result.schemeCode}>
                <button
                  type="button"
                  disabled={adding}
                  onClick={() => addItem(result)}
                  className="w-full px-4 py-3 text-left hover:bg-surface-2 disabled:opacity-50"
                >
                  <p className="text-sm font-semibold">{result.symbol ?? result.schemeCode}</p>
                  <p className="text-xs text-text-muted truncate">{result.name}</p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>

      <Sheet
        open={Boolean(alertTarget)}
        onClose={() => setAlertTarget(null)}
        title={alertTarget ? `Alert for ${alertTarget.symbol}` : 'Create alert'}
        size="sm"
        footer={
          <button
            type="button"
            onClick={createAlert}
            disabled={alertSaving}
            className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
          >
            {alertSaving ? 'Saving…' : 'Create alert'}
          </button>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-text-muted mb-1.5">Condition</label>
            <select
              value={alertForm.condition}
              onChange={(e) => setAlertForm({ ...alertForm, condition: e.target.value as AlertCondition })}
              className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
            >
              <option value="above">Price goes above</option>
              <option value="below">Price falls below</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-text-muted mb-1.5">Target price (₹)</label>
            <input
              type="number"
              min={0.01}
              step="0.01"
              value={alertForm.targetPrice}
              onChange={(e) => setAlertForm({ ...alertForm, targetPrice: e.target.value })}
              className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-text-muted mb-1.5">Notes (optional)</label>
            <input
              type="text"
              value={alertForm.notes}
              onChange={(e) => setAlertForm({ ...alertForm, notes: e.target.value })}
              className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
              placeholder="Book partial profit"
            />
          </div>
          <p className="text-[11px] text-text-muted">
            Alerts are evaluated server-side every 15 minutes during market hours and saved to your notifications.
          </p>
        </div>
      </Sheet>
    </div>
  );
};

export default Watchlist;
