import { z } from 'zod';
import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import { HttpError, parseBody, requireMethod, withHandler } from '../_lib/http';
import { getMutualFund, getQuotes, type MarketQuote } from '../_lib/marketProviders';
import { mapHoldingView } from '../_lib/rowMappers';
import {
  asNumber,
  asString,
  resolveIdFromRequest,
  toIsoDate,
} from '../_lib/rest';
import {
  analyzePortfolioConcentration,
  computeHoldingMetrics,
  computeXIRR,
  type ConcentrationHolding,
} from '../../lib/portfolioMath';
import { holdingInputSchema, holdingPatchSchema } from '../../lib/validators';

type Row = Record<string, unknown>;

const patchSchema = holdingPatchSchema.extend({ id: z.string().uuid() });

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function yahooSymbol(symbol: string, exchange: string | null): string {
  const raw = symbol.trim().toUpperCase();
  if (!raw) return raw;
  if (raw.startsWith('^') || raw.includes('.')) return raw;
  if (exchange === 'BSE') return `${raw}.BO`;
  if (exchange === 'NSE') return `${raw}.NS`;
  return raw;
}

function defaultExchange(type: string, exchange: string | undefined | null): string {
  if (exchange) return exchange;
  return type === 'mutual_fund' ? 'AMFI' : 'NSE';
}

