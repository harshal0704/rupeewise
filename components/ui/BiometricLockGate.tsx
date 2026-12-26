import React, { useEffect, useRef, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { isNativePlatform } from '../../lib/native';
import { promptNativeBiometric } from '../../lib/nativeNotifications';

export interface BiometricLockGateProps {
  enabled: boolean;
  graceSeconds?: number;
  children: React.ReactNode;
}

/**
 * Privacy-blur app-switcher shield + opt-in native BiometricPrompt/FaceID gate.
 * Zero web lockout when plugin is absent; automatically masks balances while backgrounded.
 */
export const BiometricLockGate: React.FC<BiometricLockGateProps> = ({
  enabled,
  graceSeconds = 30,
  children,
}) => {
  const [backgrounded, setBackgrounded] = useState(false);
  const [locked, setLocked] = useState(false);
  const hiddenAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) {
      setBackgrounded(false);
      setLocked(false);
      return;
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
        setBackgrounded(true);
      } else {
        setBackgrounded(false);
        const hiddenMs = hiddenAtRef.current ? Date.now() - hiddenAtRef.current : 0;
        if (isNativePlatform() && hiddenMs >= graceSeconds * 1000) {
          setLocked(true);
          void promptNativeBiometric().then((res) => {
            if (res === 'ok' || res === 'unavailable') setLocked(false);
          });
        }
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [enabled, graceSeconds]);

  const handleUnlock = async () => {
    const res = await promptNativeBiometric();
    if (res === 'ok' || res === 'unavailable') {
      setLocked(false);
    }
  };

  return (
    <div className={backgrounded ? 'privacy-blur' : undefined}>
      {children}
      {locked && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="RupeeWise locked"
          className="fixed inset-0 z-[200] flex flex-col items-center justify-center gap-4 bg-surface-0/95 p-6 text-center backdrop-blur-xl"
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            <Lock size={28} />
          </div>
          <h2 className="text-lg font-bold text-text-primary">RupeeWise Locked</h2>
          <p className="max-w-xs text-xs text-text-muted">
            Verify with biometrics to view your balances and wealth data.
          </p>
          <button
            type="button"
            onClick={handleUnlock}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary transition-opacity hover:opacity-90"
          >
            <ShieldCheck size={16} /> Unlock
          </button>
        </div>
      )}
    </div>
  );
};

export default BiometricLockGate;
