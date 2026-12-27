import { z } from 'zod';
import { calculateTaxEstimate, type FinancialYear } from '../../lib/taxEngine';
import { computeStepUpSip, simulateLoanPayoff } from '../../lib/wealthTools';
import { analyzeOptionsStrategyV2 } from '../../lib/optionsMath';
import { forecastCashflow90d } from '../../lib/cashflowForecast';
import { computeOverlapXRay } from '../../lib/portfolioQuant';

/**
 * Deterministic read-only tool registry for AI Coach grounding.
 * Every rupee calculation runs in tested lib/ engines — zero LLM arithmetic.
 */

export interface AiToolExecutionResult {
  tool: string;
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
}

const taxCompareArgs = z.object({
  grossIncome: z.number().finite().min(0).max(500_000_000),
  deductions80C: z.number().finite().min(0).max(500_000).default(0),
  deductions80D: z.number().finite().min(0).max(200_000).default(0),
  hra: z.number().finite().min(0).max(5_000_000).default(0),
  nps80CCD: z.number().finite().min(0).max(500_000).default(0),
  fy: z.enum(['2024-25', '2025-26', '2026-27']).default('2026-27'),
});

const stepUpSipArgs = z.object({
  monthlySip: z.number().finite().min(100).max(10_000_000),
  stepUpPct: z.number().finite().min(0).max(50).default(10),
  years: z.number().finite().min(1).max(45),
  expectedReturnPct: z.number().finite().min(0).max(30).default(12),
});

const loanPrepayArgs = z.object({
  principal: z.number().finite().min(1000).max(500_000_000),
  annualRatePct: z.number().finite().min(0).max(40),
  emi: z.number().finite().min(100).max(10_000_000),
  extraMonthly: z.number().finite().min(0).max(10_000_000).default(0),
  extraEmisPerYear: z.number().finite().min(0).max(12).default(0),
});

const optionsGreeksArgs = z.object({
  spot: z.number().finite().positive().max(1_000_000),
  dteDays: z.number().finite().min(0).max(730).default(30),
  baseIvPct: z.number().finite().min(1).max(300).default(14),
  lotSize: z.number().int().min(1).max(5000).default(75),
  legs: z
    .array(
      z.object({
        type: z.enum(['call', 'put']),
        action: z.enum(['buy', 'sell']),
        strike: z.number().finite().positive(),
        premium: z.number().finite().nonnegative(),
        quantity: z.number().int().min(1).max(100).default(1),
      })
    )
    .min(1)
    .max(6),
});

