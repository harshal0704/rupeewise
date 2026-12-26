import React, { useState } from 'react';
import { ClipboardPaste, Sparkles } from 'lucide-react';
import { parseQuickExpense, type ParsedQuickExpense } from '../../lib/expenseParser';

export interface QuickCaptureBarProps {
  onParsed: (expense: ParsedQuickExpense) => void;
}

/**
 * User-initiated clipboard / SMS / UPI receipt quick-capture bar.
 * Strictly zero background READ_SMS permissions — reads clipboard only on explicit button tap.
 * OTP and balance-only messages are safely rejected by parseQuickExpense().
 */
export const QuickCaptureBar: React.FC<QuickCaptureBarProps> = ({ onParsed }) => {
  const [text, setText] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleParseText = (raw: string) => {
    const parsed = parseQuickExpense(raw);
    if (!parsed) {
      setFeedback('Could not detect a valid expense (OTPs and balance-only alerts are ignored).');
      return;
    }
    setFeedback(null);
    setText('');
    onParsed(parsed);
  };

  const handlePaste = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) {
      setFeedback('Clipboard access unavailable — paste the SMS or UPI line directly.');
      return;
    }
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setFeedback('Clipboard is empty.');
        return;
      }
      setText(clip);
      handleParseText(clip);
    } catch {
      setFeedback('Clipboard permission denied — paste manually in the box.');
    }
  };

  return (
    <div className="rounded-2xl border border-surface-3 bg-surface-1 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && text.trim()) handleParseText(text);
          }}
          placeholder="Paste bank SMS / UPI receipt or type e.g. 'swiggy 320'"
          className="min-w-[200px] flex-1 rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs text-text-primary outline-none focus:border-primary"
        />
        <button
          type="button"
          onClick={handlePaste}
          className="inline-flex items-center gap-1.5 rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-3"
        >
          <ClipboardPaste size={13} /> Paste SMS
        </button>
        <button
          type="button"
          onClick={() => handleParseText(text)}
          disabled={!text.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-on-primary transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          <Sparkles size={13} /> Parse
        </button>
      </div>
      {feedback && (
        <p className="mt-1.5 text-[11px] text-warning">{feedback}</p>
      )}
    </div>
  );
};

export default QuickCaptureBar;
