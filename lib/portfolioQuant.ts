/**
 * Deterministic Portfolio Quant & Direct-Equity vs Mutual-Fund Overlap X-Ray.
 * Pure TypeScript — never fabricates missing price history or returns.
 */

export interface PriceBar {
  date: string; // YYYY-MM-DD
  close: number;
}

export interface HoldingHistorySeries {
  symbol: string;
  weight: number; // fraction summing to ~1
  value: number;
  bars: PriceBar[];
}

export interface PortfolioQuantResult {
  status: 'ok' | 'insufficient_history';
  alignedDays: number;
  insufficientHistorySymbols: string[];
  betaVsNifty: number | null;
  sortinoRatio: number | null;
  annualizedVolatilityPct: number | null;
  var95OneDay: number | null;
  cvar95OneDay: number | null;
  var95TenDaySqrtT: number | null;
  var99OneDay: number | null;
  correlationSymbols: string[];
  correlationMatrix: number[][];
  riskFreeRatePct: number;
}

function round(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function toDailyReturns(bars: PriceBar[]): Map<string, number> {
  const sorted = [...bars]
    .filter((b) => b.date && Number.isFinite(b.close) && b.close > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const out = new Map<string, number>();
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1].close;
    const curr = sorted[i].close;
    if (prev > 0) out.set(sorted[i].date, (curr - prev) / prev);
  }
  return out;
}

function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function variance(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return xs.reduce((sum, x) => sum + (x - m) ** 2, 0) / (xs.length - 1);
}

function covariance(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  const mx = mean(xs);
  const my = mean(ys);
  let sum = 0;
  for (let i = 0; i < n; i += 1) sum += (xs[i] - mx) * (ys[i] - my);
  return sum / (n - 1);
}

function pearson(xs: number[], ys: number[]): number {
  const vx = variance(xs);
  const vy = variance(ys);
  if (vx <= 0 || vy <= 0) return 0;
  return Math.max(-1, Math.min(1, covariance(xs, ys) / Math.sqrt(vx * vy)));
}

