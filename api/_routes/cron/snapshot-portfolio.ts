import { getDb } from '../../_lib/db';
import { getMutualFund, getQuotes } from '../../_lib/marketProviders';
import { getHeader, HttpError, requireMethod, withHandler } from '../../_lib/http';
import { asNumber, yahooSymbol } from '../../_lib/rest';

type Row = Record<string, any>;

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) throw new HttpError(503, 'Cron secret is not configured', 'CRON_NOT_CONFIGURED');
  const auth = getHeader(req, 'authorization')?.trim();
  if (auth !== `Bearer ${secret}`) throw new HttpError(401, 'Unauthorized', 'UNAUTHORIZED');

  const sql = getDb();
  const profiles = await sql`select id as user_id from public.profiles` as Row[];
  if (profiles.length === 0) {
    return {
      date: new Date().toISOString().slice(0, 10),
      usersProcessed: 0,
      snapshotsWritten: 0,
      failed: 0,
      isStale: false,
      generatedAt: new Date().toISOString(),
    };
  }

  let snapshotsWritten = 0;
  let failed = 0;
  let overallStale = false;

  for (const profile of profiles) {
    const userId = String(profile.user_id);
    try {
      const [accounts, loans, holdings] = await Promise.all([
        sql`select account_type, balance from public.bank_accounts where user_id = ${userId}` as Promise<Row[]>,
        sql`select outstanding, emi from public.loans where user_id = ${userId}` as Promise<Row[]>,
        sql`select symbol, type, exchange, scheme_code, quantity, avg_price from public.portfolio_holdings where user_id = ${userId}` as Promise<Row[]>,
      ]);

      let cash = 0;
      let liabilities = 0;
      for (const account of accounts) {
        const balance = asNumber(account.balance);
        if (String(account.account_type).toLowerCase() === 'credit_card') liabilities += balance;
        else cash += balance;
      }
      for (const loan of loans) liabilities += asNumber(loan.outstanding);

      const stockHoldings = holdings.filter((h) => String(h.type).toLowerCase() !== 'mutual_fund');
      const mfHoldings = holdings.filter((h) => String(h.type).toLowerCase() === 'mutual_fund');
      const stockSymbols = [...new Set(stockHoldings.map((h) => yahooSymbol(String(h.symbol), h.exchange ? String(h.exchange) : null)).filter(Boolean))];

      let quotes: Awaited<ReturnType<typeof getQuotes>> = [];
      try {
        quotes = stockSymbols.length ? await getQuotes(stockSymbols, {}) : [];
      } catch {
        quotes = [];
        overallStale = true;
      }
      const quoteBySymbol = new Map(quotes.map((q) => [q.symbol, q]));

      let totalValue = 0;
      let totalInvested = 0;
      let dayChange = 0;

      for (const holding of stockHoldings) {
        const quantity = asNumber(holding.quantity);
        const avgPrice = asNumber(holding.avg_price);
        const rawSymbol = String(holding.symbol);
        const normalized = yahooSymbol(rawSymbol, holding.exchange ? String(holding.exchange) : null);
        const quote = quoteBySymbol.get(normalized) ?? quoteBySymbol.get(rawSymbol);
        const livePrice = typeof quote?.price === 'number' ? quote.price : null;
        if (livePrice === null) {
          overallStale = true;
          totalValue += quantity * avgPrice;
        } else {
          totalValue += quantity * livePrice;
          if (typeof quote.change === 'number') dayChange += quantity * quote.change;
          if (quote.isStale) overallStale = true;
        }
        totalInvested += quantity * avgPrice;
      }

      for (const holding of mfHoldings) {
        const quantity = asNumber(holding.quantity);
        const avgPrice = asNumber(holding.avg_price);
        const code = String(holding.scheme_code ?? holding.symbol);
        let nav: number | null = null;
        try {
          const fund = await getMutualFund(code, {});
          nav = typeof fund.nav === 'number' ? fund.nav : null;
          if (fund.isStale) overallStale = true;
        } catch {
          overallStale = true;
        }
        totalValue += quantity * (nav ?? avgPrice);
        totalInvested += quantity * avgPrice;
        if (nav === null) overallStale = true;
      }

      const netWorth = totalValue + cash - liabilities;
      const previousValue = totalValue - dayChange;
      const dayChangePercent = previousValue > 0
        ? Math.round((dayChange / previousValue) * 100 * 100) / 100
        : 0;
      const now = new Date();
      const date = now.toISOString().slice(0, 10);

      await sql`
        insert into public.portfolio_snapshots (
          user_id, total_value, total_invested, cash_balance, liabilities,
          net_worth, day_change, day_change_percent, snapshot_date
        ) values (
          ${userId}, ${totalValue}, ${totalInvested}, ${cash}, ${liabilities},
          ${netWorth}, ${dayChange}, ${dayChangePercent}, ${date}
        )
        on conflict (user_id, snapshot_date) do update set
          total_value = excluded.total_value,
          total_invested = excluded.total_invested,
          cash_balance = excluded.cash_balance,
          liabilities = excluded.liabilities,
          net_worth = excluded.net_worth,
          day_change = excluded.day_change,
          day_change_percent = excluded.day_change_percent,
          created_at = portfolio_snapshots.created_at
      `;
      snapshotsWritten += 1;
    } catch {
      failed += 1;
      overallStale = true;
    }
  }

  const now = new Date();
  return {
    date: now.toISOString().slice(0, 10),
    usersProcessed: profiles.length,
    snapshotsWritten,
    failed,
    isStale: overallStale,
    generatedAt: now.toISOString(),
  };
});
