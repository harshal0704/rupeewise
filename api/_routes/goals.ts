import { z } from 'zod';
import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import { HttpError, parseBody, requireMethod, withHandler } from '../_lib/http';
import { withIdempotency } from '../_lib/idempotency';
import { enforceWriteRateLimit } from '../_lib/rateLimit';
import { mapGoalView } from '../_lib/rowMappers';
import { asNumber, type DbRow, resolveIdFromRequest, toIsoDate } from '../_lib/rest';
import { goalInputSchema, goalPatchSchema } from '../../lib/validators';

const patchSchema = goalPatchSchema.extend({
  id: z.string().uuid(),
  contribution: z.coerce.number().positive().optional(),
  amount: z.coerce.number().positive().optional(),
});

export default withHandler(async (req, res) => {
  const method = requireMethod(req, 'GET', 'POST', 'PATCH', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rows = (await sql`
      select * from public.goals
      where user_id = ${userId}
      order by created_at asc
    `) as DbRow[];
    const goals = rows.map((row) => mapGoalView(row));
    const totalTarget = goals.reduce((sum, goal) => sum + goal.targetAmount, 0);
    const totalCurrent = goals.reduce((sum, goal) => sum + goal.currentAmount, 0);
    return {
      goals,
      summary: {
        count: goals.length,
        totalTarget,
        totalCurrent,
        overallPct: totalTarget > 0 ? Math.round((totalCurrent / totalTarget) * 10000) / 100 : 0,
      },
    };
  }

  if (method === 'POST') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:goals',
      limit: 60,
      windowSeconds: 60,
    });
    const input = await parseBody(req, goalInputSchema);
    return withIdempotency(
      req,
      res,
      { userId, endpoint: 'goals:POST', payload: input },
      async () => {
        const rows = (await sql`
          insert into public.goals (
            user_id, name, target_amount, current_amount, deadline, category,
            icon, monthly_contribution, expected_return_pct, is_sample
          )
          values (
            ${userId}, ${input.name}, ${input.targetAmount}, ${input.currentAmount},
            ${input.deadline ?? null}::date, ${input.category}, ${input.icon},
            ${input.monthlyContribution}, ${input.expectedReturnPct},
            ${Boolean(input.isSample)}
          )
          returning *
        `) as DbRow[];
        return { body: { goal: mapGoalView(rows[0]) } };
      }
    );
  }

  if (method === 'PATCH') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:goals',
      limit: 60,
      windowSeconds: 60,
    });
    const input = await parseBody(req, patchSchema);
    return withIdempotency(
      req,
      res,
      { userId, endpoint: 'goals:PATCH', payload: input },
      async () => {
        const existingRows = (await sql`
          select * from public.goals
          where id = ${input.id} and user_id = ${userId}
          limit 1
        `) as DbRow[];
        const existing = existingRows[0];
        if (!existing) throw new HttpError(404, 'Goal not found', 'NOT_FOUND');
        const contribution = input.contribution ?? input.amount ?? 0;
        const currentAmount =
          input.currentAmount !== undefined
            ? input.currentAmount
            : asNumber(existing.current_amount) + contribution;
        const merged = {
          name: input.name ?? existing.name,
          target_amount:
            input.targetAmount !== undefined
              ? input.targetAmount
              : asNumber(existing.target_amount),
          current_amount: currentAmount,
          deadline:
            input.deadline !== undefined
              ? input.deadline
              : toIsoDate(existing.deadline),
          category: input.category ?? existing.category ?? 'General',
          icon: input.icon ?? existing.icon ?? 'Target',
          monthly_contribution:
            input.monthlyContribution !== undefined
              ? input.monthlyContribution
              : asNumber(existing.monthly_contribution),
          expected_return_pct:
            input.expectedReturnPct !== undefined
              ? input.expectedReturnPct
              : asNumber(existing.expected_return_pct, 10),
          is_sample:
            input.isSample !== undefined ? input.isSample : Boolean(existing.is_sample),
        };
        const rows = (await sql`
          update public.goals
          set name = ${merged.name},
              target_amount = ${merged.target_amount},
              current_amount = ${merged.current_amount},
              deadline = ${merged.deadline}::date,
              category = ${merged.category},
              icon = ${merged.icon},
              monthly_contribution = ${merged.monthly_contribution},
              expected_return_pct = ${merged.expected_return_pct},
              is_sample = ${merged.is_sample},
              updated_at = now()
          where id = ${input.id} and user_id = ${userId}
          returning *
        `) as DbRow[];
        if (!rows[0]) throw new HttpError(404, 'Goal not found', 'NOT_FOUND');
        return { body: { goal: mapGoalView(rows[0]), contributed: contribution } };
      }
    );
  }

  await enforceWriteRateLimit(res, {
    userId,
    endpoint: 'write:goals',
    limit: 60,
    windowSeconds: 60,
  });
  const id = await resolveIdFromRequest(req);
  const deleted = (await sql`
    delete from public.goals
    where id = ${id} and user_id = ${userId}
    returning id
  `) as DbRow[];
  if (!deleted[0]) throw new HttpError(404, 'Goal not found', 'NOT_FOUND');
  return { deleted: true, id };
});
