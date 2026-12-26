import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
const VolatilityReplayArena = lazy(() => import('./paper/VolatilityReplayArena'));
import { Award, BookOpen, Plus, Trash2, TrendingUp } from 'lucide-react';
import { api } from '../services/api';
import type { PaperTradeRecord, PaperTradeSummary } from '../lib/uiTypes';
import { useDialog } from '../context/DialogContext';
import { computeTradeExpectancy } from '../lib/portfolioMath';
import { todayIST } from '../lib/format';
import { AmountText } from './ui/AmountText';
import { EmptyState } from './ui/EmptyState';
import { Sheet } from './ui/Sheet';
import { PageHeader } from './ui/PageHeader';

const inputClass =
  'w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm text-text-main outline-none focus:border-primary';
const labelClass = 'block text-xs font-medium text-text-muted mb-1.5';

const emptyForm = {
  symbol: '',
  exchange: 'NSE' as 'NSE' | 'BSE' | 'US',
  direction: 'long' as 'long' | 'short',
  entryPrice: '',
  exitPrice: '',
  quantity: '',
  entryDate: todayIST(),
  exitDate: '',
  fees: '20',
  strategyTag: '',
  notes: '',
};

const PaperTradingJournal: React.FC = () => {
  const { toast, confirm: confirmAction } = useDialog();
  const [loading, setLoading] = useState(true);
  const [trades, setTrades] = useState<PaperTradeRecord[]>([]);
  const [summary, setSummary] = useState<PaperTradeSummary | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const [closeTrade, setCloseTrade] = useState<any | null>(null);
  const [closePrice, setClosePrice] = useState('');
  const [closeDate, setCloseDate] = useState(todayIST());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.paperTrades.list();
      setTrades(res.trades ?? []);
      setSummary(res.summary ?? null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not load paper trades.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const closedTrades = useMemo(() => trades.filter((t) => t.status === 'closed'), [trades]);

  const expectancy = useMemo(
    () =>
      computeTradeExpectancy(
        closedTrades.map((trade) => ({
          direction: trade.positionType === 'short' ? 'short' : 'long',
          entryPrice: Number(trade.entryPrice) || 0,
          exitPrice: Number(trade.exitPrice) || 0,
          quantity: Number(trade.quantity) || 0,
          fees: Number(trade.fees) || 0,
        }))
      ),
    [closedTrades]
  );

  const strategyBreakdown = useMemo(() => {
    const map = new Map<string, PaperTradeRecord[]>();
    for (const trade of closedTrades) {
      const tag = (trade.strategyTag || 'Untagged').trim();
      const list = map.get(tag) ?? [];
      list.push(trade);
      map.set(tag, list);
    }
    return [...map.entries()].map(([tag, list]) => {
      const stats = computeTradeExpectancy(
        list.map((trade) => ({
          direction: trade.positionType === 'short' ? 'short' : 'long',
          entryPrice: Number(trade.entryPrice) || 0,
          exitPrice: Number(trade.exitPrice) || 0,
          quantity: Number(trade.quantity) || 0,
          fees: Number(trade.fees) || 0,
        }))
      );
      return { tag, count: list.length, ...stats };
    });
  }, [closedTrades]);

  const submitTrade = async () => {
    const entryPrice = Number(form.entryPrice);
    const quantity = Number(form.quantity);
    if (!form.symbol.trim() || !Number.isFinite(entryPrice) || entryPrice <= 0) {
      toast('Enter a symbol and valid entry price.', 'warning');
      return;
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      toast('Quantity must be above 0.', 'warning');
      return;
    }
    const exitPrice = form.exitPrice.trim() === '' ? null : Number(form.exitPrice);
    if (exitPrice !== null && (!Number.isFinite(exitPrice) || exitPrice <= 0)) {
      toast('Exit price must be above 0.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await api.paperTrades.create({
        symbol: form.symbol.trim().toUpperCase(),
        exchange: form.exchange,
        direction: form.direction,
        entryPrice,
        exitPrice,
        quantity,
        entryDate: form.entryDate,
        exitDate: exitPrice !== null ? form.exitDate || todayIST() : null,
        fees: Number(form.fees) || 0,
        strategyTag: form.strategyTag.trim() || undefined,
        notes: form.notes.trim() || undefined,
      });
      setFormOpen(false);
      setForm(emptyForm);
      await load();
      toast('Paper trade logged.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save trade.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const submitClose = async () => {
    if (!closeTrade) return;
    const price = Number(closePrice);
    if (!Number.isFinite(price) || price <= 0) {
      toast('Enter a valid exit price.', 'warning');
      return;
    }
    try {
      await api.paperTrades.update(closeTrade.id, {
        exitPrice: price,
        exitDate: closeDate,
      });
      setCloseTrade(null);
      setClosePrice('');
      await load();
      toast('Trade closed.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not close trade.', 'error');
    }
  };

  const deleteTrade = async (trade: PaperTradeRecord) => {
    const ok = await confirmAction({
      title: `Delete ${trade.symbol} trade?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    await api.paperTrades.remove(trade.id).catch(() => undefined);
    setTrades((prev) => prev.filter((t) => t.id !== trade.id));
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={BookOpen}
        title="Paper Trading Journal"
        subtitle="Long & short P&L, fees, weighted expectancy and strategy win rates."
        actions={
          <button
            type="button"
            onClick={() => {
              setForm(emptyForm);
              setFormOpen(true);
            }}
            className="flex items-center gap-2 rounded-xl bg-primary px-3.5 py-2.5 text-sm font-bold text-primary-foreground"
          >
            <Plus size={16} /> Log trade
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
          <p className="text-xs text-text-muted">Total P&amp;L</p>
          <p className="mt-1 text-lg font-bold tabular-nums">
            <AmountText value={Number(summary?.totalPnl ?? expectancy.totalPnl) || 0} signed compact />
          </p>
        </div>
        <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
          <p className="text-xs text-text-muted">Win rate</p>
          <p className="mt-1 text-lg font-bold tabular-nums">
            {(expectancy.winRate * 100).toFixed(1)}%
          </p>
        </div>
        <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
          <p className="text-xs text-text-muted">Avg win</p>
          <p className="mt-1 text-lg font-bold text-success tabular-nums">
            <AmountText value={expectancy.avgWin} compact />
          </p>
        </div>
        <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
          <p className="text-xs text-text-muted">Avg loss</p>
          <p className="mt-1 text-lg font-bold text-error tabular-nums">
            <AmountText value={expectancy.avgLoss} compact />
          </p>
        </div>
        <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
          <p className="text-xs text-text-muted">Expectancy / trade</p>
          <p className="mt-1 text-lg font-bold tabular-nums">
            <AmountText value={expectancy.expectancy} signed compact />
          </p>
        </div>
      </div>

      {strategyBreakdown.length > 0 && (
        <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Award size={15} className="text-primary" /> Win rate by strategy tag
          </h2>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {strategyBreakdown.map((entry) => (
              <div key={entry.tag} className="rounded-2xl bg-surface-2 px-3 py-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-text-main">{entry.tag}</span>
                  <span className="text-text-muted">{entry.count} trades</span>
                </div>
                <p className="mt-1 text-text-secondary">
                  Win rate {(entry.winRate * 100).toFixed(0)}% · expectancy{' '}
                  <AmountText value={entry.expectancy} signed />
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="skeleton h-40 rounded-3xl" />
      ) : trades.length === 0 ? (
        <EmptyState
          icon={<TrendingUp size={20} />}
          title="No paper trades yet"
          description="Log a long or short idea with realistic fees to build your journal."
        />
      ) : (
        <div className="rounded-3xl border border-surface-3 bg-surface-1 overflow-hidden">
          <ul className="divide-y divide-surface-3">
            {trades.map((trade) => (
              <li key={trade.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text-main flex items-center gap-2">
                      {trade.symbol}
                      <span
                        className={`text-[10px] uppercase rounded-full px-2 py-0.5 ${
                          trade.positionType === 'short'
                            ? 'bg-error/10 text-error'
                            : 'bg-success/10 text-success'
                        }`}
                      >
                        {trade.positionType}
                      </span>
                      <span className="text-[10px] uppercase rounded-full bg-surface-2 px-2 py-0.5 text-text-muted">
                        {trade.status}
                      </span>
                      {trade.strategyTag && (
                        <span className="text-[10px] rounded-full bg-primary/10 px-2 py-0.5 text-primary">
                          {trade.strategyTag}
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-[11px] text-text-muted">
                      {trade.exchange} · qty {trade.quantity} · entry{' '}
                      <AmountText value={Number(trade.entryPrice)} decimals={2} />
                      {trade.exitPrice !== null && (
                        <>
                          {' '}→ exit <AmountText value={Number(trade.exitPrice)} decimals={2} />
                        </>
                      )}
                      {' '}· fees <AmountText value={Number(trade.fees) || 0} />
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {trade.status === 'closed' && trade.pnl !== null ? (
                      <div className="text-right">
                        <p
                          className={`text-sm font-bold tabular-nums ${
                            Number(trade.pnl) >= 0 ? 'text-success' : 'text-error'
                          }`}
                        >
                          <AmountText value={Number(trade.pnl)} signed />
                        </p>
                        <p className="text-[11px] text-text-muted">
                          {Number(trade.pnlPercent) >= 0 ? '+' : ''}
                          {Number(trade.pnlPercent).toFixed(2)}%
                        </p>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setCloseTrade(trade);
                          setClosePrice('');
                          setCloseDate(todayIST());
                        }}
                        className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-1.5 text-xs font-semibold text-primary"
                      >
                        Close trade
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Delete ${trade.symbol} trade`}
                      onClick={() => deleteTrade(trade)}
                      className="rounded-lg p-2 text-text-muted hover:text-error"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Sheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Log paper trade"
        size="sm"
        footer={
          <button
            type="button"
            onClick={submitTrade}
            disabled={saving}
            className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save trade'}
          </button>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Symbol</label>
              <input
                type="text"
                value={form.symbol}
                onChange={(e) => setForm({ ...form, symbol: e.target.value })}
                placeholder="RELIANCE"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Exchange</label>
              <select
                value={form.exchange}
                onChange={(e) => setForm({ ...form, exchange: e.target.value as 'NSE' | 'BSE' | 'US' })}
                className={inputClass}
              >
                <option value="NSE">NSE</option>
                <option value="BSE">BSE</option>
                <option value="US">US</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Direction</label>
              <select
                value={form.direction}
                onChange={(e) => setForm({ ...form, direction: e.target.value as 'long' | 'short' })}
                className={inputClass}
              >
                <option value="long">Long</option>
                <option value="short">Short</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Quantity</label>
              <input
                type="number"
                min={1}
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Entry price</label>
              <input
                type="number"
                step="0.01"
                value={form.entryPrice}
                onChange={(e) => setForm({ ...form, entryPrice: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Entry date</label>
              <input
                type="date"
                value={form.entryDate}
                onChange={(e) => setForm({ ...form, entryDate: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Exit price (optional)</label>
              <input
                type="number"
                step="0.01"
                value={form.exitPrice}
                onChange={(e) => setForm({ ...form, exitPrice: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Exit date</label>
              <input
                type="date"
                value={form.exitDate}
                onChange={(e) => setForm({ ...form, exitDate: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Fees (₹)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={form.fees}
                onChange={(e) => setForm({ ...form, fees: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Strategy tag</label>
              <input
                type="text"
                value={form.strategyTag}
                onChange={(e) => setForm({ ...form, strategyTag: e.target.value })}
                placeholder="Breakout, Swing…"
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>Notes</label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={inputClass}
            />
          </div>
        </div>
      </Sheet>

      <Sheet
        open={Boolean(closeTrade)}
        onClose={() => setCloseTrade(null)}
        title={closeTrade ? `Close ${closeTrade.symbol}` : 'Close trade'}
        size="sm"
        footer={
          <button
            type="button"
            onClick={submitClose}
            className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground"
          >
            Close trade
          </button>
        }
      >
        <div className="space-y-3">
          <div>
            <label className={labelClass}>Exit price</label>
            <input
              type="number"
              step="0.01"
              value={closePrice}
              onChange={(e) => setClosePrice(e.target.value)}
              className={inputClass}
              autoFocus
            />
          </div>
          <div>
            <label className={labelClass}>Exit date</label>
            <input
              type="date"
              value={closeDate}
              onChange={(e) => setCloseDate(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      </Sheet>

      <Suspense fallback={null}>
        <div className="mt-6">
          <VolatilityReplayArena />
        </div>
      </Suspense>
    </div>
  );
};

export default PaperTradingJournal;
