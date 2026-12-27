import React, { Suspense, lazy, useMemo, useState } from 'react';
const GreeksDashboard = lazy(() => import('./options/GreeksDashboard'));
import { Plus, Trash2, Zap } from 'lucide-react';
import { analyzeOptionsStrategy, type OptionLeg } from '../lib/optionsMath';
import { AmountText } from './ui/AmountText';
import { PageHeader } from './ui/PageHeader';

type LegRow = {
  type: 'call' | 'put';
  action: 'buy' | 'sell';
  strike: string;
  premium: string;
  quantity: string;
};

const inputClass =
  'w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-sm text-text-main outline-none focus:border-primary';

function normCdf(x: number): number {
  // Abramowitz & Stegun approximation of the standard normal CDF.
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const prob =
    d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - prob : prob;
}

function bsGreeks(type: 'call' | 'put', S: number, K: number, T: number, r: number, sigma: number) {
  if (S <= 0 || K <= 0 || T <= 0 || sigma <= 0) return { delta: 0, theta: 0 };
  const d1 = (Math.log(S / K) + (r + (sigma * sigma) / 2) * T) / (sigma * Math.sqrt(T));
  const d2 = d1 - sigma * Math.sqrt(T);
  const pdf = Math.exp((-d1 * d1) / 2) / Math.sqrt(2 * Math.PI);
  if (type === 'call') {
    return {
      delta: normCdf(d1),
      theta: (-(S * pdf * sigma) / (2 * Math.sqrt(T)) - r * K * Math.exp(-r * T) * normCdf(d2)) / 365,
    };
  }
  return {
    delta: normCdf(d1) - 1,
    theta: (-(S * pdf * sigma) / (2 * Math.sqrt(T)) + r * K * Math.exp(-r * T) * normCdf(-d2)) / 365,
  };
}

