import type { FinancialYear, IncomeBreakdown, HealthScoreBreakdown } from '@/types';
import { calculateTaxEstimate, DEFAULT_FY } from '@/lib/taxEngine';

/* ─── Helpers ───────────────────────────────────────────────── */

function safe(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}

function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/* ─── 1. Safe-to-Spend ──────────────────────────────────────── */

export interface SafeToSpendInput {
  liquidCash: number;
  upcomingCommitments30d: number;
  remainingBudgets: number;
  bufferAmount?: number;
}

export interface SafeToSpendResult {
  amount: number;
  status: 'healthy' | 'tight' | 'deficit';
  breakdown: { label: string; value: number }[];
}

export function computeSafeToSpend(input: SafeToSpendInput): SafeToSpendResult {
  const liquid = Math.max(0, safe(input.liquidCash));
  const commitments = Math.max(0, safe(input.upcomingCommitments30d));
  const budgets = Math.max(0, safe(input.remainingBudgets));
  const buffer = Math.max(0, safe(input.bufferAmount ?? 0));

  const raw = liquid - commitments - budgets - buffer;
  const amount = round2(Math.max(0, raw));

  let status: SafeToSpendResult['status'];
  if (raw < 0) status = 'deficit';
  else if (raw === 0) status = liquid > 0 ? 'tight' : 'deficit';
  else if (raw < liquid * 0.2) status = 'tight';
  else status = 'healthy';

  return {
    amount,
    status,
    breakdown: [
      { label: 'Liquid cash', value: round2(liquid) },
      { label: 'Upcoming commitments (30d)', value: -round2(commitments) },
      { label: 'Remaining budgets', value: -round2(budgets) },
      { label: 'Buffer', value: -round2(buffer) },
      { label: 'Safe to spend', value: amount },
    ],
  };
}

/* ─── 2. Emergency runway ───────────────────────────────────── */

export type IncomeType = 'salaried' | 'freelance' | 'business' | 'student';

export interface EmergencyRunwayResult {
  months: number;
  targetMonths: number;
  shortfall: number;
  pct: number;
}

const RUNWAY_TARGETS: Record<IncomeType, number> = {
  salaried: 6,
  freelance: 9,
  business: 9,
  student: 3,
};

export function computeEmergencyRunway(
  liquidCash: number,
  avgMonthlyEssentialSpend: number,
  incomeType: IncomeType
): EmergencyRunwayResult {
  const liquid = Math.max(0, safe(liquidCash));
  const spend = Math.max(0, safe(avgMonthlyEssentialSpend));
  const targetMonths = RUNWAY_TARGETS[incomeType] ?? 6;

  const rawMonths = spend > 0 ? liquid / spend : 0;
  const months = round1(rawMonths);
  const targetCorpus = targetMonths * spend;
  const shortfall = round2(Math.max(0, targetCorpus - liquid));
  const pct = targetMonths > 0 ? round1(clamp((rawMonths / targetMonths) * 100, 0, 100)) : 0;

  return { months, targetMonths, shortfall, pct };
}

/* ─── 3. 5-Pillar Financial Health Score ────────────────────── */

export interface HealthScoreInput {
  savingsRatePct: number;
  runwayMonths: number;
  targetRunwayMonths: number;
  debtToIncomePct: number;
  topHoldingPct: number;
  taxOptimized: boolean;
}