const cashflowArgs = z.object({
  startingBalance: z.number().finite(),
  safetyBuffer: z.number().finite().min(0).default(25_000),
  recurring: z
    .array(
      z.object({
        label: z.string().max(60),
        amount: z.number().finite().positive(),
        type: z.enum(['debit', 'credit']),
        frequency: z.enum(['weekly', 'monthly', 'quarterly', 'yearly']),
        nextDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
    )
    .max(40)
    .default([]),
});

const MAX_TOOL_OUTPUT_CHARS = 4_000;

export function executeDeterministicTool(
  toolName: string,
  rawArgs: unknown
): AiToolExecutionResult | null {
  switch (toolName) {
    case 'compare_tax_regimes': {
      const parsed = taxCompareArgs.safeParse(rawArgs);
      if (!parsed.success) return null;
      const a = parsed.data;
      const out = calculateTaxEstimate(
        {
          salary: a.grossIncome,
          business: 0,
          capitalGains: { stcg: 0, ltcg: 0, stcgDebt: 0, ltcgDebt: 0 },
          houseProperty: 0,
          other: 0,
        },
        {
          section80C: a.deductions80C,
          section80D: a.deductions80D,
          section80E: 0,
          section80G: 0,
          hra: a.hra,
          lta: 0,
          nps80CCD: a.nps80CCD,
          homeLoanInterest24B: 0,
          savingsInterest80TTA: 0,
          standardDeduction: 0,
        },
        a.fy as FinancialYear
      );
      return {
        tool: toolName,
        inputs: a,
        outputs: {
          fy: out.fy,
          oldRegimeTax: out.oldRegime.totalTax,
          newRegimeTax: out.newRegime.totalTax,
          recommended: out.recommended,
          savings: out.savings,
        },
      };
    }
    case 'simulate_stepup_sip': {
      const parsed = stepUpSipArgs.safeParse(rawArgs);
      if (!parsed.success) return null;
      const a = parsed.data;
      const out = computeStepUpSip({
        initialMonthlySip: a.monthlySip,
        stepUpPctAnnual: a.stepUpPct,
        years: a.years,
        expectedReturnPct: a.expectedReturnPct,
        inflationPct: 6,
      });
      return {
        tool: toolName,
        inputs: a,
        outputs: {
          totalInvested: out.invested,
          projectedCorpus: out.stepUpFutureValue,
          estimatedGains: Math.max(0, out.stepUpFutureValue - out.invested),
          realPurchasingPower: out.realPurchasingPower,
        },
      };
    }
    case 'simulate_loan_prepayment': {
      const parsed = loanPrepayArgs.safeParse(rawArgs);
      if (!parsed.success) return null;
      const a = parsed.data;
      const out = simulateLoanPayoff({
        principal: a.principal,
        annualRatePct: a.annualRatePct,
        emi: a.emi,
        extraMonthly: a.extraMonthly,
        extraEmisPerYear: a.extraEmisPerYear,
      });
      return {
        tool: toolName,
        inputs: a,
        outputs: {
          monthsSaved: out.monthsSaved,
          interestSaved: out.interestSaved,
          newMonths: out.months,
        },
      };
    }
    case 'analyze_options_greeks': {
      const parsed = optionsGreeksArgs.safeParse(rawArgs);
      if (!parsed.success) return null;
      const a = parsed.data;
      const out = analyzeOptionsStrategyV2(a.legs, a.spot, {
        dteDays: a.dteDays,
        baseIvPct: a.baseIvPct,
        lotSize: a.lotSize,
      });
      return {
        tool: toolName,
        inputs: a,
        outputs: {
          maxProfit: out.maxProfit,
          maxLoss: out.maxLoss,
          breakevens: out.breakevens,
          greeks: out.greeks,
          probabilityOfProfitPct: out.probabilityOfProfitPct,
          indicativeMarginInr: out.indicativeMarginInr,
        },
      };
    }
    case 'forecast_90d_cashflow': {
      const parsed = cashflowArgs.safeParse(rawArgs);
      if (!parsed.success) return null;
      const a = parsed.data;
      const out = forecastCashflow90d({
        startingBalance: a.startingBalance,
        safetyBuffer: a.safetyBuffer,
        recurring: a.recurring,
        recentTransactions: [],
      });
      return {
        tool: toolName,
        inputs: a,
        outputs: {
          lowestBalance: out.lowestBalance,
          lowestBalanceDate: out.lowestBalanceDate,
          crunchDaysCount: out.crunchDates.length,
          billShockDaysCount: out.billShockDays.length,
        },
      };
    }
    case 'compute_overlap_xray': {
      const schema = z.object({
        directStocks: z.array(z.object({ symbol: z.string(), value: z.number().nonnegative() })).max(50),
        funds: z
          .array(
            z.object({
              schemeCode: z.string(),
              schemeName: z.string(),
              value: z.number().nonnegative(),
              terPct: z.number().nonnegative(),
              asOfMonth: z.string(),
              topHoldings: z.array(z.object({ symbol: z.string(), weightPct: z.number().nonnegative() })).max(25),
            })
          )
          .max(25),
      });
      const parsed = schema.safeParse(rawArgs);
      if (!parsed.success) return null;
      const out = computeOverlapXRay(parsed.data.directStocks, parsed.data.funds);
      return {
        tool: toolName,
        inputs: { stockCount: parsed.data.directStocks.length, fundCount: parsed.data.funds.length },
        outputs: {
          totalPortfolioValue: out.totalPortfolioValue,
          concentratedCount: out.concentratedAlerts.length,
          topExposures: out.exposures.slice(0, 5),
          estimatedAnnualTerDragInr: out.estimatedAnnualTerDragInr,
        },
      };
    }
    default:
      return null;
  }
}

export function serializeToolResultCapped(result: AiToolExecutionResult): string {
  const raw = JSON.stringify(result.outputs);
  return raw.length > MAX_TOOL_OUTPUT_CHARS ? `${raw.slice(0, MAX_TOOL_OUTPUT_CHARS)}...[truncated]` : raw;
}

/**
 * Lightweight deterministic intent router used when AI keys are absent or offline
 * so tax / SIP / loan queries still return verified math straight from lib/.
 */
export function runDeterministicFallbackCoach(prompt: string): AiToolExecutionResult | null {
  const lower = prompt.toLowerCase();
  const amountMatches = [...prompt.matchAll(/(\d+(?:\.\d+)?)\s*(lakh|lac|l|cr|crore|k)?/gi)];
  const parseRupee = (m?: RegExpMatchArray): number | null => {
    if (!m) return null;
    const base = Number(m[1]);
    if (!Number.isFinite(base)) return null;
    const unit = (m[2] ?? '').toLowerCase();
    if (unit === 'cr' || unit === 'crore') return base * 10_000_000;
    if (unit === 'lakh' || unit === 'lac' || unit === 'l') return base * 100_000;
    if (unit === 'k') return base * 1_000;
    return base;
  };

  if (/\btax|regime|80c|old vs new\b/.test(lower)) {
    const gross = parseRupee(amountMatches[0]) ?? 1_200_000;
    const deductions80C = /80c/.test(lower) ? 150_000 : 0;
    return executeDeterministicTool('compare_tax_regimes', {
      grossIncome: Math.max(0, gross),
      deductions80C,
      fy: '2026-27',
    });
  }
  if (/\bsip|step[- ]?up\b/.test(lower)) {
    const monthlySip = parseRupee(amountMatches[0]) ?? 10_000;
    return executeDeterministicTool('simulate_stepup_sip', {
      monthlySip: Math.max(500, monthlySip),
      stepUpPct: 10,
      years: 15,
      expectedReturnPct: 12,
    });
  }
  if (/\bloan|emi|prepay\b/.test(lower)) {
    const principal = parseRupee(amountMatches[0]) ?? 3_000_000;
    const rate = 8.75;
    const r = rate / 100 / 12;
    const n = 240;
    const emi = Math.round((principal * r * (1 + r) ** n) / ((1 + r) ** n - 1));
    return executeDeterministicTool('simulate_loan_prepayment', {
      principal: Math.max(10_000, principal),
      annualRatePct: rate,
      emi: Math.max(1_000, emi),
      extraMonthly: Math.round(emi * 0.1),
      extraEmisPerYear: 0,
    });
  }
  if (/\bcash\s?flow|runway|liquidity\b/.test(lower)) {
    const startingBalance = parseRupee(amountMatches[0]) ?? 100_000;
    return executeDeterministicTool('forecast_90d_cashflow', {
      startingBalance: Math.max(0, startingBalance),
      safetyBuffer: 25_000,
      recurring: [],
    });
  }
  return null;
}
