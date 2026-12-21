import React, { useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, TrendingUp } from 'lucide-react';
import type { SimulationSummaryState } from './SimulationSandbox';
import { AmountText } from './ui/AmountText';
import { EmptyState } from './ui/EmptyState';
import { PageHeader } from './ui/PageHeader';

function QuantileChart({ state }: { state: SimulationSummaryState }) {
  const geometry = useMemo(() => {
    const { p10, p50, p90 } = state;
    const length = p50.length;
    if (length < 2) return null;
    const max = Math.max(...p90, ...p50, 1);
    const pointsFor = (series: number[]) =>
      series
        .map((value, index) => {
          const x = (index / (length - 1)) * 600;
          const y = 200 - (value / max) * 185;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
    return {
      p10: pointsFor(p10),
      p50: pointsFor(p50),
      p90: pointsFor(p90),
      max,
    };
  }, [state]);

  if (!geometry) return null;

  return (
    <svg viewBox="0 0 600 220" className="w-full h-56" preserveAspectRatio="none">
      <polygon
        points={`${geometry.p90} ${geometry.p10.split(' ').reverse().join(' ')}`}
        fill="var(--primary)"
        opacity="0.12"
      />
      <polyline
        points={geometry.p90}
        fill="none"
        stroke="var(--success)"
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />
      <polyline
        points={geometry.p50}
        fill="none"
        stroke="var(--primary)"
        strokeWidth="2.5"
      />
      <polyline
        points={geometry.p10}
        fill="none"
        stroke="var(--error)"
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />
    </svg>
  );
}

const SimulationSummary: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as SimulationSummaryState | null;

  if (!state || !Array.isArray(state.p50)) {
    return (
      <EmptyState
        icon={<TrendingUp size={20} />}
        title="No simulation to show"
        description="Run a simulation in the Sandbox to see the summary here."
        action={
          <Link to="/invest" className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">
            Open Sandbox
          </Link>
        }
      />
    );
  }

  const currency = state.market === 'us' ? ('USD' as const) : ('INR' as const);
  const finalP10 = state.p10[state.p10.length - 1] ?? 0;
  const finalP50 = state.p50[state.p50.length - 1] ?? 0;
  const finalP90 = state.p90[state.p90.length - 1] ?? 0;
  const finalReal = state.real[state.real.length - 1] ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        icon={TrendingUp}
        title="Simulation Summary"
        subtitle="Monte Carlo wealth projection, risk bands and real purchasing power."
        actions={
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="flex items-center gap-2 rounded-xl border border-surface-3 bg-surface-1 px-3 py-2.5 text-sm font-semibold"
          >
            <ArrowLeft size={15} /> Edit simulation
          </button>
        }
      />

      <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium uppercase tracking-wider text-text-muted">
            Median projected wealth after {state.years} years
          </p>
          {state.ticker && (
            <span className="rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-primary">
              {state.ticker}
            </span>
          )}
        </div>
        <p className="mt-2 text-3xl sm:text-4xl font-black tabular-nums">
          <AmountText value={finalP50} currency={currency} />
        </p>
        <p className="mt-1 text-xs text-text-muted">
          {state.paths} Monte Carlo paths · seed {state.seed} · invested{' '}
          <AmountText value={state.invested} currency={currency} compact />
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
          <p className="text-xs text-text-muted">CAGR</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-primary">
            {state.metrics.cagrPct.toFixed(2)}%
          </p>
        </div>
        <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
          <p className="text-xs text-text-muted">Annualized Sharpe</p>
          <p className="mt-1 text-xl font-bold tabular-nums">
            {state.metrics.annualizedSharpe.toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
          <p className="text-xs text-text-muted">Max drawdown</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-error">
            -{state.metrics.maxDrawdownPct.toFixed(2)}%
          </p>
        </div>
        <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4">
          <p className="text-xs text-text-muted">Total return</p>
          <p className="mt-1 text-xl font-bold tabular-nums">
            {state.metrics.totalReturnPct >= 0 ? '+' : ''}
            {state.metrics.totalReturnPct.toFixed(1)}%
          </p>
        </div>
      </div>

      <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold">Wealth projection bands</h2>
          <div className="flex flex-wrap gap-3 text-[11px] text-text-muted">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-success" /> P90 (
              <AmountText value={finalP90} currency={currency} compact />)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-primary" /> Median (
              <AmountText value={finalP50} currency={currency} compact />)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-error" /> P10 (
              <AmountText value={finalP10} currency={currency} compact />)
            </span>
          </div>
        </div>
        <div className="mt-4">
          <QuantileChart state={state} />
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-text-secondary">
          <span>
            Real purchasing power (after {state.inflationPct}% inflation):{' '}
            <span className="font-semibold text-text-main">
              <AmountText value={finalReal} currency={currency} compact />
            </span>
          </span>
          <span>
            Monthly SIP assumed:{' '}
            <AmountText value={state.monthlySip} currency={currency} compact />
          </span>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link
          to="/invest"
          className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground"
        >
          Run another simulation
        </Link>
        <Link
          to="/portfolio"
          className="rounded-xl border border-surface-3 bg-surface-1 px-4 py-2.5 text-sm font-semibold text-text-main"
        >
          View portfolio
        </Link>
      </div>
    </div>
  );
};

export default SimulationSummary;
