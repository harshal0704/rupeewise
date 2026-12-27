import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
const MoneyPulseWrapped = lazy(() => import('./wrapped/MoneyPulseWrapped'));
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Bot,
  Calendar,
  ChevronRight,
  CreditCard,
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
import { getSnapshot, saveSnapshot } from '../services/offlineStore';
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
import {
  NetWorthChart,
  ProgressRing,
  SPENDING_CHART_COLORS as COLORS,
  SpendingDonut,
  type SeriesPoint,
} from './dashboard/Charts';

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

interface DashboardTransaction {
  id?: string | number;
  date?: string;
  merchant?: string;
  category?: string;
  amount?: number | string;
  type?: 'debit' | 'credit' | string;
}

interface DashboardGoal {
  id?: string | number;
  name?: string;
  title?: string;
  currentAmount?: number | string;
  current_amount?: number | string;
  targetAmount?: number | string;
  target_amount?: number | string;
}

interface TaxRecordSummary {
  income?: Record<string, unknown>;
  deductions?: Partial<DeductionBreakdown>;
}

function toIncomeBreakdown(raw: Record<string, unknown> | undefined): IncomeBreakdown {
  const cgRaw = raw?.capitalGains;
  const cg = cgRaw && typeof cgRaw === 'object' ? (cgRaw as Record<string, unknown>) : {};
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
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState(false);
  const [transactions, setTransactions] = useState<DashboardTransaction[]>([]);
  const [brief, setBrief] = useState<AiBriefResponse | null>(null);
  const [briefLoading, setBriefLoading] = useState(true);
  const [taxResult, setTaxResult] = useState<TaxComparisonResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [range, setRange] = useState<'6M' | '1Y'>('6M');
  const [spendWindow, setSpendWindow] = useState<'MTD' | 'ALL'>('MTD');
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
    const activeUserId = user?.id;
    // Instant SWR snapshot hydration before network round-trip completes.
    if (activeUserId) {
      const cached = await getSnapshot<BootstrapResponse>(activeUserId, '/api/bootstrap').catch(() => null);
      if (cached?.payload) {
        setBootstrap((prev) => prev ?? cached.payload);
      }
    }
    try {
      const fy = (profile?.defaultFy as FinancialYear) || '2026-27';
      const [boot, txList, taxRecordRes] = await Promise.all([
        api.bootstrap.get(),
        api.transactions.getAll({ limit: 200 }).catch(() => []),
        api.tax.records.list(fy).catch(() => ({ record: null })),
      ]);
      setBootstrap(boot);
      setTransactions(txList);
      if (typeof performance !== 'undefined' && typeof performance.mark === 'function') {
        try {
          performance.mark('rw:dashboard-hydrated');
        } catch {
          // ignore perf mark errors in restricted contexts
        }
      }
      if (activeUserId) {
        void saveSnapshot(activeUserId, '/api/bootstrap', boot);
      }

      // Health score may fetch live quotes/NAVs; load it in the background so it
      // never blocks the dashboard's first paint.
      setHealthLoading(true);
      setHealthError(false);
      void api.healthScore
        .get()
        .then((res) => {
          setHealth(res as unknown as HealthScoreData);
          setHealthError(false);
        })
        .catch(() => setHealthError(true))
        .finally(() => setHealthLoading(false));

      let income = EMPTY_INCOME;
      let deductions: Partial<DeductionBreakdown> = {};
      const rec = taxRecordRes as { record?: TaxRecordSummary | null } | null;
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

  const loadBrief = useCallback(async (force = false) => {
    setBriefLoading(true);
    try {
      const res = await aiClient.brief(undefined, force);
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

  const netWorth = Number(bootstrap?.summary?.estimatedNetWorth ?? bootstrap?.summary?.netWorth ?? 0);
  const cashBalance = Number(health?.metrics?.liquidCash ?? bootstrap?.summary?.cashBalance ?? 0);
  const investedValue = Number(health?.metrics?.portfolioValue ?? bootstrap?.summary?.investedValue ?? 0);
  const liabilities = Number(health?.metrics?.liabilities ?? bootstrap?.summary?.liabilities ?? 0);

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
      const monthShort = d.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' });
      const yrShort = String(d.getUTCFullYear()).slice(-2);
      const label =
        range === '1Y' || d.getUTCMonth() === 0 || i === monthsCount - 1
          ? `${monthShort} '${yrShort}`
          : monthShort;
      series.push({ key, label, value: running });
    }
    // Anchor the cumulative cash-flow curve so it ends at the live net worth.
    const totalDelta = series[series.length - 1]?.value ?? 0;
    const base = netWorth - totalDelta;
    return series.map((point) => ({ ...point, value: base + point.value }));
  }, [monthly.map, range, now.year, now.month, netWorth]);

  const currentMonthKey = `${now.year}-${String(now.month).padStart(2, '0')}`;
  const categoryData = useMemo(() => {
    const filtered = transactions.filter((t) => {
      if (t.type !== 'debit') return false;
      if (spendWindow === 'MTD') {
        return String(t.date ?? '').slice(0, 7) === currentMonthKey;
      }
      return true;
    });
    return filtered
      .reduce((acc: Array<{ name: string; value: number }>, tx) => {
        const name = String(tx.category || 'Other');
        const amount = Number(tx.amount) || 0;
        const existing = acc.find((a) => a.name === name);
        if (existing) existing.value += amount;
        else acc.push({ name, value: amount });
        return acc;
      }, [])
      .sort((a, b) => b.value - a.value);
  }, [transactions, spendWindow, currentMonthKey]);
  const spendingTotal = useMemo(
    () => categoryData.reduce((sum, c) => sum + c.value, 0),
    [categoryData]
  );

  const totalSpent = monthly.mtd.expense;
  const totalIncome = monthly.mtd.income;
  const savingsRate =
    totalIncome > 0 ? Math.round(((totalIncome - totalSpent) / totalIncome) * 100) : 0;

  const recentTransactions = bootstrap?.recentTransactions?.length
    ? bootstrap.recentTransactions.slice(0, 5)
    : transactions.slice(0, 5);

  const topGoals = useMemo<DashboardGoal[]>(
    () =>
      [...((bootstrap?.goals ?? []) as DashboardGoal[])]
        .sort(
          (a, b) =>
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
              <strong>Viewing sample data:</strong> a demo Indian salary profile to explore the app.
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
        <div className="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div>
            <div className="mb-3 flex items-center gap-2 text-sm text-text-secondary">
              <Calendar size={14} className="text-primary" />
              <span className="text-xs font-medium text-text-secondary">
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
              <p className="mb-2 text-xs font-medium text-text-muted">
                Net worth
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
          <div className="glass-panel group cursor-pointer rounded-2xl border border-warning/15 p-5 transition-colors hover:border-warning/30">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-warning/20 bg-warning/10">
                  <Shield size={20} className="text-warning" />
                </div>
                <div>
                  <p className="text-xs font-medium text-text-muted">
                    Estimated tax (FY {taxResult.fy})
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
              <>
                <NetWorthChart series={netWorthSeries} />
                {transactions.length >= 200 && (
                  <p className="mt-2 text-right text-[11px] text-text-muted">
                    Estimated from your latest 200 transactions anchored to current net worth.
                  </p>
                )}
              </>
            ) : (
              <div className="flex h-56 flex-col items-center justify-center text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-2">
                  <LineChart size={32} className="text-text-muted" />
                </div>
                <p className="font-medium text-text-secondary">No transaction data yet</p>
                <Link
                  to="/expenses"
                  className="mt-2 text-sm font-bold text-primary transition-opacity hover:opacity-80"
                >
                  Add your first transaction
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
            <span className="rounded-full bg-secondary/15 px-3 py-1 text-xs font-semibold text-secondary">
              Active goals
            </span>
          </div>
          <div className="flex flex-1 flex-col justify-center space-y-3">
            {topGoals.length > 0 ? (
              topGoals.map((goal) => {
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
                        className="h-full origin-left rounded-full bg-secondary transition-transform duration-700"
                        style={{ transform: `scaleX(${Math.max(0, Math.min(1, progress / 100))})` }}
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
              <p className="mb-1.5 text-xs font-medium text-text-secondary">
                Monthly income
              </p>
              <p className="stat-counter text-3xl font-extrabold text-text-main transition-colors group-hover:text-success">
                <AmountText value={totalIncome} />
              </p>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-success/10 text-success shadow-inner">
              <ArrowUp size={24} />
            </div>
          </div>
          <div
            className="glass-panel scroll-reveal group flex items-center justify-between rounded-3xl border-surface-3 p-6 transition-colors hover:border-surface-4"
            style={{ animationDelay: '100ms' }}
          >
            <div>
              <p className="mb-1.5 text-xs font-medium text-text-secondary">
                Monthly expenses
              </p>
              <p className="stat-counter text-3xl font-extrabold text-text-main transition-colors group-hover:text-error">
                <AmountText value={totalSpent} />
              </p>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-error/10 text-error shadow-inner">
              <ArrowDown size={24} />
            </div>
          </div>
          <div
            className="glass-panel scroll-reveal group flex items-center justify-between rounded-3xl border-surface-3 p-6 transition-colors hover:border-surface-4"
            style={{ animationDelay: '200ms' }}
          >
            <div>
              <p className="mb-1.5 text-xs font-medium text-text-secondary">
                Savings rate
              </p>
              <p className="stat-counter text-3xl font-extrabold text-text-main transition-colors group-hover:text-primary">
                {savingsRate}%
              </p>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary shadow-inner">
              <TrendingUp size={24} />
            </div>
          </div>
        </div>

        {/* AI Daily Insight / Morning Brief */}
        <div className="bento-span-2 glass-panel scroll-reveal group relative overflow-hidden rounded-3xl border-surface-3 p-8 transition-colors hover:border-primary/30">
          <div className="relative z-10 mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles size={20} className="text-primary" />
              <h3 className="text-base font-bold text-text-main">
                Daily insight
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
                onClick={() => void loadBrief(true)}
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
          <div className="mb-5 flex items-center justify-between gap-2">
            <h3 className="text-lg font-extrabold text-text-main">Spending Analysis</h3>
            <div className="segmented-tabs flex rounded-xl border border-surface-3 bg-surface-2 p-0.5 text-[10px] font-bold">
              {(['MTD', 'ALL'] as const).map((win) => (
                <button
                  key={win}
                  type="button"
                  onClick={() => setSpendWindow(win)}
                  className={`rounded-lg px-2.5 py-1 transition-colors ${
                    spendWindow === win
                      ? 'bg-primary text-primary-foreground'
                      : 'text-text-muted hover:text-text-main'
                  }`}
                >
                  {win === 'MTD' ? 'This month' : 'Loaded'}
                </button>
              ))}
            </div>
          </div>

          {categoryData.length > 0 ? (
            <>
              <SpendingDonut
                data={categoryData}
                total={spendingTotal}
                caption={spendWindow === 'MTD' ? 'This month' : 'Loaded txns'}
              />
              <div className="mt-4 space-y-2.5">
                {categoryData.slice(0, 5).map((entry, index) => {
                  const total = spendingTotal || 1;
                  const pct = Math.round((entry.value / total) * 100);
                  return (
                    <Link
                      key={entry.name}
                      to={`/expenses?category=${encodeURIComponent(entry.name)}`}
                      className="block rounded-xl p-1 -mx-1 transition-colors hover:bg-surface-2/60"
                    >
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
                          className="h-full origin-left rounded-full transition-transform duration-700"
                          style={{
                            transform: `scaleX(${Math.max(0, Math.min(1, pct / 100))})`,
                            backgroundColor: COLORS[index % COLORS.length],
                          }}
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-surface-3 bg-surface-2 text-text-secondary">
                <PieChartIcon size={28} />
              </div>
              <p className="text-sm font-medium text-text-secondary">
                {spendWindow === 'MTD' ? 'No spending this month yet' : 'No spending data yet'}
              </p>
              {spendWindow === 'MTD' && transactions.some((t) => t.type === 'debit') ? (
                <button
                  type="button"
                  onClick={() => setSpendWindow('ALL')}
                  className="mt-2 text-xs font-bold text-primary hover:underline"
                >
                  View loaded history
                </button>
              ) : (
                <Link to="/expenses" className="mt-2 text-xs font-bold text-primary hover:underline">
                  Add transactions
                </Link>
              )}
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
            {(recentTransactions as DashboardTransaction[]).map((tx) => (
              <Link
                key={tx.id ?? `${tx.date}-${tx.merchant}`}
                to={`/expenses?category=${encodeURIComponent(String(tx.category || ''))}`}
                className="group flex items-center justify-between rounded-2xl border border-transparent p-3.5 transition-colors duration-200 hover:border-surface-3 hover:bg-surface-2"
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
              </Link>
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
            {healthLoading ? (
              <span className="skeleton h-5 w-16 rounded-full" />
            ) : health ? (
              <span className="rounded-full border border-surface-3 bg-surface-2 px-2.5 py-1 text-xs font-medium capitalize text-text-muted">
                {safeStatus}
              </span>
            ) : null}
          </div>

          {healthLoading ? (
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-4">
                <div className="skeleton h-[88px] w-[88px] shrink-0 rounded-full" />
                <div className="flex-1 space-y-2.5">
                  <div className="skeleton h-16 w-full rounded-2xl" />
                  <div className="skeleton h-3 w-2/3 rounded" />
                </div>
              </div>
              <div className="space-y-2 border-t border-surface-3/60 pt-4">
                <div className="skeleton h-3 w-full rounded" />
                <div className="skeleton h-3 w-5/6 rounded" />
                <div className="skeleton h-3 w-4/5 rounded" />
              </div>
            </div>
          ) : healthError && !health ? (
            <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
              <p className="text-sm text-text-muted">Could not calculate your health score right now.</p>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="mt-3 rounded-xl border border-surface-3 bg-surface-2 px-3.5 py-1.5 text-xs font-bold text-text-main hover:border-primary/40"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-4">
                <ProgressRing
                  progress={healthTotal}
                  ariaLabel={`Money Health score ${healthTotal} out of 100`}
                  value={
                    <span className="text-xl font-black text-text-main tabular-nums">
                      {healthTotal}
                      <span className="text-[10px] font-medium text-text-muted">/100</span>
                    </span>
                  }
                />
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="rounded-2xl border border-surface-2 bg-surface-1/50 p-3">
                    <p className="text-xs font-medium text-text-muted">
                      Safe to spend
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
                        className="h-full origin-left rounded-full bg-primary transition-transform duration-500"
                        style={{
                          transform: `scaleX(${Math.max(
                            0,
                            Math.min(1, pillar.score / Math.max(1, pillar.max))
                          )})`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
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

      <Suspense fallback={null}>
        <MoneyPulseWrapped
          metrics={{
            savingsRatePct: Math.max(0, savingsRate),
            savingsStreakMonths: (() => {
              let streak = 0;
              for (let i = 0; i < 12; i += 1) {
                const d = new Date(Date.UTC(now.year, now.month - 1 - i, 1));
                const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
                const m = monthly.map.get(key);
                if (m && m.income > 0 && m.income > m.expense) streak += 1;
                else break;
              }
              return streak;
            })(),
            healthScoreTotal: healthTotal,
            paperWinRatePct: null,
            paperExpectancy: null,
            directVsRegularFeeSavedPct: 0,
            taxRegimeSavedPct:
              taxResult && Math.max(taxResult.oldRegime.totalTax, taxResult.newRegime.totalTax) > 0
                ? Math.round(
                    (taxResult.savings /
                      Math.max(taxResult.oldRegime.totalTax, taxResult.newRegime.totalTax)) *
                      1000
                  ) / 10
                : 0,
          }}
          netWorthOptional={netWorth}
        />
      </Suspense>
    </div>
  );
};

export default Dashboard;
