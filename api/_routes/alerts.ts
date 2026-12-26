import { z } from 'zod';
import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import { HttpError, parseBody, requireMethod, withHandler } from '../_lib/http';
import { enforceWriteRateLimit } from '../_lib/rateLimit';
import { mapAlertRow } from '../_lib/rowMappers';
import { asNumber, type DbRow, resolveIdFromRequest } from '../_lib/rest';
import { priceAlertInputSchema, priceAlertPatchSchema } from '../../lib/validators';

const patchSchema = priceAlertPatchSchema.extend({
  id: z.string().uuid(),
  isTriggered: z.boolean().optional(),
  lastCheckedPrice: z.coerce.number().nonnegative().optional(),
});

export default withHandler(async (req, res) => {
  const method = requireMethod(req, 'GET', 'POST', 'PATCH', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rows = (await sql`
      select * from public.price_alerts
      where user_id = ${userId}
      order by created_at desc
    `) as DbRow[];
    const alerts = rows.map(mapAlertRow);
    return {
      alerts,
      summary: {
        total: alerts.length,
        active: alerts.filter((a) => a.isActive).length,
        triggered: alerts.filter((a) => a.isTriggered).length,
      },
    };
  }

  if (method === 'POST') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:alerts',
      limit: 60,
      windowSeconds: 60,
    });
    const input = await parseBody(req, priceAlertInputSchema);
    const rows = (await sql`
      insert into public.price_alerts (
        user_id, symbol, exchange, condition, threshold, notes, is_active
      )
      values (
        ${userId}, ${input.symbol}, ${input.exchange}, ${input.condition},
        ${input.targetPrice}, ${input.notes ?? null}, true
      )
      returning *
    `) as DbRow[];
    return { alert: mapAlertRow(rows[0]) };
  }

  if (method === 'PATCH') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:alerts',
      limit: 60,
      windowSeconds: 60,
    });
    const input = await parseBody(req, patchSchema);
    const existingRows = (await sql`
      select * from public.price_alerts
      where id = ${input.id} and user_id = ${userId}
      limit 1
    `) as DbRow[];
    const existing = existingRows[0];
    if (!existing) throw new HttpError(404, 'Alert not found', 'NOT_FOUND');

    const triggered =
      input.triggered !== undefined
        ? input.triggered
        : input.isTriggered !== undefined
          ? input.isTriggered
          : Boolean(existing.is_triggered);
    const triggeredAt = triggered
      ? existing.triggered_at ?? new Date().toISOString()
      : null;

    const merged = {
      symbol: input.symbol ?? existing.symbol,
      exchange: input.exchange ?? existing.exchange ?? 'NSE',
      condition: input.condition ?? existing.condition ?? 'above',
      threshold:
        input.targetPrice !== undefined
          ? input.targetPrice
          : asNumber(existing.threshold),
      notes: input.notes !== undefined ? input.notes : existing.notes ?? null,
      is_active:
        input.isActive !== undefined ? input.isActive : existing.is_active !== false,
      is_triggered: triggered,
      triggered_at: triggeredAt,
      last_checked_price:
        input.lastCheckedPrice !== undefined
          ? input.lastCheckedPrice
          : existing.last_checked_price ?? null,
    };

    const rows = (await sql`
      update public.price_alerts
      set symbol = ${merged.symbol},
          exchange = ${merged.exchange},
          condition = ${merged.condition},
          threshold = ${merged.threshold},
          notes = ${merged.notes},
          is_active = ${merged.is_active},
          is_triggered = ${merged.is_triggered},
          triggered_at = ${merged.triggered_at}::timestamptz,
          last_checked_price = ${merged.last_checked_price},
          updated_at = now()
      where id = ${input.id} and user_id = ${userId}
      returning *
    `) as DbRow[];
    if (!rows[0]) throw new HttpError(404, 'Alert not found', 'NOT_FOUND');
    return { alert: mapAlertRow(rows[0]) };
  }

  await enforceWriteRateLimit(res, {
    userId,
    endpoint: 'write:alerts',
    limit: 60,
    windowSeconds: 60,
  });
  const id = await resolveIdFromRequest(req);
  const deleted = (await sql`
    delete from public.price_alerts
    where id = ${id} and user_id = ${userId}
    returning id
  `) as DbRow[];
  if (!deleted[0]) throw new HttpError(404, 'Alert not found', 'NOT_FOUND');
  return { deleted: true, id };
});
