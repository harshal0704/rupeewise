import { z } from 'zod';
import { requireAuth } from '../_lib/auth';
import { enforceAiRateLimit } from '../_lib/ai';
import { getDb } from '../_lib/db';
import {
  HttpError,
  getQueryParam,
  parseBody,
  requireMethod,
  withHandler,
} from '../_lib/http';
import { readOptionalJsonObject } from '../_lib/rest';
import { mapChatMessageRow } from '../_lib/rowMappers';
import { getQueryInt } from '../_lib/rest';
import { chatInputSchema } from '../../lib/validators';

type Row = Record<string, unknown>;

const uuidSchema = z.string().uuid();

export default withHandler(async (req, res) => {
  const method = requireMethod(req, 'GET', 'POST', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rawSession = getQueryParam(req, 'sessionId');
    let sessionId: string | null = null;
    if (rawSession && rawSession.trim() !== '') {
      const parsed = uuidSchema.safeParse(rawSession.trim());
      if (!parsed.success) {
        throw new HttpError(400, 'Validation failed', 'VALIDATION_ERROR', parsed.error.issues);
      }
      sessionId = parsed.data;
    }
    const limit = getQueryInt(req, 'limit', 200, 1, 1000);

    const rows = (await sql`
      select * from public.chat_messages
      where user_id = ${userId}
        and (${sessionId}::uuid is null or session_id = ${sessionId}::uuid)
      order by timestamp asc
      limit ${limit}
    `) as Row[];
    const messages = rows.map(mapChatMessageRow);

    const sessionMap = new Map<
      string,
      { sessionId: string; messageCount: number; lastTimestamp: string | null; preview: string }
    >();
    for (const message of messages) {
      const id = message.sessionId;
      const current = sessionMap.get(id);
      if (!current) {
        sessionMap.set(id, {
          sessionId: id,
          messageCount: 1,
          lastTimestamp: message.timestamp,
          preview: message.text.slice(0, 140),
        });
      } else {
        current.messageCount += 1;
        current.lastTimestamp = message.timestamp;
        current.preview = message.text.slice(0, 140);
      }
    }

    return {
      messages,
      sessionId,
      sessions: [...sessionMap.values()].sort((a, b) =>
        String(b.lastTimestamp ?? '').localeCompare(String(a.lastTimestamp ?? ''))
      ),
    };
  }

  if (method === 'POST') {
    await enforceAiRateLimit(res, {
      userId,
      endpoint: 'chat-write',
      limit: 120,
      windowSeconds: 3600,
    });
    const input = await parseBody(req, chatInputSchema);
    const sessionId = input.sessionId ?? crypto.randomUUID();
    const role = input.role ?? 'user';
    const rows = (await sql`
      insert into public.chat_messages (user_id, session_id, role, text)
      values (${userId}, ${sessionId}::uuid, ${role}, ${input.message})
      returning *
    `) as Row[];
    const message = mapChatMessageRow(rows[0]);
    return { message, sessionId };
  }

  // DELETE — specific session if sessionId is supplied, or all history ONLY with explicit confirmAll/all=1.
  await enforceAiRateLimit(res, {
    userId,
    endpoint: 'chat-write',
    limit: 120,
    windowSeconds: 3600,
  });
  const body = await readOptionalJsonObject(req);
  const rawSession = body.sessionId ?? getQueryParam(req, 'sessionId');
  const confirmAll = body.confirmAll === true || getQueryParam(req, 'all') === '1';
  let sessionId: string | null = null;
  if (rawSession !== undefined && rawSession !== null && rawSession !== '') {
    const parsed = uuidSchema.safeParse(rawSession);
    if (!parsed.success) {
      throw new HttpError(400, 'Validation failed', 'VALIDATION_ERROR', parsed.error.issues);
    }
    sessionId = parsed.data;
  } else if (!confirmAll) {
    throw new HttpError(
      400,
      'Provide sessionId to delete a thread, or confirmAll: true (?all=1) to delete all history',
      'VALIDATION_ERROR'
    );
  }

  const deleted = (await sql`
    delete from public.chat_messages
    where user_id = ${userId}
      and (${sessionId}::uuid is null or session_id = ${sessionId}::uuid)
    returning id
  `) as Row[];

  return {
    deleted: true,
    sessionId,
    deletedCount: deleted.length,
  };
});
