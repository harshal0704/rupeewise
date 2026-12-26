import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ApiRequest, ApiResponse } from '@/api/_lib/http';
import { createFakeSql, createRes } from './testUtils';

const H = vi.hoisted(() => ({
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
}));

vi.mock('@/api/_lib/db', () => ({ getDb: () => H.sql }));

import {
  logStructured,
  resolveRequestId,
  sanitizeError,
  sanitizeLogString,
} from '@/api/_lib/logger';
import healthHandler from '@/api/_routes/health';
import entryHandler from '@/api/_entry';

describe('logger & request-id sanitization', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('echoes valid x-request-id and rejects CRLF/short/oversized injection values', () => {
    expect(resolveRequestId({ headers: { 'x-request-id': 'req_abc-123.xyz' } })).toBe(
      'req_abc-123.xyz'
    );
    const injected = resolveRequestId({
      headers: { 'x-request-id': 'bad\r\nX-Evil: 1' },
    });
    expect(injected).toMatch(/^[0-9a-f-]{36}$/i);
    expect(resolveRequestId({ headers: { 'x-request-id': 'short' } })).toMatch(
      /^[0-9a-f-]{36}$/i
    );
    expect(resolveRequestId({ headers: { 'x-request-id': 'a'.repeat(120) } })).toMatch(
      /^[0-9a-f-]{36}$/i
    );
  });

  it('redacts secrets and truncates long log strings', () => {
    const raw =
      'Bearer eyJabc.def.ghi gsk_1234567890 AIzaSySecretKey sk-proj-999 postgres://user:pass@host/db postgresql://u:p@h/db ' +
      'z'.repeat(700);
    const clean = sanitizeLogString(raw);
    expect(clean.length).toBeLessThanOrEqual(500);
    expect(clean).not.toContain('eyJabc');
    expect(clean).not.toContain('gsk_1234567890');
    expect(clean).not.toContain('AIzaSySecretKey');
    expect(clean).not.toContain('sk-proj-999');
    expect(clean).not.toContain('user:pass@host');
    expect(clean).not.toContain('u:p@h/db');
  });

  it('emits valid single-line JSON with sanitized Error metadata', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const err = new Error('boom postgresql://secret:pw@db.local/app');
    expect(sanitizeError(err).message).not.toContain('secret:pw');
    logStructured('error', 'test.failure', {
      requestId: 'req-12345678',
      token: 'Bearer super-secret-jwt',
      err,
    });
    expect(spy).toHaveBeenCalledTimes(1);
    const line = String(spy.mock.calls[0][0]);
    expect(line).not.toContain('\n');
    const parsed = JSON.parse(line) as Record<string, unknown>;
    expect(parsed).toMatchObject({
      level: 'error',
      event: 'test.failure',
      requestId: 'req-12345678',
      token: '[REDACTED]',
    });
    expect(JSON.stringify(parsed)).not.toContain('super-secret-jwt');
    expect(JSON.stringify(parsed)).not.toContain('secret:pw');
  });
});

describe('health endpoint and unified 404 envelope', () => {
  beforeEach(() => {
    const fake = createFakeSql(() => [{ ok: 1 }]);
    H.sql = fake.sql;
  });

  it('returns 200 with dbLatencyMs, checks booleans, requestId, and X-Request-Id header', async () => {
    const res = createRes();
    await healthHandler(
      {
        method: 'GET',
        headers: { 'x-request-id': 'health-check-01' },
      } as unknown as ApiRequest,
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.headers['x-request-id']).toBe('health-check-01');
    expect(res.json).toMatchObject({
      ok: true,
      db: 'connected',
      requestId: 'health-check-01',
      checks: {
        db: true,
        authConfigured: expect.any(Boolean),
        aiConfigured: expect.any(Boolean),
        storageConfigured: expect.any(Boolean),
      },
    });
    expect(typeof res.json.dbLatencyMs).toBe('number');
  });

  it('returns 503 without leaking database connection details when DB fails', async () => {
    H.sql = vi.fn(async () => {
      throw new Error('connect failed postgres://admin:secret@db.internal/prod');
    }) as unknown as typeof H.sql;
    const res = createRes();

    await healthHandler({ method: 'GET', headers: {} } as unknown as ApiRequest, res);

    expect(res.statusCode).toBe(503);
    expect(res.json.ok).toBe(false);
    expect(res.json.db).toBe('unavailable');
    expect(res.json.checks.db).toBe(false);
    expect(JSON.stringify(res.json)).not.toContain('secret@db');
    expect(res.json.requestId).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it('returns unified 404 JSON envelope with X-Request-Id on unknown API paths', async () => {
    const res = createRes();
    await entryHandler(
      {
        method: 'GET',
        url: '/api/does-not-exist',
        headers: { 'x-request-id': 'missing-route-01' },
      } as unknown as IncomingMessage & ApiRequest,
      res as unknown as ServerResponse & ApiResponse
    );

    expect(res.statusCode).toBe(404);
    expect(res.headers['x-request-id']).toBe('missing-route-01');
    expect(res.json).toMatchObject({
      code: 'NOT_FOUND',
      requestId: 'missing-route-01',
      error: expect.any(String),
      message: expect.any(String),
    });
  });
});
