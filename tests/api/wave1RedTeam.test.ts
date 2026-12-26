import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from '@/api/_lib/http';
import { createFakeSql, createRes, type RecordedQuery } from './testUtils';

const H = vi.hoisted(() => ({
  userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
  calls: [] as RecordedQuery[],
  rateCalls: [] as Array<{ endpoint: string; limit: number; windowSeconds: number }>,
}));

vi.mock('@/api/_lib/auth', async () => {
  const actual = await vi.importActual<typeof import('@/api/_lib/auth')>('@/api/_lib/auth');
  return {
    ...actual,
    requireAuth: vi.fn(async () => ({ userId: H.userId })),
  };
});

vi.mock('@/api/_lib/db', () => ({ getDb: () => H.sql }));

vi.mock('@/api/_lib/rateLimit', async () => {
  const actual = await vi.importActual<typeof import('@/api/_lib/rateLimit')>(
    '@/api/_lib/rateLimit'
  );
  return {
    ...actual,
    checkRateLimit: vi.fn(async (input: { endpoint: string; limit: number; windowSeconds: number }) => {
      H.rateCalls.push({
        endpoint: input.endpoint,
        limit: input.limit,
        windowSeconds: input.windowSeconds,
      });
      return {
        allowed: true,
        limit: input.limit,
        remaining: Math.max(0, input.limit - 1),
        resetAt: new Date(Date.now() + input.windowSeconds * 1000),
      };
    }),
  };
});

import profileHandler from '@/api/_routes/profile';
import chatHandler from '@/api/_routes/chat';

describe('Wave 1 security & destructive-action red-team checks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    H.rateCalls = [];
    const fake = createFakeSql((text) => {
      if (/from public\.profiles/i.test(text)) return [{ id: H.userId, full_name: 'Asha' }];
      if (/insert into public\.profiles/i.test(text)) {
        return [{ id: H.userId, full_name: 'Asha', avatar_url: 'https://cdn.example.com/a.png' }];
      }
      if (/delete from public\.chat_messages/i.test(text)) return [{ id: 'm1' }];
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'http://insecure.example.com/avatar.png',
  ])('rejects unsafe avatarUrl %s on PUT /api/profile with 400', async (avatarUrl) => {
    const res = createRes();
    await profileHandler(
      {
        method: 'PUT',
        headers: { authorization: 'Bearer tok' },
        body: { avatarUrl },
      } as unknown as ApiRequest,
      res
    );

    expect(res.statusCode).toBe(400);
    expect(res.json.code).toBe('VALIDATION_ERROR');
    expect(H.rateCalls[0]).toMatchObject({ endpoint: 'profile-write', limit: 30 });
    expect(H.calls.some((c) => /insert into public\.profiles/i.test(c.text))).toBe(false);
  });

  it('accepts https avatarUrl on PUT /api/profile', async () => {
    const res = createRes();
    await profileHandler(
      {
        method: 'PUT',
        headers: { authorization: 'Bearer tok' },
        body: { avatarUrl: 'https://cdn.example.com/a.png' },
      } as unknown as ApiRequest,
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json.profile.avatarUrl).toBe('https://cdn.example.com/a.png');
  });

  it('blocks unconfirmed bulk DELETE /api/chat without sessionId or confirmAll', async () => {
    const res = createRes();
    await chatHandler(
      {
        method: 'DELETE',
        url: '/api/chat',
        headers: { authorization: 'Bearer tok' },
        body: {},
      } as unknown as ApiRequest,
      res
    );

    expect(res.statusCode).toBe(400);
    expect(res.json.code).toBe('VALIDATION_ERROR');
    expect(H.rateCalls[0]).toMatchObject({ endpoint: 'chat-write', limit: 120 });
    expect(H.calls.some((c) => /delete from public\.chat_messages/i.test(c.text))).toBe(false);
  });

  it('allows DELETE /api/chat with explicit confirmAll: true or ?all=1 or sessionId', async () => {
    const resBody = createRes();
    await chatHandler(
      {
        method: 'DELETE',
        url: '/api/chat',
        headers: { authorization: 'Bearer tok' },
        body: { confirmAll: true },
      } as unknown as ApiRequest,
      resBody
    );
    expect(resBody.statusCode).toBe(200);
    expect(resBody.json.deleted).toBe(true);

    const resQuery = createRes();
    await chatHandler(
      {
        method: 'DELETE',
        url: '/api/chat?all=1',
        headers: { authorization: 'Bearer tok' },
      } as unknown as ApiRequest,
      resQuery
    );
    expect(resQuery.statusCode).toBe(200);

    const sessionId = '11111111-1111-4111-8111-111111111111';
    const resSession = createRes();
    await chatHandler(
      {
        method: 'DELETE',
        url: `/api/chat?sessionId=${sessionId}`,
        headers: { authorization: 'Bearer tok' },
      } as unknown as ApiRequest,
      resSession
    );
    expect(resSession.statusCode).toBe(200);
    expect(resSession.json.sessionId).toBe(sessionId);
  });
});

describe('checkRateLimit sliding-window unit tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('enforces limit=0, countOnly, at-limit resetAt, and write consume via real module', async () => {
    const actual = await vi.importActual<typeof import('@/api/_lib/rateLimit')>(
      '@/api/_lib/rateLimit'
    );

    const fakeZero = createFakeSql(() => []);
    H.sql = fakeZero.sql;
    const zero = await actual.checkRateLimit({
      userId: H.userId,
      endpoint: 'zero',
      limit: 0,
      windowSeconds: 60,
    });
    expect(zero).toMatchObject({ allowed: false, limit: 0, remaining: 0 });
    expect(fakeZero.calls).toHaveLength(0);

    const fakeCount = createFakeSql(() => [
      { count: 2, oldest: '2026-01-01T00:00:00.000Z' },
    ]);
    H.sql = fakeCount.sql;
    const countOnly = await actual.checkRateLimit({
      userId: H.userId,
      endpoint: 'co',
      limit: 5,
      windowSeconds: 60,
      countOnly: true,
    });
    expect(countOnly).toMatchObject({ allowed: true, remaining: 3 });
    expect(fakeCount.calls.some((c) => /insert into public\.ai_usage_log/i.test(c.text))).toBe(
      false
    );

    const fakeFull = createFakeSql(() => [
      { count: 5, oldest: '2026-01-01T00:00:10.000Z' },
    ]);
    H.sql = fakeFull.sql;
    const blocked = await actual.checkRateLimit({
      userId: H.userId,
      endpoint: 'full',
      limit: 5,
      windowSeconds: 60,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.resetAt.toISOString()).toBe('2026-01-01T00:01:10.000Z');
  });
});
