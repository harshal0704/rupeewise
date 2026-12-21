import React, { useEffect, useState } from 'react';
import { getNseMarketStatus } from '../../lib/format';

export const MarketStatusPill: React.FC<{ className?: string; compact?: boolean }> = ({
  className = '',
  compact = false,
}) => {
  const [status, setStatus] = useState(() => getNseMarketStatus());

  useEffect(() => {
    const timer = window.setInterval(() => setStatus(getNseMarketStatus()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const isOpen = status.status === 'open';
  const dot =
    isOpen
      ? 'bg-success shadow-[0_0_8px_var(--success)]'
      : status.status === 'pre_open'
        ? 'bg-warning shadow-[0_0_8px_var(--warning)]'
        : 'bg-text-muted';

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border border-surface-3/80 bg-surface-1/70 px-3 py-1.5 text-[11px] font-semibold text-text-secondary shadow-inner ${className}`}
      title={status.nextOpenLabel}
    >
      <span className={`h-2 w-2 rounded-full ${dot} ${isOpen ? 'animate-pulse' : ''}`} />
      {compact ? (
        <span>
          {status.status === 'open'
            ? 'NSE open'
            : status.status === 'pre_open'
              ? 'Pre-open'
              : status.status === 'holiday'
                ? 'Holiday'
                : 'NSE closed'}
        </span>
      ) : (
        <span className="max-w-[200px] truncate">{status.label}</span>
      )}
    </span>
  );
};

export default MarketStatusPill;
