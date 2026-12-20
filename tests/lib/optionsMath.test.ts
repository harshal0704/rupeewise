import { describe, it, expect } from 'vitest';
import { analyzeOptionsStrategy } from '@/lib/optionsMath';

describe('analyzeOptionsStrategy', () => {
  it('matches a long straddle payoff (-18 max loss, unlimited profit, breakevens 82 & 118)', () => {
    const res = analyzeOptionsStrategy(
      [
        { type: 'call', action: 'buy', strike: 100, premium: 9, quantity: 1 },
        { type: 'put', action: 'buy', strike: 100, premium: 9, quantity: 1 },
      ],
      100
    );
    expect(res.maxLoss).toBe(-18);
    expect(res.maxProfit).toBe('Unlimited');
    expect(res.breakevens).toHaveLength(2);
    expect(res.breakevens[0]).toBeCloseTo(82, 0);
    expect(res.breakevens[1]).toBeCloseTo(118, 0);
    expect(res.payoffSeries.length).toBeGreaterThan(20);
  });

  it('matches a bull call spread (max loss -6, max profit 4, breakeven 106)', () => {
    const res = analyzeOptionsStrategy(
      [
        { type: 'call', action: 'buy', strike: 100, premium: 8, quantity: 1 },
        { type: 'call', action: 'sell', strike: 110, premium: 2, quantity: 1 },
      ],
      100
    );
    expect(res.maxLoss).toBe(-6);
    expect(res.maxProfit).toBe(4);
    expect(res.breakevens).toHaveLength(1);
    expect(res.breakevens[0]).toBeCloseTo(106, 0);
  });

  it('detects unlimited loss for a naked short call', () => {
    const res = analyzeOptionsStrategy(
      [{ type: 'call', action: 'sell', strike: 100, premium: 5, quantity: 1 }],
      100
    );
    expect(res.maxProfit).toBe(5);
    expect(res.maxLoss).toBe('Unlimited');
  });

  it('handles a long put with bounded profit and known breakeven', () => {
    const res = analyzeOptionsStrategy(
      [{ type: 'put', action: 'buy', strike: 100, premium: 5, quantity: 1 }],
      100
    );
    expect(res.maxProfit).toBe(95);
    expect(res.maxLoss).toBe(-5);
    expect(res.breakevens[0]).toBeCloseTo(95, 0);
  });

  it('deducts optional charges from payoffs', () => {
    const res = analyzeOptionsStrategy(
      [
        { type: 'call', action: 'buy', strike: 100, premium: 8, quantity: 1 },
        { type: 'call', action: 'sell', strike: 110, premium: 2, quantity: 1 },
      ],
      100,
      { chargesTotal: 1 }
    );
    expect(res.maxProfit).toBe(3);
    expect(res.maxLoss).toBe(-7);
  });
});
