import { describe, expect, it } from 'vitest';
import {
  simulateBuyVsRent,
  simulateCareerBreak,
  simulateJobSwitch,
  simulatePrepayVsSip,
} from '@/lib/lifeEventSim';
import { buildCaDossierCsv, buildTaxCrunchPlaybook } from '@/lib/taxPlaybook';
import { computeFifoTaxLots } from '@/lib/taxLots';
import { gradeReplaySession } from '@/lib/replayEngine';
import {
  buildUpiPayUri,
  buildWhatsAppSplitSummary,
  isValidUpiVpa,
  simplifyGroupDebts,
} from '@/lib/splitSettlement';
import { buildWrappedCardMetrics } from '@/lib/wrappedMetrics';
import { scanUpiMandates } from '@/lib/mandateRadar';
import { computeWeightedIndianInflation, runRealRupeeSorrStress } from '@/lib/realRupeeEngine';

describe('Phase 3.1: Life-Event Time Machine', () => {
  it('simulates Buy vs Rent, Job Switch CTC flip, Career Break, and Prepay vs SIP', () => {
    const bvr = simulateBuyVsRent({
      propertyPrice: 10_000_000,
      downPaymentPct: 20,
      homeLoanRatePct: 8.75,
      tenureYears: 20,
      monthlyRentToday: 30_000,
    });
    expect(bvr.buyNetWorth).toBeGreaterThan(0);
    expect(bvr.rentAndInvestNetWorth).toBeGreaterThan(0);
    expect(bvr.totalInterestPaid).toBeGreaterThan(0);

    const job = simulateJobSwitch({
      currentCtc: 1_500_000,
      newCtc: 2_600_000,
      deductionsOldRegime: 150_000,
    });
    expect(job.monthlyTakeHomeDelta).toBeGreaterThan(0);

    const sabb = simulateCareerBreak({
      liquidSavings: 600_000,
      monthlyEssentialSpend: 60_000,
      monthlySipPaused: 25_000,
      breakMonths: 6,
    });
    expect(sabb.funded).toBe(true);
    expect(sabb.runwayMonths).toBe(10);

    const pvs = simulatePrepayVsSip({
      loanPrincipal: 5_000_000,
      loanRatePct: 8.75,
      emi: 44_000,
      extraMonthly: 10_000,
    });
    expect(pvs.interestSavedPrepay).toBeGreaterThan(0);
    expect(pvs.postTaxSipGains).toBeGreaterThan(0);
  });
});

describe('Phase 3.2: FY End Tax-Crunch Playbook & CA Dossier', () => {
  it('generates checklist and CSV schedule from FIFO tax lots', () => {
    const lotReport = computeFifoTaxLots([
      { symbol: 'TCS', date: '2024-01-01', side: 'buy', quantity: 10, price: 3500 },
      { symbol: 'TCS', date: '2026-02-01', side: 'sell', quantity: 10, price: 4100 },
    ]);
    const playbook = buildTaxCrunchPlaybook({
      fy: '2026-27',
      grossSalary: 1_800_000,
      current80C: 100_000,
      current80D: 15_000,
      currentNps80CCD: 0,
      lotReport,
    });
    expect(playbook.checklist).toHaveLength(5);
    const csv = buildCaDossierCsv(lotReport);
    expect(csv).toContain('TCS,listed_equity');
    expect(csv).toContain('ltcg');
  });
});

describe('Phase 3.3: Historical Volatility Paper-Replay Arena', () => {
  it('grades disciplined profitable replay sessions with A and emits simulation disclaimer', () => {
    const grade = gradeReplaySession([
      { barIndex: 1, side: 'long', entryPrice: 1000, exitPrice: 1080, quantity: 100, fees: 50 },
      { barIndex: 2, side: 'short', entryPrice: 1100, exitPrice: 1050, quantity: 100, fees: 50 },
    ]);
    expect(grade.netPnl).toBe(12900);
    expect(grade.disciplineGrade).toBe('A');
    expect(grade.disclaimer).toMatch(/Paper Capital Only/i);
  });
});

