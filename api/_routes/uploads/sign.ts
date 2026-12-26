import { createHash, randomUUID } from 'node:crypto';
import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import { requireAuth } from '../../_lib/auth';
import { enforceAiRateLimit } from '../../_lib/ai';
import { HttpError, parseBody, requireMethod, withHandler } from '../../_lib/http';
import { uploadSignInputSchema } from '../../../lib/validators';

const allowedTypes: Record<'avatar' | 'itr' | 'invoice' | 'statement', string[]> = {
  avatar: ['image/jpeg', 'image/png', 'image/webp'],
  itr: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
  invoice: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
  statement: ['application/pdf', 'text/csv', 'application/vnd.ms-excel', 'image/jpeg', 'image/png'],
};

const maxSizes: Record<'avatar' | 'itr' | 'invoice' | 'statement', number> = {
  avatar: 5 * 1024 * 1024,
  itr: 20 * 1024 * 1024,
  invoice: 20 * 1024 * 1024,
  statement: 30 * 1024 * 1024,
};

function sanitizeFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop()?.trim() || 'upload';
  return base.replace(/[^a-zA-Z0-9_.-]/g, '_').replace(/\.\.+/g, '.').slice(0, 180);
}

function inferContentType(contentType: string, filename: string): string {
  if (contentType && contentType !== 'application/octet-stream') return contentType;
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    pdf: 'application/pdf',
    csv: 'text/csv',
  };
  return map[ext] || contentType;
}

export default withHandler(async (req, res) => {
  requireMethod(req, 'POST');
  const { userId } = await requireAuth(req);
  const body = await parseBody(req, uploadSignInputSchema);
  const resolvedContentType = inferContentType(body.contentType, body.filename);

  await enforceAiRateLimit(res, {
    userId,
    endpoint: 'uploads-sign',
    limit: 20,
    windowSeconds: 3600,
  });

  if (!allowedTypes[body.kind].includes(resolvedContentType)) {
    throw new HttpError(400, 'Content type is not allowed', 'VALIDATION_ERROR', [
      { field: 'contentType', message: 'Unsupported upload content type' },
    ]);
  }

  if (typeof body.size === 'number' && body.size > maxSizes[body.kind]) {
    throw new HttpError(400, 'Upload exceeds the maximum size', 'VALIDATION_ERROR', [
      { field: 'size', message: `Maximum size is ${maxSizes[body.kind]} bytes` },
    ]);
  }

  const filename = sanitizeFilename(body.filename);
  const pathname = `${body.kind}/${userId}/${randomUUID()}-${filename}`;
  const access: 'public' | 'private' = body.kind === 'avatar' ? 'public' : 'private';
  const vercelToken = process.env.BLOB_READ_WRITE_TOKEN?.trim();

  if (vercelToken) {
    const token = await generateClientTokenFromReadWriteToken({
      token: vercelToken,
      pathname,
      allowedContentTypes: [resolvedContentType],
      maximumSizeInBytes: maxSizes[body.kind],
      addRandomSuffix: true,
      allowOverwrite: false,
    });

    return {
      provider: 'vercel-blob',
      access,
      contentType: resolvedContentType,
      uploadMethod: 'put',
      token,
      pathname,
      maxSizeBytes: maxSizes[body.kind],
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    };
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (cloudName && apiKey && apiSecret) {
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `rupeewise/${body.kind}/${userId}`;
    const signature = createHash('sha1')
      .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
      .digest('hex');

    return {
      provider: 'cloudinary',
      uploadMethod: 'post',
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`,
      apiKey,
      folder,
      signature,
      timestamp,
    };
  }

  throw new HttpError(503, 'Upload provider is not configured', 'UPLOAD_NOT_CONFIGURED');
});
