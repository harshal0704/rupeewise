import { requireMethod, setPublicCache, withHandler } from '../_lib/http';
import { enforcePublicRateLimit } from '../_lib/rateLimit';
import { fetchNews } from '../_lib/marketProviders';

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');
  await enforcePublicRateLimit(req, res, 'news', 60, 60);

  const payload = await fetchNews({ now: new Date() });
  setPublicCache(res, 600);
  return payload;
});
