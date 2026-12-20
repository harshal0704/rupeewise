import { describe, it, expect } from 'vitest';
import {
  SUPPORTED_FYS,
  DEFAULT_FY,
  getStandardDeduction,
  calculateTaxEstimate,
  getAdvanceTaxSchedule,
  getMonthlyTdsSchedule,
  calculateHRAExemption,
  findRegimeBreakevenDeduction,
  recommendITRForm,
  scanTaxLossHarvesting,
} from '@/lib/taxEngine';
import type { IncomeBreakdown, DeductionBreakdown } from '@/types';

const income = (over: Partial<IncomeBreakdown> = {}): IncomeBreakdown => ({
  salary: 0,
  business: 0,
  capitalGains: { stcg: 0, ltcg: 0, stcgDebt: 0, ltcgDebt: 0 },
  houseProperty: 0,
  other: 0,
  ...over,
});

const deductions = (over: Partial<DeductionBreakdown> = {}): DeductionBreakdown => ({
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
  ...over,
});

describe('FY registry & standard deduction', () => {
  it('supports FY 2024-25 through 2026-27 with 2026-27 default', () => {
    expect(SUPPORTED_FYS).toEqual(['2024-25', '2025-26', '2026-27']);
    expect(DEFAULT_FY).toBe('2026-27');
  });

  it('returns 75k new regime, 50k old regime only when salaried', () => {
    expect(getStandardDeduction('2026-27', 'New', true)).toBe(75000);
    expect(getStandardDeduction('2026-27', 'Old', true)).toBe(50000);
    expect(getStandardDeduction('2026-27', 'New', false)).toBe(0);
    expect(getStandardDeduction('2026-27', 'Old', false)).toBe(0);
  });
});

describe('New Regime slabs & 87A rebate', () => {
  it('zeroes tax for salaried ₹12,75,000 in FY 2026-27', () => {
    const res = calculateTaxEstimate(income({ salary: 1275000 }), deductions(), '2026-27');
    expect(res.newRegime.totalTax).toBe(0);
    expect(res.newRegime.slabTax).toBe(0);
    expect(res.newRegime.rebate87A).toBeCloseTo(60000, 2);
  });

  it('applies marginal relief above ₹12L (₹12,85,000 → slab tax capped at ₹10,000 before cess)', () => {
    const res = calculateTaxEstimate(income({ salary: 1285000 }), deductions(), '2026-27');
    expect(res.newRegime.slabTax).toBeCloseTo(10000, 0);
    expect(res.newRegime.totalTax).toBeCloseTo(10400, 0);
  });

  it('Review Focus #1: 87A never wipes out equity STCG (₹10.75L salary + ₹2L STCG → ₹41,600)', () => {
    const res = calculateTaxEstimate(
      income({ salary: 1075000, capitalGains: { stcg: 200000, ltcg: 0, stcgDebt: 0, ltcgDebt: 0 } }),
      deductions(),
      '2026-27'
    );
    expect(res.newRegime.slabTax).toBe(0);
    expect(res.newRegime.stcgTax).toBe(40000);
    expect(res.newRegime.cess).toBe(1600);
    expect(res.newRegime.totalTax).toBe(41600);
    expect(res.totalTax).toBe(41600);
    expect(res.recommended).toBe('New');
  });

  it('taxes LTCG above ₹1.25L at 12.5% in FY 2026-27', () => {
    const res = calculateTaxEstimate(
      income({ capitalGains: { stcg: 0, ltcg: 225000, stcgDebt: 0, ltcgDebt: 0 } }),
      deductions(),
      '2026-27'
    );
    expect(res.newRegime.ltcgTax).toBe(12500);
  });

  it('uses ₹1L LTCG exemption in FY 2024-25', () => {
    const res = calculateTaxEstimate(
      income({ capitalGains: { stcg: 0, ltcg: 100000, stcgDebt: 0, ltcgDebt: 0 } }),
      deductions(),
      '2024-25'
    );
    expect(res.newRegime.ltcgTax).toBe(0);
  });

  it('caps surcharge on equity capital gains at 15% for a ₹6Cr earner', () => {
    const res = calculateTaxEstimate(
      income({ salary: 60000000, capitalGains: { stcg: 10000000, ltcg: 0, stcgDebt: 0, ltcgDebt: 0 } }),
      deductions(),
      '2026-27'
    );
    expect(res.newRegime.surchargeRateCgPct).toBe(15);
    expect(res.newRegime.surchargeRateNormalPct).toBe(25);
    const expected = 0.25 * res.newRegime.slabTax + 0.15 * res.newRegime.stcgTax;
    expect(res.newRegime.surcharge).toBeCloseTo(expected, 0);
  });

  it('compares Old vs New regimes and recommends the cheaper one', () => {
    const res = calculateTaxEstimate(
      income({ salary: 1800000 }),
      deductions({ section80C: 150000, nps80CCD: 50000, homeLoanInterest24B: 200000 }),
      '2026-27'
    );
    expect(res.oldRegime.totalTax).toBeGreaterThan(0);
    expect(res.newRegime.totalTax).toBeGreaterThan(0);
    expect(res.savings).toBeCloseTo(Math.abs(res.oldRegime.totalTax - res.newRegime.totalTax), 2);
    expect(['Old', 'New']).toContain(res.recommended);
  });
});

