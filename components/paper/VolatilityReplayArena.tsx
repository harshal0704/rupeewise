import React, { useMemo, useState } from 'react';
import { Award, History } from 'lucide-react';
import { gradeReplaySession, REPLAY_REGIMES, type ReplayFill } from '../../lib/replayEngine';

export const VolatilityReplayArena: React.FC = () => {
  const [regimeId, setRegimeId] = useState<string>(REPLAY_REGIMES[0].id);
  const [blindMode, setBlindMode] = useState(true);
  const [fills, setFills] = useState<ReplayFill[]>([
    { barIndex: 1, side: 'long', entryPrice: 22100, exitPrice: 22350, quantity: 75, fees: 60 },
  ]);

  const grade = useMemo(() => gradeReplaySession(fills), [fills]);
  const activeRegime = REPLAY_REGIMES.find((r) => r.id === regimeId) ?? REPLAY_REGIMES[0];

  const simulateSampleTrade = (side: 'long' | 'short') => {
    const base = 22000 + fills.length * 120;
    const move = side === 'long' ? 180 : -150;
    setFills((prev) => [
      ...prev,
      {
        barIndex: prev.length + 1,
        side,
        entryPrice: base,
        exitPrice: base + move,
        quantity: 75,
        fees: 60,
      },
    ]);
  };

  return (
    <section className="space-y-3 rounded-2xl border border-surface-3 bg-surface-1 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History size={16} className="text-primary" />
          <h3 className="text-sm font-bold text-text-primary">Volatility Paper-Replay Arena</h3>
        </div>
        <button
          type="button"
          onClick={() => setBlindMode((prev) => !prev)}
          className="rounded-xl border border-surface-3 px-2.5 py-1 text-[10px] font-semibold text-text-muted hover:text-text-primary"
        >
          {blindMode ? 'Blind Mode ON' : 'Dates Visible'}
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {REPLAY_REGIMES.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setRegimeId(r.id)}
            className={`rounded-xl px-2.5 py-1 text-[11px] font-semibold ${
              regimeId === r.id
                ? 'bg-primary text-on-primary'
                : 'bg-surface-2 text-text-muted hover:text-text-primary'
            }`}
          >
            {blindMode ? r.blindLabel : r.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
        <div className="rounded-xl bg-surface-2 p-2.5">
          <p className="text-[10px] text-text-muted">Grade</p>
          <p className="inline-flex items-center gap-1 text-base font-extrabold text-primary">
            <Award size={14} /> {grade.disciplineGrade}
          </p>
        </div>
        <div className="rounded-xl bg-surface-2 p-2.5">
          <p className="text-[10px] text-text-muted">Paper P&amp;L</p>
          <p className={`font-bold tabular-nums ${grade.netPnl >= 0 ? 'text-success' : 'text-error'}`}>
            ₹{Math.round(grade.netPnl).toLocaleString('en-IN')}
          </p>
        </div>
        <div className="rounded-xl bg-surface-2 p-2.5">
          <p className="text-[10px] text-text-muted">Max DD</p>
          <p className="font-bold tabular-nums text-text-primary">{grade.maxDrawdownPct}%</p>
        </div>
        <div className="rounded-xl bg-surface-2 p-2.5">
          <p className="text-[10px] text-text-muted">Win Rate</p>
          <p className="font-bold tabular-nums text-text-primary">{grade.winRatePct}%</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => simulateSampleTrade('long')}
          className="rounded-xl bg-success/15 px-3 py-1.5 font-semibold text-success hover:bg-success/25"
        >
          Practice Long ({activeRegime.symbol})
        </button>
        <button
          type="button"
          onClick={() => simulateSampleTrade('short')}
          className="rounded-xl bg-error/15 px-3 py-1.5 font-semibold text-error hover:bg-error/25"
        >
          Practice Short ({activeRegime.symbol})
        </button>
        <button
          type="button"
          onClick={() => setFills([])}
          className="rounded-xl border border-surface-3 px-3 py-1.5 font-semibold text-text-muted hover:text-text-primary"
        >
          Reset Session
        </button>
      </div>

      <p className="text-[10px] text-text-muted">{grade.disclaimer}</p>
    </section>
  );
};

export default VolatilityReplayArena;
