import type { ZodType } from 'zod';
import { getHeader, HttpError, type ApiRequest, type ApiResponse } from './http';
import { checkRateLimit } from './rateLimit';

export type AiProvider = 'groq' | 'gemini';

/**
 * Current, non-deprecated model defaults. All four can be overridden with
 * server-only environment variables; deprecated preview models are never used.
 */
export const AI_DEFAULTS = {
  GROQ_MODEL: 'llama-3.3-70b-versatile',
  GROQ_VISION_MODEL: 'meta-llama/llama-4-scout-17b-16e-instruct',
  GEMINI_MODEL: 'gemini-2.5-flash',
  GEMINI_VISION_MODEL: 'gemini-2.5-flash',
} as const;

export interface AiConfig {
  provider: AiProvider;
  apiKey: string;
  model: string;
  source: 'server' | 'byok';
}

export interface AiMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface AiImageInput {
  base64: string;
  mimeType: string;
}

export interface AiGenerationOptions {
  system?: string;
  messages: AiMessage[];
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
  image?: AiImageInput;
  timeoutMs?: number;
}

export interface AiGenerationResult {
  text: string;
  provider: AiProvider;
  model: string;
  usage: { totalTokens: number };
  aiGenerated: true;
}

function envValue(name: string): string {
  const value = process.env[name];
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Resolve the AI provider/key/model for a request. The optional BYOK key comes
 * from the `x-user-ai-key` header and lives only in request memory — it is
 * never persisted, logged, or echoed back in errors/responses.
 */
export function resolveAiConfig(
  req: ApiRequest,
  options: { vision?: boolean } = {}
): AiConfig | null {
  const rawByok = getHeader(req, 'x-user-ai-key');
  const byok = typeof rawByok === 'string' ? rawByok.trim().slice(0, 512) : '';
  const groqKey = envValue('GROQ_API_KEY');
  const geminiKey = envValue('GEMINI_API_KEY');
  const explicit = envValue('AI_PROVIDER').toLowerCase();

  let provider: AiProvider;
  if (explicit === 'gemini') provider = 'gemini';
  else if (explicit === 'groq') provider = 'groq';
  else if (groqKey || byok) provider = 'groq';
  else if (geminiKey) provider = 'gemini';
  else provider = 'groq';

  const serverKey = provider === 'groq' ? groqKey : geminiKey;
  const apiKey = byok || serverKey;
  if (!apiKey) return null;

  let model: string;
  if (provider === 'groq') {
    model = options.vision
      ? envValue('GROQ_VISION_MODEL') || envValue('GROQ_MODEL') || AI_DEFAULTS.GROQ_VISION_MODEL
      : envValue('GROQ_MODEL') || AI_DEFAULTS.GROQ_MODEL;
  } else {
    model = options.vision
      ? envValue('GEMINI_VISION_MODEL') || envValue('GEMINI_MODEL') || AI_DEFAULTS.GEMINI_VISION_MODEL
      : envValue('GEMINI_MODEL') || AI_DEFAULTS.GEMINI_MODEL;
  }

  return {
    provider,
    apiKey,
    model,
    source: byok ? 'byok' : 'server',
  };
}

export function requireAiConfig(
  req: ApiRequest,
  options: { vision?: boolean } = {}
): AiConfig {
  const config = resolveAiConfig(req, options);
  if (!config) {
    throw new HttpError(503, 'AI provider is not configured', 'AI_NOT_CONFIGURED');
  }
  return config;
}

function cleanBase64(input: string): string {
  const comma = input.indexOf(',');
  const data = input.startsWith('data:') && comma !== -1 ? input.slice(comma + 1) : input;
  return data.replace(/\s+/g, '');
}

function buildGroqMessages(
  system: string | undefined,
  messages: AiMessage[],
  image?: AiImageInput
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  if (system) out.push({ role: 'system', content: system });

  const nonSystem = messages.filter((m) => m.role !== 'system');
  let imageAttached = !image;
  for (const message of nonSystem) {
    out.push({ role: message.role, content: message.content });
  }

  if (image && !imageAttached) {
    const lastUserIndex = (() => {
      for (let i = out.length - 1; i >= 0; i--) {
        if (out[i].role === 'user') return i;
      }
      return -1;
    })();
    const mime = image.mimeType || 'image/jpeg';
    const data = cleanBase64(image.base64);
    const imagePart = {
      type: 'image_url',
      image_url: { url: `data:${mime};base64,${data}` },
    };
    if (lastUserIndex === -1) {
      out.push({
        role: 'user',
        content: [imagePart, { type: 'text', text: 'Analyze this image.' }],
      });
    } else {
      const existing = out[lastUserIndex];
      const text = typeof existing.content === 'string' ? existing.content : '';
      out[lastUserIndex] = {
        role: 'user',
        content: [imagePart, { type: 'text', text }],
      };
    }
    imageAttached = true;
  }

  return out;
}

function buildGeminiContents(
  messages: AiMessage[],
  image?: AiImageInput
): Array<Record<string, unknown>> {
  const nonSystem = messages.filter((m) => m.role !== 'system');
  const contents: Array<Record<string, unknown>> = nonSystem.map((message) => ({
    role: message.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: message.content }],
  }));

  if (image) {
    let lastUserIndex = -1;
    for (let i = contents.length - 1; i >= 0; i--) {
      if (contents[i].role === 'user') {
        lastUserIndex = i;
        break;
      }
    }
    const mime = image.mimeType || 'image/jpeg';
    const data = cleanBase64(image.base64);
    const imagePart = { inline_data: { mime_type: mime, data } };
    if (lastUserIndex === -1) {
      contents.push({
        role: 'user',
        parts: [imagePart, { text: 'Analyze this image.' }],
      });
    } else {
      const existingParts = Array.isArray(contents[lastUserIndex].parts)
        ? (contents[lastUserIndex].parts as Array<Record<string, unknown>>)
        : [];
      contents[lastUserIndex] = {
        role: 'user',
        parts: [imagePart, ...existingParts],
      };
    }
  }

  return contents;
}

