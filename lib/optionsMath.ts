export interface OptionLeg {
  type: 'call' | 'put';
  action: 'buy' | 'sell';
  strike: number;
  premium: number;
  quantity?: number;
}

export interface OptionsAnalysis {
  payoffSeries: { price: number; pnl: number }[];
  maxProfit: number | 'Unlimited';
  maxLoss: number | 'Unlimited';
  breakevens: number[];
}

function legPayoffAt(leg: OptionLeg, price: number): number {
  const qty = leg.quantity ?? 1;
  const intrinsic = leg.type === 'call' ? Math.max(0, price - leg.strike) : Math.max(0, leg.strike - price);
  const direction = leg.action === 'buy' ? 1 : -1;
  return direction * (intrinsic - leg.premium) * qty;
}

/**
 * Exact multi-leg payoff at expiration, max profit/loss (detecting unlimited
 * upside on net-long calls and unlimited loss on net-short calls), and
 * interpolated breakeven prices.
 */
export function analyzeOptionsStrategy(
  legs: OptionLeg[],
  spot: number,
  opts: { chargesTotal?: number } = {}
): OptionsAnalysis {
  const validLegs = (legs ?? []).filter(
    (l) =>
      l &&
      (l.type === 'call' || l.type === 'put') &&
      (l.action === 'buy' || l.action === 'sell') &&
      Number.isFinite(l.strike) &&
      Number.isFinite(l.premium)
  );
  const charges = Number.isFinite(opts.chargesTotal) ? (opts.chargesTotal as number) : 0;

  if (validLegs.length === 0) {
    return { payoffSeries: [], maxProfit: 0, maxLoss: 0, breakevens: [] };
  }

  const payoffAt = (price: number): number => {
    const raw = validLegs.reduce((sum, leg) => sum + legPayoffAt(leg, price), 0);
    return Math.round((raw - charges) * 100) / 100;
  };

  const strikes = validLegs.map((l) => l.strike);
  const spotRef = Number.isFinite(spot) && spot > 0 ? spot : strikes[0];
  const minStrike = Math.min(...strikes, spotRef);
  const maxStrike = Math.max(...strikes, spotRef);
  const lo = Math.max(0, Math.min(minStrike, spotRef) * 0.5);
  const hi = Math.max(maxStrike, spotRef) * 1.5;

  const steps = 240;
  const step = (hi - lo) / steps;
  const payoffSeries: { price: number; pnl: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const price = Math.round((lo + step * i) * 100) / 100;
    payoffSeries.push({ price, pnl: payoffAt(price) });
  }

  // Asymptotic call slope determines unlimited profit/loss.
  const netCallQty = validLegs
    .filter((l) => l.type === 'call')
    .reduce((sum, l) => sum + (l.action === 'buy' ? 1 : -1) * (l.quantity ?? 1), 0);

  const values = payoffSeries.map((p) => p.pnl);
  // Ensure boundary extremes are considered.
  values.push(payoffAt(0));
  let maxProfit: number | 'Unlimited' = Math.max(...values);
  let maxLoss: number | 'Unlimited' = Math.min(...values);
  if (netCallQty > 0) maxProfit = 'Unlimited';
  if (netCallQty < 0) maxLoss = 'Unlimited';

  // Breakevens: interpolate where the payoff crosses zero.
  const breakevens: number[] = [];
  const first = payoffAt(lo);
  if (Math.abs(first) < 0.005) breakevens.push(lo);
  for (let i = 1; i < payoffSeries.length; i++) {
    const a = payoffSeries[i - 1];
    const b = payoffSeries[i];
    if (Math.abs(b.pnl) < 0.005 && (breakevens.length === 0 || Math.abs(breakevens[breakevens.length - 1] - b.price) > 0.05)) {
      breakevens.push(b.price);
      continue;
    }
    if ((a.pnl < 0 && b.pnl > 0) || (a.pnl > 0 && b.pnl < 0)) {
      const root = a.price + ((0 - a.pnl) / (b.pnl - a.pnl)) * (b.price - a.price);
      breakevens.push(Math.round(root * 100) / 100);
    }
  }
  // Deduplicate near-identical roots.
  const deduped = breakevens.filter((v, i) => i === 0 || Math.abs(v - breakevens[i - 1]) > 0.25);

  return {
    payoffSeries,
    maxProfit: typeof maxProfit === 'number' ? Math.round(maxProfit * 100) / 100 : 'Unlimited',
    maxLoss: typeof maxLoss === 'number' ? Math.round(maxLoss * 100) / 100 : 'Unlimited',
    breakevens: deduped,
  };
}

