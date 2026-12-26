import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from '@/api/_lib/http';
import { createFakeSql, createRes, type RecordedQuery } from './testUtils';

const H = vi.hoisted(() => ({
  userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
  calls: [] as RecordedQuery[],
  rateAllowed: true,
  rateCalls: [] as any[],
  getQuotes: vi.fn(),
  getMutualFund: vi.fn(),
  fetchNews: vi.fn(),
  signBlobToken: vi.fn(),
}));

vi.mock('@/api/_lib/auth', async () => {
  const { HttpError } = await import('@/api/_lib/http');
  return {
    requireAuth: vi.fn(async (req: any) => {
      if (!req?.headers?.authorization) {
        throw new HttpError(401, 'Authentication required', 'UNAUTHORIZED');
      }
      return { userId: H.userId, email: 'asha@example.in' };
    }),
  };
});

vi.mock('@/api/_lib/db', () => ({
  getDb: () => H.sql,
}));

vi.mock('@/api/_lib/rateLimit', () => ({
  checkRateLimit: vi.fn(async (input: any) => {
    H.rateCalls.push(input);
    return {
      allowed: H.rateAllowed,
      limit: input.limit,
      remaining: H.rateAllowed ? Math.max(0, input.limit - 1) : 0,
      resetAt: new Date(Date.now() + 61_000),
    };
  }),
}));

vi.mock('@/api/_lib/marketProviders', () => ({
  getQuotes: (...args: any[]) => H.getQuotes(...args),
  getMutualFund: (...args: any[]) => H.getMutualFund(...args),
  fetchNews: (...args: any[]) => H.fetchNews(...args),
}));

vi.mock('@vercel/blob/client', () => ({
  generateClientTokenFromReadWriteToken: (...args: any[]) => H.signBlobToken(...args),
}));

import chatHandler from '@/api/_routes/ai/chat';
import courseHandler from '@/api/_routes/ai/course';
import quizHandler from '@/api/_routes/ai/quiz';
import briefHandler from '@/api/_routes/ai/brief';
import categorizeHandler from '@/api/_routes/ai/categorize';
import parseDocumentHandler from '@/api/_routes/ai/parse-document';
import screenerHandler from '@/api/_routes/ai/screener';
import uploadSignHandler from '@/api/_routes/uploads/sign';

const AUTH_HEADERS = { authorization: 'Bearer test-token' };
const ENV_KEYS = [
  'GROQ_API_KEY',
  'GEMINI_API_KEY',
  'AI_PROVIDER',
  'GROQ_MODEL',
  'GROQ_VISION_MODEL',
  'GEMINI_MODEL',
  'GEMINI_VISION_MODEL',
  'BLOB_READ_WRITE_TOKEN',
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
];
const savedEnv: Record<string, string | undefined> = {};

function groqResponse(content: unknown, totalTokens = 321) {
  return {
    choices: [
      {
        message: {
          content: typeof content === 'string' ? content : JSON.stringify(content),
        },
      },
    ],
    usage: { total_tokens: totalTokens },
  };
}

function geminiResponse(content: unknown, totalTokens = 211) {
  return {
    candidates: [
      {
        content: {
          parts: [
            {
              text: typeof content === 'string' ? content : JSON.stringify(content),
            },
          ],
        },
      },
    ],
    usageMetadata: { totalTokenCount: totalTokens },
  };
}

function stubFetch(body: unknown, status = 200) {
  const mock = vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      })
  );
  vi.stubGlobal('fetch', mock);
  return mock;
}

function request(
  method: string,
  body?: unknown,
  headers: Record<string, string> = AUTH_HEADERS
): ApiRequest {
  return { method, headers, body } as unknown as ApiRequest;
}

function parseRequest(body: any, headers: Record<string, string> = {}) {
  return {
    method: 'POST',
    headers: { ...AUTH_HEADERS, ...headers },
    body,
  } as unknown as ApiRequest;
}

function requestJson(res: ReturnType<typeof createRes>) {
  return res.body;
}

