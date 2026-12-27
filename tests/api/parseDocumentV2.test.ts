import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from '@/api/_lib/http';
import { createRes } from './testUtils';

const H = vi.hoisted(() => ({
  userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
}));

vi.mock('@/api/_lib/auth', () => ({
  requireAuth: vi.fn(async () => ({ userId: H.userId, email: 'asha@example.in' })),
}));
vi.mock('@/api/_lib/rateLimit', () => ({
  checkRateLimit: vi.fn(async (input: { limit: number }) => ({
    allowed: true,
    limit: input.limit,
    remaining: input.limit - 1,
    resetAt: new Date(Date.now() + 60_000),
  })),
}));

import parseDocumentHandler from '@/api/_routes/ai/parse-document';

function groqReply(obj: unknown) {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(obj) } }],
      usage: { total_tokens: 120 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } }
  );
}

describe('POST /api/ai/parse-document v2 kinds & arithmetic checks', () => {
  const prevKey = process.env.GROQ_API_KEY;
  const prevProvider = process.env.AI_PROVIDER;

  beforeEach(() => {
    process.env.GROQ_API_KEY = 'gsk_test_parse_doc_v2';
    delete process.env.AI_PROVIDER;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (prevKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = prevKey;
    if (prevProvider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = prevProvider;
  });

  it('parses upi_receipt and preserves confidence score', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        groqReply({
          merchant: 'Swiggy',
          amount: 420,
          date: '2026-12-20',
          utr: '635412345678',
          status: 'SUCCESS',
          confidence: 0.94,
        })
      )
    );
    const res = createRes();
    await parseDocumentHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok' },
        body: { kind: 'upi_receipt', text: 'Paid Rs 420 to Swiggy on 20 Dec 2026' },
      } as unknown as ApiRequest,
      res
    );
    expect(res.statusCode).toBe(200);
    expect(res.json.kind).toBe('upi_receipt');
    expect(res.json.data).toMatchObject({ merchant: 'Swiggy', amount: 420, confidence: 0.94 });
  });

  it('parses contract_note and emits deterministic arithmetic verification', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        groqReply({
          broker: 'Zerodha',
          tradeDate: '2026-12-20',
          netObligation: -25050,
          totalCharges: 50,
          trades: [{ symbol: 'RELIANCE', side: 'buy', quantity: 10, price: 2500 }],
        })
      )
    );
    const res = createRes();
    await parseDocumentHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok' },
        body: { kind: 'contract_note', text: 'Zerodha contract note BUY 10 RELIANCE @ 2500' },
      } as unknown as ApiRequest,
      res
    );
    expect(res.statusCode).toBe(200);
    expect(res.json.kind).toBe('contract_note');
    expect(res.json.arithmeticChecks).toEqual([
      {
        label: 'Net trade value minus charges vs net obligation',
        expected: -25050,
        actual: -25050,
      },
    ]);
  });

  it('emits arithmetic mismatch check on invoice when subtotal + tax !== totalAmount', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        groqReply({
          vendorName: 'Acme',
          invoiceNumber: 'INV-1',
          invoiceDate: '2026-12-01',
          subtotal: 1000,
          taxAmount: 180,
          totalAmount: 1500,
          currency: 'INR',
          lineItems: [],
          category: 'Office',
          expenseType: 'Business',
          journalEntry: 'Dr Office Cr AP',
          summary: 'Test mismatch',
        })
      )
    );
    const res = createRes();
    await parseDocumentHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok' },
        body: { kind: 'invoice', text: 'Invoice INV-1 subtotal 1000 tax 180 total 1500' },
      } as unknown as ApiRequest,
      res
    );
    expect(res.statusCode).toBe(200);
    expect(res.json.arithmeticChecks).toEqual([
      { label: 'Subtotal + tax vs total amount', expected: 1180, actual: 1500 },
    ]);
  });
});
