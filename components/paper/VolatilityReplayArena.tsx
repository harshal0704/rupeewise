import React, { useEffect, useMemo, useState } from 'react';
import { Award, History, Play, SkipForward } from 'lucide-react';
import { gradeReplaySession, REPLAY_REGIMES, type ReplayBar, type ReplayFill } from '../../lib/replayEngine';
import { api } from '../../services/api';

const REGIME_WINDOWS: Record<string, { start: string; end: string }> = {
  covid_2020_crash: { start: '2020-02-01', end: '2020-06-30' },
  bull_2021: { start: '2021-01-01', end: '2021-09-30' },
  choppy_2022: { start: '2022-01-01', end: '2022-09-30' },
  election_2024: { start: '2024-05-01', end: '2024-07-15' },
};

interface OpenPos {
  side: 'long' | 'short';
  entryPrice: number;
  entryBar: number;
  quantity: number;
}

export const VolatilityReplayArena: React.FC = () => {
  const [regimeId, setRegimeId] = useState<string>(REPLAY_REGIMES[0].id);
  const [blindMode, setBlindMode] = useState(true);
  const [bars, setBars] = useState<ReplayBar[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [cursor, setCursor] = useState(0);
  const [openPos, setOpenPos] = useState<OpenPos | null>(null);
  const [fills, setFills] = useState<ReplayFill[]>([]);

  const activeRegime = REPLAY_REGIMES.find((r) => r.id === regimeId) ?? REPLAY_REGIMES[0];

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setBars([]);
    setCursor(0);
    setOpenPos(null);
    setFills([]);

    const win = REGIME_WINDOWS[regimeId];
    void api.market
      .history(activeRegime.symbol, 'max', '1d')
      .then((res) => {
        if (cancelled) return;
        const candles = Array.isArray(res?.candles) ? res.candles : [];
        const filtered: ReplayBar[] = candles
          .map((c) => {
            const raw = c as Record<string, unknown>;
            const date = String(raw.time ?? raw.date ?? '').slice(0, 10);
            return {
              date,
              open: Number(raw.open),
              high: Number(raw.high),
              low: Number(raw.low),
              close: Number(raw.close),
            };
          })
          .filter(
            (b) =>
              b.date &&
              Number.isFinite(b.open) &&
              Number.isFinite(b.high) &&
              Number.isFinite(b.low) &&
              Number.isFinite(b.close) &&
              b.close > 0 &&
              (!win || (b.date >= win.start && b.date <= win.end))
          )
          .sort((a, b) => a.date.localeCompare(b.date));

        if (filtered.length < 5) {
          setStatus('unavailable');
          return;
        }
        setBars(filtered);
        setCursor(Math.min(10, filtered.length - 1));
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('unavailable');
      });

    return () => {
      cancelled = true;
    };
  }, [regimeId, activeRegime.symbol]);

  const grade = useMemo(() => gradeReplaySession(fills), [fills]);
  const currentBar = bars[cursor] ?? null;
  const visibleBars = bars.slice(0, cursor + 1);

  const openTrade = (side: 'long' | 'short') => {
    if (!currentBar || openPos) return;
    setOpenPos({ side, entryPrice: currentBar.close, entryBar: cursor, quantity: 75 });
  };

  const closeTrade = () => {
    if (!currentBar || !openPos) return;
    setFills((prev) => [
      ...prev,
      {
        barIndex: cursor,
        side: openPos.side,
        entryPrice: openPos.entryPrice,
        exitPrice: currentBar.close,
        quantity: openPos.quantity,
        fees: 60,
      },
    ]);
    setOpenPos(null);
  };

  const advanceBar = (steps = 1) => {
    setCursor((prev) => Math.min(bars.length - 1, prev + steps));
  };

  const resetSession = () => {
    setOpenPos(null);
    setFills([]);
    setCursor(bars.length > 0 ? Math.min(10, bars.length - 1) : 0);
  };

  const chartPath = useMemo(() => {
    if (visibleBars.length < 2) return null;
    const closes = visibleBars.map((b) => b.close);
    const min = Math.min(...closes);
    const max = Math.max(...closes);
    const span = Math.max(1, max - min);
    return visibleBars
      .map((b, i) => {
        const x = (i / Math.max(1, visibleBars.length - 1)) * 400;
        const y = 80 - ((b.close - min) / span) * 70;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [visibleBars]);

  const unrealizedPnl =
    openPos && currentBar
      ? Math.round(
          ((openPos.side === 'long'
            ? currentBar.close - openPos.entryPrice
            : openPos.entryPrice - currentBar.close) *
            openPos.quantity -
            60)
        )
      : 0;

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

      {status === 'loading' && (
        <p className="rounded-xl bg-surface-2 px-3 py-4 text-xs text-text-muted">
          Loading real historical {activeRegime.symbol} OHLCV bars…
        </p>
      )}

      {status === 'unavailable' && (
        <p className="rounded-xl border border-warning/30 bg-warning/10 px-3 py-3 text-xs text-warning">
          Historical OHLCV bars for {activeRegime.symbol} are currently unavailable. No simulated or fabricated prices are shown.
        </p>
      )}

      {status === 'ready' && currentBar && (
        <>
          <div className="rounded-xl bg-surface-2 p-3">
            <div className="mb-1 flex items-center justify-between text-[11px] text-text-muted">
              <span>
                {blindMode ? `Bar ${cursor + 1} / ${bars.length}` : currentBar.date} · {activeRegime.symbol}
              </span>
              <span className="font-bold tabular-nums text-text-primary">
                Close: ₹{currentBar.close.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </span>
            </div>
            {chartPath && (
              <svg viewBox="0 0 400 90" className="h-20 w-full">
                <path d={chartPath} fill="none" stroke="var(--primary)" strokeWidth="2" />
              </svg>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {!openPos ? (
              <>
                <button
                  type="button"
                  onClick={() => openTrade('long')}
                  disabled={cursor >= bars.length - 1}
                  className="rounded-xl bg-success/15 px-3 py-1.5 font-semibold text-success hover:bg-success/25 disabled:opacity-40"
                >
                  Enter Long (75 qty)
                </button>
                <button
                  type="button"
                  onClick={() => openTrade('short')}
                  disabled={cursor >= bars.length - 1}
                  className="rounded-xl bg-error/15 px-3 py-1.5 font-semibold text-error hover:bg-error/25 disabled:opacity-40"
                >
                  Enter Short (75 qty)
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={closeTrade}
                className="rounded-xl bg-primary px-3 py-1.5 font-semibold text-on-primary"
              >
                Close {openPos.side.toUpperCase()} ({unrealizedPnl >= 0 ? '+' : ''}₹{unrealizedPnl.toLocaleString('en-IN')})
              </button>
            )}
            <button
              type="button"
              onClick={() => advanceBar(1)}
              disabled={cursor >= bars.length - 1}
              className="inline-flex items-center gap-1 rounded-xl border border-surface-3 px-3 py-1.5 font-semibold text-text-primary disabled:opacity-40"
            >
              <Play size={11} /> Next Bar
            </button>
            <button
              type="button"
              onClick={() => advanceBar(5)}
              disabled={cursor >= bars.length - 1}
              className="inline-flex items-center gap-1 rounded-xl border border-surface-3 px-3 py-1.5 font-semibold text-text-primary disabled:opacity-40"
            >
              <SkipForward size={11} /> +5 Bars
            </button>
            <button
              type="button"
              onClick={resetSession}
              className="rounded-xl border border-surface-3 px-3 py-1.5 font-semibold text-text-muted hover:text-text-primary"
            >
              Reset
            </button>
          </div>
        </>
      )}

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

      <p className="text-[10px] text-text-muted">{grade.disclaimer}</p>
    </section>
  );
};

export default VolatilityReplayArena;
