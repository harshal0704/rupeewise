import React, { useMemo, useState } from 'react';
import { ExternalLink, Share2, Users } from 'lucide-react';
import {
  buildUpiPayUri,
  buildWhatsAppSplitSummary,
  isValidUpiVpa,
  simplifyGroupDebts,
  type RawSplitItem,
} from '../../lib/splitSettlement';

export interface SplitsSettlementTabProps {
  splits: RawSplitItem[];
}

export const SplitsSettlementTab: React.FC<SplitsSettlementTabProps> = ({ splits }) => {
  const [vpa, setVpa] = useState('');
  const transfers = useMemo(() => simplifyGroupDebts(splits), [splits]);
  const whatsappUrl = useMemo(() => {
    const text = buildWhatsAppSplitSummary(transfers);
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }, [transfers]);
  const vpaValid = vpa.trim() === '' || isValidUpiVpa(vpa);

  return (
    <section className="space-y-4 rounded-2xl border border-surface-3 bg-surface-1 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users size={16} className="text-primary" />
          <h3 className="text-sm font-bold text-text-primary">Simplified Settlement Plan</h3>
        </div>
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl border border-surface-3 px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-surface-2"
        >
          <Share2 size={12} /> WhatsApp Summary
        </a>
      </div>

      <div>
        <label className="text-[11px] font-semibold text-text-muted">
          Optional UPI ID for direct settlement link (zero custody — opens your UPI app)
        </label>
        <input
          type="text"
          value={vpa}
          onChange={(e) => setVpa(e.target.value)}
          placeholder="name@okhdfcbank"
          className="mt-1 w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs text-text-primary outline-none focus:border-primary"
        />
        {!vpaValid && (
          <p className="mt-1 text-[11px] text-error">Enter a valid UPI VPA like name@okaxis.</p>
        )}
      </div>

      {transfers.length === 0 ? (
        <p className="text-xs text-text-muted">All group splits are settled.</p>
      ) : (
        <ul className="divide-y divide-surface-3">
          {transfers.map((t) => {
            const upiUri =
              vpa.trim() && isValidUpiVpa(vpa)
                ? buildUpiPayUri({
                    vpa,
                    payeeName: t.to,
                    amountInr: t.amount,
                    note: `RupeeWise split from ${t.from}`,
                  })
                : null;
            return (
              <li
                key={`${t.from}-${t.to}-${t.amount}`}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <span>
                  <strong>{t.from}</strong> pays <strong>{t.to}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-bold tabular-nums text-primary">
                    ₹{t.amount.toLocaleString('en-IN')}
                  </span>
                  {upiUri && (
                    <a
                      href={upiUri}
                      className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-on-primary"
                    >
                      Pay <ExternalLink size={10} />
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default SplitsSettlementTab;
