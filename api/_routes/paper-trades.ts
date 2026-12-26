import { z } from 'zod';
import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import { HttpError, parseBody, requireMethod, withHandler } from '../_lib/http';
import { withIdempotency } from '../_lib/idempotency';
import { enforceWriteRateLimit } from '../_lib/rateLimit';
import { mapPaperTradeRow } from '../_lib/rowMappers';
import { asNullableNumber, asNumber, type DbRow, resolveIdFromRequest } from '../_lib/rest';
import { computeTradeExpectancy } from '../../lib/portfolioMath';
import { paperTradeInputSchema, paperTradePatchSchema } from '../../lib/validators';

const patchSchema = paperTradePatchSchema.extend({ id: z.string().uuid() });

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export default withHandler(async (req, res) => {
  const method = requireMethod(req, 'GET', 'POST', 'PATCH', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rows = (await sql`
      select * from public.paper_trades
      where user_id = ${userId}
      order by entry_date desc, created_at desc
    `) as DbRow[];
    const trades = rows.map(mapPaperTradeRow);
    const closed = trades.filter(
      (trade) => trade.status === 'closed' && trade.pnl !== null
    );
    const expectancy = computeTradeExpectancy(
      closed.map((trade) => ({
        direction: trade.positionType as 'long' | 'short',
        entryPrice: trade.entryPrice,
        exitPrice: trade.exitPrice ?? trade.entryPrice,
        quantity: trade.quantity,
        fees: trade.fees,
      }))
    );
    const realizedPnl = round2(
      closed.reduce((sum, trade) => sum + (trade.pnl ?? 0), 0)
    );

    return {
      trades,
      expectancy,
      summary: {
        ...expectancy,
        totalTrades: trades.length,
        openTrades: trades.filter((t) => t.status === 'open').length,
        closedTrades: closed.length,
        totalPnl: realizedPnl,
        totalFees: round2(trades.reduce((sum, t) => sum + t.fees, 0)),
      },
    };
  }

  if (method === 'POST') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:paper-trades',
      limit: 90,
      windowSeconds: 60,
    });
    const input = await parseBody(req, paperTradeInputSchema);
    return withIdempotency(
      req,
      res,
      { userId, endpoint: 'paper-trades:POST', payload: input },
      async () => {
        const isClosed = input.exitPrice !== null && input.exitPrice !== undefined;
        const rows = (await sql`
          insert into public.paper_trades (
            user_id, symbol, exchange, position_type, entry_price, quantity,
            entry_date, exit_price, exit_date, fees, strategy_tag, status, notes
          )
          values (
            ${userId}, ${input.symbol}, ${input.exchange}, ${input.direction},
            ${input.entryPrice}, ${input.quantity}, ${input.entryDate}::timestamptz,
            ${input.exitPrice ?? null},
            ${isClosed ? input.exitDate ?? new Date().toISOString() : input.exitDate ?? null}::timestamptz,
            ${input.fees ?? 0}, ${input.strategyTag ?? null},
            ${isClosed ? 'closed' : 'open'}, ${input.notes ?? null}
          )
          returning *
        `) as DbRow[];
        return { body: { trade: mapPaperTradeRow(rows[0]) } };
      }
    );
  }

  if (method === 'PATCH') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:paper-trades',
      limit: 90,
      windowSeconds: 60,
    });
    const input = await parseBody(req, patchSchema);
    return withIdempotency(
      req,
      res,
      { userId, endpoint: 'paper-trades:PATCH', payload: input },
      async () => {
        const existingRows = (await sql`
          select * from public.paper_trades
          where id = ${input.id} and user_id = ${userId}
          limit 1
        `) as DbRow[];
        const existing = existingRows[0];
        if (!existing) throw new HttpError(404, 'Paper trade not found', 'NOT_FOUND');

        const exitPrice =
          input.exitPrice !== undefined
            ? input.exitPrice
            : asNullableNumber(existing.exit_price);
        const status =
          exitPrice !== null ? 'closed' : existing.status === 'cancelled' ? 'cancelled' : 'open';
        const exitDate =
          input.exitDate !== undefined
            ? input.exitDate
            : exitPrice !== null
              ? existing.exit_date ?? new Date().toISOString()
              : null;

        const merged = {
          symbol: input.symbol ?? existing.symbol,
          exchange: input.exchange ?? existing.exchange ?? 'NSE',
          position_type: input.direction ?? existing.position_type ?? 'long',
          entry_price:
            input.entryPrice !== undefined
              ? input.entryPrice
              : asNumber(existing.entry_price),
          quantity:
            input.quantity !== undefined ? input.quantity : asNumber(existing.quantity),
          entry_date: input.entryDate ?? existing.entry_date,
          exit_price: exitPrice,
          exit_date: exitDate,
          fees: input.fees !== undefined ? input.fees : asNumber(existing.fees),
          strategy_tag:
            input.strategyTag !== undefined
              ? input.strategyTag
              : existing.strategy_tag ?? null,
          notes: input.notes !== undefined ? input.notes : existing.notes ?? null,
          status,
        };

        const rows = (await sql`
          update public.paper_trades
          set symbol = ${merged.symbol},
              exchange = ${merged.exchange},
              position_type = ${merged.position_type},
              entry_price = ${merged.entry_price},
              quantity = ${merged.quantity},
              entry_date = ${merged.entry_date}::timestamptz,
              exit_price = ${merged.exit_price},
              exit_date = ${merged.exit_date}::timestamptz,
              fees = ${merged.fees},
              strategy_tag = ${merged.strategy_tag},
              notes = ${merged.notes},
              status = ${merged.status},
              updated_at = now()
          where id = ${input.id} and user_id = ${userId}
          returning *
        `) as DbRow[];
        if (!rows[0]) throw new HttpError(404, 'Paper trade not found', 'NOT_FOUND');
        return { body: { trade: mapPaperTradeRow(rows[0]) } };
      }
    );
  }

  await enforceWriteRateLimit(res, {
    userId,
    endpoint: 'write:paper-trades',
    limit: 90,
    windowSeconds: 60,
  });
  const id = await resolveIdFromRequest(req);
  const deleted = (await sql`
    delete from public.paper_trades
    where id = ${id} and user_id = ${userId}
    returning id
  `) as DbRow[];
  if (!deleted[0]) throw new HttpError(404, 'Paper trade not found', 'NOT_FOUND');
  return { deleted: true, id };
});
