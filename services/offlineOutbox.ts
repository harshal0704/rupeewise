import { apiFetch, ApiError } from './apiClient';
import {
  deleteOutboxItem,
  listOutbox,
  putOutboxItem,
  type OutboxItem,
} from './offlineStore';

export interface OutboxSenderResult {
  ok: boolean;
  status: number;
  error?: string;
}

export type OutboxSender = (item: OutboxItem) => Promise<OutboxSenderResult>;

type OutboxListener = (items: OutboxItem[]) => void;
const listeners = new Set<OutboxListener>();

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rw-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

async function emit(userId: string): Promise<void> {
  if (listeners.size === 0) return;
  const items = await listOutbox(userId);
  for (const listener of listeners) {
    listener(items);
  }
}

export function subscribeOutbox(listener: OutboxListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface EnqueueWriteInput {
  userId: string;
  endpoint: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  body: unknown;
  idempotencyKey?: string;
}

export async function enqueueOfflineWrite(input: EnqueueWriteInput): Promise<OutboxItem> {
  const item: OutboxItem = {
    id: makeUuid(),
    userId: input.userId,
    idempotencyKey: input.idempotencyKey ?? makeUuid(),
    endpoint: input.endpoint,
    method: input.method,
    body: input.body,
    createdAt: Date.now(),
    attempts: 0,
    status: 'pending',
  };
  await putOutboxItem(item);
  await emit(input.userId);
  return item;
}

export async function discardOutboxItem(id: string, userId?: string): Promise<void> {
  await deleteOutboxItem(id);
  if (userId) await emit(userId);
}

const defaultSender: OutboxSender = async (item) => {
  try {
    await apiFetch(item.endpoint, {
      method: item.method,
      body: item.body,
      headers: { 'Idempotency-Key': item.idempotencyKey },
      retries: 0,
    });
    return { ok: true, status: 200 };
  } catch (err) {
    if (err instanceof ApiError) {
      return { ok: false, status: err.status, error: err.message };
    }
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
};

export interface FlushOutboxResult {
  flushed: number;
  conflicts: number;
  remaining: number;
}

const flushingUsers = new Set<string>();

/**
 * Sequentially flush queued offline writes for ONLY the currently authenticated `userId`.
 * Preserves 404/409/422 conflicts for human review instead of dropping financial data.
 */
export async function flushOutbox(
  userId: string,
  sender: OutboxSender = defaultSender
): Promise<FlushOutboxResult> {
  if (!userId || flushingUsers.has(userId)) {
    return { flushed: 0, conflicts: 0, remaining: userId ? (await listOutbox(userId)).length : 0 };
  }
  flushingUsers.add(userId);
  let flushed = 0;
  let conflicts = 0;

  try {
    const items = await listOutbox(userId);
    for (const item of items) {
      if (item.userId !== userId || item.status === 'conflict') continue;

      const syncing: OutboxItem = { ...item, status: 'syncing', attempts: item.attempts + 1 };
      await putOutboxItem(syncing);
      await emit(userId);

      const res = await sender(syncing);
      if (res.ok) {
        await deleteOutboxItem(item.id);
        flushed += 1;
        await emit(userId);
        continue;
      }

      if (res.status === 409 || res.status === 404 || res.status === 422 || res.status === 400) {
        await putOutboxItem({
          ...syncing,
          status: 'conflict',
          lastError: res.error ?? `Conflict (HTTP ${res.status})`,
        });
        conflicts += 1;
        await emit(userId);
        continue;
      }

      // Transient network / 5xx — return to pending and pause FIFO replay.
      await putOutboxItem({
        ...syncing,
        status: 'pending',
        lastError: res.error ?? 'Temporary network failure',
      });
      await emit(userId);
      break;
    }

    const remaining = (await listOutbox(userId)).length;
    return { flushed, conflicts, remaining };
  } finally {
    flushingUsers.delete(userId);
  }
}

export async function retryConflictItem(id: string, userId: string): Promise<void> {
  const items = await listOutbox(userId);
  const found = items.find((i) => i.id === id);
  if (!found) return;
  await putOutboxItem({ ...found, status: 'pending', lastError: undefined });
  await emit(userId);
}
