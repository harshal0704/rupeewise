import React from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';

export interface ParsedFieldReview {
  label: string;
  value: string;
  confidence: number; // 0..1
}

export interface DocumentReviewSheetProps {
  title: string;
  fields: ParsedFieldReview[];
  arithmeticChecks: Array<{ label: string; expected: number; actual: number }>;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Human-in-the-loop review sheet for multimodal parsed documents (UPI receipts,
 * invoices, Form-16 Part B, contract notes). Flags low-confidence fields and
 * deterministic arithmetic mismatches before any DB write.
 */
export const DocumentReviewSheet: React.FC<DocumentReviewSheetProps> = ({
  title,
  fields,
  arithmeticChecks,
  onConfirm,
  onCancel,
}) => {
  const mismatches = arithmeticChecks.filter((c) => Math.abs(c.expected - c.actual) > 1);
  const lowConf = fields.filter((f) => f.confidence < 0.75);

  return (
    <div className="rounded-2xl border border-surface-3 bg-surface-1 p-4 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-text-primary">{title}</h3>
          <p className="text-[11px] text-text-muted">
            Verify extracted values before saving. PII is redacted before external AI parsing.
          </p>
        </div>
        {(mismatches.length > 0 || lowConf.length > 0) && (
          <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2.5 py-0.5 text-[10px] font-semibold text-warning">
            <ShieldAlert size={11} /> Needs Review
          </span>
        )}
      </div>

      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {fields.map((f) => {
          const ok = f.confidence >= 0.75;
          return (
            <div
              key={f.label}
              className="flex items-center justify-between rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs"
            >
              <div>
                <dt className="text-[10px] text-text-muted">{f.label}</dt>
                <dd className="font-semibold text-text-primary tabular-nums">{f.value}</dd>
              </div>
              <span
                className={`text-[10px] font-semibold ${ok ? 'text-success' : 'text-warning'}`}
              >
                {Math.round(f.confidence * 100)}%
              </span>
            </div>
          );
        })}
      </dl>

      {arithmeticChecks.length > 0 && (
        <div className="space-y-1.5">
          {arithmeticChecks.map((check) => {
            const pass = Math.abs(check.expected - check.actual) <= 1;
            return (
              <div
                key={check.label}
                className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[11px] ${
                  pass ? 'bg-success/10 text-success' : 'bg-error/10 text-error'
                }`}
              >
                {pass ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                <span>
                  {check.label}: expected ₹{Math.round(check.expected).toLocaleString('en-IN')}, got ₹
                  {Math.round(check.actual).toLocaleString('en-IN')}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border border-surface-3 px-4 py-2 text-xs font-semibold text-text-muted hover:text-text-primary"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-on-primary transition-opacity hover:opacity-90"
        >
          Confirm &amp; Save
        </button>
      </div>
    </div>
  );
};

export default DocumentReviewSheet;
