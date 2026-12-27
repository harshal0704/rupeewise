import React, { useMemo, useState } from 'react';
import { Activity } from 'lucide-react';
import {
  analyzeOptionsStrategyV2,
  NSE_INDEX_LOT_SIZES,
  type OptionLegV2,
} from '../../lib/optionsMath';

export interface GreeksDashboardProps {
  legs: OptionLegV2[];
  spot: number;
  indexKey?: keyof typeof NSE_INDEX_LOT_SIZES;
}

export const GreeksDashboard: React.FC<GreeksDashboardProps> = ({
  legs,
  spot,
  indexKey = 'NIFTY',
}) => {
  const [dteDays, setDteDays] = useState(30);
  const [ivShockPct, setIvShockPct] = useState(0);
  const lotSize = NSE_INDEX_LOT_SIZES[indexKey] ?? 75;

  const analysis = useMemo(
    () =>
      analyzeOptionsStrategyV2(legs, spot, {
        dteDays,
        baseIvPct: 14,
        ivShockPct,
        lotSize,
      }),
    [legs, spot, dteDays, ivShockPct, lotSize]
  );

  return (
    <section className="space-y-3 rounded-2xl border border-surface-3 bg-surface-1 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity size={16} className="text-primary" />
          <h3 className="text-sm font-bold text-text-primary">Live BSM Greeks &amp; What-If</h3>
        </div>
        <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[10px] font-semibold text-text-muted">
          POP {analysis.probabilityOfProfitPct}% · Lot {lotSize}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
        <label className="space-y-1">
          <span className="flex justify-between text-text-muted">
            <span>Days to Expiry (DTE)</span>
            <strong className="tabular-nums text-text-primary">{dteDays}d</strong>
          </span>
          <input
            type="range"
            min={0}
            max={90}
            value={dteDays}
            onChange={(e) => setDteDays(Number(e.target.value))}
            className="w-full accent-primary"
          />
        </label>
        <label className="space-y-1">
          <span className="flex justify-between text-text-muted">
            <span>IV Shock</span>
            <strong className="tabular-nums text-text-primary">
              {ivShockPct >= 0 ? '+' : ''}{ivShockPct}%
            </strong>
          </span>
          <input
            type="range"
            min={-15}
            max={30}
            value={ivShockPct}
            onChange={(e) => setIvShockPct(Number(e.target.value))}
            className="w-full accent-primary"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 text-xs">
        {[
          { label: 'Delta', val: analysis.greeks.delta.toFixed(2) },
          { label: 'Gamma', val: analysis.greeks.gamma.toFixed(4) },
          { label: 'Theta / day', val: `₹${analysis.greeks.thetaDaily.toFixed(0)}` },
          { label: 'Vega / 1%', val: `₹${analysis.greeks.vegaPerPct.toFixed(0)}` },
          { label: 'Rough Margin', val: `₹${Math.round(analysis.indicativeMarginInr).toLocaleString('en-IN')}` },
        ].map((item) => (
          <div key={item.label} className="rounded-xl bg-surface-2 p-2.5">
            <p className="text-[10px] text-text-muted">{item.label}</p>
            <p className="font-bold tabular-nums text-text-primary">{item.val}</p>
          </div>
        ))}
      </div>

      {analysis.payoffSeries.length > 1 && (() => {
        const allPts = [...analysis.payoffSeries, ...analysis.t0Series, ...analysis.midSeries];
        const minPnl = Math.min(...allPts.map((p) => p.pnl));
        const maxPnl = Math.max(...allPts.map((p) => p.pnl));
        const pnlSpan = Math.max(1, maxPnl - minPnl);
        const minPrice = analysis.payoffSeries[0].price;
        const maxPrice = analysis.payoffSeries[analysis.payoffSeries.length - 1].price;
        const priceSpan = Math.max(1, maxPrice - minPrice);
        const toPath = (series: Array<{ price: number; pnl: number }>) =>
          series
            .map((p, i) => {
              const x = ((p.price - minPrice) / priceSpan) * 560;
              const y = 135 - ((p.pnl - minPnl) / pnlSpan) * 120;
              return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
            })
            .join(' ');
        const zeroY = 135 - ((0 - minPnl) / pnlSpan) * 120;
        return (
          <div className="rounded-xl bg-surface-2 p-3">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[10px] text-text-muted">
              <span className="font-semibold text-text-primary">T+0 / T+mid / Expiry Payoff Curves</span>
              <span className="flex items-center gap-3">
                <span className="text-primary">● Expiry</span>
                <span className="text-info">● T+mid</span>
                <span className="text-warning">● T+0</span>
              </span>
            </div>
            <svg viewBox="0 0 560 150" className="h-32 w-full">
              <line x1="0" y1={zeroY} x2="560" y2={zeroY} stroke="var(--surface-4)" strokeDasharray="4 4" />
              <path d={toPath(analysis.payoffSeries)} fill="none" stroke="var(--primary)" strokeWidth="2" />
              <path d={toPath(analysis.midSeries)} fill="none" stroke="var(--info)" strokeWidth="1.5" strokeDasharray="4 3" />
              <path d={toPath(analysis.t0Series)} fill="none" stroke="var(--warning)" strokeWidth="1.5" />
            </svg>
          </div>
        );
      })()}

      <p className="text-[10px] text-text-muted">{analysis.disclaimer}</p>
    </section>
  );
};

export default GreeksDashboard;
