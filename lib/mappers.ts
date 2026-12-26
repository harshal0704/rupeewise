import type { ITRDocument, IncomeBreakdown } from '@/types';

export function toCamel(input: string): string {
  return input.replace(/[_-]([a-zA-Z0-9])/g, (_m, c: string) => c.toUpperCase());
}

export function toSnake(input: string): string {
  return input.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Date)
  );
}

/** Recursively convert object keys snake_case → camelCase. */
export function mapRowKeys<T = Record<string, unknown>>(row: unknown): T {
  if (Array.isArray(row)) {
    return row.map((item) => mapRowKeys(item)) as unknown as T;
  }
  if (!isPlainObject(row)) return row as T;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    out[toCamel(key)] = mapRowKeys(value);
  }
  return out as T;
}

/** Recursively convert object keys camelCase → snake_case for DB writes. */
export function mapDbRow<T = Record<string, unknown>>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value === undefined) continue;
    out[toSnake(key)] = isPlainObject(value) ? mapDbRow(value as Record<string, unknown>) : value;
  }
  return out as T;
}

function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.replace(/,/g, ''));
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

const NUMERIC_ITR_KEYS = [
  'grossIncome',
  'totalIncome',
  'totalDeductions',
  'taxableIncome',
  'taxPaid',
  'refundAmount',
] as const;

function normalizeIncomeSources(raw: unknown): IncomeBreakdown | undefined {
  if (!isPlainObject(raw)) return undefined;
  const camel = mapRowKeys<Record<string, unknown>>(raw);
  const cgRaw = isPlainObject(camel.capitalGains) ? camel.capitalGains : {};
  const cg = mapRowKeys<Record<string, unknown>>(cgRaw);
  return {
    salary: toFiniteNumber(camel.salary) ?? 0,
    business: toFiniteNumber(camel.business) ?? 0,
    capitalGains: {
      stcg: toFiniteNumber(cg.stcg) ?? 0,
      ltcg: toFiniteNumber(cg.ltcg) ?? 0,
      stcgDebt: toFiniteNumber(cg.stcgDebt) ?? 0,
      ltcgDebt: toFiniteNumber(cg.ltcgDebt) ?? 0,
    },
    houseProperty: toFiniteNumber(camel.houseProperty) ?? 0,
    other: toFiniteNumber(camel.other) ?? 0,
  };
}

/**
 * Normalize ITR OCR/extraction payloads (snake_case or camelCase, string numbers)
 * into the single canonical camelCase contract used across client and API.
 */
export function mapExtractedItrData(raw: Record<string, unknown>): ITRDocument['extractedData'] {
  const safe = isPlainObject(raw) ? mapRowKeys<Record<string, unknown>>(raw) : {};
  const out: ITRDocument['extractedData'] = {};

  for (const key of NUMERIC_ITR_KEYS) {
    const n = toFiniteNumber(safe[key]);
    if (n !== undefined) out[key] = n;
  }
  if (safe.regime === 'Old' || safe.regime === 'New') out.regime = safe.regime;
  if (typeof safe.formType === 'string') out.formType = safe.formType;
  if (typeof safe.pan === 'string') out.pan = safe.pan;
  if (typeof safe.acknowledgementNumber === 'string') out.acknowledgementNumber = safe.acknowledgementNumber;
  if (typeof safe.filingDate === 'string') out.filingDate = safe.filingDate;

  const sources = normalizeIncomeSources(safe.incomeSources);
  if (sources) out.incomeSources = sources;

  if (isPlainObject(safe.deductions)) {
    const d = safe.deductions;
    const deductions: Partial<Record<string, number>> = {};
    for (const [k, v] of Object.entries(d)) {
      const n = toFiniteNumber(v);
      if (n !== undefined) deductions[toCamel(k) === 'section80C' ? 'section80C' : toCamel(k)] = n;
    }
    out.deductions = deductions as ITRDocument['extractedData']['deductions'];
  }

  return out;
}

/* ─── DB row → client view mappers ───────────────────────────── */

export interface TransactionRow {
  id: string;
  user_id: string;
  date: string;
  merchant: string;
  amount: number | string;
  category: string;
  type: 'debit' | 'credit';
  payment_method?: string;
  notes?: string | null;
  account_id?: string | null;
  is_recurring?: boolean;
  is_sample?: boolean;
  external_hash?: string | null;
  created_at?: string;
}

export function mapTransactionRow(row: TransactionRow) {
  return {
    id: row.id,
    userId: row.user_id,
    date: typeof row.date === 'string' ? row.date.slice(0, 10) : String(row.date),
    merchant: row.merchant,
    amount: Number(row.amount),
    category: row.category || 'Other',
    type: row.type,
    paymentMethod: row.payment_method || 'UPI',
    notes: row.notes ?? undefined,
    accountId: row.account_id ?? undefined,
    isRecurring: Boolean(row.is_recurring),
    isSample: Boolean(row.is_sample),
    externalHash: row.external_hash ?? undefined,
    createdAt: row.created_at,
  };
}