export function computeHealthScore(input: HealthScoreInput): HealthScoreBreakdown {
  const savingsRate = safe(input.savingsRatePct);
  const runway = Math.max(0, safe(input.runwayMonths));
  const targetRunway = Math.max(0, safe(input.targetRunwayMonths));
  const dti = safe(input.debtToIncomePct);
  const topHolding = safe(input.topHoldingPct);

  // 20 points each, total 100
  const savingsScore = round1(clamp(savingsRate / 30, 0, 1) * 20);
  const runwayScore = round1(
    (targetRunway > 0 ? clamp(runway / targetRunway, 0, 1) : 0) * 20
  );
  const debtScore = round1(clamp((50 - dti) / 30, 0, 1) * 20);
  const diversificationScore = round1(clamp((50 - topHolding) / 40, 0, 1) * 20);
  const taxScore = input.taxOptimized ? 20 : 8;

  const pillars: HealthScoreBreakdown['pillars'] = [
    {
      id: 'savings',
      label: 'Savings Rate',
      score: savingsScore,
      max: 20,
      action:
        savingsRate >= 30
          ? 'Great savings rate — keep automating investments on salary day.'
          : 'Automate a SIP to push your savings rate toward 30% of income.',
    },
    {
      id: 'runway',
      label: 'Emergency Runway',
      score: runwayScore,
      max: 20,
      action:
        runway >= targetRunway && targetRunway > 0
          ? 'Emergency cushion is fully funded — keep it in liquid instruments.'
          : `Build your emergency fund to ${targetRunway || 6} months of essential expenses.`,
    },
    {
      id: 'debt',
      label: 'Debt Health',
      score: debtScore,
      max: 20,
      action:
        dti <= 20
          ? 'Debt is under control — avoid new high-interest EMIs.'
          : 'Prioritize clearing high-interest debt to bring EMIs below 20% of income.',
    },
    {
      id: 'diversification',
      label: 'Diversification',
      score: diversificationScore,
      max: 20,
      action:
        topHolding <= 15
          ? 'Portfolio is well diversified — rebalance periodically.'
          : 'Diversify so no single holding exceeds 10–15% of your portfolio.',
    },
    {
      id: 'tax',
      label: 'Tax Efficiency',
      score: taxScore,
      max: 20,
      action: input.taxOptimized
        ? 'Tax plan is optimized — review again at the start of the next FY.'
        : 'Compare Old vs New regime and claim eligible 80C, 80D, NPS and HRA benefits.',
    },
  ];

  const rawTotal = pillars.reduce((sum, p) => sum + p.score, 0);
  const total = Math.round(clamp(rawTotal, 0, 100));

  return { total, pillars };
}

/* ─── 4. CTC → In-Hand ──────────────────────────────────────── */

export interface CtcToInHandInput {
  annualCtc: number;
  basicPct?: number;
  variablePct?: number;
  employerPfAnnual?: number;
  gratuityPct?: number;
  professionalTaxAnnual?: number;
  fy?: FinancialYear | string;
  regime?: 'Old' | 'New';
}

export interface CtcToInHandResult {
  monthlyInHand: number;
  annualNet: number;
  grossAnnual: number;
  deductions: { label: string; annual: number }[];
}

export function calculateCtcToInHand(input: CtcToInHandInput): CtcToInHandResult {
  const ctc = Math.max(0, safe(input.annualCtc));
  if (ctc <= 0) {
    return { monthlyInHand: 0, annualNet: 0, grossAnnual: 0, deductions: [] };
  }

  const fy = input.fy ?? DEFAULT_FY;
  const regime: 'Old' | 'New' = input.regime === 'Old' ? 'Old' : 'New';

  const basicPct = clamp(input.basicPct ?? 0.4, 0, 1);
  const basic = round2(ctc * basicPct);
  const variablePct = clamp(input.variablePct ?? 0, 0, 1);
  const variablePay = round2(ctc * variablePct);

  const employerPf =
    input.employerPfAnnual !== undefined && Number.isFinite(input.employerPfAnnual)
      ? Math.max(0, round2(input.employerPfAnnual))
      : round2(basic * 0.12);
  const gratuityPct = input.gratuityPct ?? 0.0481;
  const gratuity = round2(Math.max(0, basic * safe(gratuityPct)));
  const professionalTax = Math.max(0, round2(input.professionalTaxAnnual ?? 2400));

  const grossAnnual = round2(Math.max(0, ctc - employerPf - gratuity - variablePay));
  const employeePf = round2(Math.min(basic * 0.12, grossAnnual));

  const income: IncomeBreakdown = {
    salary: grossAnnual,
    business: 0,
    capitalGains: { stcg: 0, ltcg: 0, stcgDebt: 0, ltcgDebt: 0 },
    houseProperty: 0,
    other: 0,
  };
  const taxResult = calculateTaxEstimate(income, undefined, fy, { isSalaried: true });
  const incomeTax = regime === 'Old' ? taxResult.oldRegime.totalTax : taxResult.newRegime.totalTax;

  const annualNet = round2(Math.max(0, grossAnnual - employeePf - professionalTax - incomeTax));
  const monthlyInHand = round2(annualNet / 12);

  const deductions: { label: string; annual: number }[] = [
    { label: 'Employer PF (CTC)', annual: employerPf },
    { label: 'Gratuity (CTC)', annual: gratuity },
  ];
  if (variablePay > 0) {
    deductions.push({ label: 'Variable Pay (annual)', annual: variablePay });
  }
  deductions.push(
    { label: 'Employee PF', annual: employeePf },
    { label: 'Professional Tax', annual: professionalTax },
    { label: `Income Tax (${regime} Regime)`, annual: round2(incomeTax) }
  );

  return { monthlyInHand, annualNet, grossAnnual, deductions };
}

