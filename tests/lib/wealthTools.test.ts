import { describe, it, expect } from 'vitest';
import {
  computeSafeToSpend,
  computeEmergencyRunway,
  computeHealthScore,
  calculateCtcToInHand,
  simulateLoanPayoff,
  compareDebtStrategies,
  computeDirectVsRegularDrag,
  computeStepUpSip,
  computeFirePlan,
} from '@/lib/wealthTools';

describe('computeSafeToSpend', () => {
  it('computes healthy safe-to-spend after commitments, budgets and buffer', () => {
    const res = computeSafeToSpend({
      liquidCash: 100000,
      upcomingCommitments30d: 20000,
      remainingBudgets: 15000,
      bufferAmount: 10000,
    });
    expect(res.amount).toBe(55000);
    expect(res.status).toBe('healthy');
    expect(res.breakdown.length).toBeGreaterThanOrEqual(4);
    expect(res.breakdown.some((b) => b.label === 'Safe to spend' && b.value === 55000)).toBe(true);
  });

  it('flags a tight month when less than 20% of cash remains', () => {
    const res = computeSafeToSpend({
      liquidCash: 100000,
      upcomingCommitments30d: 60000,
      remainingBudgets: 30000,
    });
    expect(res.amount).toBe(10000);
    expect(res.status).toBe('tight');
  });

  it('handles deficit cleanly by clamping amount to zero', () => {
    const res = computeSafeToSpend({
      liquidCash: 50000,
      upcomingCommitments30d: 40000,
      remainingBudgets: 20000,
    });
    expect(res.amount).toBe(0);
    expect(res.status).toBe('deficit');
  });

  it('sanitizes invalid inputs without NaN', () => {
    const res = computeSafeToSpend({
      liquidCash: Number.NaN,
      upcomingCommitments30d: 1000,
      remainingBudgets: 500,
    });
    expect(res.amount).toBe(0);
    expect(res.status).toBe('deficit');
    expect(Number.isFinite(res.breakdown[0].value)).toBe(true);
  });
});

describe('computeEmergencyRunway', () => {
  it('targets 6 months for salaried and 9 for freelance/business', () => {
    const salaried = computeEmergencyRunway(300000, 50000, 'salaried');
    expect(salaried.months).toBe(6);
    expect(salaried.targetMonths).toBe(6);
    expect(salaried.shortfall).toBe(0);
    expect(salaried.pct).toBe(100);

    const freelance = computeEmergencyRunway(300000, 50000, 'freelance');
    expect(freelance.targetMonths).toBe(9);
    expect(freelance.shortfall).toBe(150000);
    expect(freelance.pct).toBeCloseTo(66.7, 1);

    const business = computeEmergencyRunway(450000, 50000, 'business');
    expect(business.targetMonths).toBe(9);
    expect(business.pct).toBe(100);
  });

  it('targets 3 months for students', () => {
    const student = computeEmergencyRunway(60000, 50000, 'student');
    expect(student.targetMonths).toBe(3);
    expect(student.shortfall).toBe(90000);
    expect(student.pct).toBe(40);
  });

  it('handles zero spend safely', () => {
    expect(computeEmergencyRunway(0, 0, 'salaried')).toEqual({
      months: 0,
      targetMonths: 6,
      shortfall: 0,
      pct: 0,
    });
  });
});

describe('computeHealthScore', () => {
  it('scores an ideal profile 100 with five 20-point pillars', () => {
    const res = computeHealthScore({
      savingsRatePct: 35,
      runwayMonths: 9,
      targetRunwayMonths: 6,
      debtToIncomePct: 10,
      topHoldingPct: 5,
      taxOptimized: true,
    });
    expect(res.total).toBe(100);
    expect(res.pillars).toHaveLength(5);
    expect(res.pillars.every((p) => p.max === 20)).toBe(true);
    expect(res.pillars.every((p) => p.score >= 0 && p.score <= 20)).toBe(true);
    expect(res.pillars.every((p) => p.action.length > 0)).toBe(true);
    expect(res.pillars.reduce((s, p) => s + p.score, 0)).toBe(res.total);
  });

  it('always clamps between 0 and 100 for extreme and invalid inputs', () => {
    const awful = computeHealthScore({
      savingsRatePct: -50,
      runwayMonths: 0,
      targetRunwayMonths: 6,
      debtToIncomePct: 90,
      topHoldingPct: 95,
      taxOptimized: false,
    });
    expect(awful.total).toBeGreaterThanOrEqual(0);
    expect(awful.total).toBeLessThanOrEqual(100);
    expect(awful.total).toBeLessThan(25);

    const extreme = computeHealthScore({
      savingsRatePct: 999,
      runwayMonths: 999,
      targetRunwayMonths: 0,
      debtToIncomePct: -10,
      topHoldingPct: -5,
      taxOptimized: true,
    });
    expect(extreme.total).toBeGreaterThanOrEqual(0);
    expect(extreme.total).toBeLessThanOrEqual(100);

    const nan = computeHealthScore({
      savingsRatePct: Number.NaN,
      runwayMonths: Number.NaN,
      targetRunwayMonths: Number.NaN,
      debtToIncomePct: Number.NaN,
      topHoldingPct: Number.NaN,
      taxOptimized: false,
    });
    expect(nan.total).toBeGreaterThanOrEqual(0);
    expect(nan.total).toBeLessThanOrEqual(100);
    expect(nan.pillars).toHaveLength(5);
  });
});

