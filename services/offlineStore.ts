/**
 * Zero-dependency typed IndexedDB store for offline SWR snapshots & write outbox.
 * Falls back to an in-memory Map when IndexedDB is unavailable (Node/Vitest/private mode).
 * Every record is strictly keyed/filtered by `userId` so accounts never leak data across sessions.
 */

const DB_NAME = 'rupeewise-v2-db';
const DB_VERSION = 1;
const SNAPSHOTS_STORE = 'snapshots';
const OUTBOX_STORE = 'outbox';

export interface SnapshotRecord<T = unknown> {
  key: string; // `${userId}::${endpoint}`
  userId: string;
  endpoint: string;
  payload: T;
  savedAt: number;
  version: number;
}

export type OutboxStatus = 'pending' | 'syncing' | 'conflict' | 'failed';

export interface OutboxItem {
  id: string;
  userId: string;
  idempotencyKey: string;
  endpoint: string;
  method: 'POST' | 'PATCH' | 'DELETE';
  body: unknown;
  createdAt: number;
  attempts: number;
  status: OutboxStatus;
  lastError?: string;
}

const memSnapshots = new Map<string, SnapshotRecord>();
const memOutbox = new Map<string, OutboxItem>();
let dbPromise: Promise<IDBDatabase> | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SNAPSHOTS_STORE)) {
        const store = db.createObjectStore(SNAPSHOTS_STORE, { keyPath: 'key' });
        store.createIndex('userId', 'userId', { unique: false });
      }
      if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
        const store = db.createObjectStore(OUTBOX_STORE, { keyPath: 'id' });
        store.createIndex('userId', 'userId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
  return dbPromise;
}

function snapshotKey(userId: string, endpoint: string): string {
  return `${userId}::${endpoint}`;
}

export async function saveSnapshot<T>(
  userId: string,
  endpoint: string,
  payload: T,
  version = 1
): Promise<void> {
  const record: SnapshotRecord<T> = {
    key: snapshotKey(userId, endpoint),
    userId,
    endpoint,
    payload,
    savedAt: Date.now(),
    version,
  };
  if (!hasIndexedDb()) {
    memSnapshots.set(record.key, record);
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SNAPSHOTS_STORE, 'readwrite');
      tx.objectStore(SNAPSHOTS_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    memSnapshots.set(record.key, record);
  }
}

export async function getSnapshot<T = unknown>(
  userId: string,
  endpoint: string
): Promise<SnapshotRecord<T> | null> {
  const key = snapshotKey(userId, endpoint);
  if (!hasIndexedDb()) {
    return (memSnapshots.get(key) as SnapshotRecord<T> | undefined) ?? null;
  }
  try {
    const db = await openDb();
    return await new Promise<SnapshotRecord<T> | null>((resolve, reject) => {
      const tx = db.transaction(SNAPSHOTS_STORE, 'readonly');
      const req = tx.objectStore(SNAPSHOTS_STORE).get(key);
      req.onsuccess = () => {
        const res = req.result as SnapshotRecord<T> | undefined;
        resolve(res && res.userId === userId ? res : null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return (memSnapshots.get(key) as SnapshotRecord<T> | undefined) ?? null;
  }
}

export async function putOutboxItem(item: OutboxItem): Promise<void> {
  if (!hasIndexedDb()) {
    memOutbox.set(item.id, item);
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE, 'readwrite');
      tx.objectStore(OUTBOX_STORE).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    memOutbox.set(item.id, item);
  }
}

export async function deleteOutboxItem(id: string): Promise<void> {
  if (!hasIndexedDb()) {
    memOutbox.delete(id);
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE, 'readwrite');
      tx.objectStore(OUTBOX_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    memOutbox.delete(id);
  }
}

export async function listOutbox(userId: string): Promise<OutboxItem[]> {
  if (!hasIndexedDb()) {
    return [...memOutbox.values()]
      .filter((item) => item.userId === userId)
      .sort((a, b) => a.createdAt - b.createdAt);
  }
  try {
    const db = await openDb();
    return await new Promise<OutboxItem[]>((resolve, reject) => {
      const tx = db.transaction(OUTBOX_STORE, 'readonly');
      const index = tx.objectStore(OUTBOX_STORE).index('userId');
      const req = index.getAll(userId);
      req.onsuccess = () => {
        const items = ((req.result ?? []) as OutboxItem[]).sort(
          (a, b) => a.createdAt - b.createdAt
        );
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [...memOutbox.values()]
      .filter((item) => item.userId === userId)
      .sort((a, b) => a.createdAt - b.createdAt);
  }
}

/** Wipe all offline snapshots and queued outbox writes for a user (used on sign-out). */
export async function clearUserOfflineData(userId: string): Promise<void> {
  for (const [k, v] of memSnapshots) {
    if (v.userId === userId) memSnapshots.delete(k);
  }
  for (const [k, v] of memOutbox) {
    if (v.userId === userId) memOutbox.delete(k);
  }
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([SNAPSHOTS_STORE, OUTBOX_STORE], 'readwrite');
      for (const storeName of [SNAPSHOTS_STORE, OUTBOX_STORE]) {
        const store = tx.objectStore(storeName);
        const index = store.index('userId');
        const req = index.getAllKeys(userId);
        req.onsuccess = () => {
          for (const key of req.result ?? []) {
            store.delete(key);
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Best-effort clear; in-memory stores already wiped.
  }
}

/** Test helper to reset in-memory offline stores between assertions. */
export async function resetOfflineStoreForTests(): Promise<void> {
  memSnapshots.clear();
  memOutbox.clear();
  dbPromise = null;
}
