import React, { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import {
  runRealRupeeSorrStress,
  type SorrStressResult,
} from '../../lib/realRupeeEngine';
import { runRealRupeeSorrAsync } from '../../services/workerBridge';

export const RealRupeeStressLab: React.FC = () => {
  const [corpus, setCorpus] = useState(30_000_000);
  const [monthlyExpense, setMonthlyExpense] = useState(80_000);
  const [age, setAge] = useState(50);
  const [crashPct, setCrashPct] = useState(-20);
  const [result, setResult] = useState<SorrStressResult>(() =>
    runRealRupeeSorrStress({
      startingCorpus: 30_000_000,
      monthlyExpenseToday: 80_000,
      currentAge: 50,
      targetAge: 90,
      baskets: { healthcarePct: 20, educationPct: 10, housingPct: 25, lifestylePct: 45 },
      earlyCrashShockPct: -20,
      paths: 500,
      seed: 2026,
    })
  );

  useEffect(() => {
    let cancelled = false;
    void runRealRupeeSorrAsync({
      startingCorpus: corpus,
      monthlyExpenseToday: monthlyExpense,
      currentAge: age,
      targetAge: 90,
      baskets: { healthcarePct: 20, educationPct: 10, housingPct: 25, lifestylePct: 45 },
      earlyCrashShockPct: crashPct,
      paths: 2000,
      seed: 2026,
    }).then((next) => {
      if (!cancelled) setResult(next);
    });
    return () => {
      cancelled = true;
    };
  }, [corpus, monthlyExpense, age, crashPct]);

  return (
    <section className="space-y-4 rounded-2xl border border-surface-3 bg-surface-1 p-4">
      <div className="flex items-center gap-2">
        <ShieldAlert size={16} className="text-primary" />
        <h3 className="text-sm font-bold text-text-primary">Real-Rupee CPI &amp; SORR Stress Lab</h3>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
        <label className="space-y-1">
          <span className="text-text-muted">Corpus (₹)</span>
          <input
            type="number"
            value={corpus}
            onChange={(e) => setCorpus(Number(e.target.value) || 0)}
            className="w-full rounded-xl border border-surface-3 bg-surface-2 px-2.5 py-1.5 tabular-nums outline-none"
          />
        </label>
        <label className="space-y-1">
          <span className="text-text-muted">Spend (₹/mo)</span>
          <input
            type="number"
            value={monthlyExpense}
            onChange={(e) => setMonthlyExpense(Number(e.target.value) || 0)}
            className="w-full rounded-xl border border-surface-3 bg-surface-2 px-2.5 py-1.5 tabular-nums outline-none"
          />
        </label>
        <label className="space-y-1">
          <span className="text-text-muted">Age</span>
          <input
            type="number"
            value={age}
            onChange={(e) => setAge(Math.max(20, Math.min(80, Number(e.target.value) || 50)))}
            className="w-full rounded-xl border border-surface-3 bg-surface-2 px-2.5 py-1.5 tabular-nums outline-none"
          />
        </label>
        <label className="space-y-1">
          <span className="text-text-muted">Yr-1 Shock (%)</span>
          <input
            type="number"
            value={crashPct}
            onChange={(e) => setCrashPct(Math.max(-50, Math.min(0, Number(e.target.value) || 0)))}
            className="w-full rounded-xl border border-surface-3 bg-surface-2 px-2.5 py-1.5 tabular-nums outline-none"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
        <div className="rounded-xl bg-surface-2 p-3">
          <p className="text-[10px] text-text-muted">Weighted Indian CPI</p>
          <p className="text-base font-bold tabular-nums text-warning">{result.weightedInflationPct}%</p>
        </div>
        <div className="rounded-xl bg-surface-2 p-3">
          <p className="text-[10px] text-text-muted">Survival to Age 90</p>
          <p
            className={`text-base font-bold tabular-nums ${
              result.survivalProbabilityPct >= 85 ? 'text-success' : 'text-error'
            }`}
          >
            {result.survivalProbabilityPct}%
          </p>
        </div>
        <div className="rounded-xl bg-surface-2 p-3">
          <p className="text-[10px] text-text-muted">Indicative Monthly SWR</p>
          <p className="text-base font-bold tabular-nums text-primary">
            ₹{result.suggestedMonthlySwrToday.toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      <p className="text-[10px] text-text-muted">
        2,000-path worker simulation using Healthcare 12%, Education 11%, Housing 7.5%, Lifestyle 6% baskets and a 3-bucket post-tax withdrawal sequence. Illustrative only.
      </p>
    </section>
  );
};

export default RealRupeeStressLab;
