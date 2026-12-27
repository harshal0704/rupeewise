import { z } from 'zod';
import { aiParseDocumentInputSchema } from '../../../lib/validators';
import { mapExtractedItrData } from '../../../lib/mappers';
import { requireAuth } from '../../_lib/auth';
import { enforceAiRateLimit, generateAiText, parseAiJson, requireAiConfig } from '../../_lib/ai';
import { fenceUntrustedData, UNTRUSTED_DATA_SYSTEM_RULE } from '../../_lib/aiGuardrails';
import { HttpError, parseBody, requireMethod, withHandler } from '../../_lib/http';

const itrSchema = z.object({
  assessmentYear: z.string().min(4).max(10),
  financialYear: z.string().min(4).max(10),
  regime: z.enum(['Old', 'New']),
  formType: z.string().min(3).max(20),
  pan: z.string().max(20).optional(),
  grossIncome: z.number().finite().nonnegative(),
  totalIncome: z.number().finite().nonnegative(),
  totalDeductions: z.number().finite().nonnegative(),
  taxableIncome: z.number().finite().nonnegative(),
  taxPaid: z.number().finite().nonnegative(),
  refundAmount: z.number().finite().nonnegative(),
  incomeSources: z.object({
    salary: z.number().finite().nonnegative().optional().default(0),
    business: z.number().finite().nonnegative().optional().default(0),
    capitalGains: z.object({
      stcg: z.number().finite().nonnegative().optional().default(0),
      ltcg: z.number().finite().nonnegative().optional().default(0),
    }).optional(),
    houseProperty: z.number().finite().nonnegative().optional().default(0),
    other: z.number().finite().nonnegative().optional().default(0),
  }).optional(),
  deductions: z.record(z.string(), z.number().finite().nonnegative()).optional().default({}),
  summary: z.string().min(1).max(4000),
});

const invoiceSchema = z.object({
  vendorName: z.string().trim().min(1).max(160),
  invoiceNumber: z.string().trim().min(1).max(80),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  subtotal: z.number().finite().nonnegative(),
  taxAmount: z.number().finite().nonnegative(),
  totalAmount: z.number().finite().nonnegative(),
  currency: z.string().trim().min(3).max(5).default('INR'),
  gstNumber: z.string().trim().max(30).optional(),
  lineItems: z.array(z.object({
    description: z.string().trim().min(1).max(500),
    quantity: z.number().finite().nonnegative(),
    unitPrice: z.number().finite().nonnegative(),
    amount: z.number().finite().nonnegative(),
    gstRate: z.number().finite().nonnegative().optional(),
  })).max(500),
  category: z.string().trim().min(1).max(60),
  expenseType: z.enum(['Business', 'Personal', 'Mixed']),
  journalEntry: z.string().trim().min(1).max(1000),
  summary: z.string().trim().min(1).max(4000),
});

const bankSchema = z.object({
  transactions: z.array(z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    merchant: z.string().trim().min(1).max(300),
    amount: z.number().finite().positive(),
    type: z.enum(['debit', 'credit']).optional().default('debit'),
    confidence: z.number().finite().min(0).max(1).optional(),
  })).min(1),
});

const upiReceiptSchema = z.object({
  merchant: z.string().trim().min(1).max(200),
  amount: z.number().finite().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  utr: z.string().trim().max(40).optional(),
  status: z.enum(['SUCCESS', 'PENDING', 'FAILED']).default('SUCCESS'),
  confidence: z.number().finite().min(0).max(1).optional().default(0.8),
});

const contractNoteSchema = z.object({
  broker: z.string().trim().min(1).max(100),
  tradeDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  netObligation: z.number().finite(),
  totalCharges: z.number().finite().nonnegative().default(0),
  trades: z.array(z.object({
    symbol: z.string().trim().min(1).max(40),
    side: z.enum(['buy', 'sell']),
    quantity: z.number().finite().positive(),
    price: z.number().finite().positive(),
  })).min(1).max(500),
});

