import React, { useMemo, useState } from 'react';
import { Clock, Home, Briefcase } from 'lucide-react';
import {
  simulateBuyVsRent,
  simulateCareerBreak,
  simulateJobSwitch,
} from '../../lib/lifeEventSim';

export const LifeEventTimeMachine: React.FC = () => {
  const [mode, setMode] = useState<'home' | 'job' | 'break'>('home');
  const [propertyPrice, setPropertyPrice] = useState(10_000_000);
  const [monthlyRent, setMonthlyRent] = useState(30_000);
  const [currentCtc, setCurrentCtc] = useState(1_500_000);
  const [newCtc, setNewCtc] = useState(2_400_000);
  const [savings, setSavings] = useState(600_000);
  const [essentialSpend, setEssentialSpend] = useState(60_000);

  const homeResult = useMemo(
    () =>
      simulateBuyVsRent({
        propertyPrice,
        downPaymentPct: 20,
        homeLoanRatePct: 8.75,
        tenureYears: 20,
        monthlyRentToday: monthlyRent,
      }),
    [propertyPrice, monthlyRent]
  );

  const jobResult = useMemo(
    () => simulateJobSwitch({ currentCtc, newCtc, deductionsOldRegime: 150_000 }),
    [currentCtc, newCtc]
  );

  const breakResult = useMemo(
    () =>
      simulateCareerBreak({
        liquidSavings: savings,
        monthlyEssentialSpend: essentialSpend,
        monthlySipPaused: 20_000,
        breakMonths: 6,
      }),
    [savings, essentialSpend]
  );

  return (
    <section className="space-y-4 rounded-2xl border border-surface-3 bg-surface-1 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock size={16} className="text-primary" />
          <h3 className="text-sm font-bold text-text-primary">Life-Event Time Machine</h3>
        </div>
        <div className="flex gap-1.5">
          {[
            { id: 'home' as const, label: 'Buy vs Rent', icon: Home },
            { id: 'job' as const, label: 'Job Switch', icon: Briefcase },
            { id: 'break' as const, label: '6M Break', icon: Clock },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={`rounded-xl px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                mode === item.id
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-2 text-text-muted hover:text-text-primary'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'home' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          <label className="space-y-1">
            <span className="text-text-muted">Flat Price (₹)</span>
            <input
              type="number"
              value={propertyPrice}
              onChange={(e) => setPropertyPrice(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 tabular-nums outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-text-muted">Monthly Rent Today (₹)</span>
            <input
              type="number"
              value={monthlyRent}
              onChange={(e) => setMonthlyRent(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 tabular-nums outline-none"
            />
          </label>
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-[10px] text-text-muted">20Y Buy Net Worth</p>
            <p className="text-base font-bold tabular-nums text-text-primary">
              ₹{homeResult.buyNetWorth.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <p className="text-[10px] text-text-muted">20Y Rent + SIP (Post-LTCG)</p>
            <p className="text-base font-bold tabular-nums text-primary">
              ₹{homeResult.rentAndInvestNetWorth.toLocaleString('en-IN')}
            </p>
          </div>
        </div>
      )}

      {mode === 'job' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          <label className="space-y-1">
            <span className="text-text-muted">Current CTC (₹/yr)</span>
            <input
              type="number"
              value={currentCtc}
              onChange={(e) => setCurrentCtc(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 tabular-nums outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-text-muted">New Offer CTC (₹/yr)</span>
            <input
              type="number"
              value={newCtc}
              onChange={(e) => setNewCtc(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 tabular-nums outline-none"
            />
          </label>
          <div className="sm:col-span-2 rounded-xl bg-surface-2 p-3 flex flex-wrap items-center justify-between gap-2">
            <span>
              Monthly in-hand delta:{' '}
              <strong className="text-success tabular-nums">
                +₹{jobResult.monthlyTakeHomeDelta.toLocaleString('en-IN')}/mo
              </strong>
            </span>
            <span className="text-[11px] text-text-muted">
              Regime: {jobResult.regimeBefore} → {jobResult.regimeAfter}
              {jobResult.regimeFlipped ? ' (flipped!)' : ''}
            </span>
          </div>
        </div>
      )}

      {mode === 'break' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          <label className="space-y-1">
            <span className="text-text-muted">Liquid Savings (₹)</span>
            <input
              type="number"
              value={savings}
              onChange={(e) => setSavings(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 tabular-nums outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-text-muted">Essential Spend (₹/mo)</span>
            <input
              type="number"
              value={essentialSpend}
              onChange={(e) => setEssentialSpend(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 tabular-nums outline-none"
            />
          </label>
          <div className="sm:col-span-2 rounded-xl bg-surface-2 p-3 flex flex-wrap items-center justify-between gap-2">
            <span>
              Runway: <strong className="tabular-nums">{breakResult.runwayMonths} months</strong> ({breakResult.funded ? 'Fully Funded' : 'Shortfall'})
            </span>
            <span className="text-[11px] text-text-muted tabular-nums">
              10Y SIP pause cost ~₹{breakResult.opportunityCost10YrApprox.toLocaleString('en-IN')}
            </span>
          </div>
        </div>
      )}

      <p className="text-[10px] text-text-muted">
        Educational deterministic simulation only — not financial, real-estate, or tax advice.
      </p>
    </section>
  );
};

export default LifeEventTimeMachine;
