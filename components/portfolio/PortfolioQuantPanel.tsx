import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle } from 'lucide-react';
import { api } from '../../services/api';

interface QuantPayload {
  quant?: {
    status?: string;
    alignedDays?: number;
    betaVsNifty?: number | null;
    sortinoRatio?: number | null;
    annualizedVolatilityPct?: number | null;
    var95OneDay?: number | null;
    cvar95OneDay?: number | null;
    insufficientHistorySymbols?: string[];
  };
  overlap?: {
    estimatedAnnualTerDragInr?: number;
    concentratedAlerts?: Array<{
      symbol: string;
      effectiveWeightPct: number;
      sources: string[];
    }>;
  };
  valuationBasis?: string;
  disclosureNote?: string;
}

export const PortfolioQuantPanel: React.FC = () => {
  const [data, setData] = useState<QuantPayload | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void api.portfolio
      .quant()
      .then((res) => {
        if (!cancelled) setData(res as unknown as QuantPayload);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error || !data) return null;

  const q = data.quant;
  const overlap = data.overlap;
  const alerts = overlap?.concentratedAlerts ?? [];

  return (
    <section className="mt-5 space-y-3 rounded-3xl border border-surface-3 bg-surface-1 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity size={16} className="text-primary" />
          <h2 className="text-sm font-bold text-text-main">Risk Metrics &amp; MF Overlap X-Ray</h2>
        </div>
        {data.valuationBasis && (
          <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[10px] font-semibold text-text-muted">
            Basis: {data.valuationBasis === 'live_or_cached' ? 'Live / cached' : 'Mixed / cost'}
          </span>
        )}
      </div>

      {q?.status === 'ok' ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 text-xs">
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-[10px] text-text-muted">Beta vs NIFTY</p>
            <p className="font-bold tabular-nums text-text-main">{q.betaVsNifty ?? '—'}</p>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-[10px] text-text-muted">Sortino Ratio</p>
            <p className="font-bold tabular-nums text-text-main">{q.sortinoRatio ?? '—'}</p>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-[10px] text-text-muted">Volatility (Ann.)</p>
            <p className="font-bold tabular-nums text-text-main">
              {q.annualizedVolatilityPct !== null && q.annualizedVolatilityPct !== undefined
                ? `${q.annualizedVolatilityPct}%`
                : '—'}
            </p>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-[10px] text-text-muted">95% 1D VaR</p>
            <p className="font-bold tabular-nums text-warning">
              {q.var95OneDay !== null && q.var95OneDay !== undefined
                ? `₹${Math.round(q.var95OneDay).toLocaleString('en-IN')}`
                : '—'}
            </p>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-[10px] text-text-muted">95% CVaR</p>
            <p className="font-bold tabular-nums text-error">
              {q.cvar95OneDay !== null && q.cvar95OneDay !== undefined
                ? `₹${Math.round(q.cvar95OneDay).toLocaleString('en-IN')}`
                : '—'}
            </p>
          </div>
        </div>
      ) : (
        <p className="rounded-xl bg-surface-2 px-3 py-2.5 text-xs text-text-muted">
          Insufficient aligned 1Y price history ({q?.alignedDays ?? 0} days; need ≥ 30) to compute Beta, Sortino, and VaR.
        </p>
      )}

      {alerts.length > 0 && (
        <div className="space-y-1.5">
          {alerts.map((a) => (
            <div
              key={a.symbol}
              className="flex items-center gap-2 rounded-xl bg-warning/15 px-3 py-2 text-xs text-warning"
            >
              <AlertTriangle size={13} />
              <span>
                <strong>{a.symbol}</strong> effective exposure is{' '}
                <strong>{a.effectiveWeightPct}%</strong> across {a.sources.join(', ')}.
              </span>
            </div>
          ))}
        </div>
      )}

      {typeof overlap?.estimatedAnnualTerDragInr === 'number' && overlap.estimatedAnnualTerDragInr > 0 && (
        <p className="text-[11px] text-text-muted tabular-nums">
          Est. annual MF TER drag vs 0.20% index baseline: ₹{Math.round(overlap.estimatedAnnualTerDragInr).toLocaleString('en-IN')}/yr.
        </p>
      )}

      {data.disclosureNote && (
        <p className="text-[10px] text-text-muted">{data.disclosureNote}</p>
      )}
    </section>
  );
};

export default PortfolioQuantPanel;
