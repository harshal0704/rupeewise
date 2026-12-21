import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft } from 'lucide-react';

const RiskDisclosure: React.FC = () => {
  return (
    <div className="min-h-screen bg-surface-0 text-text-main px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <Link to="/welcome" className="inline-flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-main">
          <ArrowLeft size={16} /> Back
        </Link>
        <div className="mt-5 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-warning/25 bg-warning/10 text-warning shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
            <AlertTriangle size={21} />
          </span>
          <div>
            <h1 className="text-2xl font-black tracking-tight md:text-3xl">
              <span className="gradient-text-hero">Risk Disclosure</span>
            </h1>
            <p className="text-xs text-text-muted">Version 2.0 · Last updated 20 December 2026</p>
          </div>
        </div>

        <div className="mt-6 space-y-5 rounded-3xl border border-surface-3 bg-surface-1 p-5 sm:p-7 text-sm text-text-secondary leading-relaxed">
          <section>
            <h2 className="text-sm font-bold text-text-main">Not a SEBI-registered intermediary</h2>
            <p className="mt-1.5">
              RupeeWise is an educational and tracking application. It is not a SEBI-registered
              investment adviser, research analyst, stock broker, depository participant or mutual fund
              distributor. No content here should be construed as personalised investment advice.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">Market risk</h2>
            <p className="mt-1.5">
              Investments in equities, mutual funds, ETFs and derivatives are subject to market risk.
              Past performance does not guarantee future returns, and you may lose part or all of your
              capital. Simulated results (Monte Carlo, backtests, options payoff, paper trading) use
              assumptions that may not match real markets, liquidity, taxes or costs.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">Derivatives (F&amp;O) risk</h2>
            <p className="mt-1.5">
              Futures and options are leveraged instruments. SEBI studies have repeatedly shown that a
              majority of individual retail derivatives traders incur losses. Never trade with borrowed
              money or funds you cannot afford to lose; use the simulator and paper trading journal to
              understand payoffs first.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">Data & calculation limitations</h2>
            <p className="mt-1.5">
              Market quotes may be delayed or cached; freshness badges and timestamps indicate the
              state of each price. AI-generated briefs, screeners and chat responses can be inaccurate
              or incomplete and must be verified. Tax estimates follow published slab and capital-gains
              rules but may not reflect every exemption, surcharge or state-specific detail — consult a
              Chartered Accountant before filing.
            </p>
          </section>
          <section>
            <h2 className="text-sm font-bold text-text-main">No real-money execution</h2>
            <p className="mt-1.5">
              RupeeWise does not connect to your broker for order placement and cannot execute trades or
              move money. All portfolio and tracking entries are records you enter or import.
            </p>
          </section>
        </div>

        <div className="mt-6 flex flex-wrap gap-3 text-sm">
          <Link to="/terms" className="text-primary font-semibold">Terms of Use</Link>
          <Link to="/privacy" className="text-primary font-semibold">Privacy Policy</Link>
          <Link to="/login" className="text-text-secondary">Back to sign in</Link>
        </div>
      </div>
    </div>
  );
};

export default RiskDisclosure;
