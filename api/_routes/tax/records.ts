import { requireAuth } from '../../_lib/auth';
import { getDb } from '../../_lib/db';
import {
  getQueryParam,
  parseBody,
  requireMethod,
  withHandler,
} from '../../_lib/http';
import { enforceWriteRateLimit } from '../../_lib/rateLimit';
import { mapTaxRecordRow } from '../../_lib/rowMappers';
import { type DbRow, validationError } from '../../_lib/rest';
import { SUPPORTED_FYS } from '../../../lib/taxEngine';
import { taxRecordInputSchema } from '../../../lib/validators';

function normalizeFy(raw: string): string {
  const fy = raw.trim();
  if (!(SUPPORTED_FYS as readonly string[]).includes(fy)) {
    throw validationError('fy', `fy must be one of ${SUPPORTED_FYS.join(', ')}`);
  }
  return fy;
}

export default withHandler(async (req, res) => {
  const method = requireMethod(req, 'GET', 'PUT');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rawFy =
      getQueryParam(req, 'fy') ?? getQueryParam(req, 'financialYear');
    if (rawFy && rawFy.trim() !== '') {
      const financialYear = normalizeFy(rawFy);
      const rows = (await sql`
        select * from public.tax_records
        where user_id = ${userId} and financial_year = ${financialYear}
        limit 1
      `) as DbRow[];
      const record = rows[0] ? mapTaxRecordRow(rows[0]) : null;
      return { financialYear, record, records: record ? [record] : [] };
    }

    const rows = (await sql`
      select * from public.tax_records
      where user_id = ${userId}
      order by financial_year asc
    `) as DbRow[];
    const records = rows.map(mapTaxRecordRow);
    return {
      records,
      financialYear: null,
      record: records[records.length - 1] ?? null,
    };
  }

  await enforceWriteRateLimit(res, {
    userId,
    endpoint: 'write:tax:records',
    limit: 40,
    windowSeconds: 60,
  });
  const input = await parseBody(req, taxRecordInputSchema);
  const financialYear = normalizeFy(input.financialYear);
  const rows = (await sql`
    insert into public.tax_records (
      user_id, financial_year, income, deductions, regime_override, is_sample
    )
    values (
      ${userId}, ${financialYear},
      ${JSON.stringify(input.income ?? {})}::jsonb,
      ${JSON.stringify(input.deductions ?? {})}::jsonb,
      ${input.regimeOverride ?? null},
      false
    )
    on conflict (user_id, financial_year) do update set
      income = excluded.income,
      deductions = excluded.deductions,
      regime_override = excluded.regime_override,
      is_sample = false,
      updated_at = now()
    returning *
  `) as DbRow[];
  return { financialYear, record: mapTaxRecordRow(rows[0]) };
});