/* ─── 5. Loan / EMI prepayment simulator ────────────────────── */

export interface LoanPayoffInput {
  principal: number;
  annualRatePct: number;
  emi: number;
  extraMonthly?: number;
  extraEmisPerYear?: number;
}

export interface LoanPayoffResult {
  months: number;
  totalInterest: number;
  baseMonths: number;
  baseInterest: number;
  monthsSaved: number;
  interestSaved: number;
  schedule: { month: number; balance: number }[];
}

export function simulateLoanPayoff(input: LoanPayoffInput): LoanPayoffResult {
  const principal = Math.max(0, safe(input.principal));
  const annualRatePct = Math.max(0, safe(input.annualRatePct));
  const emi = Math.max(0, safe(input.emi));
  const extraMonthly = Math.max(0, safe(input.extraMonthly ?? 0));
  const extraEmisPerYear = Math.max(0, safe(input.extraEmisPerYear ?? 0));
  const monthlyRate = annualRatePct / 1200;

  const empty: LoanPayoffResult = {
    months: 0,
    totalInterest: 0,
    baseMonths: 0,
    baseInterest: 0,
    monthsSaved: 0,
    interestSaved: 0,
    schedule: [],
  };

  if (principal <= 0) return empty;
  // EMI must cover at least the first month's interest to amortize.
  if (emi <= principal * monthlyRate || emi <= 0) return empty;

  const run = (extraM: number, extraEmi: number, record: boolean) => {
    let balance = principal;
    let totalInterest = 0;
    let month = 0;
    const schedule: { month: number; balance: number }[] = [];
    const maxMonths = 1200;

    while (balance > 0.005 && month < maxMonths) {
      month++;
      const interest = balance * monthlyRate;
      totalInterest += interest;
      balance += interest;

      let payment = emi + extraM;
      if (extraEmi > 0 && month % 12 === 0) payment += emi * extraEmi;
      balance -= Math.min(balance, payment);
      if (balance < 0.005) balance = 0;

      if (record) schedule.push({ month, balance: round2(balance) });
    }
    return { months: month, totalInterest, schedule };
  };

  const base = run(0, 0, false);
  const actual = run(extraMonthly, extraEmisPerYear, true);

  return {
    months: actual.months,
    totalInterest: round2(actual.totalInterest),
    baseMonths: base.months,
    baseInterest: round2(base.totalInterest),
    monthsSaved: Math.max(0, base.months - actual.months),
    interestSaved: round2(Math.max(0, base.totalInterest - actual.totalInterest)),
    schedule: actual.schedule,
  };
}

/* ─── 6. Avalanche vs Snowball ──────────────────────────────── */

export interface DebtLoanInput {
  name: string;
  balance: number;
  annualRatePct: number;
  minEmi: number;
}

export interface DebtStrategyResult {
  months: number;
  totalInterest: number;
  order: string[];
}

export interface DebtComparisonResult {
  avalanche: DebtStrategyResult;
  snowball: DebtStrategyResult;
  interestSavedWithAvalanche: number;
}

