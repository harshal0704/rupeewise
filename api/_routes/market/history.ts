import {
  getQueryParam,
  HttpError,
  requireMethod,
  setPublicCache,
  withHandler,
} from '../../_lib/http';
import { enforcePublicRateLimit } from '../../_lib/rateLimit';
import {
  getHistory,
  historyCacheSeconds,
  isHistoryInterval,
  isHistoryPeriod,
  normalizeSymbol,
} from '../../_lib/marketProviders';

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');
  await enforcePublicRateLimit(req, res, 'market:history', 60, 60);

  const rawSymbol = getQueryParam(req, 'symbol');
  const symbol = normalizeSymbol(rawSymbol ?? '');
  if (!symbol) {
    throw new HttpError(400, 'Invalid market symbol', 'VALIDATION_ERROR', [
      { field: 'symbol', message: 'A valid NSE/BSE/US or index symbol is required' },
    ]);
  }

  const period = (getQueryParam(req, 'period') ?? getQueryParam(req, 'range') ?? '1y').trim();
  if (!isHistoryPeriod(period)) {
    throw new HttpError(400, 'Invalid history period', 'VALIDATION_ERROR', [
      { field: 'period', message: 'Unsupported period' },
    ]);
  }

  const interval = (getQueryParam(req, 'interval') ?? '1d').trim();
  if (!isHistoryInterval(interval)) {
    throw new HttpError(400, 'Invalid candle interval', 'VALIDATION_ERROR', [
      { field: 'interval', message: 'Unsupported interval' },
    ]);
  }

  const payload = await getHistory(symbol, period, interval, { now: new Date() });
  setPublicCache(res, historyCacheSeconds(interval));
  return payload;
});