const OptionsSimulator: React.FC = () => {
  const [spot, setSpot] = useState('100');
  const [includeCharges, setIncludeCharges] = useState(true);
  const [legs, setLegs] = useState<LegRow[]>([
    { type: 'call', action: 'buy', strike: '100', premium: '8', quantity: '1' },
    { type: 'put', action: 'buy', strike: '100', premium: '10', quantity: '1' },
  ]);

  const parseLegs = (rows: LegRow[]): OptionLeg[] =>
    rows
      .map((row) => ({
        type: row.type,
        action: row.action,
        strike: Number(row.strike),
        premium: Number(row.premium),
        quantity: Number(row.quantity) || 1,
      }))
      .filter(
        (leg) =>
          Number.isFinite(leg.strike) && leg.strike > 0 && Number.isFinite(leg.premium) && leg.premium >= 0
      );

  const numericLegs = parseLegs(legs);
  const spotValue = Number(spot) || 0;

  const charges = useMemo(() => {
    if (!includeCharges) return 0;
    let gross = 0;
    for (const leg of numericLegs) {
      const qty = leg.quantity ?? 1;
      const premiumValue = leg.premium * qty * 75; // lot size proxy 75
      const brokerage = 20 * qty;
      const stt = leg.action === 'sell' ? premiumValue * 0.001 : 0;
      const exchange = premiumValue * 0.0005;
      const gst = (brokerage + exchange) * 0.18;
      gross += brokerage + stt + exchange + gst;
    }
    return Math.round(gross * 100) / 100;
  }, [numericLegs, includeCharges]);

  const analysis = useMemo(
    () => analyzeOptionsStrategy(numericLegs, spotValue, { chargesTotal: charges }),
    [numericLegs, spotValue, charges]
  );

  const greeks = useMemo(() => {
    const T = 30 / 365;
    const r = 0.065;
    const sigma = 0.25;
    let delta = 0;
    let theta = 0;
    for (const leg of numericLegs) {
      const qty = (leg.quantity ?? 1) * (leg.action === 'buy' ? 1 : -1);
      if (leg.strike <= 0) {
        // Synthetic underlying leg (strike 0) behaves like 1.0 delta.
        delta += qty;
        continue;
      }
      const g = bsGreeks(leg.type, spotValue || leg.strike, leg.strike, T, r, sigma);
      delta += g.delta * qty;
      theta += g.theta * qty;
    }
    return { delta, theta };
  }, [numericLegs, spotValue]);

  const updateLeg = (index: number, patch: Partial<LegRow>) => {
    setLegs((prev) => prev.map((leg, i) => (i === index ? { ...leg, ...patch } : leg)));
  };

  const addLeg = () => {
    setLegs((prev) => [
      ...prev,
      {
        type: 'call',
        action: 'buy',
        strike: String(Math.round(spotValue || 100)),
        premium: '5',
        quantity: '1',
      },
    ]);
  };

  const removeLeg = (index: number) => {
    setLegs((prev) => prev.filter((_, i) => i !== index));
  };

  const presetLongStraddle = () => {
    const s = spotValue || 100;
    setLegs([
      { type: 'call', action: 'buy', strike: String(s), premium: String(Math.round(s * 0.08)), quantity: '1' },
      { type: 'put', action: 'buy', strike: String(s), premium: String(Math.round(s * 0.1)), quantity: '1' },
    ]);
  };

  const presetBullCallSpread = () => {
    const s = spotValue || 100;
    setLegs([
      { type: 'call', action: 'buy', strike: String(s), premium: String(Math.round(s * 0.06)), quantity: '1' },
      {
        type: 'call',
        action: 'sell',
        strike: String(Math.round(s * 1.1)),
        premium: String(Math.round(s * 0.02)),
        quantity: '1',
      },
    ]);
  };

  const presetCoveredCall = () => {
    const s = spotValue || 100;
    setLegs([
      { type: 'call', action: 'buy', strike: '0', premium: String(s), quantity: '1' },
      {
        type: 'call',
        action: 'sell',
        strike: String(Math.round(s * 1.1)),
        premium: String(Math.round(s * 0.02)),
        quantity: '1',
      },
    ]);
  };

  const presetIronCondor = () => {
    const s = spotValue || 100;
    setLegs([
      { type: 'put', action: 'buy', strike: String(Math.round(s * 0.9)), premium: String(Math.round(s * 0.01)), quantity: '1' },
      { type: 'put', action: 'sell', strike: String(Math.round(s * 0.95)), premium: String(Math.round(s * 0.03)), quantity: '1' },
      { type: 'call', action: 'sell', strike: String(Math.round(s * 1.05)), premium: String(Math.round(s * 0.03)), quantity: '1' },
      { type: 'call', action: 'buy', strike: String(Math.round(s * 1.1)), premium: String(Math.round(s * 0.01)), quantity: '1' },
    ]);
  };

  const presetLongStrangle = () => {
    const s = spotValue || 100;
    setLegs([
      { type: 'put', action: 'buy', strike: String(Math.round(s * 0.95)), premium: String(Math.round(s * 0.04)), quantity: '1' },
      { type: 'call', action: 'buy', strike: String(Math.round(s * 1.05)), premium: String(Math.round(s * 0.04)), quantity: '1' },
    ]);
  };

  const presetIronButterfly = () => {
    const s = spotValue || 100;
    setLegs([
      { type: 'put', action: 'buy', strike: String(Math.round(s * 0.92)), premium: String(Math.round(s * 0.015)), quantity: '1' },
      { type: 'put', action: 'sell', strike: String(s), premium: String(Math.round(s * 0.06)), quantity: '1' },
      { type: 'call', action: 'sell', strike: String(s), premium: String(Math.round(s * 0.06)), quantity: '1' },
      { type: 'call', action: 'buy', strike: String(Math.round(s * 1.08)), premium: String(Math.round(s * 0.015)), quantity: '1' },
    ]);
  };

  const chart = useMemo(() => {
    if (analysis.payoffSeries.length < 2) return null;
    const values = analysis.payoffSeries.map((p) => p.pnl);
    const minPnl = Math.min(...values);
    const maxPnl = Math.max(...values);
    const range = Math.max(1, maxPnl - minPnl);
    const minPrice = analysis.payoffSeries[0].price;
    const maxPrice = analysis.payoffSeries[analysis.payoffSeries.length - 1].price;
    const priceRange = Math.max(1, maxPrice - minPrice);
    const path = analysis.payoffSeries
      .map((point, index) => {
        const x = ((point.price - minPrice) / priceRange) * 600;
        const y = 180 - ((point.pnl - minPnl) / range) * 160;
        return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
    const zeroY = 180 - ((0 - minPnl) / range) * 160;
    const spotX = ((spotValue - minPrice) / priceRange) * 600;
    return { path, zeroY, spotX, minPrice, maxPrice };
  }, [analysis, spotValue]);

  const displayMoney = (value: number | 'Unlimited') =>
    value === 'Unlimited' ? 'Unlimited' : <AmountText value={value} decimals={0} />;

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Zap}
        title="Options Payoff Lab"
        subtitle="Exact multi-leg payoff, breakevens and max profit/loss with real charges."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-3xl border border-surface-3 bg-surface-1 p-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-36">
              <label className="block text-xs font-medium text-text-muted mb-1">Spot price</label>
              <input
                type="number"
                value={spot}
                onChange={(e) => setSpot(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={presetLongStraddle}
                className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold"
              >
                Long Straddle
              </button>
              <button
                type="button"
                onClick={presetBullCallSpread}
                className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold"
              >
                Bull Call Spread
              </button>
              <button
                type="button"
                onClick={presetCoveredCall}
                className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold"
              >
                Covered Call
              </button>
              <button
                type="button"
                onClick={presetIronCondor}
                className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold"
              >
                Iron Condor
              </button>
              <button
                type="button"
                onClick={presetLongStrangle}
                className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold"
              >
                Long Strangle
              </button>
              <button
                type="button"
                onClick={presetIronButterfly}
                className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold"
              >
                Iron Butterfly
              </button>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            {legs.map((leg, index) => (
              <div
                key={index}
                className="grid grid-cols-12 gap-2 items-center rounded-2xl border border-surface-3 bg-surface-2 p-2"
              >
                <select
                  value={leg.type}
                  onChange={(e) => updateLeg(index, { type: e.target.value as 'call' | 'put' })}
                  className="col-span-3 rounded-lg border border-surface-3 bg-surface-1 px-2 py-2 text-xs"
                  aria-label="Option type"
                >
                  <option value="call">Call</option>
                  <option value="put">Put</option>
                </select>
                <select
                  value={leg.action}
                  onChange={(e) => updateLeg(index, { action: e.target.value as 'buy' | 'sell' })}
                  className="col-span-3 rounded-lg border border-surface-3 bg-surface-1 px-2 py-2 text-xs"
                  aria-label="Action"
                >
                  <option value="buy">Buy</option>
                  <option value="sell">Sell</option>
                </select>
                <input
                  type="number"
                  value={leg.strike}
                  onChange={(e) => updateLeg(index, { strike: e.target.value })}
                  placeholder="Strike"
                  aria-label="Strike"
                  className="col-span-2 rounded-lg border border-surface-3 bg-surface-1 px-2 py-2 text-xs"
                />
                <input
                  type="number"
                  step="0.01"
                  value={leg.premium}
                  onChange={(e) => updateLeg(index, { premium: e.target.value })}
                  placeholder="Premium"
                  aria-label="Premium"
                  className="col-span-2 rounded-lg border border-surface-3 bg-surface-1 px-2 py-2 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  value={leg.quantity}
                  onChange={(e) => updateLeg(index, { quantity: e.target.value })}
                  placeholder="Qty"
                  aria-label="Quantity"
                  className="col-span-1 rounded-lg border border-surface-3 bg-surface-1 px-2 py-2 text-xs"
                />
                <button
                  type="button"
                  aria-label="Remove leg"
                  onClick={() => removeLeg(index)}
                  className="col-span-1 rounded-lg p-1.5 text-text-muted hover:text-error flex justify-center"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={addLeg}
              className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus size={14} /> Add leg
            </button>
            <label className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={includeCharges}
                onChange={(e) => setIncludeCharges(e.target.checked)}
                className="h-4 w-4 accent-[var(--primary)]"
              />
              Include brokerage, STT & GST (~<AmountText value={charges} decimals={0} />)
            </label>
          </div>

          {chart && (
            <div className="mt-4 overflow-x-auto">
              <svg viewBox="0 0 600 200" className="w-full min-w-[420px] h-52">
                <line
                  x1="0"
                  y1={chart.zeroY}
                  x2="600"
                  y2={chart.zeroY}
                  stroke="var(--surface-4)"
                  strokeDasharray="4 4"
                />
                <line
                  x1={Math.max(0, Math.min(600, chart.spotX))}
                  y1="0"
                  x2={Math.max(0, Math.min(600, chart.spotX))}
                  y2="200"
                  stroke="var(--info)"
                  strokeDasharray="3 3"
                  opacity="0.6"
                />
                <path d={chart.path} fill="none" stroke="var(--primary)" strokeWidth="2.5" />
              </svg>
            </div>
          )}
        </div>

        <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Zap size={15} className="text-primary" /> Strategy metrics
          </h2>
          <div className="mt-4 space-y-3 text-sm">
            <div className="rounded-2xl bg-surface-2 p-3">
              <p className="text-xs text-text-muted">Max profit</p>
              <p className="mt-1 text-lg font-bold text-success tabular-nums">
                {displayMoney(analysis.maxProfit)}
              </p>
            </div>
            <div className="rounded-2xl bg-surface-2 p-3">
              <p className="text-xs text-text-muted">Max loss</p>
              <p className="mt-1 text-lg font-bold text-error tabular-nums">
                {displayMoney(analysis.maxLoss)}
              </p>
            </div>
            <div className="rounded-2xl bg-surface-2 p-3">
              <p className="text-xs text-text-muted">Breakevens</p>
              <p className="mt-1 font-semibold tabular-nums">
                {analysis.breakevens.length > 0
                  ? analysis.breakevens.map((value) => `₹${value.toFixed(2)}`).join(' · ')
                  : 'None'}
              </p>
            </div>
            <div className="rounded-2xl bg-surface-2 p-3">
              <p className="text-xs text-text-muted">Greeks (30d, 25% IV approx.)</p>
              <p className="mt-1 text-xs text-text-secondary">
                Net Delta <span className="font-semibold text-text-main">{greeks.delta.toFixed(2)}</span>
              </p>
              <p className="text-xs text-text-secondary">
                Net Theta/day{' '}
                <span className="font-semibold text-text-main">
                  ₹{greeks.theta.toFixed(2)}
                </span>
              </p>
            </div>
          </div>
          <p className="mt-3 text-[11px] text-text-muted">
            Illustrative payoff at expiry; excludes assignment/STT nuances.
          </p>
        </div>
      </div>

      <Suspense fallback={null}>
        <div className="mt-6">
          <GreeksDashboard
            legs={parseLegs(legs)}
            spot={Number(spot) > 0 ? Number(spot) : 100}
          />
        </div>
      </Suspense>
    </div>
  );
};

export default OptionsSimulator;