describe('calculateCtcToInHand', () => {
  const res = calculateCtcToInHand({
    annualCtc: 1800000,
    basicPct: 0.4,
    variablePct: 0.1,
    employerPfAnnual: 86400,
    gratuityPct: 0.0481,
    professionalTaxAnnual: 2400,
    fy: '2026-27',
    regime: 'New',
  });

  it('reconciles gross − employee PF − professional tax − income tax === annualNet', () => {
    const find = (label: string) => res.deductions.find((d) => d.label === label)?.annual ?? 0;
    const employeePf = find('Employee PF');
    const pt = find('Professional Tax');
    const tax = res.deductions.find((d) => d.label.startsWith('Income Tax'))?.annual ?? 0;
    expect(employeePf).toBe(86400);
    expect(pt).toBe(2400);
    expect(tax).toBeGreaterThan(0);
    const expectedNet = Math.round((res.grossAnnual - employeePf - pt - tax) * 100) / 100;
    expect(res.annualNet).toBe(expectedNet);
    expect(res.monthlyInHand).toBeCloseTo(res.annualNet / 12, 1);
  });

  it('accounts for employer PF, gratuity and variable pay in CTC', () => {
    const find = (label: string) => res.deductions.find((d) => d.label === label)?.annual ?? 0;
    expect(find('Employer PF (CTC)')).toBe(86400);
    expect(find('Gratuity (CTC)')).toBeCloseTo(720000 * 0.0481, 2);
    expect(find('Variable Pay (annual)')).toBe(180000);
    expect(res.grossAnnual).toBeCloseTo(1800000 - 86400 - 720000 * 0.0481 - 180000, 2);
  });

  it('Old Regime pays more tax than New Regime at ₹18L CTC', () => {
    const oldRes = calculateCtcToInHand({ annualCtc: 1800000, regime: 'Old', fy: '2026-27' });
    const newRes = calculateCtcToInHand({ annualCtc: 1800000, regime: 'New', fy: '2026-27' });
    expect(oldRes.annualNet).toBeLessThan(newRes.annualNet);
  });

  it('handles zero and low CTC safely', () => {
    const zero = calculateCtcToInHand({ annualCtc: 0 });
    expect(zero.annualNet).toBe(0);
    expect(zero.monthlyInHand).toBe(0);
    const low = calculateCtcToInHand({ annualCtc: 600000 });
    expect(low.monthlyInHand).toBeGreaterThan(0);
    expect(low.monthlyInHand).toBeLessThan(50000);
    expect(Number.isFinite(low.annualNet)).toBe(true);
  });
});

