import { describe, it, expect } from 'vitest';
import { computeBacktestMetrics, runMonteCarlo } from '@/lib/simulationMath';

describe('computeBacktestMetrics', () => {
  it('computes total return and max drawdown on a rising curve', () => {
    const curve = [100, 110, 120, 115, 130, 140];
    const res = computeBacktestMetrics(curve);
    expect(res.totalReturnPct).toBeCloseTo(40, 5);
    expect(res.maxDrawdownPct).toBeCloseTo((120 - 115) / 120 * 100, 5);
    expect(Number.isFinite(res.cagrPct)).toBe(true);
    expect(Number.isFinite(res.annualizedSharpe)).toBe(true);
    expect(res.annualizedSharpe).toBeGreaterThan(0);
  });

  it('handles flat and empty curves without NaN', () => {
    expect(computeBacktestMetrics([]).totalReturnPct).toBe(0);
    const flat = computeBacktestMetrics([100, 100, 100, 100]);
    expect(flat.totalReturnPct).toBe(0);
    expect(flat.annualizedSharpe).toBe(0);
    expect(Number.isNaN(flat.cagrPct)).toBe(false);
  });

  it('reports negative returns for a falling curve', () => {
    const res = computeBacktestMetrics([100, 90, 80]);
    expect(res.totalReturnPct).toBeLessThan(0);
    expect(res.maxDrawdownPct).toBeGreaterThan(0);
  });
});

describe('runMonteCarlo', () => {
  const params = {
    startValue: 100000,
    driftAnnual: 0.12,
    volAnnual: 0.18,
    years: 5,
    paths: 200,
    seed: 42,
  };

  it('is deterministic for a fixed seed', () => {
    const a = runMonteCarlo(params);
    const b = runMonteCarlo(params);
    expect(a.medianFinal).toBe(b.medianFinal);
    expect(a.p50).toEqual(b.p50);
  });

  it('returns ordered quantiles of the right length', () => {
    const res = runMonteCarlo(params);
    expect(res.p10).toHaveLength(params.years * 12 + 1);
    expect(res.p50).toHaveLength(params.years * 12 + 1);
    expect(res.p90).toHaveLength(params.years * 12 + 1);
    for (let i = 0; i < res.p50.length; i++) {
      expect(res.p10[i]).toBeLessThanOrEqual(res.p50[i]);
      expect(res.p50[i]).toBeLessThanOrEqual(res.p90[i]);
      expect(Number.isFinite(res.p10[i])).toBe(true);
    }
    expect(res.medianFinal).toBe(res.p50[res.p50.length - 1]);
  });

  it('defaults to 1000 paths and stays finite', () => {
    const res = runMonteCarlo({ startValue: 1000, driftAnnual: 0.1, volAnnual: 0.2, years: 1, seed: 7 });
    expect(res.medianFinal).toBeGreaterThan(0);
    expect(Number.isFinite(res.medianFinal)).toBe(true);
  });

  it('a median positive-drift path beats a negative-drift one', () => {
    const up = runMonteCarlo({ ...params, driftAnnual: 0.15, volAnnual: 0.1, seed: 1 });
    const down = runMonteCarlo({ ...params, driftAnnual: -0.05, volAnnual: 0.1, seed: 1 });
    expect(up.medianFinal).toBeGreaterThan(down.medianFinal);
  });
});
