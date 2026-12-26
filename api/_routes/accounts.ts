import { z } from 'zod';
import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import { HttpError, parseBody, requireMethod, withHandler } from '../_lib/http';
import { enforceWriteRateLimit } from '../_lib/rateLimit';
import { mapAccountRow } from '../_lib/rowMappers';
import { asNumber, type DbRow, resolveIdFromRequest } from '../_lib/rest';
import { accountInputSchema, accountPatchSchema } from '../../lib/validators';

const patchSchema = accountPatchSchema.extend({ id: z.string().uuid() });

export default withHandler(async (req, res) => {
  const method = requireMethod(req, 'GET', 'POST', 'PATCH', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rows = (await sql`
      select * from public.bank_accounts
      where user_id = ${userId}
      order by created_at asc
    `) as DbRow[];
    const accounts = rows.map(mapAccountRow);
    const totalBalance = accounts.reduce((sum, account) => sum + account.balance, 0);
    const creditCardDues = accounts
      .filter((a) => a.accountType === 'credit_card')
      .reduce((sum, a) => sum + a.balance, 0);
    const liquidBalance = accounts
      .filter((a) => ['savings', 'current', 'cash'].includes(a.accountType))
      .reduce((sum, a) => sum + a.balance, 0);
    return {
      accounts,
      summary: {
        count: accounts.length,
        totalBalance,
        liquidBalance,
        creditCardDues,
        netBalance: totalBalance - creditCardDues * 2,
      },
    };
  }

  if (method === 'POST') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:accounts',
      limit: 60,
      windowSeconds: 60,
    });
    const input = await parseBody(req, accountInputSchema);
    const rows = (await sql`
      insert into public.bank_accounts (
        user_id, name, institution, account_type, balance, is_sample
      )
      values (
        ${userId}, ${input.name}, ${input.institution}, ${input.accountType},
        ${input.balance}, ${Boolean(input.isSample)}
      )
      returning *
    `) as DbRow[];
    return { account: mapAccountRow(rows[0]) };
  }

  if (method === 'PATCH') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:accounts',
      limit: 60,
      windowSeconds: 60,
    });
    const input = await parseBody(req, patchSchema);
    const existingRows = (await sql`
      select * from public.bank_accounts
      where id = ${input.id} and user_id = ${userId}
      limit 1
    `) as DbRow[];
    const existing = existingRows[0];
    if (!existing) throw new HttpError(404, 'Account not found', 'NOT_FOUND');
    const merged = {
      name: input.name ?? existing.name,
      institution: input.institution ?? existing.institution ?? 'Manual',
      account_type: input.accountType ?? existing.account_type ?? 'savings',
      balance: input.balance !== undefined ? input.balance : asNumber(existing.balance),
      is_sample: input.isSample !== undefined ? input.isSample : Boolean(existing.is_sample),
    };
    const rows = (await sql`
      update public.bank_accounts
      set name = ${merged.name},
          institution = ${merged.institution},
          account_type = ${merged.account_type},
          balance = ${merged.balance},
          is_sample = ${merged.is_sample},
          updated_at = now()
      where id = ${input.id} and user_id = ${userId}
      returning *
    `) as DbRow[];
    if (!rows[0]) throw new HttpError(404, 'Account not found', 'NOT_FOUND');
    return { account: mapAccountRow(rows[0]) };
  }

  await enforceWriteRateLimit(res, {
    userId,
    endpoint: 'write:accounts',
    limit: 60,
    windowSeconds: 60,
  });
  const id = await resolveIdFromRequest(req);
  const deleted = (await sql`
    delete from public.bank_accounts
    where id = ${id} and user_id = ${userId}
    returning id
  `) as DbRow[];
  if (!deleted[0]) throw new HttpError(404, 'Account not found', 'NOT_FOUND');
  return { deleted: true, id };
});
