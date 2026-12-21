import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  Bot,
  CalendarClock,
  ChevronRight,
  FileText,
  Flame,
  Plus,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Wallet,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';
import { api, type BootstrapResponse } from '../services/api';
import { aiClient, type AiBriefResponse } from '../services/aiClient';
import { calculateTaxEstimate } from '../lib/taxEngine';
import { todayIST, getISTParts, safeUrl } from '../lib/format';
import type {
  DeductionBreakdown,
  IncomeBreakdown,
  FinancialYear,
  TaxComparisonResult,
} from '../types';
import { AmountText } from './ui/AmountText';
import { SkeletonCard } from './ui/Skeleton';
import { EmptyState } from './ui/EmptyState';

interface HealthScoreData {
  safeToSpend: {
    amount: number;
    status: 'healthy' | 'tight' | 'deficit';
    breakdown: Array<{ label: string; value: number }>;
    inputs: Record<string, number>;
  };
  emergencyRunway: {
    months: number;
    targetMonths: number;
    shortfall: number;
    pct: number;
    liquidCash: number;
    monthlyEssentialSpend: number;
    incomeType: string;
  };
  healthScore: {
    total: number;
    pillars: Array<{ id: string; label: string; score: number; max: number; action: string }>;
  };
  metrics: Record<string, number | boolean>;
  concentration?: {
    warnings: string[];
  };
  isSampleSeeded?: boolean;
}

const EMPTY_INCOME: IncomeBreakdown = {
  salary: 0,
  business: 0,
  capitalGains: { stcg: 0, ltcg: 0, stcgDebt: 0, ltcgDebt: 0 },
  houseProperty: 0,
  other: 0,
};

function toIncomeBreakdown(raw: Record<string, any> | undefined): IncomeBreakdown {
  const cg = raw?.capitalGains ?? {};
  return {
    salary: Number(raw?.salary) || 0,
    business: Number(raw?.business) || 0,
    capitalGains: {
      stcg: Number(cg.stcg) || 0,
      ltcg: Number(cg.ltcg) || 0,
      stcgDebt: Number(cg.stcgDebt) || 0,
      ltcgDebt: Number(cg.ltcgDebt) || 0,
    },
    houseProperty: Number(raw?.houseProperty) || 0,
    other: Number(raw?.other) || 0,
  };
}

function MetricCard({
  label,
  value,
  sub,
  icon,
  className = '',
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-3xl border border-surface-3 bg-surface-1 p-4 sm:p-5 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-text-muted">{label}</p>
        {icon && <span className="text-primary">{icon}</span>}
      </div>
      <div className="mt-2 text-2xl font-bold text-text-main tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-xs text-text-muted">{sub}</div>}
    </div>
  );
}

