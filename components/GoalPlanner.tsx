import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
const LifeEventTimeMachine = lazy(() => import('./goals/LifeEventTimeMachine'));
const RealRupeeStressLab = lazy(() => import('./goals/RealRupeeStressLab'));
import {
  ArrowDownRight,
  Calculator,
  CheckCircle2,
  Home,
  Landmark,
  PiggyBank,
  Plus,
  ReceiptText,
  Rocket,
  Shield,
  Sparkles,
  Sun,
  Sunrise,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { api } from '../services/api';
import type { GoalRecord, LoanKind, LoanRecord } from '../lib/uiTypes';
import { useDialog } from '../context/DialogContext';
import {
  calculateCtcToInHand,
  compareDebtStrategies,
  computeFirePlan,
  simulateLoanPayoff,
} from '../lib/wealthTools';
import { todayIST } from '../lib/format';
import { AmountText } from './ui/AmountText';
import { Sheet } from './ui/Sheet';
import { EmptyState } from './ui/EmptyState';
import { SkeletonCard } from './ui/Skeleton';
import { PageHeader } from './ui/PageHeader';
import FinancialTree from './FinancialTree';

type TabId = 'goals' | 'loans' | 'fire' | 'ctc' | 'tree';

const TABS: Array<{ id: TabId; label: string; icon: React.ElementType }> = [
  { id: 'goals', label: 'Goals & Pots', icon: Target },
  { id: 'loans', label: 'Loans & EMI', icon: Landmark },
  { id: 'fire', label: 'FIRE Planner', icon: Rocket },
  { id: 'ctc', label: 'CTC → In-Hand', icon: Calculator },
  { id: 'tree', label: 'Wealth Tree', icon: Sparkles },
];

const GOAL_ICONS: Record<string, React.ElementType> = {
  Target,
  Shield,
  Home,
  Sun,
  Sunrise,
  TrendingUp,
  ReceiptText,
  Rocket,
  PiggyBank,
};

const GOAL_CATEGORIES = ['Safety', 'Retirement', 'Home', 'Wealth', 'Tax', 'Travel', 'Education', 'General'];

const CATEGORY_COLOR: Record<string, string> = {
  Safety: 'text-success bg-success/10',
  Retirement: 'text-warning bg-warning/10',
  Home: 'text-info bg-info/10',
  Wealth: 'text-primary bg-primary/10',
  Tax: 'text-secondary bg-secondary/10',
  Travel: 'text-info bg-info/10',
  Education: 'text-primary bg-primary/10',
  General: 'text-text-secondary bg-surface-2',
};

function IconFor({ name, size = 18 }: { name?: string; size?: number }) {
  const Icon = (name && GOAL_ICONS[name]) || Target;
  return <Icon size={size} />;
}

function clampedMonths(deadline?: string | null): number | null {
  if (!deadline) return null;
  const diff = new Date(`${deadline}T00:00:00Z`).getTime() - Date.now();
  if (!Number.isFinite(diff)) return null;
  return Math.max(1, Math.ceil(diff / (30.44 * 24 * 60 * 60 * 1000)));
}

const GoalPlanner: React.FC = () => {
  const { toast, confirm: confirmAction } = useDialog();
  const [tab, setTab] = useState<TabId>('goals');
  const [loading, setLoading] = useState(true);

  const [goals, setGoals] = useState<GoalRecord[]>([]);
  const [loans, setLoans] = useState<LoanRecord[]>([]);

  const [goalOpen, setGoalOpen] = useState(false);
  const [goalForm, setGoalForm] = useState({
    name: '',
    targetAmount: '',
    currentAmount: '',
    deadline: '',
    category: 'Wealth',
    icon: 'Target',
    monthlyContribution: '',
    expectedReturnPct: '10',
  });
  const [goalSaving, setGoalSaving] = useState(false);

  const [contributeGoal, setContributeGoal] = useState<any | null>(null);
  const [contributeAmount, setContributeAmount] = useState('');

  const [loanOpen, setLoanOpen] = useState(false);
  const [loanForm, setLoanForm] = useState({
    name: '',
    loanType: 'personal' as 'home' | 'car' | 'personal' | 'education' | 'credit_card',
    principal: '',
    outstanding: '',
    interestRatePct: '',
    emi: '',
    remainingMonths: '',
  });
  const [selectedLoanId, setSelectedLoanId] = useState<string>('');
  const [extraMonthly, setExtraMonthly] = useState('2000');
  const [extraEmisPerYear, setExtraEmisPerYear] = useState('1');
  const [extraBudget, setExtraBudget] = useState('5000');

  const [fireForm, setFireForm] = useState({
    monthlyExpenseToday: '60000',
    currentCorpus: '500000',
    monthlyInvestment: '20000',
    inflationPct: '6',
    expectedReturnPct: '11',
    safeWithdrawalRatePct: '4',
  });

  const [ctcForm, setCtcForm] = useState({
    annualCtc: '1200000',
    basicPct: '40',
    variablePct: '10',
    fy: '2026-27',
    regime: 'New' as 'Old' | 'New',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [goalRes, loanRes] = await Promise.all([
      api.goals.list().catch(() => null),
      api.loans.list().catch(() => null),
    ]);
    if (goalRes) setGoals(goalRes.goals ?? []);
    if (loanRes) setLoans(loanRes.loans ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedLoanId && loans.length > 0) setSelectedLoanId(loans[0].id);
  }, [loans, selectedLoanId]);

  const saveGoal = async () => {
    const target = Number(goalForm.targetAmount);
    if (!goalForm.name.trim() || !Number.isFinite(target) || target <= 0) {
      toast('Goal needs a name and a target above ₹0.', 'warning');
      return;
    }
    setGoalSaving(true);
    try {
      await api.goals.create({
        name: goalForm.name.trim(),
        targetAmount: target,
        currentAmount: Number(goalForm.currentAmount) || 0,
        deadline: goalForm.deadline || null,
        category: goalForm.category,
        icon: goalForm.icon,
        monthlyContribution: Number(goalForm.monthlyContribution) || 0,
        expectedReturnPct: Number(goalForm.expectedReturnPct) || 10,
      });
      setGoalOpen(false);
      setGoalForm({
        name: '',
        targetAmount: '',
        currentAmount: '',
        deadline: '',
        category: 'Wealth',
        icon: 'Target',
        monthlyContribution: '',
        expectedReturnPct: '10',
      });
      await loadAll();
      toast('Goal created.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create goal.', 'error');
    } finally {
      setGoalSaving(false);
    }
  };

  const submitContribution = async () => {
    const amount = Number(contributeAmount);
    if (!contributeGoal || !Number.isFinite(amount) || amount <= 0) {
      toast('Enter an amount above ₹0.', 'warning');
      return;
    }
    try {
      await api.goals.contribute(contributeGoal.id, amount);
      setContributeGoal(null);
      setContributeAmount('');
      await loadAll();
      toast('Contribution logged.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not log contribution.', 'error');
    }
  };

  const deleteGoal = async (goal: GoalRecord) => {
    const ok = await confirmAction({
      title: `Delete "${goal.name}"?`,
      confirmLabel: 'Delete goal',
      destructive: true,
    });
    if (!ok) return;
    await api.goals.remove(goal.id).catch(() => undefined);
    setGoals((prev) => prev.filter((g) => g.id !== goal.id));
  };

  const saveLoan = async () => {
    const outstanding = Number(loanForm.outstanding);
    if (!loanForm.name.trim() || !Number.isFinite(outstanding) || outstanding < 0) {
      toast('Enter a loan name and valid outstanding amount.', 'warning');
      return;
    }
    try {
      await api.loans.create({
        name: loanForm.name.trim(),
        loanType: loanForm.loanType,
        principal: Number(loanForm.principal) || outstanding,
        outstanding,
        interestRatePct: Number(loanForm.interestRatePct) || 0,
        emi: Number(loanForm.emi) || 0,
        remainingMonths: Number(loanForm.remainingMonths) || 0,
      });
      setLoanOpen(false);
      setLoanForm({
        name: '',
        loanType: 'personal',
        principal: '',
        outstanding: '',
        interestRatePct: '',
        emi: '',
        remainingMonths: '',
      });
      await loadAll();
      toast('Loan added.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not add loan.', 'error');
    }
  };

  const deleteLoan = async (loan: LoanRecord) => {
    const ok = await confirmAction({
      title: `Delete ${loan.name}?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    await api.loans.remove(loan.id).catch(() => undefined);
    setLoans((prev) => prev.filter((l) => l.id !== loan.id));
  };

  const selectedLoan = loans.find((l) => l.id === selectedLoanId) ?? loans[0];

  const payoff = useMemo(() => {
    if (!selectedLoan) return null;
    return simulateLoanPayoff({
      principal: Number(selectedLoan.outstanding) || 0,
      annualRatePct: Number(selectedLoan.interestRatePct) || 0,
      emi: Number(selectedLoan.emi) || 0,
      extraMonthly: Number(extraMonthly) || 0,
      extraEmisPerYear: Number(extraEmisPerYear) || 0,
    });
  }, [selectedLoan, extraMonthly, extraEmisPerYear]);

  const debtComparison = useMemo(
    () =>
      compareDebtStrategies(
        loans.map((loan) => ({
          name: loan.name,
          balance: Number(loan.outstanding) || 0,
          annualRatePct: Number(loan.interestRatePct) || 0,
          minEmi: Number(loan.emi) || 0,
        })),
        Number(extraBudget) || 0
      ),
    [loans, extraBudget]
  );

  const fireResult = useMemo(
    () =>
      computeFirePlan({
        monthlyExpenseToday: Number(fireForm.monthlyExpenseToday) || 0,
        currentCorpus: Number(fireForm.currentCorpus) || 0,
        monthlyInvestment: Number(fireForm.monthlyInvestment) || 0,
        inflationPct: Number(fireForm.inflationPct) || 0,
        expectedReturnPct: Number(fireForm.expectedReturnPct) || 0,
        safeWithdrawalRatePct: Number(fireForm.safeWithdrawalRatePct) || 4,
      }),
    [fireForm]
  );

  const ctcResult = useMemo(
    () =>
      calculateCtcToInHand({
        annualCtc: Number(ctcForm.annualCtc) || 0,
        basicPct: (Number(ctcForm.basicPct) || 40) / 100,
        variablePct: (Number(ctcForm.variablePct) || 0) / 100,
        fy: ctcForm.fy,
        regime: ctcForm.regime,
      }),
    [ctcForm]
  );

  const inputClass =
    'w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm text-text-main outline-none focus:border-primary';
  const labelClass = 'block text-xs font-medium text-text-muted mb-1.5';

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Target}
        title="Goals & Planning"
        subtitle="Pots, loan prepayment, FIRE corpus and salary take-home — all deterministic maths."
      />

      <div
        role="tablist"
        aria-label="Goals and planning sections"
        className="segmented-tabs flex gap-1.5 overflow-x-auto rounded-2xl border border-surface-3 bg-surface-1 p-1.5"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`flex items-center justify-center gap-2 flex-1 min-w-[120px] rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
              tab === item.id ? 'bg-primary text-primary-foreground' : 'text-text-secondary hover:bg-surface-2 hover:text-text-main'
            }`}
          >
            <item.icon size={15} />
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <>
          {tab === 'goals' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-text-muted">{goals.length} active pots</p>
                <button
                  type="button"
                  onClick={() => setGoalOpen(true)}
                  className="rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground flex items-center gap-1.5"
                >
                  <Plus size={14} /> New goal
                </button>
              </div>

              {goals.length === 0 ? (
                <EmptyState
                  icon={<Target size={20} />}
                  title="No goals yet"
                  description="Create your first pot — emergency fund, home down payment or retirement."
                  action={
                    <button
                      type="button"
                      onClick={() => setGoalOpen(true)}
                      className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
                    >
                      Create goal
                    </button>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {goals.map((goal) => {
                    const target = Number(goal.targetAmount) || 0;
                    const current = Number(goal.currentAmount) || 0;
                    const pct = target > 0 ? Math.max(0, Math.min(100, (current / target) * 100)) : 0;
                    const monthsLeft = clampedMonths(goal.deadline);
                    const remaining = Math.max(0, target - current);
                    const monthlyNeeded = monthsLeft ? remaining / monthsLeft : null;
                    const colorClass = CATEGORY_COLOR[goal.category ?? 'General'] ?? CATEGORY_COLOR.General;
                    return (
                      <div key={goal.id} className="rounded-3xl border border-surface-3 bg-surface-1 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className={`flex h-10 w-10 items-center justify-center rounded-2xl ${colorClass}`}>
                              <IconFor name={goal.icon} />
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-text-main truncate">{goal.name}</p>
                              <p className="text-[11px] text-text-muted">{goal.category}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Delete ${goal.name}`}
                            onClick={() => deleteGoal(goal)}
                            className="rounded-lg p-1.5 text-text-muted hover:text-error"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        <div className="mt-4">
                          <div className="flex items-baseline justify-between text-xs">
                            <span className="font-semibold text-text-main tabular-nums">
                              <AmountText value={current} compact />
                            </span>
                            <span className="text-text-muted tabular-nums">
                              of <AmountText value={target} compact />
                            </span>
                          </div>
                          <div className="mt-1.5 h-2 rounded-full bg-surface-3 overflow-hidden">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                          </div>
                          <p className="mt-1.5 text-[11px] text-text-muted">
                            {pct.toFixed(1)}% funded
                            {monthsLeft ? ` · ${monthsLeft} month${monthsLeft === 1 ? '' : 's'} left` : ''}
                          </p>
                        </div>

                        {monthlyNeeded !== null && remaining > 0 && (
                          <p className="mt-2 text-[11px] text-text-secondary">
                            Save <AmountText value={monthlyNeeded} compact />/mo to hit this deadline
                            {Number(goal.expectedReturnPct) > 0 ? ` (before returns)` : ''}.
                          </p>
                        )}

                        <button
                          type="button"
                          onClick={() => setContributeGoal(goal)}
                          className="mt-3 w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2 text-xs font-semibold text-text-main hover:border-primary/40 hover:text-primary"
                        >
                          Log contribution
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'loans' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-text-muted">
                  {loans.length} loan{loans.length === 1 ? '' : 's'} · outstanding{' '}
                  <AmountText
                    value={loans.reduce((s, l) => s + (Number(l.outstanding) || 0), 0)}
                    compact
                  />
                </p>
                <button
                  type="button"
                  onClick={() => setLoanOpen(true)}
                  className="rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground flex items-center gap-1.5"
                >
                  <Plus size={14} /> Add loan
                </button>
              </div>

              {loans.length === 0 ? (
                <EmptyState
                  icon={<Landmark size={20} />}
                  title="No loans added"
                  description="Add home, car or personal loans to simulate prepayment and compare avalanche vs snowball."
                />
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {loans.map((loan) => (
                      <div key={loan.id} className="rounded-3xl border border-surface-3 bg-surface-1 p-4">
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="text-sm font-bold text-text-main">{loan.name}</p>
                            <p className="text-[11px] text-text-muted capitalize">
                              {loan.loanType} · {loan.interestRatePct}% p.a. · {loan.remainingMonths}m left
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Delete ${loan.name}`}
                            onClick={() => deleteLoan(loan)}
                            className="rounded-lg p-1.5 text-text-muted hover:text-error"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                          <div className="rounded-xl bg-surface-2 px-3 py-2">
                            <p className="text-text-muted">Outstanding</p>
                            <p className="font-semibold tabular-nums">
                              <AmountText value={Number(loan.outstanding)} compact />
                            </p>
                          </div>
                          <div className="rounded-xl bg-surface-2 px-3 py-2">
                            <p className="text-text-muted">EMI</p>
                            <p className="font-semibold tabular-nums">
                              <AmountText value={Number(loan.emi)} compact />
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                    <h2 className="text-sm font-bold">Prepayment simulator</h2>
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className={labelClass}>Loan</label>
                        <select
                          value={selectedLoanId}
                          onChange={(e) => setSelectedLoanId(e.target.value)}
                          className={inputClass}
                        >
                          {loans.map((loan) => (
                            <option key={loan.id} value={loan.id}>{loan.name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Extra monthly (₹)</label>
                        <input
                          type="number"
                          min={0}
                          value={extraMonthly}
                          onChange={(e) => setExtraMonthly(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Extra EMIs per year</label>
                        <input
                          type="number"
                          min={0}
                          max={12}
                          value={extraEmisPerYear}
                          onChange={(e) => setExtraEmisPerYear(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                    </div>
                    {payoff && payoff.baseMonths > 0 ? (
                      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                        <div className="rounded-2xl bg-surface-2 px-3 py-3">
                          <p className="text-[11px] text-text-muted">Payoff time</p>
                          <p className="font-bold">{payoff.months} months</p>
                        </div>
                        <div className="rounded-2xl bg-surface-2 px-3 py-3">
                          <p className="text-[11px] text-text-muted">Months saved</p>
                          <p className="font-bold text-success">{payoff.monthsSaved}</p>
                        </div>
                        <div className="rounded-2xl bg-surface-2 px-3 py-3">
                          <p className="text-[11px] text-text-muted">Interest saved</p>
                          <p className="font-bold text-success">
                            <AmountText value={payoff.interestSaved} compact />
                          </p>
                        </div>
                        <div className="rounded-2xl bg-surface-2 px-3 py-3">
                          <p className="text-[11px] text-text-muted">Total interest</p>
                          <p className="font-bold">
                            <AmountText value={payoff.totalInterest} compact />
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-text-muted">
                        Add an EMI that covers monthly interest to simulate a payoff schedule.
                      </p>
                    )}
                  </div>

                  <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-sm font-bold">Avalanche vs Snowball</h2>
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-text-muted">Extra budget (₹/mo)</label>
                        <input
                          type="number"
                          min={0}
                          value={extraBudget}
                          onChange={(e) => setExtraBudget(e.target.value)}
                          className="w-28 rounded-xl border border-surface-3 bg-surface-2 px-3 py-1.5 text-sm outline-none"
                        />
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-2xl border border-success/30 bg-success/5 p-4">
                        <p className="text-xs font-bold text-success flex items-center gap-1.5">
                          <TrendingDown size={14} /> Avalanche (highest interest first)
                        </p>
                        <p className="mt-2 text-sm">
                          {debtComparison.avalanche.months} months · interest{' '}
                          <AmountText value={debtComparison.avalanche.totalInterest} compact />
                        </p>
                        <p className="mt-1 text-[11px] text-text-muted">
                          Order: {debtComparison.avalanche.order.join(' → ') || '—'}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-surface-3 bg-surface-2 p-4">
                        <p className="text-xs font-bold text-text-secondary">Snowball (smallest balance first)</p>
                        <p className="mt-2 text-sm">
                          {debtComparison.snowball.months} months · interest{' '}
                          <AmountText value={debtComparison.snowball.totalInterest} compact />
                        </p>
                        <p className="mt-1 text-[11px] text-text-muted">
                          Order: {debtComparison.snowball.order.join(' → ') || '—'}
                        </p>
                      </div>
                    </div>
                    <p className="mt-3 text-xs text-text-secondary">
                      Avalanche saves{' '}
                      <span className="font-semibold text-success">
                        <AmountText value={debtComparison.interestSavedWithAvalanche} compact />
                      </span>{' '}
                      in interest vs snowball.
                    </p>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'fire' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5 space-y-3">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Rocket size={16} className="text-primary" /> Your FIRE inputs
                </h2>
                {[
                  { key: 'monthlyExpenseToday', label: 'Monthly expenses today (₹)' },
                  { key: 'currentCorpus', label: 'Current invested corpus (₹)' },
                  { key: 'monthlyInvestment', label: 'Monthly investment (₹)' },
                  { key: 'inflationPct', label: 'Inflation (%)' },
                  { key: 'expectedReturnPct', label: 'Expected return (%)' },
                  { key: 'safeWithdrawalRatePct', label: 'Safe withdrawal rate (%)' },
                ].map((field) => (
                  <div key={field.key}>
                    <label className={labelClass}>{field.label}</label>
                    <input
                      type="number"
                      value={fireForm[field.key as keyof typeof fireForm]}
                      onChange={(e) => setFireForm({ ...fireForm, [field.key]: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                ))}
              </div>

              <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                <h2 className="text-sm font-bold">Financial freedom plan</h2>
                <div className="mt-4 space-y-3">
                  <div className="rounded-2xl bg-surface-2 p-4">
                    <p className="text-xs text-text-muted">FIRE number (today&apos;s money)</p>
                    <p className="mt-1 text-2xl font-black tabular-nums">
                      <AmountText value={fireResult.fireNumberToday} compact />
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-2xl bg-surface-2 p-4">
                      <p className="text-xs text-text-muted">Lean FIRE (70%)</p>
                      <p className="mt-1 font-bold tabular-nums">
                        <AmountText value={fireResult.leanFire} compact />
                      </p>
                    </div>
                    <div className="rounded-2xl bg-surface-2 p-4">
                      <p className="text-xs text-text-muted">Fat FIRE (150%)</p>
                      <p className="mt-1 font-bold tabular-nums">
                        <AmountText value={fireResult.fatFire} compact />
                      </p>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
                    <p className="text-xs text-text-muted">Time to financial freedom</p>
                    <p className="mt-1 text-xl font-bold text-primary">
                      {fireResult.yearsToFire === null
                        ? 'Not reached within 60 years'
                        : fireResult.yearsToFire === 0
                          ? 'Already financially free 🎉'
                          : `${fireResult.yearsToFire} years`}
                    </p>
                    {fireResult.yearsToFire !== null && fireResult.yearsToFire > 0 && (
                      <p className="mt-1 text-xs text-text-muted">
                        Future FIRE target at that time:{' '}
                        <AmountText value={fireResult.futureFireNumber} compact />
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'tree' && <FinancialTree />}

          {tab === 'ctc' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5 space-y-3">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Calculator size={16} className="text-primary" /> Salary CTC
                </h2>
                <div>
                  <label className={labelClass}>Annual CTC (₹)</label>
                  <input
                    type="number"
                    value={ctcForm.annualCtc}
                    onChange={(e) => setCtcForm({ ...ctcForm, annualCtc: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Basic (% of CTC)</label>
                    <input
                      type="number"
                      value={ctcForm.basicPct}
                      onChange={(e) => setCtcForm({ ...ctcForm, basicPct: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Variable pay (%)</label>
                    <input
                      type="number"
                      value={ctcForm.variablePct}
                      onChange={(e) => setCtcForm({ ...ctcForm, variablePct: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Financial year</label>
                    <select
                      value={ctcForm.fy}
                      onChange={(e) => setCtcForm({ ...ctcForm, fy: e.target.value })}
                      className={inputClass}
                    >
                      <option value="2026-27">FY 2026-27</option>
                      <option value="2025-26">FY 2025-26</option>
                      <option value="2024-25">FY 2024-25</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Tax regime</label>
                    <select
                      value={ctcForm.regime}
                      onChange={(e) =>
                        setCtcForm({ ...ctcForm, regime: e.target.value as 'Old' | 'New' })
                      }
                      className={inputClass}
                    >
                      <option value="New">New</option>
                      <option value="Old">Old</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                <h2 className="text-sm font-bold">Take-home estimate</h2>
                <div className="mt-4 rounded-2xl bg-primary/10 border border-primary/30 p-4">
                  <p className="text-xs text-text-muted">Monthly in-hand</p>
                  <p className="mt-1 text-4xl font-black text-primary tabular-nums">
                    <AmountText value={ctcResult.monthlyInHand} />
                  </p>
                  <p className="mt-1 text-xs text-text-muted">
                    Annual net <AmountText value={ctcResult.annualNet} compact />
                  </p>
                </div>
                <ul className="mt-4 divide-y divide-surface-3 text-sm">
                  {ctcResult.deductions.map((item) => (
                    <li key={item.label} className="flex items-center justify-between py-2.5">
                      <span className="text-text-secondary">{item.label}</span>
                      <span className="font-semibold tabular-nums">
                        <AmountText value={item.annual} compact />
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[11px] text-text-muted flex items-start gap-1.5">
                  <Sparkles size={12} className="mt-0.5 shrink-0 text-primary" />
                  Uses the exact FY slabs, 87A rebate and surcharge rules from the tax engine.
                </p>
              </div>
            </div>
          )}
        </>
      )}

      {/* New goal sheet */}
      <Sheet
        open={goalOpen}
        onClose={() => setGoalOpen(false)}
        title="Create a goal pot"
        size="sm"
        footer={
          <button
            type="button"
            onClick={saveGoal}
            disabled={goalSaving}
            className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
          >
            {goalSaving ? 'Saving…' : 'Create goal'}
          </button>
        }
      >
        <div className="space-y-3">
          <div>
            <label className={labelClass}>Goal name</label>
            <input
              type="text"
              value={goalForm.name}
              onChange={(e) => setGoalForm({ ...goalForm, name: e.target.value })}
              className={inputClass}
              placeholder="Goa trip"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Target (₹)</label>
              <input
                type="number"
                min={1}
                value={goalForm.targetAmount}
                onChange={(e) => setGoalForm({ ...goalForm, targetAmount: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Already saved (₹)</label>
              <input
                type="number"
                min={0}
                value={goalForm.currentAmount}
                onChange={(e) => setGoalForm({ ...goalForm, currentAmount: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Deadline</label>
              <input
                type="date"
                min={todayIST()}
                value={goalForm.deadline}
                onChange={(e) => setGoalForm({ ...goalForm, deadline: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Category</label>
              <select
                value={goalForm.category}
                onChange={(e) => setGoalForm({ ...goalForm, category: e.target.value })}
                className={inputClass}
              >
                {GOAL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className={labelClass}>Icon</label>
            <div className="flex flex-wrap gap-2">
              {Object.keys(GOAL_ICONS).map((iconName) => (
                <button
                  key={iconName}
                  type="button"
                  aria-label={`Choose ${iconName} icon`}
                  onClick={() => setGoalForm({ ...goalForm, icon: iconName })}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                    goalForm.icon === iconName
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-surface-3 bg-surface-2 text-text-secondary'
                  }`}
                >
                  <IconFor name={iconName} />
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Monthly SIP (₹)</label>
              <input
                type="number"
                min={0}
                value={goalForm.monthlyContribution}
                onChange={(e) => setGoalForm({ ...goalForm, monthlyContribution: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Expected return (%)</label>
              <input
                type="number"
                min={0}
                max={40}
                value={goalForm.expectedReturnPct}
                onChange={(e) => setGoalForm({ ...goalForm, expectedReturnPct: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
        </div>
      </Sheet>

      {/* Contribution sheet */}
      <Sheet
        open={Boolean(contributeGoal)}
        onClose={() => {
          setContributeGoal(null);
          setContributeAmount('');
        }}
        title={contributeGoal ? `Add to ${contributeGoal.name}` : 'Add contribution'}
        size="sm"
        footer={
          <button
            type="button"
            onClick={submitContribution}
            className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground"
          >
            Log contribution
          </button>
        }
      >
        <label className={labelClass}>Contribution amount (₹)</label>
        <input
          type="number"
          min={1}
          value={contributeAmount}
          onChange={(e) => setContributeAmount(e.target.value)}
          className={inputClass}
          autoFocus
          placeholder="5000"
        />
      </Sheet>

      {/* Loan sheet */}
      <Sheet
        open={loanOpen}
        onClose={() => setLoanOpen(false)}
        title="Add a loan"
        size="sm"
        footer={
          <button
            type="button"
            onClick={saveLoan}
            className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground"
          >
            Save loan
          </button>
        }
      >
        <div className="space-y-3">
          <div>
            <label className={labelClass}>Loan name</label>
            <input
              type="text"
              value={loanForm.name}
              onChange={(e) => setLoanForm({ ...loanForm, name: e.target.value })}
              className={inputClass}
              placeholder="HDFC Home Loan"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Type</label>
              <select
                value={loanForm.loanType}
                onChange={(e) => setLoanForm({ ...loanForm, loanType: e.target.value as LoanKind })}
                className={inputClass}
              >
                {['home', 'car', 'personal', 'education', 'credit_card'].map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Interest rate (%)</label>
              <input
                type="number"
                step="0.01"
                value={loanForm.interestRatePct}
                onChange={(e) => setLoanForm({ ...loanForm, interestRatePct: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Original principal (₹)</label>
              <input
                type="number"
                value={loanForm.principal}
                onChange={(e) => setLoanForm({ ...loanForm, principal: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Outstanding (₹)</label>
              <input
                type="number"
                value={loanForm.outstanding}
                onChange={(e) => setLoanForm({ ...loanForm, outstanding: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Monthly EMI (₹)</label>
              <input
                type="number"
                value={loanForm.emi}
                onChange={(e) => setLoanForm({ ...loanForm, emi: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Remaining months</label>
              <input
                type="number"
                value={loanForm.remainingMonths}
                onChange={(e) => setLoanForm({ ...loanForm, remainingMonths: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
        </div>
      </Sheet>

      <Suspense fallback={null}>
        <div className="mt-6 grid grid-cols-1 gap-4 xl:grid-cols-2">
          <LifeEventTimeMachine />
          <RealRupeeStressLab />
        </div>
      </Suspense>
    </div>
  );
};

export default GoalPlanner;
