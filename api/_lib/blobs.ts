import { del } from '@vercel/blob';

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
    console.warn(`[blobs] BLOB_READ_WRITE_TOKEN not set; skipping ${unique.length} blob deletes`);
    return 0;
  }

  try {
    await del(unique, { token });
    return unique.length;
  } catch (err) {
    console.warn(
      '[blobs] delete failed:',
      err instanceof Error ? err.message : String(err)
    );
    return 0;
  }
}
