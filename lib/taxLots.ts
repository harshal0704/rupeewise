/**
 * Deterministic FIFO Tax-Lot Capital Gains & Section 234B/234C Shortfall Engine.
 * Post-Budget Jul 2024 Indian equity rules (FY 2024-25 / 2025-26 / 2026-27):
 *   STCG (<= 365d): 20%   |   LTCG (> 365d): 12.5% above ₹1,25,000 annual exemption.
 */

export type AssetTaxClass = 'listed_equity' | 'equity_mf' | 'debt_mf' | 'gold' | 'other';

export interface TradeFill {
  symbol: string;
  isin?: string | null;
  assetClass?: AssetTaxClass;
  date: string; // YYYY-MM-DD
  side: 'buy' | 'sell';
  quantity: number;
  price: number;
  fees?: number;
}

export interface RealizedLotMatch {
  symbol: string;
  assetClass: AssetTaxClass;
  buyDate: string;
  sellDate: string;
  quantity: number;
  costPerUnit: number;
  proceedsPerUnit: number;
  gain: number;
  heldDays: number;
  classification: 'intraday_speculative' | 'stcg' | 'ltcg';
}

export interface OpenTaxLot {
  symbol: string;
  assetClass: AssetTaxClass;
  buyDate: string;
  quantity: number;
  costPerUnit: number;
  heldDays: number;
  daysUntilLtcg: number;
  unrealizedGain: number | null;
  waitForLtcgAlert: boolean;
}

export interface FifoTaxLotReport {
  realizedLots: RealizedLotMatch[];
  openLots: OpenTaxLot[];
  unmatchedSellQuantityBySymbol: Record<string, number>;
  totals: {
    stcgEquity: number;
    ltcgEquity: number;
    intradaySpeculative: number;
    otherGains: number;
    estimatedStcgTax: number;
    estimatedLtcgTax: number;
    ltcgExemptionUsed: number;
    ltcgExemptionRemaining: number;
  };
}

const EQUITY_LTCG_EXEMPTION = 125_000;
const DAY_MS = 86_400_000;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10_000) / 10_000;
}

function diffDays(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.floor((b - a) / DAY_MS));
}

function ltcgThresholdDays(assetClass: AssetTaxClass): number {
  return assetClass === 'listed_equity' || assetClass === 'equity_mf' ? 365 : 730;
}

