import React, { useMemo } from 'react';
import { AlertTriangle, Repeat, Tv } from 'lucide-react';
import { scanUpiMandates, type MandateTxInput } from '../../lib/mandateRadar';

export interface MandateRadarPanelProps {
  transactions: MandateTxInput[];
}

export const MandateRadarPanel: React.FC<MandateRadarPanelProps> = ({ transactions }) => {
  const report = useMemo(() => scanUpiMandates(transactions), [transactions]);

  if (report.mandates.length === 0) {
    return (
      <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4 text-xs text-text-muted">
        Add at least 2 months of debits to unlock the UPI AutoPay Mandate &amp; Vampire Creep Radar.
      </div>
    );
  }

  return (
    <section className="space-y-3 rounded-2xl border border-surface-3 bg-surface-1 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Repeat size={16} className="text-primary" />
          <h3 className="text-sm font-bold text-text-primary">UPI AutoPay Mandate Radar</h3>
        </div>
        <span className="rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold tabular-nums text-text-primary">
          ₹{report.totalAnnualBurnInr.toLocaleString('en-IN')}/yr est.
        </span>
      </div>

      {report.creepAlerts.length > 0 && (
        <div className="space-y-1.5">
          {report.creepAlerts.map((alert) => (
            <div
              key={alert.merchantKey}
              className="flex items-center gap-2 rounded-xl bg-warning/15 px-3 py-2 text-xs text-warning"
            >
              <AlertTriangle size={13} />
              <span>
                <strong>{alert.displayName}</strong> hiked +{alert.priceCreepPct}% (₹{alert.previousAmount} → ₹{alert.latestAmount})
              </span>
            </div>
          ))}
        </div>
      )}

      {report.duplicateClusterAlerts.map((dup) => (
        <div
          key={dup.cluster}
          className="flex items-center gap-2 rounded-xl bg-error/10 px-3 py-2 text-xs text-error"
        >
          <Tv size={13} />
          <span>
            {dup.count} active {dup.cluster.toUpperCase()} mandates ({dup.merchants.join(', ')}) — ₹
            {dup.annualBurnInr.toLocaleString('en-IN')}/yr combined.
          </span>
        </div>
      ))}

      <ul className="divide-y divide-surface-3">
        {report.mandates.slice(0, 8).map((m) => (
          <li key={m.merchantKey} className="flex items-center justify-between py-2 text-xs">
            <div>
              <p className="font-semibold text-text-primary">{m.displayName}</p>
              <p className="text-[11px] text-text-muted">
                {m.cadence} · next est. {m.nextExpectedDate}
              </p>
            </div>
            <div className="text-right tabular-nums">
              <p className="font-semibold text-text-primary">₹{m.latestAmount.toLocaleString('en-IN')}</p>
              <p className="text-[10px] text-text-muted">₹{m.annualBurnInr.toLocaleString('en-IN')}/yr</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default MandateRadarPanel;
