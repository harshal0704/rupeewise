import { computeTransactionHash } from '../../lib/expenseParser';
import { mapTransactionRow, type TransactionRow } from '../../lib/mappers';

type Sql = (strings: TemplateStringsArray, ...params: unknown[]) => Promise<unknown>;

export interface TransactionWriteInput {
  date: string;
  merchant: string;
  amount: number;
  category: string;
  type: 'debit' | 'credit';
  paymentMethod: string;
  notes?: string | null;
  accountId?: string | null;
  isRecurring?: boolean;
  isSample?: boolean;
  externalHash?: string | null;
}

export interface PreparedTransaction extends TransactionWriteInput {
  externalHash: string;
}

/** Compute deterministic external_hash when caller didn't supply one. */
export function prepareTransaction(
  input: TransactionWriteInput
): PreparedTransaction {
  const externalHash =
    input.externalHash && input.externalHash.trim()
      ? input.externalHash.trim().slice(0, 64)
      : computeTransactionHash({
          date: input.date,
          amount: input.amount,
          merchant: input.merchant,
          type: input.type,
        });
  return { ...input, externalHash };
}

/** Return the subset of hashes that already exist for this user. */
export async function findExistingExternalHashes(
  sql: unknown,
  userId: string,
  hashes: string[]
): Promise<Set<string>> {
  if (hashes.length === 0) return new Set();
  const query = sql as Sql;
  const rows = (await query`
    select external_hash
    from public.transactions
    where user_id = ${userId}
      and external_hash in (
        select jsonb_array_elements_text(${JSON.stringify(hashes)}::jsonb)
      )
  `) as Array<{ external_hash?: string | null }>;
  const found = new Set<string>();
  for (const row of rows ?? []) {
    if (row?.external_hash) found.add(row.external_hash);
  }
  return found;
}

/**
 * Batch insert transactions in a single round-trip using jsonb_to_recordset-style
 * expansion. Conflicts on (user_id, external_hash) are skipped atomically.
 */
export async function insertTransactionsBatch(
  sql: unknown,
  userId: string,
  rows: PreparedTransaction[]
) {
  if (rows.length === 0) return [];
  const query = sql as Sql;
  const payload = rows.map((row) => ({
    account_id: row.accountId ?? null,
    date: row.date,
    merchant: row.merchant,
    amount: row.amount,
    category: row.category || 'Other',
    type: row.type,
    payment_method: row.paymentMethod || 'UPI',
    notes: row.notes ?? null,
    is_recurring: Boolean(row.isRecurring),
    is_sample: Boolean(row.isSample),
    external_hash: row.externalHash,
  }));

  const inserted = (await query`
    insert into public.transactions (
      user_id, account_id, date, merchant, amount, category, type,
      payment_method, notes, is_recurring, is_sample, external_hash
    )
    select
      ${userId},
      nullif(item->>'account_id', '')::uuid,
      (item->>'date')::date,
      item->>'merchant',
      (item->>'amount')::numeric,
      coalesce(nullif(item->>'category', ''), 'Other'),
      coalesce(nullif(item->>'type', ''), 'debit'),
      coalesce(nullif(item->>'payment_method', ''), 'UPI'),
      nullif(item->>'notes', ''),
      coalesce((item->>'is_recurring')::boolean, false),
      coalesce((item->>'is_sample')::boolean, false),
      nullif(item->>'external_hash', '')
    from jsonb_array_elements(${JSON.stringify(payload)}::jsonb) as item
    on conflict do nothing
    returning *
  `) as TransactionRow[];

  return (inserted ?? []).map((row) => mapTransactionRow(row));
}
