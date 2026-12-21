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
  eyebrow,
  actions,
}) => (
  <header className="relative flex flex-wrap items-end justify-between gap-4">
    <div className="min-w-0">
      {eyebrow && (
        <p className="mb-2 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-primary/80">
          <span className="h-1 w-1 rounded-full bg-primary shadow-[0_0_8px_var(--primary-glow)]" />
          {eyebrow}
        </p>
      )}
      <h1 className="flex items-center gap-3 text-3xl font-black tracking-tight text-text-main md:text-[2.1rem]">
        <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_8px_24px_-12px_var(--primary-glow)]">
          <Icon size={23} />
        </span>
        <span className="gradient-text-hero">{title}</span>
      </h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-text-secondary md:text-[15px]">
        {subtitle}
      </p>
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </header>
);

export default PageHeader;
