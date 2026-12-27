import { z } from 'zod';
import { getDb } from '../_lib/db';
import { getQueryParam, getRequestId, parseBody, requireMethod, sendJson, withHandler } from '../_lib/http';
import { enforcePublicRateLimit } from '../_lib/rateLimit';
import { reportTelemetry } from '../_lib/telemetry';

const clientErrSchema = z.object({
  message: z.string().trim().min(1).max(600),
  route: z.string().trim().max(200).optional(),
  component: z.string().trim().max(100).optional(),
});

export default withHandler(async (req, res) => {
  const isClientErr =
    (req.method ?? 'GET').toUpperCase() === 'POST' &&
    getQueryParam(req, 'client_err') === '1';

  if (isClientErr) {
    await enforcePublicRateLimit(req, res, 'telemetry:client', 20, 60);
    const body = await parseBody(req, clientErrSchema);
    const requestId = getRequestId(req, res);
    void reportTelemetry({
      level: 'error',
      event: 'client.error_boundary',
      requestId,
      path: (body.route ?? '/').split('?')[0],
      message: body.message,
      meta: { component: body.component ?? 'app' },
    }).catch(() => undefined);
    return { accepted: true, requestId };
  }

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
