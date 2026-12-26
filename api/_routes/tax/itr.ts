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
import { mapItrDocumentRow } from '../../_lib/rowMappers';
import { type DbRow, parseJsonObject, resolveIdFromRequest } from '../../_lib/rest';
import { mapExtractedItrData } from '../../../lib/mappers';
import { itrDocumentPatchSchema } from '../../../lib/taxSchemas';
import { itrDocumentInputSchema } from '../../../lib/validators';

export const itrPatchBodySchema = itrDocumentPatchSchema.extend({ id: z.string().uuid() });

export default withHandler(async (req, res) => {
  const method = requireMethod(req, 'GET', 'POST', 'PATCH', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rows = (await sql`
      select * from public.itr_documents
      where user_id = ${userId}
      order by created_at desc
    `) as DbRow[];
    const documents = rows.map(mapItrDocumentRow);
    return { documents, itrDocuments: documents };
  }

  if (method === 'POST') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:tax:itr',
      limit: 40,
      windowSeconds: 60,
    });
    const input = await parseBody(req, itrDocumentInputSchema);
    const fileUrl = assertSafeDocumentUrl(input.fileUrl);
    const blobKey = assertOwnedBlobKey(input.blobKey, 'itr', userId);
    const extracted = mapExtractedItrData(input.extractedData ?? {});
    const rows = (await sql`
      insert into public.itr_documents (
        user_id, assessment_year, financial_year, file_name, file_size,
        file_type, file_url, blob_key, filing_status, extracted_data, ai_summary
      )
      values (
        ${userId}, ${input.assessmentYear}, ${input.financialYear},
        ${input.fileName},
        ${input.fileSize !== undefined ? Math.round(input.fileSize) : null},
        ${input.fileType ?? null}, ${fileUrl},
        ${blobKey}, ${input.filingStatus},
        ${JSON.stringify(extracted)}::jsonb, ${input.aiSummary ?? null}
      )
      returning *
    `) as DbRow[];
    return { document: mapItrDocumentRow(rows[0]) };
  }

  if (method === 'PATCH') {
    await enforceWriteRateLimit(res, {
      userId,
      endpoint: 'write:tax:itr',
      limit: 40,
      windowSeconds: 60,
    });
    const input = await parseBody(req, itrPatchBodySchema);
    const fileUrl =
      input.fileUrl !== undefined ? assertSafeDocumentUrl(input.fileUrl) : undefined;
    const blobKey =
      input.blobKey !== undefined ? assertOwnedBlobKey(input.blobKey, 'itr', userId) : undefined;
    const existingRows = (await sql`
      select * from public.itr_documents
      where id = ${input.id} and user_id = ${userId}
      limit 1
    `) as DbRow[];
    const existing = existingRows[0];
    if (!existing) throw new HttpError(404, 'ITR document not found', 'NOT_FOUND');

    const merged = {
      assessment_year: input.assessmentYear ?? existing.assessment_year,
      financial_year: input.financialYear ?? existing.financial_year ?? '',
      file_name: input.fileName ?? existing.file_name,
      file_size:
        input.fileSize !== undefined
          ? Math.round(input.fileSize)
          : existing.file_size ?? null,
      file_type: input.fileType ?? existing.file_type ?? null,
      file_url: fileUrl !== undefined ? fileUrl : existing.file_url ?? null,
      blob_key: blobKey !== undefined ? blobKey : existing.blob_key ?? null,
      filing_status: input.filingStatus ?? existing.filing_status ?? 'Pending',
      extracted_data:
        input.extractedData !== undefined
          ? mapExtractedItrData(input.extractedData)
          : mapExtractedItrData(parseJsonObject(existing.extracted_data)),
      ai_summary: input.aiSummary ?? existing.ai_summary ?? null,
    };

    const rows = (await sql`
      update public.itr_documents
      set assessment_year = ${merged.assessment_year},
          financial_year = ${merged.financial_year},
          file_name = ${merged.file_name},
          file_size = ${merged.file_size},
          file_type = ${merged.file_type},
          file_url = ${merged.file_url},
          blob_key = ${merged.blob_key},
          filing_status = ${merged.filing_status},
          extracted_data = ${JSON.stringify(merged.extracted_data)}::jsonb,
          ai_summary = ${merged.ai_summary},
          updated_at = now()
      where id = ${input.id} and user_id = ${userId}
      returning *
    `) as DbRow[];
    if (!rows[0]) throw new HttpError(404, 'ITR document not found', 'NOT_FOUND');
    return { document: mapItrDocumentRow(rows[0]) };
  }

  await enforceWriteRateLimit(res, {
    userId,
    endpoint: 'write:tax:itr',
    limit: 40,
    windowSeconds: 60,
  });
  const id = await resolveIdFromRequest(req);
  const deleted = (await sql`
    delete from public.itr_documents
    where id = ${id} and user_id = ${userId}
    returning id, blob_key
  `) as DbRow[];
  if (!deleted[0]) throw new HttpError(404, 'ITR document not found', 'NOT_FOUND');
  const deletedBlobKey = typeof deleted[0].blob_key === 'string' ? deleted[0].blob_key : null;
  if (isOwnedBlobKey(deletedBlobKey, 'itr', userId)) {
    await deleteBlobKeys([deletedBlobKey]);
  }
  return { deleted: true, id };
});
