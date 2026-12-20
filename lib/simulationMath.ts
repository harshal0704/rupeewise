export interface BacktestMetrics {
  totalReturnPct: number;
  cagrPct: number;
  annualizedSharpe: number;
  maxDrawdownPct: number;
}

/**
 * Portfolio analytics from an equity curve sampled once per trading day.
 */
export function computeBacktestMetrics(
  equityCurve: number[],
  riskFreeRateAnnual = 0.065,
  periodsPerYear = 252
): BacktestMetrics {
  const curve = (equityCurve ?? []).filter((v) => Number.isFinite(v));
  if (curve.length < 2 || curve[0] <= 0) {
    return { totalReturnPct: 0, cagrPct: 0, annualizedSharpe: 0, maxDrawdownPct: 0 };
  }

  const first = curve[0];
  const last = curve[curve.length - 1];
  const totalReturnPct = ((last - first) / first) * 100;

  const periods = curve.length - 1;
  const years = Math.max(periods / periodsPerYear, 1 / periodsPerYear);
  const cagrPct = last > 0 ? (Math.pow(last / first, 1 / years) - 1) * 100 : -100;

  const returns: number[] = [];
  for (let i = 1; i < curve.length; i++) {
    if (curve[i - 1] > 0) returns.push((curve[i] - curve[i - 1]) / curve[i - 1]);
  }

  let annualizedSharpe = 0;
  if (returns.length > 1) {
    const mean = returns.reduce((s, r) => s + r, 0) / returns.length;
    const variance = returns.reduce((s, r) => s + (r - mean) * (r - mean), 0) / (returns.length - 1);
    const std = Math.sqrt(variance);
    if (std > 1e-12) {
      annualizedSharpe = ((mean * periodsPerYear - riskFreeRateAnnual) / (std * Math.sqrt(periodsPerYear)));
    }
  }

  let peak = curve[0];
  let maxDrawdownPct = 0;
  for (const v of curve) {
    if (v > peak) peak = v;
    if (peak > 0) {
      const dd = ((peak - v) / peak) * 100;
      if (dd > maxDrawdownPct) maxDrawdownPct = dd;
    }
  }

  return {
    totalReturnPct,
    cagrPct,
    annualizedSharpe,
    maxDrawdownPct,
  };
}

export interface MonteCarloParams {
  startValue: number;
  driftAnnual: number;
  volAnnual: number;
  years: number;
  paths?: number;
  seed?: number;
}

export interface MonteCarloResult {
  p10: number[];
  p50: number[];
  p90: number[];
  medianFinal: number;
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

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (base + 1 < sorted.length) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

/**
 * Seeded geometric-Brownian-motion Monte Carlo over monthly steps.
 * Uses Box-Muller with u1 clamped to >= 1e-12 and log-space returns so
 * portfolio values can never go negative.
 */
export function runMonteCarlo(params: MonteCarloParams): MonteCarloResult {
  const startValue = Number.isFinite(params.startValue) && params.startValue > 0 ? params.startValue : 0;
  const years = Math.max(0, Math.min(50, Math.floor(params.years ?? 0)));
  const months = years * 12;
  const pathCount = Math.max(1, Math.min(20000, Math.floor(params.paths ?? 1000)));
  const driftAnnual = Number.isFinite(params.driftAnnual) ? params.driftAnnual : 0;
  const volAnnual = Math.max(0, Number.isFinite(params.volAnnual) ? params.volAnnual : 0);
  const seed = Number.isFinite(params.seed) ? (params.seed as number) : 12345;
  const rng = mulberry32(seed);

  const dt = 1 / 12;
  const driftMonthly = (driftAnnual - 0.5 * volAnnual * volAnnual) * dt;
  const sigmaMonthly = volAnnual * Math.sqrt(dt);

  // matrix[step][path]
  const stepValues: number[][] = Array.from({ length: months + 1 }, () => new Array<number>(pathCount));
  for (let p = 0; p < pathCount; p++) stepValues[0][p] = startValue;

  for (let step = 1; step <= months; step++) {
    for (let p = 0; p < pathCount; p++) {
      const u1 = Math.max(rng(), 1e-12);
      const u2 = rng();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      const prev = stepValues[step - 1][p];
      const next = prev * Math.exp(driftMonthly + sigmaMonthly * z);
      stepValues[step][p] = Number.isFinite(next) ? next : prev;
    }
  }

  const p10: number[] = [];
  const p50: number[] = [];
  const p90: number[] = [];
  for (let step = 0; step <= months; step++) {
    const sorted = [...stepValues[step]].sort((a, b) => a - b);
    p10.push(Math.round(quantile(sorted, 0.1)));
    p50.push(Math.round(quantile(sorted, 0.5)));
    p90.push(Math.round(quantile(sorted, 0.9)));
  }

  return {
    p10,
    p50,
    p90,
    medianFinal: p50[p50.length - 1] ?? Math.round(startValue),
  };
}
