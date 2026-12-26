import { z } from 'zod';
import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import { withIdempotency } from '../_lib/idempotency';
import { enforceWriteRateLimit } from '../_lib/rateLimit';
import {
  HttpError,
  parseBody,
  requireMethod,
  withHandler,
} from '../_lib/http';
import {
  mapTransactionRow,
  type TransactionRow,
} from '../../lib/mappers';
import {
  transactionBulkSchema,
  transactionInputSchema,
  transactionPatchSchema,
} from '../../lib/validators';
import {
  asNumber,
  escapeLike,
  getQueryInt,
  getQueryString,
  requireUuid,
  resolveIdFromRequest,
  toIsoDate,
  validationError,
} from '../_lib/rest';
import {
  findExistingExternalHashes,
  insertTransactionsBatch,
  prepareTransaction,
  type PreparedTransaction,
  type TransactionWriteInput,
} from '../_lib/transactionsBatch';

const createSchema = z.union([
  transactionBulkSchema,
  z.array(transactionInputSchema).min(1).max(2000),
  transactionInputSchema,
]);

const patchSchema = transactionPatchSchema.extend({
  id: z.string().uuid(),
});

function mapRows(rows: unknown): ReturnType<typeof mapTransactionRow>[] {
  return ((rows ?? []) as TransactionRow[]).map((row) => mapTransactionRow(row));
}

async function assertOwnedAccountIds(
  sql: ReturnType<typeof getDb>,
  userId: string,
  accountIds: Array<string | null | undefined>
): Promise<void> {
  const unique = [...new Set(accountIds.filter((id): id is string => Boolean(id)))];
  if (unique.length === 0) return;
  const rows = (await sql`
    select id from public.bank_accounts
    where user_id = ${userId}
      and id in (
        select (jsonb_array_elements_text(${JSON.stringify(unique)}::jsonb))::uuid
      )
  `) as Array<{ id?: string }>;
  const owned = new Set((rows ?? []).map((row) => String(row.id)));
  for (const id of unique) {
    if (!owned.has(id)) {
      throw new HttpError(404, 'Account not found', 'ACCOUNT_NOT_FOUND');
    }
  }
}

function rowToPrepared(row: TransactionRow): PreparedTransaction {
  return prepareTransaction({
    date: String(row.date).slice(0, 10),
    merchant: row.merchant,
    amount: Number(row.amount),
    category: row.category || 'Other',
    type: row.type,
    paymentMethod: row.payment_method || 'UPI',
    notes: row.notes ?? null,
    accountId: row.account_id ?? null,
    isRecurring: Boolean(row.is_recurring),
    isSample: Boolean(row.is_sample),
    externalHash: row.external_hash ?? null,
  });
}