export function computeFifoTaxLots(
  fills: TradeFill[],
  opts: {
    asOfDate?: string;
    currentPrices?: Record<string, number>;
  } = {}
): FifoTaxLotReport {
  const asOf = opts.asOfDate ?? new Date().toISOString().slice(0, 10);
  const currentPrices = opts.currentPrices ?? {};

  // Group fills by normalized symbol.
  const groups = new Map<string, TradeFill[]>();
  for (const fill of fills) {
    if (!fill.symbol || !fill.date || !Number.isFinite(fill.quantity) || fill.quantity <= 0) continue;
    const sym = fill.symbol.trim().toUpperCase();
    const list = groups.get(sym) ?? [];
    list.push({ ...fill, symbol: sym });
    groups.set(sym, list);
  }

  const realizedLots: RealizedLotMatch[] = [];
  const openLots: OpenTaxLot[] = [];
  const unmatchedSellQuantityBySymbol: Record<string, number> = {};

  for (const [symbol, rawFills] of groups) {
    // Chronological order, buys before sells on same day (intraday matching).
    const sorted = [...rawFills].sort((a, b) => {
      const cmp = a.date.localeCompare(b.date);
      if (cmp !== 0) return cmp;
      if (a.side === b.side) return 0;
      return a.side === 'buy' ? -1 : 1;
    });

    const queue: Array<{
      date: string;
      remainingQty: number;
      costPerUnit: number;
      assetClass: AssetTaxClass;
    }> = [];
    let unmatchedSell = 0;

    for (const fill of sorted) {
      const assetClass: AssetTaxClass = fill.assetClass ?? 'listed_equity';
      const unitFee = (fill.fees ?? 0) / fill.quantity;

      if (fill.side === 'buy') {
        queue.push({
          date: fill.date.slice(0, 10),
          remainingQty: fill.quantity,
          costPerUnit: fill.price + unitFee,
          assetClass,
        });
        continue;
      }

      let sellQty = fill.quantity;
      const proceedsPerUnit = fill.price - unitFee;
      const sellDate = fill.date.slice(0, 10);

      while (sellQty > 1e-6 && queue.length > 0) {
        const lot = queue[0];
        const matched = Math.min(lot.remainingQty, sellQty);
        const heldDays = diffDays(lot.date, sellDate);
        const threshold = ltcgThresholdDays(lot.assetClass);
        const classification: RealizedLotMatch['classification'] =
          lot.date === sellDate
            ? 'intraday_speculative'
            : heldDays > threshold
              ? 'ltcg'
              : 'stcg';

        realizedLots.push({
          symbol,
          assetClass: lot.assetClass,
          buyDate: lot.date,
          sellDate,
          quantity: round4(matched),
          costPerUnit: round4(lot.costPerUnit),
          proceedsPerUnit: round4(proceedsPerUnit),
          gain: round2((proceedsPerUnit - lot.costPerUnit) * matched),
          heldDays,
          classification,
        });

        lot.remainingQty = round4(lot.remainingQty - matched);
        sellQty = round4(sellQty - matched);
        if (lot.remainingQty <= 1e-6) queue.shift();
      }

      if (sellQty > 1e-6) {
        unmatchedSell = round4(unmatchedSell + sellQty);
      }
    }

    if (unmatchedSell > 0) {
      unmatchedSellQuantityBySymbol[symbol] = unmatchedSell;
    }

    const currPrice = currentPrices[symbol];
    for (const lot of queue) {
      const heldDays = diffDays(lot.date, asOf);
      const threshold = ltcgThresholdDays(lot.assetClass);
      const daysUntilLtcg = Math.max(0, threshold + 1 - heldDays);
      const unrealizedGain =
        Number.isFinite(currPrice) && currPrice > 0
          ? round2((currPrice - lot.costPerUnit) * lot.remainingQty)
          : null;
      const waitForLtcgAlert =
        daysUntilLtcg >= 1 &&
        daysUntilLtcg <= 45 &&
        (unrealizedGain === null || unrealizedGain > 0);
      openLots.push({
        symbol,
        assetClass: lot.assetClass,
        buyDate: lot.date,
        quantity: round4(lot.remainingQty),
        costPerUnit: round4(lot.costPerUnit),
        heldDays,
        daysUntilLtcg,
        unrealizedGain,
        waitForLtcgAlert,
      });
    }
  }

  let stcgEquity = 0;
  let ltcgEquity = 0;
  let intradaySpeculative = 0;
  let otherGains = 0;

  for (const r of realizedLots) {
    const isEquity = r.assetClass === 'listed_equity' || r.assetClass === 'equity_mf';
    if (r.classification === 'intraday_speculative') {
      intradaySpeculative += r.gain;
    } else if (isEquity && r.classification === 'stcg') {
      stcgEquity += r.gain;
    } else if (isEquity && r.classification === 'ltcg') {
      ltcgEquity += r.gain;
    } else {
      otherGains += r.gain;
    }
  }

  const ltcgExemptionUsed = round2(Math.min(EQUITY_LTCG_EXEMPTION, Math.max(0, ltcgEquity)));
  const ltcgExemptionRemaining = round2(Math.max(0, EQUITY_LTCG_EXEMPTION - ltcgExemptionUsed));
  const taxableLtcg = Math.max(0, ltcgEquity - EQUITY_LTCG_EXEMPTION);
  const taxableStcg = Math.max(0, stcgEquity);

  return {
    realizedLots,
    openLots,
    unmatchedSellQuantityBySymbol,
    totals: {
      stcgEquity: round2(stcgEquity),
      ltcgEquity: round2(ltcgEquity),
      intradaySpeculative: round2(intradaySpeculative),
      otherGains: round2(otherGains),
      estimatedStcgTax: round2(taxableStcg * 0.2),
      estimatedLtcgTax: round2(taxableLtcg * 0.125),
      ltcgExemptionUsed,
      ltcgExemptionRemaining,
    },
  };
}

