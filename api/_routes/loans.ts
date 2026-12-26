import { z } from 'zod';
import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import { HttpError, parseBody, requireMethod, withHandler } from '../_lib/http';
import { enforceWriteRateLimit } from '../_lib/rateLimit';
import { mapLoanRow } from '../_lib/rowMappers';
import { asNumber, type DbRow, resolveIdFromRequest } from '../_lib/rest';
import { loanInputSchema, loanPatchSchema } from '../../lib/validators';

const patchSchema = loanPatchSchema.extend({ id: z.string().uuid() });

export default withHandler(async (req, res) => {
  const method = requireMethod(req, 'GET', 'POST', 'PATCH', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rows = (await sql`
      select * from public.loans
      where user_id = ${userId}
      order by created_at asc
    `) as DbRow[];
    const loans = rows.map(mapLoanRow);
    const summary = {
      count: loans.length,
      totalOutstanding: loans.reduce((sum, loan) => sum + loan.outstanding, 0),
      totalPrincipal: loans.reduce((sum, loan) => sum + loan.principal, 0),
      totalMonthlyEmi: loans.reduce((sum, loan) => sum + loan.emi, 0),
    };
    return { loans, summary };
  }

  if (method === 'POST') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:loans',
      limit: 60,
      windowSeconds: 60,
    });
    const input = await parseBody(req, loanInputSchema);
    const rows = (await sql`
      insert into public.loans (
        user_id, name, loan_type, principal, outstanding,
        interest_rate_pct, emi, remaining_months, is_sample
      )
      values (
        ${userId}, ${input.name}, ${input.loanType}, ${input.principal},
        ${input.outstanding}, ${input.interestRatePct}, ${input.emi},
        ${input.remainingMonths}, ${Boolean(input.isSample)}
      )
      returning *
    `) as DbRow[];
    return { loan: mapLoanRow(rows[0]) };
  }

  if (method === 'PATCH') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:loans',
      limit: 60,
      windowSeconds: 60,
    });
    const input = await parseBody(req, patchSchema);
    const existingRows = (await sql`
      select * from public.loans
      where id = ${input.id} and user_id = ${userId}
      limit 1
    `) as DbRow[];
    const existing = existingRows[0];
    if (!existing) throw new HttpError(404, 'Loan not found', 'NOT_FOUND');
    const merged = {
      name: input.name ?? existing.name,
      loan_type: input.loanType ?? existing.loan_type ?? 'personal',
      principal:
        input.principal !== undefined ? input.principal : asNumber(existing.principal),
      outstanding:
        input.outstanding !== undefined
          ? input.outstanding
          : asNumber(existing.outstanding),
      interest_rate_pct:
        input.interestRatePct !== undefined
          ? input.interestRatePct
          : asNumber(existing.interest_rate_pct),
      emi: input.emi !== undefined ? input.emi : asNumber(existing.emi),
      remaining_months:
        input.remainingMonths !== undefined
          ? input.remainingMonths
          : Math.round(asNumber(existing.remaining_months)),
      is_sample:
        input.isSample !== undefined ? input.isSample : Boolean(existing.is_sample),
    };
    const rows = (await sql`
      update public.loans
      set name = ${merged.name},
          loan_type = ${merged.loan_type},
          principal = ${merged.principal},
          outstanding = ${merged.outstanding},
          interest_rate_pct = ${merged.interest_rate_pct},
          emi = ${merged.emi},
          remaining_months = ${merged.remaining_months},
          is_sample = ${merged.is_sample},
          updated_at = now()
      where id = ${input.id} and user_id = ${userId}
      returning *
    `) as DbRow[];
    if (!rows[0]) throw new HttpError(404, 'Loan not found', 'NOT_FOUND');
    return { loan: mapLoanRow(rows[0]) };
  }

  await enforceWriteRateLimit(res, {
    userId,
    endpoint: 'write:loans',
    limit: 60,
    windowSeconds: 60,
  });
  const id = await resolveIdFromRequest(req);
  const deleted = (await sql`
    delete from public.loans
    where id = ${id} and user_id = ${userId}
    returning id
  `) as DbRow[];
  if (!deleted[0]) throw new HttpError(404, 'Loan not found', 'NOT_FOUND');
  return { deleted: true, id };
});
