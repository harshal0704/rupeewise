import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from '@/api/_lib/http';
import { createFakeSql, createRes } from './testUtils';

const H = vi.hoisted(() => ({
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
  userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
}));

vi.mock('@/api/_lib/db', () => ({ getDb: () => H.sql }));

import { canonicalJsonHash, readIdempotencyKey, withIdempotency } from '@/api/_lib/idempotency';
import {
  enforcePublicRateLimit,
  enforceWriteRateLimit,
  hashIpForRateLimit,
  resetPublicRateLimitsForTests,
} from '@/api/_lib/rateLimit';
import { HttpError } from '@/api/_lib/http';

function makeReq(headers: Record<string, string> = {}): ApiRequest {
  return {
    method: 'POST',
    headers,
    url: '/api/transactions',
  } as unknown as ApiRequest;
}

describe('idempotency helper', () => {
  beforeEach(() => {
    resetPublicRateLimitsForTests();
  });

  it('computes identical canonical hash regardless of object key order', () => {
    const h1 = canonicalJsonHash({ b: 2, a: { z: 9, y: 1 } });
    const h2 = canonicalJsonHash({ a: { y: 1, z: 9 }, b: 2 });
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
  });

  it('validates Idempotency-Key header format and rejects malformed values', () => {
    expect(readIdempotencyKey(makeReq({}))).toBeNull();
    expect(readIdempotencyKey(makeReq({ 'Idempotency-Key': 'abc-12345678' }))).toBe('abc-12345678');
    expect(() => readIdempotencyKey(makeReq({ 'Idempotency-Key': 'short' }))).toThrow(HttpError);
    expect(() => readIdempotencyKey(makeReq({ 'Idempotency-Key': 'bad key with spaces!' }))).toThrow(HttpError);
  });

  it('executes once, replays completed response, rejects payload mismatch, and rejects in-flight races', async () => {
    const store = new Map<string, {
      request_hash: string;
      status: 'in_progress' | 'completed';
      response_status: number | null;
      response_body: unknown;
      expires_at: string;
    }>();

    const fake = createFakeSql((text, params) => {
      if (/insert into public\.idempotency_keys/i.test(text)) {
        const [userId, endpoint, key, hash] = params as string[];
        const pk = `${userId}|${endpoint}|${key}`;
        if (store.has(pk)) return [];
        store.set(pk, {
          request_hash: hash,
          status: 'in_progress',
          response_status: null,
          response_body: null,
          expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        });
        return [{ idempotency_key: key }];
      }
      if (/select .* from public\.idempotency_keys/i.test(text)) {
        const [userId, endpoint, key] = params as string[];
        const row = store.get(`${userId}|${endpoint}|${key}`);
        return row ? [row] : [];
      }
      if (/update public\.idempotency_keys/i.test(text)) {
        const [statusCode, bodyJson, userId, endpoint, key] = params as [number, string, string, string, string];
        const row = store.get(`${userId}|${endpoint}|${key}`);
        if (row) {
          row.status = 'completed';
          row.response_status = statusCode;
          row.response_body = JSON.parse(bodyJson);
        }
        return [];
      }
      if (/delete from public\.idempotency_keys/i.test(text)) {
        const [userId, endpoint, key] = params as string[];
        store.delete(`${userId}|${endpoint}|${key}`);
        return [];
      }
      return [];
    });
    H.sql = fake.sql;

    const req = makeReq({ 'Idempotency-Key': 'tx-offline-0001' });
    const res1 = createRes();
    let executions = 0;
    const first = await withIdempotency(
      req,
      res1,
      { userId: H.userId, endpoint: 'transactions:POST', payload: { amount: 500, merchant: 'Chai' } },
      async () => {
        executions += 1;
        return { body: { transaction: { id: 't1', amount: 500 } } };
      }
    );
    expect(executions).toBe(1);
    expect(first).toEqual({ transaction: { id: 't1', amount: 500 } });

    // Second call with identical payload replays exact response without re-running execute
    const res2 = createRes();
    const replayed = await withIdempotency(
      req,
      res2,
      { userId: H.userId, endpoint: 'transactions:POST', payload: { merchant: 'Chai', amount: 500 } },
      async () => {
        executions += 1;
        return { body: { transaction: { id: 't2', amount: 500 } } };
      }
    );
    expect(executions).toBe(1);
    expect(replayed).toEqual({ transaction: { id: 't1', amount: 500 } });
    expect(res2.headers['idempotency-replayed']).toBe('true');

    // Different payload with same key -> 409 conflict
    await expect(
      withIdempotency(
        req,
        createRes(),
        { userId: H.userId, endpoint: 'transactions:POST', payload: { amount: 999, merchant: 'Chai' } },
        async () => ({ body: {} })
      )
    ).rejects.toMatchObject({ status: 409, code: 'IDEMPOTENCY_CONFLICT' });

    // Simulate in-flight concurrent request -> 409 IDEMPOTENCY_IN_FLIGHT
    const inflightKey = 'tx-offline-inflight';
    store.set(`${H.userId}|transactions:POST|${inflightKey}`, {
      request_hash: canonicalJsonHash({ amount: 100 }),
      status: 'in_progress',
      response_status: null,
      response_body: null,
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    });
    const res3 = createRes();
    await expect(
      withIdempotency(
        makeReq({ 'Idempotency-Key': inflightKey }),
        res3,
        { userId: H.userId, endpoint: 'transactions:POST', payload: { amount: 100 } },
        async () => ({ body: {} })
      )
    ).rejects.toMatchObject({ status: 409, code: 'IDEMPOTENCY_IN_FLIGHT' });
    expect(res3.headers['retry-after']).toBe('2');
  });

  it('cleans up in_progress row on handler failure so client can retry safely', async () => {
    const deleted: string[] = [];
    const fake = createFakeSql((text, params) => {
      if (/insert into public\.idempotency_keys/i.test(text)) return [{ idempotency_key: params[2] }];
      if (/delete from public\.idempotency_keys/i.test(text)) {
        deleted.push(String(params[2]));
        return [];
      }
      return [];
    });
    H.sql = fake.sql;

    await expect(
      withIdempotency(
        makeReq({ 'Idempotency-Key': 'tx-fail-retry-1' }),
        createRes(),
        { userId: H.userId, endpoint: 'transactions:POST', payload: { amount: 42 } },
        async () => {
          throw new Error('db hiccup');
        }
      )
    ).rejects.toThrow('db hiccup');
    expect(deleted).toEqual(['tx-fail-retry-1']);
  });
});

