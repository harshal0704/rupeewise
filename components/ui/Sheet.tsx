import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { registerBackHandler } from '../../lib/native';
import { useFocusTrap } from '../../lib/useFocusTrap';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASS: Record<NonNullable<SheetProps['size']>, string> = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
};

export const Sheet: React.FC<SheetProps> = ({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  className = '',
}) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const panelRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useFocusTrap(open, panelRef, {
    onEscape: () => onCloseRef.current(),
  });

  useEffect(() => {
    if (!open) return;
    const handleClose = () => onCloseRef.current();
    const unregister = registerBackHandler(() => {
      handleClose();
      return true;
    });
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      unregister();
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-end justify-center bg-black/65 backdrop-blur-md sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={`glass-panel relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[1.75rem] border-surface-3 bg-surface-1 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)] animate-fade-in-up sm:max-h-[85vh] sm:rounded-[1.75rem] ${SIZE_CLASS[size]} ${className}`}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-surface-4 sm:hidden" />
        {(title || description) && (
          <div className="flex items-start justify-between gap-3 border-b border-surface-3/70 px-5 py-4">
            <div className="min-w-0">
              {title && (
                <h2
                  id={titleId}
                  className="font-display text-lg font-black tracking-tight text-text-main"
                >
                  {title}
                </h2>
              )}
              {description && (
                <p id={descriptionId} className="mt-1 text-sm text-text-secondary">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-surface-3/70 bg-surface-2/60 text-text-muted transition-colors hover:border-primary/30 hover:text-text-main"
            >
              <X size={17} />
            </button>
          </div>
        )}
        <div className="custom-scrollbar overscroll-contain flex-1 overflow-y-auto px-5 py-4">
          {children}
        </div>
        {footer && (
          <div className="border-t border-surface-3/70 bg-surface-1/70 px-5 py-4 pb-safe">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

export default Sheet;
