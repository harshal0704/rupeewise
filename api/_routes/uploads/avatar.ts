import { createHash, randomUUID } from 'node:crypto';
import { put } from '@vercel/blob';
import { z } from 'zod';
import { requireAuth } from '../../_lib/auth';
import { enforceAiRateLimit } from '../../_lib/ai';
import { deleteBlobKeys, extractOwnedBlobKeyFromUrl } from '../../_lib/blobs';
import { getDb } from '../../_lib/db';
import { HttpError, parseBody, requireMethod, withHandler } from '../../_lib/http';

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

const avatarUploadSchema = z.object({
  dataUrl: z.string().min(32).max(3_200_000),
  filename: z.string().trim().min(1).max(180).optional(),
});

function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop()?.trim() || 'avatar';
  return base.replace(/[^a-zA-Z0-9_.-]/g, '_').replace(/\.\.+/g, '.').slice(0, 120);
}

function parseImageDataUrl(dataUrl: string): { contentType: string; buffer: Buffer } {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new HttpError(400, 'Please upload a valid JPEG, PNG, or WebP image.', 'INVALID_IMAGE');
  }
  const contentType = match[1];
  if (!ALLOWED_MIME.has(contentType)) {
    throw new HttpError(400, 'Unsupported image type.', 'INVALID_IMAGE');
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_AVATAR_BYTES) {
    throw new HttpError(400, 'Avatar image must be smaller than 2 MB.', 'IMAGE_TOO_LARGE');
  }
  return { contentType, buffer };
}

function extensionFor(contentType: string): string {
  if (contentType === 'image/png') return 'png';
  if (contentType === 'image/webp') return 'webp';
  return 'jpg';
}

/**
 * Direct server-side avatar upload. Avoids client-token / CORS / missing MIME
 * failures on web, PWA, and Capacitor, and guarantees `profiles.avatar_url`
 * stays in sync immediately.
 */
export default withHandler(async (req, res) => {
  requireMethod(req, 'POST');
  const { userId } = await requireAuth(req);
  const body = await parseBody(req, avatarUploadSchema);

  await enforceAiRateLimit(res, {
    userId,
    endpoint: 'uploads-avatar',
    limit: 20,
    windowSeconds: 3600,
  });

  const { contentType, buffer } = parseImageDataUrl(body.dataUrl);
  const safeName = sanitizeFilename(body.filename || `avatar.${extensionFor(contentType)}`);
  const pathname = `avatar/${userId}/${randomUUID()}-${safeName}`;

  const vercelToken = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (vercelToken) {
    try {
      const sql = getDb();
      const prevRows = (await sql`
        select avatar_url from public.profiles where id = ${userId} limit 1
      `) as Array<{ avatar_url?: string | null }>;
      const prevKey = extractOwnedBlobKeyFromUrl(prevRows[0]?.avatar_url, 'avatar', userId);

      const blob = await put(pathname, buffer, {
        access: 'public',
        contentType,
        token: vercelToken,
        addRandomSuffix: true,
      });

      await sql`
        update public.profiles
        set avatar_url = ${blob.url}, updated_at = now()
        where id = ${userId}
      `;

      if (prevKey && prevKey !== blob.pathname) {
        void deleteBlobKeys([prevKey]);
      }

      return { url: blob.url, pathname: blob.pathname, provider: 'vercel-blob' };
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Blob upload failed';
      throw new HttpError(502, `Could not store avatar: ${msg}`, 'UPLOAD_FAILED');
    }
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (cloudName && apiKey && apiSecret) {
    if (!/^[a-zA-Z0-9_-]+$/.test(cloudName)) {
      throw new HttpError(503, 'Upload storage is misconfigured.', 'UPLOAD_NOT_CONFIGURED');
    }
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `rupeewise/avatar/${userId}`;
    const signature = createHash('sha1')
      .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
      .digest('hex');
    const form = new FormData();
    form.append('file', body.dataUrl);
    form.append('api_key', apiKey);
    form.append('timestamp', String(timestamp));
    form.append('signature', signature);
    form.append('folder', folder);

    const cloudRes = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: 'POST',
      body: form,
    });
    if (!cloudRes.ok) {
      throw new HttpError(502, 'Could not upload avatar to storage.', 'UPLOAD_FAILED');
    }
    const json = (await cloudRes.json()) as { secure_url?: string; public_id?: string };
    if (!json.secure_url) {
      throw new HttpError(502, 'Upload succeeded without a URL.', 'UPLOAD_FAILED');
    }
    const sql = getDb();
    await sql`
      update public.profiles
      set avatar_url = ${json.secure_url}, updated_at = now()
      where id = ${userId}
    `;
    return { url: json.secure_url, pathname: json.public_id, provider: 'cloudinary' };
  }

  throw new HttpError(503, 'Upload storage is not configured.', 'UPLOAD_NOT_CONFIGURED');
});