function extractGroqText(data: unknown): string {
  const payload = data as {
    choices?: Array<{ message?: { content?: unknown } }>;
  } | null;
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string'
          ? (part as { text: string }).text
          : ''
      )
      .join('');
  }
  return '';
}

function extractGeminiText(data: unknown): string {
  const payload = data as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: unknown }> };
    }>;
  } | null;
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((part) => (part && typeof part.text === 'string' ? part.text : ''))
    .join('');
}

function usageNumber(...values: unknown[]): number {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      return Math.round(value);
    }
  }
  return 0;
}

/**
 * Call Groq or Gemini through the server-only gateway. Throws HttpError(502)
 * on upstream/network failures and never includes credentials in the error.
 */
export async function generateAiText(
  config: AiConfig,
  options: AiGenerationOptions
): Promise<AiGenerationResult> {
  const system = options.system?.trim() || undefined;
  const timeoutMs = options.timeoutMs ?? 25_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let url: string;
    let headers: Record<string, string>;
    let body: Record<string, unknown>;

    if (config.provider === 'groq') {
      url = 'https://api.groq.com/openai/v1/chat/completions';
      headers = {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      };
      body = {
        model: config.model,
        messages: buildGroqMessages(system, options.messages, options.image),
        temperature: options.temperature ?? 0.3,
        max_tokens: options.maxTokens ?? 2048,
      };
      if (options.json) body.response_format = { type: 'json_object' };
    } else {
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        config.model
      )}:generateContent`;
      headers = {
        'x-goog-api-key': config.apiKey,
        'Content-Type': 'application/json',
      };
      body = {
        contents: buildGeminiContents(options.messages, options.image),
        generationConfig: {
          temperature: options.temperature ?? 0.3,
          maxOutputTokens: options.maxTokens ?? 2048,
          ...(options.json ? { responseMimeType: 'application/json' } : {}),
        },
      };
      if (system) body.systemInstruction = { parts: [{ text: system }] };
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch {
      throw new HttpError(502, 'AI provider request failed', 'AI_PROVIDER_ERROR');
    }

    if (!response.ok) {
      throw new HttpError(502, 'AI provider returned an error', 'AI_PROVIDER_ERROR');
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new HttpError(502, 'AI provider returned invalid JSON', 'AI_INVALID_RESPONSE');
    }

    const text = config.provider === 'groq' ? extractGroqText(data) : extractGeminiText(data);
    if (!text || !text.trim()) {
      throw new HttpError(502, 'AI provider returned an empty response', 'AI_INVALID_RESPONSE');
    }

    const payload = data as {
      usage?: { total_tokens?: unknown; prompt_tokens?: unknown; completion_tokens?: unknown };
      usageMetadata?: { totalTokenCount?: unknown; promptTokenCount?: unknown; candidatesTokenCount?: unknown };
    };
    const totalTokens =
      config.provider === 'groq'
        ? usageNumber(
            payload.usage?.total_tokens,
            typeof payload.usage?.prompt_tokens === 'number' &&
              typeof payload.usage?.completion_tokens === 'number'
              ? payload.usage.prompt_tokens + payload.usage.completion_tokens
              : undefined
          )
        : usageNumber(
            payload.usageMetadata?.totalTokenCount,
            typeof payload.usageMetadata?.promptTokenCount === 'number' &&
              typeof payload.usageMetadata?.candidatesTokenCount === 'number'
              ? payload.usageMetadata.promptTokenCount +
                  payload.usageMetadata.candidatesTokenCount
              : undefined
          );

    return {
      text,
      provider: config.provider,
      model: config.model,
      usage: { totalTokens },
      aiGenerated: true,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Parse model output as JSON, strip markdown fences, and validate with Zod. */
export function parseAiJson<T>(text: string, schema: ZodType<T>): T {
  let cleaned = typeof text === 'string' ? text.trim() : '';
  cleaned = cleaned
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start === -1 || end <= start) {
      throw new HttpError(502, 'AI returned invalid JSON', 'AI_INVALID_RESPONSE');
    }
    try {
      parsed = JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      throw new HttpError(502, 'AI returned invalid JSON', 'AI_INVALID_RESPONSE');
    }
  }

  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new HttpError(502, 'AI response failed validation', 'AI_INVALID_RESPONSE');
  }
  return result.data;
}

export interface AiRateLimitInput {
  userId: string;
  endpoint: string;
  limit: number;
  windowSeconds: number;
  provider?: string | null;
  model?: string | null;
  tokensEst?: number;
}

/**
 * Enforce an endpoint-specific per-user AI rate limit via the shared
 * `checkRateLimit` ledger. Adds Retry-After and throws 429 when exhausted.
 */
export async function enforceAiRateLimit(
  res: ApiResponse,
  input: AiRateLimitInput
): Promise<void> {
  const rate = await checkRateLimit({
    userId: input.userId,
    endpoint: input.endpoint,
    limit: input.limit,
    windowSeconds: input.windowSeconds,
    ...(input.provider ? { provider: input.provider } : {}),
    ...(input.model ? { model: input.model } : {}),
    ...(input.tokensEst !== undefined ? { tokensEst: input.tokensEst } : {}),
  });

  if (!rate.allowed) {
    const resetMs =
      rate.resetAt instanceof Date ? rate.resetAt.getTime() : Date.parse(String(rate.resetAt));
    const fallback = Date.now() + Math.max(1, input.windowSeconds) * 1000;
    const retryAfterSec = Math.max(
      1,
      Math.ceil(((Number.isFinite(resetMs) ? resetMs : fallback) - Date.now()) / 1000)
    );
    res.setHeader('Retry-After', String(retryAfterSec));
    throw new HttpError(429, 'Too many requests', 'RATE_LIMITED', { retryAfterSec });
  }
}

export const AI_DISCLAIMER =
  'AI-generated general information for education only — not personalised financial advice or investment advice. Verify with a qualified professional or official sources before acting.';
