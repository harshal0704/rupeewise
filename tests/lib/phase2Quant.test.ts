import { describe, expect, it } from 'vitest';
import {
  analyzeOptionsStrategyV2,
  estimateNseRoughMargin,
  impliedVolatilityNewton,
  priceOptionBSM,
} from '@/lib/optionsMath';
import { computeOverlapXRay, computePortfolioQuant } from '@/lib/portfolioQuant';
import { computeAdvanceTaxShortfall, computeFifoTaxLots } from '@/lib/taxLots';
import { parseBrokerTradebookCsv } from '@/lib/tradebookParser';
import { forecastCashflow90d } from '@/lib/cashflowForecast';
import { detectFinancialAnomalies } from '@/lib/anomalyEngine';

describe('Black-Scholes-Merton Options Engine v2', () => {
  it('prices calls & puts satisfying put-call parity and finite Greeks', () => {
    const spot = 24000;
    const strike = 24000;
    const dteDays = 30;
    const r = 0.068;
    const q = 0.012;
    const volAnnual = 0.14;

    const call = priceOptionBSM({ type: 'call', spot, strike, dteDays, volAnnual, riskFreeRate: r, dividendYield: q });
    const put = priceOptionBSM({ type: 'put', spot, strike, dteDays, volAnnual, riskFreeRate: r, dividendYield: q });

    const T = dteDays / 365;
    const rhs = spot * Math.exp(-q * T) - strike * Math.exp(-r * T);
    expect(Math.abs(call.price - put.price - rhs)).toBeLessThan(0.5);
    expect(call.delta).toBeGreaterThan(0.45);
    expect(call.delta).toBeLessThan(0.65);
    expect(put.delta).toBeLessThan(0);
    expect(call.gamma).toBeGreaterThan(0);
    expect(call.thetaDaily).toBeLessThan(0);
    expect(call.vegaPerPct).toBeGreaterThan(0);
  });

  it('stays numerically stable at DTE=0 and vol=0 (zero NaN/Infinity)', () => {
    const g = priceOptionBSM({ type: 'call', spot: 24500, strike: 24000, dteDays: 0, volAnnual: 0 });
    expect(g.price).toBe(500);
    expect(g.delta).toBe(1);
    expect(g.gamma).toBe(0);
    expect(g.vegaPerPct).toBe(0);
  });

  it('recovers implied volatility via Newton-Raphson and rejects sub-intrinsic prices', () => {
    const targetVol = 0.22;
    const price = priceOptionBSM({ type: 'call', spot: 24000, strike: 24200, dteDays: 45, volAnnual: targetVol }).price;
    const solved = impliedVolatilityNewton({ type: 'call', spot: 24000, strike: 24200, dteDays: 45, marketPrice: price });
    expect(solved).not.toBeNull();
    expect(Math.abs((solved as number) - targetVol)).toBeLessThan(0.002);

    const impossible = impliedVolatilityNewton({ type: 'call', spot: 24000, strike: 20000, dteDays: 30, marketPrice: 5 });
    expect(impossible).toBeNull();
  });

  it('computes T+0 curves, POP, and indicative hedged NSE margin for an Iron Condor', () => {
    const res = analyzeOptionsStrategyV2(
      [
        { type: 'put', action: 'buy', strike: 23000, premium: 40 },
        { type: 'put', action: 'sell', strike: 23500, premium: 110 },
        { type: 'call', action: 'sell', strike: 24500, premium: 105 },
        { type: 'call', action: 'buy', strike: 25000, premium: 38 },
      ],
      24000,
      { dteDays: 30, baseIvPct: 14, lotSize: 75 }
    );
    expect(res.t0Series.length).toBe(res.payoffSeries.length);
    expect(res.midSeries.length).toBe(res.payoffSeries.length);
    expect(res.probabilityOfProfitPct).toBeGreaterThan(20);
    expect(res.probabilityOfProfitPct).toBeLessThan(95);
    expect(res.indicativeMarginInr).toBeGreaterThan(0);
    expect(res.disclaimer).toMatch(/SPAN/i);

    const longOnlyMargin = estimateNseRoughMargin([{ type: 'call', action: 'buy', strike: 24000, premium: 200 }], 24000, 75);
    expect(longOnlyMargin).toBe(15000);
  });
});

