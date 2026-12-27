import { z } from 'zod';

const positiveNumber = z.coerce.number().positive().refine(Number.isFinite, 'Must be finite');
const nonNegativeNumber = z.coerce.number().min(0).refine(Number.isFinite, 'Must be finite');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

export const paymentMethodSchema = z.enum(['UPI', 'Card', 'Cash', 'NetBanking', 'Other']);
export const txnTypeSchema = z.enum(['debit', 'credit']);
export const themeSchema = z.enum(['obsidian', 'midnight', 'aurora', 'porcelain', 'alabaster']);
export const displayModeSchema = z.enum(['dark', 'light', 'system']);

/* ─── Transactions ───────────────────────────────────────────── */
export const transactionInputSchema = z.object({
  date: isoDate,
  merchant: z.string().trim().min(1).max(160),
  amount: positiveNumber,
  category: z.string().trim().min(1).max(60).default('Other'),
  type: txnTypeSchema.default('debit'),
  paymentMethod: paymentMethodSchema.default('UPI'),
  notes: z.string().max(500).optional(),
  accountId: z.string().uuid().nullish(),
  isRecurring: z.boolean().optional(),
  isSample: z.boolean().optional(),
  externalHash: z.string().max(64).optional(),
});
export const transactionPatchSchema = transactionInputSchema.partial();
export const transactionBulkSchema = z.object({
  transactions: z.array(transactionInputSchema).min(1).max(2000),
});

/* ─── Loans ──────────────────────────────────────────────────── */
export const loanInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  loanType: z.enum(['home', 'car', 'personal', 'education', 'credit_card']).default('personal'),
  principal: nonNegativeNumber,
  outstanding: nonNegativeNumber,
  interestRatePct: z.coerce.number().min(0).max(60),
  emi: nonNegativeNumber,
  remainingMonths: z.coerce.number().int().min(0).max(600),
  isSample: z.boolean().optional(),
});
export const loanPatchSchema = loanInputSchema.partial();

/* ─── Splits ─────────────────────────────────────────────────── */
export const splitInputSchema = z.object({
  transactionId: z.string().uuid(),
  personName: z.string().trim().min(1).max(120),
  amount: positiveNumber,
  direction: z.enum(['owed_to_me', 'i_owe']),
  settled: z.boolean().optional(),
});
export const splitPatchSchema = splitInputSchema.partial().omit({ transactionId: true });

/* ─── Budgets ────────────────────────────────────────────────── */
export const budgetInputSchema = z.object({
  category: z.string().trim().min(1).max(60),
  monthlyLimit: positiveNumber,
});

/* ─── Recurring ──────────────────────────────────────────────── */
export const recurringInputSchema = z.object({
  merchant: z.string().trim().min(1).max(160),
  amount: positiveNumber,
  category: z.string().trim().min(1).max(60).default('Other'),
  type: txnTypeSchema.default('debit'),
  frequency: z.enum(['weekly', 'monthly', 'quarterly', 'yearly']).default('monthly'),
  nextDueDate: isoDate,
  kind: z.enum(['sip', 'emi', 'bill', 'subscription', 'salary']).default('bill'),
  isActive: z.boolean().optional(),
});
export const recurringPatchSchema = recurringInputSchema.partial();

/* ─── Goals ──────────────────────────────────────────────────── */
export const goalInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  targetAmount: positiveNumber,
  currentAmount: nonNegativeNumber.default(0),
  deadline: isoDate.nullish(),
  category: z.string().trim().min(1).max(60).default('General'),
  icon: z.string().trim().max(40).default('Target'),
  monthlyContribution: nonNegativeNumber.default(0),
  expectedReturnPct: z.coerce.number().min(0).max(40).default(10),
  isSample: z.boolean().optional(),
});
export const goalPatchSchema = goalInputSchema.partial();
export const goalContributionSchema = z.object({ amount: positiveNumber });

/* ─── Portfolio holdings ─────────────────────────────────────── */
export const holdingInputSchema = z.object({
  symbol: z.string().trim().min(1).max(40),
  name: z.string().trim().max(160).optional(),
  type: z.enum(['stock', 'mutual_fund', 'etf', 'crypto', 'gold', 'bond', 'other']).default('stock'),
  quantity: positiveNumber,
  avgPrice: positiveNumber,
  exchange: z.enum(['NSE', 'BSE', 'US', 'AMFI']).optional(),
  schemeCode: z.string().trim().max(20).nullish(),
  sector: z.string().trim().max(60).nullish(),
  isin: z.string().trim().max(20).nullish(),
  acquiredAt: isoDate.nullish(),
  targetAllocationPct: z.coerce.number().min(0).max(100).nullish(),
  isSample: z.boolean().optional(),
});
export const holdingPatchSchema = holdingInputSchema.partial();

