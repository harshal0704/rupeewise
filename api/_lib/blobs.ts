import { del } from '@vercel/blob';
import { HttpError } from './http';
import { logStructured } from './logger';

export type BlobKind = 'avatar' | 'itr' | 'invoice' | 'statement';

/**
 * Verify a blob storage key belongs strictly to `{kind}/{userId}/...`
 * with no traversal or backslash sequences.
 */
export function isOwnedBlobKey(
  key: string | null | undefined,
  kind: BlobKind,
  userId: string
): boolean {
  if (typeof key !== 'string') return false;
  const trimmed = key.trim();
  if (!trimmed || trimmed.includes('\\') || trimmed.includes('\0')) return false;
  if (trimmed.startsWith('/') || trimmed.includes('..')) return false;
  const prefix = `${kind}/${userId}/`;
  return trimmed.startsWith(prefix) && trimmed.length > prefix.length;
}

/** Assert user-supplied blobKey is owned by the authenticated user. */
export function assertOwnedBlobKey(
  key: string | null | undefined,
  kind: BlobKind,
  userId: string
): string | null {
  if (key === null || key === undefined) return null;
  const trimmed = key.trim();
  if (!trimmed) return null;
  if (!isOwnedBlobKey(trimmed, kind, userId)) {
    throw new HttpError(400, 'Invalid document storage key', 'INVALID_BLOB_KEY');
  }
  return trimmed;
}

/** Ensure stored document/file URLs use HTTPS only. */
export function assertSafeDocumentUrl(url: string | null | undefined): string | null {
  if (url === null || url === undefined) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      throw new HttpError(400, 'Document URL must use HTTPS', 'INVALID_FILE_URL');
    }
    return parsed.toString();
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, 'Invalid document URL', 'INVALID_FILE_URL');
  }
}

/** Extract pathname from a Vercel Blob URL when it matches a user-owned key prefix. */
export function extractOwnedBlobKeyFromUrl(
  url: string | null | undefined,
  kind: BlobKind,
  userId: string
): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.endsWith('.blob.vercel-storage.com')) return null;
    const pathname = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
    return isOwnedBlobKey(pathname, kind, userId) ? pathname : null;
  } catch {
    return null;
  }
}

/**
 * Best-effort deletion of uploaded document blobs. Never throws: account
 * deletion must complete even if object storage is unreachable.
 */
export async function deleteBlobKeys(
  keys: Array<string | null | undefined>
): Promise<number> {
  const unique = [
    ...new Set(
      keys.filter(
        (key): key is string => typeof key === 'string' && key.trim().length > 0
      )
    ),
  ];
  if (unique.length === 0) return 0;

  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token) {
    logStructured('warn', 'blobs.delete_skipped_unconfigured', { count: unique.length });
    return 0;
  }

  try {
    await del(unique, { token });
    return unique.length;
  } catch (err) {
    logStructured('warn', 'blobs.delete_failed', { count: unique.length, error: err });
    return 0;
  }
}
