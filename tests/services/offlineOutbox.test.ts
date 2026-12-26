import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearUserOfflineData,
  getSnapshot,
  listOutbox,
  resetOfflineStoreForTests,
  saveSnapshot,
} from '@/services/offlineStore';
import {
  discardOutboxItem,
  enqueueOfflineWrite,
  flushOutbox,
} from '@/services/offlineOutbox';

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('offlineStore snapshots and isolation', () => {
  beforeEach(async () => {
    await resetOfflineStoreForTests();
  });

  it('stores and retrieves snapshots scoped strictly per userId', async () => {
    await saveSnapshot(USER_A, '/api/bootstrap', { summary: { netWorth: 500000 } });
    await saveSnapshot(USER_B, '/api/bootstrap', { summary: { netWorth: 99999 } });

    const snapA = await getSnapshot<{ summary: { netWorth: number } }>(USER_A, '/api/bootstrap');
    const snapB = await getSnapshot<{ summary: { netWorth: number } }>(USER_B, '/api/bootstrap');
    expect(snapA?.payload.summary.netWorth).toBe(500000);
    expect(snapB?.payload.summary.netWorth).toBe(99999);

    await clearUserOfflineData(USER_A);
    expect(await getSnapshot(USER_A, '/api/bootstrap')).toBeNull();
    expect((await getSnapshot<{ summary: { netWorth: number } }>(USER_B, '/api/bootstrap'))?.payload.summary.netWorth).toBe(99999);
  });
});

describe('offlineOutbox FIFO replay, idempotency, and conflict safety', () => {
  beforeEach(async () => {
    await resetOfflineStoreForTests();
  });

  it('enqueues writes with deterministic UUID idempotencyKey and replays strictly for active userId', async () => {
    const itemA = await enqueueOfflineWrite({
      userId: USER_A,
      endpoint: '/api/transactions',
      method: 'POST',
      body: { merchant: 'Chai', amount: 30 },
    });
    await enqueueOfflineWrite({
      userId: USER_B,
      endpoint: '/api/transactions',
      method: 'POST',
      body: { merchant: 'Cab', amount: 250 },
    });

    expect(itemA.idempotencyKey.length).toBeGreaterThanOrEqual(8);
    expect((await listOutbox(USER_A)).length).toBe(1);

    const sender = vi.fn(async () => ({ ok: true, status: 200 }));
    const res = await flushOutbox(USER_A, sender);

    expect(res.flushed).toBe(1);
    expect(res.conflicts).toBe(0);
    expect(sender).toHaveBeenCalledTimes(1);
    expect(sender).toHaveBeenCalledWith(
      expect.objectContaining({
        endpoint: '/api/transactions',
        idempotencyKey: itemA.idempotencyKey,
        body: { merchant: 'Chai', amount: 30 },
      })
    );

    // User B's queued write MUST remain untouched and never flush under User A's session!
    expect((await listOutbox(USER_A)).length).toBe(0);
    expect((await listOutbox(USER_B)).length).toBe(1);
  });

  it('marks 409 conflicts without silently dropping queued financial writes', async () => {
    const item = await enqueueOfflineWrite({
      userId: USER_A,
      endpoint: '/api/splits',
      method: 'PATCH',
      body: { id: 's1', settled: true },
    });

    const sender = vi.fn(async () => ({
      ok: false,
      status: 409,
      error: 'Idempotency-Key reused with different payload',
    }));
    const res = await flushOutbox(USER_A, sender);
    expect(res.flushed).toBe(0);
    expect(res.conflicts).toBe(1);

    const items = await listOutbox(USER_A);
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe(item.id);
    expect(items[0].status).toBe('conflict');
    expect(items[0].lastError).toMatch(/Idempotency-Key/i);

    await discardOutboxItem(item.id);
    expect(await listOutbox(USER_A)).toHaveLength(0);
  });
});
