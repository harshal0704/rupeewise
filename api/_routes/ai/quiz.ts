import { z } from 'zod';
import { aiQuizInputSchema } from '../../../lib/validators';
import { requireAuth } from '../../_lib/auth';
import {
  AI_DISCLAIMER,
  enforceAiRateLimit,
  generateAiText,
  parseAiJson,
  requireAiConfig,
} from '../../_lib/ai';
import {
  fenceUntrustedData,
  redactPiiForAi,
  UNTRUSTED_DATA_SYSTEM_RULE,
} from '../../_lib/aiGuardrails';
import { HttpError, parseBody, requireMethod, withHandler } from '../../_lib/http';

const questionSchema = z.object({
  question: z.string().trim().min(5).max(400),
  options: z.array(z.string().trim().min(1).max(200)).length(4),
  correct: z.number().int().min(0).max(3),
  explanation: z.string().trim().max(800).optional().default(''),
});

const quizSchema = z.object({
  questions: z.array(questionSchema).min(3).max(8),
});

interface QuizQuestion {
  question: string;
  options: string[];
  correct: number;
  explanation: string;
}

const FALLBACK_POOL: QuizQuestion[] = [
  {
    question: 'What does rupee-cost averaging in a SIP mean?',
    options: [
      'You buy more units when prices are low and fewer when high',
      'Your returns are guaranteed',
      'You must invest a lump sum every year',
      'SIPs only work in falling markets',
    ],
    correct: 0,
    explanation: 'Fixed monthly amounts buy more units at lower NAVs, averaging your purchase cost.',
  },
  {
    question: 'Which body regulates mutual funds in India?',
    options: ['RBI', 'SEBI', 'IRDAI', 'NPCI'],
    correct: 1,
    explanation: 'SEBI regulates mutual funds, while RBI regulates banks and IRDAI regulates insurers.',
  },
  {
    question: 'Under the New Regime for FY 2026-27, the salaried standard deduction is:',
    options: ['₹50,000', '₹75,000', '₹1,00,000', '₹0'],
    correct: 1,
    explanation: 'The salaried standard deduction under the New Regime is ₹75,000.',
  },
  {
    question: 'Healthy credit card utilisation is usually:',
    options: ['Below 30% of the limit', 'Exactly 90%', 'Always maxed out', 'Irrelevant to CIBIL'],
    correct: 0,
    explanation: 'Keeping utilisation below 30% signals responsible credit use.',
  },
  {
    question: 'Equity LTCG above the exemption limit in FY 2026-27 is taxed at:',
    options: ['10%', '12.5%', '20%', '30%'],
    correct: 1,
    explanation: 'Listed equity LTCG above ₹1.25 lakh is taxed at 12.5%.',
  },
  {
    question: 'A common rule of thumb for term insurance cover is:',
    options: ['1× annual income', '10–15× annual income', '100× monthly rent', 'No cover needed if single'],
    correct: 1,
    explanation: 'A 10–15× cover helps protect dependants for years of lost income.',
  },
  {
    question: 'What does the Section 87A rebate apply to?',
    options: [
      'All income including special-rate capital gains',
      'Normal slab income up to the eligible taxable limit',
      'Only business income',
      'Only rental income',
    ],
    correct: 1,
    explanation: '87A reduces tax on normal slab income; special-rate equity gains are excluded.',
  },
  {
    question: 'In F&O trading, leverage primarily:',
    options: ['Removes risk', 'Amplifies both gains and losses', 'Guarantees profit', 'Lowers STT to zero'],
    correct: 1,
    explanation: 'Leverage magnifies exposure relative to margin, amplifying both outcomes.',
  },
  {
    question: 'Direct plans of mutual funds are usually cheaper because:',
    options: [
      'They invest in different stocks',
      'They skip distributor commissions, lowering the TER',
      'They are government guaranteed',
      'They have no market risk',
    ],
    correct: 1,
    explanation: 'Direct plans remove distributor commissions, which compounds into higher terminal wealth.',
  },
  {
    question: 'An emergency fund should ideally cover:',
    options: ['1 week of expenses', '6 months of essential expenses', '10 years of expenses', 'Only rent'],
    correct: 1,
    explanation: 'About 6 months of essential spending in a liquid, low-risk place provides a safety net.',
  },
];

