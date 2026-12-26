import { z } from 'zod';
import { aiCourseInputSchema } from '../../../lib/validators';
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

const lessonSchema = z.object({
  title: z.string().trim().min(1).max(200),
  duration: z.string().trim().min(1).max(40).default('5 min'),
  content: z.string().trim().min(40).max(20000),
});

const courseSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(600),
  icon: z.string().trim().max(40).optional().default('BookOpen'),
  color: z.string().trim().max(60).optional().default('text-primary'),
  bg: z.string().trim().max(60).optional().default('bg-primary/10'),
  category: z.string().trim().max(60).optional().default('AI Course'),
  lessons: z.array(lessonSchema).min(3).max(6),
});

function fallbackCourse(topic: string, level: string) {
  const cleanTopic = redactPiiForAi(topic.trim());
  return {
    title: `${cleanTopic} — Quick Crash Course`,
    description: `A ${level}-friendly starter course on ${cleanTopic}, grounded in Indian personal-finance context.`,
    icon: 'BookOpen',
    color: 'text-primary',
    bg: 'bg-primary/10',
    category: 'AI Course',
    lessons: [
      {
        title: `${cleanTopic}: the big picture`,
        duration: '5 min',
        content:
          `# ${cleanTopic}: The Big Picture\n\n` +
          `This starter lesson gives you a clear mental model for **${cleanTopic}** before you commit real money.\n\n` +
          `## Why it matters\n` +
          `Every financial decision in India sits inside a household budget, tax rules, and your own risk capacity. ` +
          `Understanding ${cleanTopic} helps you separate genuine opportunities from noise.\n\n` +
          `## Core ideas\n` +
          `- Define the goal first: protection, income, or long-term growth.\n` +
          `- Match the time horizon to the asset — short-term money belongs in liquid options.\n` +
          `- Account for costs, taxes, and inflation before comparing returns.\n\n` +
          `## Quick check\n` +
          `Write down one question you still have about ${cleanTopic}; the next lesson turns it into a checklist.`,
      },
      {
        title: `How ${cleanTopic} works in practice`,
        duration: '6 min',
        content:
          `# How ${cleanTopic} Works in Practice\n\n` +
          `Use this practical workflow whenever you evaluate ${cleanTopic}.\n\n` +
          `1. **Clarify the goal and horizon.** Money needed within 3 years should not depend on volatile markets.\n` +
          `2. **Check the basics.** Read the product document, fees, lock-in, exit load, and who regulates it (RBI, SEBI, IRDAI).\n` +
          `3. **Size the commitment.** Start with an amount you can sustain through a market drawdown.\n` +
          `4. **Automate and review.** Set a calendar review every quarter instead of checking daily.\n\n` +
          `## Indian context\n` +
          `- Use UPI/NEFT only through verified apps and never share OTPs or PINs.\n` +
          `- Keep nominations updated on every account, policy, and demat holding.\n` +
          `- Compare post-tax returns across instruments, not just headline rates.\n\n` +
          `> Rule of thumb: if a promise sounds guaranteed and unusually high, verify the regulator and the fine print first.`,
      },
      {
        title: `Risks, rules and next steps`,
        duration: '5 min',
        content:
          `# Risks, Rules & Next Steps\n\n` +
          `## Common mistakes\n` +
          `- Chasing recent performance or social-media tips without understanding the product.\n` +
          `- Investing emergency savings in volatile assets.\n` +
          `- Ignoring taxes, exit loads, and insurance bundling.\n\n` +
          `## Guardrails\n` +
          `- Keep an emergency fund of 6 months of essential expenses.\n` +
          `- Diversify across assets and avoid concentration in a single stock or scheme.\n` +
          `- Record every decision and review it with a calm head.\n\n` +
          `## Your next step\n` +
          `Open the AI Tutor on the right and ask a specific question about ${cleanTopic}. ` +
          `Then explore the related lessons in the Academy library.`,
      },
    ],
  };
}

export default withHandler(async (req, res) => {
  requireMethod(req, 'POST');
  const { userId } = await requireAuth(req);
  const body = await parseBody(req, aiCourseInputSchema);

  let config: ReturnType<typeof requireAiConfig> | null = null;
  try {
    config = requireAiConfig(req);
  } catch (err) {
    if (err instanceof HttpError && err.code === 'AI_NOT_CONFIGURED') config = null;
    else throw err;
  }

  await enforceAiRateLimit(res, {
    userId,
    endpoint: 'ai-course',
    limit: 10,
    windowSeconds: 3600,
    provider: config?.provider,
    model: config?.model,
  });

  const fallback = fallbackCourse(body.topic, body.level);

  if (!config) {
    return {
      aiGenerated: false,
      provider: 'rules',
      model: null,
      badge: 'Starter course (AI not configured)',
      course: fallback,
      disclaimer: AI_DISCLAIMER,
    };
  }

  try {
    const fencedRequest = fenceUntrustedData(
      'course_request',
      { topic: body.topic, level: body.level },
      500
    );
    const prompt =
      `Create a comprehensive, short financial course based on the topic and level in the fenced data below, tailored for an Indian investor. ` +
      `Return strict JSON with: title, description (one sentence), icon (a Lucide icon name like BookOpen, TrendingUp, ` +
      `Shield, BarChart2, DollarSign, Globe, Zap, FileText), color (Tailwind text class), bg (Tailwind bg class), ` +
      `category, and lessons — an array of exactly 3 lessons, each with title, duration (e.g. "5 min"), and content ` +
      `(a detailed Markdown string with examples, pros/cons, Indian context where relevant, and a summary). ` +
      `Use only accurate general education; never promise returns or invent live prices.\n${fencedRequest}`;
    const generated = await generateAiText(config, {
      system:
        'You are RupeeWise Academy, an India-first personal-finance educator. Return valid JSON only. Never give guaranteed returns or personalised investment advice. ' +
        UNTRUSTED_DATA_SYSTEM_RULE,
      messages: [{ role: 'user', content: prompt }],
      json: true,
    });
    const parsed = parseAiJson(generated.text, courseSchema);
    return {
      aiGenerated: true,
      provider: generated.provider,
      model: generated.model,
      usage: generated.usage,
      badge: 'AI-generated course',
      course: {
        ...parsed,
        category: parsed.category || 'AI Course',
      },
      disclaimer: AI_DISCLAIMER,
    };
  } catch (err) {
    if (err instanceof HttpError && (err.code === 'AI_INVALID_RESPONSE' || err.code === 'AI_PROVIDER_ERROR')) {
      return {
        aiGenerated: false,
        provider: 'rules',
        model: null,
        badge: 'Starter course (AI fallback)',
        course: fallback,
        disclaimer: AI_DISCLAIMER,
      };
    }
    throw err;
  }
});