export default withHandler(async (req, _res) => {
  const method = requireMethod(req, 'GET', 'POST', 'PATCH', 'DELETE');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  if (method === 'GET') {
    const rows = (await sql`
      select * from public.portfolio_holdings
      where user_id = ${userId}
      order by created_at asc
    `) as Row[];
    const now = new Date();

    const stockRows: Row[] = [];
    const fundRows: Row[] = [];
    for (const row of rows) {
      const type = String(row.type ?? 'stock').toLowerCase();
      const exchange = asString(row.exchange)?.toUpperCase() ?? null;
      if (type === 'mutual_fund' || exchange === 'AMFI' || row.scheme_code) {
        fundRows.push(row);
      } else {
        stockRows.push(row);
      }
    }

    const symbols = [
      ...new Set(
        stockRows.map((row) =>
          yahooSymbol(String(row.symbol ?? ''), asString(row.exchange)?.toUpperCase() ?? null)
        )
      ),
    ].filter(Boolean);

    const [quotes, funds] = await Promise.all([
      symbols.length > 0
        ? getQuotes(symbols, { now }).catch(() => [])
        : Promise.resolve([]),
      Promise.all(
        fundRows.map(async (row) => {
          const code = row.scheme_code ?? row.symbol;
          try {
            return await getMutualFund(String(code), { now });
          } catch {
            return null;
          }
        })
      ),
    ]);

    const quoteBySymbol = new Map<string, MarketQuote>(
      quotes.map((q) => [q.symbol, q])
    );
    let isStale = false;
    const asOfCandidates: string[] = [];
    const cashflows: Array<{ amount: number; date: Date }> = [];
    const concentrationInput: ConcentrationHolding[] = [];

    let totalInvested = 0;
    let totalCurrentValue = 0;
    let pricedCount = 0;
    let unpricedCount = 0;
    let dayChange = 0;
    let dayChangeKnown = false;

    const decorated = new Map<string, Record<string, unknown>>();

    for (const row of stockRows) {
      const exchange = asString(row.exchange)?.toUpperCase() ?? 'NSE';
      const symbol = yahooSymbol(String(row.symbol ?? ''), exchange);
      const quote = quoteBySymbol.get(symbol);
      if (quote?.isStale) isStale = true;
      if (quote?.asOf) asOfCandidates.push(quote.asOf);
      const currentPrice =
        quote?.price !== null && quote?.price !== undefined && Number.isFinite(quote.price)
          ? quote.price
          : null;
      const quantity = asNumber(row.quantity);
      const avgPrice = asNumber(row.avg_price);
      const metrics = computeHoldingMetrics({ quantity, avgPrice, currentPrice });
      const currentValue = metrics.currentValue;
      const investedValue = metrics.investedValue;

      totalInvested += investedValue;
      if (currentValue !== null) {
        totalCurrentValue += currentValue;
        pricedCount += 1;
      } else {
        unpricedCount += 1;
      }
      if (quote?.change !== null && quote?.change !== undefined) {
        dayChange += quote.change * quantity;
        dayChangeKnown = true;
      }

      const acquiredAt = toIsoDate(row.acquired_at);
      if (acquiredAt && currentPrice !== null && quantity > 0) {
        cashflows.push({
          amount: -(quantity * avgPrice),
          date: new Date(`${acquiredAt}T00:00:00.000Z`),
        });
        cashflows.push({
          amount: quantity * currentPrice,
          date: now,
        });
      }

      const base = mapHoldingView(row);
      const enriched = {
        ...base,
        currency: quote?.currency ?? 'INR',
        investedValue,
        currentPrice,
        currentValue,
        pnl: metrics.pnl,
        pnlPct: metrics.pnlPct,
        dayChange:
          quote?.change !== null && quote?.change !== undefined
            ? round2(quote.change * quantity)
            : null,
        dayChangePercent: quote?.changePercent ?? null,
        asOf: quote?.asOf ?? null,
        source: quote?.source ?? null,
        isStale: quote?.isStale ?? false,
        priceStatus: quote?.status ?? 'unavailable',
        quote: quote ?? null,
      };
      decorated.set(String(row.id), enriched);
      concentrationInput.push({
        symbol: String(row.symbol ?? symbol),
        name: asString(row.name) ?? undefined,
        sector: asString(row.sector),
        currentValue: currentValue ?? investedValue,
        targetAllocationPct:
          row.target_allocation_pct === null || row.target_allocation_pct === undefined
            ? null
            : asNumber(row.target_allocation_pct),
      });
    }

    for (let i = 0; i < fundRows.length; i++) {
      const row = fundRows[i];
      const fund = funds[i];
      if (fund?.isStale) isStale = true;
      if (fund?.asOf) asOfCandidates.push(fund.asOf);
      const currentPrice =
        fund?.nav !== null && fund?.nav !== undefined && Number.isFinite(fund.nav)
          ? fund.nav
          : null;
      const quantity = asNumber(row.quantity);
      const avgPrice = asNumber(row.avg_price);
      const metrics = computeHoldingMetrics({ quantity, avgPrice, currentPrice });
      const currentValue = metrics.currentValue;
      const investedValue = metrics.investedValue;

      totalInvested += investedValue;
      if (currentValue !== null) {
        totalCurrentValue += currentValue;
        pricedCount += 1;
      } else {
        unpricedCount += 1;
      }

      const acquiredAt = toIsoDate(row.acquired_at);
      if (acquiredAt && currentPrice !== null && quantity > 0) {
        cashflows.push({
          amount: -(quantity * avgPrice),
          date: new Date(`${acquiredAt}T00:00:00.000Z`),
        });
        cashflows.push({
          amount: quantity * currentPrice,
          date: now,
        });
      }

      const base = mapHoldingView(row);
      const enriched = {
        ...base,
        currency: 'INR',
        investedValue,
        currentPrice,
        currentValue,
        pnl: metrics.pnl,
        pnlPct: metrics.pnlPct,
        dayChange: null,
        dayChangePercent: null,
        asOf: fund?.asOf ?? null,
        source: fund?.source ?? 'amfi',
        isStale: fund?.isStale ?? false,
        priceStatus: fund?.status === 'ok' ? 'delayed' : 'unavailable',
        navDate: fund?.navDate ?? null,
        quote: fund
          ? {
              schemeCode: fund.schemeCode,
              schemeName: fund.schemeName,
              nav: fund.nav,
              navDate: fund.navDate,
              asOf: fund.asOf,
              source: fund.source,
              status: fund.status,
              isStale: fund.isStale,
            }
          : null,
      };
      decorated.set(String(row.id), enriched);
      concentrationInput.push({
        symbol: String(row.symbol ?? row.scheme_code ?? ''),
        name: asString(row.name) ?? undefined,
        sector: asString(row.sector) ?? 'Mutual Funds',
        currentValue: currentValue ?? investedValue,
        targetAllocationPct:
          row.target_allocation_pct === null || row.target_allocation_pct === undefined
            ? null
            : asNumber(row.target_allocation_pct),
      });
    }

    const holdings = rows
      .map((row) => decorated.get(String(row.id)))
      .filter(Boolean) as Record<string, unknown>[];
    const totalPnl = round2(totalCurrentValue - totalInvested);
    const totalPnlPercent = totalInvested > 0 ? round2((totalPnl / totalInvested) * 100) : 0;
    const xirr = computeXIRR(cashflows);
    const asOf = asOfCandidates.sort().at(-1) ?? null;

    return {
      holdings,
      summary: {
        count: holdings.length,
        totalInvested: round2(totalInvested),
        totalCurrentValue: round2(totalCurrentValue),
        totalPnl,
        totalPnlPercent,
        dayChange: dayChangeKnown ? round2(dayChange) : null,
        dayChangePercent:
          dayChangeKnown && totalCurrentValue - dayChange > 0
            ? round2((dayChange / (totalCurrentValue - dayChange)) * 100)
            : null,
        xirrPct: xirr === null ? null : round2(xirr * 100),
        pricedCount,
        unpricedCount,
      },
      concentration: analyzePortfolioConcentration(concentrationInput),
      isStale,
      asOf,
      generatedAt: now.toISOString(),
    };
  }

  if (method === 'POST') {
    const input = await parseBody(req, holdingInputSchema);
    const type = input.type;
    const exchange = defaultExchange(type, input.exchange);
    const schemeCode =
      input.schemeCode ?? (exchange === 'AMFI' ? input.symbol : null);
    const rows = (await sql`
      insert into public.portfolio_holdings (
        user_id, symbol, name, type, exchange, scheme_code, sector, isin,
        quantity, avg_price, acquired_at, target_allocation_pct, is_sample
      )
      values (
        ${userId}, ${input.symbol}, ${input.name ?? input.symbol}, ${type},
        ${exchange}, ${schemeCode}, ${input.sector ?? null}, ${input.isin ?? null},
        ${input.quantity}, ${input.avgPrice}, ${input.acquiredAt ?? null}::date,
        ${input.targetAllocationPct ?? null}, ${Boolean(input.isSample)}
      )
      on conflict (user_id, symbol, exchange) do update set
        name = excluded.name,
        type = excluded.type,
        scheme_code = excluded.scheme_code,
        sector = excluded.sector,
        isin = excluded.isin,
        quantity = excluded.quantity,
        avg_price = excluded.avg_price,
        acquired_at = excluded.acquired_at,
        target_allocation_pct = excluded.target_allocation_pct,
        is_sample = excluded.is_sample,
        updated_at = now()
      returning *
    `) as Row[];
    return { holding: mapHoldingView(rows[0]) };
  }

  if (method === 'PATCH') {
    const input = await parseBody(req, patchSchema);
    const existingRows = (await sql`
      select * from public.portfolio_holdings
      where id = ${input.id} and user_id = ${userId}
      limit 1
    `) as Row[];
    const existing = existingRows[0];
    if (!existing) throw new HttpError(404, 'Holding not found', 'NOT_FOUND');

    const merged = {
      symbol: input.symbol ?? existing.symbol,
      name: input.name ?? existing.name ?? input.symbol ?? existing.symbol,
      type: input.type ?? existing.type ?? 'stock',
      exchange:
        input.exchange ??
        (input.type === 'mutual_fund' && existing.exchange !== 'AMFI'
          ? 'AMFI'
          : existing.exchange ??
            defaultExchange(String(input.type ?? existing.type ?? 'stock'), null)),
      scheme_code:
        input.schemeCode !== undefined
          ? input.schemeCode
          : existing.scheme_code ?? null,
      sector: input.sector !== undefined ? input.sector : existing.sector ?? null,
      isin: input.isin !== undefined ? input.isin : existing.isin ?? null,
      quantity:
        input.quantity !== undefined ? input.quantity : asNumber(existing.quantity),
      avg_price:
        input.avgPrice !== undefined ? input.avgPrice : asNumber(existing.avg_price),
      acquired_at:
        input.acquiredAt !== undefined
          ? input.acquiredAt
          : toIsoDate(existing.acquired_at),
      target_allocation_pct:
        input.targetAllocationPct !== undefined
          ? input.targetAllocationPct
          : existing.target_allocation_pct ?? null,
      is_sample:
        input.isSample !== undefined ? input.isSample : Boolean(existing.is_sample),
    };

    const rows = (await sql`
      update public.portfolio_holdings
      set symbol = ${merged.symbol},
          name = ${merged.name},
          type = ${merged.type},
          exchange = ${merged.exchange},
          scheme_code = ${merged.scheme_code},
          sector = ${merged.sector},
          isin = ${merged.isin},
          quantity = ${merged.quantity},
          avg_price = ${merged.avg_price},
          acquired_at = ${merged.acquired_at}::date,
          target_allocation_pct = ${merged.target_allocation_pct},
          is_sample = ${merged.is_sample},
          updated_at = now()
      where id = ${input.id} and user_id = ${userId}
      returning *
    `) as Row[];
    if (!rows[0]) throw new HttpError(404, 'Holding not found', 'NOT_FOUND');
    return { holding: mapHoldingView(rows[0]) };
  }

  const id = await resolveIdFromRequest(req);
  const deleted = (await sql`
    delete from public.portfolio_holdings
    where id = ${id} and user_id = ${userId}
    returning id
  `) as Row[];
  if (!deleted[0]) throw new HttpError(404, 'Holding not found', 'NOT_FOUND');
  return { deleted: true, id };
});
