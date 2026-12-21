import React from 'react';
import { formatINR, type CurrencyCode } from '../../lib/format';

export interface AmountTextProps {
  value: number | null | undefined;
  currency?: CurrencyCode;
  compact?: boolean;
  signed?: boolean;
  decimals?: 0 | 2;
  className?: string;
  sensitive?: boolean;
  suffix?: string;
}

/** Tabular INR/USD amount that respects the global Privacy Mode blur. */
export const AmountText: React.FC<AmountTextProps> = ({
  value,
  currency = 'INR',
  compact = false,
  signed = false,
  decimals,
  className = '',
  sensitive = true,
  suffix,
}) => {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className={`amount-figure ${className}`}>—</span>;
  }
  const formatted = formatINR(value, { currency: currency as CurrencyCode, compact, signed, decimals });
  const signClass = signed
    ? value > 0
      ? 'text-success'
      : value < 0
        ? 'text-error'
        : ''
    : '';
  return (
    <span
      className={`amount-figure ${sensitive ? '' : 'no-blur'} ${signClass} ${className}`}
      data-sensitive={sensitive ? 'true' : undefined}
    >
      {formatted}
      {suffix ? ` ${suffix}` : ''}
    </span>
  );
};

export default AmountText;
