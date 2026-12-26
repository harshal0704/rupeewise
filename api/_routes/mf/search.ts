import {
  getQueryParam,
  HttpError,
  requireMethod,
  setPublicCache,
  withHandler,
} from '../../_lib/http';
import { enforcePublicRateLimit } from '../../_lib/rateLimit';
import { searchMutualFunds } from '../../_lib/marketProviders';

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');
  await enforcePublicRateLimit(req, res, 'mf:search', 60, 60);

  const raw = (getQueryParam(req, 'q') ?? getQueryParam(req, 'query') ?? '').trim();
  if (raw.length < 1 || raw.length > 60) {
    throw new HttpError(400, 'Invalid fund search query', 'VALIDATION_ERROR', [
      { field: 'q', message: 'Query must be between 1 and 60 characters' },
    ]);
  }

  const payload = await searchMutualFunds(raw, { now: new Date() });
  setPublicCache(res, 86_400);
  return payload;
});
