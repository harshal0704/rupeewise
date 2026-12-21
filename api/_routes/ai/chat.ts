import { z } from 'zod';
import { aiChatInputSchema } from '../../../lib/validators';
import { requireAuth } from '../../_lib/auth';
import { AI_DISCLAIMER, enforceAiRateLimit, generateAiText, requireAiConfig } from '../../_lib/ai';
import { parseBody, requireMethod, withHandler } from '../../_lib/http';

export default withHandler(async (req, res) => {
  requireMethod(req, 'POST');
  const { userId } = await requireAuth(req);

  const body = await parseBody(req, aiChatInputSchema);
  const config = requireAiConfig(req);
  await enforceAiRateLimit(res, {
    userId,
    endpoint: 'ai-chat',
    limit: 30,
    windowSeconds: 3600,
    provider: config.provider,
    model: config.model,
  });

  const system =
    'You are RupeeWise AI, a financial expert tailored for the Indian market. ' +
    'Understand UPI, Indian Income Tax, mutual funds, SIPs, NSE/BSE stocks, and Indian household finances. ' +
    'Explain uncertainty clearly and never invent live market prices or guaranteed returns. ' +
    `User context: ${body.context ? JSON.stringify(body.context) : '{}'}`;

  const result = await generateAiText(config, {
    system,
    messages: body.messages,
    json: false,
  });

  return {
    reply: result.text,
    provider: result.provider,
    model: result.model,
    usage: result.usage,
    aiGenerated: true,
    disclaimer: AI_DISCLAIMER,
  };
});
