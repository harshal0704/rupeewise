import { z } from 'zod';
import { requireAuth } from './_lib/auth';
import { getDb } from './_lib/db';
import { HttpError, parseBody, requireMethod, withHandler } from './_lib/http';
import { mapBudgetRow } from './_lib/rowMappers';
import {
  getQueryParam,
  istMonthRange,
  readOptionalJsonObject,
  resolveIdFromRequest,
} from './_lib/rest';
import { budgetInputSchema } from '../lib/validators';

type Row = Record<string, any>;

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export default withHandler(async (req, _res) => {
  const method = requireMethod(req, 'GET', 'PUT', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const now = new Date();
    const month = istMonthRange(now);
    const budgetRows = (await sql`
      select * from public.budgets
      where user_id = ${userId}
      order by category asc
    `) as Row[];
    const txRows = (await sql`
      select category, amount from public.transactions
      where user_id = ${userId}
        and type = 'debit'
        and date >= ${month.start}::date
        and date <= ${month.end}::date
    `) as Row[];

    const spentByCategory = new Map<string, number>();
    for (const row of txRows) {
      const key = String(row.category ?? 'Other').trim().toLowerCase();
      spentByCategory.set(
        key,
        (spentByCategory.get(key) ?? 0) + Number(row.amount ?? 0)
      );
    }

    const budgets = budgetRows.map((row) => {
      const budget = mapBudgetRow(row);
      const spent = round2(
        spentByCategory.get(budget.category.trim().toLowerCase()) ?? 0
      );
      const remaining = round2(budget.monthlyLimit - spent);
      const pct = budget.monthlyLimit > 0 ? round2((spent / budget.monthlyLimit) * 100) : 0;
      const projectedSpend =
        month.dayOfMonth > 0
          ? round2((spent / month.dayOfMonth) * month.daysInMonth)
          : 0;
      return {
        ...budget,
        spent,
        remaining,
        pct,
        burnRatePerDay: round2(spent / Math.max(1, month.dayOfMonth)),
        projectedSpend,
        projectedOver: projectedSpend > budget.monthlyLimit,
      };
    });

    const totalLimit = round2(
      budgets.reduce((sum, budget) => sum + budget.monthlyLimit, 0)
    );
    const totalSpent = round2(budgets.reduce((sum, budget) => sum + budget.spent, 0));

    return {
      budgets,
      month: month.monthKey,
      summary: {
        totalLimit,
        totalSpent,
        totalRemaining: round2(totalLimit - totalSpent),
        totalProjectedSpend: round2(
          budgets.reduce((sum, budget) => sum + budget.projectedSpend, 0)
        ),
      },
    };
  }

  if (method === 'PUT') {
    const input = await parseBody(req, budgetInputSchema);
    const rows = (await sql`
      insert into public.budgets (user_id, category, monthly_limit)
      values (${userId}, ${input.category}, ${input.monthlyLimit})
      on conflict (user_id, category) do update set
        monthly_limit = excluded.monthly_limit,
        updated_at = now()
      returning *
    `) as Row[];
    return { budget: mapBudgetRow(rows[0]) };
  }

  // DELETE by ?id= or ?category=
  await readOptionalJsonObject(req);
  const rawId = getQueryParam(req, 'id');
  if (rawId) {
    const deleted = (await sql`
      delete from public.budgets
      where id = ${rawId} and user_id = ${userId}
      returning id
    `) as Row[];
    if (!deleted[0]) throw new HttpError(404, 'Budget not found', 'NOT_FOUND');
    return { deleted: true, id: rawId };
  }
  const rawBody = await readOptionalJsonObject(req);
  const idFromBody = rawBody.id;
  if (typeof idFromBody === 'string' && z.string().uuid().safeParse(idFromBody).success) {
    const deleted = (await sql`
      delete from public.budgets
      where id = ${idFromBody} and user_id = ${userId}
      returning id
    `) as Row[];
    if (!deleted[0]) throw new HttpError(404, 'Budget not found', 'NOT_FOUND');
    return { deleted: true, id: idFromBody };
  }
  const category =
    getQueryParam(req, 'category') ??
    (typeof rawBody.category === 'string' ? rawBody.category : undefined);
  if (!category?.trim()) {
    throw new HttpError(400, 'Budget id or category is required', 'VALIDATION_ERROR');
  }
  const deleted = (await sql`
    delete from public.budgets
    where user_id = ${userId} and lower(category) = ${category.trim().toLowerCase()}
    returning id
  `) as Row[];
  if (!deleted[0]) throw new HttpError(404, 'Budget not found', 'NOT_FOUND');
  return { deleted: true };
});
