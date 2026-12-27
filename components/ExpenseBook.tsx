import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
const MandateRadarPanel = lazy(() => import('./expense/MandateRadarPanel'));
const SplitsSettlementTab = lazy(() => import('./expense/SplitsSettlementTab'));
const QuickCaptureBar = lazy(() => import('./expense/QuickCaptureBar'));
import { useSearchParams } from 'react-router-dom';
import {
  BadgeIndianRupee,
  CalendarClock,
  ChevronRight,
  CloudUpload,
  FileSpreadsheet,
  Pencil,
  PieChart,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  Wand2,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  BudgetRecord,
  BudgetSummary,
  DetectedSubscriptionRecord,
  PaymentMethodCode,
  RecurringRecord,
  RecurringSummary,
  SplitRecord,
  SplitSummary,
  TransactionRecord,
  TxDirection,
} from '../lib/uiTypes';
import { aiClient } from '../services/aiClient';
import { useDialog } from '../context/DialogContext';
import { todayIST } from '../lib/format';
import { buildExpenseOverview } from '../lib/expenseOverview';
import {
  BANK_CSV_PRESETS,
  computeTransactionHash,
  parseQuickExpense,
  type ParsedImportRow,
} from '../lib/expenseParser';
import { parseBankCsvAsync } from '../services/workerBridge';
import { PageHeader } from './ui/PageHeader';
import { AmountText } from './ui/AmountText';
import { Sheet } from './ui/Sheet';
import { EmptyState } from './ui/EmptyState';
import { SkeletonCard } from './ui/Skeleton';
import { CategoryDonut, EXPENSE_CATEGORY_COLORS as CATEGORY_COLORS } from './expense/CategoryDonut';
import {
  emptyTransactionForm as emptyForm,
  EXPENSE_CATEGORIES as CATEGORIES,
  EXPENSE_TABS as TABS,
  PAYMENT_METHODS,
  type ExpenseTabId as TabId,
  type TransactionForm,
} from './expense/types';

