import { describe, expect, it } from 'vitest';
import { buildAdvanceTaxReminders } from '@/lib/nativeNotifications';
import { parseBankCsvAsync, runMonteCarloAsync } from '@/services/workerBridge';

describe('Phase 1 utilities & worker fallbacks', () => {
  it('generates 4 future Indian advance-tax reminders 72h before due dates', () => {
    const now = new Date('2026-04-01T10:00:00+05:30');
    const reminders = buildAdvanceTaxReminders(now);
    expect(reminders).toHaveLength(4);
    for (const r of reminders) {
      expect(r.scheduledAt.getTime()).toBeGreaterThan(now.getTime());
      expect(r.kind).toBe('advance_tax');
    }
  });

  it('runs bank CSV parsing via workerBridge fallback cleanly in Node', async () => {
    const csv = 'Date,Narration,Withdrawal Amt.,Deposit Amt.\n01/12/2026,UPI-SWIGGY,450.00,\n';
    const rows = await parseBankCsvAsync(csv, 'hdfc');
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[0].amount).toBe(450);
  });

  it('runs deterministic seeded Monte Carlo via workerBridge fallback in Node', async () => {
    const res = await runMonteCarloAsync({
      startValue: 100000,
      years: 5,
      paths: 100,
      driftAnnual: 0.11,
      volAnnual: 0.15,
      seed: 42,
    });
    const last = res.p50.length - 1;
    expect(res.p50[last]).toBeGreaterThan(res.p10[last]);
    expect(res.p90[last]).toBeGreaterThan(res.p50[last]);
  });
});
