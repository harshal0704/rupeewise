import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  HttpError,
  parseBody,
  sendJson,
  withHandler,
  type ApiRequest,
  type ApiResponse,
} from '@/api/_lib/http';

function createRes() {
  const headers: Record<string, string> = {};
  let body = '';
  let ended = false;
  const res = {
    statusCode: 200,
    get headersSent() {
      return ended;
    },
    get writableEnded() {
      return ended;
    },
    setHeader(name: string, value: string | number | readonly string[]) {
      headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
    },
    getHeader(name: string) {
      return headers[name.toLowerCase()];
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) body += chunk.toString();
      ended = true;
    },
    get body() {
      return body;
    },
    get json() {
      return body ? JSON.parse(body) : undefined;
    },
    get headers() {
      return headers;
    },
  };
  return res as unknown as ApiResponse & {
    body: string;
    json: any;
    headers: Record<string, string>;
    statusCode: number;
  };
}

const schema = z.object({
  name: z.string().min(2),
  amount: z.number().positive(),
});

describe('parseBody', () => {
  it('parses JSON from a Fetch-style Request and validates with Zod', async () => {
    const req = new Request('https://app.example.test/api/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Asha', amount: 500 }),
    });
    await expect(parseBody(req as unknown as ApiRequest, schema)).resolves.toEqual({
      name: 'Asha',
      amount: 500,
    });
  });

  it('accepts pre-parsed Vercel req.body objects and string bodies', async () => {
    const objectReq = { body: { name: 'Ravi', amount: 12.5 } } as unknown as ApiRequest;
    await expect(parseBody(objectReq, schema)).resolves.toEqual({ name: 'Ravi', amount: 12.5 });

    const stringReq = { body: '{"name":"Meera","amount":99}' } as unknown as ApiRequest;
    await expect(parseBody(stringReq, schema)).resolves.toEqual({ name: 'Meera', amount: 99 });
  });

  it('rejects missing/empty bodies with 400 INVALID_BODY', async () => {
    const emptyReq = { body: undefined } as unknown as ApiRequest;
    await expect(parseBody(emptyReq, schema)).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_BODY',
    });
    const emptyStringReq = { body: '   ' } as unknown as ApiRequest;
    await expect(parseBody(emptyStringReq, schema)).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_BODY',
    });
  });

  it('rejects malformed JSON with 400 INVALID_JSON', async () => {
    const req = { body: '{"name": "Asha",' } as unknown as ApiRequest;
    await expect(parseBody(req, schema)).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_JSON',
    });
  });

  it('rejects Zod validation failures with 400 VALIDATION_ERROR and safe issue details', async () => {
    const req = { body: { name: 'A', amount: -5 } } as unknown as ApiRequest;
    try {
      await parseBody(req, schema);
      throw new Error('expected parseBody to reject');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      const httpErr = err as HttpError;
      expect(httpErr.status).toBe(400);
      expect(httpErr.code).toBe('VALIDATION_ERROR');
      expect(Array.isArray(httpErr.details)).toBe(true);
      expect((httpErr.details as any[]).length).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify(httpErr.details)).not.toContain('amount":-5');
    }
  });

  it('rejects oversized bodies with 413 PAYLOAD_TOO_LARGE', async () => {
    const huge = JSON.stringify({ name: 'Asha', amount: 1, pad: 'x'.repeat(5 * 1024 * 1024) });
    const req = new Request('https://app.example.test/api/test', {
      method: 'POST',
      body: huge,
      headers: { 'content-type': 'application/json' },
    });
    await expect(parseBody(req as unknown as ApiRequest, schema)).rejects.toMatchObject({
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
    });
  });
});

