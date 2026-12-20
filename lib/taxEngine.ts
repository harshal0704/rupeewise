import type {
  FinancialYear,
  IncomeBreakdown,
  DeductionBreakdown,
  RegimeTaxBreakdown,
  TaxComparisonResult,
} from '@/types';
import { todayIST } from '@/lib/format';

export const SUPPORTED_FYS = ['2024-25', '2025-26', '2026-27'] as const;
export const DEFAULT_FY: FinancialYear = '2026-27';

export type { FinancialYear };

/* ─── Configuration ─────────────────────────────────────────── */

interface Slab {
  upTo: number;
  rate: number;
  label: string;
}

interface YearConfig {
  newSlabs: Slab[];
  newStdDeduction: number;
  newRebateLimit: number;
  newRebateMax: number;
  oldSlabs: Slab[];
  oldStdDeduction: number;
  oldRebateLimit: number;
  oldRebateMax: number;
  stcgRate: number;
  ltcgRate: number;
  ltcgExemption: number;
  newSurchargeMaxPct: number;
  oldSurchargeMaxPct: number;
}

const OLD_SLABS: Slab[] = [
  { upTo: 250000, rate: 0, label: '₹0L – ₹2.5L' },
  { upTo: 500000, rate: 0.05, label: '₹2.5L – ₹5L' },
  { upTo: 1000000, rate: 0.2, label: '₹5L – ₹10L' },
  { upTo: Infinity, rate: 0.3, label: 'Above ₹10L' },
];

const NEW_SLABS_24_25: Slab[] = [
  { upTo: 300000, rate: 0, label: '₹0L – ₹3L' },
  { upTo: 600000, rate: 0.05, label: '₹3L – ₹6L' },
  { upTo: 900000, rate: 0.1, label: '₹6L – ₹9L' },
  { upTo: 1200000, rate: 0.15, label: '₹9L – ₹12L' },
  { upTo: 1500000, rate: 0.2, label: '₹12L – ₹15L' },
  { upTo: Infinity, rate: 0.3, label: 'Above ₹15L' },
];

const NEW_SLABS_25_26: Slab[] = [
  { upTo: 400000, rate: 0, label: '₹0L – ₹4L' },
  { upTo: 800000, rate: 0.05, label: '₹4L – ₹8L' },
  { upTo: 1200000, rate: 0.1, label: '₹8L – ₹12L' },
  { upTo: 1600000, rate: 0.15, label: '₹12L – ₹16L' },
  { upTo: 2000000, rate: 0.2, label: '₹16L – ₹20L' },
  { upTo: 2400000, rate: 0.25, label: '₹20L – ₹24L' },
  { upTo: Infinity, rate: 0.3, label: 'Above ₹24L' },
];

const YEAR_CONFIG: Record<FinancialYear, YearConfig> = {
  '2024-25': {
    newSlabs: NEW_SLABS_24_25,
    newStdDeduction: 75000,
    newRebateLimit: 700000,
    newRebateMax: 25000,
    oldSlabs: OLD_SLABS,
    oldStdDeduction: 50000,
    oldRebateLimit: 500000,
    oldRebateMax: 12500,
    stcgRate: 0.15,
    ltcgRate: 0.1,
    ltcgExemption: 100000,
    newSurchargeMaxPct: 25,
    oldSurchargeMaxPct: 37,
  },
  '2025-26': {
    newSlabs: NEW_SLABS_25_26,
    newStdDeduction: 75000,
    newRebateLimit: 1200000,
    newRebateMax: 60000,
    oldSlabs: OLD_SLABS,
    oldStdDeduction: 50000,
    oldRebateLimit: 500000,
    oldRebateMax: 12500,
    stcgRate: 0.2,
    ltcgRate: 0.125,
    ltcgExemption: 125000,
    newSurchargeMaxPct: 25,
    oldSurchargeMaxPct: 37,
  },
  '2026-27': {
    newSlabs: NEW_SLABS_25_26,
    newStdDeduction: 75000,
    newRebateLimit: 1200000,
    newRebateMax: 60000,
    oldSlabs: OLD_SLABS,
    oldStdDeduction: 50000,
    oldRebateLimit: 500000,
    oldRebateMax: 12500,
    stcgRate: 0.2,
    ltcgRate: 0.125,
    ltcgExemption: 125000,
    newSurchargeMaxPct: 25,
    oldSurchargeMaxPct: 37,
  },
};

