import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import { HttpError, parseBody, requireMethod, withHandler } from '../_lib/http';
import { mapStrategyRow } from '../_lib/rowMappers';
import { resolveIdFromRequest } from '../_lib/rest';
import { strategyInputSchema } from '../../lib/validators';

type Row = Record<string, unknown>;

export default withHandler(async (req, _res) => {
  const method = requireMethod(req, 'GET', 'POST', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rows = (await sql`
      select * from public.strategies
      where user_id = ${userId}
      order by created_at desc
    `) as Row[];
    return { strategies: rows.map(mapStrategyRow) };
  }

  if (method === 'POST') {
    const input = await parseBody(req, strategyInputSchema);
    const rows = (await sql`
      insert into public.strategies (
        user_id, name, description, rules, is_active
      )
      values (
        ${userId}, ${input.name},
        ${typeof (input.config as Record<string, unknown>)?.description === 'string'
          ? ((input.config as Record<string, unknown>).description as string)
          : null},
        ${JSON.stringify(input.config ?? {})}::jsonb,
        true
      )
      returning *
    `) as Row[];
    return { strategy: mapStrategyRow(rows[0]) };
  }

  const id = await resolveIdFromRequest(req);
  const deleted = (await sql`
    delete from public.strategies
    where id = ${id} and user_id = ${userId}
    returning id
  `) as Row[];
  if (!deleted[0]) throw new HttpError(404, 'Strategy not found', 'NOT_FOUND');
  return { deleted: true, id };
});
