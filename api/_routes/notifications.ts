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
import { readOptionalJsonObject } from '../_lib/rest';
import { mapNotificationRow } from '../_lib/rowMappers';
import { getQueryInt } from '../_lib/rest';
import { notificationPatchSchema } from '../../lib/validators';

type Row = Record<string, unknown>;

const patchBodySchema = notificationPatchSchema.extend({
  id: z.string().uuid().optional(),
});

export default withHandler(async (req, _res) => {
  const method = requireMethod(req, 'GET', 'PATCH', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const limit = getQueryInt(req, 'limit', 50, 1, 200);
    const unreadOnlyRaw = getQueryParam(req, 'unreadOnly') ?? getQueryParam(req, 'unread');
    const unreadOnly = unreadOnlyRaw === 'true' || unreadOnlyRaw === '1';

    const rows = (await sql`
      select * from public.notifications
      where user_id = ${userId}
        and (${unreadOnly} = false or is_read = false)
      order by created_at desc
      limit ${limit}
    `) as Row[];
    const countRows = (await sql`
      select count(*)::int as count from public.notifications
      where user_id = ${userId} and is_read = false
    `) as Array<{ count?: number }>;
    const totalRows = (await sql`
      select count(*)::int as count from public.notifications
      where user_id = ${userId}
    `) as Array<{ count?: number }>;

    return {
      notifications: rows.map(mapNotificationRow),
      unreadCount: Number(countRows[0]?.count ?? 0),
      total: Number(totalRows[0]?.count ?? 0),
    };
  }

  if (method === 'PATCH') {
    const input = await parseBody(req, patchBodySchema);

    if (input.markAllRead) {
      const updated = (await sql`
        update public.notifications
        set is_read = true
        where user_id = ${userId} and is_read = false
        returning id
      `) as Row[];
      return {
        updated: updated.length,
        markAllRead: true,
        unreadCount: 0,
      };
    }

    if (!input.id) {
      throw new HttpError(
        400,
        'Notification id or markAllRead is required',
        'VALIDATION_ERROR'
      );
    }
    const isRead = input.isRead ?? true;
    const rows = (await sql`
      update public.notifications
      set is_read = ${isRead}
      where id = ${input.id} and user_id = ${userId}
      returning *
    `) as Row[];
    if (!rows[0]) throw new HttpError(404, 'Notification not found', 'NOT_FOUND');
    const countRows = (await sql`
      select count(*)::int as count from public.notifications
      where user_id = ${userId} and is_read = false
    `) as Array<{ count?: number }>;
    return {
      notification: mapNotificationRow(rows[0]),
      unreadCount: Number(countRows[0]?.count ?? 0),
    };
  }

  // DELETE — one notification by id, or all notifications when no id given.
  const body = await readOptionalJsonObject(req);
  const rawId = body.id ?? getQueryParam(req, 'id');
  if (rawId !== undefined && rawId !== null && rawId !== '') {
    const parsedId = z.string().uuid().safeParse(rawId);
    if (!parsedId.success) {
      throw new HttpError(400, 'Validation failed', 'VALIDATION_ERROR', parsedId.error.issues);
    }
    const deleted = (await sql`
      delete from public.notifications
      where id = ${parsedId.data} and user_id = ${userId}
      returning id
    `) as Row[];
    if (!deleted[0]) {
      throw new HttpError(404, 'Notification not found', 'NOT_FOUND');
    }
    return { deleted: true, id: parsedId.data, deletedCount: 1 };
  }

  const deleted = (await sql`
    delete from public.notifications
    where user_id = ${userId}
    returning id
  `) as Row[];
  return { deleted: true, id: null, deletedCount: deleted.length };
});
