import React from 'react';
import { AmountText } from '../ui/AmountText';

export const EXPENSE_CATEGORY_COLORS = [
  'var(--primary)',
  'var(--secondary)',
  'var(--info)',
  'var(--warning)',
  'var(--error)',
  'var(--accent)',
];

export interface CategoryDonutItem {
  category: string;
  amount: number;
  share: number;
}

export const CategoryDonut: React.FC<{
  items: CategoryDonutItem[];
  total: number;
}> = ({ items, total }) => {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div
      className="relative h-36 w-36 shrink-0"
      role="img"
      aria-label={`Spent ${Math.round(total).toLocaleString('en-IN')} rupees across ${items.length} categories`}
    >
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--surface-2)" strokeWidth="10" />
        {items.map((item, index) => {
          const length = (Math.max(0, item.share) / 100) * circumference;
          const dashOffset = -offset;
          offset += length;
          if (length <= 0) return null;
          return (
            <circle
              key={item.category}
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke={EXPENSE_CATEGORY_COLORS[index % EXPENSE_CATEGORY_COLORS.length]}
              strokeWidth="10"
              strokeDasharray={`${length} ${Math.max(0, circumference - length)}`}
              strokeDashoffset={dashOffset}
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[11px] font-medium text-text-muted">Spent</span>
        <span className="mt-0.5 text-sm font-extrabold tabular-nums text-text-main">
          <AmountText value={total} compact />
        </span>
      </div>
    </div>
  );
};