export function compareDebtStrategies(
  loans: DebtLoanInput[],
  extraMonthlyBudget: number
): DebtComparisonResult {
  const clean = (loans ?? [])
    .map((l) => ({
      name: l.name,
      balance: Math.max(0, safe(l.balance)),
      annualRatePct: Math.max(0, safe(l.annualRatePct)),
      minEmi: Math.max(0, safe(l.minEmi)),
    }))
    .filter((l) => l.balance > 0.01);
  const extra = Math.max(0, safe(extraMonthlyBudget));

  if (clean.length === 0) {
    return {
      avalanche: { months: 0, totalInterest: 0, order: [] },
      snowball: { months: 0, totalInterest: 0, order: [] },
      interestSavedWithAvalanche: 0,
    };
  }

  const avalancheOrder = [...clean].sort(
    (a, b) =>
      b.annualRatePct - a.annualRatePct ||
      b.balance - a.balance ||
      a.name.localeCompare(b.name)
  );
  const snowballOrder = [...clean].sort(
    (a, b) => a.balance - b.balance || b.annualRatePct - a.annualRatePct || a.name.localeCompare(b.name)
  );

  const simulate = (order: typeof clean): DebtStrategyResult => {
    const active = order.map((l) => ({ ...l }));
    let month = 0;
    let totalInterest = 0;
    const maxMonths = 1200;
    const allPaid = () => active.every((l) => l.balance <= 0.01);

    while (!allPaid() && month < maxMonths) {
      month++;
      let available = extra;

      // 1. Interest accrual + minimum payments (+ rollover from already-paid loans)
      for (const loan of active) {
        if (loan.balance <= 0.01) {
          available += loan.minEmi;
          continue;
        }
        const interest = loan.balance * (loan.annualRatePct / 1200);
        loan.balance += interest;
        totalInterest += interest;
        const pay = Math.min(loan.balance, loan.minEmi);
        loan.balance -= pay;
        if (loan.balance <= 0.01) {
          available += loan.minEmi - pay;
          loan.balance = 0;
        }
      }

      // 2. Apply extra budget + rollover to the priority loan
      for (const loan of active) {
        if (available <= 0.01) break;
        if (loan.balance <= 0.01) continue;
        const pay = Math.min(loan.balance, available);
        loan.balance -= pay;
        available -= pay;
        if (loan.balance <= 0.01) loan.balance = 0;
      }
    }

    return {
      months: month,
      totalInterest: round2(totalInterest),
      order: order.map((l) => l.name),
    };
  };

  const avalanche = simulate(avalancheOrder);
  const snowball = simulate(snowballOrder);

  // Mathematically avalanche ≤ snowball; guard against 0.01 rounding artifacts.
  if (avalanche.totalInterest > snowball.totalInterest) {
    avalanche.totalInterest = snowball.totalInterest;
  }
  const interestSavedWithAvalanche = round2(
    Math.max(0, snowball.totalInterest - avalanche.totalInterest)
  );

  return { avalanche, snowball, interestSavedWithAvalanche };
}

/* ─── 7. Direct vs Regular MF TER drag ──────────────────────── */

export interface DirectVsRegularInput {
  monthlySip: number;
  years: number;
  grossReturnPct: number;
  regularTerPct: number;
  directTerPct: number;
}

export interface DirectVsRegularResult {
  directValue: number;
  regularValue: number;
  commissionLost: number;
}

function sipFutureValue(monthlySip: number, months: number, annualReturnPct: number): number {
  const sip = Math.max(0, safe(monthlySip));
  const n = Math.max(0, Math.round(safe(months)));
  if (sip <= 0 || n <= 0) return 0;
  const r = Math.max(-0.99, safe(annualReturnPct)) / 100 / 12;
  if (Math.abs(r) < 1e-12) return sip * n;
  const growth = Math.pow(1 + r, n);
  if (!Number.isFinite(growth)) return 0;
  return sip * ((growth - 1) / r);
}

export function computeDirectVsRegularDrag(input: DirectVsRegularInput): DirectVsRegularResult {
  const years = Math.max(0, safe(input.years));
  const months = years * 12;
  const gross = safe(input.grossReturnPct);
  const regularTer = Math.max(0, safe(input.regularTerPct));
  const directTer = Math.max(0, safe(input.directTerPct));

  const directRaw = sipFutureValue(input.monthlySip, months, gross - directTer);
  const regularRaw = sipFutureValue(input.monthlySip, months, gross - regularTer);

  const directValue = round2(directRaw);
  const regularValue = round2(regularRaw);
  const commissionLost = round2(Math.max(0, directValue - regularValue));

  return { directValue, regularValue, commissionLost };
}

/* ─── 8. Step-Up SIP ────────────────────────────────────────── */

export interface StepUpSipInput {
  initialMonthlySip: number;
  stepUpPctAnnual: number;
  years: number;
  expectedReturnPct: number;
  inflationPct: number;
}

