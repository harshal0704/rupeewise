import { getHolidayName } from '@/lib/holidays';

export type CurrencyCode = 'INR' | 'USD';

export interface FormatINROptions {
  compact?: boolean;
  signed?: boolean;
  currency?: CurrencyCode;
  decimals?: 0 | 2;
}

const INR = '₹';
const USD = '$';

function trimNumber(n: number): string {
  const rounded = Math.round((n + Number.EPSILON) * 100) / 100;
  return rounded
    .toFixed(2)
    .replace(/\.00$/, '')
    .replace(/(\.\d)0$/, '$1');
}

function plainINR(abs: number, decimals: number): string {
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  }).format(abs);
  return `${INR}${formatted}`;
}

/**
 * Format an amount in Indian digit grouping (en-IN).
 * Examples: formatINR(1275000) → "₹12,75,000"; formatINR(-3200) → "-₹3,200";
 * formatINR(42180, { signed: true }) → "+₹42,180"; formatINR(14200000, { compact: true }) → "₹1.42 Cr".
 */
export function formatINR(amount: number, opts: FormatINROptions = {}): string {
  const value = Number.isFinite(amount) ? amount : 0;
  const currency = opts.currency ?? 'INR';
  const sign = opts.signed && value > 0 ? '+' : value < 0 ? '-' : '';
  const abs = Math.abs(value);

  if (currency === 'USD') {
    const formatted = new Intl.NumberFormat('en-US', {
      maximumFractionDigits: opts.decimals ?? (Number.isInteger(abs) ? 0 : 2),
      minimumFractionDigits: opts.decimals ?? (Number.isInteger(abs) ? 0 : 2),
    }).format(abs);
    return `${sign}${USD}${formatted}`;
  }

  if (opts.compact && abs >= 1e5) {
    if (abs >= 1e7) return `${sign}${INR}${trimNumber(abs / 1e7)} Cr`;
    return `${sign}${INR}${trimNumber(abs / 1e5)} L`;
  }

  const decimals = opts.decimals ?? (Number.isInteger(abs) ? 0 : 2);
  return `${sign}${plainINR(abs, decimals)}`;
}

/**
 * URL allowlist: only absolute http(s) URLs are accepted.
 * Returns null for javascript:, data:, vbscript:, relative, mailto:, etc.
 */
export function safeUrl(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file|blob):/i.test(trimmed)) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return trimmed;
  } catch {
    return null;
  }
}

export interface ISTParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 0 = Sunday
  ymd: string;
}

const istFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  weekday: 'short',
  hour12: false,
});

const IST_WEEKDAYS: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getISTParts(now: Date = new Date()): ISTParts {
  const parts = istFormatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const year = Number(get('year'));
  const month = Number(get('month'));
  const day = Number(get('day'));
  let hour = Number(get('hour'));
  if (hour === 24) hour = 0;
  const minute = Number(get('minute'));
  const second = Number(get('second'));
  const weekday = IST_WEEKDAYS[get('weekday')] ?? 0;
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekday,
    ymd: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

export function istMinutes(hour: number, minute: number): number {
  return hour * 60 + minute;
}

export type MarketStatusKind = 'open' | 'pre_open' | 'closed' | 'holiday';

export interface MarketStatus {
  status: MarketStatusKind;
  label: string;
  nextOpenLabel: string;
  holidayName?: string;
  asOf: string;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatNextOpen(now: Date): string {
  const base = getISTParts(now);
  // Build a UTC instant representing the IST wall-clock day and iterate forward.
  let probe = new Date(Date.UTC(base.year, base.month - 1, base.day, 3, 45)); // 09:15 IST = 03:45 UTC
  const nowMs = now.getTime();
  if (probe.getTime() <= nowMs) probe = new Date(probe.getTime() + 24 * 60 * 60 * 1000);

  for (let i = 0; i < 30; i++) {
    const p = getISTParts(probe);
    const isWeekend = p.weekday === 0 || p.weekday === 6;
    const isHoliday = getHolidayName(p.ymd) !== null;
    if (!isWeekend && !isHoliday) {
      return `Opens ${DAY_NAMES[p.weekday]}, ${p.day} ${MONTH_NAMES[p.month - 1]} at 09:15 IST`;
    }
    probe = new Date(probe.getTime() + 24 * 60 * 60 * 1000);
  }
  return 'Opens on next trading day at 09:15 IST';
}

/**
 * Live IST market status for NSE/BSE cash segment (09:15–15:30 IST Mon–Fri,
 * excluding trading holidays). Deterministic based on the supplied clock.
 */
export function getNseMarketStatus(now: Date = new Date()): MarketStatus {
  const p = getISTParts(now);
  const asOf = now.toISOString();
  const holidayName = getHolidayName(p.ymd) ?? undefined;
  const mins = istMinutes(p.hour, p.minute);

  if (holidayName) {
    return {
      status: 'holiday',
      label: `Market holiday · ${holidayName}`,
      nextOpenLabel: formatNextOpen(now),
      holidayName,
      asOf,
    };
  }

  if (p.weekday === 0 || p.weekday === 6) {
    return {
      status: 'closed',
      label: 'Market closed · Weekend',
      nextOpenLabel: formatNextOpen(now),
      asOf,
    };
  }

  if (mins >= 9 * 60 && mins < 9 * 60 + 15) {
    return {
      status: 'pre_open',
      label: 'Pre-open session',
      nextOpenLabel: 'Opens at 09:15 IST',
      asOf,
    };
  }

  if (mins >= 9 * 60 + 15 && mins <= 15 * 60 + 30) {
    return {
      status: 'open',
      label: 'Market open · 09:15–15:30 IST',
      nextOpenLabel: 'Closes at 15:30 IST',
      asOf,
    };
  }

  return {
    status: 'closed',
    label: 'Market closed · After hours',
    nextOpenLabel: formatNextOpen(now),
    asOf,
  };
}

export function isMarketOpenIST(now: Date = new Date()): boolean {
  return getNseMarketStatus(now).status === 'open';
}

/** Format a Date as en-IN date string in IST, e.g. "20 Dec 2026". */
export function formatDateIST(input: Date | string, opts: { time?: boolean } = {}): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return '';
  const parts = getISTParts(date);
  const base = `${parts.day} ${MONTH_NAMES[parts.month - 1]} ${parts.year}`;
  if (!opts.time) return base;
  return `${base}, ${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')} IST`;
}

/** Relative freshness label such as "just now", "12m ago", "3h ago". */
export function timeAgoIST(input: Date | string, now: Date = new Date()): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  const diffMs = now.getTime() - date.getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return 'just now';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/** Returns YYYY-MM-DD for the current IST date. */
export function todayIST(now: Date = new Date()): string {
  return getISTParts(now).ymd;
}
