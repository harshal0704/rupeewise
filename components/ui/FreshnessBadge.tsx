import React from 'react';
import { timeAgoIST } from '../../lib/format';

export interface FreshnessBadgeProps {
  status?: string | null;
  isStale?: boolean;
  asOf?: string | null;
  navDate?: string | null;
  source?: string | null;
  className?: string;
}

export const FreshnessBadge: React.FC<FreshnessBadgeProps> = ({
  status,
  isStale,
  asOf,
  navDate,
  source,
  className = '',
}) => {
  let label = 'Unavailable';
  let tone = 'text-text-muted border-surface-3 bg-surface-2';

  if (status === 'unavailable' || (!asOf && !navDate && status !== 'live')) {
    label = 'Unavailable';
  } else if (isStale) {
    label = asOf ? `Delayed · ${timeAgoIST(asOf)}` : 'Delayed';
    tone = 'text-warning border-warning/30 bg-warning/10';
  } else if (status === 'live') {
    label = asOf ? `Live · ${timeAgoIST(asOf)}` : 'Live';
    tone = 'text-success border-success/30 bg-success/10';
  } else if (status === 'delayed') {
    label = asOf ? `Delayed · ${timeAgoIST(asOf)}` : 'Delayed';
    tone = 'text-warning border-warning/30 bg-warning/10';
  } else if (navDate) {
    label = `NAV · ${navDate}`;
    tone = 'text-info border-info/30 bg-info/10';
  } else if (status === 'last_close') {
    label = asOf ? `Last close · ${timeAgoIST(asOf)}` : 'Last close';
    tone = 'text-text-secondary border-surface-3 bg-surface-2';
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${tone} ${className}`}
      title={source ? `Source: ${source}` : undefined}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {label}
    </span>
  );
};

export default FreshnessBadge;
