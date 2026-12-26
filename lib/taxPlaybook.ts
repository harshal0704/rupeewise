import {
  calculateTaxEstimate,
  findRegimeBreakevenDeduction,
  type FinancialYear,
} from './taxEngine';
import { computeAdvanceTaxShortfall, type FifoTaxLotReport } from './taxLots';

/**
 * FY End Tax-Crunch Playbook & client-side CA-Ready Dossier builder.
 * Zero server PDF dependencies — builds downloadable JSON/CSV bundles in-browser.
 */

export interface TaxChecklistItem {
  id: string;
  title: string;
  category: 'ltcg' | 'deduction' | 'advance_tax' | 'hra';
  completed: boolean;
  actionSummary: string;
  potentialImpactInr: number;
}

export function buildTaxCrunchPlaybook(input: {
  fy: FinancialYear;
  grossSalary: number;
  current80C: number;
  current80D: number;
  currentNps80CCD: number;
  lotReport?: FifoTaxLotReport | null;
  advanceTaxPaidByQuarter?: [number, number, number, number];
}): {
  fy: FinancialYear;
  recommendedRegime: 'Old' | 'New';
  breakevenDeduction: number | null;
  checklist: TaxChecklistItem[];
} {
  const incomeBreakdown = {
    salary: input.grossSalary,
    business: 0,
    capitalGains: {
      stcg: input.lotReport?.totals.stcgEquity ?? 0,
      ltcg: input.lotReport?.totals.ltcgEquity ?? 0,
      stcgDebt: 0,
      ltcgDebt: 0,
    },
    houseProperty: 0,
    other: 0,
  };
  const estimate = calculateTaxEstimate(
    incomeBreakdown,
    {
      section80C: input.current80C,
      section80D: input.current80D,
      section80E: 0,
      section80G: 0,
      hra: 0,
      lta: 0,
      nps80CCD: input.currentNps80CCD,
      homeLoanInterest24B: 0,
      savingsInterest80TTA: 0,
      standardDeduction: 0,
    },
    input.fy
  );

  const breakeven = findRegimeBreakevenDeduction(incomeBreakdown, input.fy);
  const ltcgRoom = input.lotReport?.totals.ltcgExemptionRemaining ?? 125_000;
  const gap80C = Math.max(0, 150_000 - input.current80C);
  const gapNps = Math.max(0, 50_000 - input.currentNps80CCD);
  const gap80D = Math.max(0, 25_000 - input.current80D);
  const shortfall = computeAdvanceTaxShortfall({
    assessedTaxAfterTds: estimate.totalTax,
    paidCumulativeByQuarter: input.advanceTaxPaidByQuarter ?? [0, 0, 0, 0],
  });

  const checklist: TaxChecklistItem[] = [
    {
      id: 'ltcg-harvest',
      title: 'Review ₹1.25L equity LTCG exemption room',
      category: 'ltcg',
      completed: ltcgRoom <= 0,
      actionSummary:
        ltcgRoom > 0
          ? `₹${Math.round(ltcgRoom).toLocaleString('en-IN')} LTCG exemption headroom remains this FY.`
          : 'Annual ₹1.25L LTCG exemption is fully utilized.',
      potentialImpactInr: Math.round(ltcgRoom * 0.125),
    },
    {
      id: '80c-gap',
      title: 'Section 80C deduction headroom (Old Regime)',
      category: 'deduction',
      completed: gap80C === 0 || estimate.recommended === 'New',
      actionSummary:
        estimate.recommended === 'New'
          ? 'New Regime is currently lower-tax; 80C is not claimed under New Regime.'
          : gap80C > 0
            ? `₹${Math.round(gap80C).toLocaleString('en-IN')} remaining before ₹1.5L cap.`
            : '₹1.5L Section 80C cap maximized.',
      potentialImpactInr: estimate.recommended === 'Old' ? Math.round(gap80C * 0.3) : 0,
    },
    {
      id: 'nps-gap',
      title: 'Section 80CCD(1B) NPS top-up (Old Regime)',
      category: 'deduction',
      completed: gapNps === 0 || estimate.recommended === 'New',
      actionSummary:
        gapNps > 0 && estimate.recommended === 'Old'
          ? `₹${Math.round(gapNps).toLocaleString('en-IN')} remaining before ₹50,000 extra NPS deduction.`
          : 'Not needed or already utilized.',
      potentialImpactInr: estimate.recommended === 'Old' ? Math.round(gapNps * 0.3) : 0,
    },
    {
      id: '80d-gap',
      title: 'Section 80D health insurance check',
      category: 'deduction',
      completed: gap80D === 0 || estimate.recommended === 'New',
      actionSummary:
        gap80D > 0 && estimate.recommended === 'Old'
          ? `₹${Math.round(gap80D).toLocaleString('en-IN')} remaining against self/family ₹25k limit.`
          : 'Health deduction covered or New Regime selected.',
      potentialImpactInr: estimate.recommended === 'Old' ? Math.round(gap80D * 0.3) : 0,
    },
    {
      id: 'advance-tax',
      title: 'Advance Tax & Section 234B/234C check',
      category: 'advance_tax',
      completed: !shortfall.applicable || shortfall.totalInterest === 0,
      actionSummary: shortfall.applicable
        ? `Indicative 234B/234C interest if unpaid: ₹${Math.round(shortfall.totalInterest).toLocaleString('en-IN')}.`
        : 'Net payable below ₹10,000 advance-tax threshold.',
      potentialImpactInr: Math.round(shortfall.totalInterest),
    },
  ];

  return {
    fy: input.fy,
    recommendedRegime: estimate.recommended,
    breakevenDeduction: breakeven,
    checklist,
  };
}

export function buildCaDossierCsv(lotReport: FifoTaxLotReport): string {
  const header = 'Symbol,AssetClass,BuyDate,SellDate,Quantity,CostPerUnit,ProceedsPerUnit,Gain,HeldDays,Classification';
  const rows = lotReport.realizedLots.map((r) =>
    [
      r.symbol,
      r.assetClass,
      r.buyDate,
      r.sellDate,
      r.quantity,
      r.costPerUnit,
      r.proceedsPerUnit,
      r.gain,
      r.heldDays,
      r.classification,
    ].join(',')
  );
  return [header, ...rows].join('\n');
}
