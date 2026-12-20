export interface Cashflow {
  amount: number;
  date: Date;
}

/**
 * XIRR via Newton-Raphson with a bisection fallback.
 * Cashflows must contain at least one negative (investment) and one positive (return).
 */
export function computeXIRR(cashflows: Cashflow[]): number | null {
  if (!Array.isArray(cashflows) || cashflows.length < 2) return null;
  const flows = cashflows
    .filter((c) => Number.isFinite(c.amount) && c.date instanceof Date && !Number.isNaN(c.date.getTime()))
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  if (flows.length < 2) return null;
  const hasNeg = flows.some((f) => f.amount < 0);
  const hasPos = flows.some((f) => f.amount > 0);
  if (!hasNeg || !hasPos) return null;

  const t0 = flows[0].date.getTime();
  const years = flows.map((f) => (f.date.getTime() - t0) / (365.25 * 24 * 60 * 60 * 1000));

  const npv = (rate: number): number => {
    let total = 0;
    for (let i = 0; i < flows.length; i++) {
      const denom = Math.pow(1 + rate, years[i]);
      if (!Number.isFinite(denom) || denom <= 0) return Number.NaN;
      total += flows[i].amount / denom;
    }
    return total;
  };

  const dnpv = (rate: number): number => {
    let total = 0;
    for (let i = 0; i < flows.length; i++) {
      if (years[i] === 0) continue;
      total += (-years[i] * flows[i].amount) / Math.pow(1 + rate, years[i] + 1);
    }
    return total;
  };

  // Newton-Raphson
  let rate = 0.1;
  for (let iter = 0; iter < 100; iter++) {
    const value = npv(rate);
    if (!Number.isFinite(value)) break;
    if (Math.abs(value) < 1e-7) return rate;
    const derivative = dnpv(rate);
    if (!Number.isFinite(derivative) || Math.abs(derivative) < 1e-12) break;
    const next = rate - value / derivative;
    if (!Number.isFinite(next) || next <= -0.9999) break;
    if (Math.abs(next - rate) < 1e-9) return next;
    rate = next;
  }

  // Bisection fallback
  let lo = -0.9999;
  let hi = 10;
  let fLo = npv(lo);
  let fHi = npv(hi);
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi) || fLo * fHi > 0) {
    // Expand upper bound once
    hi = 100;
    fHi = npv(hi);
    if (!Number.isFinite(fHi) || fLo * fHi > 0) return null;
  }
  for (let iter = 0; iter < 200; iter++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (!Number.isFinite(fMid)) return null;
    if (Math.abs(fMid) < 1e-7) return mid;
    if (fLo * fMid < 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return (lo + hi) / 2;
}

export interface HoldingMetrics {
  investedValue: number;
  currentValue: number | null;
  pnl: number | null;
  pnlPct: number | null;
}

export function computeHoldingMetrics(h: {
  quantity: number;
  avgPrice: number;
  currentPrice: number | null;
}): HoldingMetrics {
  const quantity = Number.isFinite(h.quantity) ? h.quantity : 0;
  const avgPrice = Number.isFinite(h.avgPrice) ? h.avgPrice : 0;
  const investedValue = quantity * avgPrice;
  if (h.currentPrice === null || h.currentPrice === undefined || !Number.isFinite(h.currentPrice)) {
    return { investedValue, currentValue: null, pnl: null, pnlPct: null };
  }
  const currentValue = quantity * h.currentPrice;
  const pnl = currentValue - investedValue;
  const pnlPct = investedValue > 0 ? (pnl / investedValue) * 100 : 0;
  return {
    investedValue: Math.round(investedValue * 100) / 100,
    currentValue: Math.round(currentValue * 100) / 100,
    pnl: Math.round(pnl * 100) / 100,
    pnlPct: Math.round(pnlPct * 100) / 100,
  };
}

export interface ConcentrationHolding {
  symbol: string;
  name?: string;
  sector?: string | null;
  currentValue: number | null;
  targetAllocationPct?: number | null;
}

export interface ConcentrationAnalysis {
  sectorWeights: { sector: string; pct: number }[];
  warnings: string[];
  rebalanceHints: { symbol: string; currentPct: number; targetPct: number; deltaInr: number }[];
}

export function analyzePortfolioConcentration(holdings: ConcentrationHolding[]): ConcentrationAnalysis {
  const active = (holdings ?? []).filter((h) => h && Number.isFinite(h.currentValue ?? 0) && (h.currentValue ?? 0) > 0) as {
    symbol: string;
    name?: string;
    sector?: string | null;
    currentValue: number;
    targetAllocationPct?: number | null;
  }[];
  const total = active.reduce((sum, h) => sum + h.currentValue, 0);
  if (total <= 0) return { sectorWeights: [], warnings: [], rebalanceHints: [] };

  const sectorMap = new Map<string, number>();
  for (const h of active) {
    const sector = (h.sector && h.sector.trim()) || 'Other';
    sectorMap.set(sector, (sectorMap.get(sector) ?? 0) + h.currentValue);
  }
  const sectorWeights = [...sectorMap.entries()]
    .map(([sector, value]) => ({ sector, pct: Math.round((value / total) * 10000) / 100 }))
    .sort((a, b) => b.pct - a.pct);

  const warnings: string[] = [];
  const rebalanceHints: ConcentrationAnalysis['rebalanceHints'] = [];

  for (const h of active) {
    const currentPct = (h.currentValue / total) * 100;
    if (currentPct > 35) {
      warnings.push(
        `${h.symbol} is ${currentPct.toFixed(1)}% of your portfolio — single-holding concentration risk`
      );
    }
    if (typeof h.targetAllocationPct === 'number' && Number.isFinite(h.targetAllocationPct)) {
      rebalanceHints.push({
        symbol: h.symbol,
        currentPct: Math.round(currentPct * 100) / 100,
        targetPct: h.targetAllocationPct,
        deltaInr: Math.round(((h.targetAllocationPct - currentPct) / 100) * total),
      });
    }
  }

  for (const s of sectorWeights) {
    if (s.pct > 40) {
      warnings.push(`${s.sector} sector is ${s.pct.toFixed(1)}% of your portfolio — consider diversifying`);
    }
  }

  return { sectorWeights, warnings, rebalanceHints };
}

export interface TradeForExpectancy {
  direction: 'long' | 'short' | 'buy' | 'sell';
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  fees?: number;
}

export interface TradeExpectancy {
  winRate: number;
  avgWin: number;
  avgLoss: number;
  expectancy: number;
  totalPnl: number;
}

/**
 * Realized trade statistics including BOTH long and short positions.
 * expectancy = P(win) * avgWin − P(loss) * avgLoss.
 */
export function computeTradeExpectancy(trades: TradeForExpectancy[]): TradeExpectancy {
  const list = Array.isArray(trades) ? trades : [];
  if (list.length === 0) {
    return { winRate: 0, avgWin: 0, avgLoss: 0, expectancy: 0, totalPnl: 0 };
  }

  const pnls = list.map((t) => {
    const qty = Number.isFinite(t.quantity) ? t.quantity : 0;
    const entry = Number.isFinite(t.entryPrice) ? t.entryPrice : 0;
    const exit = Number.isFinite(t.exitPrice) ? t.exitPrice : 0;
    const fees = Number.isFinite(t.fees) ? (t.fees as number) : 0;
    const isShort = t.direction === 'short' || t.direction === 'sell';
    const gross = isShort ? (entry - exit) * qty : (exit - entry) * qty;
    return gross - fees;
  });

  const wins = pnls.filter((p) => p > 0);
  const losses = pnls.filter((p) => p < 0);
  const totalPnl = pnls.reduce((s, p) => s + p, 0);
  const winRate = wins.length / pnls.length;
  const lossRate = losses.length / pnls.length;
  const avgWin = wins.length > 0 ? wins.reduce((s, p) => s + p, 0) / wins.length : 0;
  const avgLoss = losses.length > 0 ? Math.abs(losses.reduce((s, p) => s + p, 0)) / losses.length : 0;
  const expectancy = winRate * avgWin - lossRate * avgLoss;

  return {
    winRate: Math.round(winRate * 10000) / 10000,
    avgWin: Math.round(avgWin * 100) / 100,
    avgLoss: Math.round(avgLoss * 100) / 100,
    expectancy: Math.round(expectancy * 100) / 100,
    totalPnl: Math.round(totalPnl * 100) / 100,
  };
}
