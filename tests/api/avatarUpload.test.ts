import { describe, expect, it, vi, beforeEach } from 'vitest';

const H = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  enforceAiRateLimit: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  sql: vi.fn(),
}));

vi.mock('@/api/_lib/auth', () => ({ requireAuth: H.requireAuth }));
vi.mock('@/api/_lib/ai', () => ({ enforceAiRateLimit: H.enforceAiRateLimit }));
vi.mock('@vercel/blob', () => ({ put: H.put, del: H.del }));
vi.mock('@/api/_lib/db', () => ({ getDb: () => H.sql }));

import avatarHandler from '@/api/_routes/uploads/avatar';
import { inferMimeType } from '@/lib/imageUpload';
import type { ApiRequest, ApiResponse } from '@/api/_lib/http';

function makeRes() {
  const headers = new Map<string, string | number | readonly string[]>();
  let body = '';
  const res: ApiResponse = {
    statusCode: 200,
    setHeader(name, value) {
      headers.set(name.toLowerCase(), value);
      return this;
    },
    end(chunk) {
      if (chunk) body += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : chunk;
    },
  };
  return { res, json: () => JSON.parse(body) };
}

function makeReq(body: unknown): ApiRequest & { url: string } {
  return {
    method: 'POST',
    url: '/api/uploads/avatar',
    headers: { 'content-type': 'application/json' },
    body,
  };
}

describe('inferMimeType', () => {
  it('infers mime from extension when browser sends empty or octet-stream type', () => {
    expect(inferMimeType({ name: 'photo.jpg', type: '' } as File)).toBe('image/jpeg');
    expect(inferMimeType({ name: 'pic.PNG', type: 'application/octet-stream' } as File)).toBe(
      'image/png'
    );
    expect(inferMimeType({ name: 'avatar.webp', type: '' } as File)).toBe('image/webp');
  });
});

describe('POST /api/uploads/avatar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_test';
    H.requireAuth.mockResolvedValue({ userId: '00000000-0000-4000-8000-000000000001' });
    H.enforceAiRateLimit.mockResolvedValue(undefined);
    H.put.mockResolvedValue({
      url: 'https://blob.vercel-storage.com/avatar/u1/test.png',
      pathname: 'avatar/u1/test.png',
    });
    H.sql.mockResolvedValue([]);
  });

  it('uploads a valid base64 PNG avatar to Vercel Blob and updates profile', async () => {
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=';
    const { res, json } = makeRes();
    await avatarHandler(makeReq({ dataUrl: tinyPng, filename: 'me.png' }), res);

    expect(res.statusCode).toBe(200);
    expect(json().url).toBe('https://blob.vercel-storage.com/avatar/u1/test.png');
    expect(H.put).toHaveBeenCalledTimes(1);
    expect(H.sql).toHaveBeenCalledTimes(2);
  });

  it('deletes the previous user-owned avatar blob after replacing it', async () => {
    const userId = '00000000-0000-4000-8000-000000000001';
    H.requireAuth.mockResolvedValue({ userId });
    H.sql.mockResolvedValueOnce([
      { avatar_url: `https://abc.public.blob.vercel-storage.com/avatar/${userId}/old.png` },
    ]);
    H.sql.mockResolvedValueOnce([]);
    H.del.mockResolvedValueOnce(undefined);
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=';
    const { res } = makeRes();
    await avatarHandler(makeReq({ dataUrl: tinyPng, filename: 'new.png' }), res);

    expect(res.statusCode).toBe(200);
    await new Promise((r) => setTimeout(r, 0));
    expect(H.del).toHaveBeenCalledWith(
      [`avatar/${userId}/old.png`],
      expect.objectContaining({ token: 'vercel_blob_rw_test' })
    );
  });

  it('rejects non-image or SVG data URLs with 400', async () => {
    const { res } = makeRes();
    await avatarHandler(
      makeReq({ dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', filename: 'bad.svg' }),
      res
    );
    expect(res.statusCode).toBe(400);
    expect(H.put).not.toHaveBeenCalled();
  });
});