import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  title?: string;
  message: string;
  variant: ToastVariant;
}

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  requireText?: string;
}

interface DialogContextType {
  toast: (message: string, variant?: ToastVariant, title?: string) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const DialogContext = createContext<DialogContextType | undefined>(undefined);

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

const TOAST_STYLES: Record<
  ToastVariant,
  { accent: string; iconWrap: string; icon: React.ReactNode }
> = {
  info: {
    accent: 'border-info/35',
    iconWrap: 'border-info/25 bg-info/10',
    icon: <Info size={17} className="text-info" />,
  },
  success: {
    accent: 'border-success/35',
    iconWrap: 'border-success/25 bg-success/10',
    icon: <CheckCircle2 size={17} className="text-success" />,
  },
  warning: {
    accent: 'border-warning/35',
    iconWrap: 'border-warning/25 bg-warning/10',
    icon: <AlertTriangle size={17} className="text-warning" />,
  },
  error: {
    accent: 'border-error/35',
    iconWrap: 'border-error/25 bg-error/10',
    icon: <XCircle size={17} className="text-error" />,
  },
};

export const DialogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [confirmInput, setConfirmInput] = useState('');
  const timers = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const toast = useCallback(
    (message: string, variant: ToastVariant = 'info', title?: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, variant, title }]);
      const timer = window.setTimeout(() => dismissToast(id), 4500);
      timers.current.set(id, timer);
    },
    [dismissToast]
  );

  const confirm = useCallback((options: ConfirmOptions) => {
    setConfirmInput('');
    return new Promise<boolean>((resolve) => {
      setConfirmState({ ...options, resolve });
    });
  }, []);

  const closeConfirm = useCallback((result: boolean) => {
    setConfirmState((state) => {
      state?.resolve(result);
      return null;
    });
    setConfirmInput('');
  }, []);

  useEffect(() => {
    if (!confirmState) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeConfirm(false);
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [confirmState, closeConfirm]);

  const canConfirm =
    !confirmState?.requireText || confirmInput.trim() === confirmState.requireText;

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <DialogContext.Provider value={value}>
      {children}

      {/* Toasts */}
      <div className="pointer-events-none fixed left-4 right-4 top-4 z-[150] flex flex-col gap-2 sm:left-auto sm:w-[380px]">
        {toasts.map((t) => {
          const style = TOAST_STYLES[t.variant];
          return (
            <div
              key={t.id}
              role="status"
              className={`glass-panel pointer-events-auto flex items-start gap-3 rounded-2xl border ${style.accent} bg-surface-1/95 px-4 py-3.5 shadow-[0_20px_50px_-18px_rgba(0,0,0,0.6)] backdrop-blur-xl animate-fade-in-down`}
            >
              <span
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${style.iconWrap}`}
              >
                {style.icon}
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                {t.title && <p className="text-sm font-bold text-text-main">{t.title}</p>}
                <p className="break-words text-[13px] leading-relaxed text-text-secondary">
                  {t.message}
                </p>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(t.id)}
                className="mt-0.5 rounded-lg p-1 text-text-muted transition-colors hover:bg-surface-2 hover:text-text-main"
              >
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Confirm bottom sheet / dialog */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[160] flex items-end justify-center bg-black/65 backdrop-blur-md sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-sheet-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeConfirm(false);
          }}
        >
          <div className="glass-panel w-full overflow-hidden rounded-t-[1.75rem] border-surface-3 bg-surface-1 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)] animate-fade-in-up sm:max-w-md sm:rounded-[1.75rem]">
            <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-surface-4 sm:hidden" />
            <div className="p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <h3
                  id="confirm-sheet-title"
                  className="font-display text-lg font-black tracking-tight text-text-main"
                >
                  {confirmState.title}
                </h3>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => closeConfirm(false)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-2 hover:text-text-main"
                >
                  <X size={17} />
                </button>
              </div>
              {confirmState.message && (
                <p className="mt-2 text-sm leading-relaxed text-text-secondary">
                  {confirmState.message}
                </p>
              )}
              {confirmState.requireText && (
                <div className="mt-4">
                  <label className="mb-1.5 block text-xs font-medium text-text-muted">
                    Type{' '}
                    <span className="font-semibold text-error">{confirmState.requireText}</span> to
                    confirm
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={confirmInput}
                    onChange={(e) => setConfirmInput(e.target.value)}
                    className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm text-text-main outline-none focus:border-primary"
                    placeholder={confirmState.requireText}
                  />
                </div>
              )}
              <div className="mt-5 flex gap-3">
                <button
                  type="button"
                  onClick={() => closeConfirm(false)}
                  className="flex-1 rounded-xl border border-surface-3 bg-surface-2 px-4 py-3 text-sm font-semibold text-text-main transition-colors hover:bg-surface-3"
                >
                  {confirmState.cancelLabel ?? 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={!canConfirm}
                  onClick={() => closeConfirm(true)}
                  className={`flex-1 rounded-xl px-4 py-3 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                    confirmState.destructive
                      ? 'bg-error text-surface-0 shadow-lg shadow-error/20 hover:brightness-105'
                      : 'bg-primary text-primary-foreground'
                  }`}
                >
                  {confirmState.confirmLabel ?? 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
};

export const useDialog = () => {
  const context = useContext(DialogContext);
  if (!context) throw new Error('useDialog must be used within DialogProvider');
  return context;
};
