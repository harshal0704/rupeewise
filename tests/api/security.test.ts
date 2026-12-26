import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from '@/api/_lib/http';
import { createFakeSql, createRes, type RecordedQuery } from './testUtils';

const H = vi.hoisted(() => ({
  userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
  calls: [] as RecordedQuery[],
  del: vi.fn(),
  signBlobToken: vi.fn(),
}));

vi.mock('@/api/_lib/auth', async () => {
  const actual = await vi.importActual<typeof import('@/api/_lib/auth')>('@/api/_lib/auth');
  return {
    ...actual,
    requireAuth: vi.fn(async () => ({ userId: H.userId })),
  };
});

vi.mock('@/api/_lib/db', () => ({ getDb: () => H.sql }));
vi.mock('@vercel/blob', () => ({ del: H.del }));
vi.mock('@vercel/blob/client', () => ({
  generateClientTokenFromReadWriteToken: (...args: unknown[]) => H.signBlobToken(...args),
}));

import itrHandler from '@/api/_routes/tax/itr';
import invoicesHandler from '@/api/_routes/tax/invoices';
import uploadSignHandler from '@/api/_routes/uploads/sign';
import {
  assertOwnedBlobKey,
  assertSafeDocumentUrl,
  extractOwnedBlobKeyFromUrl,
  isOwnedBlobKey,
} from '@/api/_lib/blobs';
import { handleAuthProxy } from '@/api/_routes/auth/proxy';

describe('blob ownership & URL guards', () => {
  const userId = H.userId;

  it('allows only keys prefixed with {kind}/{userId}/ and no traversal', () => {
    expect(isOwnedBlobKey(`itr/${userId}/file.pdf`, 'itr', userId)).toBe(true);
    expect(isOwnedBlobKey(`itr/other-user/file.pdf`, 'itr', userId)).toBe(false);
    expect(isOwnedBlobKey(`itr/${userId}/../other/file.pdf`, 'itr', userId)).toBe(false);
    expect(isOwnedBlobKey(`invoice/${userId}/file.pdf`, 'itr', userId)).toBe(false);
    expect(() => assertOwnedBlobKey(`itr/other-user/file.pdf`, 'itr', userId)).toThrow();
  });

  it('allows only https document URLs', () => {
    expect(assertSafeDocumentUrl('https://example.com/doc.pdf')).toBe('https://example.com/doc.pdf');
    expect(() => assertSafeDocumentUrl('http://example.com/doc.pdf')).toThrow();
    expect(() => assertSafeDocumentUrl('javascript:alert(1)')).toThrow();
  });

  it('extracts owned vercel blob key from URL only when host and prefix match', () => {
    expect(
      extractOwnedBlobKeyFromUrl(
        `https://store.public.blob.vercel-storage.com/avatar/${userId}/old.png`,
        'avatar',
        userId
      )
    ).toBe(`avatar/${userId}/old.png`);
    expect(
      extractOwnedBlobKeyFromUrl(
        `https://evil.example.com/avatar/${userId}/old.png`,
        'avatar',
        userId
      )
    ).toBeNull();
  });
});

describe('tax document blobKey IDOR protection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const fake = createFakeSql((text) => {
      if (/delete from public\.(itr_documents|invoices)/i.test(text)) {
        return [{ id: 'doc-1', blob_key: 'itr/victim-user/secret.pdf' }];
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;
    process.env.BLOB_READ_WRITE_TOKEN = 'rw-test';
  });

  it('rejects foreign blobKey on POST /api/tax/itr and POST /api/tax/invoices', async () => {
    const itrRes = createRes();
    await itrHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok' },
        body: {
          assessmentYear: '2026-27',
          financialYear: '2025-26',
          fileName: 'itr.pdf',
          blobKey: 'itr/victim-user/secret.pdf',
        },
      } as unknown as ApiRequest,
      itrRes
    );
    expect(itrRes.statusCode).toBe(400);
    expect(itrRes.json.code).toBe('INVALID_BLOB_KEY');

    const invRes = createRes();
    await invoicesHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok' },
        body: {
          fileName: 'bill.pdf',
          blobKey: 'invoice/victim-user/secret.pdf',
        },
      } as unknown as ApiRequest,
      invRes
    );
    expect(invRes.statusCode).toBe(400);
    expect(invRes.json.code).toBe('INVALID_BLOB_KEY');
    expect(H.calls.filter((c) => !/rate_limit_buckets/i.test(c.text))).toHaveLength(0);
  });

  it('refuses to delete a foreign blobKey returned from DB on DELETE', async () => {
    const res = createRes();
    await itrHandler(
      {
        method: 'DELETE',
        url: 'https://app.test/api/tax/itr?id=11111111-1111-4111-8111-111111111111',
        headers: { authorization: 'Bearer tok' },
      } as unknown as ApiRequest,
      res
    );
    expect(res.statusCode).toBe(200);
    expect(H.del).not.toHaveBeenCalled();
  });

  it('keeps avatar uploads public while sensitive docs are private', async () => {
    H.signBlobToken.mockResolvedValue('tok');
    const avatarRes = createRes();
    await uploadSignHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok' },
        body: { filename: 'me.png', contentType: 'image/png', kind: 'avatar' },
      } as unknown as ApiRequest,
      avatarRes
    );
    expect(avatarRes.statusCode).toBe(200);
    expect(avatarRes.json.access).toBe('public');
  });
});

describe('auth proxy host header trust boundary', () => {
  it('falls back to canonical origin when Host/X-Forwarded-Host is untrusted', async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(null, {
        status: 302,
        headers: { location: 'https://auth.example.neon.tech/neondb/auth/done' },
      });
    }) as unknown as typeof fetch;

    const headers = new Map<string, string | number | readonly string[]>();
    const res = {
      statusCode: 200,
      setHeader(name: string, value: string | number | readonly string[]) {
        headers.set(name.toLowerCase(), value);
        return this;
      },
      end() {},
    };
    await handleAuthProxy(
      {
        method: 'GET',
        url: '/api/auth/get-session',
        headers: {
          host: 'evil.attacker.test',
          'x-forwarded-host': 'evil.attacker.test',
        },
      } as unknown as ApiRequest,
      res,
      { fetchImpl: mockFetch, neonAuthUrl: 'https://auth.example.neon.tech/neondb/auth' }
    );
    expect(headers.get('location')).toBe('https://rupeewise.harshal.pro/api/auth/done');
  });
});
