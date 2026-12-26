/**
 * Privacy-safe "Money Pulse Wrapped" metrics builder.
 * Discrete-mode first: exposes ratios, percentages, streaks, and badges by default
 * so users can celebrate financial discipline without exposing absolute ₹ net worth.
 */

export interface WrappedMetricsInput {
  savingsRatePct: number;
  savingsStreakMonths: number;
  healthScoreTotal: number;
  paperWinRatePct: number | null;
  paperExpectancy: number | null;
  directVsRegularFeeSavedPct: number;
  taxRegimeSavedPct: number;
}

export interface WrappedCardData {
  tier: 'Discipline Master' | 'Steady Builder' | 'Momentum Rising' | 'Getting Started';
  savingsRateLabel: string;
  streakLabel: string;
  healthScoreLabel: string;
  paperBadge: string | null;
  feeEfficiencyLabel: string;
  taxEfficiencyLabel: string;
  discreteModeDefault: true;
}

export function buildWrappedCardMetrics(input: WrappedMetricsInput): WrappedCardData {
  const score = Math.max(0, Math.min(100, Math.round(input.healthScoreTotal)));
  const sr = Math.max(0, Math.min(100, Math.round(input.savingsRatePct)));
  const tier: WrappedCardData['tier'] =
    score >= 82
      ? 'Discipline Master'
      : score >= 65
        ? 'Steady Builder'
        : score >= 45
          ? 'Momentum Rising'
          : 'Getting Started';

  const paperBadge =
    input.paperWinRatePct !== null && input.paperExpectancy !== null
      ? `${Math.round(input.paperWinRatePct)}% paper win rate · ${input.paperExpectancy >= 0 ? 'Positive' : 'Developing'} expectancy`
      : null;

  return {
    tier,
    savingsRateLabel: `${sr}% savings rate`,
    streakLabel: `${Math.max(0, Math.floor(input.savingsStreakMonths))}-month streak`,
    healthScoreLabel: `${score}/100 health score`,
    paperBadge,
    feeEfficiencyLabel: `${Math.max(0, input.directVsRegularFeeSavedPct).toFixed(2)}% annual fee drag avoided`,
    taxEfficiencyLabel: `${Math.max(0, input.taxRegimeSavedPct).toFixed(1)}% tax saved via regime check`,
    discreteModeDefault: true,
  };
}