beforeEach(() => {
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  for (const key of ENV_KEYS) delete process.env[key];

  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-21T02:30:00.000Z')); // 08:00 IST

  H.rateAllowed = true;
  H.rateCalls = [];
  H.getQuotes.mockReset();
  H.getMutualFund.mockReset();
  H.fetchNews.mockReset();
  H.signBlobToken.mockReset();
  H.signBlobToken.mockResolvedValue('vercel_client_token_test');

  const fake = createFakeSql(() => []);
  H.sql = fake.sql;
  H.calls = fake.calls;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

describe('POST /api/ai/chat', () => {
  it('sends an Indian-finance system prompt to Groq with a current non-deprecated model', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_test';
    const fetchMock = stubFetch(groqResponse('Start a diversified SIP first.'));
    const res = createRes();

    await chatHandler(
      request('POST', {
        messages: [{ role: 'user', content: 'How should I start investing in India?' }],
        context: { age: 28 },
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      reply: 'Start a diversified SIP first.',
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      usage: { totalTokens: 321 },
      aiGenerated: true,
    });
    expect(res.json.disclaimer).toMatch(/not personalised financial advice/i);
    expect(requestJson(res)).not.toContain('gsk_server_secret_test');

    expect(H.rateCalls[0]).toMatchObject({
      userId: H.userId,
      endpoint: 'ai-chat',
      limit: 30,
      windowSeconds: 3600,
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    const headers = new Headers(init.headers);
    expect(headers.get('authorization')).toBe('Bearer gsk_server_secret_test');
    const payload = JSON.parse(String(init.body));
    expect(payload.model).toBe('llama-3.3-70b-versatile');
    expect(payload.messages[0].role).toBe('system');
    expect(payload.messages[0].content).toMatch(/India/i);
    expect(payload.messages[0].content).toContain('28');
    expect(payload.messages.at(-1)).toMatchObject({
      role: 'user',
      content: 'How should I start investing in India?',
    });
  });

  it('supports BYOK via x-user-ai-key without echoing or persisting the key', async () => {
    const fetchMock = stubFetch(groqResponse('BYOK works.'));
    const res = createRes();
    const byok = 'gsk_byok_secret_should_not_leak';

    await chatHandler(
      parseRequest(
        { messages: [{ role: 'user', content: 'Explain ELSS.' }] },
        { 'x-user-ai-key': byok }
      ),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json.reply).toBe('BYOK works.');
    expect(requestJson(res)).not.toContain(byok);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(new Headers(init.headers).get('authorization')).toBe(`Bearer ${byok}`);
    expect(H.rateCalls[0]).toMatchObject({ endpoint: 'ai-chat', limit: 30 });
  });

  it('uses env-configurable Gemini defaults instead of deprecated preview models', async () => {
    process.env.GEMINI_API_KEY = 'AIza_test_server_key';
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_MODEL = 'gemini-2.5-pro';
    const fetchMock = stubFetch(geminiResponse('Gemini tax answer.'));
    const res = createRes();

    await chatHandler(
      request('POST', { messages: [{ role: 'user', content: 'Old vs new regime?' }] }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      reply: 'Gemini tax answer.',
      provider: 'gemini',
      model: 'gemini-2.5-pro',
      usage: { totalTokens: 211 },
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent'
    );
    expect(url).not.toMatch(/1\.5|2\.0-flash-lite-preview/);
    const headers = new Headers(init.headers);
    expect(headers.get('x-goog-api-key')).toBe('AIza_test_server_key');
    const payload = JSON.parse(String(init.body));
    expect(payload.systemInstruction.parts[0].text).toMatch(/India/i);
    expect(payload.contents.at(-1).parts[0].text).toBe('Old vs new regime?');
    expect(requestJson(res)).not.toContain('AIza_test_server_key');
  });

  it('returns 429 with Retry-After when the AI rate limit is exceeded', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_test';
    H.rateAllowed = false;
    const fetchMock = stubFetch(groqResponse('should not run'));
    const res = createRes();

    await chatHandler(
      request('POST', { messages: [{ role: 'user', content: 'Hello' }] }),
      res
    );

    expect(res.statusCode).toBe(429);
    expect(res.json.code).toBe('RATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(H.rateCalls[0]).toMatchObject({ endpoint: 'ai-chat', limit: 30 });
  });

  it('fails honestly with 503 when no server or BYOK AI credential is configured', async () => {
    const fetchMock = stubFetch(groqResponse('unused'));
    const res = createRes();

    await chatHandler(
      request('POST', { messages: [{ role: 'user', content: 'Hello' }] }),
      res
    );

    expect(res.statusCode).toBe(503);
    expect(res.json.code).toBe('AI_NOT_CONFIGURED');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('POST /api/ai/course', () => {
  const aiCourse = {
    title: 'Options Trading Basics',
    description: 'A beginner-friendly look at how Indian index options work.',
    icon: 'TrendingUp',
    color: 'text-blue-400',
    bg: 'bg-blue-500/10',
    category: 'Investing',
    lessons: [
      {
        title: 'Calls and puts',
        duration: '5 min',
        content: '# Calls and Puts\n\nA call gives the buyer the right to buy an index at a set strike price before expiry.',
      },
      {
        title: 'Understanding premiums',
        duration: '6 min',
        content: '# Understanding Premiums\n\nOption premiums are made up of intrinsic value and time value, which decays as expiry approaches.',
      },
      {
        title: 'Risk management',
        duration: '5 min',
        content: '# Risk Management\n\nNever write naked options without understanding margin calls, and size positions so one loss cannot wipe your capital.',
      },
    ],
  };

  it('returns a curated starter course when AI is not configured', async () => {
    const fetchMock = stubFetch(groqResponse('unused'));
    const res = createRes();

    await courseHandler(request('POST', { topic: 'Options', level: 'beginner' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      aiGenerated: false,
      provider: 'rules',
      course: { category: 'AI Course' },
    });
    expect(res.json.course.title).toContain('Options');
    expect(res.json.course.lessons).toHaveLength(3);
    expect(res.json.course.lessons[0].content.length).toBeGreaterThan(100);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(H.rateCalls[0]).toMatchObject({
      endpoint: 'ai-course',
      limit: 10,
      windowSeconds: 3600,
    });
  });

  it('returns a validated AI-generated course with lessons', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_test';
    const fetchMock = stubFetch(groqResponse(aiCourse));
    const res = createRes();

    await courseHandler(request('POST', { topic: 'Options trading', level: 'beginner' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      aiGenerated: true,
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      badge: 'AI-generated course',
    });
    expect(res.json.course.title).toBe('Options Trading Basics');
    expect(res.json.course.lessons).toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const payload = JSON.parse(String(init.body));
    expect(payload.response_format).toEqual({ type: 'json_object' });
    expect(payload.messages.at(-1).content).toContain('Options trading');
  });

  it('falls back to the starter course when the model returns invalid course JSON', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_test';
    stubFetch(groqResponse({ title: 'Broken', lessons: [] }));
    const res = createRes();

    await courseHandler(request('POST', { topic: 'Budgeting' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.json.aiGenerated).toBe(false);
    expect(res.json.provider).toBe('rules');
    expect(res.json.course.title).toContain('Budgeting');
  });

  it('rejects an invalid topic with 400', async () => {
    const res = createRes();
    await courseHandler(request('POST', { topic: 'x' }), res);
    expect(res.statusCode).toBe(400);
    expect(res.json.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/ai/quiz', () => {
  const aiQuiz = {
    questions: [
      {
        question: 'Which regulator licenses mutual funds in India?',
        options: ['RBI', 'SEBI', 'IRDAI', 'NPCI'],
        correct: 1,
        explanation: 'SEBI regulates mutual funds in India.',
      },
      {
        question: 'What does a SIP help you avoid?',
        options: ['Taxes', 'Market timing', 'Inflation', 'Exit loads'],
        correct: 1,
        explanation: 'SIPs invest on a fixed schedule, removing the need to time the market.',
      },
      {
        question: 'What is the main purpose of an emergency fund?',
        options: [
          'To maximise returns',
          'To cover unexpected essential expenses',
          'To trade options',
          'To replace term insurance',
        ],
        correct: 1,
        explanation: 'An emergency fund protects you from unexpected expenses and debt.',
      },
    ],
  };

  it('returns a unique curated daily quiz when AI is not configured', async () => {
    const fetchMock = stubFetch(groqResponse('unused'));
    const res = createRes();

    await quizHandler(request('POST', { count: 5 }), res);

    expect(res.statusCode).toBe(200);
    expect(res.json.aiGenerated).toBe(false);
    expect(res.json.provider).toBe('rules');
    expect(res.json.questions).toHaveLength(5);
    const texts = res.json.questions.map((q: any) => q.question);
    expect(new Set(texts).size).toBe(5);
    for (const question of res.json.questions) {
      expect(question.options).toHaveLength(4);
      expect(question.correct).toBeGreaterThanOrEqual(0);
      expect(question.correct).toBeLessThan(4);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(H.rateCalls[0]).toMatchObject({
      endpoint: 'ai-quiz',
      limit: 15,
      windowSeconds: 3600,
    });
  });

  it('returns a validated AI-generated quiz', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_test';
    const fetchMock = stubFetch(groqResponse(aiQuiz));
    const res = createRes();

    await quizHandler(request('POST', { topic: 'Mutual funds', count: 3 }), res);

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      aiGenerated: true,
      provider: 'groq',
      badge: 'AI-generated quiz',
    });
    expect(res.json.questions).toHaveLength(3);
    expect(res.json.questions[0]).toMatchObject({
      correct: 1,
      explanation: 'SEBI regulates mutual funds in India.',
    });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const payload = JSON.parse(String(init.body));
    expect(payload.response_format).toEqual({ type: 'json_object' });
    expect(payload.messages.at(-1).content).toContain('Mutual funds');
  });

  it('falls back to the curated pool when the model returns invalid quiz JSON', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_test';
    stubFetch(groqResponse({ questions: 'nope' }));
    const res = createRes();

    await quizHandler(request('POST', { count: 4 }), res);

    expect(res.statusCode).toBe(200);
    expect(res.json.aiGenerated).toBe(false);
    expect(res.json.questions).toHaveLength(4);
  });
});

describe('POST /api/ai/categorize', () => {
  it('falls back to deterministic Indian merchant rules when AI is not configured', async () => {
    const fetchMock = stubFetch(groqResponse('unused'));
    const res = createRes();

    await categorizeHandler(
      request('POST', {
        transactions: [
          { id: 't1', merchant: 'Swiggy order', amount: 450, type: 'debit' },
          { id: 't2', merchant: 'Salary Credit Acme', amount: 115000, type: 'credit' },
        ],
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json.aiGenerated).toBe(false);
    expect(res.json.provider).toBe('rules');
    expect(res.json.results[0]).toMatchObject({
      index: 0,
      id: 't1',
      category: 'Food',
      source: 'rules',
    });
    expect(res.json.results[1]).toMatchObject({
      index: 1,
      id: 't2',
      category: 'Income',
      source: 'rules',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    // Pure deterministic rules fallback must not burn the user's AI quota.
    expect(H.rateCalls).toHaveLength(0);
  });

  it('validates AI JSON with Zod and fills uncategorized rows from rules', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_test';
    const fetchMock = stubFetch(
      groqResponse({
        results: [{ index: 0, category: 'Dining', confidence: 0.93 }],
        anomalies: [
          {
            type: 'duplicate',
            severity: 'medium',
            description: 'Same amount charged twice in two days',
            transactionIndices: [0, 1],
            suggestion: 'Check with the merchant before filing a dispute',
          },
        ],
      })
    );
    const res = createRes();

    await categorizeHandler(
      request('POST', {
        transactions: [
          { id: 't1', merchant: 'Third Wave Coffee', amount: 420, type: 'debit' },
          { id: 't2', merchant: 'Third Wave Coffee', amount: 420, type: 'debit' },
        ],
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      aiGenerated: true,
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
    });
    expect(res.json.results[0]).toMatchObject({
      index: 0,
      category: 'Dining',
      confidence: 0.93,
      source: 'ai',
    });
    expect(res.json.results[1].index).toBe(1);
    expect(res.json.results[1].source).toBe('rules');
    expect(res.json.anomalies[0]).toMatchObject({
      type: 'duplicate',
      severity: 'medium',
      transactionIndices: [0, 1],
    });
    expect(res.json.badge).toMatch(/AI-assisted/i);
    expect(H.rateCalls[0]).toMatchObject({
      endpoint: 'ai-categorize',
      limit: 60,
      windowSeconds: 3600,
    });

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const payload = JSON.parse(String(init.body));
    expect(payload.response_format).toEqual({ type: 'json_object' });
    expect(payload.messages.at(-1).content).toContain('Third Wave Coffee');
  });

  it('falls back to deterministic rules when the model returns invalid JSON or schema', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_test';
    stubFetch(groqResponse('{"results":"not-an-array"}'));
    const res = createRes();

    await categorizeHandler(
      request('POST', {
        transactions: [{ merchant: 'Uber India', amount: 280, type: 'debit' }],
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json.aiGenerated).toBe(false);
    expect(res.json.results[0].category).toBe('Transport');
  });
});

describe('POST /api/ai/parse-document', () => {
  it('parses ITR text into the canonical camelCase contract', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_test';
    const fetchMock = stubFetch(
      groqResponse({
        assessmentYear: '2026-27',
        financialYear: '2025-26',
        regime: 'New',
        formType: 'ITR-1',
        pan: 'ABCDE1234F',
        grossIncome: 1500000,
        totalIncome: 1380000,
        totalDeductions: 120000,
        taxableIncome: 1380000,
        taxPaid: 90000,
        refundAmount: 0,
        incomeSources: {
          salary: 1500000,
          business: 0,
          capitalGains: { stcg: 0, ltcg: 0 },
          houseProperty: 0,
          other: 0,
        },
        deductions: { section80C: 120000, section80D: 25000, nps80CCD: 50000 },
        summary: 'Salaried ITR-1 filed under the new regime with ₹1.2L 80C deductions.',
      })
    );
    const res = createRes();

    await parseDocumentHandler(
      request('POST', {
        kind: 'itr',
        fileName: 'form16.pdf',
        text: 'Form 16 and ITR acknowledgement...',
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      kind: 'itr',
      aiGenerated: true,
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
    });
    expect(res.json.data.assessmentYear).toBe('2026-27');
    expect(res.json.data.financialYear).toBe('2025-26');
    expect(res.json.data.extractedData).toMatchObject({
      grossIncome: 1500000,
      totalIncome: 1380000,
      totalDeductions: 120000,
      taxableIncome: 1380000,
      regime: 'New',
      formType: 'ITR-1',
    });
    expect(res.json.data.extractedData.incomeSources.salary).toBe(1500000);
    expect(res.json.data.extractedData.deductions.section80C).toBe(120000);
    expect(res.json.data.summary).toMatch(/ITR-1/);
    expect(H.rateCalls[0]).toMatchObject({
      endpoint: 'ai-parse-document',
      limit: 10,
      windowSeconds: 3600,
    });

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const payload = JSON.parse(String(init.body));
    expect(payload.messages.at(-1).content).toMatch(/Chartered Accountant/i);
    expect(payload.messages.at(-1).content).toMatch(/ITR/i);
  });

  it('sends invoice images to Gemini vision with an env-configured model and normalizes items', async () => {
    process.env.GEMINI_API_KEY = 'AIza_test_server_key';
    process.env.AI_PROVIDER = 'gemini';
    process.env.GEMINI_VISION_MODEL = 'gemini-2.5-pro';
    const fetchMock = stubFetch(
      geminiResponse({
        vendorName: 'Acme Office Supplies',
        invoiceNumber: 'INV-2026-014',
        invoiceDate: '2026-12-01',
        dueDate: '2026-12-15',
        subtotal: 10000,
        taxAmount: 1800,
        totalAmount: 11800,
        currency: 'INR',
        gstNumber: '29ABCDE1234F1Z5',
        lineItems: [
          {
            description: 'Ergonomic chair',
            quantity: 1,
            unitPrice: 10000,
            amount: 10000,
            gstRate: 18,
          },
        ],
        category: 'Office Supplies',
        expenseType: 'Business',
        journalEntry: 'Dr. Office Supplies ₹10,000; Dr. Input GST ₹1,800; Cr. Accounts Payable ₹11,800',
        summary: 'Office furniture invoice from Acme with 18% GST.',
      })
    );
    const res = createRes();

    await parseDocumentHandler(
      request('POST', {
        kind: 'invoice',
        fileName: 'invoice.png',
        imageBase64: 'data:image/png;base64,AAAA',
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      kind: 'invoice',
      aiGenerated: true,
      provider: 'gemini',
      model: 'gemini-2.5-pro',
    });
    expect(res.json.data).toMatchObject({
      vendorName: 'Acme Office Supplies',
      invoiceNumber: 'INV-2026-014',
      totalAmount: 11800,
      taxAmount: 1800,
      expenseType: 'Business',
      gstNumber: '29ABCDE1234F1Z5',
    });
    expect(res.json.data.lineItems[0]).toMatchObject({
      description: 'Ergonomic chair',
      gstRate: 18,
      amount: 10000,
    });
    expect(res.json.data.journalEntry).toContain('Accounts Payable');
    expect(res.json.data.summary).toMatch(/Acme/);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent'
    );
    expect(url).not.toMatch(/1\.5|2\.0-flash-lite-preview/);
    const payload = JSON.parse(String(init.body));
    const userParts = payload.contents.at(-1).parts;
    expect(userParts.some((part: any) => part.inline_data?.mime_type === 'image/png')).toBe(true);
    expect(userParts.some((part: any) => part.inline_data?.data === 'AAAA')).toBe(true);
    expect(payload.systemInstruction.parts[0].text).toMatch(/Chartered Accountant/i);
  });

  it('returns 400 when neither text nor an image is supplied', async () => {
    const fetchMock = stubFetch(groqResponse('unused'));
    const res = createRes();

    await parseDocumentHandler(
      request('POST', { kind: 'bank_statement', fileName: 'statement.pdf' }),
      res
    );

    expect(res.statusCode).toBe(400);
    expect(res.json.code).toBe('VALIDATION_ERROR');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 502 when the AI output is not valid JSON or fails schema validation', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_test';
    stubFetch(groqResponse('{"transactions":[{"date":"not-a-date","merchant":"X","amount":-5}]}'));
    const res = createRes();

    await parseDocumentHandler(
      request('POST', {
        kind: 'bank_statement',
        fileName: 'statement.pdf',
        text: 'Statement rows',
      }),
      res
    );

    expect(res.statusCode).toBe(502);
    expect(res.json.code).toBe('AI_INVALID_RESPONSE');
  });
});

describe('POST /api/ai/screener', () => {
  it('validates AI results, clearly badges them, and enriches with real quotes only', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_test';
    H.getQuotes.mockResolvedValue([
      {
        symbol: 'TCS.NS',
        name: 'Tata Consultancy Services',
        price: 4120.5,
        previousClose: 4080,
        change: 40.5,
        changePercent: 0.99,
        currency: 'INR',
        exchange: 'NSE',
        asOf: '2026-12-21T02:25:00.000Z',
        source: 'yahoo',
        isStale: false,
        status: 'delayed',
      },
    ]);
    const fetchMock = stubFetch(
      groqResponse({
        results: [
          {
            symbol: 'TCS.NS',
            name: 'Tata Consultancy Services',
            exchange: 'NSE',
            reasoning: 'Consistent free cash flow and low debt in Indian IT services.',
            risk: 'Client spending slowdown in Western markets.',
          },
        ],
        summary: 'One large-cap Indian IT services leader matches the criteria.',
      })
    );
    const res = createRes();

    await screenerHandler(
      request('POST', { query: 'profitable Indian IT companies with low debt' }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      aiGenerated: true,
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      summary: 'One large-cap Indian IT services leader matches the criteria.',
    });
    expect(res.json.badge).toMatch(/AI-generated/i);
    expect(res.json.disclaimer).toMatch(/not investment advice/i);
    expect(res.json.results[0]).toMatchObject({
      symbol: 'TCS.NS',
      name: 'Tata Consultancy Services',
      reasoning: expect.stringContaining('free cash flow'),
      risk: expect.stringContaining('slowdown'),
      price: 4120.5,
      currency: 'INR',
      quoteStatus: 'delayed',
      isStale: false,
    });
    expect(H.getQuotes).toHaveBeenCalledWith(
      expect.arrayContaining(['TCS.NS']),
      expect.any(Object)
    );
    expect(H.rateCalls[0]).toMatchObject({
      endpoint: 'ai-screener',
      limit: 20,
      windowSeconds: 3600,
    });

    const fetchPayload = JSON.parse(
      String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)
    );
    expect(fetchPayload.response_format).toEqual({ type: 'json_object' });
    expect(fetchPayload.messages.at(-1).content).toContain('profitable Indian IT companies');
  });

  it('normalizes un-suffixed NSE symbols when looking up live quotes', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_test';
    H.getQuotes.mockResolvedValue([
      {
        symbol: 'TCS.NS',
        name: 'Tata Consultancy Services',
        price: 4100,
        currency: 'INR',
        exchange: 'NSE',
        asOf: '2026-12-21T02:25:00.000Z',
        source: 'yahoo',
        isStale: false,
        status: 'live',
      },
    ]);
    stubFetch(
      groqResponse({
        results: [
          {
            symbol: 'tcs',
            name: 'TCS',
            exchange: 'NSE',
            reasoning: 'Strong cash generation.',
          },
        ],
        summary: 'IT leader.',
      })
    );
    const res = createRes();
    await screenerHandler(request('POST', { query: 'quality IT stock' }), res);

    expect(res.statusCode).toBe(200);
    expect(H.getQuotes).toHaveBeenCalledWith(['TCS.NS'], expect.any(Object));
    expect(res.json.results[0]).toMatchObject({
      price: 4100,
      quoteStatus: 'live',
      isStale: false,
    });
  });

  it('never fabricates a price when live quotes are unavailable', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_test';
    H.getQuotes.mockResolvedValue([]);
    stubFetch(
      groqResponse({
        results: [
          {
            symbol: 'BEL.NS',
            name: 'Bharat Electronics',
            exchange: 'NSE',
            reasoning: 'Defence order book visibility.',
          },
        ],
        summary: 'Defence electronics candidate.',
      })
    );
    const res = createRes();

    await screenerHandler(request('POST', { query: 'defence electronics growth' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.json.results[0]).toMatchObject({
      symbol: 'BEL.NS',
      price: null,
      quoteStatus: 'unavailable',
    });
  });
});

describe('GET /api/ai/brief', () => {
  const RELIANCE_QUOTE = {
    symbol: 'RELIANCE.NS',
    name: 'Reliance Industries',
    price: 2890.5,
    previousClose: 2868,
    change: 22.5,
    changePercent: 0.78,
    currency: 'INR',
    exchange: 'NSE',
    asOf: '2026-12-21T02:20:00.000Z',
    source: 'yahoo',
    isStale: false,
    status: 'live',
  };

  beforeEach(() => {
    const fake = createFakeSql((text) => {
      if (/from public\.portfolio_holdings/i.test(text)) {
        return [
          {
            symbol: 'RELIANCE.NS',
            name: 'Reliance Industries',
            type: 'stock',
            exchange: 'NSE',
            scheme_code: null,
            quantity: '10',
            avg_price: '2450',
          },
          {
            symbol: '122639',
            name: 'Parag Parikh Flexi Cap Fund',
            type: 'mutual_fund',
            exchange: 'AMFI',
            scheme_code: '122639',
            quantity: '420',
            avg_price: '62.4',
          },
        ];
      }
      if (/from public\.price_alerts/i.test(text)) {
        return [
          {
            id: 'a1',
            symbol: 'RELIANCE.NS',
            exchange: 'NSE',
            condition: 'above',
            threshold: '2800',
            triggered_at: '2026-12-20T04:00:00.000Z',
            notes: 'Book partial profits',
          },
        ];
      }
      if (/from public\.recurring_transactions/i.test(text)) {
        return [
          {
            id: 'r1',
            merchant: 'Parag Parikh Flexi Cap SIP',
            amount: '15000',
            category: 'Investment',
            type: 'debit',
            frequency: 'monthly',
            next_due_date: '2026-12-22',
            kind: 'sip',
          },
          {
            id: 'r2',
            merchant: 'HDFC Home Loan EMI',
            amount: '38900',
            category: 'Housing',
            type: 'debit',
            frequency: 'monthly',
            next_due_date: '2026-12-25',
            kind: 'emi',
          },
        ];
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;

    H.getQuotes.mockResolvedValue([RELIANCE_QUOTE]);
    H.getMutualFund.mockResolvedValue({
      schemeCode: 122639,
      schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth',
      schemeCategory: 'Flexi Cap',
      fundHouse: 'PPFAS Mutual Fund',
      schemeType: 'Open Ended',
      isinGrowth: 'INF879O01019',
      nav: 95.2,
      navDate: '2026-12-19',
      history: [],
      asOf: '2026-12-19',
      status: 'ok',
      source: 'amfi',
      isStale: false,
    });
    H.fetchNews.mockResolvedValue({
      items: [
        {
          id: 'n1',
          title: 'Nifty ends higher as banks rally',
          link: 'https://www.moneycontrol.com/news/nifty-higher',
          source: 'Moneycontrol',
          publishedAt: '2026-12-21T01:30:00.000Z',
          summary: 'Banking stocks led gains.',
        },
        {
          id: 'n2',
          title: 'RBI holds repo rate steady',
          link: 'https://www.livemint.com/markets/rbi-repo',
          source: 'LiveMint',
          publishedAt: '2026-12-21T01:00:00.000Z',
          summary: 'Policy stance remains neutral.',
        },
        {
          id: 'n3',
          title: 'GST collections rise in December',
          link: 'https://economictimes.indiatimes.com/markets/gst-collections',
          source: 'Economic Times',
          publishedAt: '2026-12-21T00:30:00.000Z',
          summary: 'Collections rose 8% YoY.',
        },
        {
          id: 'n4',
          title: 'Fourth headline should be dropped',
          link: 'https://www.business-standard.com/markets/fourth',
          source: 'Business Standard',
          publishedAt: '2026-12-20T23:00:00.000Z',
          summary: 'Extra item.',
        },
      ],
      sources: ['Moneycontrol'],
      fetchedAt: '2026-12-21T02:30:00.000Z',
      status: 'ok',
      isStale: false,
    });
  });

  it('synthesizes movers, triggered alerts, upcoming SIPs/EMIs, and exactly 3 safe headlines with AI', async () => {
    process.env.GROQ_API_KEY = 'gsk_server_secret_test';
    const fetchMock = stubFetch(
      groqResponse({
        headline: 'Reliance leads; SIP and EMI week ahead',
        summary: 'Reliance is up 0.78% while your fund NAV is fresh. Keep ₹53,900 ready this week.',
        actionItems: ['Set aside ₹53,900 for the upcoming SIP and EMI this week.'],
      })
    );
    const res = createRes();

    await briefHandler(request('GET'), res);

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      edition: 'morning',
      aiGenerated: true,
      provider: 'groq',
      model: 'llama-3.3-70b-versatile',
      headline: 'Reliance leads; SIP and EMI week ahead',
      summary: 'Reliance is up 0.78% while your fund NAV is fresh. Keep ₹53,900 ready this week.',
      actionItems: ['Set aside ₹53,900 for the upcoming SIP and EMI this week.'],
    });
    expect(res.json.aiBadge).toMatch(/AI-generated/i);
    expect(res.json.disclaimer).toMatch(/not investment advice/i);
    expect(res.json.movers).toHaveLength(2);
    const stockMover = res.json.movers.find((m: any) => m.symbol === 'RELIANCE.NS');
    expect(stockMover).toMatchObject({
      symbol: 'RELIANCE.NS',
      price: 2890.5,
      changePercent: 0.78,
      isStale: false,
      status: 'live',
    });
    const fundMover = res.json.movers.find((m: any) => m.symbol === '122639');
    expect(fundMover).toMatchObject({
      price: 95.2,
      isStale: false,
    });

    expect(res.json.triggeredAlerts).toHaveLength(1);
    expect(res.json.triggeredAlerts[0]).toMatchObject({
      id: 'a1',
      symbol: 'RELIANCE.NS',
      condition: 'above',
      threshold: 2800,
      notes: 'Book partial profits',
    });

    expect(res.json.upcoming).toHaveLength(2);
    expect(res.json.upcoming[0]).toMatchObject({
      id: 'r1',
      merchant: 'Parag Parikh Flexi Cap SIP',
      amount: 15000,
      kind: 'sip',
      nextDueDate: '2026-12-22',
      daysUntil: 1,
    });
    expect(res.json.upcoming[1]).toMatchObject({
      id: 'r2',
      merchant: 'HDFC Home Loan EMI',
      amount: 38900,
      kind: 'emi',
      nextDueDate: '2026-12-25',
      daysUntil: 4,
    });

    expect(res.json.news).toHaveLength(3);
    expect(res.json.news.map((n: any) => n.title)).toEqual([
      'Nifty ends higher as banks rally',
      'RBI holds repo rate steady',
      'GST collections rise in December',
    ]);
    for (const item of res.json.news) {
      expect(item.link).toMatch(/^https:\/\//);
    }
    expect(res.json.dataFreshness).toMatchObject({ isStale: false });

    expect(H.rateCalls[0]).toMatchObject({
      endpoint: 'ai-brief',
      limit: 6,
      windowSeconds: 86400,
    });
    expect(H.getQuotes).toHaveBeenCalledWith(
      expect.arrayContaining(['RELIANCE.NS']),
      expect.any(Object)
    );
    expect(H.fetchNews).toHaveBeenCalledTimes(1);

    const fetchPayload = JSON.parse(
      String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)
    );
    const prompt = fetchPayload.messages.at(-1).content;
    expect(prompt).toContain('RELIANCE.NS');
    expect(prompt).toContain('Nifty ends higher as banks rally');
    expect(prompt).toContain('Parag Parikh Flexi Cap SIP');
    expect(prompt).not.toContain('Fourth headline should be dropped');
  });

  it('falls back to a deterministic brief without fake AI claims when no key is configured', async () => {
    const fetchMock = stubFetch(groqResponse('should not be called'));
    const res = createRes();

    await briefHandler(request('GET'), res);

    expect(res.statusCode).toBe(200);
    expect(res.json.aiGenerated).toBe(false);
    expect(res.json.provider).toBeNull();
    expect(res.json.model).toBeNull();
    expect(res.json.aiBadge).toMatch(/Rule-based/i);
    expect(res.json.headline).toMatch(/Reliance/i);
    expect(res.json.summary).toMatch(/₹53,900|53,900/);
    expect(res.json.actionItems.length).toBeGreaterThan(0);
    expect(res.json.news).toHaveLength(3);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 429 with Retry-After when the daily brief limit is exceeded', async () => {
    H.rateAllowed = false;
    const res = createRes();
    await briefHandler(request('GET'), res);
    expect(res.statusCode).toBe(429);
    expect(res.json.code).toBe('RATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBeGreaterThanOrEqual(1);
  });

  it('serves cached brief without burning daily rate limit or calling AI again', async () => {
    const fake = createFakeSql((text) => {
      if (/from public\.market_cache/i.test(text)) {
        return [
          {
            payload: {
              edition: 'morning',
              aiGenerated: true,
              aiBadge: 'AI-generated brief',
              headline: 'Cached brief headline',
              summary: 'Cached summary',
              actionItems: ['Keep SIP funded'],
            },
            source: 'groq',
            fetched_at: '2026-12-21T02:25:00.000Z',
            expires_at: '2026-12-21T04:25:00.000Z',
          },
        ];
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;
    H.rateAllowed = false;
    const savedDb = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/test';
    try {
      const res = createRes();
      await briefHandler(request('GET'), res);
      expect(res.statusCode).toBe(200);
      expect(res.json).toMatchObject({
        headline: 'Cached brief headline',
        cached: true,
      });
      expect(H.rateCalls).toHaveLength(0);
    } finally {
      if (savedDb === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = savedDb;
    }
  });
});

describe('POST /api/uploads/sign', () => {
  it('mints a scoped Vercel Blob client token for an allowed document upload', async () => {
    process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_test_token';
    const res = createRes();

    await uploadSignHandler(
      request('POST', {
        filename: 'Invoice_2026.pdf',
        contentType: 'application/pdf',
        kind: 'invoice',
        size: 250_000,
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      provider: 'vercel-blob',
      access: 'private',
      contentType: 'application/pdf',
      uploadMethod: 'put',
      token: 'vercel_client_token_test',
    });
    expect(res.json.pathname).toMatch(
      new RegExp(`^invoice/${H.userId}/[0-9a-f-]+-Invoice_2026\\.pdf$`)
    );
    expect(res.json.maxSizeBytes).toBeGreaterThanOrEqual(250_000);
    expect(res.json.expiresAt).toBe('2026-12-21T02:40:00.000Z');
    expect(H.signBlobToken).toHaveBeenCalledWith(
      expect.objectContaining({
        token: 'vercel_blob_rw_test_token',
        pathname: res.json.pathname,
        allowedContentTypes: ['application/pdf'],
        maximumSizeInBytes: res.json.maxSizeBytes,
        addRandomSuffix: true,
        allowOverwrite: false,
      })
    );
    expect(res.json.pathname).not.toContain('..');
    expect(H.rateCalls[0]).toMatchObject({
      endpoint: 'uploads-sign',
      limit: 20,
      windowSeconds: 3600,
    });
  });

  it('rejects disallowed file types before signing', async () => {
    process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_test_token';
    const res = createRes();

    await uploadSignHandler(
      request('POST', {
        filename: 'avatar.svg',
        contentType: 'image/svg+xml',
        kind: 'avatar',
        size: 12_000,
      }),
      res
    );

    expect(res.statusCode).toBe(400);
    expect(res.json.code).toBe('VALIDATION_ERROR');
    expect(H.signBlobToken).not.toHaveBeenCalled();
  });

  it('returns 503 when neither Vercel Blob nor Cloudinary is configured', async () => {
    const res = createRes();
    await uploadSignHandler(
      request('POST', {
        filename: 'invoice.pdf',
        contentType: 'application/pdf',
        kind: 'invoice',
      }),
      res
    );
    expect(res.statusCode).toBe(503);
    expect(res.json.code).toBe('UPLOAD_NOT_CONFIGURED');
    expect(H.signBlobToken).not.toHaveBeenCalled();
  });

  it('supports a signed Cloudinary preset fallback when configured', async () => {
    process.env.CLOUDINARY_CLOUD_NAME = 'rupeewise-demo';
    process.env.CLOUDINARY_API_KEY = 'cloud_key_test';
    process.env.CLOUDINARY_API_SECRET = 'cloud_secret_test';
    const res = createRes();

    await uploadSignHandler(
      request('POST', {
        filename: 'statement.pdf',
        contentType: 'application/pdf',
        kind: 'statement',
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      provider: 'cloudinary',
      uploadMethod: 'post',
      uploadUrl: 'https://api.cloudinary.com/v1_1/rupeewise-demo/auto/upload',
      apiKey: 'cloud_key_test',
      folder: `rupeewise/statement/${H.userId}`,
    });
    expect(res.json.signature).toMatch(/^[0-9a-f]{40}$/);
    expect(res.json.timestamp).toEqual(expect.any(Number));
    expect(JSON.stringify(res.json)).not.toContain('cloud_secret_test');
  });
});
