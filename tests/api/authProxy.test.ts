import { describe, expect, it, vi } from 'vitest';
import { handleAuthProxy, rewriteSetCookie } from '../../api/_routes/auth/proxy';
import type { ApiRequest, ApiResponse } from '../../api/_lib/http';

function makeRes() {
  const headers = new Map<string, string | number | readonly string[]>();
  let body = '';
  const res: ApiResponse = {
    statusCode: 200,
    setHeader(name, value) {
      headers.set(name.toLowerCase(), value);
      return this;
    },
    getHeader(name) {
      return headers.get(name.toLowerCase()) as string | number | string[] | undefined;
    },
    end(chunk) {
      if (chunk) body += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : chunk;
    },
  };
  return {
    res,
    headers,
    text: () => body,
    json: () => JSON.parse(body),
  };
}

function makeReq(opts: {
  method?: string;
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
}): ApiRequest & { url: string } {
  return {
    method: opts.method ?? 'GET',
    url: opts.url,
    headers: {
      host: 'rupeewise.harshal.pro',
      origin: 'https://rupeewise.harshal.pro',
      ...opts.headers,
    },
    body: opts.body,
  };
}

describe('rewriteSetCookie', () => {
  it('strips Domain and Partitioned and uses SameSite=Lax on web', () => {
    const raw =
      '__Secure-neon-auth.session_token=abc; Max-Age=600; Path=/; Domain=neonauth.aws.neon.tech; HttpOnly; Secure; SameSite=None; Partitioned';
    const out = rewriteSetCookie(raw, false);
    expect(out).not.toMatch(/domain=/i);
    expect(out).not.toMatch(/partitioned/i);
    expect(out).toContain('SameSite=Lax');
    expect(out).toContain('Secure');
    expect(out).toContain('HttpOnly');
  });

  it('uses SameSite=None for cross-origin Capacitor apps', () => {
    const raw = 'session=xyz; Path=/; SameSite=Lax';
    const out = rewriteSetCookie(raw, true);
    expect(out).toContain('SameSite=None');
    expect(out).toContain('Secure');
  });
});

describe('handleAuthProxy', () => {
  const neonAuthUrl = 'https://ep-test.neonauth.c-5.ap-southeast-1.aws.neon.tech/neondb/auth';

  it('forwards POST sign-up with Origin and middleware header and preserves set-auth-jwt', async () => {
    let seenUrl = '';
    let seenInit: RequestInit | undefined;

    const mockFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      seenUrl = String(url);
      seenInit = init;
      const resHeaders = new Headers({
        'content-type': 'application/json; charset=utf-8',
        'content-encoding': 'gzip',
        'set-auth-jwt': 'jwt.header.sig',
      });
      resHeaders.append(
        'set-cookie',
        '__Secure-neon-auth.session=tok1; Path=/; Domain=ep-test.neonauth.c-5.ap-southeast-1.aws.neon.tech; HttpOnly; Secure; SameSite=None; Partitioned'
      );
      resHeaders.append(
        'set-cookie',
        '__Secure-neon-auth.extra=tok2; Path=/; HttpOnly; Secure; SameSite=None'
      );
      return new Response(JSON.stringify({ user: { id: 'u1' } }), {
        status: 200,
        headers: resHeaders,
      });
    }) as unknown as typeof fetch;

    const req = makeReq({
      method: 'POST',
      url: '/api/auth/sign-up/email',
      headers: {
        'content-type': 'application/json',
        'x-neon-client-info': 'neon-js/0.10.3',
      },
      body: { name: 'Harshal', email: 'test@example.com', password: 'password123' },
    });
    const { res, headers, json } = makeRes();

    await handleAuthProxy(req, res, { fetchImpl: mockFetch, neonAuthUrl });

    expect(seenUrl).toBe(`${neonAuthUrl}/sign-up/email`);
    expect(seenInit?.method).toBe('POST');
    expect(seenInit?.redirect).toBe('manual');
    const forwardedHeaders = seenInit?.headers as Headers;
    expect(forwardedHeaders.get('origin')).toBe('https://rupeewise.harshal.pro');
    expect(forwardedHeaders.get('x-neon-auth-middleware')).toBe('true');
    expect(forwardedHeaders.get('x-neon-client-info')).toBe('neon-js/0.10.3');

    expect(res.statusCode).toBe(200);
    expect(headers.get('set-auth-jwt')).toBe('jwt.header.sig');
    expect(headers.get('content-encoding')).toBeUndefined();
    const cookies = headers.get('set-cookie') as string[];
    expect(Array.isArray(cookies)).toBe(true);
    expect(cookies).toHaveLength(2);
    expect(cookies[0]).not.toMatch(/domain=/i);
    expect(cookies[0]).toContain('SameSite=Lax');
    expect(json()).toEqual({ user: { id: 'u1' } });
  });

  it('preserves upstream sign-in/social init URL so Neon OAuth state cookies match the broker domain', async () => {
    const mockFetch = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('/sign-in/social/init')) {
        return new Response(null, {
          status: 302,
          headers: {
            location: `${neonAuthUrl}/sign-in/social/init?token=abc`,
          },
        });
      }
      return new Response(
        JSON.stringify({
          url: `${neonAuthUrl}/sign-in/social/init?token=123`,
          redirect: false,
        }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }
      );
    }) as unknown as typeof fetch;

    const socialReq = makeReq({
      method: 'POST',
      url: '/api/auth/sign-in/social',
      body: { provider: 'google' },
    });
    const socialRes = makeRes();
    await handleAuthProxy(socialReq, socialRes.res, { fetchImpl: mockFetch, neonAuthUrl });
    expect(socialRes.json()).toEqual({
      url: `${neonAuthUrl}/sign-in/social/init?token=123`,
      redirect: false,
    });

    const initReq = makeReq({
      method: 'GET',
      url: '/api/auth/sign-in/social/init?token=123',
    });
    const initRes = makeRes();
    await handleAuthProxy(initReq, initRes.res, { fetchImpl: mockFetch, neonAuthUrl });
    expect(initRes.res.statusCode).toBe(302);
    expect(initRes.headers.get('location')).toBe(
      `${neonAuthUrl}/sign-in/social/init?token=abc`
    );
  });

  it('rejects path traversal and root auth path with 400', async () => {
    const mockFetch = vi.fn() as unknown as typeof fetch;
    for (const url of ['/api/auth/', '/api/auth/../health', '/api/auth/%2e%2e/health']) {
      const { res } = makeRes();
      await handleAuthProxy(makeReq({ url }), res, { fetchImpl: mockFetch, neonAuthUrl });
      expect(res.statusCode).toBe(400);
    }
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('returns 502 on upstream network failure', async () => {
    const mockFetch = vi.fn(async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;

    const { res, json } = makeRes();
    await handleAuthProxy(makeReq({ url: '/api/auth/get-session' }), res, {
      fetchImpl: mockFetch,
      neonAuthUrl,
    });
    expect(res.statusCode).toBe(502);
    expect(json().error).toBe('AUTH_UPSTREAM_ERROR');
  });
});