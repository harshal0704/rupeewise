import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from '@/api/_lib/http';
import { createFakeSql, createRes, type RecordedQuery } from './testUtils';

const H = vi.hoisted(() => ({
  userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
  calls: [] as RecordedQuery[],
  existingHashes: new Set<string>(),
}));

vi.mock('@/api/_lib/auth', async () => {
  const { HttpError } = await import('@/api/_lib/http');
  return {
    requireAuth: vi.fn(async (req: any) => {
      if (!req?.headers?.authorization) {
        throw new HttpError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      return { userId: H.userId };
    }),
  };
});

vi.mock('@/api/_lib/db', () => ({
  getDb: () => H.sql,
}));

import transactionsHandler from '@/api/_routes/transactions';

const AUTH_HEADERS = { authorization: 'Bearer test-token' };

function request(method: string, body?: unknown, url = 'https://app.test/api/transactions'): ApiRequest {
  return { method, url, headers: AUTH_HEADERS, body } as unknown as ApiRequest;
}

function rowFromPayload(item: Record<string, any>, userId: string, index: number) {
  return {
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    user_id: userId,
    account_id: item.account_id ?? null,
    date: item.date,
    merchant: item.merchant,
    amount: item.amount,
    category: item.category,
    type: item.type,
    payment_method: item.payment_method,
    notes: item.notes ?? null,
    is_recurring: Boolean(item.is_recurring),
    is_sample: Boolean(item.is_sample),
    external_hash: item.external_hash ?? null,
    created_at: '2026-12-20T06:00:00.000Z',
  };
}

describe('/api/transactions', () => {
  beforeEach(() => {
    H.existingHashes = new Set();
    const fake = createFakeSql((text, params) => {
      if (/select external_hash from public\.transactions/i.test(text)) {
        let requested: string[] = [];
        try {
          requested = JSON.parse(String(params[1]));
        } catch {
          requested = [];
        }
        return requested
          .filter((hash) => H.existingHashes.has(hash))
          .map((hash) => ({ external_hash: hash }));
      }
      if (/insert into public\.transactions/i.test(text)) {
        const payload = JSON.parse(String(params[1])) as Array<Record<string, any>>;
        return payload.map((item, index) =>
          rowFromPayload(item, String(params[0]), index)
        );
      }
      if (/select .* from public\.transactions where id =/i.test(text)) {
        return [];
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;
  });

  it('creates a transaction scoped to the authenticated user, ignoring a spoofed userId', async () => {
    const res = createRes();
    const spoofedUserId = '11111111-1111-4111-8111-111111111111';
    await transactionsHandler(
      request('POST', {
        userId: spoofedUserId,
        date: '2026-12-19',
        merchant: 'Swiggy',
        amount: 320.5,
        category: 'Dining',
        type: 'debit',
        paymentMethod: 'UPI',
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json.transaction).toMatchObject({
      userId: H.userId,
      merchant: 'Swiggy',
      amount: 320.5,
      category: 'Dining',
      type: 'debit',
      paymentMethod: 'UPI',
    });
    expect(res.json.transaction.userId).not.toBe(spoofedUserId);
    expect(JSON.stringify(H.calls)).not.toContain(spoofedUserId);

    const insert = H.calls.find((c) => /insert into public\.transactions/i.test(c.text));
    expect(insert).toBeTruthy();
    expect(insert?.params[0]).toBe(H.userId);
  });

  it('bulk inserts skip duplicate external_hash rows and duplicates within the batch', async () => {
    H.existingHashes = new Set(['existing-hash-1']);
    const res = createRes();
    const base = {
      date: '2026-12-18',
      merchant: 'Zepto',
      amount: 499,
      category: 'Groceries',
      type: 'debit',
      paymentMethod: 'UPI',
    };
    await transactionsHandler(
      request('POST', {
        transactions: [
          base,
          { ...base }, // same content → same deterministic hash, deduped in-batch
          { ...base, merchant: 'Airtel Fiber', amount: 799, externalHash: 'existing-hash-1' },
          { ...base, merchant: 'Uber', amount: 240, externalHash: 'fresh-hash-2' },
        ],
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    // 4 inputs: 1 in-batch duplicate + 1 already-existing hash are skipped.
    expect(res.json).toMatchObject({ created: 2, skipped: 2 });
    expect(res.json.transactions).toHaveLength(2);
    expect(res.json.transactions[0]).toMatchObject({
      userId: H.userId,
      merchant: 'Zepto',
      amount: 499,
    });
    expect(res.json.transactions[1]).toMatchObject({
      userId: H.userId,
      merchant: 'Uber',
      amount: 240,
    });

    const inserts = H.calls.filter((c) => /insert into public\.transactions/i.test(c.text));
    expect(inserts).toHaveLength(1);
    expect(inserts[0].params[0]).toBe(H.userId);
    const payload = JSON.parse(String(inserts[0].params[1])) as Array<Record<string, any>>;
    expect(payload).toHaveLength(2);
    expect(payload[0]).toMatchObject({ merchant: 'Zepto', amount: 499 });
    expect(typeof payload[0].external_hash).toBe('string');
    expect(payload[0].external_hash.length).toBeGreaterThanOrEqual(12);
  });

  it('returns paginated transactions for the authenticated user', async () => {
    const fake = createFakeSql((text) => {
      if (/select count\(\*\)::int as count/i.test(text)) return [{ count: 1 }];
      if (/from public\.transactions/i.test(text) && /limit/i.test(text)) {
        return [
          {
            id: '00000000-0000-4000-8000-000000000001',
            user_id: H.userId,
            date: '2026-12-19',
            merchant: 'Swiggy',
            amount: '320.50',
            category: 'Dining',
            type: 'debit',
            payment_method: 'UPI',
            is_recurring: false,
            is_sample: false,
          },
        ];
      }
      return [];
    });
    H.sql = fake.sql;

    const res = createRes();
    await transactionsHandler(
      { method: 'GET', url: 'https://app.test/api/transactions?page=1&limit=20', headers: AUTH_HEADERS } as unknown as ApiRequest,
      res
    );
    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({ total: 1, page: 1, limit: 20, hasMore: false });
    expect(res.json.transactions[0]).toMatchObject({ merchant: 'Swiggy', amount: 320.5 });
  });

  it('rejects creating a transaction linked to another user account', async () => {
    const foreignAccountId = '22222222-2222-4222-8222-222222222222';
    const fake = createFakeSql((text) => {
      if (/from public\.bank_accounts/i.test(text)) return [];
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;

    const res = createRes();
    await transactionsHandler(
      request('POST', {
        date: '2026-12-19',
        merchant: 'Swiggy',
        amount: 250,
        category: 'Dining',
        type: 'debit',
        paymentMethod: 'UPI',
        accountId: foreignAccountId,
      }),
      res
    );

    expect(res.statusCode).toBe(404);
    expect(res.json.code).toBe('ACCOUNT_NOT_FOUND');
    expect(H.calls.some((c) => /insert into public\.transactions/i.test(c.text))).toBe(false);
  });
});
