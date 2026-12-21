import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from '@/api/_lib/http';
import { createFakeSql, createRes, type RecordedQuery } from './testUtils';

const H = vi.hoisted(() => ({
  userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
  calls: [] as RecordedQuery[],
  blobDel: vi.fn(async () => undefined),
}));

vi.mock('@vercel/blob', () => ({ del: H.blobDel }));

vi.mock('@/api/_lib/auth', async () => {
  const { HttpError } = await import('@/api/_lib/http');
  return {
    requireAuth: vi.fn(async (req: any) => {
      if (!req?.headers?.authorization) {
        throw new HttpError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      return { userId: H.userId, email: 'asha@example.in' };
    }),
  };
});

vi.mock('@/api/_lib/db', () => ({
  getDb: () => H.sql,
}));

import accountHandler from '@/api/_routes/account/index';

const AUTH_HEADERS = { authorization: 'Bearer test-token' };

function request(
  method: string,
  body?: unknown,
  headers: Record<string, string | undefined> = AUTH_HEADERS
): ApiRequest {
  return { method, headers, body } as unknown as ApiRequest;
}

describe('DELETE /api/account', () => {
  const savedEnv: Record<string, string | undefined> = {};
  const envKeys = [
    'BLOB_READ_WRITE_TOKEN',
    'NEON_PROJECT_ID',
    'NEON_BRANCH_ID',
    'NEON_API_KEY',
  ];
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    for (const key of envKeys) {
      savedEnv[key] = process.env[key];
    }
    process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_test_token';
    process.env.NEON_PROJECT_ID = 'proj_test_1';
    process.env.NEON_BRANCH_ID = 'br_test_1';
    process.env.NEON_API_KEY = 'neon_admin_test_key';

    H.blobDel.mockClear();
    const fake = createFakeSql((text) => {
      if (/select blob_key from public\.itr_documents/i.test(text)) {
        return [{ blob_key: 'itr/user-a/form16.pdf' }];
      }
      if (/select blob_key from public\.invoices/i.test(text)) {
        return [{ blob_key: 'inv/user-a/inv-1.pdf' }, { blob_key: null }];
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;

    fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    for (const key of envKeys) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
    vi.unstubAllGlobals();
  });

  it('rejects requests without a valid auth token with 401', async () => {
    const res = createRes();
    await accountHandler(request('DELETE', { confirm: 'DELETE' }, {}), res);
    expect(res.statusCode).toBe(401);
    expect(res.json.code).toBe('UNAUTHORIZED');
    expect(H.calls).toHaveLength(0);
  });

  it('requires the explicit DELETE confirmation token', async () => {
    const res = createRes();
    await accountHandler(request('DELETE', { confirm: 'delete' }), res);
    expect(res.statusCode).toBe(400);
    expect(res.json.code).toBe('VALIDATION_ERROR');
    expect(H.calls).toHaveLength(0);
    expect(H.blobDel).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('deletes all user-owned rows, blobs, and the Neon Auth user', async () => {
    const res = createRes();
    await accountHandler(request('DELETE', { confirm: 'DELETE' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({ deleted: true, authDeleted: true, blobsDeleted: 2 });

    const deleteCalls = H.calls.filter((c) => /^delete from public\./i.test(c.text));
    const tables = new Set(
      deleteCalls
        .map((c) => /^delete from public\.([a-z_]+)/i.exec(c.text)?.[1])
        .filter(Boolean)
    );
    for (const table of [
      'profiles',
      'user_preferences',
      'bank_accounts',
      'loans',
      'transactions',
      'split_entries',
      'budgets',
      'recurring_transactions',
      'goals',
      'portfolio_holdings',
      'portfolio_snapshots',
      'watchlist',
      'price_alerts',
      'paper_trades',
      'strategies',
      'tax_records',
      'itr_documents',
      'invoices',
      'chat_messages',
      'courses',
      'challenges',
      'notifications',
      'ai_usage_log',
    ]) {
      expect(tables.has(table), `missing delete for ${table}`).toBe(true);
    }
    // Every delete is scoped to the authenticated user (never a client-supplied id).
    for (const call of deleteCalls) {
      expect(call.params).toContain(H.userId);
    }

    expect(H.blobDel).toHaveBeenCalledTimes(1);
    const deletedKeys = (H.blobDel.mock.calls[0] as unknown[])[0];
    expect(deletedKeys).toEqual(
      expect.arrayContaining(['itr/user-a/form16.pdf', 'inv/user-a/inv-1.pdf'])
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      `https://console.neon.tech/api/v2/projects/proj_test_1/branches/br_test_1/auth/users/${H.userId}`
    );
    expect(init.method).toBe('DELETE');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer neon_admin_test_key');
  });
});