/* ------------------------------------------------------------------ */
/* v2: Black-Scholes-Merton Greeks, IV Solver, T+0 Curves, POP, Margin */
/* ------------------------------------------------------------------ */

export const NSE_INDEX_LOT_SIZES: Record<string, number> = {
  NIFTY: 75,
  BANKNIFTY: 30,
  FINNIFTY: 65,
  MIDCPNIFTY: 120,
};

export interface BsmGreeks {
  price: number;
  delta: number;
  gamma: number;
  thetaDaily: number;
  vegaPerPct: number;
}

export interface OptionLegV2 extends OptionLeg {
  ivPct?: number; // e.g. 14 for 14%
}

export interface OptionsAnalysisV2 extends OptionsAnalysis {
  t0Series: { price: number; pnl: number }[];
  midSeries: { price: number; pnl: number }[];
  greeks: {
    delta: number;
    gamma: number;
    thetaDaily: number;
    vegaPerPct: number;
  };
  probabilityOfProfitPct: number;
  indicativeMarginInr: number;
  lotSize: number;
  disclaimer: string;
}

/** Standard normal PDF φ(x). */
export function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

/** Standard normal CDF Φ(x) via Abramowitz & Stegun 7.1.26 (max error < 7.5e-8). */
export function normCdf(x: number): number {
  if (!Number.isFinite(x)) return x > 0 ? 1 : 0;
  const sign = x < 0 ? -1 : 1;
  const z = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + 0.3275911 * z);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf = 1 - (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) * Math.exp(-z * z);
  return 0.5 * (1 + sign * erf);
}

/**
 * Numerically stable Black-Scholes-Merton pricing & Greeks.
 * Clamps T >= 1/(365*1440) and sigma >= 0.005 so DTE=0 / vol=0 never yield NaN/Infinity.
 */
export function priceOptionBSM(params: {
  type: 'call' | 'put';
  spot: number;
  strike: number;
  dteDays: number;
  volAnnual: number;
  riskFreeRate?: number;
  dividendYield?: number;
}): BsmGreeks {
  const S = Math.max(1e-6, Number.isFinite(params.spot) ? params.spot : 1e-6);
  const K = Math.max(1e-6, Number.isFinite(params.strike) ? params.strike : 1e-6);
  const r = Number.isFinite(params.riskFreeRate) ? (params.riskFreeRate as number) : 0.068;
  const q = Number.isFinite(params.dividendYield) ? (params.dividendYield as number) : 0.012;

  const isExpiredOrZeroVol = params.dteDays <= 0 || params.volAnnual <= 0;
  if (isExpiredOrZeroVol) {
    const intrinsic = params.type === 'call' ? Math.max(0, S - K) : Math.max(0, K - S);
    const itm = params.type === 'call' ? S > K : K > S;
    return {
      price: roundOpt(intrinsic, 4),
      delta: itm ? (params.type === 'call' ? 1 : -1) : 0,
      gamma: 0,
      thetaDaily: 0,
      vegaPerPct: 0,
    };
  }

  const T = Math.max(1 / (365 * 1440), params.dteDays / 365);
  const sigma = Math.max(0.005, Math.min(5.0, params.volAnnual));
  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r - q + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const discR = Math.exp(-r * T);
  const discQ = Math.exp(-q * T);
  const pdfD1 = normPdf(d1);

  if (params.type === 'call') {
    const price = S * discQ * normCdf(d1) - K * discR * normCdf(d2);
    const delta = discQ * normCdf(d1);
    const gamma = (discQ * pdfD1) / (S * sigma * sqrtT);
    const thetaDaily =
      (-(S * discQ * pdfD1 * sigma) / (2 * sqrtT) - r * K * discR * normCdf(d2) + q * S * discQ * normCdf(d1)) /
      365;
    const vegaPerPct = (S * discQ * pdfD1 * sqrtT) / 100;
    return {
      price: roundOpt(Math.max(0, price), 4),
      delta: roundOpt(delta, 4),
      gamma: roundOpt(gamma, 6),
      thetaDaily: roundOpt(thetaDaily, 4),
      vegaPerPct: roundOpt(vegaPerPct, 4),
    };
  }

  const price = K * discR * normCdf(-d2) - S * discQ * normCdf(-d1);
  const delta = discQ * (normCdf(d1) - 1);
  const gamma = (discQ * pdfD1) / (S * sigma * sqrtT);
  const thetaDaily =
    (-(S * discQ * pdfD1 * sigma) / (2 * sqrtT) + r * K * discR * normCdf(-d2) - q * S * discQ * normCdf(-d1)) /
    365;
  const vegaPerPct = (S * discQ * pdfD1 * sqrtT) / 100;
  return {
    price: roundOpt(Math.max(0, price), 4),
    delta: roundOpt(delta, 4),
    gamma: roundOpt(gamma, 6),
    thetaDaily: roundOpt(thetaDaily, 4),
    vegaPerPct: roundOpt(vegaPerPct, 4),
  };
}