/* ─── Helpers ───────────────────────────────────────────────── */

function resolveFy(fy?: string): FinancialYear {
  return (SUPPORTED_FYS as readonly string[]).includes(fy ?? '')
    ? (fy as FinancialYear)
    : DEFAULT_FY;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function safeNum(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function pctLabel(rate: number): string {
  return `${round2(rate * 100)}%`;
}

function emptyDeductions(): DeductionBreakdown {
  return {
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
}

/* ─── Standard deduction ────────────────────────────────────── */

export function getStandardDeduction(
  fy: FinancialYear | string,
  regime: 'Old' | 'New',
  isSalaried: boolean
): number {
  if (!isSalaried) return 0;
  const cfg = YEAR_CONFIG[resolveFy(fy)];
  return regime === 'New' ? cfg.newStdDeduction : cfg.oldStdDeduction;
}

/* ─── Slab tax ──────────────────────────────────────────────── */

function computeSlabTax(
  taxable: number,
  slabs: Slab[]
): { tax: number; breakdown: { slab: string; rate: string; tax: number }[] } {
  let tax = 0;
  let remaining = Math.max(0, taxable);
  const breakdown: { slab: string; rate: string; tax: number }[] = [];

  for (const slab of slabs) {
    if (remaining <= 0) break;
    const width = slab.upTo === Infinity ? remaining : slab.upTo - (slabs[slabs.indexOf(slab) - 1]?.upTo ?? 0);
    const inSlab = Math.min(remaining, width);
    if (inSlab > 0) {
      const slabTax = inSlab * slab.rate;
      tax += slabTax;
      breakdown.push({
        slab: slab.label,
        rate: pctLabel(slab.rate),
        tax: round2(slabTax),
      });
    }
    remaining -= inSlab;
  }
  return { tax, breakdown };
}

/* ─── Regime calculation ────────────────────────────────────── */

function computeRegime(
  regime: 'Old' | 'New',
  income: IncomeBreakdown,
  rawDeductions: Partial<DeductionBreakdown> | undefined,
  fy: FinancialYear,
  isSalaried: boolean
): RegimeTaxBreakdown {
  const cfg = YEAR_CONFIG[fy];
  const d = rawDeductions ?? emptyDeductions();
  const cg = income.capitalGains ?? { stcg: 0, ltcg: 0, stcgDebt: 0, ltcgDebt: 0 };

  const salary = Math.max(0, safeNum(income.salary));
  const business = safeNum(income.business);
  const houseProperty = safeNum(income.houseProperty);
  const other = safeNum(income.other);
  const stcg = Math.max(0, safeNum(cg.stcg));
  const ltcg = Math.max(0, safeNum(cg.ltcg));
  const debtGains = safeNum(cg.stcgDebt) + safeNum(cg.ltcgDebt);

  const normalIncome = Math.max(0, salary + business + houseProperty + other + debtGains);
  const specialIncome = stcg + ltcg;
  const grossIncome = normalIncome + specialIncome;

  const stdDeduction = isSalaried
    ? Math.min(getStandardDeduction(fy, regime, true), salary > 0 ? salary : 0)
    : 0;

  let chapterDeductions = 0;
  if (regime === 'Old') {
    chapterDeductions =
      clamp(safeNum(d.section80C), 0, 150000) +
      clamp(safeNum(d.section80D), 0, 100000) +
      Math.max(0, safeNum(d.section80E)) +
      Math.max(0, safeNum(d.section80G)) +
      Math.max(0, safeNum(d.hra)) +
      Math.max(0, safeNum(d.lta)) +
      clamp(safeNum(d.nps80CCD), 0, 50000) +
      clamp(safeNum(d.homeLoanInterest24B), 0, 200000) +
      clamp(safeNum(d.savingsInterest80TTA), 0, 10000);
  }

  const totalDeductions = stdDeduction + chapterDeductions;
  const taxableNormal = Math.max(0, normalIncome - totalDeductions);

  const slabs = regime === 'New' ? cfg.newSlabs : cfg.oldSlabs;
  const slabResult = computeSlabTax(taxableNormal, slabs);
  const slabBreakdown = [...slabResult.breakdown];

  /* Rebate u/s 87A — applied ONLY against normal slab tax, never special-rate gains */
  const rebateLimit = regime === 'New' ? cfg.newRebateLimit : cfg.oldRebateLimit;
  const rebateMax = regime === 'New' ? cfg.newRebateMax : cfg.oldRebateMax;
  let slabTaxRaw = slabResult.tax;
  let rebate87A = 0;
  let marginalRelief = 0;

  if (taxableNormal <= rebateLimit) {
    rebate87A = Math.min(slabTaxRaw, rebateMax);
    slabTaxRaw -= rebate87A;
    if (slabTaxRaw < 0) slabTaxRaw = 0;
  } else {
    const excessOverLimit = taxableNormal - rebateLimit;
    if (slabTaxRaw > excessOverLimit) {
      marginalRelief = slabTaxRaw - excessOverLimit;
      slabTaxRaw = excessOverLimit;
    }
  }

  /* Special-rate equity capital gains */
  const stcgTaxRaw = stcg * cfg.stcgRate;
  const taxableLtcg = Math.max(0, ltcg - cfg.ltcgExemption);
  const ltcgTaxRaw = taxableLtcg * cfg.ltcgRate;

  const slabTax = round2(Math.max(0, slabTaxRaw));
  const stcgTax = round2(Math.max(0, stcgTaxRaw));
  const ltcgTax = round2(Math.max(0, ltcgTaxRaw));

  if (stcg > 0) {
    slabBreakdown.push({
      slab: `STCG Equity (u/s 111A @ ${pctLabel(cfg.stcgRate)})`,
      rate: pctLabel(cfg.stcgRate),
      tax: stcgTax,
    });
  }
  if (taxableLtcg > 0) {
    slabBreakdown.push({
      slab: `LTCG Equity (u/s 112A @ ${pctLabel(cfg.ltcgRate)})`,
      rate: pctLabel(cfg.ltcgRate),
      tax: ltcgTax,
    });
  }
  if (debtGains > 0) {
    slabBreakdown.push({
      slab: 'Debt MF / other gains (slab rate)',
      rate: 'Slab',
      tax: round2(debtGains * 0), // already included in slab tax above
    });
  }

  /* Surcharge — equity STCG/LTCG capped at 15%, new regime capped at 25% */
  const totalTaxableForSurcharge = taxableNormal + specialIncome;
  const oldTiers = [
    { threshold: 50000000, rate: 37 },
    { threshold: 20000000, rate: 25 },
    { threshold: 10000000, rate: 15 },
    { threshold: 5000000, rate: 10 },
  ];
  const newTiers = [
    { threshold: 20000000, rate: cfg.newSurchargeMaxPct },
    { threshold: 10000000, rate: 15 },
    { threshold: 5000000, rate: 10 },
  ];
  const tiers = regime === 'Old' ? oldTiers : newTiers;
  let surchargeRateNormalPct = 0;
  for (const tier of tiers) {
    if (totalTaxableForSurcharge > tier.threshold) {
      surchargeRateNormalPct =
        regime === 'Old' ? Math.min(tier.rate, cfg.oldSurchargeMaxPct) : Math.min(tier.rate, cfg.newSurchargeMaxPct);
      break;
    }
  }
  const surchargeRateCgPct = Math.min(surchargeRateNormalPct, 15);
  const surcharge = round2(
    (slabTax * surchargeRateNormalPct) / 100 + ((stcgTax + ltcgTax) * surchargeRateCgPct) / 100
  );

  /* Health & Education Cess — 4% applied last */
  const cess = round2(0.04 * (slabTax + stcgTax + ltcgTax + surcharge));
  const totalTax = round2(slabTax + stcgTax + ltcgTax + surcharge + cess);

  return {
    regime,
    grossIncome: round2(grossIncome),
    totalDeductions: round2(totalDeductions),
    standardDeduction: round2(stdDeduction),
    taxableIncome: round2(taxableNormal),
    slabTax,
    stcgTax,
    ltcgTax,
    rebate87A: round2(rebate87A),
    marginalRelief: round2(marginalRelief),
    surcharge,
    surchargeRateNormalPct,
    surchargeRateCgPct,
    cess,
    totalTax,
    effectiveRate: grossIncome > 0 ? round2((totalTax / grossIncome) * 100) : 0,
    monthlyTds: round2(totalTax / 12),
    slabBreakdown,
  };
}

export interface TaxEstimateOptions {
  isSalaried?: boolean;
}

/**
 * Deterministic Old vs New regime comparison for FY 2024-25 / 2025-26 / 2026-27.
 * 87A rebate applies only to normal slab income, never to equity STCG/LTCG.
 * Equity surcharge is capped at 15%; 4% cess is applied last.
 */
export function calculateTaxEstimate(
  income: IncomeBreakdown,
  deductions: Partial<DeductionBreakdown> | undefined,
  fy?: FinancialYear | string,
  opts: TaxEstimateOptions = {}
): TaxComparisonResult {
  const resolvedFy = resolveFy(fy);
  const isSalaried = opts.isSalaried ?? Math.max(0, safeNum(income?.salary)) > 0;

  const oldRegime = computeRegime('Old', income, deductions, resolvedFy, isSalaried);
  const newRegime = computeRegime('New', income, deductions, resolvedFy, isSalaried);

  const recommended: 'Old' | 'New' = newRegime.totalTax <= oldRegime.totalTax ? 'New' : 'Old';
  const savings = round2(Math.abs(oldRegime.totalTax - newRegime.totalTax));
  const chosen = recommended === 'New' ? newRegime : oldRegime;

  return {
    fy: resolvedFy,
    grossIncome: round2(Math.max(oldRegime.grossIncome, newRegime.grossIncome)),
    totalDeductions: oldRegime.totalDeductions,
    oldRegime,
    newRegime,
    recommended,
    recommendedRegime: recommended,
    savings,
    totalTax: chosen.totalTax,
    effectiveRate: chosen.effectiveRate,
    monthlyTds: chosen.monthlyTds,
  };
}

/* ─── Advance tax schedule ──────────────────────────────────── */

export interface AdvanceTaxInstallment {
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  dueDate: string;
  cumulativePercentage: number;
  cumulativeAmount: number;
  installmentAmount: number;
  status: 'paid' | 'due' | 'upcoming';
}

export function getAdvanceTaxSchedule(
  totalTax: number,
  fy: FinancialYear | string = DEFAULT_FY,
  asOf: Date = new Date()
): AdvanceTaxInstallment[] {
  const resolvedFy = resolveFy(fy);
  const startYear = Number(resolvedFy.slice(0, 4));
  const safeTax = Math.max(0, safeNum(totalTax));
  const today = todayIST(asOf);

  const meta: { quarter: AdvanceTaxInstallment['quarter']; dueDate: string; cumulativePercentage: number }[] = [
    { quarter: 'Q1', dueDate: `${startYear}-06-15`, cumulativePercentage: 15 },
    { quarter: 'Q2', dueDate: `${startYear}-09-15`, cumulativePercentage: 45 },
    { quarter: 'Q3', dueDate: `${startYear}-12-15`, cumulativePercentage: 75 },
    { quarter: 'Q4', dueDate: `${startYear + 1}-03-15`, cumulativePercentage: 100 },
  ];

  let prevCumulative = 0;
  return meta.map((m) => {
    const cumulativeAmount =
      m.cumulativePercentage === 100 ? round2(safeTax) : round2((safeTax * m.cumulativePercentage) / 100);
    const installmentAmount = round2(cumulativeAmount - prevCumulative);
    prevCumulative = cumulativeAmount;
    return {
      quarter: m.quarter,
      dueDate: m.dueDate,
      cumulativePercentage: m.cumulativePercentage,
      cumulativeAmount,
      installmentAmount,
      // No payment ledger supplied: dates before today are outstanding ("due"),
      // dates today or in the future are "upcoming".
      status: today > m.dueDate ? 'due' : 'upcoming',
    };
  });
}

/* ─── Monthly TDS schedule ──────────────────────────────────── */

const FY_MONTH_LABELS = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];

export interface MonthlyTdsEntry {
  month: string;
  tds: number;
  cumulative: number;
}

/**
 * Deterministic equal-month TDS projection (Apr → Mar) summing exactly to the
 * annual liability, distributed in paise to avoid float drift.
 */
export function getMonthlyTdsSchedule(
  annualTax: number,
  fy: FinancialYear | string = DEFAULT_FY
): MonthlyTdsEntry[] {
  const resolvedFy = resolveFy(fy);
  const startYear = Number(resolvedFy.slice(0, 4));
  const totalPaise = Math.max(0, Math.round(safeNum(annualTax) * 100));
  const basePaise = Math.floor(totalPaise / 12);
  const remainderPaise = totalPaise - basePaise * 12;

  const entries: MonthlyTdsEntry[] = [];
  let cumulativePaise = 0;
  for (let i = 0; i < 12; i++) {
    const tdsPaise = basePaise + (i < remainderPaise ? 1 : 0);
    cumulativePaise += tdsPaise;
    const calendarYear = i < 9 ? startYear : startYear + 1;
    entries.push({
      month: `${FY_MONTH_LABELS[i]} ${calendarYear}`,
      tds: tdsPaise / 100,
      cumulative: cumulativePaise / 100,
    });
  }
  return entries;
}

/* ─── HRA exemption ─────────────────────────────────────────── */

export interface HRAExemptionInput {
  basicSalaryAnnual: number;
  daAnnual?: number;
  hraReceivedAnnual: number;
  rentPaidAnnual: number;
  isMetro: boolean;
}

export interface HRAExemptionResult {
  exempt: number;
  taxable: number;
  rules: { label: string; value: number }[];
}

export function calculateHRAExemption(input: HRAExemptionInput): HRAExemptionResult {
  const basic = Math.max(0, safeNum(input.basicSalaryAnnual));
  const da = Math.max(0, safeNum(input.daAnnual));
  const hraReceived = Math.max(0, safeNum(input.hraReceivedAnnual));
  const rentPaid = Math.max(0, safeNum(input.rentPaidAnnual));
  const salaryBase = basic + da;

  const actualHra = hraReceived;
  const rentMinusTenPct = Math.max(0, rentPaid - 0.1 * salaryBase);
  const percentOfSalary = salaryBase * (input.isMetro ? 0.5 : 0.4);

  const exempt = round2(Math.max(0, Math.min(actualHra, rentMinusTenPct, percentOfSalary)));
  const taxable = round2(Math.max(0, hraReceived - exempt));

  return {
    exempt,
    taxable,
    rules: [
      { label: 'Actual HRA received', value: round2(actualHra) },
      { label: 'Rent paid − 10% of (Basic + DA)', value: round2(rentMinusTenPct) },
      {
        label: `${input.isMetro ? '50%' : '40%'} of (Basic + DA) ${input.isMetro ? '[metro]' : '[non-metro]'}`,
        value: round2(percentOfSalary),
      },
    ],
  };
}

/* ─── Regime breakeven solver ───────────────────────────────── */

/**
 * Binary-search the minimum Old-Regime deduction (via uncapped Section 80E)
 * at which Old-Regime tax becomes ≤ New-Regime tax.
 */
export function findRegimeBreakevenDeduction(
  income: IncomeBreakdown,
  fy: FinancialYear | string = DEFAULT_FY,
  isSalaried = true
): number | null {
  const resolvedFy = resolveFy(fy);
  const zero = emptyDeductions();
  const base = calculateTaxEstimate(income, zero, resolvedFy, { isSalaried });

  if (base.oldRegime.totalTax <= base.newRegime.totalTax) return 0;

  const cg = income.capitalGains ?? { stcg: 0, ltcg: 0, stcgDebt: 0, ltcgDebt: 0 };
  const normalIncome = Math.max(
    0,
    safeNum(income.salary) +
      safeNum(income.business) +
      safeNum(income.houseProperty) +
      safeNum(income.other) +
      safeNum(cg.stcgDebt) +
      safeNum(cg.ltcgDebt)
  );
  const hi = Math.ceil(normalIncome) + 1000;

  const beats = (deduction: number): boolean => {
    const res = calculateTaxEstimate(
      income,
      { ...zero, section80E: deduction },
      resolvedFy,
      { isSalaried }
    );
    return res.oldRegime.totalTax <= res.newRegime.totalTax;
  };

  if (!beats(hi)) return null;

  let lo = 0;
  let high = hi;
  while (lo < high) {
    const mid = Math.floor((lo + high) / 2);
    if (beats(mid)) high = mid;
    else lo = mid + 1;
  }
  return lo;
}

/* ─── ITR form selector ─────────────────────────────────────── */

export interface ITRFormAnswers {
  hasSalary: boolean;
  hasBusiness: boolean;
  hasCapitalGains: boolean;
  hasMultipleProperties: boolean;
  hasForeignAssets: boolean;
  presumptive44AD: boolean;
  totalIncome: number;
}

export interface ITRFormRecommendation {
  form: 'ITR-1' | 'ITR-2' | 'ITR-3' | 'ITR-4';
  reasons: string[];
  checklist: string[];
}

export function recommendITRForm(answers: ITRFormAnswers): ITRFormRecommendation {
  const totalIncome = Math.max(0, safeNum(answers.totalIncome));
  const reasons: string[] = [];

  const needsDetailed =
    answers.hasCapitalGains ||
    answers.hasMultipleProperties ||
    answers.hasForeignAssets ||
    totalIncome > 5000000;

  let form: ITRFormRecommendation['form'];

  if (answers.hasBusiness) {
    if (answers.presumptive44AD && !needsDetailed) {
      form = 'ITR-4';
      reasons.push('Presumptive business/profession income under Section 44AD/44ADA');
      if (answers.hasSalary) reasons.push('Salary income can be clubbed with presumptive business in ITR-4');
    } else {
      form = 'ITR-3';
      if (!answers.presumptive44AD) reasons.push('Non-presumptive business or professional income requires books of accounts');
      if (answers.hasCapitalGains) reasons.push('Capital gains must be reported in ITR-3 along with business income');
      if (answers.hasForeignAssets) reasons.push('Foreign assets require detailed disclosure in ITR-3');
      if (answers.hasMultipleProperties) reasons.push('Income from more than one house property must be reported in ITR-3');
      if (totalIncome > 5000000) reasons.push('Total income above ₹50L requires ITR-3 for business income');
    }
  } else if (needsDetailed) {
    form = 'ITR-2';
    if (answers.hasCapitalGains) reasons.push('Capital gains (equity, mutual funds, or other assets) require ITR-2');
    if (answers.hasMultipleProperties) reasons.push('More than one house property requires ITR-2');
    if (answers.hasForeignAssets) reasons.push('Foreign assets or income require ITR-2');
    if (totalIncome > 5000000) reasons.push('Total income above ₹50L cannot be filed using ITR-1');
  } else {
    form = 'ITR-1';
    reasons.push('Salary/pension and up to one house property with total income up to ₹50L');
    if (!answers.hasSalary) reasons.push('Other income such as interest with no business or capital gains fits ITR-1');
  }

  const checklistByForm: Record<ITRFormRecommendation['form'], string[]> = {
    'ITR-1': [
      'Form 16 / pension statement',
      'PAN and Aadhaar (linked)',
      'Bank interest certificates',
      'Rent receipts / home loan interest certificate (if claiming)',
    ],
    'ITR-2': [
      'Form 16 (if salaried)',
      'Capital gains statement (broker P&L / AIS)',
      'Bank & interest certificates',
      'Details of all house properties',
      'Foreign asset disclosures (Schedule FA) if applicable',
    ],
    'ITR-3': [
      'Books of accounts / Profit & Loss and Balance Sheet',
      'Audit report (if applicable)',
      'GST returns and bank statements',
      'Capital gains statement (if applicable)',
      'Form 16 / salary details (if applicable)',
    ],
    'ITR-4': [
      'Presumptive income details under Section 44AD / 44ADA',
      'Bank statements and gross receipts summary',
      'Form 16 (if salaried)',
      'Interest and TDS certificates',
    ],
  };

  return { form, reasons, checklist: checklistByForm[form] };
}

/* ─── Tax-loss harvesting scanner ───────────────────────────── */

export interface TLHHoldingInput {
  symbol: string;
  name?: string;
  quantity: number;
  avgPrice: number;
  currentPrice: number | null;
  acquiredAt?: string;
  assetType?: string;
}

export interface TLHCandidate {
  symbol: string;
  name?: string;
  holdingTerm: 'STCG' | 'LTCG' | 'unknown';
  holdingDays: number | null;
  unrealizedLoss: number;
  estimatedTaxSaved: number;
}

export interface TLHScanResult {
  ltcgExemptionUsed: number;
  ltcgRoomRemaining: number;
  candidates: TLHCandidate[];
  totalPotentialSavings: number;
}

export function scanTaxLossHarvesting(
  holdings: TLHHoldingInput[],
  realizedLtcgYtd: number,
  asOf: Date = new Date()
): TLHScanResult {
  const asOfDate = asOf instanceof Date && !Number.isNaN(asOf.getTime()) ? asOf : new Date();

  // Determine the FY's LTCG exemption limit from the as-of date (IST fiscal year).
  const fyStartYear = asOfDate.getUTCMonth() >= 3 ? asOfDate.getUTCFullYear() : asOfDate.getUTCFullYear() - 1;
  const ltcgExemptionLimit = fyStartYear >= 2025 ? 125000 : 100000;

  const used = clamp(round2(Math.max(0, safeNum(realizedLtcgYtd))), 0, ltcgExemptionLimit);
  const roomRemaining = round2(Math.max(0, ltcgExemptionLimit - used));

  const candidates: TLHCandidate[] = [];
  for (const h of holdings ?? []) {
    if (!h) continue;
    const quantity = safeNum(h.quantity);
    const avgPrice = safeNum(h.avgPrice);
    const currentPrice = h.currentPrice;
    if (quantity <= 0 || avgPrice <= 0 || currentPrice === null || currentPrice === undefined) continue;
    if (!Number.isFinite(currentPrice) || currentPrice <= 0) continue;

    const invested = quantity * avgPrice;
    const current = quantity * currentPrice;
    const loss = invested - current;
    if (loss <= 0.005) continue;

    let holdingTerm: TLHCandidate['holdingTerm'] = 'unknown';
    let holdingDays: number | null = null;
    if (h.acquiredAt) {
      const acquiredDate = new Date(h.acquiredAt);
      if (!Number.isNaN(acquiredDate.getTime())) {
        const diffMs = asOfDate.getTime() - acquiredDate.getTime();
        if (diffMs >= 0) {
          holdingDays = Math.floor(diffMs / 86400000);
          holdingTerm = holdingDays > 365 ? 'LTCG' : 'STCG';
        }
      }
    }

    const rate = holdingTerm === 'STCG' ? 0.2 : 0.125;
    const unrealizedLoss = round2(loss);
    const estimatedTaxSaved = round2(unrealizedLoss * rate);

    candidates.push({
      symbol: h.symbol,
      name: h.name,
      holdingTerm,
      holdingDays,
      unrealizedLoss,
      estimatedTaxSaved,
    });
  }

  candidates.sort((a, b) => b.estimatedTaxSaved - a.estimatedTaxSaved || b.unrealizedLoss - a.unrealizedLoss);

  const totalPotentialSavings = round2(candidates.reduce((sum, c) => sum + c.estimatedTaxSaved, 0));

  return {
    ltcgExemptionUsed: used,
    ltcgRoomRemaining: roomRemaining,
    candidates,
    totalPotentialSavings,
  };
}
