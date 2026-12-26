import React, { useMemo } from 'react';
import { CheckCircle2, Circle, Download, Printer } from 'lucide-react';
import type { FinancialYear } from '../../lib/taxEngine';
import { buildCaDossierCsv, buildTaxCrunchPlaybook } from '../../lib/taxPlaybook';
import type { FifoTaxLotReport } from '../../lib/taxLots';

export interface TaxCrunchPlaybookProps {
  fy: FinancialYear;
  grossSalary: number;
  current80C: number;
  current80D: number;
  currentNps80CCD: number;
  lotReport?: FifoTaxLotReport | null;
}

export const TaxCrunchPlaybook: React.FC<TaxCrunchPlaybookProps> = ({
  fy,
  grossSalary,
  current80C,
  current80D,
  currentNps80CCD,
  lotReport,
}) => {
  const playbook = useMemo(
    () =>
      buildTaxCrunchPlaybook({
        fy,
        grossSalary,
        current80C,
        current80D,
        currentNps80CCD,
        lotReport,
      }),
    [fy, grossSalary, current80C, current80D, currentNps80CCD, lotReport]
  );

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify({ playbook, lotReport: lotReport ?? null }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rupeewise-ca-dossier-${fy}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadCsv = () => {
    if (!lotReport) return;
    const blob = new Blob([buildCaDossierCsv(lotReport)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rupeewise-capital-gains-${fy}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="space-y-3 rounded-2xl border border-surface-3 bg-surface-1 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-text-primary">FY {fy} Tax-Crunch Playbook</h3>
          <p className="text-[11px] text-text-muted">
            Recommended: <strong>{playbook.recommendedRegime} Regime</strong>
            {playbook.breakevenDeduction !== null &&
              ` · Breakeven Old deductions: ₹${Math.round(playbook.breakevenDeduction).toLocaleString('en-IN')}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 print:hidden">
          <button
            type="button"
            onClick={downloadJson}
            className="inline-flex items-center gap-1 rounded-xl border border-surface-3 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-surface-2"
          >
            <Download size={12} /> JSON
          </button>
          {lotReport && (
            <button
              type="button"
              onClick={downloadCsv}
              className="inline-flex items-center gap-1 rounded-xl border border-surface-3 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-surface-2"
            >
              <Download size={12} /> Gains CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 rounded-xl bg-primary px-2.5 py-1.5 text-[11px] font-semibold text-on-primary"
          >
            <Printer size={12} /> Print PDF
          </button>
        </div>
      </div>

      <ul className="space-y-2">
        {playbook.checklist.map((item) => (
          <li
            key={item.id}
            className="flex items-start justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2 text-xs"
          >
            <div className="flex items-start gap-2">
              {item.completed ? (
                <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-success" />
              ) : (
                <Circle size={14} className="mt-0.5 shrink-0 text-warning" />
              )}
              <div>
                <p className="font-semibold text-text-primary">{item.title}</p>
                <p className="text-[11px] text-text-muted">{item.actionSummary}</p>
              </div>
            </div>
            {item.potentialImpactInr > 0 && (
              <span className="shrink-0 font-semibold tabular-nums text-primary">
                ₹{item.potentialImpactInr.toLocaleString('en-IN')}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

export default TaxCrunchPlaybook;