function roundOpt(v: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round((v + Number.EPSILON) * f) / f;
}

/**
 * Newton-Raphson implied volatility solver with bisection fallback on [0.005, 5.0].
 * Returns null if marketPrice violates no-arbitrage intrinsic bounds.
 */
export function impliedVolatilityNewton(params: {
  type: 'call' | 'put';
  spot: number;
  strike: number;
  dteDays: number;
  marketPrice: number;
  riskFreeRate?: number;
  dividendYield?: number;
}): number | null {
  const { type, spot, strike, dteDays, marketPrice } = params;
  const r = params.riskFreeRate ?? 0.068;
  const q = params.dividendYield ?? 0.012;
  if (spot <= 0 || strike <= 0 || dteDays <= 0 || marketPrice <= 0) return null;
  const T = dteDays / 365;
  const intrinsic =
    type === 'call'
      ? Math.max(0, spot * Math.exp(-q * T) - strike * Math.exp(-r * T))
      : Math.max(0, strike * Math.exp(-r * T) - spot * Math.exp(-q * T));
  if (marketPrice < intrinsic - 1e-4) return null;

  let sigma = 0.2;
  for (let i = 0; i < 40; i += 1) {
    const res = priceOptionBSM({ type, spot, strike, dteDays, volAnnual: sigma, riskFreeRate: r, dividendYield: q });
    const diff = res.price - marketPrice;
    if (Math.abs(diff) < 1e-4) return roundOpt(sigma, 4);
    const vegaUnit = res.vegaPerPct * 100;
    if (vegaUnit < 1e-6) break;
    const next = sigma - diff / vegaUnit;
    if (next < 0.005 || next > 5.0) break;
    sigma = next;
  }

  // Bisection fallback
  let lo = 0.005;
  let hi = 5.0;
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2;
    const p = priceOptionBSM({ type, spot, strike, dteDays, volAnnual: mid, riskFreeRate: r, dividendYield: q }).price;
    if (Math.abs(p - marketPrice) < 1e-4) return roundOpt(mid, 4);
    if (p > marketPrice) hi = mid;
    else lo = mid;
  }
  return roundOpt((lo + hi) / 2, 4);
}

/**
 * Indicative SPAN-style rough margin estimate (educational only — never broker truth).
 */
export function estimateNseRoughMargin(
  legs: OptionLeg[],
  spot: number,
  lotSize = 1,
  definedMaxLoss?: number | 'Unlimited'
): number {
  const safeLot = Math.max(1, lotSize);
  const netDebit = legs.reduce((sum, l) => {
    const qty = (l.quantity ?? 1) * safeLot;
    return sum + (l.action === 'buy' ? l.premium : -l.premium) * qty;
  }, 0);

  const hasShort = legs.some((l) => l.action === 'sell');
  if (!hasShort) {
    return roundOpt(Math.max(0, netDebit), 2);
  }

  if (typeof definedMaxLoss === 'number' && Number.isFinite(definedMaxLoss) && definedMaxLoss < 0) {
    return roundOpt(Math.abs(definedMaxLoss) * safeLot * 1.15, 2);
  }

  let margin = 0;
  for (const l of legs) {
    if (l.action !== 'sell') continue;
    const qty = (l.quantity ?? 1) * safeLot;
    const otm = l.type === 'call' ? Math.max(0, l.strike - spot) : Math.max(0, spot - l.strike);
    const shortLeg = Math.max(0.14 * spot * qty - otm * qty, 0.06 * spot * qty) + l.premium * qty;
    margin += shortLeg;
  }
  return roundOpt(Math.max(0, margin), 2);
}

/**
 * Full v2 options strategy analyzer with BSM Greeks, T+0 & mid-expiry curves,
 * IV shock support, log-normal Probability of Profit (POP), and indicative NSE margin.
 */