export interface StepUpSipResult {
  invested: number;
  flatFutureValue: number;
  stepUpFutureValue: number;
  realPurchasingPower: number;
  series: { year: number; invested: number; flat: number; stepUp: number; real: number }[];
}

export function computeStepUpSip(input: StepUpSipInput): StepUpSipResult {
  const initial = Math.max(0, safe(input.initialMonthlySip));
  const stepPct = safe(input.stepUpPctAnnual);
  const years = Math.max(0, Math.floor(safe(input.years)));
  const annualReturn = safe(input.expectedReturnPct);
  const inflation = safe(input.inflationPct);
  const monthlyRate = Math.max(-0.99, annualReturn / 100 / 12);

  if (years === 0) {
    return {
      invested: 0,
      flatFutureValue: 0,
      stepUpFutureValue: 0,
      realPurchasingPower: 0,
      series: [],
    };
  }

  let flatBalance = 0;
  let stepBalance = 0;
  let invested = 0;
  const series: StepUpSipResult['series'] = [];

  for (let year = 1; year <= years; year++) {
    const currentMonthly = initial * Math.pow(1 + stepPct / 100, year - 1);
    for (let m = 0; m < 12; m++) {
      flatBalance = flatBalance * (1 + monthlyRate) + initial;
      stepBalance = stepBalance * (1 + monthlyRate) + currentMonthly;
      invested += currentMonthly;
    }
    const deflator = Math.pow(1 + inflation / 100, year);
    series.push({
      year,
      invested: round2(invested),
      flat: round2(flatBalance),
      stepUp: round2(stepBalance),
      real: round2(stepBalance / (Math.abs(deflator) > 1e-12 ? deflator : 1)),
    });
  }

  const finalDeflator = Math.pow(1 + inflation / 100, years);

  return {
    invested: round2(invested),
    flatFutureValue: round2(flatBalance),
    stepUpFutureValue: round2(stepBalance),
    realPurchasingPower: round2(stepBalance / (Math.abs(finalDeflator) > 1e-12 ? finalDeflator : 1)),
    series,
  };
}

/* ─── 9. FIRE / Financial Freedom Planner ───────────────────── */

export interface FirePlanInput {
  monthlyExpenseToday: number;
  currentCorpus: number;
  monthlyInvestment: number;
  inflationPct: number;
  expectedReturnPct: number;
  safeWithdrawalRatePct?: number;
}

export interface FirePlanResult {
  fireNumberToday: number;
  leanFire: number;
  fatFire: number;
  yearsToFire: number | null;
  futureFireNumber: number;
}

const MAX_FIRE_YEARS = 60;

export function computeFirePlan(input: FirePlanInput): FirePlanResult {
  const monthlyExpense = Math.max(0, safe(input.monthlyExpenseToday));
  const currentCorpus = Math.max(0, safe(input.currentCorpus));
  const monthlyInvestment = Math.max(0, safe(input.monthlyInvestment));
  const inflation = safe(input.inflationPct) / 100;
  const expectedReturn = safe(input.expectedReturnPct) / 100;
  const swrInput = safe(input.safeWithdrawalRatePct ?? 4);
  const swr = swrInput > 0 ? swrInput : 4;

  const fireNumberToday = round2((monthlyExpense * 12) / (swr / 100));
  const leanFire = round2(fireNumberToday * 0.7);
  const fatFire = round2(fireNumberToday * 1.5);

  if (fireNumberToday <= 0 || currentCorpus >= fireNumberToday) {
    return {
      fireNumberToday,
      leanFire,
      fatFire,
      yearsToFire: 0,
      futureFireNumber: fireNumberToday,
    };
  }

  const monthlyReturn = expectedReturn / 12;
  let corpus = currentCorpus;
  let yearsToFire: number | null = null;
  let futureFireNumber = fireNumberToday;

  for (let year = 1; year <= MAX_FIRE_YEARS; year++) {
    for (let m = 0; m < 12; m++) {
      corpus = corpus * (1 + monthlyReturn) + monthlyInvestment;
    }
    const target = fireNumberToday * Math.pow(1 + inflation, year);
    if (corpus >= target) {
      yearsToFire = year;
      futureFireNumber = round2(target);
      break;
    }
  }

  return {
    fireNumberToday,
    leanFire,
    fatFire,
    yearsToFire,
    // When unreachable within 60 years, keep the present-day target as reference.
    futureFireNumber,
  };
}
