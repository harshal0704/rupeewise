import { z } from 'zod';
import { requireAuth } from '../../_lib/auth';
import { getDb } from '../../_lib/db';
import { fetchNews, getMutualFund, getQuotes } from '../../_lib/marketProviders';
import { enforceAiRateLimit, generateAiText, parseAiJson, requireAiConfig } from '../../_lib/ai';
import { requireMethod, withHandler } from '../../_lib/http';
import { asNumber, toIsoDate, yahooSymbol } from '../../_lib/rest';

type Row = Record<string, any>;

const briefSchema = z.object({
  headline: z.string().trim().min(1).max(300),
  summary: z.string().trim().min(1).max(3000),
  actionItems: z.array(z.string().trim().min(1).max(500)).min(1).max(5),
});

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');
  const { userId } = await requireAuth(req);
  const sql = getDb();

  await enforceAiRateLimit(res, {
    userId,
    endpoint: 'ai-brief',
    limit: 6,
    windowSeconds: 86400,
  });

  const [holdings, alerts, recurring] = await Promise.all([
    sql`select symbol, name, type, exchange, scheme_code, quantity, avg_price from public.portfolio_holdings where user_id = ${userId}` as Promise<Row[]>,
    sql`select id, symbol, exchange, condition, threshold, triggered_at, notes from public.price_alerts where user_id = ${userId} and is_triggered = true order by triggered_at desc limit 10` as Promise<Row[]>,
    sql`select id, merchant, amount, category, type, frequency, next_due_date, kind from public.recurring_transactions where user_id = ${userId} and is_active = true order by next_due_date asc` as Promise<Row[]>,
  ]);

  const stockSymbols = [...new Set(
    holdings
      .filter((h) => h.type !== 'mutual_fund')
      .map((h) => yahooSymbol(String(h.symbol), h.exchange ? String(h.exchange) : null))
      .filter(Boolean)
  )];
  const mfSymbols = [...new Set(holdings
    .filter((h) => h.type === 'mutual_fund')
    .map((h) => String(h.scheme_code ?? h.symbol))
    .filter((v) => v && v !== 'null'))];

  const stockQuotesPromise: Promise<Awaited<ReturnType<typeof getQuotes>>> = stockSymbols.length
    ? getQuotes(stockSymbols, {}).catch(() => [])
    : Promise.resolve([]);
  const fundMoversPromise: Promise<any[]> = Promise.all(
    mfSymbols.map(async (code) => {
      try {
        const fund = await getMutualFund(code, {});
        return {
          symbol: code,
          name: fund.schemeName,
          price: fund.nav,
          isStale: fund.isStale,
          status: fund.status,
          asOf: fund.navDate,
          currency: 'INR',
        };
      } catch {
        return { symbol: code, price: null, isStale: true, status: 'unavailable', asOf: null, currency: 'INR' };
      }
    })
  );
  const newsPromise = fetchNews({}).catch(() => ({
    items: [],
    sources: [],
    fetchedAt: new Date().toISOString(),
    status: 'unavailable',
    isStale: true,
  }));

  const [stockQuotes, fundMovers, newsResponse] = await Promise.all([
    stockQuotesPromise,
    fundMoversPromise,
    newsPromise,
  ]);

  const movers = stockQuotes.map((q) => ({
    symbol: q.symbol,
    name: q.name,
    price: q.price,
    changePercent: q.changePercent,
    isStale: q.isStale,
    status: q.status,
    asOf: q.asOf,
    currency: q.currency,
  })).concat(fundMovers);

  const triggeredAlerts = alerts.map((a) => ({
    id: String(a.id),
    symbol: String(a.symbol),
    exchange: String(a.exchange),
    condition: String(a.condition),
    threshold: asNumber(a.threshold),
    triggeredAt: toIsoDate(a.triggered_at),
    notes: a.notes ?? null,
  }));

  const now = new Date();
  const nowDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const upcoming = recurring
    .map((r) => {
      const nextDueDate = toIsoDate(r.next_due_date);
      const due = nextDueDate ? Date.parse(`${nextDueDate}T00:00:00.000Z`) : NaN;
      const daysUntil = Number.isFinite(due) ? Math.max(0, Math.round((due - nowDay) / 86_400_000)) : 0;
      return {
        id: String(r.id),
        merchant: String(r.merchant),
        amount: asNumber(r.amount),
        kind: String(r.kind),
        nextDueDate,
        daysUntil,
      };
    })
    .filter((item) => item.daysUntil >= 0 && item.daysUntil <= 14)
    .sort((a, b) => a.daysUntil - b.daysUntil)
    .slice(0, 10);

  const news = (newsResponse.items ?? [])
    .filter((item) => /^https:\/\//i.test(String(item.link)))
    .slice(0, 3)
    .map((item) => ({
      id: item.id,
      title: item.title,
      link: item.link,
      source: item.source,
      publishedAt: item.publishedAt,
      summary: item.summary,
    }));

  const isStale = stockQuotes.some((q) => q.isStale) || fundMovers.some((m) => m.isStale) || Boolean(newsResponse.isStale);

  let aiResult: z.infer<typeof briefSchema> | null = null;
  let config = null as ReturnType<typeof requireAiConfig>;
  try {
    config = requireAiConfig(req);
  } catch {
    config = null;
  }

  if (config) {
    const prompt = `Build an Indian morning financial brief from this factual context. Return strict JSON {headline,summary,actionItems}. Context: ${JSON.stringify({ movers, triggeredAlerts, upcoming, news })}`;
    try {
      const generated = await generateAiText(config, {
        system: 'You are a cautious Indian personal-finance briefing assistant. Use only supplied facts; never invent prices or returns.',
        messages: [{ role: 'user', content: prompt }],
        json: true,
      });
      aiResult = parseAiJson(generated.text, briefSchema);
      return {
        edition: 'morning',
        aiGenerated: true,
        provider: generated.provider,
        model: generated.model,
        usage: generated.usage,
        aiBadge: 'AI-generated brief',
        ...aiResult,
        movers,
        triggeredAlerts,
        upcoming,
        news,
        dataFreshness: { isStale },
        disclaimer: 'AI-generated morning brief — not investment advice. Verify facts and consider your circumstances before acting.',
      };
    } catch {
      aiResult = null;
    }
  }

  const firstMover = movers.find((m) => typeof m.changePercent === 'number');
  const headline = firstMover
    ? `${firstMover.name ?? firstMover.symbol} leads this morning`
    : 'Your morning financial brief';
  const totalUpcoming = upcoming.reduce((sum, item) => sum + item.amount, 0);
  const summary = `Keep ₹${totalUpcoming.toLocaleString('en-IN')} ready for ${upcoming.length} upcoming payment${upcoming.length === 1 ? '' : 's'} this week.`;

  return {
    edition: 'morning',
    aiGenerated: false,
    provider: null,
    model: null,
    aiBadge: 'Rule-based brief',
    headline,
    summary,
    actionItems: totalUpcoming > 0
      ? [`Set aside ₹${totalUpcoming.toLocaleString('en-IN')} for upcoming SIPs and EMIs.`]
      : ['Review upcoming bills and update your cash buffer.'],
    movers,
    triggeredAlerts,
    upcoming,
    news,
    dataFreshness: { isStale },
    disclaimer: 'Rule-based market brief — not investment advice. Verify current prices and deadlines before acting.',
  };
});
