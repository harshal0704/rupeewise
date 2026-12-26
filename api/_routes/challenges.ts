import { z } from 'zod';
import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import { HttpError, parseBody, requireMethod, withHandler } from '../_lib/http';
import { mapChallengeRow } from '../_lib/rowMappers';
import { asNumber } from '../_lib/rest';
import { challengeInputSchema } from '../../lib/validators';

type Row = Record<string, unknown>;
const patchSchema = z.object({
  id: z.string().uuid(),
  progressValue: z.coerce.number().min(0).optional(),
  status: z.enum(['active', 'completed', 'abandoned']).optional(),
});

export default withHandler(async (req, _res) => {
  const method = requireMethod(req, 'GET', 'POST', 'PATCH');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rows = (await sql`
      select * from public.challenges
      where user_id = ${userId}
      order by created_at desc
    `) as Row[];
    const challenges = rows.map(mapChallengeRow);
    return {
      challenges,
      summary: {
        total: challenges.length,
        active: challenges.filter((c) => c.status === 'active').length,
        completed: challenges.filter((c) => c.status === 'completed').length,
      },
    };
  }

  if (method === 'POST') {
    const input = await parseBody(req, challengeInputSchema);
    const existingRows = (await sql`
      select * from public.challenges
      where user_id = ${userId} and slug = ${input.slug}
      limit 1
    `) as Row[];
    const existing = existingRows[0] ?? null;
    const progressValue =
      input.progressValue !== undefined
        ? input.progressValue
        : asNumber(existing?.progress_value, 0);
    let status = input.status ?? existing?.status ?? 'active';
    if (!input.status && existing?.status !== 'completed' && progressValue >= input.targetValue) {
      status = 'completed';
    }
    const completedAt =
      status === 'completed'
        ? existing?.completed_at ?? new Date().toISOString()
        : null;
    const rows = (await sql`
      insert into public.challenges (
        user_id, slug, title, target_value, progress_value, status, completed_at
      )
      values (
        ${userId}, ${input.slug}, ${input.title}, ${input.targetValue},
        ${progressValue}, ${status}, ${completedAt}::timestamptz
      )
      on conflict (user_id, slug) do update set
        title = excluded.title,
        target_value = excluded.target_value,
        progress_value = excluded.progress_value,
        status = excluded.status,
        completed_at = excluded.completed_at,
        updated_at = now()
      returning *
    `) as Row[];
    return { challenge: mapChallengeRow(rows[0]) };
  }

  const input = await parseBody(req, patchSchema);
  const existingRows = (await sql`
    select * from public.challenges
    where id = ${input.id} and user_id = ${userId}
    limit 1
  `) as Row[];
  const existing = existingRows[0];
  if (!existing) throw new HttpError(404, 'Challenge not found', 'NOT_FOUND');
  const progressValue =
    input.progressValue !== undefined
      ? input.progressValue
      : asNumber(existing.progress_value);
  const targetValue = asNumber(existing.target_value);
  let status = input.status ?? existing.status ?? 'active';
  if (!input.status && existing.status === 'active' && progressValue >= targetValue) {
    status = 'completed';
  }
  const completedAt =
    status === 'completed'
      ? existing.completed_at ?? new Date().toISOString()
      : null;
  const rows = (await sql`
    update public.challenges
    set progress_value = ${progressValue},
        status = ${status},
        completed_at = ${completedAt}::timestamptz,
        updated_at = now()
    where id = ${input.id} and user_id = ${userId}
    returning *
  `) as Row[];
  if (!rows[0]) throw new HttpError(404, 'Challenge not found', 'NOT_FOUND');
  return { challenge: mapChallengeRow(rows[0]) };
});
