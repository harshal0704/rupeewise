import React from 'react';

interface PageHeaderProps {
  icon: React.ElementType;
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  icon: Icon,
  title,
  subtitle,
  actions,
}) => (
  <header className="mb-2 flex flex-wrap items-end justify-between gap-4">
    <div className="min-w-0">
      <h1 className="flex items-center gap-3 text-3xl font-black tracking-tight text-text-main md:text-4xl">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary shadow-[0_0_24px_var(--primary-glow)]">
          <Icon size={24} />
        </span>
        <span className="gradient-text-hero">{title}</span>
      </h1>
      <p className="mt-2 max-w-2xl text-sm text-text-secondary md:text-base">{subtitle}</p>
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </header>
);

export default PageHeader;
