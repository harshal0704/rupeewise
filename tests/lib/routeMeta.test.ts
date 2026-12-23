import { describe, it, expect } from 'vitest';
import { getRouteTitle } from '@/lib/routeMeta';

describe('getRouteTitle', () => {
  it('returns page-specific titles for known routes', () => {
    expect(getRouteTitle('/')).toBe('Dashboard · RupeeWise');
    expect(getRouteTitle('/expenses')).toBe('Expense Book · RupeeWise');
    expect(getRouteTitle('/stocks')).toBe('Market Hub · RupeeWise');
    expect(getRouteTitle('/learn')).toBe('Academy · RupeeWise');
    expect(getRouteTitle('/welcome')).toBe('Welcome · RupeeWise');
  });

  it('handles stock detail routes and trailing slashes', () => {
    expect(getRouteTitle('/stock/RELIANCE.NS')).toBe('Stock Details · RupeeWise');
    expect(getRouteTitle('/settings/')).toBe('Settings · RupeeWise');
  });

  it('falls back to the brand title for unknown paths', () => {
    expect(getRouteTitle('/does-not-exist')).toBe(
      'RupeeWise — Premium Financial Intelligence for India'
    );
    expect(getRouteTitle('')).toBe('Dashboard · RupeeWise');
  });
});
