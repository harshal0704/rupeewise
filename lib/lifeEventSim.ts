import { calculateCtcToInHand, computeStepUpSip, simulateLoanPayoff } from './wealthTools';
import { calculateTaxEstimate, type FinancialYear } from './taxEngine';

/**
 * Deterministic Indian Life-Event Time Machine scenarios.
 * Educational scenario comparisons — never personalized investment advice.
 */

export interface BuyVsRentResult {
  years: number;
  buyNetWorth: number;
  rentAndInvestNetWorth: number;
  favored: 'buy' | 'rent_and_invest' | 'tie';
  difference: number;
  totalInterestPaid: number;
  totalRentPaid: number;
}

export function simulateBuyVsRent(input: {
  propertyPrice: number;
  downPaymentPct: number;
  homeLoanRatePct: number;
  tenureYears: number;
  stampDutyPct?: number;
  propertyAppreciationPct?: number;
  monthlyRentToday: number;
  rentEscalationPct?: number;
  equityReturnPct?: number;
}): BuyVsRentResult {
  const years = Math.max(1, Math.min(35, Math.floor(input.tenureYears)));
  const stampDuty = input.propertyPrice * ((input.stampDutyPct ?? 6) / 100);
  const downPayment = input.propertyPrice * (Math.max(5, Math.min(90, input.downPaymentPct)) / 100);
  const loanPrincipal = Math.max(0, input.propertyPrice - downPayment);
  const rMonth = input.homeLoanRatePct / 100 / 12;
  const nMonths = years * 12;
  const emi =
    rMonth > 0
      ? (loanPrincipal * rMonth * (1 + rMonth) ** nMonths) / ((1 + rMonth) ** nMonths - 1)
      : loanPrincipal / nMonths;

  const appreciation = (input.propertyAppreciationPct ?? 6) / 100;
  const rentEsc = (input.rentEscalationPct ?? 6) / 100;
  const eqMonth = (input.equityReturnPct ?? 11) / 100 / 12;

  // Renter invests downPayment + stampDuty upfront and monthly (EMI - rent) surplus.
  let renterCorpus = downPayment + stampDuty;
  let totalRentPaid = 0;
  for (let m = 0; m < nMonths; m += 1) {
    const yearIdx = Math.floor(m / 12);
    const rent = input.monthlyRentToday * (1 + rentEsc) ** yearIdx;
    totalRentPaid += rent;
    const surplus = emi - rent;
    renterCorpus = renterCorpus * (1 + eqMonth) + surplus;
  }

  // Approximate 12.5% LTCG tax on positive gains above ₹1.25L on exit.
  const totalContributed =
    downPayment + stampDuty + Math.max(0, emi * nMonths - totalRentPaid);
  const renterGains = Math.max(0, renterCorpus - totalContributed);
  const ltcgTax = Math.max(0, renterGains - 125_000) * 0.125;
  const rentAndInvestNetWorth = Math.round(renterCorpus - ltcgTax);

  const buyNetWorth = Math.round(input.propertyPrice * (1 + appreciation) ** years);
  const totalInterestPaid = Math.round(Math.max(0, emi * nMonths - loanPrincipal));
  const diff = buyNetWorth - rentAndInvestNetWorth;
  return {
    years,
    buyNetWorth,
    rentAndInvestNetWorth,
    favored: Math.abs(diff) < 50_000 ? 'tie' : diff > 0 ? 'buy' : 'rent_and_invest',
    difference: Math.abs(diff),
    totalInterestPaid,
    totalRentPaid: Math.round(totalRentPaid),
  };
}

