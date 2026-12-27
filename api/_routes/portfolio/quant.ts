import { requireAuth } from '../../_lib/auth';
import { getDb } from '../../_lib/db';
import { requireMethod, withHandler } from '../../_lib/http';
import { getHistory, getMutualFund, getQuotes } from '../../_lib/marketProviders';
import { asNumber, asString, type DbRow, parseJsonArray, yahooSymbol } from '../../_lib/rest';
import { computeOverlapXRay, computePortfolioQuant, type PriceBar } from '../../../lib/portfolioQuant';

/**
 * Curated, versioned top-10 constituent dataset (Decision 4A — zero paid API vendor lock-in).
 * Explicitly tagged with `asOfMonth` so UI always displays disclosure freshness.
 * Merged with rows from `public.mf_top_holdings_cache` when present.
 */
interface DisclosureEntry {
  schemeName: string;
  terPct: number;
  asOfMonth: string;
  topHoldings: Array<{ symbol: string; weightPct: number }>;
}

const CURATED_MF_DISCLOSURES: Record<string, DisclosureEntry> = {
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

function toBars(candles: Array<{ time?: string; date?: string; close?: number }>): PriceBar[] {
  return candles
    .filter(
      (c) =>
        (c.time || c.date) &&
        typeof c.close === 'number' &&
        Number.isFinite(c.close) &&
        c.close > 0
    )
    .map((c) => ({ date: String(c.time ?? c.date).slice(0, 10), close: c.close as number }));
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

  const stockSymbols = stockRows
    .map((r) => yahooSymbol(String(r.symbol ?? ''), asString(r.exchange)))
    .filter(Boolean);
  const mfCodes = [...new Set(mfRows.map((r) => String(r.scheme_code ?? r.symbol ?? '')).filter(Boolean))];

  const [quotes, mfNavs, cachedDisclosuresRows] = await Promise.all([
    stockSymbols.length > 0 ? getQuotes(stockSymbols, {}).catch(() => []) : Promise.resolve([]),
    Promise.all(
      mfCodes.map(async (code) => ({
        code,
        detail: await getMutualFund(code, {}).catch(() => null),
      }))
    ),
    mfCodes.length > 0
      ? (sql`
          select scheme_code, scheme_name, ter_pct, as_of_month, top_holdings
          from public.mf_top_holdings_cache
          where scheme_code in (select jsonb_array_elements_text(${JSON.stringify(mfCodes)}::jsonb))
        ` as Promise<DbRow[]>).catch(() => [] as DbRow[])
      : Promise.resolve([] as DbRow[]),
  ]);

  const quotePriceMap = new Map(
    quotes
      .filter((q) => typeof q.price === 'number' && Number.isFinite(q.price) && q.price > 0)
      .map((q) => [q.symbol.toUpperCase(), q.price as number])
  );
  const mfNavMap = new Map(
    mfNavs
      .filter((m) => typeof m.detail?.nav === 'number' && Number.isFinite(m.detail.nav) && m.detail.nav > 0)
      .map((m) => [m.code, m.detail?.nav as number])
  );

  const disclosureMap = new Map<string, DisclosureEntry>(Object.entries(CURATED_MF_DISCLOSURES));
  for (const row of cachedDisclosuresRows) {
    const code = asString(row.scheme_code);
    const schemeName = asString(row.scheme_name);
    const asOfMonth = asString(row.as_of_month);
    if (!code || !schemeName || !asOfMonth) continue;
    const rawHoldings = parseJsonArray(row.top_holdings);
    const topHoldings = rawHoldings
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as Record<string, unknown>;
        const sym = asString(rec.symbol);
        const w = asNumber(rec.weightPct ?? rec.weight_pct, NaN);
        if (!sym || !Number.isFinite(w) || w < 0) return null;
        return { symbol: sym, weightPct: w };
      })
      .filter((x): x is { symbol: string; weightPct: number } => x !== null);
    disclosureMap.set(code, {
      schemeName,
      terPct: asNumber(row.ter_pct, 0.2),
      asOfMonth,
      topHoldings,
    });
  }

  let usedCostBasisFallback = false;
  const directStocks = stockRows.map((r) => {
    const sym = yahooSymbol(String(r.symbol ?? ''), asString(r.exchange));
    const qty = asNumber(r.quantity);
    const live = quotePriceMap.get(sym.toUpperCase());
    if (live === undefined) usedCostBasisFallback = true;
    return {
      symbol: sym,
      value: qty * (live ?? asNumber(r.avg_price)),
    };
  });

  const mfDisclosures = mfRows
    .map((r) => {
      const code = String(r.scheme_code ?? r.symbol ?? '');
      const known = disclosureMap.get(code);
      if (!known) return null;
      const qty = asNumber(r.quantity);
      const nav = mfNavMap.get(code);
      if (nav === undefined) usedCostBasisFallback = true;
      return {
        schemeCode: code,
        schemeName: known.schemeName,
        value: qty * (nav ?? asNumber(r.avg_price)),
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
    valuationBasis: usedCostBasisFallback ? 'mixed_or_cost_basis' : 'live_or_cached',
    disclosureNote: 'MF overlap uses curated/cached top-10 disclosures explicitly stamped with asOfMonth. Values are indicative.',
  };
});
