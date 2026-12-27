import React, { useMemo, useState } from 'react';
import { Download, Eye, EyeOff, Sparkles } from 'lucide-react';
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

  const exportPng = () => {
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 420;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0f1218';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);

    ctx.fillStyle = '#10b981';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('RUPEEWISE · MONEY PULSE WRAPPED', 44, 62);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(card.tier, 44, 114);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '16px sans-serif';
    ctx.fillText(
      revealRupees && netWorthOptional !== undefined
        ? `Net Worth: ₹${Math.round(netWorthOptional).toLocaleString('en-IN')}`
        : 'Discrete mode active — ₹ amounts masked',
      44,
      148
    );

    const tiles = [
      card.savingsRateLabel,
      card.streakLabel,
      card.healthScoreLabel,
      card.feeEfficiencyLabel,
    ];
    tiles.forEach((label, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 44 + col * 324;
      const y = 186 + row * 78;
      ctx.fillStyle = '#1a202c';
      ctx.fillRect(x, y, 304, 60);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 17px sans-serif';
      ctx.fillText(label, x + 16, y + 36);
    });

    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px sans-serif';
    ctx.fillText(
      `${card.taxEfficiencyLabel}${card.paperBadge ? ` · ${card.paperBadge}` : ''}`,
      44,
      368
    );

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rupeewise-money-pulse.png';
    a.click();
  };

  return (
    <section className="space-y-4 rounded-3xl border border-primary/30 bg-surface-1 p-5 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-[11px] font-bold text-primary">
          <Sparkles size={12} /> Money Pulse Wrapped
        </span>
        <div className="flex items-center gap-2">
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
          <button
            type="button"
            onClick={exportPng}
            className="inline-flex items-center gap-1 rounded-xl border border-surface-3 px-2.5 py-1 text-[11px] font-semibold text-text-primary hover:bg-surface-2"
          >
            <Download size={12} /> PNG
          </button>
        </div>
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