export function analyzeOptionsStrategyV2(
  legs: OptionLegV2[],
  spot: number,
  opts: {
    dteDays?: number;
    baseIvPct?: number;
    ivShockPct?: number;
    riskFreeRate?: number;
    dividendYield?: number;
    lotSize?: number;
    chargesTotal?: number;
  } = {}
): OptionsAnalysisV2 {
  const base = analyzeOptionsStrategy(legs, spot, { chargesTotal: opts.chargesTotal });
  const dte = Math.max(0, opts.dteDays ?? 30);
  const baseIv = Math.max(0.5, opts.baseIvPct ?? 14);
  const ivShock = opts.ivShockPct ?? 0;
  const r = opts.riskFreeRate ?? 0.068;
  const q = opts.dividendYield ?? 0.012;
  const lotSize = Math.max(1, Math.floor(opts.lotSize ?? 1));
  const charges = Number.isFinite(opts.chargesTotal) ? (opts.chargesTotal as number) : 0;

  let delta = 0;
  let gamma = 0;
  let thetaDaily = 0;
  let vegaPerPct = 0;

  for (const leg of legs) {
    const qty = (leg.quantity ?? 1) * lotSize * (leg.action === 'buy' ? 1 : -1);
    const volAnnual = Math.max(0.005, ((leg.ivPct ?? baseIv) + ivShock) / 100);
    const g = priceOptionBSM({ type: leg.type, spot, strike: leg.strike, dteDays: dte, volAnnual, riskFreeRate: r, dividendYield: q });
    delta += g.delta * qty;
    gamma += g.gamma * qty;
    thetaDaily += g.thetaDaily * qty;
    vegaPerPct += g.vegaPerPct * qty;
  }

  const evalCurve = (remainingDte: number) =>
    base.payoffSeries.map((pt) => {
      const pnl = legs.reduce((sum, leg) => {
        const qty = leg.quantity ?? 1;
        const dir = leg.action === 'buy' ? 1 : -1;
        const volAnnual = Math.max(0.005, ((leg.ivPct ?? baseIv) + ivShock) / 100);
        const theo = priceOptionBSM({
          type: leg.type,
          spot: pt.price,
          strike: leg.strike,
          dteDays: remainingDte,
          volAnnual,
          riskFreeRate: r,
          dividendYield: q,
        }).price;
        return sum + dir * (theo - leg.premium) * qty;
      }, 0);
      return { price: pt.price, pnl: roundOpt(pnl - charges, 2) };
    });

  // Log-normal POP integration across intervals partitioned by sorted breakevens.
  let pop = 0;
  const sigmaAnnual = Math.max(0.005, (baseIv + ivShock) / 100);
  const T = Math.max(1 / (365 * 1440), dte / 365);
  const cdfAtPrice = (price: number): number => {
    if (price <= 0) return 0;
    const z = (Math.log(price / Math.max(1e-6, spot)) - (r - q - 0.5 * sigmaAnnual * sigmaAnnual) * T) / (sigmaAnnual * Math.sqrt(T));
    return normCdf(z);
  };
  const expPayoff = (price: number): number =>
    legs.reduce((sum, leg) => sum + legPayoffAt(leg, price), 0) - charges;

  const sortedBe = [...base.breakevens].sort((a, b) => a - b);
  const edges = [0, ...sortedBe, Infinity];
  for (let i = 0; i < edges.length - 1; i += 1) {
    const a = edges[i];
    const b = edges[i + 1];
    const testPrice = b === Infinity ? Math.max(a * 1.25, spot * 2, 100) : (a + b) / 2;
    if (expPayoff(testPrice) > 0) {
      const pLo = a === 0 ? 0 : cdfAtPrice(a);
      const pHi = b === Infinity ? 1 : cdfAtPrice(b);
      pop += Math.max(0, pHi - pLo);
    }
  }

  return {
    ...base,
    t0Series: evalCurve(dte),
    midSeries: evalCurve(dte / 2),
    greeks: {
      delta: roundOpt(delta, 4),
      gamma: roundOpt(gamma, 6),
      thetaDaily: roundOpt(thetaDaily, 2),
      vegaPerPct: roundOpt(vegaPerPct, 2),
    },
    probabilityOfProfitPct: roundOpt(Math.min(100, Math.max(0, pop * 100)), 1),
    indicativeMarginInr: estimateNseRoughMargin(legs, spot, lotSize, base.maxLoss),
    lotSize,
    disclaimer: 'Indicative Margin & BSM Greeks Estimate — Educational only; verify on NSE/Broker SPAN Calculator.',
  };
}
