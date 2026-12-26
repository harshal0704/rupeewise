import { computeTradeExpectancy } from './portfolioMath';

/**
 * Historical Volatility Paper-Replay Arena engine.
 * Lets users practice position sizing & risk management on past market bars
 * using ₹10,00,000 virtual capital — strictly educational simulation.
 */

export interface ReplayBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface ReplayFill {
  barIndex: number;
  side: 'long' | 'short';
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  fees: number;
}

export interface ReplayGrade {
  startingCapital: number;
  endingCapital: number;
  netPnl: number;
  returnPct: number;
  maxDrawdownPct: number;
  winRatePct: number;
  expectancy: number;
  profitFactor: number | null;
  tradeCount: number;
  disciplineGrade: 'A' | 'B' | 'C' | 'D';
  disclaimer: string;
}

export const REPLAY_REGIMES = [
  { id: 'covid_2020_crash', label: 'Sharp Drawdown Regime (Mar 2020)', symbol: '^NSEI', blindLabel: 'Regime Alpha' },
  { id: 'bull_2021', label: 'Trend Breakout Regime (2021)', symbol: '^NSEI', blindLabel: 'Regime Beta' },
  { id: 'choppy_2022', label: 'Sideways Mean-Reverting Regime (2022)', symbol: '^NSEI', blindLabel: 'Regime Gamma' },
  { id: 'election_2024', label: 'Event Volatility Regime (Jun 2024)', symbol: '^NSEI', blindLabel: 'Regime Delta' },
] as const;

export function gradeReplaySession(
  fills: ReplayFill[],
  startingCapital = 1_000_000
): ReplayGrade {
  const expectancyRes = computeTradeExpectancy(
    fills.map((f) => ({
      direction: f.side,
      entryPrice: f.entryPrice,
      exitPrice: f.exitPrice,
      quantity: f.quantity,
      fees: f.fees,
    }))
  );

  let equity = startingCapital;
  let peak = startingCapital;
  let maxDdPct = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  for (const f of fills) {
    const gross =
      f.side === 'long'
        ? (f.exitPrice - f.entryPrice) * f.quantity
        : (f.entryPrice - f.exitPrice) * f.quantity;
    const net = gross - f.fees;
    if (net > 0) grossProfit += net;
    else if (net < 0) grossLoss += Math.abs(net);
    equity += net;
    if (equity > peak) peak = equity;
    const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
    if (dd > maxDdPct) maxDdPct = dd;
  }

  const netPnl = Math.round((equity - startingCapital) * 100) / 100;
  const returnPct = startingCapital > 0 ? Math.round((netPnl / startingCapital) * 10000) / 100 : 0;
  const pf = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? null : 0;
  let disciplineGrade: ReplayGrade['disciplineGrade'] = 'C';
  if (maxDdPct <= 8 && expectancyRes.expectancy > 0 && (pf === null || pf >= 1.5)) disciplineGrade = 'A';
  else if (maxDdPct <= 15 && expectancyRes.expectancy >= 0) disciplineGrade = 'B';
  else if (maxDdPct > 25 || returnPct < -15) disciplineGrade = 'D';

  return {
    startingCapital,
    endingCapital: Math.round(equity * 100) / 100,
    netPnl,
    returnPct,
    maxDrawdownPct: Math.round(maxDdPct * 100) / 100,
    winRatePct: Math.round(expectancyRes.winRate * 10000) / 100,
    expectancy: Math.round(expectancyRes.expectancy * 100) / 100,
    profitFactor: pf === null ? null : Math.round(pf * 100) / 100,
    tradeCount: fills.length,
    disciplineGrade,
    disclaimer: 'Historical Simulation — Paper Capital Only — Not Investment Advice.',
  };
}
