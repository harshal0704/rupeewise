import { z } from 'zod';
import { requireAuth } from '../../_lib/auth';
import {
  assertOwnedBlobKey,
  assertSafeDocumentUrl,
  deleteBlobKeys,
  isOwnedBlobKey,
} from '../../_lib/blobs';
import { enforceWriteRateLimit } from '../../_lib/rateLimit';
import { getDb } from '../../_lib/db';
import { HttpError, parseBody, requireMethod, withHandler } from '../../_lib/http';
import { mapInvoiceRow } from '../../_lib/rowMappers';
import {
  asBoolean,
  asNullableNumber,
  type DbRow,
  parseJsonArray,
  resolveIdFromRequest,
  toIsoDate,
} from '../../_lib/rest';
import { invoicePatchSchema } from '../../../lib/taxSchemas';
import { invoiceInputSchema } from '../../../lib/validators';

export const invoicePatchBodySchema = invoicePatchSchema.extend({
  id: z.string().uuid(),
});

export default withHandler(async (req, res) => {
  const method = requireMethod(req, 'GET', 'POST', 'PATCH', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rows = (await sql`
      select * from public.invoices
      where user_id = ${userId}
      order by created_at desc
    `) as DbRow[];
    const invoices = rows.map(mapInvoiceRow);
    const totalAmount = invoices.reduce(
      (sum, invoice) => sum + (invoice.totalAmount ?? 0),
      0
    );
    const taxAmount = invoices.reduce(
      (sum, invoice) => sum + (invoice.taxAmount ?? 0),
      0
    );
    return {
      invoices,
      summary: {
        count: invoices.length,
        totalAmount: Math.round(totalAmount * 100) / 100,
        taxAmount: Math.round(taxAmount * 100) / 100,
        draft: invoices.filter((invoice) => invoice.status === 'Draft').length,
        approved: invoices.filter((invoice) => invoice.status === 'Approved').length,
        anomalies: invoices.filter((invoice) => invoice.anomalyFlag).length,
      },
    };
  }

  if (method === 'POST') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:tax:invoices',
      limit: 40,
      windowSeconds: 60,
    });
    const input = await parseBody(req, invoiceInputSchema);
    const fileUrl = assertSafeDocumentUrl(input.fileUrl);
    const blobKey = assertOwnedBlobKey(input.blobKey, 'invoice', userId);
    const computedTotal =
      input.totalAmount ??
      ((input.subtotal ?? 0) + (input.taxAmount ?? 0) || undefined);
    const rows = (await sql`
      insert into public.invoices (
        user_id, file_url, blob_key, file_name, file_type, vendor_name,
        invoice_number, invoice_date, due_date, subtotal, tax_amount,
        total_amount, currency, gst_number, line_items, category,
        expense_type, status, journal_entry, anomaly_flag, anomaly_reason
      )
      values (
        ${userId}, ${fileUrl}, ${blobKey},
        ${input.fileName}, ${input.fileType ?? null}, ${input.vendorName ?? null},
        ${input.invoiceNumber ?? null}, ${input.invoiceDate ?? null}::date,
        ${input.dueDate ?? null}::date, ${input.subtotal ?? null},
        ${input.taxAmount ?? null}, ${computedTotal ?? null},
        ${input.currency ?? 'INR'}, ${input.gstNumber ?? null},
        ${JSON.stringify(input.lineItems ?? [])}::jsonb,
        ${input.category ?? null}, ${input.expenseType ?? 'Personal'},
        ${input.status ?? 'Draft'}, ${input.journalEntry ?? null},
        ${Boolean(input.anomalyFlag)},
        ${input.anomalyReason ?? null}
      )
      returning *
    `) as DbRow[];
    return { invoice: mapInvoiceRow(rows[0]) };
  }

  if (method === 'PATCH') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:tax:invoices',
      limit: 40,
      windowSeconds: 60,
    });
    const input = await parseBody(req, invoicePatchBodySchema);
    const fileUrl =
      input.fileUrl !== undefined ? assertSafeDocumentUrl(input.fileUrl) : undefined;
    const blobKey =
      input.blobKey !== undefined
        ? assertOwnedBlobKey(input.blobKey, 'invoice', userId)
        : undefined;
    const existingRows = (await sql`
      select * from public.invoices
      where id = ${input.id} and user_id = ${userId}
      limit 1
    `) as DbRow[];
    const existing = existingRows[0];
    if (!existing) throw new HttpError(404, 'Invoice not found', 'NOT_FOUND');

    const merged = {
      file_url: fileUrl !== undefined ? fileUrl : existing.file_url ?? null,
      blob_key: blobKey !== undefined ? blobKey : existing.blob_key ?? null,
      file_name: input.fileName ?? existing.file_name,
      file_type: input.fileType !== undefined ? input.fileType : existing.file_type ?? null,
      vendor_name: input.vendorName !== undefined ? input.vendorName : existing.vendor_name ?? null,
      invoice_number:
        input.invoiceNumber !== undefined
          ? input.invoiceNumber
          : existing.invoice_number ?? null,
      invoice_date:
        input.invoiceDate !== undefined
          ? input.invoiceDate
          : toIsoDate(existing.invoice_date),
      due_date:
        input.dueDate !== undefined ? input.dueDate : toIsoDate(existing.due_date),
      subtotal:
        input.subtotal !== undefined
          ? input.subtotal
          : asNullableNumber(existing.subtotal),
      tax_amount:
        input.taxAmount !== undefined
          ? input.taxAmount
          : asNullableNumber(existing.tax_amount),
      total_amount:
        input.totalAmount !== undefined
          ? input.totalAmount
          : asNullableNumber(existing.total_amount),
      currency: input.currency ?? existing.currency ?? 'INR',
      gst_number:
        input.gstNumber !== undefined ? input.gstNumber : existing.gst_number ?? null,
      line_items:
        input.lineItems !== undefined
          ? input.lineItems
          : parseJsonArray(existing.line_items),
      category: input.category !== undefined ? input.category : existing.category ?? null,
      expense_type: input.expenseType ?? existing.expense_type ?? 'Personal',
      status: input.status ?? existing.status ?? 'Draft',
      journal_entry:
        input.journalEntry !== undefined
          ? input.journalEntry
          : existing.journal_entry ?? null,
      anomaly_flag:
        input.anomalyFlag !== undefined
          ? input.anomalyFlag
          : asBoolean(existing.anomaly_flag),
      anomaly_reason:
        input.anomalyReason !== undefined
          ? input.anomalyReason
          : existing.anomaly_reason ?? null,
    };

    const rows = (await sql`
      update public.invoices
      set file_url = ${merged.file_url},
          blob_key = ${merged.blob_key},
          file_name = ${merged.file_name},
          file_type = ${merged.file_type},
          vendor_name = ${merged.vendor_name},
          invoice_number = ${merged.invoice_number},
          invoice_date = ${merged.invoice_date}::date,
          due_date = ${merged.due_date}::date,
          subtotal = ${merged.subtotal},
          tax_amount = ${merged.tax_amount},
          total_amount = ${merged.total_amount},
          currency = ${merged.currency},
          gst_number = ${merged.gst_number},
          line_items = ${JSON.stringify(merged.line_items ?? [])}::jsonb,
          category = ${merged.category},
          expense_type = ${merged.expense_type},
          status = ${merged.status},
          journal_entry = ${merged.journal_entry},
          anomaly_flag = ${merged.anomaly_flag},
          anomaly_reason = ${merged.anomaly_reason},
          updated_at = now()
      where id = ${input.id} and user_id = ${userId}
      returning *
    `) as DbRow[];
    if (!rows[0]) throw new HttpError(404, 'Invoice not found', 'NOT_FOUND');
    return { invoice: mapInvoiceRow(rows[0]) };
  }

  await enforceWriteRateLimit(res, {
    userId,
    endpoint: 'write:tax:invoices',
    limit: 40,
    windowSeconds: 60,
  });
  const id = await resolveIdFromRequest(req);
  const deleted = (await sql`
    delete from public.invoices
    where id = ${id} and user_id = ${userId}
    returning id, blob_key
  `) as DbRow[];
  if (!deleted[0]) throw new HttpError(404, 'Invoice not found', 'NOT_FOUND');
  const deletedBlobKey = typeof deleted[0].blob_key === 'string' ? deleted[0].blob_key : null;
  if (isOwnedBlobKey(deletedBlobKey, 'invoice', userId)) {
    await deleteBlobKeys([deletedBlobKey]);
  }
  return { deleted: true, id };
});
