import { requireMethod, setPublicCache, withHandler } from '../../_lib/http';
import { enforcePublicRateLimit } from '../../_lib/rateLimit';
import { getIndices, quoteTtlSeconds } from '../../_lib/marketProviders';

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');
  await enforcePublicRateLimit(req, res, 'market:indices', 120, 60);

  const now = new Date();
  const payload = await getIndices({ now });
  setPublicCache(res, quoteTtlSeconds(now));
  return payload;
});
