import { z } from 'zod';
import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import { HttpError, parseBody, requireMethod, withHandler } from '../_lib/http';
import { mapRecurringRow, mapTransactionRow } from '../_lib/rowMappers';
import { asNumber, istDaysAgo, resolveIdFromRequest, toIsoDate } from '../_lib/rest';
import { detectSubscriptions } from '../../lib/expenseParser';
import { recurringInputSchema, recurringPatchSchema } from '../../lib/validators';
import type { TransactionRow } from '../../lib/mappers';

type Row = Record<string, unknown>;
const patchSchema = recurringPatchSchema.extend({ id: z.string().uuid() });

const FREQUENCY_PER_MONTH: Record<string, number> = {
  weekly: 52 / 12,
  monthly: 1,
  quarterly: 1 / 3,
  yearly: 1 / 12,
};

function addDays(ymd: string, days: number): string {
  const date = new Date(`${ymd}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export default withHandler(async (req, _res) => {
  const method = requireMethod(req, 'GET', 'POST', 'PATCH', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const recurringRows = (await sql`
      select * from public.recurring_transactions
      where user_id = ${userId}
      order by next_due_date asc
    `) as Row[];
    const recurring = recurringRows.map(mapRecurringRow);

    const now = new Date();
    const since = istDaysAgo(90, now);
    const txRows = (await sql`
      select * from public.transactions
      where user_id = ${userId} and date >= ${since}::date
      order by date asc
      limit 2000
    `) as TransactionRow[];
    const detectedSubscriptions = detectSubscriptions(
      txRows.map((row) => {
        const mapped = mapTransactionRow(row);
        const pm = mapped.paymentMethod;
        const normalizedPm: 'UPI' | 'Card' | 'Cash' | 'NetBanking' | 'Other' =
          pm === 'UPI' || pm === 'Card' || pm === 'Cash' || pm === 'NetBanking'
            ? pm
            : 'Other';
        return { ...mapped, paymentMethod: normalizedPm };
      })
    );

    const today = toIsoDate(now) ?? '';
    const in30Days = addDays(today, 30);
    let monthlyCommitment = 0;
    let next30DaysTotal = 0;
    for (const item of recurring) {
      if (!item.isActive) continue;
      if (item.type === 'debit') {
        monthlyCommitment +=
          item.amount * (FREQUENCY_PER_MONTH[item.frequency] ?? 1);
      }
      if (
        item.type === 'debit' &&
        item.nextDueDate &&
        item.nextDueDate >= today &&
        item.nextDueDate <= in30Days
      ) {
        next30DaysTotal += item.amount;
      }
    }

    return {
      recurring,
      detectedSubscriptions,
      leaks: detectedSubscriptions.filter((item) => item.priceHikedPct !== null),
      summary: {
        count: recurring.length,
        activeCount: recurring.filter((r) => r.isActive).length,
        monthlyCommitment: Math.round(monthlyCommitment * 100) / 100,
        next30DaysTotal: Math.round(next30DaysTotal * 100) / 100,
        annualSubscriptionCost: Math.round(
          detectedSubscriptions.reduce((sum, s) => sum + s.annualCost, 0) * 100
        ) / 100,
      },
    };
  }

  if (method === 'POST') {
    const input = await parseBody(req, recurringInputSchema);
    const rows = (await sql`
      insert into public.recurring_transactions (
        user_id, merchant, amount, category, type, frequency,
        next_due_date, kind, is_active
      )
      values (
        ${userId}, ${input.merchant}, ${input.amount}, ${input.category},
        ${input.type}, ${input.frequency}, ${input.nextDueDate}::date,
        ${input.kind}, ${input.isActive !== false}
      )
      returning *
    `) as Row[];
    return { recurring: mapRecurringRow(rows[0]) };
  }

  if (method === 'PATCH') {
    const input = await parseBody(req, patchSchema);
    const existingRows = (await sql`
      select * from public.recurring_transactions
      where id = ${input.id} and user_id = ${userId}
      limit 1
    `) as Row[];
    const existing = existingRows[0];
    if (!existing) throw new HttpError(404, 'Recurring item not found', 'NOT_FOUND');
    const merged = {
      merchant: input.merchant ?? existing.merchant,
      amount: input.amount !== undefined ? input.amount : asNumber(existing.amount),
      category: input.category ?? existing.category ?? 'Other',
      type: input.type ?? existing.type ?? 'debit',
      frequency: input.frequency ?? existing.frequency ?? 'monthly',
      next_due_date: input.nextDueDate ?? toIsoDate(existing.next_due_date),
      kind: input.kind ?? existing.kind ?? 'bill',
      is_active: input.isActive !== undefined ? input.isActive : existing.is_active !== false,
    };
    const rows = (await sql`
      update public.recurring_transactions
      set merchant = ${merged.merchant},
          amount = ${merged.amount},
          category = ${merged.category},
          type = ${merged.type},
          frequency = ${merged.frequency},
          next_due_date = ${merged.next_due_date}::date,
          kind = ${merged.kind},
          is_active = ${merged.is_active},
          updated_at = now()
      where id = ${input.id} and user_id = ${userId}
      returning *
    `) as Row[];
    if (!rows[0]) throw new HttpError(404, 'Recurring item not found', 'NOT_FOUND');
    return { recurring: mapRecurringRow(rows[0]) };
  }

  const id = await resolveIdFromRequest(req);
  const deleted = (await sql`
    delete from public.recurring_transactions
    where id = ${id} and user_id = ${userId}
    returning id
  `) as Row[];
  if (!deleted[0]) throw new HttpError(404, 'Recurring item not found', 'NOT_FOUND');
  return { deleted: true, id };
});
