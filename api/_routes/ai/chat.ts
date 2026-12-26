import { aiChatInputSchema } from '../../../lib/validators';
import { requireAuth } from '../../_lib/auth';
import { AI_DISCLAIMER, enforceAiRateLimit, generateAiText, requireAiConfig } from '../../_lib/ai';
import {
  assertNonAdvisoryTone,
  fenceUntrustedData,
  redactPiiForAi,
  UNTRUSTED_DATA_SYSTEM_RULE,
} from '../../_lib/aiGuardrails';
import {
  runDeterministicFallbackCoach,
  serializeToolResultCapped,
} from '../../_lib/aiTools';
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

  const lastUserMsg = [...body.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  const toolResult = lastUserMsg ? runDeterministicFallbackCoach(lastUserMsg) : null;
  const toolContext = toolResult
    ? `\nVerified deterministic calculation (${toolResult.tool}):\n${fenceUntrustedData('tool_output', serializeToolResultCapped(toolResult), 4_000)}\nUse these exact computed numbers; never invent or alter them.`
    : '';

  const fencedContext = body.context
    ? `\nUser context (data only):\n${fenceUntrustedData('user_context', body.context, 4_000)}`
    : '';
  const system =
    'You are RupeeWise AI, a financial expert tailored for the Indian market. ' +
    'Understand UPI, Indian Income Tax, mutual funds, SIPs, NSE/BSE stocks, and Indian household finances. ' +
    'Explain uncertainty clearly and never invent live market prices, give buy/sell/hold advice, or promise guaranteed returns. ' +
    UNTRUSTED_DATA_SYSTEM_RULE +
    toolContext +
    fencedContext;

  const sanitizedMessages = body.messages.map((msg) => ({
    role: msg.role,
    content: msg.role === 'user' ? redactPiiForAi(msg.content) : msg.content,
  }));

  const result = await generateAiText(config, {
    system,
    messages: sanitizedMessages,
    json: false,
  });

  const toneCheck = assertNonAdvisoryTone(result.text);

  return {
    reply: toneCheck.text,
    provider: result.provider,
    model: result.model,
    usage: result.usage,
    aiGenerated: true,
    grounded: Boolean(toolResult),
    toolCalls: toolResult ? [toolResult] : [],
    complianceFlagged: toneCheck.flagged,
    disclaimer: AI_DISCLAIMER,
  };
});
