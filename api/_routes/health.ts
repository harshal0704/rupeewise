import { getDb } from '../_lib/db';
import { requireMethod, sendJson, withHandler } from '../_lib/http';

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');

  let db: 'connected' | 'unavailable' = 'unavailable';
  try {
    const sql = getDb();
    await sql`select 1 as ok`;
    db = 'connected';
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
    version,
    time: new Date().toISOString(),
  };

  if (db !== 'connected') {
    sendJson(res, 503, body);
    return;
  }
  return body;
});
