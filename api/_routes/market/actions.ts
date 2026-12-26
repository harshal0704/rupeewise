import {
  getQueryParam,
  HttpError,
  requireMethod,
  setPublicCache,
  withHandler,
} from '../../_lib/http';
import { enforcePublicRateLimit } from '../../_lib/rateLimit';
import { getActions, normalizeSymbol } from '../../_lib/marketProviders';

const MAX_SYMBOLS = 10;

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');
  await enforcePublicRateLimit(req, res, 'market:actions', 60, 60);

  const raw = getQueryParam(req, 'symbols') ?? getQueryParam(req, 'symbol');
  if (!raw || !raw.trim()) {
    throw new HttpError(400, 'At least one symbol is required', 'VALIDATION_ERROR', [
      { field: 'symbols', message: 'At least one symbol is required' },
    ]);
  }
  const parts = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0 || parts.length > MAX_SYMBOLS) {
    throw new HttpError(400, 'Invalid symbol list', 'VALIDATION_ERROR', [
      {
        field: 'symbols',
        message: `Provide between 1 and ${MAX_SYMBOLS} symbols`,
      },
    ]);
  }
  const symbols: string[] = [];
  const invalid: string[] = [];
  for (const part of parts) {
    const symbol = normalizeSymbol(part);
    if (!symbol) invalid.push(part.slice(0, 30));
    else if (!symbols.includes(symbol)) symbols.push(symbol);
  }
  if (invalid.length > 0) {
    throw new HttpError(400, 'Invalid market symbols', 'VALIDATION_ERROR', [
      { field: 'symbols', message: `Invalid symbol(s): ${invalid.slice(0, 5).join(', ')}` },
    ]);
  }

  const actions = await getActions(symbols, { now: new Date() });
  setPublicCache(res, 86_400);

  let latest = -Infinity;
  for (const action of actions) {
    if (!action.asOf) continue;
    const ms = Date.parse(action.asOf);
    if (Number.isFinite(ms) && ms > latest) latest = ms;
  }

  return {
    actions,
    asOf: Number.isFinite(latest) ? new Date(latest).toISOString() : null,
    source: 'yahoo' as const,
    isStale: actions.some((action) => action.isStale),
  };
});
