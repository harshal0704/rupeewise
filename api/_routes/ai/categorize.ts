import { z } from 'zod';
import { inferCategory } from '../../../lib/expenseParser';
import { aiCategorizeInputSchema } from '../../../lib/validators';
import { requireAuth } from '../../_lib/auth';
import { enforceAiRateLimit, generateAiText, parseAiJson, requireAiConfig } from '../../_lib/ai';
import { fenceUntrustedData, UNTRUSTED_DATA_SYSTEM_RULE } from '../../_lib/aiGuardrails';
import { HttpError, parseBody, requireMethod, withHandler } from '../../_lib/http';

const aiSchema = z.object({
  results: z.array(z.object({
    index: z.number().int().nonnegative(),
    category: z.string().trim().min(1).max(60),
    confidence: z.number().min(0).max(1).optional(),
  })).max(200),
  anomalies: z.array(z.object({
    type: z.string().trim().min(1).max(60),
    severity: z.enum(['low', 'medium', 'high']),
    description: z.string().trim().min(1).max(1000),
    transactionIndices: z.array(z.number().int().nonnegative()).optional().default([]),
    suggestion: z.string().trim().max(1000).optional(),
  })).optional().default([]),
});

function rulesResults(transactions: Array<{ id?: string; merchant: string; amount: number; type?: 'debit' | 'credit' }>) {
  return transactions.map((tx, index) => ({
    index,
    id: tx.id,
    category: inferCategory(tx.merchant, tx.type ?? 'debit'),
    source: 'rules' as const,
  }));
}

export default withHandler(async (req, res) => {
  requireMethod(req, 'POST');
  const { userId } = await requireAuth(req);
  const body = await parseBody(req, aiCategorizeInputSchema);

  let config;
  try {
    config = requireAiConfig(req);
  } catch (err) {
    if (err instanceof HttpError && err.code === 'AI_NOT_CONFIGURED') config = null;
    else throw err;
  }

  const fallbackResults = rulesResults(body.transactions);
  if (!config) {
    return {
      aiGenerated: false,
      provider: 'rules',
      model: null,
      results: fallbackResults,
      anomalies: [],
      badge: 'Rules-based categorization',
    };
  }

  await enforceAiRateLimit(res, {
    userId,
    endpoint: 'ai-categorize',
    limit: 60,
    windowSeconds: 3600,
    provider: config.provider,
    model: config.model,
  });

  try {
    const prompt = `Categorize these Indian transactions. Return strict JSON {"results":[{"index":0,"category":"...","confidence":0.9}],"anomalies":[]}. Use categories such as Food, Income, Transport, Shopping, Bills, Entertainment, Health, Education, Rent, Investment, Transfer, Other, Dining.\nTransactions:\n${fenceUntrustedData('transactions', body.transactions, 20_000)}`;
    const result = await generateAiText(config, {
      system: `You are an Indian personal-finance transaction categorizer. Never guess prices or live values. ${UNTRUSTED_DATA_SYSTEM_RULE}`,
      messages: [{ role: 'user', content: prompt }],
      json: true,
    });
    const parsed = parseAiJson(result.text, aiSchema);
    const aiByIndex = new Map(parsed.results.map((item) => [item.index, item]));
    const results = fallbackResults.map((fallback) => {
      const ai = aiByIndex.get(fallback.index);
      return ai
        ? { ...fallback, category: ai.category, confidence: ai.confidence, source: 'ai' as const }
        : fallback;
    });

    return {
      aiGenerated: true,
      provider: result.provider,
      model: result.model,
      usage: result.usage,
      results,
      anomalies: parsed.anomalies,
      badge: 'AI-assisted categorization',
    };
  } catch (err) {
    if (err instanceof HttpError && (err.code === 'AI_INVALID_RESPONSE' || err.code === 'AI_PROVIDER_ERROR')) {
      return {
        aiGenerated: false,
        provider: 'rules',
        model: null,
        results: fallbackResults,
        anomalies: [],
        badge: 'Rules-based categorization',
      };
    }
    throw err;
  }
});