export function simulateJobSwitch(input: {
  currentCtc: number;
  newCtc: number;
  deductionsOldRegime: number;
  fy?: FinancialYear;
}) {
  const fy = input.fy ?? '2026-27';
  const beforeTax = calculateTaxEstimate(
    { salary: input.currentCtc, business: 0, capitalGains: { stcg: 0, ltcg: 0, stcgDebt: 0, ltcgDebt: 0 }, houseProperty: 0, other: 0 },
    { section80C: input.deductionsOldRegime, section80D: 0, section80E: 0, section80G: 0, hra: 0, lta: 0, nps80CCD: 0, homeLoanInterest24B: 0, savingsInterest80TTA: 0, standardDeduction: 0 },
    fy
  );
  const afterTax = calculateTaxEstimate(
    { salary: input.newCtc, business: 0, capitalGains: { stcg: 0, ltcg: 0, stcgDebt: 0, ltcgDebt: 0 }, houseProperty: 0, other: 0 },
    { section80C: input.deductionsOldRegime, section80D: 0, section80E: 0, section80G: 0, hra: 0, lta: 0, nps80CCD: 0, homeLoanInterest24B: 0, savingsInterest80TTA: 0, standardDeduction: 0 },
    fy
  );
  const before = calculateCtcToInHand({ annualCtc: input.currentCtc, fy, regime: beforeTax.recommended });
  const after = calculateCtcToInHand({ annualCtc: input.newCtc, fy, regime: afterTax.recommended });
  return {
    fy,
    monthlyInHandBefore: Math.round(before.monthlyInHand),
    monthlyInHandAfter: Math.round(after.monthlyInHand),
    monthlyTakeHomeDelta: Math.round(after.monthlyInHand - before.monthlyInHand),
    regimeBefore: beforeTax.recommended,
    regimeAfter: afterTax.recommended,
    regimeFlipped: beforeTax.recommended !== afterTax.recommended,
  };
}

export function simulateCareerBreak(input: {
  liquidSavings: number;
  monthlyEssentialSpend: number;
  monthlySipPaused: number;
  breakMonths: number;
  expectedReturnPct?: number;
}) {
  const spendTotal = Math.max(0, input.monthlyEssentialSpend * input.breakMonths);
  const runwayMonths =
    input.monthlyEssentialSpend > 0 ? input.liquidSavings / input.monthlyEssentialSpend : 99;
  const remainingBuffer = Math.round(input.liquidSavings - spendTotal);
  const sipCost = computeStepUpSip({
    initialMonthlySip: input.monthlySipPaused,
    stepUpPctAnnual: 0,
    years: 10,
    expectedReturnPct: input.expectedReturnPct ?? 11,
    inflationPct: 6,
  });
  const pauseRatio = Math.min(1, input.breakMonths / 120);
  return {
    breakMonths: input.breakMonths,
    requiredCash: Math.round(spendTotal),
    runwayMonths: Math.round(runwayMonths * 10) / 10,
    remainingBuffer,
    funded: remainingBuffer >= 0,
    opportunityCost10YrApprox: Math.round(sipCost.stepUpFutureValue * pauseRatio),
  };
}

export function simulatePrepayVsSip(input: {
  loanPrincipal: number;
  loanRatePct: number;
  emi: number;
  extraMonthly: number;
  equityReturnPct?: number;
  yearsHorizon?: number;
}) {
  const loanRes = simulateLoanPayoff({
    principal: input.loanPrincipal,
    annualRatePct: input.loanRatePct,
    emi: input.emi,
    extraMonthly: input.extraMonthly,
    extraEmisPerYear: 0,
  });
  const years = Math.max(1, input.yearsHorizon ?? Math.max(1, Math.ceil(loanRes.baseMonths / 12)));
  const sip = computeStepUpSip({
    initialMonthlySip: input.extraMonthly,
    stepUpPctAnnual: 0,
    years,
    expectedReturnPct: input.equityReturnPct ?? 11,
    inflationPct: 6,
  });
  const gains = Math.max(0, sip.stepUpFutureValue - sip.invested);
  const postTaxSipGains = Math.max(0, gains - Math.max(0, gains - 125_000) * 0.125);
  return {
    interestSavedPrepay: Math.round(loanRes.interestSaved),
    monthsSavedPrepay: loanRes.monthsSaved,
    postTaxSipGains: Math.round(postTaxSipGains),
    favored: postTaxSipGains > loanRes.interestSaved ? 'sip_post_tax' : 'prepay_guaranteed',
  };
}
