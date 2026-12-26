import React, { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { listOutbox, type OutboxItem } from '../../services/offlineStore';
import {
  discardOutboxItem,
  flushOutbox,
  retryConflictItem,
  subscribeOutbox,
} from '../../services/offlineOutbox';

export const OfflineBanner: React.FC = () => {
  const { user } = useAuth();
  const [offline, setOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [items, setItems] = useState<OutboxItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);

  const userId = user?.id ?? '';

  useEffect(() => {
    if (!userId) {
      setItems([]);
      return;
    }
    let mounted = true;
    void listOutbox(userId).then((loaded) => {
      if (mounted) setItems(loaded);
    });
    const unsub = subscribeOutbox((next) => {
      if (mounted) setItems(next.filter((item) => item.userId === userId));
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [userId]);

  useEffect(() => {
    const syncNow = async () => {
      if (!userId || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
      setSyncing(true);
      try {
        await flushOutbox(userId);
      } finally {
        setSyncing(false);
      }
    };

    const goOnline = () => {
      setOffline(false);
      void syncNow();
    };
    const goOffline = () => setOffline(true);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void syncNow();
    };

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId]);

  const conflicts = items.filter((item) => item.status === 'conflict');
  const pendingCount = items.filter((item) => item.status !== 'conflict').length;

  if (!offline && pendingCount === 0 && conflicts.length === 0) return null;

  const handleManualSync = async () => {
    if (!userId || syncing) return;
    setSyncing(true);
    try {
      await flushOutbox(userId);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div
      role="status"
      className="sticky top-0 z-[118] border-b border-warning/30 bg-warning/15 px-4 py-2 text-[11px] font-semibold text-warning backdrop-blur-md"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-2">
        {offline && (
          <span className="inline-flex items-center gap-1.5">
            <WifiOff size={13} />
            You&apos;re offline — cached screens stay live &amp; edits queue locally.
          </span>
        )}
        {pendingCount > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-1/60 px-2.5 py-0.5 text-text-primary">
            {syncing ? `Syncing ${pendingCount} queued…` : `${pendingCount} queued offline`}
            {!offline && !syncing && (
              <button
                type="button"
                onClick={handleManualSync}
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                <RefreshCw size={11} /> Sync
              </button>
            )}
          </span>
        )}
        {conflicts.length > 0 && (
          <button
            type="button"
            onClick={() => setReviewOpen((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-full border border-error/40 bg-error/15 px-2.5 py-0.5 text-error"
          >
            <AlertTriangle size={11} />
            {conflicts.length} sync conflict{conflicts.length > 1 ? 's' : ''} — Review
          </button>
        )}
      </div>

      {reviewOpen && conflicts.length > 0 && (
        <div className="mx-auto mt-2 max-w-xl space-y-2 rounded-xl border border-surface-3 bg-surface-1 p-3 text-left text-text-primary shadow-lg">
          {conflicts.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-3 rounded-lg bg-surface-2 px-3 py-2 text-xs"
            >
              <div>
                <p className="font-semibold">
                  {item.method} {item.endpoint}
                </p>
                <p className="mt-0.5 text-[11px] text-error">
                  {item.lastError ?? 'Server rejected this queued change.'}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void retryConflictItem(item.id, userId).then(() => handleManualSync());
                  }}
                  className="text-[11px] font-semibold text-primary hover:underline"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void discardOutboxItem(item.id, userId);
                  }}
                  className="text-[11px] font-semibold text-text-muted hover:text-error"
                >
                  Discard
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default OfflineBanner;
