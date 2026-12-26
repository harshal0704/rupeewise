import { getDb } from '../_lib/db';
import { getRequestId, requireMethod, sendJson, withHandler } from '../_lib/http';

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');
  const requestId = getRequestId(req, res);

  let db: 'connected' | 'unavailable' = 'unavailable';
  let dbLatencyMs: number | null = null;
  const startedAt = Date.now();
  try {
    const sql = getDb();
    await sql`select 1 as ok`;
    db = 'connected';
    dbLatencyMs = Date.now() - startedAt;
  } catch {
    db = 'unavailable';
  }

  const version =
    process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ||
    process.env.npm_package_version ||
    'dev';

  const body = {
    ok: db === 'connected',
    db,
    dbLatencyMs,
    checks: {
      db: db === 'connected',
      authConfigured: Boolean(process.env.NEON_AUTH_URL?.trim()),
      aiConfigured: Boolean(
        process.env.GROQ_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim()
      ),
      storageConfigured: Boolean(
        process.env.BLOB_READ_WRITE_TOKEN?.trim() ||
          (process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
            process.env.CLOUDINARY_API_KEY?.trim() &&
            process.env.CLOUDINARY_API_SECRET?.trim())
      ),
    },
    version,
    requestId,
    time: new Date().toISOString(),
  };

  if (db !== 'connected') {
    sendJson(res, 503, body);
    return;
  }
  return body;
});
