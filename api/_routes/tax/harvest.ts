import { requireAuth } from '../../_lib/auth';
import { getDb } from '../../_lib/db';
import {
  getQueryParam,
  requireMethod,
  withHandler,
} from '../../_lib/http';
import {
  getMutualFund,
  getQuotes,
  type MarketQuote,
} from '../../_lib/marketProviders';
import {
  asBoolean,
  asNumber,
  asString,
  currentFinancialYearIST,
  parseJsonObject,
  toIsoDate,
  validationError,
} from '../../_lib/rest';
import {
  SUPPORTED_FYS,
  scanTaxLossHarvesting,
  type TLHHoldingInput,
} from '../../../lib/taxEngine';

type Row = Record<string, unknown>;

function yahooSymbol(symbol: string, exchange: string | null): string {
  const raw = symbol.trim().toUpperCase();
  if (!raw) return raw;
  if (raw.startsWith('^') || raw.includes('.')) return raw;
  if (exchange === 'BSE') return `${raw}.BO`;
  if (exchange === 'NSE') return `${raw}.NS`;
  return raw;
}

function realizedFromTaxRecord(incomeRaw: unknown): number {
  const income = parseJsonObject(incomeRaw);
  const cg = parseJsonObject(
    income.capitalGains ?? income.capital_gains ?? income.capitalgains
  );
  const ltcg = asNumber(cg.ltcg ?? cg.longTerm ?? income.ltcg, 0);
  return Math.max(0, ltcg);
}

export default withHandler(async (req, _res) => {
  requireMethod(req, 'GET');
  const { userId } = await requireAuth(req);
  const sql = getDb();
  const now = new Date();

  const fyRaw = (getQueryParam(req, 'fy') ?? getQueryParam(req, 'financialYear'))?.trim();
  const financialYear = fyRaw || currentFinancialYearIST(now);
  if (!(SUPPORTED_FYS as readonly string[]).includes(financialYear)) {
    throw validationError(
      'fy',
      `fy must be one of ${SUPPORTED_FYS.join(', ')}`
    );
  }

  const realizedParam = getQueryParam(req, 'realizedLtcgYtd')?.trim();
  let realizedOverride: number | null = null;
  if (realizedParam !== undefined && realizedParam !== '') {
    const parsed = Number(realizedParam);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw validationError(
        'realizedLtcgYtd',
        'realizedLtcgYtd must be a non-negative number'
      );
    }
    realizedOverride = parsed;
  }

  const holdings = (await sql`
    select id, symbol, name, type, exchange, scheme_code, quantity, avg_price, acquired_at
    from public.portfolio_holdings
    where user_id = ${userId}
    order by symbol asc
  `) as Row[];

  const taxRows = (await sql`
    select income, deductions, regime_override
    from public.tax_records
    where user_id = ${userId}
      and financial_year = ${financialYear}
    limit 1
  `) as Row[];

  const realizedLtcgYtd =
    realizedOverride ?? realizedFromTaxRecord(taxRows[0]?.income);

  const stockRows: Row[] = [];
  const fundRows: Row[] = [];
  for (const row of holdings ?? []) {
    const type = String(row.type ?? '').toLowerCase();
    const exchange = asString(row.exchange)?.toUpperCase() ?? null;
    const schemeCode = row.scheme_code ? String(row.scheme_code) : null;
    if (type === 'mutual_fund' || exchange === 'AMFI' || schemeCode) {
      fundRows.push(row);
    } else {
      stockRows.push(row);
    }
  }

  let isStale = false;

  // Fetch stock/ETF quotes in a single batch, and AMFI NAVs in parallel.
  const stockSymbols = [
    ...new Set(
      stockRows.map((row) =>
        yahooSymbol(String(row.symbol ?? ''), asString(row.exchange))
      )
    ),
  ].filter(Boolean);

  const quotesPromise: Promise<MarketQuote[]> =
    stockSymbols.length > 0
      ? getQuotes(stockSymbols, { now }).catch(() => [])
      : Promise.resolve([]);

  const fundDetailsPromise = Promise.all(
    fundRows.map(async (row) => {
      const code = row.scheme_code || row.symbol;
      try {
        return await getMutualFund(String(code), { now });
      } catch {
        return null;
      }
    })
  );

  const [quotes, fundDetails] = await Promise.all([
    quotesPromise,
    fundDetailsPromise,
  ]);

  const quoteBySymbol = new Map<string, MarketQuote>();
  for (const quote of quotes) {
    quoteBySymbol.set(quote.symbol, quote);
    if (quote.isStale) isStale = true;
  }

  const inputs: TLHHoldingInput[] = [];
  const unpricedHoldings: string[] = [];
  let pricedHoldings = 0;

  for (const row of stockRows) {
    const symbol = yahooSymbol(String(row.symbol ?? ''), asString(row.exchange));
    const quote = quoteBySymbol.get(symbol);
    const currentPrice = quote?.price ?? null;
    if (quote?.isStale) isStale = true;
    if (currentPrice !== null && Number.isFinite(currentPrice) && currentPrice > 0) {
      pricedHoldings += 1;
    } else {
      unpricedHoldings.push(String(row.symbol ?? symbol));
    }
    inputs.push({
      symbol: String(row.symbol ?? symbol),
      name: asString(row.name) ?? undefined,
      quantity: asNumber(row.quantity),
      avgPrice: asNumber(row.avg_price),
      currentPrice,
      acquiredAt: toIsoDate(row.acquired_at) ?? undefined,
      assetType: asString(row.type) ?? 'stock',
    });
  }

  for (let i = 0; i < fundRows.length; i++) {
    const row = fundRows[i];
    const fund = fundDetails[i];
    const currentPrice = fund?.nav ?? null;
    if (fund?.isStale) isStale = true;
    if (currentPrice !== null && Number.isFinite(currentPrice) && currentPrice > 0) {
      pricedHoldings += 1;
    } else {
      unpricedHoldings.push(String(row.name ?? row.scheme_code ?? row.symbol ?? ''));
    }
    inputs.push({
      symbol: String(row.symbol ?? row.scheme_code ?? ''),
      name: asString(row.name) ?? fund?.schemeName ?? undefined,
      quantity: asNumber(row.quantity),
      avgPrice: asNumber(row.avg_price),
      currentPrice,
      acquiredAt: toIsoDate(row.acquired_at) ?? undefined,
      assetType: 'mutual_fund',
    });
  }

  const scan = scanTaxLossHarvesting(inputs, realizedLtcgYtd, now);
  const ltcgExemptionLimit = scan.ltcgExemptionUsed + scan.ltcgRoomRemaining;

  return {
    financialYear,
    asOf: now.toISOString(),
    realizedLtcgYtd,
    ltcgExemptionLimit,
    ltcgExemptionUsed: scan.ltcgExemptionUsed,
    ltcgRoomRemaining: scan.ltcgRoomRemaining,
    candidates: scan.candidates,
    totalPotentialSavings: scan.totalPotentialSavings,
    holdingsScanned: inputs.length,
    pricedHoldings,
    unpricedHoldings,
    sources: { stocks: 'yahoo', mutualFunds: 'amfi' },
    isStale,
  };
});
