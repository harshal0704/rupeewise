import React, { useEffect, useState } from 'react';
import { RefreshCw, WifiOff, X } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';
import { isNativePlatform } from '../../lib/native';

export const PwaUpdatePrompt: React.FC = () => {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [updateServiceWorker, setUpdateServiceWorker] = useState<
    ((reloadPage?: boolean) => Promise<void>) | null
  >(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || isNativePlatform()) return;
    try {
      const update = registerSW({
        onNeedRefresh() {
          setNeedRefresh(true);
        },
        onOfflineReady() {
          setOfflineReady(true);
        },
      });
      setUpdateServiceWorker(() => update);
    } catch {
      // Service worker registration unavailable in this environment.
    }
  }, []);

  if (!needRefresh && !offlineReady) return null;

  return (
    <div className="fixed bottom-24 left-4 right-4 z-[115] sm:left-auto sm:w-[360px] md:bottom-6">
      <div className="glass-panel flex items-start gap-3 rounded-2xl border-surface-3 bg-surface-1/95 px-4 py-3.5 shadow-[0_20px_50px_-18px_rgba(0,0,0,0.6)] backdrop-blur-xl">
        <span
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
            needRefresh
              ? 'border-primary/25 bg-primary/10'
              : 'border-success/25 bg-success/10'
          }`}
        >
          {needRefresh ? (
            <RefreshCw size={16} className="text-primary" />
          ) : (
            <WifiOff size={16} className="text-success" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-text-main">
            {needRefresh ? 'Update available' : 'Ready to work offline'}
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-text-muted">
            {needRefresh
              ? 'A new version of RupeeWise has been downloaded.'
              : 'Core screens are cached for quick access without a network.'}
          </p>
          {needRefresh && (
            <button
              type="button"
              onClick={() => {
                void updateServiceWorker?.(true);
                setNeedRefresh(false);
              }}
              className="mt-2.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground"
            >
              Reload now
            </button>
          )}
        </div>
        <button
          type="button"
          aria-label="Dismiss update prompt"
          onClick={() => {
            setNeedRefresh(false);
            setOfflineReady(false);
          }}
          className="rounded-lg p-1 text-text-muted transition-colors hover:bg-surface-2 hover:text-text-main"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
};

export default PwaUpdatePrompt;
