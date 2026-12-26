import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest, ApiResponse } from '@/api/_lib/http';
import { createFakeSql, type RecordedQuery } from './testUtils';

const H = vi.hoisted(() => ({
  userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
  calls: [] as RecordedQuery[],
  blobGet: vi.fn(),
}));

vi.mock('@/api/_lib/auth', () => ({
  requireAuth: vi.fn(async () => ({ userId: H.userId })),
}));
vi.mock('@/api/_lib/db', () => ({ getDb: () => H.sql }));
vi.mock('@vercel/blob', () => ({ get: H.blobGet }));

import readHandler from '@/api/_routes/uploads/read';

function createBinaryRes() {
  const headers: Record<string, string> = {};
  let buffer: Buffer = Buffer.alloc(0);
  const res: ApiResponse = {
    statusCode: 200,
    setHeader(name, value) {
      headers[name.toLowerCase()] = String(value);
      return this;
    },
    getHeader(name) {
      return headers[name.toLowerCase()];
    },
    end(chunk) {
      if (chunk) {
        buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      }
    },
  };
  return {
    res,
    headers,
    buffer: () => buffer,
    json: () => JSON.parse(buffer.toString('utf8')),
  };
}

describe('GET /api/uploads/read', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.BLOB_READ_WRITE_TOKEN = 'rw-test-token';
    const fake = createFakeSql((text) => {
      if (/from public\.itr_documents/i.test(text)) {
        return [{ id: 'doc-1' }];
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;
  });

  it('rejects foreign blob keys and avatar prefix with 403/400', async () => {
    const foreign = createBinaryRes();
    await readHandler(
      {
        method: 'GET',
        url: 'https://app.test/api/uploads/read?kind=itr&key=itr/other-user/secret.pdf',
      } as unknown as ApiRequest,
      foreign.res
    );
    expect(foreign.res.statusCode).toBe(403);
    expect(H.blobGet).not.toHaveBeenCalled();

    const invalidKind = createBinaryRes();
    await readHandler(
      {
        method: 'GET',
        url: `https://app.test/api/uploads/read?kind=avatar&key=avatar/${H.userId}/me.png`,
      } as unknown as ApiRequest,
      invalidKind.res
    );
    expect(invalidKind.res.statusCode).toBe(400);
    expect(H.blobGet).not.toHaveBeenCalled();
  });

  it('streams owned private ITR documents with sandbox and no-store headers', async () => {
    const payload = Buffer.from('%PDF-1.4 test');
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(payload);
        controller.close();
      },
    });
    H.blobGet.mockResolvedValue({
      statusCode: 200,
      stream,
      blob: { contentType: 'application/pdf', size: payload.byteLength },
    });

    const out = createBinaryRes();
    const key = `itr/${H.userId}/form16.pdf`;
    await readHandler(
      {
        method: 'GET',
        url: `https://app.test/api/uploads/read?kind=itr&key=${encodeURIComponent(key)}`,
      } as unknown as ApiRequest,
      out.res
    );

    expect(out.res.statusCode).toBe(200);
    expect(H.blobGet).toHaveBeenCalledWith(key, { access: 'private', token: 'rw-test-token' });
    expect(out.headers['content-type']).toBe('application/pdf');
    expect(out.headers['cache-control']).toBe('private, no-store');
    expect(out.headers['x-content-type-options']).toBe('nosniff');
    expect(out.headers['content-security-policy']).toBe('sandbox');
    expect(out.headers['content-disposition']).toBe('attachment; filename="form16.pdf"');
    expect(out.buffer().toString('utf8')).toBe('%PDF-1.4 test');
  });

  it('returns 404 when DB ownership record is missing for an invoice key', async () => {
    const out = createBinaryRes();
    const key = `invoice/${H.userId}/orphan.pdf`;
    await readHandler(
      {
        method: 'GET',
        url: `https://app.test/api/uploads/read?kind=invoice&key=${encodeURIComponent(key)}`,
      } as unknown as ApiRequest,
      out.res
    );
    expect(out.res.statusCode).toBe(404);
    expect(H.blobGet).not.toHaveBeenCalled();
  });
});
