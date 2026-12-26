import React, { useCallback, useEffect, useState } from 'react';
import { BellRing, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import type { AlertCondition, AlertRecord, AlertSummary } from '../lib/uiTypes';
import { useDialog } from '../context/DialogContext';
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
  condition: 'above' as 'above' | 'below',
  targetPrice: '',
  notes: '',
};

const PriceAlertManager: React.FC = () => {
  const { toast, confirm: confirmAction } = useDialog();
  const [loading, setLoading] = useState(true);
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [summary, setSummary] = useState<AlertSummary | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [fetchingPrice, setFetchingPrice] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.alerts.list();
      setAlerts(res.alerts ?? []);
      setSummary(res.summary ?? null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not load alerts.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const fetchLivePrice = async () => {
    if (!form.symbol.trim()) {
      toast('Enter a symbol first.', 'warning');
      return;
    }
    setFetchingPrice(true);
    try {
      const raw = form.symbol.trim().toUpperCase();
      const symbol =
        form.exchange === 'US' || raw.includes('.') || raw.startsWith('^')
          ? raw
          : `${raw}.${form.exchange === 'BSE' ? 'BO' : 'NS'}`;
      const res = await api.market.quote(symbol);
      const price = res.quotes?.[0]?.price ?? null;
      setLivePrice(price);
      if (price === null) {
        toast('Live price unavailable — enter a target manually.', 'warning');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not fetch price.', 'error');
    } finally {
      setFetchingPrice(false);
    }
  };

  const createAlert = async () => {
    const price = Number(form.targetPrice);
    if (!form.symbol.trim() || !Number.isFinite(price) || price <= 0) {
      toast('Enter a symbol and a valid target price.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await api.alerts.create({
        symbol: form.symbol.trim().toUpperCase(),
        exchange: form.exchange,
        condition: form.condition,
        targetPrice: price,
        notes: form.notes.trim() || undefined,
      });
      setFormOpen(false);
      setForm(emptyForm);
      setLivePrice(null);
      await load();
      toast('Price alert created.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create alert.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (alert: AlertRecord) => {
    try {
      const res = await api.alerts.update(alert.id, { isActive: !alert.isActive });
      setAlerts((prev) => prev.map((a) => (a.id === alert.id ? res.alert : a)));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update alert.', 'error');
    }
  };

  const deleteAlert = async (alert: AlertRecord) => {
    const ok = await confirmAction({
      title: `Delete alert for ${alert.symbol}?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    await api.alerts.remove(alert.id).catch(() => undefined);
    setAlerts((prev) => prev.filter((a) => a.id !== alert.id));
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={BellRing}
        title="Price Alerts"
        subtitle="Evaluated server-side every 15 minutes; triggered alerts land in your notifications."
        actions={
          <>
            <button
              type="button"
              onClick={() => void load()}
              className="flex items-center gap-2 rounded-xl border border-surface-3 bg-surface-1 px-3 py-2.5 text-sm font-semibold"
            >
              <RefreshCw size={15} /> Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                setForm(emptyForm);
                setLivePrice(null);
                setFormOpen(true);
              }}
              className="flex items-center gap-2 rounded-xl bg-primary px-3.5 py-2.5 text-sm font-bold text-primary-foreground"
            >
              <Plus size={16} /> New alert
            </button>
          </>
        }
      />

      {summary && (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
            <p className="text-xs text-text-muted">Total</p>
            <p className="mt-1 text-xl font-bold">{summary.total ?? alerts.length}</p>
          </div>
          <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
            <p className="text-xs text-text-muted">Active</p>
            <p className="mt-1 text-xl font-bold text-primary">{summary.active ?? 0}</p>
          </div>
          <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
            <p className="text-xs text-text-muted">Triggered</p>
            <p className="mt-1 text-xl font-bold text-success">{summary.triggered ?? 0}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="skeleton h-40 rounded-3xl" />
      ) : alerts.length === 0 ? (
        <EmptyState
          icon={<BellRing size={20} />}
          title="No price alerts yet"
          description="Create an alert from here or directly from any watchlist row."
        />
      ) : (
        <div className="rounded-3xl border border-surface-3 bg-surface-1 overflow-hidden">
          <ul className="divide-y divide-surface-3">
            {alerts.map((alert) => (
              <li key={alert.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold flex items-center gap-2">
                    {alert.symbol}
                    <span className="text-[10px] uppercase rounded-full bg-surface-2 px-2 py-0.5 text-text-muted">
                      {alert.exchange}
                    </span>
                    {alert.isTriggered && (
                      <span className="text-[10px] font-bold uppercase rounded-full bg-success/10 px-2 py-0.5 text-success">
                        Triggered
                      </span>
                    )}
                    {!alert.isActive && (
                      <span className="text-[10px] uppercase rounded-full bg-surface-2 px-2 py-0.5 text-text-muted">
                        Paused
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-text-muted">
                    {alert.condition === 'above' ? 'Goes above' : 'Falls below'}{' '}
                    <span className="font-semibold text-text-main">
                      <AmountText value={Number(alert.targetPrice)} decimals={2} />
                    </span>
                    {alert.lastCheckedPrice !== null && alert.lastCheckedPrice !== undefined && (
                      <>
                        {' '}· last checked{' '}
                        <AmountText value={Number(alert.lastCheckedPrice)} decimals={2} />
                      </>
                    )}
                    {alert.notes ? ` · ${alert.notes}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleActive(alert)}
                    className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-1.5 text-xs font-semibold"
                  >
                    {alert.isActive ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete alert for ${alert.symbol}`}
                    onClick={() => deleteAlert(alert)}
                    className="rounded-lg p-2 text-text-muted hover:text-error"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Sheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Create price alert"
        size="sm"
        footer={
          <button
            type="button"
            onClick={createAlert}
            disabled={saving}
            className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Create alert'}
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
                onChange={(e) => {
                  setForm({ ...form, symbol: e.target.value });
                  setLivePrice(null);
                }}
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
          </div>

          <button
            type="button"
            onClick={() => void fetchLivePrice()}
            disabled={fetchingPrice}
            className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold text-text-main disabled:opacity-50"
          >
            {fetchingPrice
              ? 'Fetching…'
              : livePrice !== null
                ? `Live price: ₹${livePrice.toFixed(2)}`
                : 'Fetch current price'}
          </button>

          {livePrice !== null && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    condition: 'above',
                    targetPrice: String(Math.round(livePrice * 1.05 * 100) / 100),
                  })
                }
                className="rounded-full border border-surface-3 bg-surface-2 px-3 py-1 text-[11px] font-medium"
              >
                +5% above
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    condition: 'below',
                    targetPrice: String(Math.round(livePrice * 0.95 * 100) / 100),
                  })
                }
                className="rounded-full border border-surface-3 bg-surface-2 px-3 py-1 text-[11px] font-medium"
              >
                -5% below
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Condition</label>
              <select
                value={form.condition}
                onChange={(e) => setForm({ ...form, condition: e.target.value as AlertCondition })}
                className={inputClass}
              >
                <option value="above">Goes above</option>
                <option value="below">Falls below</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Target price (₹)</label>
              <input
                type="number"
                step="0.01"
                value={form.targetPrice}
                onChange={(e) => setForm({ ...form, targetPrice: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Notes (optional)</label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={inputClass}
            />
          </div>
        </div>
      </Sheet>
    </div>
  );
};

export default PriceAlertManager;
