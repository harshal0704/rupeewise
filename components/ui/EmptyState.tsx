import React from 'react';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  className = '',
}) => (
  <div
    className={`rounded-3xl border border-dashed border-surface-3/90 bg-gradient-to-b from-surface-1 to-surface-1/40 px-6 py-12 text-center ${className}`}
  >
    {icon && (
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_10px_30px_-16px_var(--primary-glow)]">
        {icon}
      </div>
    )}
    <p className="font-display text-base font-bold text-text-main">{title}</p>
    {description && (
      <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-text-muted">
        {description}
      </p>
    )}
    {action && <div className="mt-5 flex justify-center">{action}</div>}
  </div>
);

export default EmptyState;
