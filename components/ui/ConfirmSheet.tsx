import React, { useState } from 'react';
import { Sheet } from './Sheet';

export interface ConfirmSheetProps {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  requireText?: string;
  onConfirm: () => void;
  onClose: () => void;
}

/** Standalone confirm sheet for flows that manage their own open state. */
export const ConfirmSheet: React.FC<ConfirmSheetProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  requireText,
  onConfirm,
  onClose,
}) => {
  const [input, setInput] = useState('');
  const canConfirm = !requireText || input.trim() === requireText;

  return (
    <Sheet
      open={open}
      onClose={() => {
        setInput('');
        onClose();
      }}
      title={title}
      description={message}
      size="sm"
      footer={
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => {
              setInput('');
              onClose();
            }}
            className="flex-1 rounded-xl border border-surface-3 bg-surface-2 px-4 py-3 text-sm font-semibold text-text-main transition-colors hover:bg-surface-3"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => {
              onConfirm();
              setInput('');
            }}
            className={`flex-1 rounded-xl px-4 py-3 text-sm font-semibold transition-[opacity,background-color,color] disabled:cursor-not-allowed disabled:opacity-40 ${
              destructive
                ? 'bg-error text-surface-0 shadow-lg shadow-error/20 hover:brightness-105'
                : 'bg-primary text-primary-foreground'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      }
    >
      {requireText && (
        <div>
          <label className="mb-1.5 block text-xs font-medium text-text-muted">
            Type <span className="font-semibold text-error">{requireText}</span> to confirm
          </label>
          <input
            type="text"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={requireText}
            className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm text-text-main outline-none focus:border-primary"
          />
        </div>
      )}
    </Sheet>
  );
};

export default ConfirmSheet;
