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
    className={`rounded-3xl border border-dashed border-surface-3 bg-surface-1/60 px-6 py-10 text-center ${className}`}
  >
    {icon && (
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-2 text-text-muted">
        {icon}
      </div>
    )}
    <p className="text-sm font-semibold text-text-main">{title}</p>
    {description && <p className="mt-1 text-xs text-text-muted max-w-sm mx-auto">{description}</p>}
    {action && <div className="mt-4 flex justify-center">{action}</div>}
  </div>
);

export default EmptyState;