describe('Portfolio Quant & Overlap X-Ray', () => {
  it('returns insufficient_history when fewer than 30 aligned trading days exist', () => {
    const res = computePortfolioQuant(
      [{ symbol: 'TCS.NS', weight: 1, value: 100000, bars: [{ date: '2026-12-01', close: 4000 }] }],
      [{ date: '2026-12-01', close: 24000 }]
    );
    expect(res.status).toBe('insufficient_history');
    expect(res.betaVsNifty).toBeNull();
  });

  it('computes Beta, Sortino, 95% VaR/CVaR, and correlation matrix on aligned series', () => {
    const bench: Array<{ date: string; close: number }> = [];
    const stockA: Array<{ date: string; close: number }> = [];
    const stockB: Array<{ date: string; close: number }> = [];
    let bm = 1000;
    let a = 100;
    let b = 200;
    for (let i = 0; i < 65; i += 1) {
      const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
      const r = i % 2 === 0 ? 0.012 : -0.008;
      bm *= 1 + r;
      a *= 1 + r * 1.2;
      b *= 1 - r * 0.5;
      bench.push({ date, close: bm });
      stockA.push({ date, close: a });
      stockB.push({ date, close: b });
    }
    const q = computePortfolioQuant(
      [
        { symbol: 'A.NS', weight: 0.6, value: 600000, bars: stockA },
        { symbol: 'B.NS', weight: 0.4, value: 400000, bars: stockB },
      ],
      bench
    );
    expect(q.status).toBe('ok');
    expect(q.alignedDays).toBe(64);
    expect(q.betaVsNifty).not.toBeNull();
    expect(q.var95OneDay).toBeGreaterThan(0);
    expect(q.cvar95OneDay).toBeGreaterThanOrEqual(q.var95OneDay as number);
    expect(q.correlationMatrix[0][0]).toBe(1);
    expect(q.correlationMatrix[0][1]).toBeLessThan(0);
  });

  it('detects direct-equity vs MF look-through concentration and TER drag', () => {
    const xray = computeOverlapXRay(
      [{ symbol: 'HDFCBANK.NS', value: 120000 }],
      [
        {
          schemeCode: '119551',
          schemeName: 'Nifty 50 Index Reg',
          value: 880000,
          terPct: 0.9,
          benchmarkTerPct: 0.2,
          asOfMonth: '2026-11',
          topHoldings: [{ symbol: 'HDFCBANK', weightPct: 11 }],
        },
      ]
    );
    expect(xray.exposures[0].symbol).toBe('HDFCBANK');
    expect(xray.exposures[0].effectiveWeightPct).toBeCloseTo(21.68, 1);
    expect(xray.concentratedAlerts).toHaveLength(1);
    expect(xray.estimatedAnnualTerDragInr).toBeCloseTo(6160, 1);
  });
});

