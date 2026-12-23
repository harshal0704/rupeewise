import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Bot,
  Calendar,
  ChevronRight,
  CreditCard,
  FileText,
  Flame,
  GraduationCap,
  IndianRupee,
  LineChart,
  PieChart as PieChartIcon,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';
import { api, type BootstrapResponse } from '../services/api';
import { aiClient, type AiBriefResponse } from '../services/aiClient';
import { calculateTaxEstimate } from '../lib/taxEngine';
import { getISTParts, safeUrl } from '../lib/format';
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

const COLORS = [
  'var(--primary)',
  'var(--secondary)',
  'var(--info)',
  'var(--warning)',
  'var(--error)',
  'var(--accent)',
];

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

/* ─── Quick Action ─────────────────────────────────────────────── */
const QuickAction: React.FC<{
  to: string;
  icon: React.ReactNode;
  label: string;
  color: string;
}> = ({ to, icon, label, color }) => (
  <Link
    to={to}
    className="glass-panel card-hover-lift group flex min-w-[100px] cursor-pointer flex-col items-center gap-2 rounded-2xl border border-transparent p-4 hover:border-surface-3"
  >
    <div
      className={`flex h-11 w-11 items-center justify-center rounded-xl transition-transform group-hover:scale-110 ${color}`}
    >
      {icon}
    </div>
    <span className="whitespace-nowrap text-xs font-semibold text-text-secondary transition-colors group-hover:text-text-main">
      {label}
    </span>
  </Link>
);

/* ─── Progress Ring ────────────────────────────────────────────── */
const ProgressRing: React.FC<{
  progress: number;
  size?: number;
  stroke?: number;
  value: React.ReactNode;
  label?: string;
}> = ({ progress, size = 88, stroke = 7, value, label }) => {
  const clamped = Math.max(0, Math.min(100, progress));
  const radius = (size - stroke) / 2;
  const circumference = radius * 2 * Math.PI;
  const offset = circumference - (clamped / 100) * circumference;
  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--surface-3)"
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="url(#progressGradient)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="progress-ring-circle"
          />
          <defs>
            <linearGradient id="progressGradient" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--primary)" />
              <stop offset="100%" stopColor="var(--secondary)" />
            </linearGradient>
          </defs>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          {value}
        </div>
      </div>
      {label && <p className="mt-1.5 text-[11px] font-medium text-text-muted">{label}</p>}
    </div>
  );
};

/* ─── Lightweight SVG Area Chart ───────────────────────────────── */
interface SeriesPoint {
  key: string;
  label: string;
  value: number;
}

function smoothLinePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

