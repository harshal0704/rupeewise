import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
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

const TOAST_STYLES: Record<ToastVariant, { border: string; icon: React.ReactNode }> = {
  info: { border: 'border-info/40', icon: <Info size={18} className="text-info" /> },
  success: { border: 'border-success/40', icon: <CheckCircle2 size={18} className="text-success" /> },
  warning: { border: 'border-warning/40', icon: <AlertTriangle size={18} className="text-warning" /> },
  error: { border: 'border-error/40', icon: <XCircle size={18} className="text-error" /> },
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

  const closeConfirm = (result: boolean) => {
    confirmState?.resolve(result);
    setConfirmState(null);
    setConfirmInput('');
  };

  const canConfirm =
    !confirmState?.requireText || confirmInput.trim() === confirmState.requireText;

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <DialogContext.Provider value={value}>
      {children}

      {/* Toasts */}
      <div className="fixed top-4 right-4 left-4 sm:left-auto z-[120] flex flex-col gap-2 pointer-events-none sm:w-[360px]">
        {toasts.map((t) => {
          const style = TOAST_STYLES[t.variant];
          return (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto rounded-2xl border ${style.border} bg-surface-1/95 backdrop-blur-xl px-4 py-3 shadow-xl flex items-start gap-3 animate-fade-in-down`}
            >
              <span className="mt-0.5 shrink-0">{style.icon}</span>
              <div className="min-w-0 flex-1">
                {t.title && (
                  <p className="text-sm font-semibold text-text-main">{t.title}</p>
                )}
                <p className="text-sm text-text-secondary break-words">{t.message}</p>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(t.id)}
                className="text-text-muted hover:text-text-main transition-colors"
              >
                <X size={16} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Confirm bottom sheet / dialog */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-sheet-title"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-surface-3 bg-surface-1 p-5 sm:p-6 shadow-2xl animate-fade-in-up">
            <div className="flex items-start justify-between gap-3">
              <h3 id="confirm-sheet-title" className="text-lg font-bold text-text-main">
                {confirmState.title}
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => closeConfirm(false)}
                className="text-text-muted hover:text-text-main"
              >
                <X size={18} />
              </button>
            </div>
            {confirmState.message && (
              <p className="mt-2 text-sm text-text-secondary leading-relaxed">
                {confirmState.message}
              </p>
            )}
            {confirmState.requireText && (
              <div className="mt-4">
                <label className="block text-xs font-medium text-text-muted mb-1.5">
                  Type <span className="text-error font-semibold">{confirmState.requireText}</span> to confirm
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
                className="flex-1 rounded-xl border border-surface-3 bg-surface-2 px-4 py-3 text-sm font-semibold text-text-main hover:bg-surface-3 transition-colors"
              >
                {confirmState.cancelLabel ?? 'Cancel'}
              </button>
              <button
                type="button"
                disabled={!canConfirm}
                onClick={() => closeConfirm(true)}
                className={`flex-1 rounded-xl px-4 py-3 text-sm font-semibold transition-colors disabled:opacity-40 ${
                  confirmState.destructive
                    ? 'bg-error text-surface-0'
                    : 'bg-primary text-black'
                }`}
              >
                {confirmState.confirmLabel ?? 'Confirm'}
              </button>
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
