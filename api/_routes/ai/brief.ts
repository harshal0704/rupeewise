import { z } from 'zod';
import { requireAuth } from '../../_lib/auth';
import { getCached, setCached } from '../../_lib/cache';
import { getDb } from '../../_lib/db';
import { fetchNews, getMutualFund, getQuotes } from '../../_lib/marketProviders';
import { enforceAiRateLimit, generateAiText, parseAiJson, requireAiConfig } from '../../_lib/ai';
import { assertNonAdvisoryTone, fenceUntrustedData, UNTRUSTED_DATA_SYSTEM_RULE } from '../../_lib/aiGuardrails';
import { getQueryParam, requireMethod, withHandler } from '../../_lib/http';
import { asNumber, toIsoDate, yahooSymbol } from '../../_lib/rest';
import { getISTParts } from '../../../lib/format';
import {
  detectFinancialAnomalies,
  type CategorySpendPoint,
  type SubscriptionDelta,
} from '../../../lib/anomalyEngine';
import { listHolidaysForYear } from '../../../lib/holidays';

type Row = Record<string, unknown>;

const AI_BRIEF_CACHE_TTL_SEC = 2 * 60 * 60;
const RULES_BRIEF_CACHE_TTL_SEC = 30 * 60;

const briefSchema = z.object({
  headline: z.string().trim().min(1).max(300),
  summary: z.string().trim().min(1).max(3000),
  actionItems: z.array(z.string().trim().min(1).max(500)).min(1).max(5),
});

