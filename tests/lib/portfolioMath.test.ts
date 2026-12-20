import { describe, it, expect } from 'vitest';
import {
  computeXIRR,
  computeHoldingMetrics,
  analyzePortfolioConcentration,
  computeTradeExpectancy,
} from '@/lib/portfolioMath';

describe('computeXIRR', () => {
  it('returns annualized return for a simple one-year gain', () => {
    const rate = computeXIRR([
      { amount: -100000, date: new Date('2025-01-01') },
      { amount: 120000, date: new Date('2026-01-01') },
    ]);
    expect(rate).not.toBeNull();
    expect(rate!).toBeCloseTo(0.2, 2);
  });

  it('handles SIP cashflows and returns finite positive rate', () => {
    const flows = [];
    for (let m = 0; m < 12; m++) {
      flows.push({ amount: -10000, date: new Date(2025, m, 1) });
    }
    flows.push({ amount: 130000, date: new Date(2026, 0, 1) });
    const rate = computeXIRR(flows);
    expect(rate).not.toBeNull();
    expect(Number.isFinite(rate!)).toBe(true);
    expect(rate!).toBeGreaterThan(0);
  });

  it('returns null when all cashflows share a sign', () => {
    expect(computeXIRR([{ amount: 100, date: new Date('2025-01-01') }])).toBeNull();
    expect(computeXIRR([])).toBeNull();
  });
});

describe('computeHoldingMetrics', () => {
  it('computes invested, current, pnl and pct', () => {
    expect(computeHoldingMetrics({ quantity: 10, avgPrice: 100, currentPrice: 150 })).toEqual({
      investedValue: 1000,
      currentValue: 1500,
      pnl: 500,
      pnlPct: 50,
    });
  });

  it('handles null price without fabricating numbers', () => {
    const m = computeHoldingMetrics({ quantity: 10, avgPrice: 100, currentPrice: null });
    expect(m.currentValue).toBeNull();
    expect(m.pnl).toBeNull();
    expect(m.pnlPct).toBeNull();
    expect(m.investedValue).toBe(1000);
  });

  it('never divides by zero', () => {
    const m = computeHoldingMetrics({ quantity: 0, avgPrice: 0, currentPrice: 100 });
    expect(m.investedValue).toBe(0);
    expect(m.pnlPct).toBe(0);
    expect(Number.isNaN(m.pnlPct)).toBe(false);
  });
});

describe('analyzePortfolioConcentration', () => {
  const holdings = [
    { symbol: 'RELIANCE.NS', name: 'Reliance', sector: 'Energy', currentValue: 600000, targetAllocationPct: 30 },
    { symbol: 'TCS.NS', name: 'TCS', sector: 'IT', currentValue: 200000, targetAllocationPct: 30 },
    { symbol: 'INFY.NS', name: 'Infosys', sector: 'IT', currentValue: 200000, targetAllocationPct: 40 },
  ];

  it('computes sector weights summing to 100', () => {
    const res = analyzePortfolioConcentration(holdings as any);
    const total = res.sectorWeights.reduce((s, x) => s + x.pct, 0);
    expect(total).toBeCloseTo(100, 0);
    const energy = res.sectorWeights.find((s) => s.sector === 'Energy');
    expect(energy?.pct).toBeCloseTo(60, 0);
  });

  it('warns on single-holding and sector concentration', () => {
    const res = analyzePortfolioConcentration(holdings as any);
    expect(res.warnings.length).toBeGreaterThan(0);
    expect(res.warnings.join(' ')).toMatch(/RELIANCE|concentration/i);
  });

  it('produces rebalance hints toward target allocation', () => {
    const res = analyzePortfolioConcentration(holdings as any);
    const rel = res.rebalanceHints.find((h) => h.symbol === 'RELIANCE.NS');
    expect(rel).toBeDefined();
    expect(rel!.deltaInr).toBeLessThan(0); // over-allocated → trim
  });
});

describe('computeTradeExpectancy', () => {
  const trades = [
    { direction: 'long', entryPrice: 100, exitPrice: 120, quantity: 10, fees: 0 }, // +200
    { direction: 'long', entryPrice: 100, exitPrice: 90, quantity: 10, fees: 0 }, // -100
    { direction: 'short', entryPrice: 100, exitPrice: 80, quantity: 10, fees: 0 }, // +200
    { direction: 'short', entryPrice: 100, exitPrice: 110, quantity: 10, fees: 0 }, // -100
  ];

  it('includes both long and short P&L correctly', () => {
    const res = computeTradeExpectancy(trades as any);
    expect(res.totalPnl).toBe(200);
    expect(res.winRate).toBeCloseTo(0.5, 5);
    expect(res.avgWin).toBeCloseTo(200, 5);
    expect(res.avgLoss).toBeCloseTo(100, 5);
  });

  it('computes expectancy as P(win)*avgWin - P(loss)*avgLoss', () => {
    const res = computeTradeExpectancy(trades as any);
    expect(res.expectancy).toBeCloseTo(50, 5);
  });

  it('returns zeros for no trades', () => {
    const res = computeTradeExpectancy([]);
    expect(res).toEqual({ winRate: 0, avgWin: 0, avgLoss: 0, expectancy: 0, totalPnl: 0 });
  });

  it('deducts fees', () => {
    const res = computeTradeExpectancy([
      { direction: 'long', entryPrice: 100, exitPrice: 120, quantity: 10, fees: 50 },
    ]);
    expect(res.totalPnl).toBe(150);
  });
});
