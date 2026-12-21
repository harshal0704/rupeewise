import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from '@/api/_lib/http';
import { createFakeSql, createRes, type RecordedQuery } from './testUtils';

const H = vi.hoisted(() => ({
  userId: '8d4a4f5a-72bf-4f06-8e0e-1c7cb58a9c2e',
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
  calls: [] as RecordedQuery[],
  limitAllowed: true,
}));

vi.mock('@/api/_lib/auth', () => ({
  requireAuth: vi.fn(async () => ({ userId: H.userId })),
}));

vi.mock('@/api/_lib/db', () => ({
  getDb: () => H.sql,
}));

vi.mock('@/api/_lib/rateLimit', () => ({
  checkRateLimit: vi.fn(async () => ({
    allowed: H.limitAllowed,
    limit: 6,
    remaining: H.limitAllowed ? 5 : 0,
    resetAt: new Date(Date.now() + 60_000),
  })),
}));

import sampleDataHandler from '@/api/_routes/sample-data';

const AUTH_HEADERS = { authorization: 'Bearer test-token' };

beforeEach(() => {
  H.limitAllowed = true;
  const fake = createFakeSql(() => [{ id: 'row-1' }]);
  H.sql = fake.sql;
  H.calls = fake.calls;
});

describe('/api/sample-data', () => {
  it('seeds an Indian salaried sample profile marked is_sample = true', async () => {
    const res = createRes();
    await sampleDataHandler(
      {
        method: 'POST',
        headers: AUTH_HEADERS,
        body: {},
      } as unknown as ApiRequest,
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      seeded: true,
      isSampleSeeded: true,
      financialYear: '2026-27',
      counts: {
        accounts: 3,
        loans: 1,
        holdings: 6,
        goals: 3,
        budgets: 6,
        recurring: 5,
        taxRecords: 1,
      },
    });
    expect(res.json.counts.transactions).toBeGreaterThan(40);

    const texts = H.calls.map((c) => c.text);
    for (const table of [
      'public.profiles',
      'public.bank_accounts',
      'public.loans',
      'public.transactions',
      'public.portfolio_holdings',
      'public.goals',
      'public.budgets',
      'public.recurring_transactions',
      'public.tax_records',
    ]) {
      expect(
        texts.some((t) => new RegExp(`insert into ${table}`, 'i').test(t)),
        `missing seed insert for ${table}`
      ).toBe(true);
    }

    // Transaction batch is JSONB and every sample row carries is_sample = true.
    const txInsert = H.calls.find((c) =>
      /insert into public\.transactions/i.test(c.text)
    );
    expect(txInsert).toBeTruthy();
    expect(txInsert?.params[0]).toBe(H.userId);
    const payload = JSON.parse(String(txInsert?.params[1])) as Array<Record<string, any>>;
    expect(payload.length).toBe(res.json.counts.transactions);
    for (const row of payload) {
      expect(row.is_sample).toBe(true);
      expect(typeof row.merchant).toBe('string');
      expect(row.amount).toBeGreaterThan(0);
      expect(['debit', 'credit']).toContain(row.type);
    }

    const holdingInsert = H.calls.find((c) =>
      /insert into public\.portfolio_holdings/i.test(c.text)
    );
    const holdingText = String(holdingInsert?.text);
    expect(holdingText).toContain('122639');
    expect(holdingText).toContain('120503');
    expect(holdingText).toContain('acquired_at');
    // Every inserted sample row is scoped to the verified auth user.
    const userRows = H.calls.filter((c) =>
      /insert into public\.(bank_accounts|loans|portfolio_holdings|goals)/i.test(c.text)
    );
    for (const call of userRows) {
      expect(call.params).toContain(H.userId);
    }
  });

  it('wipes only is_sample rows and resets profiles.is_sample_seeded', async () => {
    const res = createRes();
    await sampleDataHandler(
      { method: 'DELETE', headers: AUTH_HEADERS } as unknown as ApiRequest,
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({ cleared: true, isSampleSeeded: false });

    const deletes = H.calls.filter((c) => /^delete from public\./i.test(c.text));
    expect(deletes.length).toBe(8);
    for (const call of deletes) {
      expect(call.text).toMatch(/is_sample = true/i);
      expect(call.text).not.toMatch(/tax_records"|ai_usage_log|notifications/i);
      expect(call.params).toContain(H.userId);
    }
    for (const table of [
      'public.transactions',
      'public.goals',
      'public.portfolio_holdings',
      'public.budgets',
      'public.recurring_transactions',
      'public.tax_records',
      'public.loans',
      'public.bank_accounts',
    ]) {
      expect(
        deletes.some((c) => c.text.includes(`delete from ${table}`)),
        `missing sample wipe for ${table}`
      ).toBe(true);
    }

    const profileUpdate = H.calls.find((c) =>
      /update public\.profiles/i.test(c.text)
    );
    expect(profileUpdate?.text).toMatch(/is_sample_seeded = false/i);
    expect(profileUpdate?.params).toContain(H.userId);
  });

  it('returns 429 with Retry-After when the strict limit is exceeded', async () => {
    H.limitAllowed = false;
    const res = createRes();
    await sampleDataHandler(
      { method: 'POST', headers: AUTH_HEADERS, body: {} } as unknown as ApiRequest,
      res
    );
    expect(res.statusCode).toBe(429);
    expect(res.json.code).toBe('RATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(H.calls.filter((c) => /insert into/i.test(c.text))).toHaveLength(0);
  });
});