export default withHandler(async (req, res) => {
  requireMethod(req, 'GET');
  const { userId } = await requireAuth(req);
  const rawEdition = (getQueryParam(req, 'edition') ?? 'morning').toLowerCase();
  const edition: 'morning' | 'evening' = rawEdition === 'evening' ? 'evening' : 'morning';
  const rawLang = (getQueryParam(req, 'lang') ?? 'en').toLowerCase();
  const lang: 'en' | 'hinglish' = rawLang === 'hinglish' ? 'hinglish' : 'en';
  const forceRefresh = getQueryParam(req, 'refresh') === '1';
  const cacheKey = `brief:${userId}:${getISTParts().ymd}:${edition}:${lang}`;

  if (!forceRefresh) {
    const cached = await getCached<Record<string, unknown>>(cacheKey, { allowStale: false });
    if (cached?.payload && typeof cached.payload === 'object') {
      return {
        ...cached.payload,
        cached: true,
        generatedAt: cached.fetchedAt,
      };
    }
  }

  const sql = getDb();

  await enforceAiRateLimit(res, {
    userId,
    endpoint: 'ai-brief',
    limit: 6,
    windowSeconds: 86400,
  });

  const [holdings, alerts, recurring, recentTxRows] = await Promise.all([
    sql`select symbol, name, type, exchange, scheme_code, quantity, avg_price, sector, target_allocation_pct from public.portfolio_holdings where user_id = ${userId}` as Promise<Row[]>,
    sql`select id, symbol, exchange, condition, threshold, triggered_at, notes from public.price_alerts where user_id = ${userId} and is_triggered = true order by triggered_at desc limit 10` as Promise<Row[]>,
    sql`select id, merchant, amount, category, type, frequency, next_due_date, kind from public.recurring_transactions where user_id = ${userId} and is_active = true order by next_due_date asc` as Promise<Row[]>,
    (sql`select date, merchant, amount, category, type, is_recurring from public.transactions where user_id = ${userId} and type = 'debit' and date >= (current_date - interval '120 days') order by date asc limit 500` as Promise<Row[]>).catch(() => [] as Row[]),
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
  interface FundMoverItem {
    symbol: string;
    name: string | null;
    price: number | null;
    changePercent: number | null;
    isStale: boolean;
    status: string;
    asOf: string | null;
    currency: string;
  }
  const fundMoversPromise: Promise<FundMoverItem[]> = Promise.all(
    mfSymbols.map(async (code) => {
      try {
        const fund = await getMutualFund(code, {});
        return {
          symbol: code,
          name: fund.schemeName ?? null,
          price: fund.nav,
          changePercent: null,
          isStale: fund.isStale,
          status: fund.status,
          asOf: fund.navDate,
          currency: 'INR',
        };
      } catch {
        return {
          symbol: code,
          name: null,
          price: null,
          changePercent: null,
          isStale: true,
          status: 'unavailable',
          asOf: null,
          currency: 'INR',
        };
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

  const movers: Array<{
    symbol: string;
    name: string | null;
    price: number | null;
    changePercent: number | null;
    isStale: boolean;
    status: string;
    asOf: string | null;
    currency: string;
  }> = [
    ...stockQuotes.map((q) => ({
      symbol: q.symbol,
      name: q.name,
      price: q.price,
      changePercent: q.changePercent,
      isStale: q.isStale,
      status: String(q.status),
      asOf: q.asOf,
      currency: q.currency,
    })),
    ...fundMovers,
  ];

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
  let config: ReturnType<typeof requireAiConfig> | null = null;
  try {
    config = requireAiConfig(req);
  } catch {
    config = null;
  }

  const todayYmd = getISTParts(now).ymd;
  const upcomingHoliday =
    [...listHolidaysForYear(now.getUTCFullYear()), ...listHolidaysForYear(now.getUTCFullYear() + 1)].find((h) => {
      const diff = (Date.parse(`${h.date}T00:00:00Z`) - nowDay) / 86_400_000;
      return diff >= 0 && diff <= 7;
    }) ?? null;

  const liveValueBySymbol = new Map<string, number>();
  for (const h of holdings) {
    const qty = Math.max(0, asNumber(h.quantity));
    const isMf = h.type === 'mutual_fund';
    const key = isMf
      ? String(h.scheme_code ?? h.symbol)
      : yahooSymbol(String(h.symbol), h.exchange ? String(h.exchange) : null);
    const mover = movers.find((m) => m.symbol === key);
    const price =
      typeof mover?.price === 'number' && Number.isFinite(mover.price) && mover.price > 0
        ? mover.price
        : asNumber(h.avg_price);
    liveValueBySymbol.set(String(h.symbol ?? key), qty * price);
  }
  const totalPortfolioVal = [...liveValueBySymbol.values()].reduce((sum, v) => sum + v, 0);
  const holdingDrifts = holdings
    .filter(() => totalPortfolioVal > 0)
    .map((h) => ({
      symbol: String(h.symbol ?? ''),
      currentPct: ((liveValueBySymbol.get(String(h.symbol ?? '')) ?? 0) / totalPortfolioVal) * 100,
      targetPct:
        h.target_allocation_pct !== null && h.target_allocation_pct !== undefined
          ? asNumber(h.target_allocation_pct)
          : null,
      sector: h.sector ? String(h.sector) : null,
    }));

  // Compute real category spikes (MTD vs trailing 3 months) and recurring debit hikes.
  const currentMonthKey = todayYmd.slice(0, 7);
  const catMonthTotals = new Map<string, Map<string, number>>();
  const merchantDebits = new Map<string, Array<{ date: string; amount: number; display: string }>>();
  for (const tx of recentTxRows) {
    const dateStr = toIsoDate(tx.date);
    if (!dateStr) continue;
    const amt = asNumber(tx.amount);
    if (amt <= 0) continue;
    const monthKey = dateStr.slice(0, 7);
    const cat = String(tx.category ?? 'Other').trim() || 'Other';
    let byMonth = catMonthTotals.get(cat);
    if (!byMonth) {
      byMonth = new Map<string, number>();
      catMonthTotals.set(cat, byMonth);
    }
    byMonth.set(monthKey, (byMonth.get(monthKey) ?? 0) + amt);

    if (tx.is_recurring === true) {
      const mKey = String(tx.merchant ?? '').trim().toLowerCase();
      if (mKey.length >= 2) {
        const list = merchantDebits.get(mKey) ?? [];
        list.push({ date: dateStr, amount: amt, display: String(tx.merchant ?? mKey).trim() });
        merchantDebits.set(mKey, list);
      }
    }
  }
  const categories: CategorySpendPoint[] = [...catMonthTotals.entries()].map(([category, byMonth]) => {
    const mtdSpend = byMonth.get(currentMonthKey) ?? 0;
    const trailingMonthlyMedians = [...byMonth.entries()]
      .filter(([m]) => m < currentMonthKey)
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 3)
      .map(([, total]) => total);
    return { category, mtdSpend, trailingMonthlyMedians };
  });
  const subscriptions: SubscriptionDelta[] = [];
  for (const [, list] of merchantDebits) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.date.localeCompare(b.date));
    const prev = list[list.length - 2];
    const latest = list[list.length - 1];
    subscriptions.push({
      merchant: latest.display,
      previousAmount: prev.amount,
      latestAmount: latest.amount,
    });
  }

  const anomalies = detectFinancialAnomalies({
    categories,
    subscriptions,
    holdings: holdingDrifts,
    upcomingHoliday,
  });

  if (config) {
    const langInstruction =
      lang === 'hinglish'
        ? 'Write summary and actionItems in friendly, crisp Hinglish (Latin script).'
        : 'Write in concise, clear English.';
    const prompt = `Build an Indian ${edition} financial brief from this factual context. ${langInstruction} Return strict JSON {headline,summary,actionItems}.\nContext:\n${fenceUntrustedData('brief_context', { movers, triggeredAlerts, upcoming, news, anomalies, todayYmd }, 12_000)}`;
    try {
      const generated = await generateAiText(config, {
        system: `You are a cautious Indian personal-finance briefing assistant. Use only supplied facts; never invent prices or returns, and never emit buy/sell advice. ${UNTRUSTED_DATA_SYSTEM_RULE}`,
        messages: [{ role: 'user', content: prompt }],
        json: true,
      });
      aiResult = parseAiJson(generated.text, briefSchema);
      const toneSummary = assertNonAdvisoryTone(aiResult.summary);
      const responseBody = {
        edition,
        lang,
        aiGenerated: true,
        provider: generated.provider,
        model: generated.model,
        usage: generated.usage,
        aiBadge: 'AI-generated brief',
        ...aiResult,
        summary: toneSummary.text,
        complianceFlagged: toneSummary.flagged,
        movers,
        triggeredAlerts,
        upcoming,
        news,
        anomalies,
        dataFreshness: { isStale },
        disclaimer: `AI-generated ${edition} brief — not investment advice. Verify facts and consider your circumstances before acting.`,
      };
      await setCached(cacheKey, responseBody, AI_BRIEF_CACHE_TTL_SEC, generated.provider);
      return responseBody;
    } catch {
      aiResult = null;
    }
  }

  const firstMover = movers.find((m) => typeof m.changePercent === 'number');
  const headline = firstMover
    ? `${firstMover.name ?? firstMover.symbol} leads this ${edition}`
    : `Your ${edition} financial brief`;
  const totalUpcoming = upcoming.reduce((sum, item) => sum + item.amount, 0);
  const summary = `Keep ₹${totalUpcoming.toLocaleString('en-IN')} ready for ${upcoming.length} upcoming payment${upcoming.length === 1 ? '' : 's'} this week.`;

  const fallbackBody = {
    edition,
    lang,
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
    anomalies,
    dataFreshness: { isStale },
    disclaimer: 'Rule-based market brief — not investment advice. Verify current prices and deadlines before acting.',
  };
  await setCached(cacheKey, fallbackBody, RULES_BRIEF_CACHE_TTL_SEC, 'rules');
  return fallbackBody;
});
