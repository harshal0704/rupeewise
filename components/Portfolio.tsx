import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
const PortfolioQuantPanel = lazy(() => import('./portfolio/PortfolioQuantPanel'));
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Briefcase,
  FileSpreadsheet,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  ConcentrationData,
  ExchangeCode,
  HoldingAssetType,
  HoldingRecord,
  PortfolioSummary,
} from '../lib/uiTypes';
import { useDialog } from '../context/DialogContext';
import { todayIST } from '../lib/format';
import { PageHeader } from './ui/PageHeader';
import { AmountText } from './ui/AmountText';
import { FreshnessBadge } from './ui/FreshnessBadge';
import { EmptyState } from './ui/EmptyState';
import { Sheet } from './ui/Sheet';
import { SkeletonCard } from './ui/Skeleton';

const EXCHANGES = ['NSE', 'BSE', 'US', 'AMFI'] as const;
const TYPES = ['stock', 'mutual_fund', 'etf', 'crypto', 'gold', 'bond', 'other'] as const;

const inputClass =
  'w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm text-text-main outline-none focus:border-primary';
const labelClass = 'block text-xs font-medium text-text-muted mb-1.5';

interface HoldingForm {
  id?: string;
  symbol: string;
  name: string;
  type: (typeof TYPES)[number];
  exchange: (typeof EXCHANGES)[number];
  quantity: string;
  avgPrice: string;
  acquiredAt: string;
  sector: string;
  targetAllocationPct: string;
}

function emptyHolding(): HoldingForm {
  return {
    symbol: '',
    name: '',
    type: 'stock',
    exchange: 'NSE',
    quantity: '',
    avgPrice: '',
    acquiredAt: '',
    sector: '',
    targetAllocationPct: '',
  };
}

function parseTradeCsv(text: string): Array<{ symbol: string; quantity: number; avgPrice: number; acquiredAt?: string }> {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const splitLine = (line: string) => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (const ch of line) {
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };
  const normalize = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');
  let headerIdx = -1;
  let headers: string[] = [];
  for (let i = 0; i < Math.min(lines.length, 20); i += 1) {
    const cells = splitLine(lines[i]).map(normalize);
    if (cells.some((c) => c.includes('symbol')) && cells.some((c) => c.includes('qty') || c.includes('quantity'))) {
      headerIdx = i;
      headers = cells;
      break;
    }
  }
  if (headerIdx === -1) return [];
  const find = (...names: string[]) => headers.findIndex((h) => names.some((n) => h.includes(n)));
  const symbolCol = find('symbol', 'stockname', 'tradingsymbol');
  const qtyCol = find('quantity', 'qty');
  const priceCol = find('price', 'tradeprice', 'avgprice');
  const typeCol = find('tradetype', 'transactiontype', 'type', 'ordertype');
  const dateCol = find('tradedate', 'date');
  if (symbolCol < 0 || qtyCol < 0 || priceCol < 0) return [];

  const map = new Map<string, { qty: number; cost: number; earliest?: string }>();
  for (let i = headerIdx + 1; i < lines.length; i += 1) {
    const cells = splitLine(lines[i]);
    const symbol = (cells[symbolCol] || '').toUpperCase().replace(/\.(NS|BO)$/i, '');
    const qty = Math.abs(Number((cells[qtyCol] || '').replace(/,/g, '')));
    const price = Math.abs(Number((cells[priceCol] || '').replace(/,/g, '')));
    if (!symbol || !Number.isFinite(qty) || !Number.isFinite(price) || qty <= 0 || price <= 0) continue;
    const rawType = (typeCol >= 0 ? cells[typeCol] : '').toLowerCase();
    const isSell = /sell|sale|\bs\b/.test(rawType);
    const signedQty = isSell ? -qty : qty;
    const dateRaw = dateCol >= 0 ? cells[dateCol] : '';
    const dateMatch = /(\d{4}-\d{2}-\d{2})|(\d{2}[-/]\d{2}[-/]\d{4})/.exec(dateRaw);
    let isoDate: string | undefined;
    if (dateMatch) {
      if (dateMatch[1]) isoDate = dateMatch[1];
      else {
        const [d, m, y] = dateMatch[2].split(/[-/]/);
        isoDate = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
      }
    }
    const entry = map.get(symbol) ?? { qty: 0, cost: 0 };
    entry.qty += signedQty;
    entry.cost += signedQty * price;
    if (isoDate && (!entry.earliest || isoDate < entry.earliest)) entry.earliest = isoDate;
    map.set(symbol, entry);
  }
  return [...map.entries()]
    .filter(([, value]) => value.qty > 0)
    .map(([symbol, value]) => ({
      symbol,
      quantity: Math.round(value.qty * 10000) / 10000,
      avgPrice: Math.round((value.cost / value.qty) * 100) / 100,
      acquiredAt: value.earliest,
    }));
}