function ProgressRing({
  pct,
  label,
  value,
  tone = 'primary',
}: {
  pct: number;
  label: string;
  value: React.ReactNode;
  tone?: 'primary' | 'success' | 'warning' | 'error';
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const dash = (clamped / 100) * circumference;
  const colorClass =
    tone === 'success'
      ? 'text-success'
      : tone === 'warning'
        ? 'text-warning'
        : tone === 'error'
          ? 'text-error'
          : 'text-primary';

  return (
    <div className="flex flex-col items-center">
      <div className="relative h-28 w-28">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="var(--surface-3)"
            strokeWidth="9"
          />
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference - dash}`}
            className={`${colorClass} transition-all duration-700`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
          <div className="text-sm font-bold text-text-main tabular-nums">{value}</div>
        </div>
      </div>
      <p className="mt-2 text-xs font-medium text-text-muted text-center">{label}</p>
    </div>
  );
}

const Dashboard: React.FC = () => {
  const { profile, refreshProfile } = useAuth();
  const { toast, confirm: confirmAction } = useDialog();

  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
  const [health, setHealth] = useState<HealthScoreData | null>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [brief, setBrief] = useState<AiBriefResponse | null>(null);
  const [briefLoading, setBriefLoading] = useState(true);
  const [taxResult, setTaxResult] = useState<TaxComparisonResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [range, setRange] = useState<'6M' | '1Y'>('6M');
  const [clearingSample, setClearingSample] = useState(false);
  const [sampleDismissed, setSampleDismissed] = useState(() => {
    try {
      return localStorage.getItem('rupeewise_sample_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [boot, healthRes, txList] = await Promise.all([
        api.bootstrap.get(),
        api.healthScore.get().catch(() => null),
        api.transactions.getAll({ limit: 200 }).catch(() => []),
      ]);
      setBootstrap(boot);
      if (healthRes) setHealth(healthRes as unknown as HealthScoreData);
      setTransactions(txList);

      const fy = (boot.profile?.defaultFy as FinancialYear) || '2026-27';
      let income = EMPTY_INCOME;
      let deductions: Partial<DeductionBreakdown> = {};
      try {
        const rec = await api.tax.records.list(fy);
        if (rec.record) {
          income = toIncomeBreakdown(rec.record.income);
          deductions = (rec.record.deductions ?? {}) as Partial<DeductionBreakdown>;
        }
      } catch {
        // no saved record yet
      }
      const salaryAnnual = Number(boot.profile?.monthlyIncome || 0) * 12;
      if (salaryAnnual > 0 && income.salary === 0 && income.other === 0) {
        income = { ...income, salary: salaryAnnual };
      }
      setTaxResult(calculateTaxEstimate(income, deductions, fy));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    let active = true;
    (async () => {
      setBriefLoading(true);
      try {
        const res = await aiClient.brief();
        if (active) setBrief(res);
      } catch {
        if (active) setBrief(null);
      } finally {
        if (active) setBriefLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const isSampleSeeded = Boolean(
    health?.isSampleSeeded ?? bootstrap?.summary?.isSampleSeeded ?? profile?.isSampleSeeded
  );

  const handleClearSample = async () => {
    const confirmed = await confirmAction({
      title: 'Clear sample data?',
      message: 'This removes only the demo rows marked as sample data. Your own records stay intact.',
      confirmLabel: 'Clear sample data',
      destructive: true,
    });
    if (!confirmed) return;
    setClearingSample(true);
    try {
      await api.sampleData.clear();
      await refreshProfile();
      await loadAll();
      toast('Sample data cleared.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not clear sample data.', 'error');
    } finally {
      setClearingSample(false);
    }
  };

  const dismissSampleBanner = () => {
    setSampleDismissed(true);
    try {
      localStorage.setItem('rupeewise_sample_banner_dismissed', '1');
    } catch {
      // ignore
    }
  };

  const now = getISTParts();
  const today = todayIST();

  const monthly = useMemo(() => {
    const map = new Map<string, { income: number; expense: number }>();
    for (const tx of transactions) {
      const date = String(tx.date ?? '').slice(0, 10);
      if (!date) continue;
      const key = date.slice(0, 7); // YYYY-MM — year-safe
      const entry = map.get(key) ?? { income: 0, expense: 0 };
      const amount = Number(tx.amount) || 0;
      if (tx.type === 'credit') entry.income += amount;
      else entry.expense += amount;
      map.set(key, entry);
    }

    const currentKey = `${now.year}-${String(now.month).padStart(2, '0')}`;
    const prevDate = new Date(Date.UTC(now.year, now.month - 2, 1));
    const prevKey = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`;

    const mtd = map.get(currentKey) ?? { income: 0, expense: 0 };
    const prev = map.get(prevKey) ?? { income: 0, expense: 0 };

    const monthsCount = range === '6M' ? 6 : 12;
    const series: Array<{ key: string; label: string; income: number; expense: number }> = [];
    for (let i = monthsCount - 1; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.year, now.month - 1 - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const value = map.get(key) ?? { income: 0, expense: 0 };
      const label = d.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' });
      series.push({ key, label, ...value });
    }
    return { mtd, prev, series };
  }, [transactions, now.year, now.month, range]);

  const recentTransactions = bootstrap?.recentTransactions?.length
    ? bootstrap.recentTransactions.slice(0, 5)
    : transactions.slice(0, 5);

  const netWorth = bootstrap?.summary?.estimatedNetWorth ?? bootstrap?.summary?.netWorth ?? 0;
  const cashBalance = health?.metrics?.liquidCash ?? bootstrap?.summary?.cashBalance ?? 0;
  const investedValue = health?.metrics?.portfolioValue ?? bootstrap?.summary?.investedValue ?? 0;
  const liabilities = health?.metrics?.liabilities ?? bootstrap?.summary?.liabilities ?? 0;

  const safeAmount = health?.safeToSpend?.amount ?? 0;
  const safeStatus = health?.safeToSpend?.status ?? 'tight';
  const runwayMonths = health?.emergencyRunway?.months ?? 0;
  const runwayPct = health?.emergencyRunway?.pct ?? 0;
  const healthTotal = health?.healthScore?.total ?? 0;
  const pillars = health?.healthScore?.pillars ?? [];

  const maxCashflow = Math.max(
    1,
    ...monthly.series.map((m) => Math.max(m.income, m.expense))
  );

  const quickActions = [
    { label: 'Add expense', to: '/expenses?quick=1', icon: Plus },
    { label: 'Log paper trade', to: '/paper-trading', icon: TrendingUp },
    { label: 'Tax check', to: '/tax', icon: FileText },
    { label: 'Ask coach', to: '/coach', icon: Bot },
  ];

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonCard />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
        <SkeletonCard />
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        icon={<RefreshCw size={20} />}
        title="Couldn't load your dashboard"
        description={error}
        action={
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadAll();
            }}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
          >
            Try again
          </button>
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      {isSampleSeeded && !sampleDismissed && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/10 px-4 py-3">
          <div className="flex items-center gap-2 text-sm text-text-main">
            <Sparkles size={16} className="text-primary" />
            <span>
              <strong>Viewing sample data</strong> — a demo Indian salary profile to explore the app.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClearSample}
              disabled={clearingSample}
              className="rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground disabled:opacity-50"
            >
              {clearingSample ? 'Clearing…' : 'Clear sample data'}
            </button>
            <button
              type="button"
              onClick={dismissSampleBanner}
              className="rounded-xl border border-surface-3 px-3 py-1.5 text-xs font-medium text-text-secondary"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Hero */}
      <section className="rounded-3xl border border-surface-3 bg-surface-1 p-5 sm:p-6 relative overflow-hidden">
        <div className="pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-text-muted">
              Net worth · {now.day} {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][now.month - 1]} {now.year}
            </p>
            <h1 className="mt-2 text-3xl sm:text-4xl font-black tracking-tight tabular-nums">
              <AmountText value={netWorth} />
            </h1>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-text-secondary">
              <span>
                Cash{' '}
                <span className="font-semibold text-text-main">
                  <AmountText value={cashBalance} compact />
                </span>
              </span>
              <span>
                Invested{' '}
                <span className="font-semibold text-text-main">
                  <AmountText value={investedValue} compact />
                </span>
              </span>
              {liabilities > 0 && (
                <span>
                  Liabilities{' '}
                  <span className="font-semibold text-text-main">
                    <AmountText value={liabilities} compact />
                  </span>
                </span>
              )}
            </div>
          </div>
          <div className="rounded-2xl border border-surface-3 bg-surface-2 px-4 py-3 text-right">
            <p className="text-[11px] font-medium text-text-muted">Health score</p>
            <p className="text-2xl font-black text-primary tabular-nums">{healthTotal}<span className="text-sm text-text-muted">/100</span></p>
          </div>
        </div>

        {/* Quick actions */}
        <div className="relative mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {quickActions.map((action) => (
            <Link
              key={action.label}
              to={action.to}
              className="flex items-center justify-center gap-2 rounded-2xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-xs font-semibold text-text-main hover:border-primary/40 hover:text-primary transition-colors"
            >
              <action.icon size={15} />
              {action.label}
            </Link>
          ))}
        </div>
      </section>

      {/* Safe-to-Spend, Runway, Health pillars */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-text-main">Safe to Spend</h2>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                safeStatus === 'healthy'
                  ? 'bg-success/10 text-success'
                  : safeStatus === 'tight'
                    ? 'bg-warning/10 text-warning'
                    : 'bg-error/10 text-error'
              }`}
            >
              {safeStatus}
            </span>
          </div>
          <div className="mt-4 flex items-center gap-4">
            <ProgressRing
              pct={Math.max(0, Math.min(100, (safeAmount / Math.max(1, cashBalance || 1)) * 100))}
              label="of your liquid cash"
              value={<AmountText value={safeAmount} compact />}
              tone={safeStatus === 'healthy' ? 'success' : safeStatus === 'tight' ? 'warning' : 'error'}
            />
            <div className="flex-1 space-y-1.5">
              {(health?.safeToSpend?.breakdown ?? []).slice(0, 4).map((item, index) => (
                <div key={`${item.label}-${index}`} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-text-muted truncate">{item.label}</span>
                  <span className="font-semibold text-text-secondary tabular-nums">
                    <AmountText value={item.value} compact />
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-text-main">Emergency Runway</h2>
            <ShieldCheck size={16} className="text-success" />
          </div>
          <div className="mt-4 flex items-center gap-4">
            <ProgressRing
              pct={runwayPct}
              label={`target ${health?.emergencyRunway?.targetMonths ?? 6} months`}
              value={`${runwayMonths.toFixed(1)}m`}
              tone={runwayPct >= 100 ? 'success' : runwayPct >= 50 ? 'warning' : 'error'}
            />
            <div className="flex-1 text-xs text-text-secondary space-y-1.5">
              <p>
                Liquid cash{' '}
                <span className="font-semibold text-text-main">
                  <AmountText value={health?.emergencyRunway?.liquidCash ?? cashBalance} compact />
                </span>
              </p>
              <p>
                Essential spend{' '}
                <span className="font-semibold text-text-main">
                  <AmountText value={health?.emergencyRunway?.monthlyEssentialSpend ?? 0} compact />
                </span>
                /mo
              </p>
              {(health?.emergencyRunway?.shortfall ?? 0) > 0 && (
                <p className="text-warning">
                  Shortfall{' '}
                  <AmountText value={health?.emergencyRunway?.shortfall ?? 0} compact />
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-text-main">Financial Health</h2>
            <span className="text-xs text-text-muted">{pillars.length} pillars</span>
          </div>
          <div className="mt-3 space-y-2.5">
            {pillars.length === 0 && (
              <p className="text-xs text-text-muted">Add accounts and budgets to compute health.</p>
            )}
            {pillars.map((pillar) => (
              <div key={pillar.id}>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-text-secondary">{pillar.label}</span>
                  <span className="font-semibold text-text-main tabular-nums">
                    {pillar.score}/{pillar.max}
                  </span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-surface-3 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${Math.max(0, Math.min(100, (pillar.score / Math.max(1, pillar.max)) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Brief + Tax pulse */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-3xl border border-surface-3 bg-surface-1 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-text-main flex items-center gap-2">
              <Bot size={16} className="text-primary" /> Morning brief
            </h2>
            {brief && (
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-text-muted">
                {brief.aiBadge}
              </span>
            )}
          </div>
          {briefLoading ? (
            <div className="mt-3 space-y-2">
              <div className="skeleton h-4 w-2/3" />
              <div className="skeleton h-3 w-full" />
              <div className="skeleton h-3 w-4/5" />
            </div>
          ) : brief ? (
            <div className="mt-3">
              <p className="text-base font-semibold text-text-main">{brief.headline}</p>
              <p className="mt-1.5 text-sm text-text-secondary leading-relaxed">{brief.summary}</p>
              {Array.isArray(brief.actionItems) && brief.actionItems.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {brief.actionItems.slice(0, 3).map((item, index) => {
                    const text = typeof item === 'string' ? item : item.title;
                    return (
                      <li key={index} className="flex items-start gap-2 text-xs text-text-secondary">
                        <Zap size={13} className="mt-0.5 shrink-0 text-primary" />
                        <span>{text}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {Array.isArray(brief.news) && brief.news.length > 0 && (
                <div className="mt-3 pt-3 border-t border-surface-3 flex flex-wrap gap-2">
                  {brief.news.slice(0, 3).map((item, idx) => {
                    const href = safeUrl(item.link ?? item.url ?? '');
                    const label = `${item.source ? `${item.source}: ` : ''}${item.title}`;
                    return href ? (
                      <a
                        key={`${idx}-${href}`}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-text-muted hover:text-primary truncate max-w-[240px] hover:underline"
                      >
                        {label}
                      </a>
                    ) : (
                      <Link
                        key={`${idx}-${item.title}`}
                        to="/stocks"
                        className="text-[11px] text-text-muted hover:text-primary truncate max-w-[240px]"
                      >
                        {label}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <p className="mt-3 text-xs text-text-muted">
              Brief unavailable right now. Check back after market hours or configure the server AI key.
            </p>
          )}
        </div>

        <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-text-main">FY {taxResult?.fy ?? profile?.defaultFy ?? '2026-27'} Tax Pulse</h2>
            <FileText size={16} className="text-primary" />
          </div>
          {taxResult ? (
            <>
              <p className="mt-3 text-2xl font-bold tabular-nums">
                <AmountText value={taxResult.totalTax} compact />
              </p>
              <p className="mt-1 text-xs text-text-muted">
                Estimated annual tax · {taxResult.recommended} regime ·{' '}
                <span className="text-text-secondary">
                  <AmountText value={taxResult.monthlyTds} compact />/mo TDS
                </span>
              </p>
              <p className="mt-2 text-[11px] text-success">
                Switching to {taxResult.recommended} saves{' '}
                <AmountText value={taxResult.savings} compact /> vs the other regime.
              </p>
              <Link
                to="/tax"
                className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-primary"
              >
                Open Tax Advisor <ChevronRight size={14} />
              </Link>
            </>
          ) : (
            <p className="mt-3 text-xs text-text-muted">
              Add your income in the Tax Advisor to see an estimate.
            </p>
          )}
        </div>
      </section>

      {/* Monthly cashflow */}
      <section className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-text-main">Monthly Cashflow</h2>
            <p className="text-xs text-text-muted">
              This month: income{' '}
              <span className="font-semibold text-success">
                <AmountText value={monthly.mtd.income} compact />
              </span>{' '}
              · spent{' '}
              <span className="font-semibold text-text-main">
                <AmountText value={monthly.mtd.expense} compact />
              </span>
              {monthly.prev.expense > 0 && (
                <>
                  {' '}· last month{' '}
                  <span className="font-semibold text-text-secondary">
                    <AmountText value={monthly.prev.expense} compact />
                  </span>
                </>
              )}
            </p>
          </div>
          <div className="flex rounded-xl border border-surface-3 bg-surface-2 p-1">
            {(['6M', '1Y'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setRange(option)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                  range === option ? 'bg-primary text-primary-foreground' : 'text-text-muted'
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        {monthly.series.every((m) => m.income === 0 && m.expense === 0) ? (
          <p className="mt-5 text-xs text-text-muted">
            No transactions yet. Add an expense or import a bank statement in the Money Hub.
          </p>
        ) : (
          <div className="mt-5">
            <div className="flex items-end gap-3 h-40">
              {monthly.series.map((m) => (
                <div key={m.key} className="flex-1 flex flex-col justify-end gap-1 min-w-0">
                  <div className="flex items-end justify-center gap-1 h-full">
                    <div
                      className="w-1/2 max-w-[14px] rounded-t bg-success/70"
                      style={{ height: `${(m.income / maxCashflow) * 100}%`, minHeight: m.income > 0 ? '3px' : '0px' }}
                      title={`Income ${m.label} ${m.key}: ${m.income}`}
                    />
                    <div
                      className="w-1/2 max-w-[14px] rounded-t bg-primary"
                      style={{ height: `${(m.expense / maxCashflow) * 100}%`, minHeight: m.expense > 0 ? '3px' : '0px' }}
                      title={`Spent ${m.label} ${m.key}: ${m.expense}`}
                    />
                  </div>
                  <span className="text-[10px] text-text-muted text-center truncate">{m.label}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-4 text-[11px] text-text-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-success/70" /> Income
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-primary" /> Spending
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Goals strip + recent transactions */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-text-main">Top Goals</h2>
            <Link to="/goals" className="text-xs font-semibold text-primary flex items-center gap-1">
              View all <ChevronRight size={13} />
            </Link>
          </div>
          {(bootstrap?.goals ?? []).length === 0 ? (
            <EmptyState
              className="mt-3"
              icon={<Target size={18} />}
              title="No goals yet"
              description="Create a goal from the Goals tab to track progress."
            />
          ) : (
            <div className="mt-3 space-y-3">
              {(bootstrap?.goals ?? []).slice(0, 3).map((goal: any) => {
                const pct =
                  goal.targetAmount > 0
                    ? Math.min(100, (Number(goal.currentAmount) / Number(goal.targetAmount)) * 100)
                    : 0;
                return (
                  <div key={goal.id}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-text-main">{goal.name}</span>
                      <span className="text-text-muted tabular-nums">
                        <AmountText value={goal.currentAmount} compact /> /{' '}
                        <AmountText value={goal.targetAmount} compact />
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 rounded-full bg-surface-3 overflow-hidden">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-text-main">Recent Transactions</h2>
            <Link to="/expenses" className="text-xs font-semibold text-primary flex items-center gap-1">
              Money Hub <ChevronRight size={13} />
            </Link>
          </div>
          {recentTransactions.length === 0 ? (
            <EmptyState
              className="mt-3"
              icon={<ReceiptText size={18} />}
              title="No transactions yet"
              description="Quick-add an expense or paste a bank SMS in the Money Hub."
            />
          ) : (
            <ul className="mt-3 divide-y divide-surface-3">
              {recentTransactions.map((tx: any) => (
                <li key={tx.id ?? `${tx.date}-${tx.merchant}`} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                        tx.type === 'credit' ? 'bg-success/10 text-success' : 'bg-surface-2 text-text-secondary'
                      }`}
                    >
                      {tx.type === 'credit' ? <ArrowDownRight size={15} /> : <ArrowUpRight size={15} />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-text-main truncate">{tx.merchant}</p>
                      <p className="text-[11px] text-text-muted truncate">
                        {tx.category} · {String(tx.date).slice(0, 10)}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-sm font-semibold tabular-nums shrink-0 ${
                      tx.type === 'credit' ? 'text-success' : 'text-text-main'
                    }`}
                  >
                    {tx.type === 'credit' ? '+' : '-'}
                    <AmountText value={Number(tx.amount) || 0} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {health?.concentration?.warnings && health.concentration.warnings.length > 0 && (
        <section className="rounded-3xl border border-warning/30 bg-warning/5 p-5">
          <h2 className="text-sm font-bold text-warning flex items-center gap-2">
            <Flame size={16} /> Portfolio concentration watch
          </h2>
          <ul className="mt-2 space-y-1 text-xs text-text-secondary">
            {health.concentration.warnings.map((warning, index) => (
              <li key={index}>• {warning}</li>
            ))}
          </ul>
          <Link to="/portfolio" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary">
            Review portfolio <ChevronRight size={13} />
          </Link>
        </section>
      )}
    </div>
  );
};

export default Dashboard;
