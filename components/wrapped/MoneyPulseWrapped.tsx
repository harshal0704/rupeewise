import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, Sparkles } from 'lucide-react';
import { buildWrappedCardMetrics, type WrappedMetricsInput } from '../../lib/wrappedMetrics';

export interface MoneyPulseWrappedProps {
  metrics: WrappedMetricsInput;
  netWorthOptional?: number;
}

/**
 * Privacy-safe "Money Pulse Wrapped" shareable card.
 * Discrete-mode first: absolute ₹ values stay masked unless the user explicitly toggles reveal.
 */
export const MoneyPulseWrapped: React.FC<MoneyPulseWrappedProps> = ({
  metrics,
  netWorthOptional,
}) => {
  const [revealRupees, setRevealRupees] = useState(false);
  const card = useMemo(() => buildWrappedCardMetrics(metrics), [metrics]);

  return (
    <section className="space-y-4 rounded-3xl border border-primary/30 bg-surface-1 p-5 shadow-lg">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-[11px] font-bold text-primary">
          <Sparkles size={12} /> Money Pulse Wrapped
        </span>
        {netWorthOptional !== undefined && (
          <button
            type="button"
            onClick={() => setRevealRupees((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-xl border border-surface-3 px-2.5 py-1 text-[11px] font-semibold text-text-muted hover:text-text-primary"
          >
            {revealRupees ? <EyeOff size={12} /> : <Eye size={12} />}
            {revealRupees ? 'Mask ₹' : 'Reveal ₹'}
          </button>
        )}
      </div>

      <div>
        <h3 className="text-xl font-extrabold text-text-primary">{card.tier}</h3>
        {revealRupees && netWorthOptional !== undefined ? (
          <p className="mt-1 text-sm font-semibold tabular-nums text-primary">
            Net Worth: ₹{Math.round(netWorthOptional).toLocaleString('en-IN')}
          </p>
        ) : (
          <p className="mt-1 text-xs text-text-muted">Discrete mode active — ₹ amounts masked.</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl bg-surface-2 p-3 font-semibold">{card.savingsRateLabel}</div>
        <div className="rounded-xl bg-surface-2 p-3 font-semibold">{card.streakLabel}</div>
        <div className="rounded-xl bg-surface-2 p-3 font-semibold">{card.healthScoreLabel}</div>
        <div className="rounded-xl bg-surface-2 p-3 font-semibold">{card.feeEfficiencyLabel}</div>
      </div>

      <p className="text-[11px] text-text-muted">
        {card.taxEfficiencyLabel}
        {card.paperBadge ? ` · ${card.paperBadge}` : ''}
      </p>
    </section>
  );
};

export default MoneyPulseWrapped;
