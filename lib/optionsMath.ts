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
