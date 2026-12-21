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

  const dot =
    status.status === 'open'
      ? 'bg-success'
      : status.status === 'pre_open'
        ? 'bg-warning'
        : 'bg-text-muted';

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border border-surface-3 bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-text-secondary ${className}`}
      title={status.nextOpenLabel}
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} />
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
        <span className="truncate max-w-[200px]">{status.label}</span>
      )}
    </span>
  );
};

export default MarketStatusPill;