const NetWorthChart: React.FC<{ series: SeriesPoint[] }> = ({ series }) => {
  const width = 640;
  const height = 220;
  const pad = { top: 16, right: 16, bottom: 30, left: 10 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const values = series.map((p) => p.value);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const span = rawMax - rawMin;
  const padValue = span > 0 ? span * 0.12 : Math.max(Math.abs(rawMax) * 0.05, 1);
  const min = rawMin - padValue;
  const max = rawMax + padValue;

  const points = series.map((point, index) => {
    const x =
      series.length === 1
        ? pad.left + innerW / 2
        : pad.left + (index / (series.length - 1)) * innerW;
    const y = pad.top + (1 - (point.value - min) / (max - min)) * innerH;
    return { x, y };
  });

  const linePath = smoothLinePath(points);
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${pad.top + innerH} L ${points[0].x} ${pad.top + innerH} Z`
      : '';
  const lastPoint = points[points.length - 1];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-56 w-full sm:h-60"
      role="img"
      aria-label="Net worth growth chart"
    >
      <defs>
        <linearGradient id="netWorthFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.32} />
          <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
        </linearGradient>
      </defs>

      {[0.25, 0.5, 0.75].map((fraction) => {
        const y = pad.top + innerH * fraction;
        return (
          <line
            key={fraction}
            x1={pad.left}
            x2={width - pad.right}
            y1={y}
            y2={y}
            stroke="var(--surface-3)"
            strokeDasharray="4 6"
            opacity={0.55}
          />
        );
      })}

      {areaPath && <path d={areaPath} fill="url(#netWorthFill)" />}
      {linePath && (
        <path
          d={linePath}
          fill="none"
          stroke="var(--primary)"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {points.map((point, index) => (
        <g key={series[index].key}>
          <circle cx={point.x} cy={point.y} r={3.5} fill="var(--surface-1)" stroke="var(--primary)" strokeWidth={2} />
          <text
            x={point.x}
            y={height - 8}
            textAnchor="middle"
            fontSize="11"
            fontWeight="600"
            fill="var(--text-muted)"
          >
            {series[index].label}
          </text>
        </g>
      ))}

      {lastPoint && (
        <circle cx={lastPoint.x} cy={lastPoint.y} r={6} fill="var(--primary)" opacity={0.25} />
      )}
    </svg>
  );
};

/* ─── Spending Donut ───────────────────────────────────────────── */
const SpendingDonut: React.FC<{
  data: Array<{ name: string; value: number }>;
  total: number;
}> = ({ data, total }) => {
  const size = 184;
  const stroke = 20;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;
  return (
    <div className="relative mx-auto h-48 w-48">
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--surface-3)"
          strokeWidth={stroke}
        />
        {data.slice(0, 6).map((entry, index) => {
          const fraction = total > 0 ? entry.value / total : 0;
          const dash = Math.max(0, fraction * circumference - 2);
          const offset = -cumulative * circumference;
          cumulative += fraction;
          return (
            <circle
              key={entry.name}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={COLORS[index % COLORS.length]}
              strokeWidth={stroke}
              strokeDasharray={`${dash} ${circumference}`}
              strokeDashoffset={offset}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[10px] font-bold uppercase tracking-widest text-text-muted">Spent</span>
        <span className="mt-0.5 text-xl font-extrabold text-text-main tabular-nums">
          <AmountText value={total} compact />
        </span>
      </div>
    </div>
  );
};

const getGreeting = (hour: number): string => {
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
};

const Dashboard: React.FC = () => {
  const { user, profile, refreshProfile } = useAuth();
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
      const fy = (profile?.defaultFy as FinancialYear) || '2026-27';
      const [boot, txList, taxRecordRes] = await Promise.all([
        api.bootstrap.get(),
        api.transactions.getAll({ limit: 200 }).catch(() => []),
        api.tax.records.list(fy).catch(() => ({ record: null })),
      ]);
      setBootstrap(boot);
      setTransactions(txList);

      // Health score may fetch live quotes/NAVs; load it in the background so it
      // never blocks the dashboard's first paint.
      void api.healthScore
        .get()
        .then((res) => setHealth(res as unknown as HealthScoreData))
        .catch(() => undefined);

      let income = EMPTY_INCOME;
      let deductions: Partial<DeductionBreakdown> = {};
      const rec = taxRecordRes as { record?: any } | null;
      if (rec?.record) {
        income = toIncomeBreakdown(rec.record.income);
        deductions = (rec.record.deductions ?? {}) as Partial<DeductionBreakdown>;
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
  }, [profile?.defaultFy]);

  const loadBrief = useCallback(async () => {
    setBriefLoading(true);
    try {
      const res = await aiClient.brief();
      setBrief(res);
    } catch {
      setBrief(null);
    } finally {
      setBriefLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    void loadBrief();
  }, [loadBrief]);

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

  const monthly = useMemo(() => {
    const map = new Map<string, { income: number; expense: number }>();
    for (const tx of transactions) {
      const date = String(tx.date ?? '').slice(0, 10);
      if (!date) continue;
      const key = date.slice(0, 7);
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
    return { mtd, prev, series, map };
  }, [transactions, now.year, now.month, range]);

  const netWorth = bootstrap?.summary?.estimatedNetWorth ?? bootstrap?.summary?.netWorth ?? 0;
  const cashBalance = health?.metrics?.liquidCash ?? bootstrap?.summary?.cashBalance ?? 0;
  const investedValue = health?.metrics?.portfolioValue ?? bootstrap?.summary?.investedValue ?? 0;
  const liabilities = health?.metrics?.liabilities ?? bootstrap?.summary?.liabilities ?? 0;

  const monthChange = useMemo(() => {
    const thisNet = monthly.mtd.income - monthly.mtd.expense;
    const lastNet = monthly.prev.income - monthly.prev.expense;
    if (transactions.length === 0) return null;
    if (lastNet === 0) return thisNet > 0 ? 100 : 0;
    return Math.round(((thisNet - lastNet) / Math.abs(lastNet)) * 100);
  }, [monthly.mtd, monthly.prev, transactions.length]);

  const netWorthSeries = useMemo<SeriesPoint[]>(() => {
    const monthsCount = range === '6M' ? 6 : 12;
    const delta = monthly.map;
    const series: SeriesPoint[] = [];
    let running = 0;
    for (let i = monthsCount - 1; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.year, now.month - 1 - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const entry = delta.get(key);
      running += (entry?.income ?? 0) - (entry?.expense ?? 0);
      const label = d.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' });
      series.push({ key, label, value: running });
    }
    // Anchor the cumulative cash-flow curve so it ends at the live net worth.
    const totalDelta = series[series.length - 1]?.value ?? 0;
    const base = netWorth - totalDelta;
    return series.map((point) => ({ ...point, value: base + point.value }));
  }, [monthly.map, range, now.year, now.month, netWorth]);

  const categoryData = useMemo(
    () =>
      transactions
        .filter((t) => t.type === 'debit')
        .reduce((acc: Array<{ name: string; value: number }>, tx: any) => {
          const name = String(tx.category || 'Other');
          const amount = Number(tx.amount) || 0;
          const existing = acc.find((a) => a.name === name);
          if (existing) existing.value += amount;
          else acc.push({ name, value: amount });
          return acc;
        }, [])
        .sort((a, b) => b.value - a.value),
    [transactions]
  );

  const totalSpent = monthly.mtd.expense;
  const totalIncome = monthly.mtd.income;
  const savingsRate =
    totalIncome > 0 ? Math.round(((totalIncome - totalSpent) / totalIncome) * 100) : 0;

  const recentTransactions = bootstrap?.recentTransactions?.length
    ? bootstrap.recentTransactions.slice(0, 5)
    : transactions.slice(0, 5);

  const topGoals = useMemo(
    () =>
      [...(bootstrap?.goals ?? [])]
        .sort(
          (a: any, b: any) =>
            Number(b.targetAmount ?? b.target_amount ?? 0) -
            Number(a.targetAmount ?? a.target_amount ?? 0)
        )
        .slice(0, 3),
    [bootstrap]
  );

  const safeAmount = health?.safeToSpend?.amount ?? 0;
  const safeStatus = health?.safeToSpend?.status ?? 'tight';
  const runwayMonths = health?.emergencyRunway?.months ?? 0;
  const runwayPct = health?.emergencyRunway?.pct ?? 0;
  const healthTotal = health?.healthScore?.total ?? 0;
  const pillars = health?.healthScore?.pillars ?? [];

  const displayName =
    String(profile?.fullName || user?.name || user?.email?.split('@')[0] || 'Friend').split(/\s+/)[0] ||
    'Friend';
  const greeting = getGreeting(now.hour);
  const formattedDate = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonCard className="h-48" />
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
    <div className="space-y-6 pb-8">
      {isSampleSeeded && !sampleDismissed && (
        <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border-primary/30 bg-primary/10 px-4 py-3">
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

      {/* ═══ WELCOME BANNER — "The Pulse" ═══ */}
      <div className="glass-panel animate-fade-in-up relative overflow-hidden rounded-3xl border-surface-3 p-6 shadow-2xl md:p-10">
        <div className="pointer-events-none absolute -mr-20 -mt-20 right-0 top-0 h-80 w-80 rounded-full bg-primary-glow blur-[80px]" />
        <div className="pointer-events-none absolute -mb-16 -ml-16 bottom-0 left-0 h-64 w-64 rounded-full bg-secondary/10 blur-[60px]" />

        <div className="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div>
            <div className="mb-3 flex items-center gap-2 text-sm text-text-secondary">
              <Calendar size={14} className="text-primary" />
              <span className="text-[11px] font-semibold uppercase tracking-wider">
                {formattedDate}
              </span>
            </div>
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-text-main sm:text-4xl md:text-5xl">
              {greeting},{' '}
              <span className="text-primary drop-shadow-[0_0_15px_var(--primary-glow)]">
                {displayName}
              </span>
            </h1>
            <p className="mt-2 text-base font-medium text-text-muted md:text-lg">
              Your financial command center is ready.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <Link
                to="/expenses?quick=1"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground shadow-lg shadow-primary/20"
              >
                <Plus size={16} /> Add Transaction
              </Link>
              <Link
                to="/stocks"
                className="inline-flex items-center gap-2 rounded-xl border border-surface-3 bg-surface-2/60 px-4 py-2.5 text-sm font-semibold text-text-secondary transition-colors hover:border-primary/40 hover:text-text-main"
              >
                <LineChart size={16} /> Markets
              </Link>
            </div>
          </div>

          <div className="glass-panel group relative min-w-[220px] overflow-hidden rounded-3xl border-surface-2 bg-surface-1/50 px-8 py-6 shadow-inner">
            <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
            <div className="relative z-10 text-center md:text-right">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-widest text-text-muted">
                Net Worth
              </p>
              <p className="stat-counter text-4xl font-extrabold text-text-main drop-shadow-sm">
                <AmountText value={netWorth} />
              </p>
              <div className="mt-2 flex items-center justify-center gap-1.5 md:justify-end">
                {monthChange !== null ? (
                  <>
                    <TrendingUp
                      size={14}
                      className={monthChange >= 0 ? 'text-success' : 'text-error'}
                    />
                    <span
                      className={`text-sm font-bold ${
                        monthChange >= 0 ? 'text-success' : 'text-error'
                      }`}
                    >
                      {monthChange >= 0 ? '+' : ''}
                      {monthChange}% this month
                    </span>
                  </>
                ) : (
                  <span className="text-xs text-text-muted">Add transactions to track</span>
                )}
              </div>
              <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 border-t border-surface-3/60 pt-3 text-[11px] text-text-muted md:justify-end">
                <span>
                  Cash{' '}
                  <span className="font-semibold text-text-secondary">
                    <AmountText value={cashBalance} compact />
                  </span>
                </span>
                <span>
                  Invested{' '}
                  <span className="font-semibold text-text-secondary">
                    <AmountText value={investedValue} compact />
                  </span>
                </span>
                {liabilities > 0 && (
                  <span>
                    Debt{' '}
                    <span className="font-semibold text-text-secondary">
                      <AmountText value={liabilities} compact />
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ═══ QUICK ACTIONS ═══ */}
      <div
        className="animate-fade-in-up flex gap-4 overflow-x-auto pb-2"
        style={{ animationDelay: '100ms', scrollbarWidth: 'none' }}
      >
        <QuickAction
          to="/expenses?quick=1"
          icon={<Plus size={22} className="text-primary" />}
          label="Add Transaction"
          color="bg-primary/10"
        />
        <QuickAction
          to="/stocks"
          icon={<LineChart size={22} className="text-secondary" />}
          label="Check Markets"
          color="bg-secondary/10"
        />
        <QuickAction
          to="/goals"
          icon={<Target size={22} className="text-accent" />}
          label="Set Goal"
          color="bg-accent/10"
        />
        <QuickAction
          to="/learn"
          icon={<GraduationCap size={22} className="text-primary" />}
          label="AI Academy"
          color="bg-primary/10"
        />
        <QuickAction
          to="/coach"
          icon={<Bot size={22} className="text-primary" />}
          label="Ask Coach"
          color="bg-primary/10"
        />
      </div>

      {/* ═══ TAX PULSE WIDGET ═══ */}
      {taxResult && (taxResult.grossIncome > 0 || taxResult.totalTax > 0) && (
        <Link to="/tax" className="animate-fade-in-up block" style={{ animationDelay: '150ms' }}>
          <div className="glass-panel group cursor-pointer rounded-2xl border border-warning/15 p-5 transition-all hover:border-warning/30">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-warning/20 bg-warning/10">
                  <Shield size={20} className="text-warning" />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted">
                    Estimated Tax · FY {taxResult.fy}
                  </p>
                  <p className="text-xl font-extrabold text-text-main tabular-nums">
                    <AmountText value={taxResult.totalTax} compact />
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right">
                  <span className="rounded-full border border-success/20 bg-success/10 px-2 py-0.5 text-[9px] font-bold text-success">
                    {taxResult.recommended} Regime · {taxResult.effectiveRate}% eff.
                  </span>
                </div>
                <ChevronRight
                  size={16}
                  className="text-text-muted transition-colors group-hover:text-primary"
                />
              </div>
            </div>
          </div>
        </Link>
      )}

      {/* ═══ BENTO GRID ═══ */}
      <div className="bento-grid animate-fade-in-up mt-2" style={{ animationDelay: '200ms' }}>
        {/* Net Worth Chart */}
        <div className="bento-span-2 glass-panel scroll-reveal relative overflow-hidden rounded-3xl border-surface-3 p-6">
          <div className="pointer-events-none absolute -mr-12 -mt-12 right-0 top-0 h-64 w-64 rounded-full bg-primary/10 blur-[60px]" />
          <div className="relative z-10 mb-6 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-extrabold text-text-main">Net Worth Growth</h3>
              <p className="mt-1 flex items-center text-sm font-medium">
                {monthChange !== null ? (
                  <>
                    <TrendingUp
                      size={14}
                      className={`mr-1.5 ${monthChange >= 0 ? 'text-success' : 'text-error'}`}
                    />
                    <span className={monthChange >= 0 ? 'text-success' : 'text-error'}>
                      {monthChange >= 0 ? '+' : ''}
                      {monthChange}% this month
                    </span>
                  </>
                ) : (
                  <span className="text-text-muted">No data yet</span>
                )}
              </p>
            </div>
            <select
              aria-label="Chart range"
              value={range}
              onChange={(event) => setRange(event.target.value as '6M' | '1Y')}
              className="cursor-pointer rounded-xl border border-surface-3 bg-surface-2 px-4 py-2 text-xs font-semibold text-text-secondary shadow-sm outline-none transition-colors focus:border-primary"
            >
              <option value="6M">6 Months</option>
              <option value="1Y">1 Year</option>
            </select>
          </div>
          <div className="relative z-10 w-full">
            {transactions.length > 0 ? (
              <NetWorthChart series={netWorthSeries} />
            ) : (
              <div className="flex h-56 flex-col items-center justify-center text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-2">
                  <LineChart size={32} className="text-text-muted" />
                </div>
                <p className="font-medium text-text-secondary">No transaction data yet</p>
                <Link
                  to="/expenses"
                  className="mt-2 text-sm font-bold text-primary transition-colors hover:opacity-80"
                >
                  Add your first transaction →
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Top Goals */}
        <div
          className="glass-panel scroll-reveal relative flex flex-col overflow-hidden rounded-3xl border-surface-3 p-6"
          style={{ animationDelay: '100ms' }}
        >
          <div className="mb-4 flex items-start justify-between">
            <div className="rounded-2xl bg-secondary/10 p-3 text-secondary shadow-inner">
              <Target size={24} />
            </div>
            <span className="rounded-full bg-secondary/15 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-widest text-secondary">
              Active Goals
            </span>
          </div>
          <div className="flex flex-1 flex-col justify-center space-y-3">
            {topGoals.length > 0 ? (
              topGoals.map((goal: any) => {
                const current = Number(goal.currentAmount ?? goal.current_amount ?? 0);
                const target = Number(goal.targetAmount ?? goal.target_amount ?? 0);
                const progress = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
                const name = String(goal.name ?? goal.title ?? 'Goal');
                return (
                  <div
                    key={goal.id ?? name}
                    className="group rounded-2xl border border-surface-2 bg-surface-1/50 p-4 transition-colors hover:border-surface-3"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="w-2/3 truncate text-sm font-extrabold text-text-main">
                        {name}
                      </h3>
                      <span className="text-xs font-bold text-secondary">{progress}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-3">
                      <div
                        className="h-full rounded-full bg-secondary transition-all duration-1000"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <p className="mt-2 text-[10px] font-medium text-text-secondary">
                      <AmountText value={current} compact />{' '}
                      <span className="text-text-muted">
                        / <AmountText value={target} compact />
                      </span>
                    </p>
                  </div>
                );
              })
            ) : (
              <div className="py-8 text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-surface-3 bg-surface-2 text-text-muted">
                  <Target size={28} />
                </div>
                <p className="mb-3 font-medium text-text-secondary">No active goals</p>
                <Link
                  to="/goals"
                  className="rounded-xl bg-primary/10 px-4 py-2 text-xs font-bold text-primary transition-colors hover:bg-primary/20"
                >
                  Create Goal
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Stats Row */}
        <div className="bento-span-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="glass-panel scroll-reveal group flex items-center justify-between rounded-3xl border-surface-3 p-6 transition-colors hover:border-surface-4">
            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                Monthly Income
              </p>
              <p className="stat-counter text-3xl font-extrabold text-text-main transition-colors group-hover:text-success">
                <AmountText value={totalIncome} />
              </p>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-success/10 text-success shadow-inner transition-transform group-hover:scale-110">
              <ArrowUp size={24} />
            </div>
          </div>
          <div
            className="glass-panel scroll-reveal group flex items-center justify-between rounded-3xl border-surface-3 p-6 transition-colors hover:border-surface-4"
            style={{ animationDelay: '100ms' }}
          >
            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                Monthly Expenses
              </p>
              <p className="stat-counter text-3xl font-extrabold text-text-main transition-colors group-hover:text-error">
                <AmountText value={totalSpent} />
              </p>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-error/10 text-error shadow-inner transition-transform group-hover:scale-110">
              <ArrowDown size={24} />
            </div>
          </div>
          <div
            className="glass-panel scroll-reveal group flex items-center justify-between rounded-3xl border-surface-3 p-6 transition-colors hover:border-surface-4"
            style={{ animationDelay: '200ms' }}
          >
            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                Savings Rate
              </p>
              <p className="stat-counter text-3xl font-extrabold text-text-main transition-colors group-hover:text-primary">
                {savingsRate}%
              </p>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary shadow-inner transition-transform group-hover:scale-110">
              <TrendingUp size={24} />
            </div>
          </div>
        </div>

        {/* AI Daily Insight / Morning Brief */}
        <div className="bento-span-2 glass-panel scroll-reveal group relative overflow-hidden rounded-3xl border-surface-3 p-8 transition-all hover:border-primary/30 hover:shadow-[0_0_30px_var(--primary-soft)]">
          <div className="pointer-events-none absolute -mr-12 -mt-12 right-0 top-0 h-48 w-48 rounded-full bg-primary/10 blur-[60px] transition-colors duration-700 group-hover:bg-primary/20" />
          <div className="relative z-10 mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles size={20} className="animate-pulse text-primary" />
              <h3 className="text-sm font-extrabold uppercase tracking-widest text-text-main">
                Daily Insight
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {brief && (
                <span className="rounded-full border border-surface-3 bg-surface-2 px-2.5 py-1 text-[10px] font-medium text-text-muted">
                  {brief.aiBadge}
                </span>
              )}
              <button
                type="button"
                onClick={() => void loadBrief()}
                disabled={briefLoading}
                aria-label="Refresh daily insight"
                className="rounded-lg border border-surface-3 bg-surface-2 p-1.5 text-text-muted transition-colors hover:text-primary disabled:opacity-50"
              >
                <RefreshCw size={13} className={briefLoading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          <div className="relative z-10">
            {briefLoading ? (
              <div className="space-y-2.5">
                <div className="skeleton h-5 w-2/3" />
                <div className="skeleton h-3.5 w-full" />
                <div className="skeleton h-3.5 w-4/5" />
                <div className="skeleton h-3.5 w-1/2" />
              </div>
            ) : brief ? (
              <>
                <p className="text-lg font-bold leading-snug text-text-main">{brief.headline}</p>
                <p className="mt-2 text-base font-medium leading-relaxed text-text-secondary">
                  {brief.summary}
                </p>
                {Array.isArray(brief.actionItems) && brief.actionItems.length > 0 && (
                  <ul className="mt-4 space-y-2">
                    {brief.actionItems.slice(0, 3).map((item, index) => {
                      const text = typeof item === 'string' ? item : item.title;
                      const detail = typeof item === 'string' ? null : item.detail;
                      return (
                        <li
                          key={index}
                          className="flex items-start gap-2 text-sm text-text-secondary"
                        >
                          <Zap size={14} className="mt-0.5 shrink-0 text-primary" />
                          <span>
                            {text}
                            {detail && (
                              <span className="mt-0.5 block text-xs text-text-muted">{detail}</span>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {Array.isArray(brief.news) && brief.news.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-surface-3 pt-3">
                    {brief.news.slice(0, 3).map((item, idx) => {
                      const href = safeUrl(item.link ?? item.url ?? '');
                      const label = `${item.source ? `${item.source}: ` : ''}${item.title}`;
                      return href ? (
                        <a
                          key={`${idx}-${href}`}
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="max-w-[240px] truncate text-[11px] text-text-muted hover:text-primary hover:underline"
                        >
                          {label}
                        </a>
                      ) : (
                        <Link
                          key={`${idx}-${item.title}`}
                          to="/stocks"
                          className="max-w-[240px] truncate text-[11px] text-text-muted hover:text-primary"
                        >
                          {label}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-text-muted">
                Brief unavailable right now. Check back after market hours or configure the server AI
                key.
              </p>
            )}

            <Link
              to="/coach"
              className="mt-6 inline-flex w-max items-center rounded-xl bg-primary/10 px-4 py-2 text-sm font-bold text-primary transition-transform group-hover:translate-x-2"
            >
              Ask AI Coach <ChevronRight size={16} className="ml-1" />
            </Link>
          </div>
        </div>

        {/* Spending Breakdown */}
        <div
          className="glass-panel scroll-reveal rounded-3xl border-surface-3 p-6"
          style={{ animationDelay: '100ms' }}
        >
          <div className="mb-5 flex items-center justify-between">
            <h3 className="text-lg font-extrabold text-text-main">Spending Analysis</h3>
            {categoryData.length > 0 && (
              <span className="rounded-lg border border-surface-3 bg-surface-2 px-2 py-1 text-[10px] font-bold uppercase tracking-widest text-text-muted">
                {categoryData.length} categories
              </span>
            )}
          </div>

          {categoryData.length > 0 ? (
            <>
              <SpendingDonut data={categoryData} total={categoryData.reduce((sum, c) => sum + c.value, 0)} />
              <div className="mt-4 space-y-2.5">
                {categoryData.slice(0, 5).map((entry, index) => {
                  const total = categoryData.reduce((sum, c) => sum + c.value, 0) || 1;
                  const pct = Math.round((entry.value / total) * 100);
                  return (
                    <div key={entry.name}>
                      <div className="mb-1 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: COLORS[index % COLORS.length] }}
                          />
                          <span className="max-w-[120px] truncate text-xs font-semibold text-text-secondary">
                            {entry.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-text-main">
                            <AmountText value={entry.value} />
                          </span>
                          <span className="w-8 text-right text-[10px] text-text-muted">{pct}%</span>
                        </div>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                        <div
                          className="h-full rounded-full transition-all duration-700"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: COLORS[index % COLORS.length],
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-surface-3 bg-surface-2 text-text-secondary">
                <PieChartIcon size={28} />
              </div>
              <p className="text-sm font-medium text-text-secondary">No spending data yet</p>
              <Link to="/expenses" className="mt-2 text-xs font-bold text-primary hover:underline">
                Add transactions →
              </Link>
            </div>
          )}
        </div>

        {/* Recent Transactions */}
        <div
          className="bento-span-2 glass-panel scroll-reveal rounded-3xl border-surface-3 p-6"
          style={{ animationDelay: '200ms' }}
        >
          <div className="mb-6 flex items-center justify-between">
            <h3 className="text-lg font-extrabold text-text-main">Recent Activity</h3>
            <Link
              to="/expenses"
              className="flex items-center gap-1 rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary transition-colors hover:bg-primary/20"
            >
              View All <ChevronRight size={14} />
            </Link>
          </div>
          <div className="space-y-2">
            {recentTransactions.map((tx: any) => (
              <div
                key={tx.id ?? `${tx.date}-${tx.merchant}`}
                className="group flex cursor-pointer items-center justify-between rounded-2xl border border-transparent p-3.5 transition-all duration-300 hover:border-surface-3 hover:bg-surface-2"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl shadow-inner transition-transform group-hover:scale-105 ${
                      tx.type === 'debit' ? 'bg-error/10 text-error' : 'bg-success/10 text-success'
                    }`}
                  >
                    <IndianRupee size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-text-main transition-colors group-hover:text-primary">
                      {tx.merchant}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] font-medium text-text-muted">
                      {String(tx.date ?? '').slice(0, 10)} · {tx.category}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 text-base font-extrabold transition-transform group-hover:-translate-x-1 ${
                    tx.type === 'debit' ? 'text-text-secondary' : 'text-success'
                  }`}
                >
                  {tx.type === 'debit' ? '-' : '+'}
                  <AmountText value={Math.abs(Number(tx.amount) || 0)} />
                </span>
              </div>
            ))}
            {recentTransactions.length === 0 && (
              <div className="py-12 text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-3xl border border-surface-3 bg-surface-2 text-text-muted">
                  <CreditCard size={32} />
                </div>
                <p className="mb-4 text-sm font-medium text-text-secondary">No transactions yet</p>
                <Link
                  to="/expenses"
                  className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground shadow-lg shadow-primary/20 transition-colors hover:opacity-90"
                >
                  Add Transaction
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Money Health */}
        <div
          className="glass-panel scroll-reveal flex flex-col rounded-3xl border-surface-3 p-6"
          style={{ animationDelay: '300ms' }}
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="text-lg font-extrabold text-text-main">Money Health</h3>
            <span className="rounded-full border border-surface-3 bg-surface-2 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-text-muted">
              {safeStatus}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <ProgressRing
              progress={healthTotal}
              value={
                <span className="text-xl font-black text-text-main tabular-nums">
                  {healthTotal}
                  <span className="text-[10px] font-medium text-text-muted">/100</span>
                </span>
              }
            />
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="rounded-2xl border border-surface-2 bg-surface-1/50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted">
                  Safe to Spend
                </p>
                <p className="mt-0.5 text-lg font-extrabold text-text-main tabular-nums">
                  <AmountText value={safeAmount} compact />
                </p>
                <p className="mt-0.5 text-[10px] text-text-muted">
                  {safeStatus === 'healthy'
                    ? 'You are on track this month.'
                    : safeStatus === 'tight'
                      ? 'Budget is tight — go easy on extras.'
                      : 'Spending exceeds your safe buffer.'}
                </p>
              </div>
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-text-muted">Emergency runway</span>
                  <span className="font-bold text-text-main tabular-nums">
                    {runwayMonths.toFixed(1)} / {health?.emergencyRunway?.targetMonths ?? 6} mo
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3">
                  <div
                    className={`h-full rounded-full ${
                      runwayPct >= 100 ? 'bg-success' : runwayPct >= 50 ? 'bg-warning' : 'bg-error'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, runwayPct))}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-2.5 border-t border-surface-3/60 pt-4">
            {pillars.length === 0 && (
              <p className="text-xs text-text-muted">
                Add accounts and budgets to compute your financial health pillars.
              </p>
            )}
            {pillars.map((pillar) => (
              <div key={pillar.id}>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="truncate text-text-secondary">{pillar.label}</span>
                  <span className="font-semibold text-text-main tabular-nums">
                    {pillar.score}/{pillar.max}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(100, (pillar.score / Math.max(1, pillar.max)) * 100)
                      )}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {health?.concentration?.warnings && health.concentration.warnings.length > 0 && (
        <section className="glass-panel rounded-3xl border-warning/30 bg-warning/5 p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-warning">
            <Flame size={16} /> Portfolio concentration watch
          </h2>
          <ul className="mt-2 space-y-1 text-xs text-text-secondary">
            {health.concentration.warnings.map((warning, index) => (
              <li key={index}>• {warning}</li>
            ))}
          </ul>
          <Link
            to="/portfolio"
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary"
          >
            Review portfolio <ChevronRight size={13} />
          </Link>
        </section>
      )}
    </div>
  );
};

export default Dashboard;