export default withHandler(async (req, res) => {
  requireMethod(req, 'POST');
  const { userId } = await requireAuth(req);
  const body = await parseBody(req, aiParseDocumentInputSchema);

  if (!body.text?.trim() && !body.imageBase64?.trim()) {
    throw new HttpError(
      400,
      'Text or base64 image data is required (remote imageUrl fetching is not supported)',
      'VALIDATION_ERROR'
    );
  }

  const config = requireAiConfig(req, { vision: Boolean(body.imageBase64) });
  await enforceAiRateLimit(res, {
    userId,
    endpoint: 'ai-parse-document',
    limit: 10,
    windowSeconds: 3600,
    provider: config.provider,
    model: config.model,
  });

  let image: { base64: string; mimeType: string } | undefined;
  if (body.imageBase64) {
    const match = /^data:([^;]+);base64,(.*)$/s.exec(body.imageBase64);
    image = match
      ? { mimeType: match[1], base64: match[2] }
      : { mimeType: 'application/octet-stream', base64: body.imageBase64 };
  }

  const fencedText = fenceUntrustedData('document_text', body.text ?? '', 40_000);
  let prompt: string;
  if (body.kind === 'itr' || body.kind === 'form16_part_b') {
    prompt = `You are analyzing an Indian ITR/Form 16 document. As a Chartered Accountant, extract strict JSON with assessmentYear, financialYear, regime, formType, pan, grossIncome, totalIncome, totalDeductions, taxableIncome, taxPaid, refundAmount, incomeSources, deductions, and summary.\nSource text:\n${fencedText}`;
  } else if (body.kind === 'invoice') {
    prompt = `You are an Indian Chartered Accountant analyzing an invoice or receipt. Extract strict JSON with vendorName, invoiceNumber, invoiceDate, dueDate, subtotal, taxAmount, totalAmount, currency, gstNumber, lineItems, category, expenseType, journalEntry, and summary.\nSource text:\n${fencedText}`;
  } else if (body.kind === 'upi_receipt') {
    prompt = `Extract this Indian UPI payment receipt into strict JSON {"merchant":"...","amount":123,"date":"YYYY-MM-DD","utr":"...","status":"SUCCESS","confidence":0.9}.\nSource text:\n${fencedText}`;
  } else if (body.kind === 'contract_note') {
    prompt = `Extract this Indian broker contract note into strict JSON {"broker":"...","tradeDate":"YYYY-MM-DD","netObligation":1234,"totalCharges":25,"trades":[{"symbol":"RELIANCE","side":"buy","quantity":10,"price":2500}]}.\nSource text:\n${fencedText}`;
  } else {
    prompt = `Parse this bank statement text into strict JSON {"transactions":[{"date":"YYYY-MM-DD","merchant":"...","amount":123,"type":"debit"}]}. Set type to "credit" for deposits/salary/refunds and "debit" for spends/withdrawals. Ignore balance-only alerts and OTPs.\nSource text:\n${fencedText}`;
  }

  const generated = await generateAiText(config, {
    system: `You are an Indian Chartered Accountant. Produce only valid structured JSON and never infer unsupported numeric values. ${UNTRUSTED_DATA_SYSTEM_RULE}`,
    messages: [{ role: 'user', content: prompt }],
    json: true,
    image,
  });

  if (body.kind === 'itr' || body.kind === 'form16_part_b') {
    const parsed = parseAiJson(generated.text, itrSchema);
    const { summary, ...canonical } = parsed;
    const arithmeticChecks = [
      {
        label: 'Gross income minus deductions vs taxable income',
        expected: Math.max(0, parsed.grossIncome - parsed.totalDeductions),
        actual: parsed.taxableIncome,
      },
    ];
    return {
      kind: body.kind,
      aiGenerated: true,
      provider: generated.provider,
      model: generated.model,
      usage: generated.usage,
      arithmeticChecks,
      data: {
        assessmentYear: parsed.assessmentYear,
        financialYear: parsed.financialYear,
        extractedData: mapExtractedItrData(canonical),
        summary,
      },
    };
  }

  if (body.kind === 'invoice') {
    const parsed = parseAiJson(generated.text, invoiceSchema);
    const arithmeticChecks = [
      {
        label: 'Subtotal + tax vs total amount',
        expected: parsed.subtotal + parsed.taxAmount,
        actual: parsed.totalAmount,
      },
    ];
    return {
      kind: 'invoice',
      aiGenerated: true,
      provider: generated.provider,
      model: generated.model,
      usage: generated.usage,
      arithmeticChecks,
      data: parsed,
    };
  }

  if (body.kind === 'upi_receipt') {
    const parsed = parseAiJson(generated.text, upiReceiptSchema);
    return {
      kind: 'upi_receipt',
      aiGenerated: true,
      provider: generated.provider,
      model: generated.model,
      usage: generated.usage,
      arithmeticChecks: [],
      data: parsed,
    };
  }

  if (body.kind === 'contract_note') {
    const parsed = parseAiJson(generated.text, contractNoteSchema);
    const grossSum = parsed.trades.reduce(
      (sum, t) => sum + (t.side === 'buy' ? -1 : 1) * t.quantity * t.price,
      0
    );
    return {
      kind: 'contract_note',
      aiGenerated: true,
      provider: generated.provider,
      model: generated.model,
      usage: generated.usage,
      arithmeticChecks: [
        {
          label: 'Net trade value minus charges vs net obligation',
          expected: grossSum - parsed.totalCharges,
          actual: parsed.netObligation,
        },
      ],
      data: parsed,
    };
  }

  const parsed = parseAiJson(generated.text, bankSchema);
  return {
    kind: 'bank_statement',
    aiGenerated: true,
    provider: generated.provider,
    model: generated.model,
    usage: generated.usage,
    arithmeticChecks: [],
    data: parsed,
  };
});
