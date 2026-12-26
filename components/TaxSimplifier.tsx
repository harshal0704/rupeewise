import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
const TaxCrunchPlaybook = lazy(() => import('./tax/TaxCrunchPlaybook'));
import {
  Calculator,
  Download,
  FileText,
  Info,
  Printer,
  Save,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../services/api';
import type { SavedTaxRecord, TaxHarvestCandidate } from '../lib/uiTypes';
import { useDialog } from '../context/DialogContext';
import {
  calculateHRAExemption,
  calculateTaxEstimate,
  findRegimeBreakevenDeduction,
  getAdvanceTaxSchedule,
  getMonthlyTdsSchedule,
  recommendITRForm,
  SUPPORTED_FYS,
  type ITRFormAnswers,
  type FinancialYear,
} from '../lib/taxEngine';
import type {
  DeductionBreakdown,
  IncomeBreakdown,
} from '../types';
import { AmountText } from './ui/AmountText';
import { EmptyState } from './ui/EmptyState';
import { PageHeader } from './ui/PageHeader';

type TabId = 'calculator' | 'harvest' | 'hra' | 'breakeven' | 'itr';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'calculator', label: 'Tax Calculator' },
  { id: 'harvest', label: 'LTCG & Harvesting' },
  { id: 'hra', label: 'HRA Calculator' },
  { id: 'breakeven', label: 'Regime Breakeven' },
  { id: 'itr', label: 'ITR Selector' },
];

const inputClass =
  'w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm text-text-main outline-none focus:border-primary';
const labelClass = 'block text-xs font-medium text-text-muted mb-1.5';

const DEFAULT_INCOME: IncomeBreakdown = {
  salary: 0,
  business: 0,
  capitalGains: { stcg: 0, ltcg: 0, stcgDebt: 0, ltcgDebt: 0 },
  houseProperty: 0,
  other: 0,
};

const DEFAULT_DEDUCTIONS: DeductionBreakdown = {
  section80C: 0,
  section80D: 0,
  section80E: 0,
  section80G: 0,
  hra: 0,
  lta: 0,
  nps80CCD: 0,
  homeLoanInterest24B: 0,
  savingsInterest80TTA: 0,
  standardDeduction: 0,
};