export interface ProfileRow {
  id: string;
  full_name?: string | null;
  avatar_url?: string | null;
  job_title?: string | null;
  dream?: string | null;
  primary_goal?: string | null;
  experience_level?: string | null;
  income_type?: string | null;
  monthly_income?: number | string | null;
  default_fy?: string | null;
  default_regime?: string | null;
  onboarding_completed?: boolean;
  is_sample_seeded?: boolean;
}

export function mapProfileRow(row: ProfileRow) {
  return {
    id: row.id,
    name: row.full_name ?? '',
    fullName: row.full_name ?? '',
    avatarUrl: row.avatar_url ?? null,
    jobTitle: row.job_title ?? null,
    dream: row.dream ?? null,
    primaryGoal: row.primary_goal ?? 'wealth',
    experienceLevel: row.experience_level ?? 'beginner',
    incomeType: row.income_type ?? 'salaried',
    monthlyIncome: Number(row.monthly_income ?? 0),
    defaultFy: row.default_fy ?? '2026-27',
    defaultRegime: row.default_regime ?? 'auto',
    onboardingCompleted: Boolean(row.onboarding_completed),
    isSampleSeeded: Boolean(row.is_sample_seeded),
  };
}

export interface PreferenceRow {
  user_id: string;
  theme?: string | null;
  display_mode?: string | null;
  currency?: string | null;
  language?: string | null;
  preferred_exchange?: string | null;
  refresh_interval_sec?: number | null;
  price_alerts_enabled?: boolean | null;
  daily_summary_enabled?: boolean | null;
  privacy_mode?: boolean | null;
  animations_enabled?: boolean | null;
  haptics_enabled?: boolean | null;
}

export function mapPreferenceRow(row: PreferenceRow) {
  return {
    userId: row.user_id,
    theme: row.theme ?? 'obsidian',
    displayMode: row.display_mode ?? 'dark',
    currency: row.currency ?? 'INR',
    language: row.language ?? 'en',
    preferredExchange: row.preferred_exchange ?? 'NSE',
    refreshIntervalSec: Number(row.refresh_interval_sec ?? 60),
    priceAlertsEnabled: row.price_alerts_enabled !== false,
    dailySummaryEnabled: Boolean(row.daily_summary_enabled),
    privacyMode: Boolean(row.privacy_mode),
    animationsEnabled: row.animations_enabled !== false,
    hapticsEnabled: row.haptics_enabled !== false,
  };
}

export interface HoldingRow {
  id: string;
  user_id: string;
  symbol: string;
  name?: string | null;
  type: string;
  quantity: number | string;
  avg_price: number | string;
  exchange?: string | null;
  scheme_code?: string | null;
  sector?: string | null;
  isin?: string | null;
  acquired_at?: string | null;
  target_allocation_pct?: number | string | null;
  is_sample?: boolean;
}

export function mapHoldingRow(row: HoldingRow) {
  return {
    id: row.id,
    userId: row.user_id,
    symbol: row.symbol,
    name: row.name ?? row.symbol,
    type: row.type,
    quantity: Number(row.quantity),
    avgPrice: Number(row.avg_price),
    avg_price: Number(row.avg_price),
    exchange: row.exchange ?? null,
    schemeCode: row.scheme_code ?? null,
    sector: row.sector ?? null,
    isin: row.isin ?? null,
    acquiredAt: row.acquired_at ? String(row.acquired_at).slice(0, 10) : null,
    targetAllocationPct:
      row.target_allocation_pct === null || row.target_allocation_pct === undefined
        ? null
        : Number(row.target_allocation_pct),
    isSample: Boolean(row.is_sample),
  };
}

export function mapGoalRow(row: Record<string, unknown>) {
  const camel = mapRowKeys<Record<string, unknown>>(row);
  return {
    id: String(camel.id ?? ''),
    userId: String(camel.userId ?? ''),
    name: String(camel.name ?? ''),
    target_amount: Number(camel.targetAmount ?? 0),
    targetAmount: Number(camel.targetAmount ?? 0),
    current_amount: Number(camel.currentAmount ?? 0),
    currentAmount: Number(camel.currentAmount ?? 0),
    deadline: typeof camel.deadline === 'string' ? camel.deadline : null,
    category: typeof camel.category === 'string' ? camel.category : 'General',
    icon: typeof camel.icon === 'string' ? camel.icon : 'Target',
    monthlyContribution: Number(camel.monthlyContribution ?? 0),
    expectedReturnPct: Number(camel.expectedReturnPct ?? 10),
    isSample: Boolean(camel.isSample),
  };
}
