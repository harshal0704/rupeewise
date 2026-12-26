import { z } from 'zod';
import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import {
  HttpError,
  getQueryParam,
  parseBody,
  requireMethod,
  withHandler,
} from '../_lib/http';
import { getMutualFund, getQuotes, type MarketQuote } from '../_lib/marketProviders';
import { mapWatchlistRow } from '../_lib/rowMappers';
import { asString, readOptionalJsonObject } from '../_lib/rest';
import { watchlistInputSchema } from '../../lib/validators';

type Row = Record<string, unknown>;

function yahooSymbol(symbol: string, exchange: string | null): string {
  const raw = symbol.trim().toUpperCase();
  if (!raw) return raw;
  if (raw.startsWith('^') || raw.includes('.')) return raw;
  if (exchange === 'BSE') return `${raw}.BO`;
  if (exchange === 'NSE') return `${raw}.NS`;
  return raw;
}

const deleteSchema = z
  .object({
    id: z.string().uuid().optional(),
    symbol: z.string().trim().min(1).max(40).optional(),
    exchange: z.enum(['NSE', 'BSE', 'US', 'AMFI']).optional(),
  })
  .refine((v) => Boolean(v.id || v.symbol), {
    message: 'id or symbol is required',
  });

export default withHandler(async (req, _res) => {
  const method = requireMethod(req, 'GET', 'POST', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rows = (await sql`
      select * from public.watchlist
      where user_id = ${userId}
      order by created_at asc
    `) as Row[];
    const now = new Date();

    const equityRows: Row[] = [];
    const fundRows: Row[] = [];
    for (const row of rows) {
      const exchange = asString(row.exchange)?.toUpperCase() ?? 'NSE';
      if (asString(row.asset_type) === 'mf' || exchange === 'AMFI') {
        fundRows.push(row);
      } else {
        equityRows.push(row);
      }
    }

    const symbols = [
      ...new Set(
        equityRows.map((row) =>
          yahooSymbol(String(row.symbol ?? ''), asString(row.exchange)?.toUpperCase() ?? 'NSE')
        )
      ),
    ].filter(Boolean);

    const [quotes, funds] = await Promise.all([
      symbols.length
        ? getQuotes(symbols, { now }).catch(() => [])
        : Promise.resolve([]),
      Promise.all(
        fundRows.map(async (row) => {
          try {
            return await getMutualFund(String(row.symbol), { now });
          } catch {
            return null;
          }
        })
      ),
    ]);

    const quoteBySymbol = new Map<string, MarketQuote>(
      quotes.map((q) => [q.symbol, q])
    );
    let isStale = false;
    const byId = new Map<string, Record<string, unknown>>();

    for (const row of equityRows) {
      const exchange = asString(row.exchange)?.toUpperCase() ?? 'NSE';
      const symbol = yahooSymbol(String(row.symbol ?? ''), exchange);
      const quote = quoteBySymbol.get(symbol);
      if (quote?.isStale) isStale = true;
      const base = mapWatchlistRow(row);
      byId.set(String(row.id), {
        ...base,
        currency: quote?.currency ?? (exchange === 'US' ? 'USD' : 'INR'),
        price: quote?.price ?? null,
        change: quote?.change ?? null,
        changePercent: quote?.changePercent ?? null,
        previousClose: quote?.previousClose ?? null,
        asOf: quote?.asOf ?? null,
        source: quote?.source ?? null,
        status: quote?.status ?? 'unavailable',
        isStale: quote?.isStale ?? false,
        quote: quote ?? null,
      });
    }

    for (let i = 0; i < fundRows.length; i++) {
      const row = fundRows[i];
      const fund = funds[i];
      if (fund?.isStale) isStale = true;
      const base = mapWatchlistRow(row);
      byId.set(String(row.id), {
        ...base,
        currency: 'INR',
        price: fund?.nav ?? null,
        change: null,
        changePercent: null,
        previousClose: null,
        asOf: fund?.asOf ?? null,
        source: fund?.source ?? 'amfi',
        status: fund?.status === 'ok' ? 'delayed' : 'unavailable',
        isStale: fund?.isStale ?? false,
        navDate: fund?.navDate ?? null,
        quote: fund ?? null,
      });
    }

    const watchlist = rows
      .map((row) => byId.get(String(row.id)))
      .filter(Boolean) as Record<string, unknown>[];

    return {
      watchlist,
      items: watchlist,
      count: watchlist.length,
      isStale,
      asOf: now.toISOString(),
    };
  }

  if (method === 'POST') {
    const input = await parseBody(req, watchlistInputSchema);
    const rows = (await sql`
      insert into public.watchlist (user_id, symbol, exchange, name, asset_type)
      values (${userId}, ${input.symbol}, ${input.exchange}, ${input.name ?? input.symbol}, ${input.assetType})
      on conflict (user_id, symbol, exchange) do update set
        name = excluded.name,
        asset_type = excluded.asset_type
      returning *
    `) as Row[];
    const item = mapWatchlistRow(rows[0]);
    return { item, watchlistItem: item };
  }

  // DELETE by json body / query params.
  const body = await readOptionalJsonObject(req);
  const rawId = body.id ?? getQueryParam(req, 'id');
  const rawSymbol = body.symbol ?? getQueryParam(req, 'symbol');
  const rawExchange = body.exchange ?? getQueryParam(req, 'exchange');
  const parsed = deleteSchema.safeParse({
    id: typeof rawId === 'string' ? rawId : undefined,
    symbol: typeof rawSymbol === 'string' ? rawSymbol : undefined,
    exchange:
      typeof rawExchange === 'string' && rawExchange.trim() !== ''
        ? rawExchange.toUpperCase()
        : undefined,
  });
  if (!parsed.success) {
    throw new HttpError(400, 'Validation failed', 'VALIDATION_ERROR', parsed.error.issues);
  }
  const input = parsed.data;

  if (input.id) {
    const deleted = (await sql`
      delete from public.watchlist
      where id = ${input.id} and user_id = ${userId}
      returning id
    `) as Row[];
    if (!deleted[0]) throw new HttpError(404, 'Watchlist item not found', 'NOT_FOUND');
    return { deleted: true, id: input.id };
  }

  const deleted = (await sql`
    delete from public.watchlist
    where user_id = ${userId}
      and symbol = ${input.symbol}
      and exchange = ${input.exchange ?? 'NSE'}
    returning id
  `) as Row[];
  if (!deleted[0]) {
    throw new HttpError(404, 'Watchlist item not found', 'NOT_FOUND');
  }
  return { deleted: true, id: deleted[0].id };
});