describe('FIFO Tax-Lot Engine, Tradebook Parser & Section 234B/234C', () => {
  it('parses Zerodha/Groww tradebook CSV and matches FIFO lots, intraday, and unmatched sells safely', () => {
    const csv = [
      'symbol,isin,trade_date,trade_type,quantity,price',
      'INFY,INE009A01021,2024-01-10,buy,10,1400',
      'INFY,INE009A01021,2025-05-01,buy,10,1600',
      'INFY,INE009A01021,2025-06-01,sell,12,1800',
      'TCS,INE467B01029,2025-06-02,buy,5,3900',
      'TCS,INE467B01029,2025-06-02,sell,5,3950',
      'RELIANCE,INE002A01018,2025-06-03,sell,4,2900',
    ].join('\n');

    const fills = parseBrokerTradebookCsv(csv);
    expect(fills).toHaveLength(6);

    const report = computeFifoTaxLots(fills, {
      asOfDate: '2026-04-20',
      currentPrices: { INFY: 1900 },
    });
    expect(report.totals.ltcgEquity).toBe(4000); // 10 * (1800 - 1400)
    expect(report.totals.stcgEquity).toBe(400);  // 2 * (1800 - 1600)
    expect(report.totals.intradaySpeculative).toBe(250); // 5 * (3950 - 3900)
    expect(report.unmatchedSellQuantityBySymbol.RELIANCE).toBe(4);
    expect(report.openLots).toHaveLength(1);
    expect(report.openLots[0].waitForLtcgAlert).toBe(true); // 354 days held -> 12 days to LTCG!
  });

  it('computes Section 234C safe-harbor & Section 234B interest accurately', () => {
    const exempt = computeAdvanceTaxShortfall({
      assessedTaxAfterTds: 9500,
      paidCumulativeByQuarter: [0, 0, 0, 0],
    });
    expect(exempt.applicable).toBe(false);

    const res = computeAdvanceTaxShortfall({
      assessedTaxAfterTds: 100000,
      paidCumulativeByQuarter: [12000, 30000, 75000, 80000], // Q1 safe harbor met (12%), Q2 short, Q3 met, Q4 short -> 234B triggers
      monthsDelayAfterMarch: 2,
    });
    expect(res.applicable).toBe(true);
    expect(res.section234C[0].safeHarborMet).toBe(true);
    expect(res.section234C[0].interest).toBe(0);
    expect(res.section234C[1].safeHarborMet).toBe(false);
    expect(res.section234C[1].shortfall).toBe(15000);
    expect(res.section234C[1].interest).toBe(450); // 15000 * 1% * 3
    expect(res.section234BShortfall).toBe(20000);
    expect(res.section234BInterest).toBe(400); // 20000 * 1% * 2
  });
});

describe('90-day cashflow forecaster & anomaly engine', () => {
  it('flags crunch dates and bill-shock days cleanly', () => {
    const forecast = forecastCashflow90d({
      startDate: '2026-12-01',
      startingBalance: 40000,
      safetyBuffer: 20000,
      recurring: [
        { label: 'Rent', amount: 28000, type: 'debit', frequency: 'monthly', nextDueDate: '2026-12-05' },
        { label: 'Salary', amount: 80000, type: 'credit', frequency: 'monthly', nextDueDate: '2026-12-28' },
      ],
      recentTransactions: [
        { date: '2026-11-01', amount: 500, type: 'debit' },
        { date: '2026-11-02', amount: 450, type: 'debit' },
        { date: '2026-11-03', amount: 600, type: 'debit' },
      ],
    });
    expect(forecast.days).toHaveLength(90);
    expect(forecast.crunchDates.length).toBeGreaterThan(0);
    expect(forecast.billShockDays.length).toBeGreaterThan(0);
  });

  it('detects category spikes, silent subscription hikes, drift, concentration, and holidays', () => {
    const signals = detectFinancialAnomalies({
      categories: [{ category: 'Dining', mtdSpend: 9500, trailingMonthlyMedians: [4000, 4500, 5000] }],
      subscriptions: [{ merchant: 'Netflix', previousAmount: 499, latestAmount: 649 }],
      holdings: [{ symbol: 'HDFCBANK', currentPct: 45, targetPct: 20, sector: 'Banking' }],
      upcomingHoliday: { date: '2027-01-26', name: 'Republic Day' },
    });
    const codes = signals.map((s) => s.code);
    expect(codes).toContain('category_spike');
    expect(codes).toContain('subscription_hike');
    expect(codes).toContain('portfolio_drift');
    expect(codes).toContain('sector_concentration');
    expect(codes).toContain('upcoming_holiday');
  });
});
