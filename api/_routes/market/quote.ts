import {
  getQueryParam,
  HttpError,
  requireMethod,
  setPublicCache,
  withHandler,
} from '../../_lib/http';
import { enforcePublicRateLimit } from '../../_lib/rateLimit';
import { getQuotes, normalizeSymbol, quoteTtlSeconds } from '../../_lib/marketProviders';

const MAX_SYMBOLS = 20;

function invalidSymbols(message: string, field = 'symbols'): HttpError {
  return new HttpError(400, 'Invalid market symbols', 'VALIDATION_ERROR', [
    { field, message },
  ]);
}

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');
  await enforcePublicRateLimit(req, res, 'market:quote', 120, 60);

  const raw = getQueryParam(req, 'symbols') ?? getQueryParam(req, 'symbol');
  if (!raw || !raw.trim()) {
    throw invalidSymbols('At least one symbol is required');
  }
  const parts = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    throw invalidSymbols('At least one symbol is required');
  }
  if (parts.length > MAX_SYMBOLS) {
    throw invalidSymbols(`A maximum of ${MAX_SYMBOLS} symbols is allowed`);
  }
  const normalized: string[] = [];
  const invalid: string[] = [];
  for (const part of parts) {
    const symbol = normalizeSymbol(part);
    if (!symbol) invalid.push(part.slice(0, 30));
    else if (!normalized.includes(symbol)) normalized.push(symbol);
  }
  if (invalid.length > 0) {
    throw invalidSymbols(`Invalid symbol(s): ${invalid.slice(0, 5).join(', ')}`);
  }

  const now = new Date();
  const quotes = await getQuotes(normalized, { now });
  setPublicCache(res, quoteTtlSeconds(now));

  let latest = -Infinity;
  for (const quote of quotes) {
    if (!quote.asOf) continue;
    const ms = Date.parse(quote.asOf);
    if (Number.isFinite(ms) && ms > latest) latest = ms;
  }

  return {
    quotes,
    asOf: Number.isFinite(latest) ? new Date(latest).toISOString() : null,
    source: 'yahoo' as const,
    isStale: quotes.some((quote) => quote.isStale),
  };
});