const Portfolio: React.FC = () => {
  const { toast, confirm: confirmAction } = useDialog();
  const [loading, setLoading] = useState(true);
  const [holdings, setHoldings] = useState<HoldingRecord[]>([]);
  const [summary, setSummary] = useState<PortfolioSummary | null>(null);
  const [concentration, setConcentration] = useState<ConcentrationData>({ warnings: [], rebalanceHints: [], sectorWeights: [] });
  const [isStale, setIsStale] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<HoldingForm>(emptyHolding());
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importPreview, setImportPreview] = useState<
    Array<{ symbol: string; quantity: number; avgPrice: number; acquiredAt?: string }>
  >([]);
  const [importing, setImporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.portfolio.list();
      setHoldings(Array.isArray(res.holdings) ? res.holdings : []);
      setSummary(res.summary ?? null);
      setConcentration(
        res.concentration ?? { warnings: [], rebalanceHints: [], sectorWeights: [] }
      );
      setIsStale(Boolean(res.isStale));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not load portfolio.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const openAdd = () => {
    setForm(emptyHolding());
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (holding: HoldingRecord) => {
    setForm({
      id: holding.id,
      symbol: holding.symbol ?? '',
      name: holding.name ?? '',
      type: (holding.type as HoldingAssetType) ?? 'stock',
      exchange: (holding.exchange as ExchangeCode) ?? 'NSE',
      quantity: String(holding.quantity ?? ''),
      avgPrice: String(holding.avgPrice ?? ''),
      acquiredAt: String(holding.acquiredAt ?? '').slice(0, 10),
      sector: holding.sector ?? '',
      targetAllocationPct:
        holding.targetAllocationPct !== null && holding.targetAllocationPct !== undefined
          ? String(holding.targetAllocationPct)
          : '',
    });
    setFormError('');
    setFormOpen(true);
  };

  const saveHolding = async () => {
    setFormError('');
    const quantity = Number(form.quantity);
    const avgPrice = Number(form.avgPrice);
    if (!form.symbol.trim()) {
      setFormError('Symbol or scheme code is required.');
      return;
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setFormError('Quantity must be above 0.');
      return;
    }
    if (!Number.isFinite(avgPrice) || avgPrice <= 0) {
      setFormError('Average price must be above 0.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        symbol: form.symbol.trim().toUpperCase(),
        name: form.name.trim() || undefined,
        type: form.type,
        exchange: form.exchange,
        quantity,
        avgPrice,
        acquiredAt: form.acquiredAt || null,
        sector: form.sector.trim() || null,
        targetAllocationPct: form.targetAllocationPct !== '' ? Number(form.targetAllocationPct) : null,
        schemeCode: form.exchange === 'AMFI' ? form.symbol.trim() : undefined,
      };
      if (form.id) {
        await api.portfolio.update(form.id, payload);
        toast('Holding updated.', 'success');
      } else {
        await api.portfolio.create(payload);
        toast('Holding added.', 'success');
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save holding.');
    } finally {
      setSaving(false);
    }
  };

  const deleteHolding = async (holding: HoldingRecord) => {
    const ok = await confirmAction({
      title: `Remove ${holding.symbol}?`,
      message: 'This removes the holding from your portfolio tracker.',
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.portfolio.remove(holding.id);
      setHoldings((prev) => prev.filter((h) => h.id !== holding.id));
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove holding.', 'error');
    }
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setImportText(text);
    setImportPreview(parseTradeCsv(text));
  };

  const importTrades = async () => {
    if (importPreview.length === 0) return;
    setImporting(true);
    try {
      for (const item of importPreview) {
        const exchange = item.symbol.includes('.BSE') ? 'BSE' : 'NSE';
        await api.portfolio.create({
          symbol: item.symbol,
          type: 'stock',
          exchange,
          quantity: item.quantity,
          avgPrice: item.avgPrice,
          acquiredAt: item.acquiredAt ?? null,
        });
      }
      toast(`Imported ${importPreview.length} holdings from tradebook.`, 'success');
      setImportOpen(false);
      setImportText('');
      setImportPreview([]);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const sectorWeights = concentration?.sectorWeights ?? [];
  const warnings = concentration?.warnings ?? [];
  const rebalanceHints = concentration?.rebalanceHints ?? [];

  const totalCurrent = Number(summary?.totalCurrentValue) || 0;
  const totalInvested = Number(summary?.totalInvested) || 0;
  const totalPnl = Number(summary?.totalPnl) || 0;
  const totalPnlPercent = Number(summary?.totalPnlPercent) || 0;

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Briefcase}
        title="Portfolio"
        subtitle="Live NSE/BSE prices and AMFI NAVs for your holdings."
        actions={
          <>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="rounded-xl border border-surface-3 bg-surface-1 px-3 py-2.5 text-sm font-semibold flex items-center gap-2"
            >
              <FileSpreadsheet size={15} className="text-primary" /> Import tradebook
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="rounded-xl bg-primary px-3 py-2.5 text-sm font-bold text-primary-foreground flex items-center gap-2"
            >
              <Plus size={16} /> Add holding
            </button>
          </>
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-3xl border border-surface-3 bg-surface-1 p-4">
              <p className="text-xs text-text-muted">Current value</p>
              <p className="mt-1 text-xl font-bold tabular-nums">
                <AmountText value={totalCurrent} compact />
              </p>
            </div>
            <div className="rounded-3xl border border-surface-3 bg-surface-1 p-4">
              <p className="text-xs text-text-muted">Invested</p>
              <p className="mt-1 text-xl font-bold tabular-nums">
                <AmountText value={totalInvested} compact />
              </p>
            </div>
            <div className="rounded-3xl border border-surface-3 bg-surface-1 p-4">
              <p className="text-xs text-text-muted">Total P&amp;L</p>
              <p className="mt-1 text-xl font-bold tabular-nums">
                <AmountText value={totalPnl} signed compact />
              </p>
              <p className={`text-xs ${totalPnl >= 0 ? 'text-success' : 'text-error'}`}>
                {totalPnlPercent >= 0 ? '+' : ''}
                {totalPnlPercent.toFixed(2)}%
              </p>
            </div>
            <div className="rounded-3xl border border-surface-3 bg-surface-1 p-4">
              <p className="text-xs text-text-muted">XIRR</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-primary">
                {summary?.xirrPct !== null && summary?.xirrPct !== undefined
                  ? `${Number(summary.xirrPct).toFixed(2)}%`
                  : '—'}
              </p>
              <p className="text-[11px] text-text-muted">Needs acquisition dates</p>
            </div>
          </div>

          {warnings.length > 0 && (
            <div className="rounded-3xl border border-warning/30 bg-warning/5 p-4">
              <h2 className="text-sm font-bold text-warning flex items-center gap-2">
                <AlertTriangle size={15} /> Concentration & drift warnings
              </h2>
              <ul className="mt-2 space-y-1 text-xs text-text-secondary">
                {warnings.map((warning: string, index: number) => (
                  <li key={index}>• {warning}</li>
                ))}
              </ul>
            </div>
          )}

          {rebalanceHints.length > 0 && (
            <div className="rounded-3xl border border-surface-3 bg-surface-1 p-4">
              <h2 className="text-sm font-bold">Rebalancing hints</h2>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {rebalanceHints.map((hint) => (
                  <div
                    key={hint.symbol}
                    className="rounded-2xl bg-surface-2 px-3 py-2.5 flex items-center justify-between text-xs"
                  >
                    <span className="font-semibold">{hint.symbol}</span>
                    <span className="text-text-muted">
                      {hint.currentPct.toFixed(1)}% → {hint.targetPct}% ·{' '}
                      <span className={hint.deltaInr >= 0 ? 'text-error' : 'text-success'}>
                        {hint.deltaInr >= 0 ? 'buy ' : 'sell '}
                        <AmountText value={Math.abs(hint.deltaInr)} compact />
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {sectorWeights.length > 0 && (
            <div className="rounded-3xl border border-surface-3 bg-surface-1 p-4">
              <h2 className="text-sm font-bold">Sector allocation</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {sectorWeights.map((sector) => (
                  <span
                    key={sector.sector}
                    className="rounded-full border border-surface-3 bg-surface-2 px-3 py-1 text-xs"
                  >
                    {sector.sector} · <span className="font-semibold">{sector.pct.toFixed(1)}%</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {holdings.length === 0 ? (
            <EmptyState
              icon={<Briefcase size={20} />}
              title="No holdings yet"
              description="Add a stock, ETF or AMFI mutual fund to track live value and XIRR."
              action={
                <button
                  type="button"
                  onClick={openAdd}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
                >
                  Add holding
                </button>
              }
            />
          ) : (
            <div className="rounded-3xl border border-surface-3 bg-surface-1 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-surface-3">
                <h2 className="text-sm font-bold">{holdings.length} holdings</h2>
                <button
                  type="button"
                  onClick={() => void load()}
                  className="text-xs text-text-muted hover:text-text-main flex items-center gap-1"
                >
                  <RefreshCw size={13} /> Refresh prices
                </button>
              </div>
              <ul className="divide-y divide-surface-3">
                {holdings.map((holding) => {
                  const currency = holding.currency === 'USD' ? 'USD' : 'INR';
                  const pnl = holding.pnl;
                  return (
                    <li key={holding.id} className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Link
                              to={holding.exchange === 'AMFI' ? '/stocks' : `/stock/${encodeURIComponent(holding.symbol)}`}
                              className="text-sm font-semibold text-text-main hover:text-primary truncate"
                            >
                              {holding.symbol}
                            </Link>
                            <span className="text-[10px] uppercase rounded-full bg-surface-2 px-2 py-0.5 text-text-muted">
                              {holding.exchange}
                            </span>
                            <FreshnessBadge
                              status={holding.priceStatus}
                              isStale={holding.isStale}
                              asOf={holding.asOf}
                              source={holding.source}
                            />
                          </div>
                          <p className="text-[11px] text-text-muted truncate">
                            {holding.name} · {holding.quantity} @{' '}
                            <AmountText value={holding.avgPrice} currency={currency} decimals={2} />
                          </p>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="text-right">
                            <p className="text-sm font-bold tabular-nums">
                              {holding.currentValue !== null && holding.currentValue !== undefined ? (
                                <AmountText value={holding.currentValue} currency={currency} compact />
                              ) : (
                                '—'
                              )}
                            </p>
                            <p
                              className={`text-xs font-semibold tabular-nums ${
                                pnl === null || pnl === undefined
                                  ? 'text-text-muted'
                                  : pnl >= 0
                                    ? 'text-success'
                                    : 'text-error'
                              }`}
                            >
                              {pnl !== null && pnl !== undefined ? (
                                <>
                                  <AmountText value={pnl} currency={currency} signed compact /> (
                                  {Number(holding.pnlPct) >= 0 ? '+' : ''}
                                  {Number(holding.pnlPct).toFixed(2)}%)
                                </>
                              ) : (
                                'Price unavailable'
                              )}
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Edit ${holding.symbol}`}
                            onClick={() => openEdit(holding)}
                            className="rounded-lg p-2 text-text-muted hover:bg-surface-2 hover:text-text-main"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${holding.symbol}`}
                            onClick={() => deleteHolding(holding)}
                            className="rounded-lg p-2 text-text-muted hover:bg-error/10 hover:text-error"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {isStale && (
                <p className="px-4 py-2 text-[11px] text-warning border-t border-surface-3">
                  Some prices are stale or delayed — cached values are shown with their as-of timestamps.
                </p>
              )}
            </div>
          )}
          <Suspense fallback={null}>
            <PortfolioQuantPanel />
          </Suspense>
        </>
      )}

      <Sheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.id ? 'Edit holding' : 'Add holding'}
        size="sm"
        footer={
          <button
            type="button"
            onClick={saveHolding}
            disabled={saving}
            className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save holding'}
          </button>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>
                {form.type === 'mutual_fund' || form.exchange === 'AMFI' ? 'AMFI scheme code' : 'Symbol'}
              </label>
              <input
                type="text"
                value={form.symbol}
                onChange={(e) => setForm({ ...form, symbol: e.target.value })}
                placeholder={form.exchange === 'AMFI' ? '122639' : 'RELIANCE'}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Exchange / source</label>
              <select
                value={form.exchange}
                onChange={(e) => setForm({ ...form, exchange: e.target.value as ExchangeCode })}
                className={inputClass}
              >
                {EXCHANGES.map((ex) => (
                  <option key={ex} value={ex}>{ex}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className={labelClass}>Name (optional)</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Asset type</label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as HoldingAssetType })}
                className={inputClass}
              >
                {TYPES.map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Quantity / units</label>
              <input
                type="number"
                step="0.0001"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Average buy price (₹)</label>
              <input
                type="number"
                step="0.01"
                value={form.avgPrice}
                onChange={(e) => setForm({ ...form, avgPrice: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Acquired date</label>
              <input
                type="date"
                max={todayIST()}
                value={form.acquiredAt}
                onChange={(e) => setForm({ ...form, acquiredAt: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Sector (optional)</label>
              <input
                type="text"
                value={form.sector}
                onChange={(e) => setForm({ ...form, sector: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Target allocation (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={form.targetAllocationPct}
                onChange={(e) => setForm({ ...form, targetAllocationPct: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          {formError && (
            <div role="alert" className="rounded-xl border border-error/30 bg-error/10 px-3 py-2 text-xs text-error">
              {formError}
            </div>
          )}
        </div>
      </Sheet>

      <Sheet
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Zerodha / Groww tradebook"
        description="CSV with Date, Symbol, Quantity, Price and Trade Type columns."
        size="md"
        footer={
          <button
            type="button"
            onClick={importTrades}
            disabled={importing || importPreview.length === 0}
            className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
          >
            {importing ? 'Importing…' : `Import ${importPreview.length} aggregated holdings`}
          </button>
        }
      >
        <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-surface-3 bg-surface-2 px-4 py-6 text-sm text-text-secondary cursor-pointer">
          <FileSpreadsheet size={18} />
          Choose tradebook CSV
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => void handleImportFile(e.target.files?.[0] ?? null)}
          />
        </label>
        <textarea
          value={importText}
          onChange={(e) => {
            setImportText(e.target.value);
            setImportPreview(parseTradeCsv(e.target.value));
          }}
          rows={5}
          placeholder="Or paste tradebook CSV text here…"
          className="mt-3 w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-xs outline-none focus:border-primary"
        />
        {importPreview.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {importPreview.map((item) => (
              <li
                key={item.symbol}
                className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-xs"
              >
                <span className="font-semibold">{item.symbol}</span>
                <span className="text-text-muted">
                  {item.quantity} units @ <AmountText value={item.avgPrice} decimals={2} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </div>
  );
};

export default Portfolio;