describe('withHandler', () => {
  it('serializes a returned object as 200 JSON with no-store headers', async () => {
    const handler = withHandler(async () => ({ hello: 'world' }));
    const res = createRes();
    await handler({ method: 'GET', headers: {} } as unknown as ApiRequest, res);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json).toEqual({ hello: 'world' });
  });

  it('maps HttpError to its status/code and does not leak internals', async () => {
    const handler = withHandler(async () => {
      throw new HttpError(403, 'Forbidden resource', 'FORBIDDEN', { reason: 'test' });
    });
    const res = createRes();
    await handler({ method: 'GET', headers: {} } as unknown as ApiRequest, res);
    expect(res.statusCode).toBe(403);
    expect(res.json).toEqual({
      error: 'Forbidden resource',
      message: 'Forbidden resource',
      code: 'FORBIDDEN',
      details: { reason: 'test' },
      requestId: expect.stringMatching(/^[0-9a-f-]{36}$/i),
    });
  });

  it('turns unknown errors into a generic 500 without leaking the message or stack', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const handler = withHandler(async () => {
      throw new Error('secret database password leaked');
    });
    const res = createRes();
    await handler({ method: 'GET', headers: {} } as unknown as ApiRequest, res);
    expect(res.statusCode).toBe(500);
    expect(res.json).toEqual({
      error: 'Internal server error',
      message: 'Internal server error',
      code: 'INTERNAL_ERROR',
      requestId: expect.stringMatching(/^[0-9a-f-]{36}$/i),
    });
    expect(res.body).not.toContain('password');
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('does not double-send when a handler uses sendJson directly', async () => {
    const handler = withHandler(async (_req, res) => {
      sendJson(res, 201, { created: true });
      return { ignored: true };
    });
    const res = createRes();
    await handler({ method: 'POST', headers: {} } as unknown as ApiRequest, res);
    expect(res.statusCode).toBe(201);
    expect(res.json).toEqual({ created: true });
  });

  it('handles allowed Capacitor CORS preflight and rejects disallowed origins', async () => {
    const inner = vi.fn(async () => ({ ok: true }));
    const handler = withHandler(inner);

    const preflightRes = createRes();
    await handler(
      {
        method: 'OPTIONS',
        headers: {
          origin: 'https://localhost',
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'authorization,content-type',
        },
      } as unknown as ApiRequest,
      preflightRes
    );
    expect(inner).not.toHaveBeenCalled();
    expect(preflightRes.statusCode).toBe(204);
    expect(preflightRes.headers['access-control-allow-origin']).toBe('https://localhost');
    expect(preflightRes.headers['access-control-allow-headers']).toContain('Authorization');
    expect(preflightRes.headers['access-control-allow-methods']).toContain('DELETE');
    expect(preflightRes.headers.vary).toContain('Origin');

    const disallowedRes = createRes();
    await handler(
      {
        method: 'GET',
        headers: { origin: 'https://evil.example.test' },
      } as unknown as ApiRequest,
      disallowedRes
    );
    expect(inner).toHaveBeenCalled();
    expect(disallowedRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('supports 204 when a handler returns undefined without sending', async () => {
    const handler = withHandler(async () => undefined);
    const res = createRes();
    await handler({ method: 'DELETE', headers: {} } as unknown as ApiRequest, res);
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
  });
});

describe('GET /api/health', () => {
  it('returns 503 with db unavailable when DATABASE_URL is missing (never throws)', async () => {
    const prev = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      const { default: health } = await import('@/api/_routes/health');
      const res = createRes();
      await (health as any)({ method: 'GET', headers: {} }, res);
      expect(res.statusCode).toBe(503);
      expect(res.json).toMatchObject({ ok: false, db: 'unavailable' });
      expect(typeof res.json.version).toBe('string');
    } finally {
      if (prev !== undefined) process.env.DATABASE_URL = prev;
    }
  });

  it('rejects non-GET methods with 405', async () => {
    const { default: health } = await import('@/api/_routes/health');
    const res = createRes();
    await (health as any)({ method: 'POST', headers: {} }, res);
    expect(res.statusCode).toBe(405);
    expect(res.json).toMatchObject({ code: 'METHOD_NOT_ALLOWED' });
  });
});
