import {
  getQueryParam,
  HttpError,
  requireMethod,
  setPublicCache,
  withHandler,
} from '../../_lib/http';
import { enforcePublicRateLimit } from '../../_lib/rateLimit';
import { getMutualFund, normalizeSchemeCode } from '../../_lib/marketProviders';

function schemeCodeFromPath(req: { url?: string }): string | undefined {
  if (typeof req.url !== 'string') return undefined;
  try {
    const pathname = new URL(req.url, 'https://localhost').pathname;
    const prefix = '/api/mf/';
    if (!pathname.startsWith(prefix)) return undefined;
    const segment = pathname.slice(prefix.length).split('/')[0] ?? '';
    return decodeURIComponent(segment);
  } catch {
    return undefined;
  }
}

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');
  await enforcePublicRateLimit(req, res, 'mf:detail', 120, 60);

  const raw = getQueryParam(req, 'code') ?? schemeCodeFromPath(req as { url?: string });
  const code = normalizeSchemeCode(raw);
  if (code === null) {
    throw new HttpError(400, 'Invalid AMFI scheme code', 'VALIDATION_ERROR', [
      { field: 'code', message: 'Scheme code must be 1–8 digits' },
    ]);
  }

  const payload = await getMutualFund(code, { now: new Date() });
  setPublicCache(res, 21_600);
  return payload;
});
