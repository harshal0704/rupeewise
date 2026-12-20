import { describe, it, expect } from 'vitest';
import { formatINR, safeUrl, isMarketOpenIST, getNseMarketStatus } from '@/lib/format';

describe('formatINR', () => {
  it('formats Indian digit grouping', () => {
    expect(formatINR(1275000)).toBe('₹12,75,000');
    expect(formatINR(127500)).toBe('₹1,27,500');
  });

  it('handles negative and signed values', () => {
    expect(formatINR(-3200)).toBe('-₹3,200');
    expect(formatINR(42180, { signed: true })).toBe('+₹42,180');
    expect(formatINR(-42180, { signed: true })).toBe('-₹42,180');
  });

  it('formats compact Indian units', () => {
    expect(formatINR(14200000, { compact: true })).toBe('₹1.42 Cr');
    expect(formatINR(127500, { compact: true })).toBe('₹1.28 L');
    expect(formatINR(9500, { compact: true })).toBe('₹9,500');
  });

  it('formats USD with dollar sign', () => {
    expect(formatINR(1234.5, { currency: 'USD' })).toBe('$1,234.50');
  });

  it('formats zero', () => {
    expect(formatINR(0)).toBe('₹0');
  });

  it('never returns NaN', () => {
    expect(formatINR(Number.NaN)).toBe('₹0');
  });
});

describe('safeUrl', () => {
  it('rejects javascript: and data: schemes', () => {
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeUrl('vbscript:msgbox(1)')).toBeNull();
  });

  it('allows http and https only', () => {
    expect(safeUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(safeUrl('http://example.com')).toBe('http://example.com');
    expect(safeUrl('/relative/path')).toBeNull();
    expect(safeUrl('mailto:x@y.com')).toBeNull();
  });

  it('rejects blank input', () => {
    expect(safeUrl('')).toBeNull();
    expect(safeUrl('   ')).toBeNull();
  });
});

describe('NSE market status', () => {
  it('is open during a normal trading Monday', () => {
    // 21 Dec 2026 is a Monday
    const now = new Date('2026-12-21T10:00:00+05:30');
    expect(getNseMarketStatus(now).status).toBe('open');
    expect(isMarketOpenIST(now)).toBe(true);
  });

  it('is pre-open between 09:00 and 09:15 IST', () => {
    expect(getNseMarketStatus(new Date('2026-12-21T09:05:00+05:30')).status).toBe('pre_open');
  });

  it('is closed after 15:30 IST', () => {
    const status = getNseMarketStatus(new Date('2026-12-21T16:00:00+05:30'));
    expect(status.status).toBe('closed');
    expect(status.nextOpenLabel.length).toBeGreaterThan(0);
  });

  it('is closed on weekends', () => {
    expect(getNseMarketStatus(new Date('2026-12-26T10:00:00+05:30')).status).toBe('closed');
  });

  it('is holiday on Republic Day', () => {
    expect(getNseMarketStatus(new Date('2026-01-26T10:00:00+05:30')).status).toBe('holiday');
    expect(isMarketOpenIST(new Date('2026-01-26T10:00:00+05:30'))).toBe(false);
  });

  it('is holiday on Diwali Laxmi Pujan', () => {
    expect(getNseMarketStatus(new Date('2026-11-08T10:00:00+05:30')).status).toBe('holiday');
  });

  it('is holiday on Independence Day', () => {
    expect(getNseMarketStatus(new Date('2025-08-15T10:00:00+05:30')).status).toBe('holiday');
  });
});
