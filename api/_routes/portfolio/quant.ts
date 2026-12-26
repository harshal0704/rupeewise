import { requireAuth } from '../../_lib/auth';
import { getDb } from '../../_lib/db';
import { requireMethod, withHandler } from '../../_lib/http';
import { getHistory } from '../../_lib/marketProviders';
import { asNumber, asString, type DbRow, yahooSymbol } from '../../_lib/rest';
import { computeOverlapXRay, computePortfolioQuant, type PriceBar } from '../../../lib/portfolioQuant';

/**
 * Curated, versioned top-10 constituent dataset (Decision 4A — zero paid API vendor lock-in).
 * Explicitly tagged with `asOfMonth` so UI always displays disclosure freshness.
 */
const CURATED_MF_DISCLOSURES: Record<
  string,
  { schemeName: string; terPct: number; asOfMonth: string; topHoldings: Array<{ symbol: string; weightPct: number }> }
> = {
  '120716': {
    schemeName: 'UTI Nifty 50 Index Fund (Direct)',
    terPct: 0.21,
    asOfMonth: '2026-11',
    topHoldings: [
      { symbol: 'HDFCBANK', weightPct: 11.4 },
      { symbol: 'RELIANCE', weightPct: 9.2 },
      { symbol: 'ICICIBANK', weightPct: 8.1 },
      { symbol: 'INFY', weightPct: 5.9 },
      { symbol: 'TCS', weightPct: 3.9 },
      { symbol: 'BHARTIARTL', weightPct: 3.8 },
      { symbol: 'LT', weightPct: 3.7 },
      { symbol: 'ITC', weightPct: 3.6 },
      { symbol: 'SBIN', weightPct: 3.1 },
      { symbol: 'AXISBANK', weightPct: 2.9 },
    ],
  },
  '122639': {
    schemeName: 'Parag Parikh Flexi Cap Fund (Direct)',
    terPct: 0.63,
    asOfMonth: '2026-11',
    topHoldings: [
      { symbol: 'HDFCBANK', weightPct: 8.1 },
      { symbol: 'BAJAJHLDNG', weightPct: 6.9 },
      { symbol: 'COALINDIA', weightPct: 6.0 },
      { symbol: 'POWERGRID', weightPct: 5.7 },
      { symbol: 'ITC', weightPct: 5.3 },
      { symbol: 'ICICIBANK', weightPct: 4.8 },
      { symbol: 'MSFT', weightPct: 5.4 },
      { symbol: 'GOOGL', weightPct: 5.1 },
      { symbol: 'META', weightPct: 3.6 },
      { symbol: 'HCLTECH', weightPct: 3.1 },
    ],
  },
};

function toBars(candles: Array<{ date?: string; close?: number }>): PriceBar[] {
  return candles
    .filter((c) => c.date && typeof c.close === 'number' && Number.isFinite(c.close) && c.close > 0)
    .map((c) => ({ date: String(c.date).slice(0, 10), close: c.close as number }));
}

export default withHandler(async (req, _res) => {
  requireMethod(req, 'GET');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  const rows = (await sql`
    select symbol, name, type, exchange, scheme_code, quantity, avg_price
    from public.portfolio_holdings
    where user_id = ${userId}
  `) as DbRow[];

  const stockRows = rows.filter((r) => String(r.type ?? '') !== 'mutual_fund');
  const mfRows = rows.filter((r) => String(r.type ?? '') === 'mutual_fund');

  const directStocks = stockRows.map((r) => ({
    symbol: yahooSymbol(String(r.symbol ?? ''), asString(r.exchange)),
    value: asNumber(r.quantity) * asNumber(r.avg_price),
  }));

  const mfDisclosures = mfRows
    .map((r) => {
      const code = String(r.scheme_code ?? r.symbol ?? '');
      const known = CURATED_MF_DISCLOSURES[code];
      if (!known) return null;
      return {
        schemeCode: code,
        schemeName: known.schemeName,
        value: asNumber(r.quantity) * asNumber(r.avg_price),
        terPct: known.terPct,
        benchmarkTerPct: 0.2,
        asOfMonth: known.asOfMonth,
        topHoldings: known.topHoldings,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const overlap = computeOverlapXRay(directStocks, mfDisclosures);

  // Fetch cached 1Y history for benchmark + top 10 equities (fail gracefully -> insufficient_history).
  const totalStockValue = directStocks.reduce((s, d) => s + d.value, 0);
  const topStocks = [...directStocks].sort((a, b) => b.value - a.value).slice(0, 10);
  const benchHist = await getHistory('^NSEI', '1y', '1d', {}).catch(() => null);
  const stockHists = await Promise.all(
    topStocks.map(async (s) => ({
      stock: s,
      hist: await getHistory(s.symbol, '1y', '1d', {}).catch(() => null),
    }))
  );

  const quant = computePortfolioQuant(
    stockHists.map(({ stock, hist }) => ({
      symbol: stock.symbol,
      weight: totalStockValue > 0 ? stock.value / totalStockValue : 0,
      value: stock.value,
      bars: hist ? toBars(hist.candles) : [],
    })),
    benchHist ? toBars(benchHist.candles) : []
  );

  return {
    quant,
    overlap,
    disclosureNote: 'MF overlap uses curated top-10 disclosures explicitly stamped with asOfMonth. Values are indicative.',
  };
});