describe('simulateLoanPayoff', () => {
  const emiFor = (principal: number, ratePct: number, months: number) => {
    const r = ratePct / 1200;
    return (principal * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
  };

  it('amortizes a 20-year 8.5% ₹50L loan near 240 months', () => {
    const payoff = simulateLoanPayoff({
      principal: 5000000,
      annualRatePct: 8.5,
      emi: emiFor(5000000, 8.5, 240),
    });
    expect(payoff.months).toBeGreaterThanOrEqual(239);
    expect(payoff.months).toBeLessThanOrEqual(241);
    expect(payoff.baseMonths).toBe(payoff.months);
    expect(payoff.monthsSaved).toBe(0);
    expect(payoff.interestSaved).toBe(0);
    expect(payoff.totalInterest).toBeGreaterThan(4000000);
    expect(payoff.schedule).toHaveLength(payoff.months);
    expect(payoff.schedule[payoff.schedule.length - 1].balance).toBeLessThanOrEqual(1);
  });

  it('1 extra EMI per year cuts the loan dramatically with real interest savings', () => {
    const emi = emiFor(5000000, 8.5, 240);
    const base = simulateLoanPayoff({ principal: 5000000, annualRatePct: 8.5, emi });
    const extra = simulateLoanPayoff({
      principal: 5000000,
      annualRatePct: 8.5,
      emi,
      extraEmisPerYear: 1,
    });
    expect(extra.monthsSaved).toBeGreaterThan(20);
    expect(extra.interestSaved).toBeGreaterThan(500000);
    expect(extra.totalInterest).toBeLessThan(base.totalInterest);
    expect(extra.baseMonths).toBe(base.months);
    expect(extra.baseInterest).toBe(base.totalInterest);
    expect(extra.schedule[extra.schedule.length - 1].balance).toBeLessThanOrEqual(1);
  });

  it('extra monthly prepayment reduces tenure and interest; zero rate is linear', () => {
    const emi = emiFor(5000000, 8.5, 240);
    const base = simulateLoanPayoff({ principal: 5000000, annualRatePct: 8.5, emi });
    const extra = simulateLoanPayoff({
      principal: 5000000,
      annualRatePct: 8.5,
      emi,
      extraMonthly: 5000,
    });
    expect(extra.months).toBeLessThan(base.months);
    expect(extra.monthsSaved).toBe(base.months - extra.months);
    expect(extra.interestSaved).toBeGreaterThan(0);

    const zero = simulateLoanPayoff({ principal: 100000, annualRatePct: 0, emi: 10000 });
    expect(zero.months).toBe(10);
    expect(zero.totalInterest).toBe(0);
  });

  it('returns zeroed result when EMI cannot cover monthly interest', () => {
    const res = simulateLoanPayoff({ principal: 100000, annualRatePct: 12, emi: 500 });
    expect(res.months).toBe(0);
    expect(res.totalInterest).toBe(0);
    expect(res.schedule).toEqual([]);
  });
});

describe('compareDebtStrategies', () => {
  const loans = [
    { name: 'Credit Card', balance: 300000, annualRatePct: 36, minEmi: 12000 },
    { name: 'Personal Loan', balance: 150000, annualRatePct: 14, minEmi: 6000 },
    { name: 'Car Loan', balance: 800000, annualRatePct: 9, minEmi: 15000 },
  ];

  it('orders avalanche by highest rate and snowball by smallest balance', () => {
    const res = compareDebtStrategies(loans, 10000);
    expect(res.avalanche.order).toEqual(['Credit Card', 'Personal Loan', 'Car Loan']);
    expect(res.snowball.order).toEqual(['Personal Loan', 'Credit Card', 'Car Loan']);
  });

  it('guarantees avalanche total interest <= snowball total interest', () => {
    const res = compareDebtStrategies(loans, 10000);
    expect(res.avalanche.totalInterest).toBeLessThanOrEqual(res.snowball.totalInterest);
    expect(res.interestSavedWithAvalanche).toBeGreaterThanOrEqual(0);
    expect(res.interestSavedWithAvalanche).toBeCloseTo(
      res.snowball.totalInterest - res.avalanche.totalInterest,
      1
    );
    expect(res.avalanche.months).toBeGreaterThan(0);
    expect(res.snowball.months).toBeGreaterThan(0);
  });

  it('returns zeros for empty loans', () => {
    const res = compareDebtStrategies([], 5000);
    expect(res.avalanche).toEqual({ months: 0, totalInterest: 0, order: [] });
    expect(res.snowball).toEqual({ months: 0, totalInterest: 0, order: [] });
    expect(res.interestSavedWithAvalanche).toBe(0);
  });
});

describe('computeDirectVsRegularDrag', () => {
  it('proves 1% TER drag on ₹15k/mo over 20yr at 12% costs > ₹15L', () => {
    const res = computeDirectVsRegularDrag({
      monthlySip: 15000,
      years: 20,
      grossReturnPct: 12,
      regularTerPct: 1.5,
      directTerPct: 0.5,
    });
    expect(res.directValue).toBeGreaterThan(res.regularValue);
    expect(res.commissionLost).toBeGreaterThan(1500000);
    expect(res.commissionLost).toBeCloseTo(res.directValue - res.regularValue, 2);
  });

  it('is zero when regular and direct TER are equal', () => {
    const res = computeDirectVsRegularDrag({
      monthlySip: 15000,
      years: 20,
      grossReturnPct: 12,
      regularTerPct: 1,
      directTerPct: 1,
    });
    expect(res.commissionLost).toBe(0);
    expect(res.directValue).toBe(res.regularValue);
  });
});

describe('computeStepUpSip', () => {
  it('projects annual step-up SIP beating flat SIP and deflates by inflation', () => {
    const res = computeStepUpSip({
      initialMonthlySip: 10000,
      stepUpPctAnnual: 10,
      years: 10,
      expectedReturnPct: 12,
      inflationPct: 6,
    });
    const expectedInvested = 120000 * ((Math.pow(1.1, 10) - 1) / 0.1);
    expect(res.invested).toBeCloseTo(expectedInvested, 0);
    expect(res.stepUpFutureValue).toBeGreaterThan(res.flatFutureValue);
    expect(res.realPurchasingPower).toBeLessThan(res.stepUpFutureValue);
    expect(res.realPurchasingPower).toBeCloseTo(res.stepUpFutureValue / Math.pow(1.06, 10), 0);
    expect(res.series).toHaveLength(10);
    expect(res.series[0].year).toBe(1);
    expect(res.series[9].invested).toBeCloseTo(res.invested, 2);
    expect(res.series[9].stepUp).toBeCloseTo(res.stepUpFutureValue, 2);
    expect(res.series[1].stepUp).toBeGreaterThan(res.series[1].flat);
  });

  it('handles zero years safely', () => {
    const res = computeStepUpSip({
      initialMonthlySip: 10000,
      stepUpPctAnnual: 10,
      years: 0,
      expectedReturnPct: 12,
      inflationPct: 6,
    });
    expect(res.invested).toBe(0);
    expect(res.flatFutureValue).toBe(0);
    expect(res.stepUpFutureValue).toBe(0);
    expect(res.series).toEqual([]);
  });
});

describe('computeFirePlan', () => {
  it('computes FIRE corpus, lean/fat variants, and years to financial freedom', () => {
    const res = computeFirePlan({
      monthlyExpenseToday: 50000,
      currentCorpus: 1000000,
      monthlyInvestment: 30000,
      inflationPct: 6,
      expectedReturnPct: 12,
    });
    expect(res.fireNumberToday).toBe(15000000);
    expect(res.leanFire).toBeLessThan(res.fireNumberToday);
    expect(res.fatFire).toBeGreaterThan(res.fireNumberToday);
    expect(res.yearsToFire).not.toBeNull();
    expect(res.yearsToFire!).toBeGreaterThan(0);
    expect(res.yearsToFire!).toBeLessThan(40);
    expect(res.futureFireNumber).toBeGreaterThan(res.fireNumberToday);
    expect(res.futureFireNumber).toBeCloseTo(
      15000000 * Math.pow(1.06, res.yearsToFire!),
      0
    );
  });

  it('returns yearsToFire === 0 when already financially independent', () => {
    const res = computeFirePlan({
      monthlyExpenseToday: 50000,
      currentCorpus: 20000000,
      monthlyInvestment: 0,
      inflationPct: 6,
      expectedReturnPct: 12,
    });
    expect(res.yearsToFire).toBe(0);
    expect(res.futureFireNumber).toBe(res.fireNumberToday);
  });

  it('returns null when FIRE is unreachable', () => {
    const res = computeFirePlan({
      monthlyExpenseToday: 100000,
      currentCorpus: 0,
      monthlyInvestment: 1000,
      inflationPct: 8,
      expectedReturnPct: 6,
    });
    expect(res.fireNumberToday).toBe(30000000);
    expect(res.yearsToFire).toBeNull();
    expect(Number.isFinite(res.futureFireNumber)).toBe(true);
    expect(res.futureFireNumber).toBeGreaterThan(0);
  });

  it('respects a custom safe withdrawal rate', () => {
    const res = computeFirePlan({
      monthlyExpenseToday: 50000,
      currentCorpus: 20000000,
      monthlyInvestment: 0,
      inflationPct: 6,
      expectedReturnPct: 12,
      safeWithdrawalRatePct: 3,
    });
    expect(res.fireNumberToday).toBe(20000000);
    expect(res.yearsToFire).toBe(0);
  });
});