const ExpenseBook: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast, confirm: confirmAction } = useDialog();

  const initialCategory = searchParams.get('category')?.trim() || 'all';
  const initialQuery = searchParams.get('q')?.trim() || '';
  const hasDeepFilter = initialCategory !== 'all' || Boolean(initialQuery);

  const [tab, setTab] = useState<TabId>(hasDeepFilter ? 'transactions' : 'overview');
  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [budgets, setBudgets] = useState<BudgetRecord[]>([]);
  const [budgetSummary, setBudgetSummary] = useState<BudgetSummary | null>(null);
  const [recurringData, setRecurringData] = useState<{
    recurring: RecurringRecord[];
    detectedSubscriptions: DetectedSubscriptionRecord[];
    leaks: DetectedSubscriptionRecord[];
    summary: RecurringSummary | null;
  }>({ recurring: [], detectedSubscriptions: [], leaks: [], summary: null });
  const [splits, setSplits] = useState<SplitRecord[]>([]);
  const [splitSummary, setSplitSummary] = useState<SplitSummary | null>(null);

  const [search, setSearch] = useState(initialQuery);
  const [filterType, setFilterType] = useState<'all' | 'debit' | 'credit'>('all');
  const [filterCategory, setFilterCategory] = useState(initialCategory);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<TransactionForm>(emptyForm());
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitPerson, setSplitPerson] = useState('');
  const [splitDirection, setSplitDirection] = useState<'owed_to_me' | 'i_owe'>('owed_to_me');
  const [splitAmount, setSplitAmount] = useState('');

  const [quickOpen, setQuickOpen] = useState(searchParams.get('quick') === '1');
  const [quickText, setQuickText] = useState('');
  const [quickError, setQuickError] = useState('');

  const [budgetCategory, setBudgetCategory] = useState('Food');
  const [budgetLimit, setBudgetLimit] = useState('');
  const [budgetSaving, setBudgetSaving] = useState(false);

  const [recurringOpen, setRecurringOpen] = useState(false);
  const [recurringForm, setRecurringForm] = useState({
    merchant: '',
    amount: '',
    category: 'Bills',
    type: 'debit' as 'debit' | 'credit',
    frequency: 'monthly' as 'weekly' | 'monthly' | 'quarterly' | 'yearly',
    nextDueDate: todayIST(),
    kind: 'bill' as 'sip' | 'emi' | 'bill' | 'subscription' | 'salary',
  });

  const [csvPreset, setCsvPreset] = useState('hdfc');
  const [csvText, setCsvText] = useState('');
  const [csvPreview, setCsvPreview] = useState<ParsedImportRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [aiText, setAiText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPreview, setAiPreview] = useState<ParsedImportRow[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [txs, budgetRes, recRes, splitRes] = await Promise.all([
      api.transactions.getAll({ limit: 200 }).catch(() => []),
      api.budgets.list().catch(() => null),
      api.recurring.list().catch(() => null),
      api.splits.list().catch(() => null),
    ]);
    setTransactions(txs);
    if (budgetRes) {
      setBudgets(budgetRes.budgets ?? []);
      setBudgetSummary(budgetRes.summary ?? null);
    }
    if (recRes) {
      setRecurringData({
        recurring: recRes.recurring ?? [],
        detectedSubscriptions: recRes.detectedSubscriptions ?? [],
        leaks: recRes.leaks ?? [],
        summary: recRes.summary ?? null,
      });
    }
    if (splitRes) {
      setSplits(splitRes.splits ?? []);
      setSplitSummary(splitRes.summary ?? null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (searchParams.get('quick') === '1') setQuickOpen(true);
    const cat = searchParams.get('category')?.trim();
    const q = searchParams.get('q')?.trim();
    if (cat) {
      setFilterCategory(cat);
      setTab('transactions');
    }
    if (q !== undefined && q !== '') {
      setSearch(q);
      setTab('transactions');
    }
  }, [searchParams]);

  const closeQuick = () => {
    setQuickOpen(false);
    if (searchParams.get('quick')) {
      const next = new URLSearchParams(searchParams);
      next.delete('quick');
      setSearchParams(next, { replace: true });
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...transactions]
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .filter((tx) => {
        if (filterType !== 'all' && tx.type !== filterType) return false;
        if (filterCategory !== 'all' && tx.category !== filterCategory) return false;
        if (!q) return true;
        return (
          String(tx.merchant ?? '').toLowerCase().includes(q) ||
          String(tx.category ?? '').toLowerCase().includes(q)
        );
      });
  }, [transactions, search, filterType, filterCategory]);

  const overview = useMemo(
    () => buildExpenseOverview(transactions, budgets, todayIST().slice(0, 7)),
    [transactions, budgets]
  );

  const openAdd = () => {
    setForm(emptyForm());
    setFormError('');
    setSplitEnabled(false);
    setSplitPerson('');
    setSplitAmount('');
    setSplitDirection('owed_to_me');
    setFormOpen(true);
  };

  const openEdit = (tx: TransactionRecord) => {
    setForm({
      id: tx.id,
      merchant: tx.merchant ?? '',
      amount: String(tx.amount ?? ''),
      date: String(tx.date ?? todayIST()).slice(0, 10),
      type: tx.type === 'credit' ? 'credit' : 'debit',
      category: tx.category ?? 'Other',
      paymentMethod: (
        ['UPI', 'Card', 'Cash', 'NetBanking', 'Other'].includes(String(tx.paymentMethod))
          ? tx.paymentMethod
          : 'UPI'
      ) as PaymentMethodCode,
      notes: tx.notes ?? '',
    });
    setFormError('');
    setSplitEnabled(false);
    setFormOpen(true);
  };

  const saveForm = async () => {
    setFormError('');
    const amount = Number(form.amount);
    if (!form.merchant.trim()) {
      setFormError('Enter a merchant or description.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('Amount must be greater than ₹0.');
      return;
    }
    if (!form.date) {
      setFormError('Pick a date.');
      return;
    }
    setFormSaving(true);
    try {
      const payload = {
        merchant: form.merchant.trim(),
        amount,
        date: form.date,
        type: form.type,
        category: form.category,
        paymentMethod: form.paymentMethod,
        notes: form.notes.trim() || undefined,
      };
      if (form.id) {
        const res = await api.transactions.update(form.id, payload);
        setTransactions((prev) =>
          prev.map((tx) => (tx.id === form.id ? res.transaction : tx))
        );
        toast('Transaction updated.', 'success');
      } else {
        const created = await api.transactions.add(payload);
        if (created) setTransactions((prev) => [created, ...prev]);
        if (splitEnabled && splitPerson.trim()) {
          const splitValue = Number(splitAmount) || amount / 2;
          if (created?.id && splitValue > 0) {
            await api.splits
              .create({
                transactionId: created.id,
                personName: splitPerson.trim(),
                amount: splitValue,
                direction: splitDirection,
              })
              .catch(() => undefined);
          }
        }
        toast('Transaction saved.', 'success');
      }
      setFormOpen(false);
      void loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save the transaction.');
    } finally {
      setFormSaving(false);
    }
  };

  const deleteTransaction = async (tx: TransactionRecord) => {
    const ok = await confirmAction({
      title: 'Delete transaction?',
      message: `${tx.merchant} · ₹${Number(tx.amount).toLocaleString('en-IN')}`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.transactions.remove(tx.id);
      setTransactions((prev) => prev.filter((item) => item.id !== tx.id));
      toast('Transaction deleted.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete.', 'error');
    }
  };

  const handleQuickParse = async (save: boolean) => {
    setQuickError('');
    const parsed = parseQuickExpense(quickText);
    if (!parsed) {
      setQuickError(
        'Could not understand that. Try "uber 280" or "Rs.450 debited to SWIGGY via UPI". OTP messages are ignored.'
      );
      return;
    }
    if (!save) {
      setQuickOpen(false);
      setForm({
        merchant: parsed.merchant,
        amount: String(parsed.amount),
        date: parsed.date || todayIST(),
        type: parsed.type,
        category: parsed.category,
        paymentMethod: parsed.paymentMethod,
        notes: '',
      });
      setFormError('');
      setSplitEnabled(false);
      setFormOpen(true);
      return;
    }
    try {
      const payload = {
        merchant: parsed.merchant,
        amount: parsed.amount,
        date: parsed.date || todayIST(),
        type: parsed.type,
        category: parsed.category,
        paymentMethod: parsed.paymentMethod,
      };
      const created = await api.transactions.add(payload);
      if (created) setTransactions((prev) => [created, ...prev]);
      toast(`Logged ₹${parsed.amount} · ${parsed.merchant}`, 'success');
      setQuickText('');
      closeQuick();
      void loadAll();
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'Could not save.');
    }
  };

  const saveBudget = async () => {
    const limit = Number(budgetLimit);
    if (!Number.isFinite(limit) || limit <= 0) {
      toast('Enter a monthly limit above ₹0.', 'warning');
      return;
    }
    setBudgetSaving(true);
    try {
      await api.budgets.upsert({ category: budgetCategory, monthlyLimit: limit });
      setBudgetLimit('');
      const res = await api.budgets.list();
      setBudgets(res.budgets ?? []);
      setBudgetSummary(res.summary ?? null);
      toast('Budget saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save budget.', 'error');
    } finally {
      setBudgetSaving(false);
    }
  };

  const deleteBudget = async (budget: BudgetRecord) => {
    const ok = await confirmAction({
      title: `Delete ${budget.category} budget?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.budgets.remove(budget.id);
      setBudgets((prev) => prev.filter((b) => b.id !== budget.id));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete budget.', 'error');
    }
  };

  const saveRecurring = async () => {
    const amount = Number(recurringForm.amount);
    if (!recurringForm.merchant.trim() || !Number.isFinite(amount) || amount <= 0) {
      toast('Enter merchant and a valid amount.', 'warning');
      return;
    }
    try {
      await api.recurring.create({ ...recurringForm, merchant: recurringForm.merchant.trim(), amount });
      setRecurringOpen(false);
      setRecurringForm({
        merchant: '',
        amount: '',
        category: 'Bills',
        type: 'debit',
        frequency: 'monthly',
        nextDueDate: todayIST(),
        kind: 'bill',
      });
      const res = await api.recurring.list();
      setRecurringData({
        recurring: res.recurring ?? [],
        detectedSubscriptions: res.detectedSubscriptions ?? [],
        leaks: res.leaks ?? [],
        summary: res.summary ?? null,
      });
      toast('Recurring item added.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not add recurring item.', 'error');
    }
  };

  const deleteRecurring = async (item: RecurringRecord) => {
    const ok = await confirmAction({
      title: `Delete ${item.merchant}?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    await api.recurring.remove(item.id).catch(() => undefined);
    setRecurringData((prev) => ({
      ...prev,
      recurring: prev.recurring.filter((r) => r.id !== item.id),
    }));
  };

  const handleCsvFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    const parsed = await parseBankCsvAsync(text, csvPreset);
    setCsvPreview(parsed);
  };

  const importCsvRows = async () => {
    if (csvPreview.length === 0) return;
    setImporting(true);
    try {
      const rows = csvPreview.map((row) => ({
        ...row,
        externalHash: computeTransactionHash(row),
      }));
      const res = await api.transactions.bulkAdd(rows);
      toast(
        `Imported ${res.created} transactions · ${res.skipped} duplicates skipped.`,
        'success'
      );
      setCsvPreview([]);
      setCsvText('');
      void loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const parseWithAi = async () => {
    if (aiText.trim().length < 10) {
      toast('Paste some statement text first.', 'warning');
      return;
    }
    setAiLoading(true);
    try {
      const res = await aiClient.parseDocument({ kind: 'bank_statement', text: aiText });
      const list = Array.isArray(res.data?.transactions) ? res.data.transactions : [];
      const parsed: ParsedImportRow[] = list
        .map((raw) => {
          const item = raw as Record<string, unknown>;
          return {
          date: String(item.date ?? '').slice(0, 10),
          merchant: String(item.merchant ?? '').trim(),
          amount: Math.abs(Number(item.amount) || 0),
          type: /credit|salary|refund|received/i.test(String(item.merchant ?? ''))
            ? ('credit' as const)
            : ('debit' as const),
          category: 'Other',
          };
        })
        .filter((row: ParsedImportRow) => row.date && row.merchant && row.amount > 0);
      setAiPreview(parsed);
      if (parsed.length === 0) toast('No transactions found in that text.', 'warning');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'AI parsing failed.', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const importAiRows = async () => {
    if (aiPreview.length === 0) return;
    setImporting(true);
    try {
      const res = await api.transactions.bulkAdd(
        aiPreview.map((row) => ({ ...row, externalHash: computeTransactionHash(row) }))
      );
      toast(`Imported ${res.created} transactions · ${res.skipped} skipped.`, 'success');
      setAiPreview([]);
      setAiText('');
      void loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Wallet}
        title="Expense Book"
        subtitle="Track UPI spending, budgets, recurring bills and statement imports."
        actions={
          <>
            <button
              type="button"
              onClick={() => setQuickOpen(true)}
              className="rounded-xl border border-surface-3 bg-surface-1 px-3 py-2.5 text-sm font-semibold text-text-main flex items-center gap-2"
            >
              <Wand2 size={15} className="text-primary" /> Quick add
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="rounded-xl bg-primary px-3 py-2.5 text-sm font-bold text-primary-foreground flex items-center gap-2"
            >
              <Plus size={16} /> Add
            </button>
          </>
        }
      />

      {/* Segmented tabs */}
      <div
        role="tablist"
        aria-label="Expense Book sections"
        className="segmented-tabs flex gap-1.5 overflow-x-auto rounded-2xl border border-surface-3 bg-surface-1 p-1.5"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            id={`expense-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            aria-controls={`expense-panel-${item.id}`}
            onClick={() => setTab(item.id)}
            className={`flex-1 min-w-[110px] rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
              tab === item.id ? 'bg-primary text-primary-foreground' : 'text-text-secondary hover:bg-surface-2 hover:text-text-main'
            }`}
          >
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
          {tab === 'overview' && (
            <div
              role="tabpanel"
              id="expense-panel-overview"
              aria-labelledby="expense-tab-overview"
              className="space-y-4"
            >
              <section className="rounded-3xl border border-surface-3 bg-surface-1 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-text-muted">
                      Spent this month
                    </p>
                    <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-text-main tabular-nums">
                      <AmountText value={overview.totalSpent} />
                    </p>
                    <p className="mt-1 text-xs text-text-muted">
                      {overview.totalLimit > 0 ? (
                        <>
                          of <AmountText value={overview.totalLimit} compact /> monthly budget
                        </>
                      ) : (
                        'No monthly budget set yet'
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTab('budgets')}
                      className="rounded-xl border border-surface-3 bg-surface-2/60 px-3.5 py-2.5 text-xs font-semibold text-text-secondary transition-colors hover:border-primary/40 hover:text-text-main"
                    >
                      Budgets
                    </button>
                    <button
                      type="button"
                      onClick={openAdd}
                      className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground"
                    >
                      <Plus size={16} /> Add transaction
                    </button>
                  </div>
                </div>

                <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface-3">
                  <div
                    className={`h-full origin-left rounded-full transition-transform ${
                      overview.budgetPct >= 100
                        ? 'bg-error'
                        : overview.budgetPct >= 80
                          ? 'bg-warning'
                          : 'bg-primary'
                    }`}
                    style={{ transform: `scaleX(${Math.min(1, Math.max(0, overview.budgetPct / 100))})` }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-text-secondary">
                    {overview.totalLimit > 0
                      ? `${Math.round(overview.budgetPct)}% of budget used`
                      : 'Set category budgets to track your burn-rate.'}
                  </span>
                  {overview.totalLimit > 0 && (
                    <span className="text-text-muted">
                      Remaining{' '}
                      <span className="font-semibold text-text-main">
                        <AmountText value={overview.budgetRemaining} compact />
                      </span>
                    </span>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-3 gap-3 border-t border-surface-3/70 pt-4">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted">
                      Income
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-success tabular-nums">
                      <AmountText value={overview.totalIncome} compact />
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted">
                      Spent
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-text-main tabular-nums">
                      <AmountText value={overview.totalSpent} compact />
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-text-muted">
                      Net
                    </p>
                    <p
                      className={`mt-0.5 text-sm font-bold tabular-nums ${
                        overview.net >= 0 ? 'text-success' : 'text-error'
                      }`}
                    >
                      {overview.net >= 0 ? '+' : '-'}
                      <AmountText value={Math.abs(overview.net)} compact />
                    </p>
                  </div>
                </div>
              </section>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <section className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 text-sm font-bold text-text-main">
                      <PieChart size={16} className="text-primary" /> Spending by category
                    </h2>
                    {overview.categories.length > 0 && (
                      <span className="text-[11px] text-text-muted">
                        {overview.categories.length} categories
                      </span>
                    )}
                  </div>
                  {overview.categories.length === 0 ? (
                    <div className="mt-4 rounded-2xl border border-dashed border-surface-3 bg-surface-2/40 px-4 py-6 text-center">
                      <p className="text-sm font-semibold text-text-main">No spending this month</p>
                      <p className="mt-1 text-xs text-text-muted">
                        Add a transaction to see where your money goes.
                      </p>
                      <button
                        type="button"
                        onClick={openAdd}
                        className="mt-3 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground"
                      >
                        Add transaction
                      </button>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row">
                      <CategoryDonut items={overview.categories} total={overview.totalSpent} />
                      <ul className="w-full flex-1 space-y-2.5">
                        {overview.categories.slice(0, 6).map((item, index) => (
                          <li key={item.category}>
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="flex min-w-0 items-center gap-2 font-semibold text-text-secondary">
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                                  style={{
                                    backgroundColor:
                                      CATEGORY_COLORS[index % CATEGORY_COLORS.length],
                                  }}
                                />
                                <span className="truncate">{item.category}</span>
                              </span>
                              <span className="shrink-0 font-bold tabular-nums text-text-main">
                                <AmountText value={item.amount} compact />
                                <span className="ml-1.5 font-medium text-text-muted">
                                  {Math.round(item.share)}%
                                </span>
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.max(2, Math.min(100, item.share))}%`,
                                  backgroundColor:
                                    CATEGORY_COLORS[index % CATEGORY_COLORS.length],
                                }}
                              />
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>

                <section className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 text-sm font-bold text-text-main">
                      <BadgeIndianRupee size={16} className="text-primary" /> Budgets
                    </h2>
                    <button
                      type="button"
                      onClick={() => setTab('budgets')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      Manage <ChevronRight size={13} />
                    </button>
                  </div>
                  {overview.budgets.length === 0 ? (
                    <div className="mt-4 rounded-2xl border border-dashed border-surface-3 bg-surface-2/40 px-4 py-6 text-center">
                      <p className="text-sm font-semibold text-text-main">No budgets yet</p>
                      <p className="mt-1 text-xs text-text-muted">
                        Set category limits to see your burn-rate here.
                      </p>
                      <button
                        type="button"
                        onClick={() => setTab('budgets')}
                        className="mt-3 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground"
                      >
                        Set a budget
                      </button>
                    </div>
                  ) : (
                    <ul className="mt-4 space-y-3.5">
                      {[...overview.budgets]
                        .sort((a, b) => b.pct - a.pct)
                        .slice(0, 4)
                        .map((budget) => {
                          const pct = Math.min(100, Math.max(0, budget.pct));
                          const over = budget.over || budget.pct >= 100;
                          return (
                            <li key={budget.category}>
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-text-main">
                                  {budget.category}
                                </span>
                                <span className="tabular-nums text-text-muted">
                                  <AmountText value={budget.spent} compact /> /{' '}
                                  <AmountText value={budget.limit} compact />
                                </span>
                              </div>
                              <div className="mt-1.5 flex items-center gap-2">
                                <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3">
                                  <div
                                    className={`h-full rounded-full ${
                                      over
                                        ? 'bg-error'
                                        : budget.pct >= 80
                                          ? 'bg-warning'
                                          : 'bg-primary'
                                    }`}
                                    style={{
                                      width: `${
                                        budget.limit > 0 ? Math.max(2, pct) : 0
                                      }%`,
                                    }}
                                  />
                                </div>
                                <span
                                  className={`w-10 text-right text-[11px] font-bold tabular-nums ${
                                    over
                                      ? 'text-error'
                                      : budget.pct >= 80
                                        ? 'text-warning'
                                        : 'text-text-secondary'
                                  }`}
                                >
                                  {Math.round(budget.pct)}%
                                </span>
                              </div>
                            </li>
                          );
                        })}
                    </ul>
                  )}
                </section>
              </div>

              <section className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-text-main">Recent transactions</h2>
                  <button
                    type="button"
                    onClick={() => setTab('transactions')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    View all <ChevronRight size={13} />
                  </button>
                </div>
                {overview.recentTransactions.length === 0 ? (
                  <div className="mt-4 rounded-2xl border border-dashed border-surface-3 bg-surface-2/40 px-4 py-6 text-center">
                    <p className="text-sm font-semibold text-text-main">No transactions yet</p>
                    <p className="mt-1 text-xs text-text-muted">
                      Add your first expense or import a bank statement.
                    </p>
                    <button
                      type="button"
                      onClick={openAdd}
                      className="mt-3 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-primary-foreground"
                    >
                      Add transaction
                    </button>
                  </div>
                ) : (
                  <ul className="mt-2 divide-y divide-surface-3/70">
                    {overview.recentTransactions.map((tx) => (
                      <li
                        key={String(tx.id ?? `${tx.date}-${tx.merchant}`)}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                              tx.type === 'credit'
                                ? 'bg-success/10 text-success'
                                : 'bg-primary/10 text-primary'
                            }`}
                          >
                            {tx.type === 'credit' ? (
                              <TrendingUp size={16} />
                            ) : (
                              <Wallet size={16} />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-text-main">
                              {tx.merchant}
                            </p>
                            <p className="truncate text-[11px] text-text-muted">
                              {String(tx.date ?? '').slice(0, 10)} · {tx.category}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 text-sm font-bold tabular-nums ${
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
              </section>
            </div>
          )}

          {tab === 'transactions' && (
            <div
              role="tabpanel"
              id="expense-panel-transactions"
              aria-labelledby="expense-tab-transactions"
              className="space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="relative sm:col-span-1">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" size={16} />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search merchant…"
                    className="w-full rounded-2xl border border-surface-3 bg-surface-1 pl-10 pr-3 py-2.5 text-sm outline-none focus:border-primary"
                  />
                </div>
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value as 'all' | TxDirection)}
                  className="rounded-2xl border border-surface-3 bg-surface-1 px-3 py-2.5 text-sm outline-none"
                >
                  <option value="all">All types</option>
                  <option value="debit">Debits</option>
                  <option value="credit">Credits</option>
                </select>
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="rounded-2xl border border-surface-3 bg-surface-1 px-3 py-2.5 text-sm outline-none"
                >
                  <option value="all">All categories</option>
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              {filtered.length === 0 ? (
                <EmptyState
                  icon={<Wallet size={20} />}
                  title="No transactions match"
                  description="Try clearing filters or add a transaction."
                />
              ) : (
                <ul className="rounded-3xl border border-surface-3 bg-surface-1 divide-y divide-surface-3 overflow-hidden">
                  {filtered.map((tx) => (
                    <li key={tx.id} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-text-main truncate">{tx.merchant}</p>
                        <p className="text-[11px] text-text-muted truncate">
                          {String(tx.date).slice(0, 10)} · {tx.category} · {tx.paymentMethod}
                        </p>
                      </div>
                      <span
                        className={`text-sm font-bold tabular-nums shrink-0 ${
                          tx.type === 'credit' ? 'text-success' : 'text-text-main'
                        }`}
                      >
                        {tx.type === 'credit' ? '+' : '-'}
                        <AmountText value={Number(tx.amount) || 0} />
                      </span>
                      <button
                        type="button"
                        aria-label={`Edit ${tx.merchant}`}
                        onClick={() => openEdit(tx)}
                        className="rounded-lg p-2 text-text-muted hover:bg-surface-2 hover:text-text-main"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${tx.merchant}`}
                        onClick={() => deleteTransaction(tx)}
                        className="rounded-lg p-2 text-text-muted hover:bg-error/10 hover:text-error"
                      >
                        <Trash2 size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {splits.length > 0 && (
                <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold flex items-center gap-2">
                      <Users size={16} className="text-primary" /> Split & Shared
                    </h2>
                    <span className="text-xs text-text-muted">
                      Owed to me <AmountText value={splitSummary?.owedToMe ?? 0} compact /> · I owe{' '}
                      <AmountText value={splitSummary?.iOwe ?? 0} compact />
                    </span>
                  </div>
                  <ul className="mt-3 divide-y divide-surface-3">
                    {splits.slice(0, 8).map((split) => (
                      <li key={split.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                        <div>
                          <p className="font-medium text-text-main">{split.personName}</p>
                          <p className="text-[11px] text-text-muted">
                            {split.direction === 'owed_to_me' ? 'Owed to me' : 'I owe'}
                            {split.settled ? ' · Settled' : ' · Unsettled'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <AmountText value={Number(split.amount) || 0} className="font-semibold" />
                          {!split.settled && (
                            <button
                              type="button"
                              onClick={async () => {
                                await api.splits.update(split.id, { settled: true }).catch(() => undefined);
                                setSplits((prev) =>
                                  prev.map((s) => (s.id === split.id ? { ...s, settled: true } : s))
                                );
                              }}
                              className="rounded-lg border border-surface-3 px-2 py-1 text-[11px] font-semibold text-success"
                            >
                              Settle
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {tab === 'budgets' && (
            <div
              role="tabpanel"
              id="expense-panel-budgets"
              aria-labelledby="expense-tab-budgets"
              className="space-y-4"
            >
              <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex-1 min-w-[140px]">
                    <label className="block text-xs font-medium text-text-muted mb-1.5">Category</label>
                    <select
                      value={budgetCategory}
                      onChange={(e) => setBudgetCategory(e.target.value)}
                      className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
                    >
                      {CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex-1 min-w-[140px]">
                    <label className="block text-xs font-medium text-text-muted mb-1.5">Monthly limit (₹)</label>
                    <input
                      type="number"
                      min={1}
                      value={budgetLimit}
                      onChange={(e) => setBudgetLimit(e.target.value)}
                      placeholder="8000"
                      className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={saveBudget}
                    disabled={budgetSaving}
                    className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50"
                  >
                    {budgetSaving ? 'Saving…' : 'Set budget'}
                  </button>
                </div>
                {budgetSummary && (
                  <p className="mt-3 text-xs text-text-muted">
                    Spent <AmountText value={budgetSummary.totalSpent} compact /> of{' '}
                    <AmountText value={budgetSummary.totalLimit} compact /> · projected{' '}
                    <AmountText value={budgetSummary.totalProjectedSpend} compact />
                  </p>
                )}
              </div>

              {budgets.length === 0 ? (
                <EmptyState
                  icon={<BadgeIndianRupee size={20} />}
                  title="No budgets yet"
                  description="Set category limits to track monthly spend and burn-rate."
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {budgets.map((budget) => {
                    const pct = Math.max(0, Math.min(100, Number(budget.pct) || 0));
                    return (
                      <div key={budget.id} className="rounded-3xl border border-surface-3 bg-surface-1 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-text-main">{budget.category}</p>
                            <p className="text-xs text-text-muted">
                              <AmountText value={budget.spent} compact /> /{' '}
                              <AmountText value={budget.monthlyLimit} compact />
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Delete ${budget.category} budget`}
                            onClick={() => deleteBudget(budget)}
                            className="rounded-lg p-1.5 text-text-muted hover:text-error"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <div className="mt-3 h-2 rounded-full bg-surface-3 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${pct >= 100 ? 'bg-error' : pct >= 80 ? 'bg-warning' : 'bg-primary'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="mt-2 text-[11px] text-text-muted">
                          {pct.toFixed(0)}% used · projected{' '}
                          <AmountText value={budget.projectedSpend} compact />
                          {budget.projectedOver && <span className="text-error"> · over budget</span>}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'recurring' && (
            <div
              role="tabpanel"
              id="expense-panel-recurring"
              aria-labelledby="expense-tab-recurring"
              className="space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold">Recurring & Subscriptions</h2>
                  <p className="text-xs text-text-muted">
                    Monthly commitment{' '}
                    <AmountText value={recurringData.summary?.monthlyCommitment ?? 0} compact /> · next 30 days{' '}
                    <AmountText value={recurringData.summary?.next30DaysTotal ?? 0} compact />
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRecurringOpen(true)}
                  className="rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground flex items-center gap-1.5"
                >
                  <Plus size={14} /> Add recurring
                </button>
              </div>

              {recurringData.leaks.length > 0 && (
                <div className="rounded-3xl border border-warning/30 bg-warning/5 p-4">
                  <h3 className="text-xs font-bold text-warning flex items-center gap-2">
                    <TrendingDown size={14} /> Price hikes detected
                  </h3>
                  <ul className="mt-2 space-y-1 text-xs text-text-secondary">
                    {recurringData.leaks.map((leak) => (
                      <li key={leak.merchant}>
                        {leak.merchant} rose {leak.priceHikedPct}% · annual{' '}
                        <AmountText value={leak.annualCost} compact />
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {recurringData.recurring.length === 0 ? (
                <EmptyState
                  icon={<CalendarClock size={20} />}
                  title="No recurring items"
                  description="Add SIPs, EMIs, bills and subscriptions to see your calendar."
                />
              ) : (
                <ul className="rounded-3xl border border-surface-3 bg-surface-1 divide-y divide-surface-3 overflow-hidden">
                  {recurringData.recurring.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div>
                        <p className="text-sm font-semibold text-text-main">{item.merchant}</p>
                        <p className="text-[11px] text-text-muted capitalize">
                          {item.kind} · {item.frequency} · next {item.nextDueDate}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <AmountText value={Number(item.amount) || 0} className="text-sm font-bold" />
                        <button
                          type="button"
                          aria-label={`Delete ${item.merchant}`}
                          onClick={() => deleteRecurring(item)}
                          className="rounded-lg p-1.5 text-text-muted hover:text-error"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {recurringData.detectedSubscriptions.length > 0 && (
                <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <Sparkles size={15} className="text-primary" /> Detected subscriptions
                  </h3>
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {recurringData.detectedSubscriptions.map((sub) => (
                      <div
                        key={sub.merchant}
                        className="rounded-2xl border border-surface-3 bg-surface-2 px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{sub.merchant}</p>
                          <p className="text-[11px] text-text-muted">
                            every ~{sub.cadenceDays}d · last {sub.lastDate}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <AmountText value={sub.avgAmount} className="text-sm font-semibold" />
                          <p className="text-[10px] text-text-muted">
                            <AmountText value={sub.annualCost} compact />/yr
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'import' && (
            <div
              role="tabpanel"
              id="expense-panel-import"
              aria-labelledby="expense-tab-import"
              className="space-y-4"
            >
              <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <FileSpreadsheet size={16} className="text-primary" /> Bank / broker CSV import
                </h2>
                <p className="mt-1 text-xs text-text-muted">
                  Duplicate rows are skipped automatically using a stable transaction hash.
                </p>
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={csvPreset}
                    onChange={(e) => {
                      const nextPreset = e.target.value;
                      setCsvPreset(nextPreset);
                      if (csvText) {
                        void parseBankCsvAsync(csvText, nextPreset).then(setCsvPreview);
                      }
                    }}
                    className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
                  >
                    {BANK_CSV_PRESETS.filter((p) => p.kind === 'bank').map((preset) => (
                      <option key={preset.id} value={preset.id}>{preset.label}</option>
                    ))}
                  </select>
                  <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-surface-3 bg-surface-2 px-3 py-2.5 text-sm text-text-secondary cursor-pointer">
                    <CloudUpload size={16} />
                    Choose CSV file
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="hidden"
                      onChange={(e) => void handleCsvFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
                <textarea
                  value={csvText}
                  onChange={(e) => {
                    const nextText = e.target.value;
                    setCsvText(nextText);
                    void parseBankCsvAsync(nextText, csvPreset).then(setCsvPreview);
                  }}
                  placeholder="Or paste CSV statement text here…"
                  rows={4}
                  className="mt-3 w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-xs outline-none focus:border-primary"
                />
                {csvPreview.length > 0 && (
                  <>
                    <p className="mt-3 text-xs font-semibold text-text-main">
                      {csvPreview.length} rows parsed · preview first 5
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {csvPreview.slice(0, 5).map((row, index) => (
                        <li
                          key={`${row.date}-${index}`}
                          className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs"
                        >
                          <span className="truncate text-text-secondary">
                            {row.date} · {row.merchant}
                          </span>
                          <span className={row.type === 'credit' ? 'text-success font-semibold' : 'text-text-main font-semibold'}>
                            {row.type === 'credit' ? '+' : '-'}
                            <AmountText value={row.amount} />
                          </span>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={importCsvRows}
                      disabled={importing}
                      className="mt-3 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50"
                    >
                      {importing ? 'Importing…' : `Import ${csvPreview.length} transactions`}
                    </button>
                  </>
                )}
              </div>

              <div className="rounded-3xl border border-surface-3 bg-surface-1 p-5">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Sparkles size={16} className="text-primary" /> AI statement parser
                </h2>
                <p className="mt-1 text-xs text-text-muted">
                  Paste messy statement text; AI extracts transactions and ignores OTPs/balance alerts.
                </p>
                <textarea
                  value={aiText}
                  onChange={(e) => setAiText(e.target.value)}
                  placeholder="Paste bank statement text…"
                  rows={4}
                  className="mt-3 w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-xs outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={parseWithAi}
                  disabled={aiLoading}
                  className="mt-3 rounded-xl border border-surface-3 bg-surface-2 px-4 py-2 text-xs font-semibold text-text-main disabled:opacity-50"
                >
                  {aiLoading ? 'Parsing…' : 'Parse with AI'}
                </button>
                {aiPreview.length > 0 && (
                  <div className="mt-3">
                    <p className="text-xs font-semibold">{aiPreview.length} transactions found</p>
                    <ul className="mt-2 space-y-1.5">
                      {aiPreview.slice(0, 5).map((row, index) => (
                        <li key={index} className="flex items-center justify-between text-xs bg-surface-2 rounded-xl px-3 py-2">
                          <span className="truncate">{row.date} · {row.merchant}</span>
                          <AmountText value={row.amount} className="font-semibold" />
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={importAiRows}
                      disabled={importing}
                      className="mt-3 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50"
                    >
                      {importing ? 'Importing…' : `Import ${aiPreview.length} transactions`}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Transaction form sheet */}
      <Sheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.id ? 'Edit transaction' : 'Add transaction'}
        size="sm"
        footer={
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="flex-1 rounded-xl border border-surface-3 bg-surface-2 px-4 py-3 text-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={formSaving}
              onClick={saveForm}
              className="flex-1 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
            >
              {formSaving ? 'Saving…' : 'Save'}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-text-muted mb-1">Merchant / description</label>
            <input
              type="text"
              value={form.merchant}
              onChange={(e) => setForm({ ...form, merchant: e.target.value })}
              className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none focus:border-primary"
              placeholder="Swiggy order"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text-muted mb-1">Amount (₹)</label>
              <input
                type="number"
                min={1}
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none focus:border-primary"
                placeholder="450"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text-muted mb-1">Date</label>
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none focus:border-primary"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text-muted mb-1">Type</label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as TxDirection })}
                className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
              >
                <option value="debit">Debit (spent)</option>
                <option value="credit">Credit (received)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-text-muted mb-1">Payment method</label>
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as PaymentMethodCode })}
                className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
              >
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>{method}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-text-muted mb-1">Category</label>
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-text-muted mb-1">Notes (optional)</label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none focus:border-primary"
            />
          </div>

          {!form.id && (
            <div className="rounded-2xl border border-surface-3 bg-surface-2 p-3">
              <button
                type="button"
                onClick={() => setSplitEnabled((v) => !v)}
                className="flex items-center justify-between w-full text-sm font-medium"
              >
                <span className="flex items-center gap-2">
                  <Users size={15} className="text-primary" /> Split / shared with someone
                </span>
                <span
                  className={`relative h-5 w-9 rounded-full transition-colors ${splitEnabled ? 'bg-primary' : 'bg-surface-4'}`}
                >
                  <span
                    className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${splitEnabled ? 'translate-x-4' : 'translate-x-0'}`}
                  />
                </span>
              </button>
              {splitEnabled && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={splitPerson}
                    onChange={(e) => setSplitPerson(e.target.value)}
                    placeholder="Person name"
                    className="rounded-xl border border-surface-3 bg-surface-1 px-3 py-2 text-xs outline-none"
                  />
                  <input
                    type="number"
                    min={1}
                    value={splitAmount}
                    onChange={(e) => setSplitAmount(e.target.value)}
                    placeholder="Their share (₹)"
                    className="rounded-xl border border-surface-3 bg-surface-1 px-3 py-2 text-xs outline-none"
                  />
                  <select
                    value={splitDirection}
                    onChange={(e) => setSplitDirection(e.target.value as 'owed_to_me' | 'i_owe')}
                    className="col-span-2 rounded-xl border border-surface-3 bg-surface-1 px-3 py-2 text-xs outline-none"
                  >
                    <option value="owed_to_me">They owe me</option>
                    <option value="i_owe">I owe them</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {formError && (
            <div role="alert" className="rounded-xl border border-error/30 bg-error/10 px-3 py-2 text-xs text-error">
              {formError}
            </div>
          )}
        </div>
      </Sheet>

      {/* Quick add sheet */}
      <Sheet
        open={quickOpen}
        onClose={closeQuick}
        title="Quick add"
        description="Type naturally or paste an Indian bank SMS. OTP messages are rejected."
        size="sm"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => handleQuickParse(false)}
              className="flex-1 rounded-xl border border-surface-3 bg-surface-2 px-3 py-3 text-sm font-semibold"
            >
              Review
            </button>
            <button
              type="button"
              onClick={() => handleQuickParse(true)}
              className="flex-1 rounded-xl bg-primary px-3 py-3 text-sm font-bold text-primary-foreground"
            >
              Save instantly
            </button>
          </div>
        }
      >
        <Suspense fallback={null}>
          <div className="mb-3">
            <QuickCaptureBar
              onParsed={(parsed) => {
                setQuickOpen(false);
                setForm({
                  merchant: parsed.merchant,
                  amount: String(parsed.amount),
                  date: parsed.date || todayIST(),
                  type: parsed.type,
                  category: parsed.category,
                  paymentMethod: parsed.paymentMethod,
                  notes: '',
                });
                setFormError('');
                setSplitEnabled(false);
                setFormOpen(true);
              }}
            />
          </div>
        </Suspense>
        <textarea
          value={quickText}
          onChange={(e) => setQuickText(e.target.value)}
          rows={4}
          autoFocus
          placeholder={'uber 280\nor: Rs.450.50 debited from A/c XX1234 to SWIGGY via UPI'}
          className="w-full rounded-2xl border border-surface-3 bg-surface-2 px-3 py-3 text-sm outline-none focus:border-primary"
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {['uber 280', 'Spent Rs.450 at Swiggy via UPI', 'Rs.1,25,000 credited to A/c XX1234 salary'].map(
            (example) => (
              <button
                key={example}
                type="button"
                onClick={() => setQuickText(example)}
                className="rounded-full border border-surface-3 bg-surface-2 px-3 py-1 text-[11px] text-text-muted"
              >
                {example}
              </button>
            )
          )}
        </div>
        {quickError && (
          <div role="alert" className="mt-3 rounded-xl border border-error/30 bg-error/10 px-3 py-2 text-xs text-error flex items-start gap-2">
            <X size={14} className="mt-0.5 shrink-0" />
            {quickError}
          </div>
        )}
      </Sheet>

      {/* Recurring form */}
      <Sheet
        open={recurringOpen}
        onClose={() => setRecurringOpen(false)}
        title="Add recurring item"
        size="sm"
        footer={
          <button
            type="button"
            onClick={saveRecurring}
            className="w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground"
          >
            Save recurring item
          </button>
        }
      >
        <div className="space-y-3">
          <input
            type="text"
            value={recurringForm.merchant}
            onChange={(e) => setRecurringForm({ ...recurringForm, merchant: e.target.value })}
            placeholder="Merchant / biller"
            className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              min={1}
              value={recurringForm.amount}
              onChange={(e) => setRecurringForm({ ...recurringForm, amount: e.target.value })}
              placeholder="Amount (₹)"
              className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
            />
            <select
              value={recurringForm.kind}
              onChange={(e) => setRecurringForm({ ...recurringForm, kind: e.target.value as 'sip' | 'emi' | 'bill' | 'subscription' | 'salary' })}
              className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
            >
              {['sip', 'emi', 'bill', 'subscription', 'salary'].map((kind) => (
                <option key={kind} value={kind}>{kind}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={recurringForm.frequency}
              onChange={(e) => setRecurringForm({ ...recurringForm, frequency: e.target.value as 'weekly' | 'monthly' | 'quarterly' | 'yearly' })}
              className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
            >
              {['weekly', 'monthly', 'quarterly', 'yearly'].map((freq) => (
                <option key={freq} value={freq}>{freq}</option>
              ))}
            </select>
            <input
              type="date"
              value={recurringForm.nextDueDate}
              onChange={(e) => setRecurringForm({ ...recurringForm, nextDueDate: e.target.value })}
              className="rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
            />
          </div>
          <select
            value={recurringForm.category}
            onChange={(e) => setRecurringForm({ ...recurringForm, category: e.target.value })}
            className="w-full rounded-xl border border-surface-3 bg-surface-2 px-3 py-2.5 text-sm outline-none"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>
      </Sheet>

      <Suspense fallback={null}>
        <div className="mt-6 grid grid-cols-1 gap-4 xl:grid-cols-2">
          <MandateRadarPanel transactions={transactions} />
          <SplitsSettlementTab splits={splits} />
        </div>
      </Suspense>
    </div>
  );
};

export default ExpenseBook;
