/**
 * Wildcard A — UPI AutoPay Vampire & Silent Price-Creep Radar + Mandate Calendar.
 * 100% deterministic, zero bank credentials / SMS permissions required, works offline.
 */

export interface MandateTxInput {
  date: string; // YYYY-MM-DD
  merchant: string;
  amount: number;
  type: 'debit' | 'credit';
  category?: string;
}

export interface DetectedMandate {
  merchantKey: string;
  displayName: string;
  cadence: 'monthly' | 'quarterly' | 'yearly';
  avgDaysBetween: number;
  occurrences: number;
  previousAmount: number;
  latestAmount: number;
  priceCreepPct: number;
  isVampireCreep: boolean;
  annualBurnInr: number;
  nextExpectedDate: string;
  cluster: 'ott' | 'music' | 'cloud' | 'fitness' | 'utility' | 'other';
}

export interface MandateRadarReport {
  mandates: DetectedMandate[];
  totalAnnualBurnInr: number;
  creepAlerts: DetectedMandate[];
  duplicateClusterAlerts: Array<{ cluster: string; count: number; merchants: string[]; annualBurnInr: number }>;
}

const CLUSTER_RULES: Array<{ cluster: DetectedMandate['cluster']; re: RegExp }> = [
  { cluster: 'ott', re: /netflix|prime|hotstar|jiocinema|sonyliv|zee5|crunchyroll|youtube/i },
  { cluster: 'music', re: /spotify|apple music|gaana|jiosaavn|wynk/i },
  { cluster: 'cloud', re: /icloud|google one|dropbox|aws|vercel|openai|claude|notion|github/i },
  { cluster: 'fitness', re: /cult|fit|gym|healthify|strava/i },
  { cluster: 'utility', re: /airtel|jio|vi |act fiber|broadband|electricity|bescom|tata power/i },
];

function normalizeMerchant(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(upi|autopay|mandate|nach|ecs|pvt|ltd|india|billing|sub|subscription)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function classifyCluster(name: string): DetectedMandate['cluster'] {
  for (const rule of CLUSTER_RULES) {
    if (rule.re.test(name)) return rule.cluster;
  }
  return 'other';
}

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.round(days));
  return d.toISOString().slice(0, 10);
}

export function scanUpiMandates(transactions: MandateTxInput[]): MandateRadarReport {
  const byMerchant = new Map<string, { display: string; rows: Array<{ date: string; amount: number }> }>();

  for (const tx of transactions) {
    if (tx.type !== 'debit' || !Number.isFinite(tx.amount) || tx.amount <= 0) continue;
    const key = normalizeMerchant(tx.merchant);
    if (key.length < 3) continue;
    const entry = byMerchant.get(key) ?? { display: tx.merchant.trim(), rows: [] };
    entry.rows.push({ date: tx.date.slice(0, 10), amount: tx.amount });
    byMerchant.set(key, entry);
  }

  const mandates: DetectedMandate[] = [];
  for (const [key, entry] of byMerchant) {
    if (entry.rows.length < 2) continue;
    const sorted = [...entry.rows].sort((a, b) => a.date.localeCompare(b.date));
    const gaps: number[] = [];
    for (let i = 1; i < sorted.length; i += 1) {
      const diff = (Date.parse(`${sorted[i].date}T00:00:00Z`) - Date.parse(`${sorted[i - 1].date}T00:00:00Z`)) / 86_400_000;
      if (diff >= 15) gaps.push(diff);
    }
    if (gaps.length === 0) continue;
    const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;

    let cadence: DetectedMandate['cadence'] | null = null;
    let multiplier = 0;
    if (avgGap >= 25 && avgGap <= 36) {
      cadence = 'monthly';
      multiplier = 12;
    } else if (avgGap >= 80 && avgGap <= 105) {
      cadence = 'quarterly';
      multiplier = 4;
    } else if (avgGap >= 340 && avgGap <= 390) {
      cadence = 'yearly';
      multiplier = 1;
    }
    if (!cadence) continue;

    const prev = sorted[sorted.length - 2].amount;
    const latest = sorted[sorted.length - 1].amount;
    const creepPct = prev > 0 ? ((latest - prev) / prev) * 100 : 0;

    mandates.push({
      merchantKey: key,
      displayName: entry.display,
      cadence,
      avgDaysBetween: Math.round(avgGap),
      occurrences: sorted.length,
      previousAmount: prev,
      latestAmount: latest,
      priceCreepPct: Math.round(creepPct * 10) / 10,
      isVampireCreep: creepPct >= 5,
      annualBurnInr: Math.round(latest * multiplier),
      nextExpectedDate: addDaysIso(sorted[sorted.length - 1].date, avgGap),
      cluster: classifyCluster(key),
    });
  }

  mandates.sort((a, b) => b.annualBurnInr - a.annualBurnInr);

  // Detect duplicate OTT / music / cloud subscriptions burning simultaneously.
  const clusterMap = new Map<string, DetectedMandate[]>();
  for (const m of mandates) {
    if (m.cluster === 'other' || m.cluster === 'utility') continue;
    const arr = clusterMap.get(m.cluster) ?? [];
    arr.push(m);
    clusterMap.set(m.cluster, arr);
  }
  const duplicateClusterAlerts = [...clusterMap.entries()]
    .filter(([, arr]) => arr.length >= 2)
    .map(([cluster, arr]) => ({
      cluster,
      count: arr.length,
      merchants: arr.map((x) => x.displayName),
      annualBurnInr: arr.reduce((s, x) => s + x.annualBurnInr, 0),
    }));

  return {
    mandates,
    totalAnnualBurnInr: mandates.reduce((s, m) => s + m.annualBurnInr, 0),
    creepAlerts: mandates.filter((m) => m.isVampireCreep),
    duplicateClusterAlerts,
  };
}