function quantile(sortedAsc: number[], q: number): number {
  if (sortedAsc.length === 0) return 0;
  const pos = (sortedAsc.length - 1) * Math.max(0, Math.min(1, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sortedAsc[lo];
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (pos - lo);
}

export function computePortfolioQuant(
  holdings: HoldingHistorySeries[],
  benchmarkBars: PriceBar[],
  opts: { riskFreeRateAnnual?: number; minAlignedDays?: number } = {}
): PortfolioQuantResult {
  const rf = opts.riskFreeRateAnnual ?? 0.065;
  const minDays = opts.minAlignedDays ?? 30;
  const insufficientHistorySymbols: string[] = [];

  const returnSeries = holdings.map((h) => {
    const retMap = toDailyReturns(h.bars);
    if (retMap.size < minDays) insufficientHistorySymbols.push(h.symbol);
    return { ...h, retMap };
  });

  const usable = returnSeries.filter((h) => h.retMap.size >= minDays && h.weight > 0);
  const benchMap = toDailyReturns(benchmarkBars);
  const totalValue = usable.reduce((sum, h) => sum + Math.max(0, h.value), 0);

  if (usable.length === 0 || benchMap.size < minDays || totalValue <= 0) {
    return {
      status: 'insufficient_history',
      alignedDays: 0,
      insufficientHistorySymbols,
      betaVsNifty: null,
      sortinoRatio: null,
      annualizedVolatilityPct: null,
      var95OneDay: null,
      cvar95OneDay: null,
      var95TenDaySqrtT: null,
      var99OneDay: null,
      correlationSymbols: [],
      correlationMatrix: [],
      riskFreeRatePct: round(rf * 100, 2),
    };
  }

  // Inner-join trading dates across usable holdings and benchmark.
  let commonDates = [...benchMap.keys()];
  for (const h of usable) {
    commonDates = commonDates.filter((d) => h.retMap.has(d));
  }
  commonDates.sort();

  if (commonDates.length < minDays) {
    return {
      status: 'insufficient_history',
      alignedDays: commonDates.length,
      insufficientHistorySymbols,
      betaVsNifty: null,
      sortinoRatio: null,
      annualizedVolatilityPct: null,
      var95OneDay: null,
      cvar95OneDay: null,
      var95TenDaySqrtT: null,
      var99OneDay: null,
      correlationSymbols: [],
      correlationMatrix: [],
      riskFreeRatePct: round(rf * 100, 2),
    };
  }

  const totalWeight = usable.reduce((s, h) => s + h.weight, 0);
  const normWeights = usable.map((h) => h.weight / totalWeight);

  const portReturns: number[] = [];
  const benchReturns: number[] = [];
  for (const d of commonDates) {
    let rp = 0;
    for (let i = 0; i < usable.length; i += 1) {
      rp += normWeights[i] * (usable[i].retMap.get(d) ?? 0);
    }
    portReturns.push(rp);
    benchReturns.push(benchMap.get(d) ?? 0);
  }

  const benchVar = variance(benchReturns);
  const betaVsNifty = benchVar > 0 ? round(covariance(portReturns, benchReturns) / benchVar, 3) : null;

  const dailyMean = mean(portReturns);
  const dailyStd = Math.sqrt(variance(portReturns));
  const dailyRf = rf / 252;
  const downsideSq = portReturns.map((r) => {
    const diff = Math.min(0, r - dailyRf);
    return diff * diff;
  });
  const downsideDev = Math.sqrt(mean(downsideSq)) * Math.sqrt(252);
  const sortinoRatio =
    downsideDev > 0 ? round((dailyMean * 252 - rf) / downsideDev, 3) : null;

  const sorted = [...portReturns].sort((a, b) => a - b);
  const q05 = quantile(sorted, 0.05);
  const q01 = quantile(sorted, 0.01);
  const tail95 = sorted.filter((r) => r <= q05);
  const var95OneDay = round(Math.max(0, -q05) * totalValue, 2);
  const cvar95OneDay = round(Math.max(0, -mean(tail95.length ? tail95 : [q05])) * totalValue, 2);
  const var95TenDaySqrtT = round(var95OneDay * Math.sqrt(10), 2);
  const var99OneDay = round(Math.max(0, -q01) * totalValue, 2);

  // Pairwise correlation matrix capped to top 15 holdings by weight.
  const top = [...usable].sort((a, b) => b.weight - a.weight).slice(0, 15);
  const alignedCols = top.map((h) => commonDates.map((d) => h.retMap.get(d) ?? 0));
  const correlationMatrix = top.map((_, i) =>
    top.map((__, j) => (i === j ? 1 : round(pearson(alignedCols[i], alignedCols[j]), 3)))
  );

  return {
    status: 'ok',
    alignedDays: commonDates.length,
    insufficientHistorySymbols,
    betaVsNifty,
    sortinoRatio,
    annualizedVolatilityPct: round(dailyStd * Math.sqrt(252) * 100, 2),
    var95OneDay,
    cvar95OneDay,
    var95TenDaySqrtT,
    var99OneDay,
    correlationSymbols: top.map((h) => h.symbol),
    correlationMatrix,
    riskFreeRatePct: round(rf * 100, 2),
  };
}

export interface DirectEquityHolding {
  symbol: string;
  value: number;
}

export interface MutualFundHoldingDisclosure {
  schemeCode: string;
  schemeName: string;
  value: number;
  terPct: number;
  benchmarkTerPct?: number;
  asOfMonth: string;
  topHoldings: Array<{ symbol: string; weightPct: number }>;
}

export interface OverlapExposureItem {
  symbol: string;
  directWeightPct: number;
  mfLookThroughWeightPct: number;
  effectiveWeightPct: number;
  sources: string[];
  concentrated: boolean;
}

export interface OverlapXRayResult {
  totalPortfolioValue: number;
  exposures: OverlapExposureItem[];
  concentratedAlerts: OverlapExposureItem[];
  estimatedAnnualTerDragInr: number;
}

/**
 * Look-through overlap detector between direct stocks and cached MF top-10 holdings.
 * Flags effective single-stock exposure > 15% and quantifies annual TER fee drag.
 */
export function computeOverlapXRay(
  directStocks: DirectEquityHolding[],
  funds: MutualFundHoldingDisclosure[],
  concentrationThresholdPct = 15
): OverlapXRayResult {
  const totalValue =
    directStocks.reduce((s, d) => s + Math.max(0, d.value), 0) +
    funds.reduce((s, f) => s + Math.max(0, f.value), 0);
  if (totalValue <= 0) {
    return {
      totalPortfolioValue: 0,
      exposures: [],
      concentratedAlerts: [],
      estimatedAnnualTerDragInr: 0,
    };
  }

  const normalize = (sym: string) => sym.trim().toUpperCase().replace(/\.(NS|BO)$/i, '');
  const map = new Map<
    string,
    { directVal: number; mfVal: number; sources: Set<string> }
  >();

  for (const s of directStocks) {
    const key = normalize(s.symbol);
    const entry = map.get(key) ?? { directVal: 0, mfVal: 0, sources: new Set<string>() };
    entry.directVal += Math.max(0, s.value);
    entry.sources.add('Direct Equity');
    map.set(key, entry);
  }

  let estimatedAnnualTerDragInr = 0;
  for (const f of funds) {
    const benchTer = f.benchmarkTerPct ?? 0.2;
    estimatedAnnualTerDragInr += Math.max(0, f.value) * Math.max(0, (f.terPct - benchTer) / 100);
    for (const h of f.topHoldings) {
      const key = normalize(h.symbol);
      const entry = map.get(key) ?? { directVal: 0, mfVal: 0, sources: new Set<string>() };
      entry.mfVal += Math.max(0, f.value) * (Math.max(0, h.weightPct) / 100);
      entry.sources.add(f.schemeName);
      map.set(key, entry);
    }
  }

  const exposures: OverlapExposureItem[] = [...map.entries()]
    .map(([symbol, entry]) => {
      const directWeightPct = round((entry.directVal / totalValue) * 100, 2);
      const mfLookThroughWeightPct = round((entry.mfVal / totalValue) * 100, 2);
      const effectiveWeightPct = round(directWeightPct + mfLookThroughWeightPct, 2);
      return {
        symbol,
        directWeightPct,
        mfLookThroughWeightPct,
        effectiveWeightPct,
        sources: [...entry.sources],
        concentrated: effectiveWeightPct > concentrationThresholdPct,
      };
    })
    .sort((a, b) => b.effectiveWeightPct - a.effectiveWeightPct);

  return {
    totalPortfolioValue: round(totalValue, 2),
    exposures,
    concentratedAlerts: exposures.filter((e) => e.concentrated),
    estimatedAnnualTerDragInr: round(estimatedAnnualTerDragInr, 2),
  };
}
