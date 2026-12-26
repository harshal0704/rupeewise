import { afterEach, describe, expect, it, vi } from 'vitest';

const H = vi.hoisted(() => ({
  getAccessToken: vi.fn<(force?: boolean) => Promise<string | null>>(async () => 'jwt-1'),
}));

vi.mock('@/services/authClient', () => ({
  getAccessToken: (force?: boolean) => H.getAccessToken(force),
}));

import { ApiError, apiFetch, computeBackoffDelayMs } from '@/services/apiClient';

describe('apiFetch resilience', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('retries transient 503 responses for GET requests and succeeds', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'busy' }), { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const data = await apiFetch<{ ok: boolean }>('/api/health', { auth: false });
    expect(data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does NOT retry non-idempotent POST requests on 503', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ error: 'down' }), { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      apiFetch('/api/transactions', { method: 'POST', body: { amount: 10 }, auth: false })
    ).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('aborts hung requests and throws ApiError with TIMEOUT code', async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      apiFetch('/api/health', { auth: false, timeoutMs: 25, retries: 0 })
    ).rejects.toMatchObject({
      status: 408,
      code: 'TIMEOUT',
    } as Partial<ApiError>);
  });

  it('refreshes JWT once on 401 before giving up', async () => {
    H.getAccessToken.mockResolvedValueOnce('stale-jwt').mockResolvedValueOnce('fresh-jwt');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ profile: { id: 'u1' } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await apiFetch<{ profile: { id: string } }>('/api/profile', { auth: true });
    expect(res.profile.id).toBe('u1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[1][1] as RequestInit).headers).toMatchObject({
      Authorization: 'Bearer fresh-jwt',
    });
  });

  it('fails fast with OFFLINE code when navigator.onLine is false', async () => {
    const prevNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true,
    });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(apiFetch('/api/health', { auth: false })).rejects.toMatchObject({
        status: 0,
        code: 'OFFLINE',
      } as Partial<ApiError>);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        value: prevNavigator,
        configurable: true,
      });
    }
  });

  it('applies bounded jitter in computeBackoffDelayMs', () => {
    expect(computeBackoffDelayMs(0, () => 0)).toBe(100);
    expect(computeBackoffDelayMs(0, () => 1)).toBe(200);
    expect(computeBackoffDelayMs(1, () => 0)).toBe(200);
    expect(computeBackoffDelayMs(1, () => 1)).toBe(400);
    expect(computeBackoffDelayMs(10, () => 0)).toBe(1000);
    expect(computeBackoffDelayMs(10, () => 1)).toBe(2000);
  });

  it('attaches requestId from x-request-id response header onto ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'bad input', code: 'VALIDATION_ERROR' }), {
        status: 400,
        headers: { 'x-request-id': 'req-err-123456' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      apiFetch('/api/profile', { method: 'PUT', body: {}, auth: false })
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      requestId: 'req-err-123456',
    } as Partial<ApiError>);
  });
});