/* ─── Bank accounts ──────────────────────────────────────────── */
export const accountInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  institution: z.string().trim().max(120).default('Manual'),
  accountType: z.enum(['savings', 'current', 'credit_card', 'cash', 'fd', 'epf', 'ppf']).default('savings'),
  balance: z.coerce.number().refine(Number.isFinite, 'Must be finite'),
  isSample: z.boolean().optional(),
});
export const accountPatchSchema = accountInputSchema.partial();

/* ─── Challenges ─────────────────────────────────────────────── */
export const challengeInputSchema = z.object({
  slug: z.string().trim().min(1).max(60),
  title: z.string().trim().min(1).max(120),
  targetValue: positiveNumber,
  progressValue: nonNegativeNumber.optional(),
  status: z.enum(['active', 'completed', 'abandoned']).optional(),
});
export const challengePatchSchema = z.object({
  progressValue: nonNegativeNumber.optional(),
  status: z.enum(['active', 'completed', 'abandoned']).optional(),
});

/* ─── Watchlist / alerts / paper trades / strategies ─────────── */
export const watchlistInputSchema = z.object({
  symbol: z.string().trim().min(1).max(40),
  exchange: z.enum(['NSE', 'BSE', 'US', 'AMFI']).default('NSE'),
  name: z.string().trim().max(160).optional(),
  assetType: z.enum(['stock', 'etf', 'mf', 'index', 'crypto']).default('stock'),
});
export const priceAlertInputSchema = z.object({
  symbol: z.string().trim().min(1).max(40),
  exchange: z.enum(['NSE', 'BSE', 'US', 'AMFI']).default('NSE'),
  targetPrice: positiveNumber,
  condition: z.enum(['above', 'below', 'crosses', 'percent_change']).default('above'),
  notes: z.string().max(300).optional(),
});
export const priceAlertPatchSchema = priceAlertInputSchema.partial().extend({
  isActive: z.boolean().optional(),
  triggered: z.boolean().optional(),
});
export const paperTradeInputSchema = z.object({
  symbol: z.string().trim().min(1).max(40),
  exchange: z.enum(['NSE', 'BSE', 'US']).default('NSE'),
  direction: z.enum(['long', 'short']).default('long'),
  entryPrice: positiveNumber,
  exitPrice: positiveNumber.nullish(),
  quantity: positiveNumber,
  entryDate: isoDate,
  exitDate: isoDate.nullish(),
  fees: nonNegativeNumber.default(0),
  strategyTag: z.string().trim().max(60).optional(),
  notes: z.string().max(500).optional(),
});
export const paperTradePatchSchema = paperTradeInputSchema.partial();
export const strategyInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  config: z.record(z.string(), z.unknown()),
});

/* ─── Profile / preferences / onboarding ─────────────────────── */
export const profileInputSchema = z.object({
  fullName: z.string().trim().max(160).optional(),
  avatarUrl: z
    .string()
    .trim()
    .max(500)
    .refine((value) => {
      try {
        return new URL(value).protocol === 'https:';
      } catch {
        return false;
      }
    }, 'Avatar URL must use https://')
    .nullish(),
  jobTitle: z.string().trim().max(120).nullish(),
  dream: z.string().trim().max(300).nullish(),
  primaryGoal: z.enum(['wealth', 'retirement', 'tax', 'home', 'emergency']).optional(),
  experienceLevel: z.enum(['beginner', 'intermediate', 'pro']).optional(),
  incomeType: z.enum(['salaried', 'freelance', 'business', 'student']).optional(),
  monthlyIncome: nonNegativeNumber.optional(),
  defaultFy: z.enum(['2024-25', '2025-26', '2026-27']).optional(),
  defaultRegime: z.enum(['auto', 'Old', 'New']).optional(),
  onboardingCompleted: z.boolean().optional(),
  goals: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        targetAmount: positiveNumber,
        category: z.string().trim().max(60).optional(),
        icon: z.string().trim().max(40).optional(),
      })
    )
    .optional(),
});
export const preferencesInputSchema = z.object({
  theme: themeSchema.optional(),
  displayMode: displayModeSchema.optional(),
  currency: z.enum(['INR', 'USD']).optional(),
  language: z.string().trim().min(2).max(10).optional(),
  preferredExchange: z.enum(['NSE', 'BSE', 'US']).optional(),
  refreshIntervalSec: z.coerce.number().int().min(15).max(600).optional(),
  priceAlertsEnabled: z.boolean().optional(),
  dailySummaryEnabled: z.boolean().optional(),
  privacyMode: z.boolean().optional(),
  animationsEnabled: z.boolean().optional(),
  hapticsEnabled: z.boolean().optional(),
});