describe('Phase 3.4: Split Settlement, UPI URI & WhatsApp Formatter', () => {
  it('simplifies debts, validates UPI VPAs, and rejects invalid VPAs', () => {
    const transfers = simplifyGroupDebts([
      { personName: 'Arjun', amount: 1200, direction: 'owed_to_me' },
      { personName: 'Meera', amount: 500, direction: 'i_owe' },
      { personName: 'Arjun', amount: 300, direction: 'i_owe' },
    ]);
    expect(transfers).toHaveLength(2);
    expect(transfers.find((t) => t.from === 'Arjun' && t.to === 'Meera')?.amount).toBe(500);
    expect(transfers.find((t) => t.from === 'Arjun' && t.to === 'Me')?.amount).toBe(400);

    expect(isValidUpiVpa('rohan.k@okhdfcbank')).toBe(true);
    expect(isValidUpiVpa('not-a-vpa')).toBe(false);
    expect(buildUpiPayUri({ vpa: 'rohan@okaxis', payeeName: 'Rohan', amountInr: 400 })).toMatch(/^upi:\/\/pay\?pa=rohan%40okaxis/);
    expect(buildUpiPayUri({ vpa: 'bad', payeeName: 'X', amountInr: 100 })).toBeNull();
    expect(buildWhatsAppSplitSummary(transfers)).toContain('₹500');
    expect(buildWhatsAppSplitSummary(transfers)).toContain('₹400');
  });
});

describe('Phase 3.5: Privacy-Safe Money Pulse Wrapped', () => {
  it('defaults to discrete mode with zero absolute ₹ symbols exposed', () => {
    const card = buildWrappedCardMetrics({
      savingsRatePct: 38,
      savingsStreakMonths: 9,
      healthScoreTotal: 84,
      paperWinRatePct: 62,
      paperExpectancy: 450,
      directVsRegularFeeSavedPct: 0.95,
      taxRegimeSavedPct: 14.2,
    });
    expect(card.tier).toBe('Discipline Master');
    expect(card.discreteModeDefault).toBe(true);
    expect(JSON.stringify(card)).not.toContain('₹');
  });
});

describe('Wildcard A: UPI AutoPay Mandate Radar', () => {
  it('detects vampire price creep and duplicate OTT subscriptions', () => {
    const report = scanUpiMandates([
      { date: '2026-09-01', merchant: 'Netflix UPI AutoPay', amount: 499, type: 'debit' },
      { date: '2026-10-01', merchant: 'Netflix UPI AutoPay', amount: 499, type: 'debit' },
      { date: '2026-11-01', merchant: 'Netflix UPI AutoPay', amount: 649, type: 'debit' },
      { date: '2026-10-05', merchant: 'Prime Video Mandate', amount: 299, type: 'debit' },
      { date: '2026-11-05', merchant: 'Prime Video Mandate', amount: 299, type: 'debit' },
    ]);
    expect(report.mandates).toHaveLength(2);
    expect(report.creepAlerts).toHaveLength(1);
    expect(report.creepAlerts[0].priceCreepPct).toBeCloseTo(30.1, 1);
    expect(report.duplicateClusterAlerts).toHaveLength(1);
    expect(report.duplicateClusterAlerts[0].cluster).toBe('ott');
  });
});

describe('Wildcard B: Multi-Basket Real-Rupee CPI & SORR Stress Lab', () => {
  it('computes weighted Indian inflation strictly above flat 6% when health/edu are present', () => {
    const inf = computeWeightedIndianInflation({
      healthcarePct: 25,
      educationPct: 25,
      housingPct: 25,
      lifestylePct: 25,
    });
    expect(inf).toBeGreaterThan(0.085);
    expect(inf).toBeLessThan(0.10);

    const sorr = runRealRupeeSorrStress({
      startingCorpus: 50_000_000,
      monthlyExpenseToday: 100_000,
      currentAge: 55,
      targetAge: 85,
      baskets: { healthcarePct: 25, educationPct: 0, housingPct: 25, lifestylePct: 50 },
      paths: 300,
      seed: 99,
      earlyCrashShockPct: -25,
    });
    expect(sorr.years).toBe(30);
    expect(sorr.survivalProbabilityPct).toBeGreaterThanOrEqual(0);
    expect(sorr.survivalProbabilityPct).toBeLessThanOrEqual(100);
    expect(sorr.suggestedMonthlySwrToday).toBeGreaterThan(0);
  });
});
