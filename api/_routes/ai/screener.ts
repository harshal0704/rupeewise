import { z } from 'zod';
import { aiScreenerInputSchema } from '../../../lib/validators';
import { requireAuth } from '../../_lib/auth';
import { getQuotes } from '../../_lib/marketProviders';
import { enforceAiRateLimit, generateAiText, parseAiJson, requireAiConfig } from '../../_lib/ai';
import { assertNonAdvisoryTone, fenceUntrustedData, UNTRUSTED_DATA_SYSTEM_RULE } from '../../_lib/aiGuardrails';
import { parseBody, requireMethod, withHandler } from '../../_lib/http';
import { yahooSymbol } from '../../_lib/rest';

const screenerSchema = z.object({
  results: z.array(z.object({
    symbol: z.string().trim().min(1).max(30),
    name: z.string().trim().min(1).max(160),
    exchange: z.enum(['NSE', 'BSE', 'US', 'AMFI']).optional().default('NSE'),
    reasoning: z.string().trim().min(1).max(2000),
    risk: z.string().trim().max(1000).optional(),
  })).max(30),
  summary: z.string().trim().min(1).max(3000),
});

export default withHandler(async (req, res) => {
  requireMethod(req, 'POST');
  const { userId } = await requireAuth(req);
  const body = await parseBody(req, aiScreenerInputSchema);
  const config = requireAiConfig(req);
  await enforceAiRateLimit(res, {
    userId,
    endpoint: 'ai-screener',
    limit: 20,
    windowSeconds: 3600,
    provider: config.provider,
    model: config.model,
  });

  const prompt = `Screen Indian and global stocks for this request. Return strict JSON with results (symbol, name, exchange, reasoning, risk optional) and summary. Use real NSE/BSE symbols such as TCS.NS or RELIANCE.NS when applicable. Do not invent prices or returns.\nRequest:\n${fenceUntrustedData('screener_query', body.query, 600)}`;
  const generated = await generateAiText(config, {
    system: `You are an India-focused equity screener. Never invent market prices, valuation numbers, or guaranteed returns. ${UNTRUSTED_DATA_SYSTEM_RULE}`,
    messages: [{ role: 'user', content: prompt }],
    json: true,
  });
  const parsed = parseAiJson(generated.text, screenerSchema);

  const normalized = parsed.results.map((item) => ({
    item,
    lookupSymbol: yahooSymbol(item.symbol, item.exchange),
  }));
  const symbols = [...new Set(normalized.map((entry) => entry.lookupSymbol).filter(Boolean))];
  let quotes: Awaited<ReturnType<typeof getQuotes>> = [];
  if (symbols.length > 0) {
    try {
      quotes = await getQuotes(symbols, {});
    } catch {
      quotes = [];
    }
  }
  const quoteBySymbol = new Map(
    quotes.map((quote) => [quote.symbol.toUpperCase(), quote])
  );

  const results = normalized.map(({ item, lookupSymbol }) => {
    const quote =
      quoteBySymbol.get(lookupSymbol.toUpperCase()) ??
      quoteBySymbol.get(item.symbol.toUpperCase());
    return {
      ...item,
      price: typeof quote?.price === 'number' ? quote.price : null,
      currency: quote?.currency ?? 'INR',
      quoteStatus: quote?.status ?? 'unavailable',
      isStale: quote?.isStale ?? true,
      asOf: quote?.asOf ?? null,
    };
  });

  const toneCheck = assertNonAdvisoryTone(parsed.summary);

  return {
    aiGenerated: true,
    provider: generated.provider,
    model: generated.model,
    usage: generated.usage,
    badge: 'AI-generated stock screening',
    summary: toneCheck.text,
    complianceFlagged: toneCheck.flagged,
    results,
    disclaimer: 'AI-generated screening — not investment advice. Verify fundamentals and market data before acting.',
  };
});
