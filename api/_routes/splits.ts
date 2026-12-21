import { z } from 'zod';
import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import { HttpError, parseBody, requireMethod, withHandler } from '../_lib/http';
import { mapSplitRow } from '../_lib/rowMappers';
import { asNumber, resolveIdFromRequest } from '../_lib/rest';
import { splitInputSchema, splitPatchSchema } from '../../lib/validators';

type Row = Record<string, any>;
const patchSchema = splitPatchSchema.extend({ id: z.string().uuid() });

export default withHandler(async (req, _res) => {
  const method = requireMethod(req, 'GET', 'POST', 'PATCH', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rows = (await sql`
      select * from public.split_entries
      where user_id = ${userId}
      order by created_at desc
    `) as Row[];
    const splits = rows.map(mapSplitRow);
    const owedToMe = splits
      .filter((s) => s.direction === 'owed_to_me' && !s.settled)
      .reduce((sum, s) => sum + s.amount, 0);
    const iOwe = splits
      .filter((s) => s.direction === 'i_owe' && !s.settled)
      .reduce((sum, s) => sum + s.amount, 0);
    return {
      splits,
      summary: {
        owedToMe,
        iOwe,
        net: owedToMe - iOwe,
        unsettledCount: splits.filter((s) => !s.settled).length,
      },
    };
  }

  if (method === 'POST') {
    const input = await parseBody(req, splitInputSchema);
    const txRows = (await sql`
      select id from public.transactions
      where id = ${input.transactionId} and user_id = ${userId}
      limit 1
    `) as Row[];
    if (!txRows[0]) {
      throw new HttpError(404, 'Transaction not found', 'NOT_FOUND');
    }
    const rows = (await sql`
      insert into public.split_entries (
        user_id, transaction_id, person_name, amount, direction, settled
      )
      values (
        ${userId}, ${input.transactionId}, ${input.personName}, ${input.amount},
        ${input.direction}, ${Boolean(input.settled)}
      )
      returning *
    `) as Row[];
    return { split: mapSplitRow(rows[0]) };
  }

  if (method === 'PATCH') {
    const input = await parseBody(req, patchSchema);
    const existingRows = (await sql`
      select * from public.split_entries
      where id = ${input.id} and user_id = ${userId}
      limit 1
    `) as Row[];
    const existing = existingRows[0];
    if (!existing) throw new HttpError(404, 'Split not found', 'NOT_FOUND');
    const merged = {
      person_name: input.personName ?? existing.person_name,
      amount: input.amount !== undefined ? input.amount : asNumber(existing.amount),
      direction: input.direction ?? existing.direction,
      settled: input.settled !== undefined ? input.settled : Boolean(existing.settled),
    };
    const rows = (await sql`
      update public.split_entries
      set person_name = ${merged.person_name},
          amount = ${merged.amount},
          direction = ${merged.direction},
          settled = ${merged.settled}
      where id = ${input.id} and user_id = ${userId}
      returning *
    `) as Row[];
    if (!rows[0]) throw new HttpError(404, 'Split not found', 'NOT_FOUND');
    return { split: mapSplitRow(rows[0]) };
  }

  const id = await resolveIdFromRequest(req);
  const deleted = (await sql`
    delete from public.split_entries
    where id = ${id} and user_id = ${userId}
    returning id
  `) as Row[];
  if (!deleted[0]) throw new HttpError(404, 'Split not found', 'NOT_FOUND');
  return { deleted: true, id };
});