function dailyFallback(count: number, topic?: string): QuizQuestion[] {
  const dayNumber = Math.floor(Date.now() / 86_400_000);
  const pool = FALLBACK_POOL;
  const picks: QuizQuestion[] = [];
  for (let i = 0; i < count; i += 1) {
    picks.push(pool[(dayNumber * 3 + i * 3) % pool.length]);
  }
  if (topic) {
    const safeTopic = redactPiiForAi(topic.trim());
    return picks.map((item, index) =>
      index === 0
        ? {
            ...item,
            explanation: `${item.explanation} (Daily set${safeTopic ? ` · ${safeTopic}` : ''})`,
          }
        : item
    );
  }
  return picks;
}

export default withHandler(async (req, res) => {
  requireMethod(req, 'POST');
  const { userId } = await requireAuth(req);
  const body = await parseBody(req, aiQuizInputSchema);

  let config: ReturnType<typeof requireAiConfig> | null = null;
  try {
    config = requireAiConfig(req);
  } catch (err) {
    if (err instanceof HttpError && err.code === 'AI_NOT_CONFIGURED') config = null;
    else throw err;
  }

  await enforceAiRateLimit(res, {
    userId,
    endpoint: 'ai-quiz',
    limit: 15,
    windowSeconds: 3600,
    provider: config?.provider,
    model: config?.model,
  });

  const fallbackQuestions = dailyFallback(body.count, body.topic);

  if (!config) {
    return {
      aiGenerated: false,
      provider: 'rules',
      model: null,
      badge: 'Daily quiz (curated pool)',
      questions: fallbackQuestions,
      date: new Date().toISOString().slice(0, 10),
      disclaimer: AI_DISCLAIMER,
    };
  }

  try {
    const fencedRequest = fenceUntrustedData(
      'quiz_request',
      { count: body.count, topic: body.topic ?? null },
      500
    );
    const prompt =
      `Generate a ${body.count}-question multiple-choice quiz about personal finance, investing, or economics ` +
      `for an Indian audience (RBI, SEBI, NIFTY, Sensex, mutual funds, income tax regimes, UPI, etc.), using any optional focus topic in the fenced data below. ` +
      `Return strict JSON {"questions":[{"question":"...","options":["A","B","C","D"],` +
      `"correct":0,"explanation":"..."}]} where correct is the zero-based index of the right option. ` +
      `Make questions challenging but accessible and factually accurate.\n${fencedRequest}`;
    const result = await generateAiText(config, {
      system:
        'You are RupeeWise Academy, an India-first financial-literacy quiz writer. Return valid JSON only. Never include ambiguous or outdated facts. ' +
        UNTRUSTED_DATA_SYSTEM_RULE,
      messages: [{ role: 'user', content: prompt }],
      json: true,
    });
    const parsed = parseAiJson(result.text, quizSchema);
    return {
      aiGenerated: true,
      provider: result.provider,
      model: result.model,
      usage: result.usage,
      badge: 'AI-generated quiz',
      questions: parsed.questions,
      date: new Date().toISOString().slice(0, 10),
      disclaimer: AI_DISCLAIMER,
    };
  } catch (err) {
    if (err instanceof HttpError && (err.code === 'AI_INVALID_RESPONSE' || err.code === 'AI_PROVIDER_ERROR')) {
      return {
        aiGenerated: false,
        provider: 'rules',
        model: null,
        badge: 'Daily quiz (curated pool)',
        questions: fallbackQuestions,
        date: new Date().toISOString().slice(0, 10),
        disclaimer: AI_DISCLAIMER,
      };
    }
    throw err;
  }
});