describe('shared DB write and public IP rate limits', () => {
  const prevUpstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevUpstashTok = process.env.UPSTASH_REDIS_REST_TOKEN;

  beforeEach(() => {
    resetPublicRateLimitsForTests();
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (prevUpstashUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = prevUpstashUrl;
    if (prevUpstashTok !== undefined) process.env.UPSTASH_REDIS_REST_TOKEN = prevUpstashTok;
  });

  it('hashes raw client IP before DB storage so PII IPs never persist', () => {
    const hashed = hashIpForRateLimit('203.0.113.42');
    expect(hashed).not.toContain('203.0.113.42');
    expect(hashed).toMatch(/^[a-f0-9]{24}$/);
  });

  it('enforces atomic DB bucket limits for writes', async () => {
    let hits = 0;
    const fake = createFakeSql((text) => {
      if (/insert into public\.rate_limit_buckets/i.test(text)) {
        hits += 1;
        return [{ hit_count: hits }];
      }
      return [];
    });
    H.sql = fake.sql;

    await enforceWriteRateLimit(createRes(), {
      userId: H.userId,
      endpoint: 'write:accounts',
      limit: 2,
      windowSeconds: 60,
    });
    await enforceWriteRateLimit(createRes(), {
      userId: H.userId,
      endpoint: 'write:accounts',
      limit: 2,
      windowSeconds: 60,
    });

    const res3 = createRes();
    await expect(
      enforceWriteRateLimit(res3, {
        userId: H.userId,
        endpoint: 'write:accounts',
        limit: 2,
        windowSeconds: 60,
      })
    ).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED' });
    expect(res3.headers['retry-after']).toBeTruthy();
  });

  it('falls back cleanly to in-memory limiter if DB throws on public market reads', async () => {
    const fake = createFakeSql(() => {
      throw new Error('connection timeout');
    });
    H.sql = fake.sql;

    const req = makeReq({ 'x-forwarded-for': '198.51.100.7' });
    await enforcePublicRateLimit(req, createRes(), 'market:indices', 1, 60);
    await expect(
      enforcePublicRateLimit(req, createRes(), 'market:indices', 1, 60)
    ).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED' });
  });
});
