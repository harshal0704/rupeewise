import { z } from 'zod';
import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import {
  HttpError,
  getQueryParam,
  parseBody,
  requireMethod,
  withHandler,
} from '../_lib/http';
import { readOptionalJsonObject } from '../_lib/rest';
import { mapCourseRow } from '../_lib/rowMappers';
import { asNumber, parseJsonArray } from '../_lib/rest';
import { courseInputSchema } from '../../lib/validators';

type Row = Record<string, unknown>;

const deleteSchema = z
  .object({
    id: z.string().uuid().optional(),
    title: z.string().trim().min(1).max(200).optional(),
  })
  .refine((v) => Boolean(v.id || v.title), {
    message: 'id or title is required',
  });

function clampProgress(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

export default withHandler(async (req, _res) => {
  const method = requireMethod(req, 'GET', 'PUT', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rows = (await sql`
      select * from public.courses
      where user_id = ${userId}
      order by created_at asc
    `) as Row[];
    const courses = rows.map(mapCourseRow);
    const total = courses.length;
    const completed = courses.filter((course) => course.isCompleted).length;
    return {
      courses,
      summary: {
        total,
        completed,
        inProgress: courses.filter(
          (course) => course.progress > 0 && !course.isCompleted
        ).length,
        completionPct: total > 0 ? Math.round((completed / total) * 100) : 0,
      },
    };
  }

  if (method === 'PUT') {
    const input = await parseBody(req, courseInputSchema);

    const existingRows = (await sql`
      select * from public.courses
      where user_id = ${userId} and title = ${input.title}
      limit 1
    `) as Row[];
    const existing = existingRows[0] ?? null;

    const progress = clampProgress(
      input.progress !== undefined
        ? input.progress
        : input.completed
          ? 100
          : asNumber(existing?.progress, 0)
    );
    const isCompleted =
      input.completed !== undefined
        ? input.completed || progress >= 100
        : Boolean(existing?.is_completed) || progress >= 100;
    const lessons =
      Array.isArray(input.lessons)
        ? input.lessons
        : parseJsonArray(existing?.lessons);
    const content =
      input.content !== undefined
        ? input.content
        : existing?.content ?? null;

    const rows = (await sql`
      insert into public.courses (
        user_id, title, description, category, icon, color, bg, lessons, content,
        progress, is_completed
      )
      values (
        ${userId}, ${input.title}, ${input.description ?? null},
        ${input.category ?? null}, ${input.icon ?? null}, ${input.color ?? null},
        ${input.bg ?? null}, ${JSON.stringify(lessons)}::jsonb,
        ${content === null || content === undefined ? null : JSON.stringify(content)}::jsonb,
        ${progress}, ${isCompleted}
      )
      on conflict (user_id, title) do update set
        description = coalesce(excluded.description, public.courses.description),
        category = coalesce(excluded.category, public.courses.category),
        icon = coalesce(excluded.icon, public.courses.icon),
        color = coalesce(excluded.color, public.courses.color),
        bg = coalesce(excluded.bg, public.courses.bg),
        lessons = excluded.lessons,
        content = coalesce(excluded.content, public.courses.content),
        progress = excluded.progress,
        is_completed = excluded.is_completed,
        updated_at = now()
      returning *
    `) as Row[];
    return { course: mapCourseRow(rows[0]) };
  }

  // DELETE by id or title (body or query).
  const body = await readOptionalJsonObject(req);
  const parsed = deleteSchema.safeParse({
    id:
      typeof (body.id ?? getQueryParam(req, 'id')) === 'string'
        ? String(body.id ?? getQueryParam(req, 'id'))
        : undefined,
    title:
      typeof (body.title ?? getQueryParam(req, 'title')) === 'string'
        ? String(body.title ?? getQueryParam(req, 'title'))
        : undefined,
  });
  if (!parsed.success) {
    throw new HttpError(400, 'Validation failed', 'VALIDATION_ERROR', parsed.error.issues);
  }
  const input = parsed.data;

  if (input.id) {
    const deleted = (await sql`
      delete from public.courses
      where id = ${input.id} and user_id = ${userId}
      returning id
    `) as Row[];
    if (!deleted[0]) throw new HttpError(404, 'Course not found', 'NOT_FOUND');
    return { deleted: true, id: input.id };
  }

  const deleted = (await sql`
    delete from public.courses
    where user_id = ${userId} and title = ${input.title}
    returning id
  `) as Row[];
  if (!deleted[0]) throw new HttpError(404, 'Course not found', 'NOT_FOUND');
  return { deleted: true, id: deleted[0].id };
});
