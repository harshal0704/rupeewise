import { get } from '@vercel/blob';
import { requireAuth } from '../../_lib/auth';
import { enforceAiRateLimit } from '../../_lib/ai';
import { isOwnedBlobKey, type BlobKind } from '../../_lib/blobs';
import { getDb } from '../../_lib/db';
import {
  getQueryParam,
  HttpError,
  requireMethod,
  sendBinary,
  withHandler,
} from '../../_lib/http';

const PRIVATE_KINDS = new Set<BlobKind>(['itr', 'invoice', 'statement']);

function safeDownloadFilename(key: string): string {
  const leaf = key.split('/').pop() ?? 'document';
  const cleaned = leaf.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '').slice(0, 120);
  return cleaned || 'document';
}

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');
  const { userId } = await requireAuth(req);
  await enforceAiRateLimit(res, {
    userId,
    endpoint: 'uploads-read',
    limit: 60,
    windowSeconds: 3600,
  });

  const kindRaw = (getQueryParam(req, 'kind') ?? '').trim().toLowerCase() as BlobKind;
  const key = (getQueryParam(req, 'key') ?? '').trim();

  if (!PRIVATE_KINDS.has(kindRaw)) {
    throw new HttpError(400, 'Invalid document kind', 'VALIDATION_ERROR');
  }
  if (!isOwnedBlobKey(key, kindRaw, userId)) {
    throw new HttpError(403, 'Access denied for requested document', 'FORBIDDEN');
  }

  // Defense in depth: confirm persisted ownership for tax documents.
  if (kindRaw === 'itr' || kindRaw === 'invoice') {
    const sql = getDb();
    const rows =
      kindRaw === 'itr'
        ? ((await sql`
            select id from public.itr_documents
            where user_id = ${userId} and blob_key = ${key}
            limit 1
          `) as Array<{ id?: string }>)
        : ((await sql`
            select id from public.invoices
            where user_id = ${userId} and blob_key = ${key}
            limit 1
          `) as Array<{ id?: string }>);
    if (!rows[0]) {
      throw new HttpError(404, 'Document not found', 'NOT_FOUND');
    }
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token) {
    throw new HttpError(503, 'Upload storage is not configured', 'UPLOAD_NOT_CONFIGURED');
  }

  const result = await get(key, { access: 'private', token });
  if (!result || result.statusCode !== 200 || !result.stream) {
    throw new HttpError(404, 'Document not found', 'NOT_FOUND');
  }

  const contentType = result.blob?.contentType || 'application/octet-stream';
  const filename = safeDownloadFilename(key);
  const buffer = Buffer.from(await new Response(result.stream).arrayBuffer());

  sendBinary(res, 200, buffer, contentType, {
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': 'sandbox',
  });
});
