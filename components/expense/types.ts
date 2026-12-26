import { todayIST } from '../../lib/format';

export type ExpenseTabId = 'overview' | 'transactions' | 'budgets' | 'recurring' | 'import';

export const EXPENSE_TABS: Array<{ id: ExpenseTabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'budgets', label: 'Budgets' },
  { id: 'recurring', label: 'Recurring & Leaks' },
  { id: 'import', label: 'Import' },
];

export const EXPENSE_CATEGORIES = [
  'Food',
  'Groceries',
  'Rent',
  'Transport',
  'Shopping',
  'Bills',
  'Entertainment',
  'Health',
  'Education',
  'Investment',
  'Income',
  'Transfer',
  'Other',
];

export const PAYMENT_METHODS = ['UPI', 'Card', 'Cash', 'NetBanking', 'Other'] as const;

export interface TransactionForm {
  id?: string;
  merchant: string;
  amount: string;
  date: string;
  type: 'debit' | 'credit';
  category: string;
  paymentMethod: (typeof PAYMENT_METHODS)[number];
  notes: string;
}

export function emptyTransactionForm(): TransactionForm {
  return {
    merchant: '',
    amount: '',
    date: todayIST(),
    type: 'debit',
    category: 'Other',
    paymentMethod: 'UPI',
    notes: '',
  };
}
