/**
 * Wildcard B — Multi-Basket "Real Rupee" Indian CPI & 3-Bucket Post-Tax SORR Stress Tester.
 * Replaces flat 6% inflation assumptions with basket-specific compounding:
 * Healthcare (12%), Education (11%), Rent/Housing (7.5%), Lifestyle (6%).
 */

export interface InflationBasketWeights {
  healthcarePct: number;
  educationPct: number;
  housingPct: number;
  lifestylePct: number;
}

export const DEFAULT_INDIAN_BASKET_RATES = {
  healthcare: 0.12,
  education: 0.11,
  housing: 0.075,
  lifestyle: 0.06,
} as const;

export function computeWeightedIndianInflation(weights: InflationBasketWeights): number {
  const total =
    Math.max(0, weights.healthcarePct) +
    Math.max(0, weights.educationPct) +
    Math.max(0, weights.housingPct) +
    Math.max(0, weights.lifestylePct);
  if (total <= 0) return DEFAULT_INDIAN_BASKET_RATES.lifestyle;
  return (
    (Math.max(0, weights.healthcarePct) / total) * DEFAULT_INDIAN_BASKET_RATES.healthcare +
    (Math.max(0, weights.educationPct) / total) * DEFAULT_INDIAN_BASKET_RATES.education +
    (Math.max(0, weights.housingPct) / total) * DEFAULT_INDIAN_BASKET_RATES.housing +
    (Math.max(0, weights.lifestylePct) / total) * DEFAULT_INDIAN_BASKET_RATES.lifestyle
  );
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleNormal(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export interface SorrStressInput {
  startingCorpus: number;
  monthlyExpenseToday: number;
  currentAge: number;
  targetAge?: number;
  baskets: InflationBasketWeights;
  equityReturnPct?: number;
  equityVolPct?: number;
  debtReturnPct?: number;
  marginalDebtTaxPct?: number;
  paths?: number;
  seed?: number;
  /** Simulate an early crash in Year 1–2 (classic Sequence-of-Returns shock). */
  earlyCrashShockPct?: number;
}

export interface SorrStressResult {
  years: number;
  weightedInflationPct: number;
  survivalProbabilityPct: number;
  medianEndingCorpusReal: number;
  p10EndingCorpusReal: number;
  suggestedMonthlySwrToday: number;
}

/**
 * 3-Bucket Indian Withdrawal Sequencer (2yr Liquid -> 5yr Debt -> Equity Growth)
 * with post-tax drag (12.5% equity LTCG approximation, slab tax on debt/FD).
 */
export function runRealRupeeSorrStress(input: SorrStressInput): SorrStressResult {
  const targetAge = input.targetAge ?? 90;
  const years = Math.max(5, Math.min(50, Math.round(targetAge - input.currentAge)));
  const weightedInf = computeWeightedIndianInflation(input.baskets);
  const paths = Math.max(100, Math.min(10000, Math.floor(input.paths ?? 1000)));
  const rng = mulberry32(input.seed ?? 2026);

  const eqMean = (input.equityReturnPct ?? 11.5) / 100;
  const eqVol = (input.equityVolPct ?? 17) / 100;
  const debtPostTax = ((input.debtReturnPct ?? 7) / 100) * (1 - (input.marginalDebtTaxPct ?? 20) / 100);
  const annualBaseNeed = Math.max(0, input.monthlyExpenseToday) * 12;
  const crashShock = input.earlyCrashShockPct ?? 0;

  let survived = 0;
  const endingReals: number[] = [];

  for (let p = 0; p < paths; p += 1) {
    // 3 buckets: Liquid (2yr), Debt (5yr), Equity (remainder).
    let liquid = Math.min(input.startingCorpus, annualBaseNeed * 2);
    let debt = Math.min(Math.max(0, input.startingCorpus - liquid), annualBaseNeed * 5);
    let equity = Math.max(0, input.startingCorpus - liquid - debt);
    let alive = true;

    for (let y = 0; y < years; y += 1) {
      const need = annualBaseNeed * (1 + weightedInf) ** y;
      // Market returns
      const shock = y === 0 && crashShock < 0 ? crashShock / 100 : 0;
      const eqRet = Math.max(-0.55, eqMean + eqVol * sampleNormal(rng) + shock);
      liquid *= 1 + 0.045;
      debt *= 1 + debtPostTax;
      equity *= 1 + eqRet;

      // Draw from liquid -> debt -> equity (with 12.5% LTCG approximation on equity withdrawal).
      let rem = need;
      const fromLiq = Math.min(liquid, rem);
      liquid -= fromLiq;
      rem -= fromLiq;
      if (rem > 0) {
        const fromDebt = Math.min(debt, rem);
        debt -= fromDebt;
        rem -= fromDebt;
      }
      if (rem > 0) {
        const grossNeeded = rem / (1 - 0.125 * 0.5); // assumes 50% cost-basis gain fraction
        const fromEq = Math.min(equity, grossNeeded);
        equity -= fromEq;
        rem -= fromEq * (1 - 0.125 * 0.5);
      }

      if (rem > 1 || liquid + debt + equity <= 0) {
        alive = false;
        break;
      }

      // Refill liquid bucket only in non-negative equity years (SORR protection!).
      if (eqRet > 0 && liquid < annualBaseNeed * 2 && equity > 0) {
        const refill = Math.min(equity * 0.15, annualBaseNeed * 2 - liquid);
        equity -= refill;
        liquid += refill * 0.94;
      }
    }

    if (alive) survived += 1;
    const totalNominal = Math.max(0, liquid + debt + equity);
    endingReals.push(totalNominal / (1 + weightedInf) ** years);
  }

  endingReals.sort((a, b) => a - b);
  const survivalProbabilityPct = Math.round((survived / paths) * 1000) / 10;
  const p10 = endingReals[Math.floor(paths * 0.1)] ?? 0;
  const p50 = endingReals[Math.floor(paths * 0.5)] ?? 0;

  // Indicative monthly SWR scaled conservatively from survival probability.
  const annualSwrRate = survivalProbabilityPct >= 90 ? 0.036 : survivalProbabilityPct >= 75 ? 0.031 : 0.025;
  return {
    years,
    weightedInflationPct: Math.round(weightedInf * 10000) / 100,
    survivalProbabilityPct,
    medianEndingCorpusReal: Math.round(p50),
    p10EndingCorpusReal: Math.round(p10),
    suggestedMonthlySwrToday: Math.round((input.startingCorpus * annualSwrRate) / 12),
  };
}
