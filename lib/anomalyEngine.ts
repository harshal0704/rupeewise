/**
 * Deterministic Financial Anomaly & Drift Engine feeding morning/evening briefs
 * and rules-only fallback insights.
 */

export interface AnomalySignal {
  code: 'category_spike' | 'subscription_hike' | 'portfolio_drift' | 'sector_concentration' | 'upcoming_holiday';
  severity: 'info' | 'warning';
  title: string;
  detail: string;
  metric?: number;
}

export interface CategorySpendPoint {
  category: string;
  mtdSpend: number;
  trailingMonthlyMedians: number[];
}

export interface SubscriptionDelta {
  merchant: string;
  previousAmount: number;
  latestAmount: number;
}

export interface DriftInput {
  symbol: string;
  currentPct: number;
  targetPct: number | null;
  sector?: string | null;
}

export function detectFinancialAnomalies(input: {
  categories: CategorySpendPoint[];
  subscriptions: SubscriptionDelta[];
  holdings: DriftInput[];
  upcomingHoliday?: { date: string; name: string } | null;
}): AnomalySignal[] {
  const signals: AnomalySignal[] = [];

  for (const cat of input.categories) {
    if (cat.trailingMonthlyMedians.length === 0) continue;
    const sorted = [...cat.trailingMonthlyMedians].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const med = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    if (med <= 0) continue;
    const delta = cat.mtdSpend - med;
    const pct = (delta / med) * 100;
    if (pct >= 35 && delta >= 1500) {
      signals.push({
        code: 'category_spike',
        severity: 'warning',
        title: `${cat.category} spend spike (+${Math.round(pct)}%)`,
        detail: `₹${Math.round(cat.mtdSpend).toLocaleString('en-IN')} MTD vs ₹${Math.round(med).toLocaleString('en-IN')} trailing median.`,
        metric: Math.round(pct),
      });
    }
  }

  for (const sub of input.subscriptions) {
    if (sub.previousAmount <= 0 || sub.latestAmount <= sub.previousAmount) continue;
    const pct = ((sub.latestAmount - sub.previousAmount) / sub.previousAmount) * 100;
    if (pct >= 5) {
      signals.push({
        code: 'subscription_hike',
        severity: 'warning',
        title: `${sub.merchant} hiked by ${pct.toFixed(1)}%`,
        detail: `Recurring debit moved from ₹${Math.round(sub.previousAmount)} to ₹${Math.round(sub.latestAmount)}.`,
        metric: Math.round(pct * 10) / 10,
      });
    }
  }

  const sectorWeights = new Map<string, number>();
  for (const h of input.holdings) {
    if (h.targetPct !== null && Number.isFinite(h.targetPct)) {
      const drift = Math.abs(h.currentPct - h.targetPct);
      if (drift >= 5) {
        signals.push({
          code: 'portfolio_drift',
          severity: 'info',
          title: `${h.symbol} drifted ${drift.toFixed(1)}% from target`,
          detail: `Currently ${h.currentPct.toFixed(1)}% vs target ${h.targetPct.toFixed(1)}%.`,
          metric: Math.round(drift * 10) / 10,
        });
      }
    }
    if (h.sector) {
      sectorWeights.set(h.sector, (sectorWeights.get(h.sector) ?? 0) + h.currentPct);
    }
  }

  for (const [sector, pct] of sectorWeights) {
    if (pct > 40) {
      signals.push({
        code: 'sector_concentration',
        severity: 'warning',
        title: `${sector} sector at ${pct.toFixed(1)}%`,
        detail: 'Concentration above 40% increases single-sector drawdown sensitivity.',
        metric: Math.round(pct * 10) / 10,
      });
    }
  }

  if (input.upcomingHoliday) {
    signals.push({
      code: 'upcoming_holiday',
      severity: 'info',
      title: `NSE/BSE closed on ${input.upcomingHoliday.date}`,
      detail: `${input.upcomingHoliday.name} — plan orders and settlements accordingly.`,
    });
  }

  return signals;
}
