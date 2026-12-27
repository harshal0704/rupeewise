/**
 * Deterministic 90-Day Daily Liquidity & Bill-Shock Forecaster.
 * Combines bank balances, recurring inflows/outflows, loan EMIs, and
 * IQR-cleaned trailing variable spend seasonality.
 */

export interface ForecastRecurringItem {
  label: string;
  amount: number;
  type: 'debit' | 'credit';
  frequency: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  nextDueDate: string; // YYYY-MM-DD
  isActive?: boolean;
}

export interface ForecastTransaction {
  date: string; // YYYY-MM-DD
  amount: number;
  type: 'debit' | 'credit';
  isRecurring?: boolean;
}

export interface DailyCashflowPoint {
  date: string;
  scheduledInflow: number;
  scheduledOutflow: number;
  estimatedVariableSpend: number;
  projectedBalance: number;
  events: string[];
  billShock: boolean;
}

export interface CashflowForecastResult {
  startDate: string;
  startingBalance: number;
  safetyBuffer: number;
  days: DailyCashflowPoint[];
  lowestBalance: number;
  lowestBalanceDate: string;
  crunchDates: string[];
  billShockDays: DailyCashflowPoint[];
  avgDailyVariableSpend: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function stepFrequency(dateIso: string, frequency: ForecastRecurringItem['frequency']): string {
  const d = new Date(`${dateIso.slice(0, 10)}T00:00:00Z`);
  if (frequency === 'weekly') d.setUTCDate(d.getUTCDate() + 7);
  else if (frequency === 'quarterly') d.setUTCMonth(d.getUTCMonth() + 3);
  else if (frequency === 'yearly') d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function iqrClean(values: number[]): number[] {
  if (values.length < 4) return values;
  const sorted = [...values].sort((a, b) => a - b);
  const q1 = sorted[Math.floor(sorted.length * 0.25)];
  const q3 = sorted[Math.floor(sorted.length * 0.75)];
  const upper = q3 + 3 * Math.max(0, q3 - q1);
  return sorted.filter((v) => v <= upper);
}

export function forecastCashflow90d(input: {
  startDate?: string;
  startingBalance: number;
  safetyBuffer?: number;
  recurring: ForecastRecurringItem[];
  recentTransactions: ForecastTransaction[];
  horizonDays?: number;
}): CashflowForecastResult {
  const startDate = (input.startDate ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
  const horizon = Math.max(7, Math.min(180, Math.floor(input.horizonDays ?? 90)));
  const endDate = addDaysIso(startDate, horizon - 1);
  const safetyBuffer = Math.max(0, input.safetyBuffer ?? 25_000);

  // Build daily scheduled event map over [startDate, endDate].
  const scheduled = new Map<string, { inflow: number; outflow: number; events: string[] }>();
  for (const item of input.recurring) {
    if (item.isActive === false || !item.nextDueDate || !Number.isFinite(item.amount) || item.amount <= 0) {
      continue;
    }
    let cursor = item.nextDueDate.slice(0, 10);
    let safety = 0;
    while (cursor < startDate && safety < 120) {
      cursor = stepFrequency(cursor, item.frequency);
      safety += 1;
    }
    while (cursor <= endDate && safety < 240) {
      const bucket = scheduled.get(cursor) ?? { inflow: 0, outflow: 0, events: [] };
      if (item.type === 'credit') bucket.inflow += item.amount;
      else bucket.outflow += item.amount;
      bucket.events.push(`${item.label} (${item.type === 'credit' ? '+' : '-'}₹${Math.round(item.amount)})`);
      scheduled.set(cursor, bucket);
      cursor = stepFrequency(cursor, item.frequency);
      safety += 1;
    }
  }

  // Estimate trailing variable daily spend over calendar days (avoiding sparse-day survivorship bias).
  const variableTotalsByDate = new Map<string, number>();
  let minTxMs = Infinity;
  let maxTxMs = -Infinity;
  for (const tx of input.recentTransactions) {
    if (tx.type !== 'debit' || tx.isRecurring || !Number.isFinite(tx.amount) || tx.amount <= 0) continue;
    const d = tx.date.slice(0, 10);
    const ms = Date.parse(`${d}T00:00:00Z`);
    if (Number.isFinite(ms)) {
      if (ms < minTxMs) minTxMs = ms;
      if (ms > maxTxMs) maxTxMs = ms;
    }
    variableTotalsByDate.set(d, (variableTotalsByDate.get(d) ?? 0) + tx.amount);
  }
  const cleanDaily = iqrClean([...variableTotalsByDate.values()]);
  const maxAllowed = cleanDaily.length ? Math.max(...cleanDaily) : Infinity;
  const observedSpanDays =
    Number.isFinite(minTxMs) && Number.isFinite(maxTxMs)
      ? Math.max(1, Math.min(90, Math.round((maxTxMs - minTxMs) / 86_400_000) + 1))
      : 0;
  const avgDailyVariable =
    observedSpanDays > 0
      ? cleanDaily.reduce((a, b) => a + b, 0) / observedSpanDays
      : 0;

  // Compute weekend vs weekday spend-rate ratio over the observed calendar window.
  let weekendDays = 0;
  let weekdayDays = 0;
  let weekendSum = 0;
  let weekdaySum = 0;
  if (observedSpanDays > 0) {
    const startMs = maxTxMs - (observedSpanDays - 1) * 86_400_000;
    for (let offset = 0; offset < observedSpanDays; offset += 1) {
      const dateStr = new Date(startMs + offset * 86_400_000).toISOString().slice(0, 10);
      const dow = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
      const amt = variableTotalsByDate.get(dateStr) ?? 0;
      const safeAmt = amt > maxAllowed ? 0 : amt;
      if (dow === 0 || dow === 6) {
        weekendDays += 1;
        weekendSum += safeAmt;
      } else {
        weekdayDays += 1;
        weekdaySum += safeAmt;
      }
    }
  }
  const wkAvg = weekdayDays > 0 ? weekdaySum / weekdayDays : avgDailyVariable;
  const weAvg = weekendDays > 0 ? weekendSum / weekendDays : avgDailyVariable;
  const weekendFactor = wkAvg > 0 ? Math.max(0.5, Math.min(2.0, weAvg / wkAvg)) : 1;

  const days: DailyCashflowPoint[] = [];
  const dailyOutflows: number[] = [];
  let balance = input.startingBalance;

  for (let i = 0; i < horizon; i += 1) {
    const date = addDaysIso(startDate, i);
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
    const isWeekend = dow === 0 || dow === 6;
    const estVar = round2(avgDailyVariable * (isWeekend ? weekendFactor : 1));
    const bucket = scheduled.get(date) ?? { inflow: 0, outflow: 0, events: [] };
    const totalOutflow = bucket.outflow + estVar;
    balance = round2(balance + bucket.inflow - totalOutflow);
    dailyOutflows.push(totalOutflow);
    days.push({
      date,
      scheduledInflow: round2(bucket.inflow),
      scheduledOutflow: round2(bucket.outflow),
      estimatedVariableSpend: estVar,
      projectedBalance: balance,
      events: bucket.events,
      billShock: false,
    });
  }

  const medOutflow = Math.max(100, median(dailyOutflows));
  const billShockThreshold = medOutflow * 2.5;
  let lowestBalance = Infinity;
  let lowestBalanceDate = startDate;
  const crunchDates: string[] = [];

  for (const pt of days) {
    const out = pt.scheduledOutflow + pt.estimatedVariableSpend;
    pt.billShock = pt.scheduledOutflow > 0 && out > billShockThreshold;
    if (pt.projectedBalance < lowestBalance) {
      lowestBalance = pt.projectedBalance;
      lowestBalanceDate = pt.date;
    }
    if (pt.projectedBalance < safetyBuffer) {
      crunchDates.push(pt.date);
    }
  }

  return {
    startDate,
    startingBalance: round2(input.startingBalance),
    safetyBuffer: round2(safetyBuffer),
    days,
    lowestBalance: Number.isFinite(lowestBalance) ? lowestBalance : round2(input.startingBalance),
    lowestBalanceDate,
    crunchDates,
    billShockDays: days.filter((d) => d.billShock),
    avgDailyVariableSpend: round2(avgDailyVariable),
  };
}