export default withHandler(async (req, res) => {
  const method = requireMethod(req, 'GET', 'POST', 'PATCH', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const page = getQueryInt(req, 'page', 1, 1, 100_000);
    const limit = getQueryInt(req, 'limit', 50, 1, 200);
    const typeRaw = getQueryString(req, 'type');
    const type = typeRaw ? typeRaw.trim().toLowerCase() : null;
    if (type && type !== 'debit' && type !== 'credit') {
      throw validationError('type', 'type must be debit or credit');
    }
    const category = getQueryString(req, 'category')?.trim() || null;
    const fromRaw = getQueryString(req, 'from');
    const toRaw = getQueryString(req, 'to');
    const from = fromRaw ? toIsoDate(fromRaw) : null;
    const to = toRaw ? toIsoDate(toRaw) : null;
    if (fromRaw && !from) throw validationError('from', 'Expected YYYY-MM-DD');
    if (toRaw && !to) throw validationError('to', 'Expected YYYY-MM-DD');
    const searchRaw = getQueryString(req, 'search', 'q')?.trim() ?? null;
    if (searchRaw && searchRaw.length > 100) {
      throw validationError('search', 'Search query is too long');
    }
    const search = searchRaw ? escapeLike(searchRaw.toLowerCase()) : null;
    const offset = (page - 1) * limit;

    const [countRows, rows] = await Promise.all([
      sql`
      select count(*)::int as count
      from public.transactions
      where user_id = ${userId}
        and (${type}::text is null or type = ${type})
        and (${category}::text is null or category = ${category})
        and (${from}::date is null or date >= ${from}::date)
        and (${to}::date is null or date <= ${to}::date)
        and (
          ${search}::text is null
          or lower(merchant) like '%' || ${search} || '%' escape '\\'
          or lower(category) like '%' || ${search} || '%' escape '\\'
          or lower(coalesce(notes, '')) like '%' || ${search} || '%' escape '\\'
        )
    `,
      sql`
      select * from public.transactions
      where user_id = ${userId}
        and (${type}::text is null or type = ${type})
        and (${category}::text is null or category = ${category})
        and (${from}::date is null or date >= ${from}::date)
        and (${to}::date is null or date <= ${to}::date)
        and (
          ${search}::text is null
          or lower(merchant) like '%' || ${search} || '%' escape '\\'
          or lower(category) like '%' || ${search} || '%' escape '\\'
          or lower(coalesce(notes, '')) like '%' || ${search} || '%' escape '\\'
        )
      order by date desc, created_at desc
      limit ${limit} offset ${offset}
    `,
    ]) as [Array<{ count?: number | string }>, TransactionRow[]];
    const total = asNumber(countRows[0]?.count);
    const transactions = mapRows(rows);
    return {
      transactions,
      total,
      page,
      limit,
      hasMore: offset + transactions.length < total,
    };
  }

  if (method === 'POST') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:transactions',
      limit: 120,
      windowSeconds: 60,
    });
    const body = await parseBody(req, createSchema);
    return withIdempotency<Record<string, unknown>>(
      req,
      res,
      { userId, endpoint: 'transactions:POST', payload: body },
      async () => {
        const isBulk = Array.isArray(body) || 'transactions' in body;
        const inputs: TransactionWriteInput[] = Array.isArray(body)
          ? body
          : 'transactions' in body
            ? body.transactions
            : [body];

        const prepared = inputs.map((input) => prepareTransaction(input));
        await assertOwnedAccountIds(
          sql,
          userId,
          prepared.map((row) => row.accountId)
        );

        if (!isBulk) {
          const inserted = await insertTransactionsBatch(sql, userId, prepared);
          if (inserted.length > 0) {
            return { body: { transaction: inserted[0] } };
          }
          // Idempotent import: return the existing row matched by external_hash.
          const existing = (await sql`
            select * from public.transactions
            where user_id = ${userId}
              and external_hash = ${prepared[0].externalHash}
            limit 1
          `) as TransactionRow[];
          return {
            body: {
              transaction: existing[0] ? mapTransactionRow(existing[0]) : null,
              duplicate: true,
            },
          };
        }

        const existingHashes = await findExistingExternalHashes(
          sql,
          userId,
          [...new Set(prepared.map((row) => row.externalHash))]
        );
        const seen = new Set<string>();
        const toInsert: PreparedTransaction[] = [];
        for (const row of prepared) {
          if (existingHashes.has(row.externalHash) || seen.has(row.externalHash)) {
            continue;
          }
          seen.add(row.externalHash);
          toInsert.push(row);
        }

        const inserted = await insertTransactionsBatch(sql, userId, toInsert);
        const created = inserted.length;
        const skipped = prepared.length - created;
        return {
          body: {
            created,
            inserted: created,
            skipped,
            transactions: inserted,
          },
        };
      }
    );
  }

  if (method === 'PATCH') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:transactions',
      limit: 120,
      windowSeconds: 60,
    });
    const body = await parseBody(req, patchSchema);
    return withIdempotency(
      req,
      res,
      { userId, endpoint: 'transactions:PATCH', payload: body },
      async () => {
        const existingRows = (await sql`
          select * from public.transactions
          where id = ${body.id} and user_id = ${userId}
          limit 1
        `) as TransactionRow[];
        const existing = existingRows[0];
        if (!existing) {
          throw new HttpError(404, 'Transaction not found', 'NOT_FOUND');
        }
        const current = rowToPrepared(existing);
        const patch = body as Partial<typeof body>;
        if (patch.accountId) {
          await assertOwnedAccountIds(sql, userId, [patch.accountId]);
        }
        const merged: PreparedTransaction = prepareTransaction({
          date: patch.date ?? current.date,
          merchant: patch.merchant ?? current.merchant,
          amount: patch.amount !== undefined ? patch.amount : current.amount,
          category: patch.category ?? current.category,
          type: patch.type ?? current.type,
          paymentMethod: patch.paymentMethod ?? current.paymentMethod,
          notes: patch.notes !== undefined ? patch.notes : current.notes,
          accountId:
            patch.accountId !== undefined ? patch.accountId : current.accountId,
          isRecurring:
            patch.isRecurring !== undefined
              ? patch.isRecurring
              : current.isRecurring,
          isSample:
            patch.isSample !== undefined ? patch.isSample : current.isSample,
          externalHash:
            patch.externalHash !== undefined
              ? patch.externalHash
              : existing.external_hash ?? current.externalHash,
        });

        const updated = (await sql`
          update public.transactions
          set account_id = ${merged.accountId ?? null},
              date = ${merged.date}::date,
              merchant = ${merged.merchant},
              amount = ${merged.amount},
              category = ${merged.category},
              type = ${merged.type},
              payment_method = ${merged.paymentMethod},
              notes = ${merged.notes ?? null},
              is_recurring = ${Boolean(merged.isRecurring)},
              is_sample = ${Boolean(merged.isSample)},
              external_hash = ${merged.externalHash}
          where id = ${body.id} and user_id = ${userId}
          returning *
        `) as TransactionRow[];
        if (!updated[0]) {
          throw new HttpError(404, 'Transaction not found', 'NOT_FOUND');
        }
        return { body: { transaction: mapTransactionRow(updated[0]) } };
      }
    );
  }

  // DELETE
  await enforceWriteRateLimit(res, {
    userId,
    endpoint: 'write:transactions',
    limit: 120,
    windowSeconds: 60,
  });
  const id = await resolveIdFromRequest(req);
  requireUuid(id);
  const deleted = (await sql`
    delete from public.transactions
    where id = ${id} and user_id = ${userId}
    returning id
  `) as Array<{ id: string }>;
  if (deleted.length === 0) {
    throw new HttpError(404, 'Transaction not found', 'NOT_FOUND');
  }
  return { deleted: true, id };
});
