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
    <div className="fixed bottom-24 md:bottom-6 right-4 left-4 sm:left-auto z-[115] sm:w-[360px]">
      <div className="rounded-2xl border border-surface-3 bg-surface-1/95 backdrop-blur-xl px-4 py-3 shadow-xl flex items-start gap-3">
        {needRefresh ? (
          <RefreshCw size={18} className="text-primary mt-0.5 shrink-0" />
        ) : (
          <WifiOff size={18} className="text-success mt-0.5 shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-text-main">
            {needRefresh ? 'Update available' : 'Ready to work offline'}
          </p>
          <p className="text-xs text-text-muted mt-0.5">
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
              className="mt-2 rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground"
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
          className="text-text-muted hover:text-text-main"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
};

export default PwaUpdatePrompt;