describe('getAdvanceTaxSchedule', () => {
  it('computes cumulative 15/45/75/100% installments and marks Q4 upcoming on 20 Dec 2026', () => {
    const schedule = getAdvanceTaxSchedule(100000, '2026-27', new Date('2026-12-20T12:00:00+05:30'));
    expect(schedule).toHaveLength(4);
    expect(schedule.map((s) => s.cumulativePercentage)).toEqual([15, 45, 75, 100]);
    expect(schedule.map((s) => s.cumulativeAmount)).toEqual([15000, 45000, 75000, 100000]);
    expect(schedule.reduce((sum, s) => sum + s.installmentAmount, 0)).toBeCloseTo(100000, 2);
    expect(schedule[0].status).toBe('due');
    expect(schedule[0].dueDate).toBe('2026-06-15');
    expect(schedule[3].dueDate).toBe('2027-03-15');
    expect(schedule[3].status).toBe('upcoming');
  });
});

describe('getMonthlyTdsSchedule', () => {
  it('projects a deterministic 12-month TDS schedule summing exactly to annual tax', () => {
    const a = getMonthlyTdsSchedule(120005, '2026-27');
    const b = getMonthlyTdsSchedule(120005, '2026-27');
    expect(a).toHaveLength(12);
    expect(a[0].month).toBe('Apr 2026');
    expect(a[11].month).toBe('Mar 2027');
    const sum = a.reduce((s, m) => s + m.tds, 0);
    expect(Math.round(sum * 100) / 100).toBe(120005);
    expect(a[11].cumulative).toBeCloseTo(120005, 2);
    expect(a).toEqual(b);
  });
});

describe('calculateHRAExemption', () => {
  it('returns 0 when rent paid is not more than 10% of basic salary', () => {
    const res = calculateHRAExemption({
      basicSalaryAnnual: 600000,
      hraReceivedAnnual: 300000,
      rentPaidAnnual: 60000,
      isMetro: true,
    });
    expect(res.exempt).toBe(0);
    expect(res.taxable).toBe(300000);
  });

  it('applies 50% metro vs 40% non-metro correctly', () => {
    const metro = calculateHRAExemption({
      basicSalaryAnnual: 600000,
      hraReceivedAnnual: 360000,
      rentPaidAnnual: 360000,
      isMetro: true,
    });
    const nonMetro = calculateHRAExemption({
      basicSalaryAnnual: 600000,
      hraReceivedAnnual: 360000,
      rentPaidAnnual: 360000,
      isMetro: false,
    });
    expect(metro.exempt).toBe(300000);
    expect(metro.taxable).toBe(60000);
    expect(nonMetro.exempt).toBe(240000);
    expect(nonMetro.taxable).toBe(120000);
    expect(metro.rules.length).toBeGreaterThanOrEqual(3);
  });

  it('includes DA in basic+DA for the rent-minus-10% rule', () => {
    const res = calculateHRAExemption({
      basicSalaryAnnual: 500000,
      daAnnual: 100000,
      hraReceivedAnnual: 240000,
      rentPaidAnnual: 300000,
      isMetro: false,
    });
    // rent - 10% of 6L = 240k; 40% = 240k; actual 240k → 240k
    expect(res.exempt).toBe(240000);
  });
});

