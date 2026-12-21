import React from 'react';

export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`skeleton ${className}`} aria-hidden />
);

export const SkeletonCard: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`rounded-3xl border border-surface-3 bg-surface-1 p-5 ${className}`}>
    <Skeleton className="h-4 w-24" />
    <Skeleton className="mt-3 h-8 w-40" />
    <Skeleton className="mt-4 h-3 w-full" />
    <Skeleton className="mt-2 h-3 w-2/3" />
  </div>
);

export default Skeleton;
