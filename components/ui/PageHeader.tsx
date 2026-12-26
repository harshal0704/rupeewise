import React from 'react';

interface PageHeaderProps {
  icon: React.ElementType;
  title: string;
  subtitle: string;
  eyebrow?: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  icon: Icon,
  title,
  subtitle,
  actions,
}) => (
  <header className="relative flex flex-wrap items-end justify-between gap-4">
    <div className="min-w-0">
      <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold tracking-tight text-text-main md:text-[2.1rem]">
        <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
          <Icon size={23} />
        </span>
        <span className="min-w-0 break-words">{title}</span>
      </h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-text-secondary md:text-[15px]">
        {subtitle}
      </p>
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </header>
);

export default PageHeader;