describe('findRegimeBreakevenDeduction', () => {
  it('finds the Old-Regime deduction needed to match New-Regime tax at ₹18L salary', () => {
    const inc = income({ salary: 1800000 });
    const breaker = findRegimeBreakevenDeduction(inc, '2026-27', true);
    expect(breaker).not.toBeNull();
    expect(breaker!).toBeGreaterThan(600000);
    expect(breaker!).toBeLessThan(700000);
    const atBreaker = calculateTaxEstimate(inc, deductions({ section80E: breaker! }), '2026-27', { isSalaried: true });
    const below = calculateTaxEstimate(inc, deductions({ section80E: breaker! - 1000 }), '2026-27', { isSalaried: true });
    expect(atBreaker.oldRegime.totalTax).toBeLessThanOrEqual(atBreaker.newRegime.totalTax + 1);
    expect(below.oldRegime.totalTax).toBeGreaterThan(below.newRegime.totalTax);
  });

  it('returns 0 when Old Regime already wins with no deductions', () => {
    // Low income with high existing deductions is not needed: old regime wins at very low income due to 87A
    const res = findRegimeBreakevenDeduction(income({ salary: 500000 }), '2026-27', true);
    expect(res).toBe(0);
  });
});

describe('recommendITRForm', () => {
  const base = {
    hasSalary: true,
    hasBusiness: false,
    hasCapitalGains: false,
    hasMultipleProperties: false,
    hasForeignAssets: false,
    presumptive44AD: false,
    totalIncome: 1500000,
  };

  it('picks ITR-2 when there are capital gains even under ₹50L salary', () => {
    const res = recommendITRForm({ ...base, hasCapitalGains: true, totalIncome: 1500000 });
    expect(res.form).toBe('ITR-2');
    expect(res.reasons.join(' ')).toMatch(/capital gains/i);
    expect(res.checklist.length).toBeGreaterThan(0);
  });

  it('picks ITR-1 for simple salary under ₹50L', () => {
    expect(recommendITRForm({ ...base, totalIncome: 1200000 }).form).toBe('ITR-1');
  });

  it('picks ITR-3 for non-presumptive business income', () => {
    expect(recommendITRForm({ ...base, hasBusiness: true, presumptive44AD: false }).form).toBe('ITR-3');
  });

  it('picks ITR-4 for small presumptive business without capital gains', () => {
    expect(recommendITRForm({ ...base, hasBusiness: true, presumptive44AD: true, totalIncome: 2000000 }).form).toBe('ITR-4');
  });

  it('picks ITR-2 for foreign assets or multi-property', () => {
    expect(recommendITRForm({ ...base, hasForeignAssets: true }).form).toBe('ITR-2');
    expect(recommendITRForm({ ...base, hasMultipleProperties: true }).form).toBe('ITR-2');
  });
});

describe('scanTaxLossHarvesting', () => {
  const holdings = [
    {
      symbol: 'RELIANCE.NS',
      name: 'Reliance',
      quantity: 10,
      avgPrice: 3000,
      currentPrice: 2500,
      acquiredAt: '2026-12-01',
      assetType: 'stock',
    },
    {
      symbol: 'TCS.NS',
      name: 'TCS',
      quantity: 10,
      avgPrice: 4000,
      currentPrice: 3500,
      acquiredAt: '2024-01-01',
      assetType: 'stock',
    },
    {
      symbol: 'INFY.NS',
      name: 'Infosys',
      quantity: 10,
      avgPrice: 1000,
      currentPrice: 1600,
      acquiredAt: '2024-01-01',
      assetType: 'stock',
    },
  ];

  it('tracks ₹1.25L LTCG exemption room remaining', () => {
    const res = scanTaxLossHarvesting(holdings, 42600, new Date('2026-12-20'));
    expect(res.ltcgExemptionUsed).toBe(42600);
    expect(res.ltcgRoomRemaining).toBe(82400);
  });

  it('classifies <365d losses as STCG (20% offset) and >365d as LTCG (12.5%)', () => {
    const res = scanTaxLossHarvesting(holdings, 42600, new Date('2026-12-20'));
    expect(res.candidates).toHaveLength(2);
    const rel = res.candidates.find((c) => c.symbol === 'RELIANCE.NS')!;
    const tcs = res.candidates.find((c) => c.symbol === 'TCS.NS')!;
    expect(rel.holdingTerm).toBe('STCG');
    expect(rel.unrealizedLoss).toBe(5000);
    expect(rel.estimatedTaxSaved).toBeCloseTo(1000, 2);
    expect(tcs.holdingTerm).toBe('LTCG');
    expect(tcs.unrealizedLoss).toBe(5000);
    expect(tcs.estimatedTaxSaved).toBeCloseTo(625, 2);
    expect(res.totalPotentialSavings).toBeCloseTo(1625, 2);
  });

  it('handles empty holdings and clamps room at zero', () => {
    expect(scanTaxLossHarvesting([], 200000).ltcgRoomRemaining).toBe(0);
    expect(scanTaxLossHarvesting([], 0).candidates).toEqual([]);
  });
});