function toNumber(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

const TaxSimplifier: React.FC = () => {
  const { toast } = useDialog();
  const [tab, setTab] = useState<TabId>('calculator');
  const [fy, setFy] = useState<FinancialYear>('2026-27');
  const [loadingRecord, setLoadingRecord] = useState(true);
  const [saving, setSaving] = useState(false);

  const [incomeFields, setIncomeFields] = useState({
    salary: '',
    business: '',
    stcg: '',
    ltcg: '',
    stcgDebt: '',
    ltcgDebt: '',
    houseProperty: '',
    other: '',
  });
  const [deductionFields, setDeductionFields] = useState({
    section80C: '',
    section80D: '',
    section80E: '',
    section80G: '',
    hra: '',
    lta: '',
    nps80CCD: '',
    homeLoanInterest24B: '',
    savingsInterest80TTA: '',
  });

  const [harvest, setHarvest] = useState<{
    candidates?: TaxHarvestCandidate[];
    ltcgExemptionLimit?: number;
    ltcgExemptionUsed?: number;
    ltcgRoomRemaining?: number;
    totalPotentialSavings?: number;
    realizedLtcgYtd?: number;
    holdingsScanned?: number;
    pricedHoldings?: number;
    unpricedHoldings?: string[];
    isStale?: boolean;
  } | null>(null);
  const [harvestLoading, setHarvestLoading] = useState(false);

  const [hraForm, setHraForm] = useState({
    basicSalaryAnnual: '600000',
    daAnnual: '0',
    hraReceivedAnnual: '240000',
    rentPaidAnnual: '300000',
    isMetro: true,
  });

  const [itrAnswers, setItrAnswers] = useState<ITRFormAnswers>({
    hasSalary: true,
    hasBusiness: false,
    hasCapitalGains: false,
    hasMultipleProperties: false,
    hasForeignAssets: false,
    presumptive44AD: false,
    totalIncome: 0,
  });

  const loadRecord = useCallback(async (year: FinancialYear) => {
    setLoadingRecord(true);
    try {
      const res = await api.tax.records.list(year);
      const record = res.record as SavedTaxRecord | null | undefined;
      if (record) {
        const inc = record.income ?? {};
        const cg = inc.capitalGains ?? {};
        setIncomeFields({
          salary: inc.salary ? String(inc.salary) : '',
          business: inc.business ? String(inc.business) : '',
          stcg: cg.stcg ? String(cg.stcg) : '',
          ltcg: cg.ltcg ? String(cg.ltcg) : '',
          stcgDebt: cg.stcgDebt ? String(cg.stcgDebt) : '',
          ltcgDebt: cg.ltcgDebt ? String(cg.ltcgDebt) : '',
          houseProperty: inc.houseProperty ? String(inc.houseProperty) : '',
          other: inc.other ? String(inc.other) : '',
        });
        const ded = record.deductions ?? {};
        setDeductionFields({
          section80C: ded.section80C ? String(ded.section80C) : '',
          section80D: ded.section80D ? String(ded.section80D) : '',
          section80E: ded.section80E ? String(ded.section80E) : '',
          section80G: ded.section80G ? String(ded.section80G) : '',
          hra: ded.hra ? String(ded.hra) : '',
          lta: ded.lta ? String(ded.lta) : '',
          nps80CCD: ded.nps80CCD ? String(ded.nps80CCD) : '',
          homeLoanInterest24B: ded.homeLoanInterest24B ? String(ded.homeLoanInterest24B) : '',
          savingsInterest80TTA: ded.savingsInterest80TTA ? String(ded.savingsInterest80TTA) : '',
        });
      }
    } catch {
      // No saved record yet — keep current values.
    } finally {
      setLoadingRecord(false);
    }
  }, []);

  useEffect(() => {
    void loadRecord(fy);
  }, [fy, loadRecord]);

  const income: IncomeBreakdown = useMemo(
    () => ({
      salary: toNumber(incomeFields.salary),
      business: toNumber(incomeFields.business),
      capitalGains: {
        stcg: toNumber(incomeFields.stcg),
        ltcg: toNumber(incomeFields.ltcg),
        stcgDebt: toNumber(incomeFields.stcgDebt),
        ltcgDebt: toNumber(incomeFields.ltcgDebt),
      },
      houseProperty: toNumber(incomeFields.houseProperty),
      other: toNumber(incomeFields.other),
    }),
    [incomeFields]
  );

  const deductions: DeductionBreakdown = useMemo(
    () => ({
      section80C: toNumber(deductionFields.section80C),
      section80D: toNumber(deductionFields.section80D),
      section80E: toNumber(deductionFields.section80E),
      section80G: toNumber(deductionFields.section80G),
      hra: toNumber(deductionFields.hra),
      lta: toNumber(deductionFields.lta),
      nps80CCD: toNumber(deductionFields.nps80CCD),
      homeLoanInterest24B: toNumber(deductionFields.homeLoanInterest24B),
      savingsInterest80TTA: toNumber(deductionFields.savingsInterest80TTA),
      standardDeduction: 0,
    }),
    [deductionFields]
  );

  const result = useMemo(
    () => calculateTaxEstimate(income, deductions, fy, { isSalaried: income.salary > 0 }),
    [income, deductions, fy]
  );

  const advanceTax = useMemo(
    () => getAdvanceTaxSchedule(result.totalTax, fy, new Date()),
    [result.totalTax, fy]
  );
  const tdsSchedule = useMemo(
    () => getMonthlyTdsSchedule(result.totalTax, fy),
    [result.totalTax, fy]
  );
  const maxTds = Math.max(1, ...tdsSchedule.map((row) => row.tds));

  const hraResult = useMemo(
    () =>
      calculateHRAExemption({
        basicSalaryAnnual: toNumber(hraForm.basicSalaryAnnual),
        daAnnual: toNumber(hraForm.daAnnual),
        hraReceivedAnnual: toNumber(hraForm.hraReceivedAnnual),
        rentPaidAnnual: toNumber(hraForm.rentPaidAnnual),
        isMetro: hraForm.isMetro,
      }),
    [hraForm]
  );

  const breakeven = useMemo(
    () => findRegimeBreakevenDeduction(income, fy, income.salary > 0),
    [income, fy]
  );

  const itrRecommendation = useMemo(
    () =>
      recommendITRForm({
        ...itrAnswers,
        hasSalary: itrAnswers.hasSalary || income.salary > 0,
        hasBusiness: itrAnswers.hasBusiness || income.business > 0,
        hasCapitalGains:
          itrAnswers.hasCapitalGains ||
          income.capitalGains.stcg > 0 ||
          income.capitalGains.ltcg > 0 ||
          income.capitalGains.stcgDebt > 0 ||
          income.capitalGains.ltcgDebt > 0,
        totalIncome: Math.max(
          itrAnswers.totalIncome,
          result.grossIncome
        ),
      }),
    [itrAnswers, income, result.grossIncome]
  );

  const saveRecord = async () => {
    setSaving(true);
    try {
      await api.tax.records.save({
        financialYear: fy,
        income,
        deductions,
      });
      toast(`Tax profile saved for FY ${fy}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save tax profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const loadHarvest = async () => {
    setHarvestLoading(true);
    try {
      const res = await api.tax.harvest(fy);
      setHarvest(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not scan holdings.', 'error');
    } finally {
      setHarvestLoading(false);
    }
  };

  const exportCsv = () => {
    const rows: string[][] = [
      ['RupeeWise Tax Summary', `FY ${fy}`],
      ['Field', 'New Regime', 'Old Regime'],
      ['Gross income', String(result.newRegime.grossIncome), String(result.oldRegime.grossIncome)],
      ['Total deductions', String(result.newRegime.totalDeductions), String(result.oldRegime.totalDeductions)],
      ['Standard deduction', String(result.newRegime.standardDeduction), String(result.oldRegime.standardDeduction)],
      ['Taxable income', String(result.newRegime.taxableIncome), String(result.oldRegime.taxableIncome)],
      ['Slab tax', String(result.newRegime.slabTax), String(result.oldRegime.slabTax)],
      ['STCG tax', String(result.newRegime.stcgTax), String(result.oldRegime.stcgTax)],
      ['LTCG tax', String(result.newRegime.ltcgTax), String(result.oldRegime.ltcgTax)],
      ['87A rebate', String(result.newRegime.rebate87A), String(result.oldRegime.rebate87A)],
      ['Marginal relief', String(result.newRegime.marginalRelief), String(result.oldRegime.marginalRelief)],
      ['Surcharge', String(result.newRegime.surcharge), String(result.oldRegime.surcharge)],
      ['Health & education cess', String(result.newRegime.cess), String(result.oldRegime.cess)],
      ['Total tax', String(result.newRegime.totalTax), String(result.oldRegime.totalTax)],
      ['Recommended regime', result.recommended, ''],
      ['Savings', String(result.savings), ''],
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rupeewise-tax-${fy}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast('Tax summary CSV downloaded.', 'success');
  };

  const printSummary = () => {
    window.print();
  };

  const incomeInput = (label: string, key: keyof typeof incomeFields) => (
    <div>
      <label className={labelClass}>{label}</label>
      <input
        type="number"
        min={0}
        value={incomeFields[key]}
        onChange={(e) => setIncomeFields({ ...incomeFields, [key]: e.target.value })}
        className={inputClass}
        placeholder="0"
      />
    </div>
  );

  const deductionInput = (label: string, key: keyof typeof deductionFields, hint?: string) => (
    <div>
      <label className={labelClass}>{label}</label>
      <input
        type="number"
        min={0}
        value={deductionFields[key]}
        onChange={(e) => setDeductionFields({ ...deductionFields, [key]: e.target.value })}
        className={inputClass}
        placeholder="0"
        title={hint}
      />
    </div>
  );

  return (
    <div className="space-y-5">
      <style>{`@media print { body * { visibility: hidden; } #tax-print-area, #tax-print-area * { visibility: visible; } #tax-print-area { position: absolute; left: 0; top: 0; width: 100%; padding: 24px; background: white; color: black; } }`}</style>

      <PageHeader
        icon={FileText}
        title="Tax Advisor"
        subtitle="Accurate FY 2024-25 to 2026-27 slabs, 87A marginal relief, capital gains, HRA and ITR guidance."
        actions={
          <div className="flex flex-wrap items-center gap-2">
          <select
            value={fy}
            onChange={(e) => setFy(e.target.value as FinancialYear)}
            className="rounded-xl border border-surface-3 bg-surface-1 px-3 py-2.5 text-sm font-semibold outline-none"
            aria-label="Financial year"
          >
            {SUPPORTED_FYS.map((year) => (
              <option key={year} value={year}>FY {year}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={saveRecord}
            disabled={saving}
            className="rounded-xl border border-surface-3 bg-surface-1 px-3 py-2.5 text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            <Save size={15} /> {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="rounded-xl border border-surface-3 bg-surface-1 px-3 py-2.5 text-sm font-semibold flex items-center gap-2"
          >
            <Download size={15} /> CSV
          </button>
          <button
            type="button"
            onClick={printSummary}
            className="rounded-xl bg-primary px-3 py-2.5 text-sm font-bold text-primary-foreground flex items-center gap-2"
          >
            <Printer size={15} /> Print / PDF
          </button>
          </div>
        }
      />

      <div
        role="tablist"
        aria-label="Tax advisor sections"
        className="segmented-tabs flex gap-1.5 overflow-x-auto rounded-2xl border border-surface-3 bg-surface-1 p-1.5"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`flex-1 min-w-[120px] rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
              tab === item.id ? 'bg-primary text-primary-foreground' : 'text-text-secondary hover:bg-surface-2 hover:text-text-main'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loadingRecord ? (
        <div className="skeleton h-40 rounded-3xl" />
      ) : (
        <>
          {tab === 'calculator' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                  <h2 className="text-sm font-bold flex items-center gap-2">
                    <Calculator size={15} className="text-primary" /> Income (FY {fy})
                    <span
                      className="text-text-muted cursor-help"
                      title="Enter annual gross figures. Equity STCG/LTCG are taxed at special rates and excluded from the 87A rebate."
                    >
                      <Info size={13} />
                    </span>
                  </h2>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    {incomeInput('Salary (gross, annual)', 'salary')}
                    {incomeInput('Business / profession', 'business')}
                    {incomeInput('Equity STCG (u/s 111A)', 'stcg')}
                    {incomeInput('Equity LTCG (u/s 112A)', 'ltcg')}
                    {incomeInput('Debt MF STCG (slab)', 'stcgDebt')}
                    {incomeInput('Debt MF LTCG', 'ltcgDebt')}
                    {incomeInput('House property income', 'houseProperty')}
                    {incomeInput('Other income', 'other')}
                  </div>
                </div>

                <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                  <h2 className="text-sm font-bold flex items-center gap-2">
                    Deductions (Old Regime)
                    <span
                      className="text-text-muted cursor-help"
                      title="Most Chapter VI-A deductions do not apply under the New Regime; standard deduction is applied automatically."
                    >
                      <Info size={13} />
                    </span>
                  </h2>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    {deductionInput('80C (max ₹1.5L)', 'section80C')}
                    {deductionInput('80D health insurance', 'section80D')}
                    {deductionInput('80E education loan', 'section80E')}
                    {deductionInput('80G donations', 'section80G')}
                    {deductionInput('HRA exemption', 'hra')}
                    {deductionInput('LTA exemption', 'lta')}
                    {deductionInput('80CCD(1B) NPS ₹50k', 'nps80CCD')}
                    {deductionInput('24(b) home loan interest', 'homeLoanInterest24B')}
                    {deductionInput('80TTA savings interest', 'savingsInterest80TTA')}
                  </div>
                </div>
              </div>

              <div id="tax-print-area" className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(['newRegime', 'oldRegime'] as const).map((regimeKey) => {
                  const regime = result[regimeKey];
                  const isRecommended = result.recommended === regime.regime;
                  return (
                    <div
                      key={regimeKey}
                      className={`rounded-3xl border p-5 ${
                        isRecommended
                          ? 'border-primary/50 bg-primary/5'
                          : 'border-surface-3 bg-surface-1'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold">{regime.regime} Regime</h3>
                        {isRecommended && (
                          <span className="rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-bold text-primary-foreground">
                            Recommended
                          </span>
                        )}
                      </div>
                      <p className="mt-3 text-3xl font-black tabular-nums">
                        <AmountText value={regime.totalTax} />
                      </p>
                      <p className="mt-1 text-xs text-text-muted">
                        Total tax incl. 4% cess · effective {regime.effectiveRate.toFixed(2)}% · monthly TDS{' '}
                        <AmountText value={regime.monthlyTds} compact />
                      </p>

                      <dl className="mt-4 space-y-1.5 text-xs">
                        {[
                          ['Gross income', regime.grossIncome],
                          ['Deductions applied', regime.totalDeductions],
                          ['Taxable income', regime.taxableIncome],
                          ['Slab tax', regime.slabTax],
                          ['STCG tax', regime.stcgTax],
                          ['LTCG tax', regime.ltcgTax],
                          ['87A rebate', -regime.rebate87A],
                          ['Marginal relief', -regime.marginalRelief],
                          ['Surcharge', regime.surcharge],
                          ['Health & education cess', regime.cess],
                        ].map(([label, value]) => (
                          <div key={String(label)} className="flex justify-between gap-2">
                            <dt className="text-text-muted">{label}</dt>
                            <dd className="font-semibold tabular-nums">
                              <AmountText value={Number(value)} />
                            </dd>
                          </div>
                        ))}
                      </dl>

                      {regime.slabBreakdown.length > 0 && (
                        <details className="mt-3 text-xs">
                          <summary className="cursor-pointer text-text-muted">Slab breakdown</summary>
                          <ul className="mt-2 space-y-1">
                            {regime.slabBreakdown.map((slab) => (
                              <li key={slab.slab} className="flex justify-between">
                                <span className="text-text-muted">
                                  {slab.slab} @ {slab.rate}
                                </span>
                                <span className="tabular-nums">
                                  <AmountText value={slab.tax} />
                                </span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                  <h2 className="text-sm font-bold">Advance tax schedule</h2>
                  <p className="mt-1 text-xs text-text-muted">
                    Computed against today&apos;s date for FY {fy}.
                  </p>
                  <div className="mt-3 space-y-2">
                    {advanceTax.map((installment) => (
                      <div
                        key={installment.quarter}
                        className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold">
                            {installment.quarter} · due {installment.dueDate}
                          </p>
                          <p className="text-text-muted">
                            {installment.cumulativePercentage}% cumulative
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold tabular-nums">
                            <AmountText value={installment.installmentAmount} compact />
                          </p>
                          <span
                            className={`text-[10px] font-bold uppercase ${
                              installment.status === 'upcoming'
                                ? 'text-info'
                                : installment.status === 'due'
                                  ? 'text-warning'
                                  : 'text-success'
                            }`}
                          >
                            {installment.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                  <h2 className="text-sm font-bold">Monthly TDS projection</h2>
                  <p className="mt-1 text-xs text-text-muted">
                    Deterministic equal-month schedule summing exactly to annual tax.
                  </p>
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {tdsSchedule.map((row) => (
                      <div key={row.month} className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
                        <div className="flex justify-between">
                          <span className="text-text-muted">{row.month}</span>
                          <span className="font-semibold tabular-nums">
                            <AmountText value={row.tds} compact />
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-surface-4 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${(row.tds / maxTds) * 100}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-text-muted">
                Estimates only — consult a Chartered Accountant before filing. Equity STCG/LTCG are never
                wiped out by the 87A rebate, and surcharge on equity capital gains is capped at 15%.
              </p>
            </div>
          )}

          {tab === 'harvest' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold">₹1.25L LTCG room & Tax-Loss Harvesting</h2>
                  <p className="text-xs text-text-muted">
                    Scans your real holdings with live/cached prices and acquisition dates.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadHarvest()}
                  disabled={harvestLoading}
                  className="rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Search size={14} /> {harvestLoading ? 'Scanning…' : 'Scan holdings'}
                </button>
              </div>

              {!harvest ? (
                <EmptyState
                  icon={<ShieldCheck size={20} />}
                  title="Run a harvesting scan"
                  description="See remaining LTCG exemption room and unrealized losses you could book."
                />
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
                      <p className="text-xs text-text-muted">LTCG exemption used</p>
                      <p className="mt-1 text-lg font-bold tabular-nums">
                        <AmountText value={Number(harvest.ltcgExemptionUsed) || 0} compact />
                      </p>
                    </div>
                    <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
                      <p className="text-xs text-text-muted">Remaining room</p>
                      <p className="mt-1 text-lg font-bold text-success tabular-nums">
                        <AmountText value={Number(harvest.ltcgRoomRemaining) || 0} compact />
                      </p>
                    </div>
                    <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
                      <p className="text-xs text-text-muted">Potential tax savings</p>
                      <p className="mt-1 text-lg font-bold text-primary tabular-nums">
                        <AmountText value={Number(harvest.totalPotentialSavings) || 0} compact />
                      </p>
                    </div>
                  </div>

                  {(harvest.candidates ?? []).length === 0 ? (
                    <p className="text-xs text-text-muted">
                      No unrealized losses found across {harvest.holdingsScanned ?? 0} holdings.
                    </p>
                  ) : (
                    <div className="rounded-3xl border border-surface-3 bg-surface-1 overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-surface-2 text-left text-xs text-text-muted">
                          <tr>
                            <th className="px-4 py-2.5 font-medium">Symbol</th>
                            <th className="px-4 py-2.5 font-medium">Term</th>
                            <th className="px-4 py-2.5 font-medium text-right">Unrealized loss</th>
                            <th className="px-4 py-2.5 font-medium text-right">Est. tax saved</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-surface-3">
                          {(harvest.candidates ?? []).map((candidate) => (
                            <tr key={candidate.symbol}>
                              <td className="px-4 py-2.5 font-semibold">{candidate.symbol}</td>
                              <td className="px-4 py-2.5 text-xs text-text-muted">{candidate.holdingTerm}</td>
                              <td className="px-4 py-2.5 text-right text-error tabular-nums">
                                <AmountText value={Number(candidate.unrealizedLoss) || 0} compact />
                              </td>
                              <td className="px-4 py-2.5 text-right text-success tabular-nums">
                                <AmountText value={Number(candidate.estimatedTaxSaved) || 0} compact />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <p className="text-[11px] text-text-muted">
                    Harvesting is educational only — mind wash-sale-like timing, transaction costs and
                    your overall tax position before acting.
                  </p>
                </>
              )}
            </div>
          )}

          {tab === 'hra' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5 space-y-3">
                <h2 className="text-sm font-bold">HRA exemption inputs (Old Regime)</h2>
                {[
                  ['basicSalaryAnnual', 'Basic salary (annual)'],
                  ['daAnnual', 'Dearness allowance (annual)'],
                  ['hraReceivedAnnual', 'HRA received (annual)'],
                  ['rentPaidAnnual', 'Rent paid (annual)'],
                ].map(([key, label]) => (
                  <div key={key}>
                    <label className={labelClass}>{label}</label>
                    <input
                      type="number"
                      min={0}
                      value={String(hraForm[key as keyof typeof hraForm])}
                      onChange={(e) => setHraForm({ ...hraForm, [key]: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                ))}
                <label className="flex items-center gap-2 text-sm text-text-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hraForm.isMetro}
                    onChange={(e) => setHraForm({ ...hraForm, isMetro: e.target.checked })}
                    className="h-4 w-4 accent-[var(--primary)]"
                  />
                  Metro city (Delhi, Mumbai, Kolkata, Chennai) — 50% of salary
                </label>
              </div>

              <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                <h2 className="text-sm font-bold">Exemption result</h2>
                <p className="mt-3 text-3xl font-black text-success tabular-nums">
                  <AmountText value={hraResult.exempt} />
                </p>
                <p className="text-xs text-text-muted">
                  Exempt · taxable HRA <AmountText value={hraResult.taxable} compact />
                </p>
                <ul className="mt-4 space-y-2 text-xs">
                  {hraResult.rules.map((rule, index) => (
                    <li
                      key={`${rule.label}-${index}`}
                      className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2"
                    >
                      <span className="text-text-muted">{rule.label}</span>
                      <span className="font-semibold tabular-nums">
                        <AmountText value={rule.value} compact />
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[11px] text-text-muted">
                  Exemption is the least of actual HRA, rent minus 10% of salary, and 50%/40% of salary.
                  Landlord PAN is required when annual rent exceeds ₹1,00,000.
                </p>
              </div>
            </div>
          )}

          {tab === 'breakeven' && (
            <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <FileText size={15} className="text-primary" /> Old vs New regime breakeven
              </h2>
              <p className="mt-1 text-xs text-text-muted">
                Based on your current gross income of{' '}
                <AmountText value={result.grossIncome} compact /> for FY {fy}.
              </p>

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                <div className="rounded-2xl bg-surface-2 p-4">
                  <p className="text-xs text-text-muted">New regime tax</p>
                  <p className="mt-1 text-lg font-bold tabular-nums">
                    <AmountText value={result.newRegime.totalTax} compact />
                  </p>
                </div>
                <div className="rounded-2xl bg-surface-2 p-4">
                  <p className="text-xs text-text-muted">Old regime tax (entered deductions)</p>
                  <p className="mt-1 text-lg font-bold tabular-nums">
                    <AmountText value={result.oldRegime.totalTax} compact />
                  </p>
                </div>
                <div className="rounded-2xl bg-primary/10 border border-primary/30 p-4">
                  <p className="text-xs text-text-muted">Deductions needed to beat New</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-primary">
                    {breakeven === null ? 'Not reachable' : <AmountText value={breakeven} compact />}
                  </p>
                </div>
              </div>

              <p className="mt-4 text-xs text-text-secondary leading-relaxed">
                {breakeven === null
                  ? 'Under the current income mix, the Old Regime cannot beat the New Regime even with maximum commonly available deductions. This can happen with high special-rate capital gains.'
                  : result.oldRegime.totalTax <= result.newRegime.totalTax
                    ? 'Your entered Old Regime deductions already beat the New Regime.'
                    : `You would need roughly ${formatIndianPlain(breakeven)} in Old Regime deductions to break even against the New Regime.`}
              </p>
            </div>
          )}

          {tab === 'itr' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5 space-y-3">
                <h2 className="text-sm font-bold">Tell us about your income</h2>
                {(
                  [
                    ['hasSalary', 'I have salary income'],
                    ['hasBusiness', 'I have business/profession income'],
                    ['hasCapitalGains', 'I have capital gains (stocks/MF/property)'],
                    ['hasMultipleProperties', 'I own more than one house property'],
                    ['hasForeignAssets', 'I have foreign assets/income'],
                    ['presumptive44AD', 'I opt for presumptive taxation (44AD/44ADA)'],
                  ] as Array<[keyof ITRFormAnswers, string]>
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 text-sm text-text-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(itrAnswers[key])}
                      onChange={(e) => setItrAnswers({ ...itrAnswers, [key]: e.target.checked })}
                      className="h-4 w-4 accent-[var(--primary)]"
                    />
                    {label}
                  </label>
                ))}
              </div>

              <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                <h2 className="text-sm font-bold">Recommended ITR form</h2>
                <p className="mt-3 text-4xl font-black text-primary">{itrRecommendation.form}</p>
                <ul className="mt-3 space-y-1.5 text-xs text-text-secondary">
                  {itrRecommendation.reasons.map((reason, index) => (
                    <li key={index}>• {reason}</li>
                  ))}
                </ul>
                <h3 className="mt-4 text-xs font-bold uppercase tracking-wider text-text-muted">
                  Checklist
                </h3>
                <ul className="mt-2 space-y-1.5 text-xs text-text-secondary">
                  {itrRecommendation.checklist.map((item, index) => (
                    <li key={index}>☐ {item}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </>
      )}

      <Suspense fallback={null}>
        <div className="mt-6">
          <TaxCrunchPlaybook
            fy={fy}
            grossSalary={income.salary}
            current80C={deductions.section80C}
            current80D={deductions.section80D}
            currentNps80CCD={deductions.nps80CCD}
          />
        </div>
      </Suspense>
    </div>
  );
};

function formatIndianPlain(value: number): string {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export default TaxSimplifier;