export interface AdvanceTaxShortfallInput {
  assessedTaxAfterTds: number;
  paidCumulativeByQuarter: [number, number, number, number]; // Jun 15, Sep 15, Dec 15, Mar 15
  isSeniorResidentNoBusiness?: boolean;
  monthsDelayAfterMarch?: number; // for Section 234B calculation
}

export interface AdvanceTaxShortfallResult {
  applicable: boolean;
  section234C: Array<{
    quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
    dueDateLabel: string;
    requiredCumulative: number;
    paidCumulative: number;
    safeHarborMet: boolean;
    shortfall: number;
    interest: number;
  }>;
  totalInterest234C: number;
  section234BShortfall: number;
  section234BInterest: number;
  totalInterest: number;
}

/**
 * Compute Indian Income Tax Section 234C (installment deferment with 12%/36% safe harbor)
 * and Section 234B (< 90% paid by Mar 31) simple interest warnings.
 */
export function computeAdvanceTaxShortfall(
  input: AdvanceTaxShortfallInput
): AdvanceTaxShortfallResult {
  const tax = Math.max(0, Number.isFinite(input.assessedTaxAfterTds) ? input.assessedTaxAfterTds : 0);
  if (tax < 10_000 || input.isSeniorResidentNoBusiness) {
    return {
      applicable: false,
      section234C: [],
      totalInterest234C: 0,
      section234BShortfall: 0,
      section234BInterest: 0,
      totalInterest: 0,
    };
  }

  const quarters: Array<{
    quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
    dueDateLabel: string;
    pct: number;
    safeHarborPct: number;
    months: number;
  }> = [
    { quarter: 'Q1', dueDateLabel: '15 Jun', pct: 0.15, safeHarborPct: 0.12, months: 3 },
    { quarter: 'Q2', dueDateLabel: '15 Sep', pct: 0.45, safeHarborPct: 0.36, months: 3 },
    { quarter: 'Q3', dueDateLabel: '15 Dec', pct: 0.75, safeHarborPct: 0.75, months: 3 },
    { quarter: 'Q4', dueDateLabel: '15 Mar', pct: 1.0, safeHarborPct: 1.0, months: 1 },
  ];

  let totalInterest234C = 0;
  const section234C = quarters.map((q, idx) => {
    const requiredCumulative = round2(tax * q.pct);
    const paidCumulative = round2(Math.max(0, input.paidCumulativeByQuarter[idx] ?? 0));
    const safeHarborMet = paidCumulative >= tax * q.safeHarborPct - 1;
    const shortfall = safeHarborMet ? 0 : round2(Math.max(0, requiredCumulative - paidCumulative));
    // Section 234C rounds shortfall down to nearest ₹100 before 1%/mo x months.
    const roundedBase = Math.floor(shortfall / 100) * 100;
    const interest = round2(roundedBase * 0.01 * q.months);
    totalInterest234C += interest;
    return {
      quarter: q.quarter,
      dueDateLabel: q.dueDateLabel,
      requiredCumulative,
      paidCumulative,
      safeHarborMet,
      shortfall,
      interest,
    };
  });

  const paidByMar = Math.max(0, input.paidCumulativeByQuarter[3] ?? 0);
  const months234B = Math.max(1, Math.min(24, Math.floor(input.monthsDelayAfterMarch ?? 1)));
  const section234BShortfall = paidByMar >= tax * 0.9 ? 0 : round2(Math.max(0, tax - paidByMar));
  const section234BBase = Math.floor(section234BShortfall / 100) * 100;
  const section234BInterest = round2(section234BBase * 0.01 * months234B);

  return {
    applicable: true,
    section234C,
    totalInterest234C: round2(totalInterest234C),
    section234BShortfall,
    section234BInterest,
    totalInterest: round2(totalInterest234C + section234BInterest),
  };
}