/* ─── Courses / chat / notifications ─────────────────────────── */
export const courseInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(1200).optional(),
  category: z.string().trim().max(60).optional(),
  icon: z.string().trim().max(60).optional(),
  color: z.string().trim().max(80).optional(),
  bg: z.string().trim().max(80).optional(),
  lessons: z.array(z.unknown()).optional(),
  progress: z.coerce.number().min(0).max(100).optional(),
  completed: z.boolean().optional(),
  content: z.unknown().optional(),
});
export const chatInputSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  sessionId: z.string().uuid().nullish(),
  role: z.enum(['user', 'assistant']).optional(),
  context: z.record(z.string(), z.unknown()).optional(),
});
export const notificationPatchSchema = z.object({
  isRead: z.boolean().optional(),
  markAllRead: z.boolean().optional(),
});

/* ─── Tax ────────────────────────────────────────────────────── */
export const taxRecordInputSchema = z.object({
  financialYear: z.string().regex(/^\d{4}-\d{2}$/),
  income: z.record(z.string(), z.unknown()),
  deductions: z.record(z.string(), z.unknown()),
  regimeOverride: z.enum(['Old', 'New']).nullish(),
});
export const itrDocumentInputSchema = z.object({
  assessmentYear: z.string().max(10),
  financialYear: z.string().max(10),
  fileName: z.string().trim().min(1).max(200),
  fileSize: nonNegativeNumber.optional(),
  fileType: z.string().max(60).optional(),
  fileUrl: z.string().max(500).optional(),
  blobKey: z.string().max(500).optional(),
  filingStatus: z.enum(['Filed', 'Pending', 'Processing', 'Error']).default('Pending'),
  extractedData: z.record(z.string(), z.unknown()).optional(),
  aiSummary: z.string().max(4000).optional(),
});
export const invoiceInputSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  fileUrl: z.string().max(500).optional(),
  blobKey: z.string().max(500).optional(),
  fileType: z.string().max(60).optional(),
  vendorName: z.string().trim().max(160).optional(),
  invoiceNumber: z.string().trim().max(80).optional(),
  invoiceDate: isoDate.optional(),
  dueDate: isoDate.optional(),
  subtotal: nonNegativeNumber.optional(),
  taxAmount: nonNegativeNumber.optional(),
  totalAmount: nonNegativeNumber.optional(),
  currency: z.string().max(5).default('INR'),
  gstNumber: z.string().max(30).optional(),
  lineItems: z.array(z.record(z.string(), z.unknown())).optional(),
  category: z.string().max(60).optional(),
  expenseType: z.enum(['Business', 'Personal', 'Mixed']).default('Personal'),
  status: z.enum(['Draft', 'Approved', 'Rejected', 'Booked']).default('Draft'),
  journalEntry: z.string().max(1000).optional(),
  anomalyFlag: z.boolean().optional(),
  anomalyReason: z.string().max(500).optional(),
});

/* ─── AI / uploads / account ─────────────────────────────────── */
export const aiChatInputSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant', 'system']),
        content: z.string().min(1).max(12000),
      })
    )
    .min(1)
    .max(40),
  context: z.record(z.string(), z.unknown()).optional(),
});
export const aiCategorizeInputSchema = z.object({
  transactions: z
    .array(
      z.object({
        id: z.string().optional(),
        merchant: z.string(),
        amount: z.number(),
        date: z.string().optional(),
        type: z.enum(['debit', 'credit']).optional(),
      })
    )
    .min(1)
    .max(200),
});
export const aiParseDocumentInputSchema = z.object({
  kind: z.enum([
    'bank_statement',
    'itr',
    'invoice',
    'receipt',
    'upi_receipt',
    'form16_part_b',
    'contract_note',
  ]),
  fileName: z.string().max(200).optional(),
  text: z.string().max(200000).optional(),
  imageUrl: z.string().max(2000).optional(),
  imageBase64: z.string().max(6000000).optional(),
});
export const aiScreenerInputSchema = z.object({
  query: z.string().trim().min(2).max(500),
});
export const aiCourseInputSchema = z.object({
  topic: z.string().trim().min(2).max(120),
  level: z.enum(['beginner', 'intermediate', 'advanced']).optional().default('beginner'),
});
export const aiQuizInputSchema = z.object({
  topic: z.string().trim().min(2).max(120).optional(),
  count: z.coerce.number().int().min(3).max(8).optional().default(5),
});
export const uploadSignInputSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  contentType: z.string().trim().min(3).max(100),
  kind: z.enum(['avatar', 'itr', 'invoice', 'statement']).default('avatar'),
  size: nonNegativeNumber.optional(),
});
export const deleteAccountSchema = z.object({
  confirm: z.literal('DELETE'),
});

/* ─── Sample data ────────────────────────────────────────────── */
export const sampleDataInputSchema = z.object({
  profileHint: z
    .object({
      incomeType: z.enum(['salaried', 'freelance', 'business', 'student']).optional(),
    })
    .optional(),
});

export type TransactionInput = z.infer<typeof transactionInputSchema>;
export type ProfileInput = z.infer<typeof profileInputSchema>;
export type PreferencesInput = z.infer<typeof preferencesInputSchema>;
export type LoanInput = z.infer<typeof loanInputSchema>;
