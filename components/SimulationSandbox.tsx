import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Play, Save, Trash2, TrendingUp } from 'lucide-react';
import { api } from '../services/api';
import type { QuoteSummary, RouteLocationState, SavedStrategyRecord } from '../lib/uiTypes';
import { useDialog } from '../context/DialogContext';
import { computeBacktestMetrics } from '../lib/simulationMath';
import { runMonteCarloAsync } from '../services/workerBridge';
import { AmountText } from './ui/AmountText';
import { EmptyState } from './ui/EmptyState';
import { PageHeader } from './ui/PageHeader';

const inputClass =
  'w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm text-text-main outline-none focus:border-primary';
const labelClass = 'block text-xs font-medium text-text-muted mb-1.5';

export interface SimulationSummaryState {
  ticker?: string;
  market: 'india' | 'us';
  startValue: number;
  monthlySip: number;
  years: number;
  expectedReturnPct: number;
  volatilityPct: number;
  inflationPct: number;
  paths: number;
  seed: number;
  p10: number[];
  p50: number[];
  p90: number[];
  real: number[];
  invested: number;
  medianFinal: number;
  metrics: {
    totalReturnPct: number;
    cagrPct: number;
    annualizedSharpe: number;
    maxDrawdownPct: number;
  };
}

const SimulationSandbox: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { toast, confirm: confirmAction } = useDialog();
  const tickerFromState = (location.state as RouteLocationState)?.ticker;

  const [market, setMarket] = useState<'india' | 'us'>('india');
  const [ticker, setTicker] = useState(tickerFromState ?? '');
  const [startValue, setStartValue] = useState('100000');
  const [monthlySip, setMonthlySip] = useState('10000');
  const [years, setYears] = useState('10');
  const [expectedReturnPct, setExpectedReturnPct] = useState('12');
  const [volatilityPct, setVolatilityPct] = useState('18');
  const [inflationPct, setInflationPct] = useState('6');
  const [paths, setPaths] = useState('1000');
  const [seed, setSeed] = useState('42');
  const [strategyName, setStrategyName] = useState('');

  const [strategies, setStrategies] = useState<SavedStrategyRecord[]>([]);
  const [quote, setQuote] = useState<QuoteSummary | null>(null);

  useEffect(() => {
    if (tickerFromState) {
      setTicker(tickerFromState);
      const resolved = /\.[A-Z]+$/i.test(tickerFromState) ? tickerFromState : `${tickerFromState}.NS`;
      api.market
        .quote(resolved)
        .then((res) => setQuote(res.quotes?.[0] ?? null))
        .catch(() => setQuote(null));
    }
  }, [tickerFromState]);

  const loadStrategies = async () => {
    try {
      const res = await api.strategies.list();
      setStrategies(res.strategies ?? []);
    } catch {
      setStrategies([]);
    }
  };

  useEffect(() => {
    void loadStrategies();
  }, []);

  const switchMarket = (next: 'india' | 'us') => {
    setMarket(next);
    if (next === 'us') {
      setExpectedReturnPct('10');
      setVolatilityPct('16');
    } else {
      setExpectedReturnPct('12');
      setVolatilityPct('18');
    }
  };

  const [running, setRunning] = useState(false);

  const runSimulation = async () => {
    const start = Math.max(0, Number(startValue) || 0);
    const sip = Math.max(0, Number(monthlySip) || 0);
    const yrs = Math.max(1, Math.min(40, Math.round(Number(years) || 1)));
    const drift = (Number(expectedReturnPct) || 0) / 100;
    const vol = (Number(volatilityPct) || 0) / 100;
    const inflation = (Number(inflationPct) || 0) / 100;
    const pathCount = Math.max(100, Math.min(5000, Math.round(Number(paths) || 1000)));
    const seedValue = Math.round(Number(seed) || 42);

    if (start <= 0 && sip <= 0) {
      toast('Enter a starting corpus or monthly SIP above 0.', 'warning');
      return;
    }

    setRunning(true);
    let mc;
    try {
      mc = await runMonteCarloAsync({
        startValue: start > 0 ? start : sip * 12,
        driftAnnual: drift,
        volAnnual: vol,
        years: yrs,
        paths: pathCount,
        seed: seedValue,
      });
    } finally {
      setRunning(false);
    }

    const months = yrs * 12;
    const monthlyRate = Math.pow(1 + drift, 1 / 12) - 1;

    // Deterministic SIP accumulation added to each Monte Carlo quantile.
    const sipSeries: number[] = [];
    for (let m = 0; m <= months; m += 1) {
      if (m === 0) {
        sipSeries.push(0);
      } else {
        const prev = sipSeries[m - 1];
        sipSeries.push(prev * (1 + monthlyRate) + sip);
      }
    }

    const p10 = mc.p10.map((value, i) => Math.round(value + sipSeries[i]));
    const p50 = mc.p50.map((value, i) => Math.round(value + sipSeries[i]));
    const p90 = mc.p90.map((value, i) => Math.round(value + sipSeries[i]));
    const real = p50.map((value, i) => Math.round(value / Math.pow(1 + inflation, i / 12)));

    const metrics = computeBacktestMetrics(p50, 0.065, 12);
    const invested = Math.round(start + sip * months);
    const medianFinal = p50[p50.length - 1] ?? 0;

    const state: SimulationSummaryState = {
      ticker: ticker.trim() || undefined,
      market,
      startValue: start,
      monthlySip: sip,
      years: yrs,
      expectedReturnPct: Number(expectedReturnPct) || 0,
      volatilityPct: Number(volatilityPct) || 0,
      inflationPct: Number(inflationPct) || 0,
      paths: pathCount,
      seed: seedValue,
      p10,
      p50,
      p90,
      real,
      invested,
      medianFinal,
      metrics,
    };
    navigate('/simulation-summary', { state });
  };

  const saveStrategy = async () => {
    const name = strategyName.trim();
    if (!name) {
      toast('Name your strategy first.', 'warning');
      return;
    }
    try {
      await api.strategies.save({
        name,
        config: {
          market,
          ticker: ticker.trim() || null,
          startValue: Number(startValue) || 0,
          monthlySip: Number(monthlySip) || 0,
          years: Number(years) || 0,
          expectedReturnPct: Number(expectedReturnPct) || 0,
          volatilityPct: Number(volatilityPct) || 0,
          inflationPct: Number(inflationPct) || 0,
          paths: Number(paths) || 1000,
          seed: Number(seed) || 42,
          description: `${market.toUpperCase()} · ${years}y · ${expectedReturnPct}% return`,
        },
      });
      setStrategyName('');
      await loadStrategies();
      toast('Strategy saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save strategy.', 'error');
    }
  };

  const loadStrategy = (strategy: SavedStrategyRecord) => {
    const cfg = strategy.config ?? strategy.rules ?? {};
    if (cfg.market === 'us' || cfg.market === 'india') setMarket(cfg.market);
    if (cfg.ticker) setTicker(String(cfg.ticker));
    if (cfg.startValue !== undefined) setStartValue(String(cfg.startValue));
    if (cfg.monthlySip !== undefined) setMonthlySip(String(cfg.monthlySip));
    if (cfg.years !== undefined) setYears(String(cfg.years));
    if (cfg.expectedReturnPct !== undefined) setExpectedReturnPct(String(cfg.expectedReturnPct));
    if (cfg.volatilityPct !== undefined) setVolatilityPct(String(cfg.volatilityPct));
    if (cfg.inflationPct !== undefined) setInflationPct(String(cfg.inflationPct));
    if (cfg.paths !== undefined) setPaths(String(cfg.paths));
    if (cfg.seed !== undefined) setSeed(String(cfg.seed));
    toast(`Loaded "${strategy.name}".`, 'info');
  };

  const deleteStrategy = async (strategy: SavedStrategyRecord) => {
    const ok = await confirmAction({
      title: `Delete "${strategy.name}"?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    await api.strategies.remove(strategy.id).catch(() => undefined);
    setStrategies((prev) => prev.filter((s) => s.id !== strategy.id));
  };

  const preview = useMemo(
    () => ({
      invested: (Number(startValue) || 0) + (Number(monthlySip) || 0) * 12 * (Number(years) || 0),
      currency: market === 'us' ? ('USD' as const) : ('INR' as const),
    }),
    [startValue, monthlySip, years, market]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        icon={TrendingUp}
        title="Simulation Sandbox"
        subtitle="Seeded 1,000-path Monte Carlo, real Sharpe & drawdown maths — zero random fakes."
      />

      {tickerFromState && (
        <div className="rounded-2xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm">
          Simulating{' '}
          <span className="font-bold">{tickerFromState}</span>
          {quote?.price !== null && quote?.price !== undefined && (
            <>
              {' '}· live price{' '}
              <AmountText
                value={quote.price}
                currency={quote.currency === 'USD' ? 'USD' : 'INR'}
                decimals={2}
              />
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-3xl border border-surface-3 bg-surface-1 p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Market</label>
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-surface-3 bg-surface-2 p-1">
                {(['india', 'us'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => switchMarket(option)}
                    className={`rounded-lg py-2 text-xs font-semibold ${
                      market === option ? 'bg-primary text-primary-foreground' : 'text-text-muted'
                    }`}
                  >
                    {option === 'india' ? 'India (NSE)' : 'US'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className={labelClass}>Ticker (optional)</label>
              <input
                type="text"
                value={ticker}
                onChange={(e) => setTicker(e.target.value)}
                placeholder={market === 'us' ? 'AAPL' : 'RELIANCE.NS'}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Starting corpus</label>
              <input
                type="number"
                min={0}
                value={startValue}
                onChange={(e) => setStartValue(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Monthly SIP</label>
              <input
                type="number"
                min={0}
                value={monthlySip}
                onChange={(e) => setMonthlySip(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Years</label>
              <input
                type="number"
                min={1}
                max={40}
                value={years}
                onChange={(e) => setYears(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Expected return (%)</label>
              <input
                type="number"
                step="0.1"
                value={expectedReturnPct}
                onChange={(e) => setExpectedReturnPct(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Volatility (%)</label>
              <input
                type="number"
                step="0.1"
                value={volatilityPct}
                onChange={(e) => setVolatilityPct(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Inflation (%)</label>
              <input
                type="number"
                step="0.1"
                value={inflationPct}
                onChange={(e) => setInflationPct(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Monte Carlo paths</label>
              <input
                type="number"
                min={100}
                max={5000}
                step={100}
                value={paths}
                onChange={(e) => setPaths(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Seed</label>
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                disabled={running}
                onClick={() => void runSimulation()}
                className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Play size={15} /> {running ? 'Simulating…' : 'Run simulation'}
              </button>
            </div>
          </div>

          <p className="text-xs text-text-muted">
            Total planned investment:{' '}
            <span className="font-semibold text-text-secondary">
              <AmountText value={preview.invested} currency={preview.currency} compact />
            </span>{' '}
            across {years || 0} years.
          </p>
        </div>

        <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Save size={15} className="text-primary" /> Saved strategies
          </h2>
          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={strategyName}
              onChange={(e) => setStrategyName(e.target.value)}
              placeholder="Strategy name"
              className={inputClass}
            />
            <button
              type="button"
              onClick={saveStrategy}
              className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-xs font-semibold"
            >
              Save
            </button>
          </div>
          {strategies.length === 0 ? (
            <p className="mt-3 text-xs text-text-muted">
              Save a configuration to compare it later.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {strategies.slice(0, 6).map((strategy) => (
                <li
                  key={strategy.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => loadStrategy(strategy)}
                    className="text-left min-w-0"
                  >
                    <p className="text-xs font-semibold truncate">{strategy.name}</p>
                    <p className="text-[11px] text-text-muted truncate">
                      {strategy.description ?? 'Saved configuration'}
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${strategy.name}`}
                    onClick={() => deleteStrategy(strategy)}
                    className="rounded-lg p-1.5 text-text-muted hover:text-error"
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {['Options Lab', 'Paper Trading', 'Price Alerts'].map((label) => (
          <Link
            key={label}
            to={label === 'Options Lab' ? '/options' : label === 'Paper Trading' ? '/paper-trading' : '/alerts'}
            className="rounded-2xl border border-surface-3 bg-surface-1 p-4 text-sm font-semibold text-text-main hover:border-primary/40 hover:text-primary flex items-center gap-2"
          >
            <TrendingUp size={15} className="text-primary" /> {label}
          </Link>
        ))}
      </div>

      {strategies.length === 0 && !tickerFromState && (
        <EmptyState
          icon={<TrendingUp size={20} />}
          title="Tip: pick a ticker"
          description="Open any stock from the Invest Hub and hit Simulate SIP to prefill this simulator."
        />
      )}
    </div>
  );
};

export default SimulationSandbox;
