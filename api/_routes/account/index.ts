import { requireAuth } from '../../_lib/auth';
import { deleteBlobKeys } from '../../_lib/blobs';
import { getDb } from '../../_lib/db';
import {
  parseBody,
  requireMethod,
  HttpError,
  withHandler,
} from '../../_lib/http';
import { deleteAccountSchema } from '../../../lib/validators';

async function deleteNeonAuthUser(userId: string): Promise<{
  configured: boolean;
  deleted: boolean;
}> {
  const projectId = process.env.NEON_PROJECT_ID?.trim();
  const branchId = process.env.NEON_BRANCH_ID?.trim();
  const apiKey = process.env.NEON_API_KEY?.trim();
  if (!projectId || !branchId || !apiKey) {
    return { configured: false, deleted: false };
  }

  const url = `https://console.neon.tech/api/v2/projects/${encodeURIComponent(
    projectId
  )}/branches/${encodeURIComponent(branchId)}/auth/users/${encodeURIComponent(userId)}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
    });
  } catch (err) {
    console.warn(
      '[account] Neon Auth admin request failed:',
      err instanceof Error ? err.message : String(err)
    );
    throw new HttpError(
      502,
      'Account data was deleted, but the Neon Auth user could not be removed',
      'AUTH_DELETE_FAILED'
    );
  }

  if (response.ok || response.status === 404) {
    return { configured: true, deleted: true };
  }
  console.warn(`[account] Neon Auth admin delete returned HTTP ${response.status}`);
  throw new HttpError(
    502,
    'Account data was deleted, but the Neon Auth user could not be removed',
    'AUTH_DELETE_FAILED'
  );
}

export default withHandler(async (req, res) => {
  requireMethod(req, 'DELETE');
  const { userId } = await requireAuth(req);
  await parseBody(req, deleteAccountSchema);

  const sql = getDb();

  const itrBlobs = (await sql`
    select blob_key from public.itr_documents
    where user_id = ${userId} and blob_key is not null
  `) as Array<{ blob_key?: string | null }>;
  const invoiceBlobs = (await sql`
    select blob_key from public.invoices
    where user_id = ${userId} and blob_key is not null
  `) as Array<{ blob_key?: string | null }>;
  const blobKeys = [
    ...itrBlobs.map((row) => row.blob_key),
    ...invoiceBlobs.map((row) => row.blob_key),
  ];

  // Delete every user-owned row in a single Neon HTTP transaction. Child rows
  // are removed before parents and all FKs also cascade from neon_auth.user.
  await sql.transaction([
    sql`delete from public.ai_usage_log where user_id = ${userId}`,
    sql`delete from public.notifications where user_id = ${userId}`,
    sql`delete from public.challenges where user_id = ${userId}`,
    sql`delete from public.courses where user_id = ${userId}`,
    sql`delete from public.chat_messages where user_id = ${userId}`,
    sql`delete from public.invoices where user_id = ${userId}`,
    sql`delete from public.itr_documents where user_id = ${userId}`,
    sql`delete from public.tax_records where user_id = ${userId}`,
    sql`delete from public.strategies where user_id = ${userId}`,
    sql`delete from public.paper_trades where user_id = ${userId}`,
    sql`delete from public.price_alerts where user_id = ${userId}`,
    sql`delete from public.watchlist where user_id = ${userId}`,
    sql`delete from public.portfolio_snapshots where user_id = ${userId}`,
    sql`delete from public.portfolio_holdings where user_id = ${userId}`,
    sql`delete from public.goals where user_id = ${userId}`,
    sql`delete from public.recurring_transactions where user_id = ${userId}`,
    sql`delete from public.budgets where user_id = ${userId}`,
    sql`delete from public.split_entries where user_id = ${userId}`,
    sql`delete from public.transactions where user_id = ${userId}`,
    sql`delete from public.loans where user_id = ${userId}`,
    sql`delete from public.bank_accounts where user_id = ${userId}`,
    sql`delete from public.user_preferences where user_id = ${userId}`,
    sql`delete from public.profiles where id = ${userId}`,
  ]);

  const blobsDeleted = await deleteBlobKeys(blobKeys);
  const authDelete = await deleteNeonAuthUser(userId);

  res.setHeader('Cache-Control', 'no-store');
  if (!authDelete.configured) {
    console.warn(
      `[account] Neon Auth admin credentials missing; auth user ${userId} was not deleted remotely`
    );
  }

  return {
    deleted: true,
    authDeleted: authDelete.deleted,
    blobsDeleted,
    deletedAt: new Date().toISOString(),
  };
});
