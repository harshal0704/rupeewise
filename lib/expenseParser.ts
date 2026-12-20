import type { Transaction } from '@/types';

export type PaymentMethod = Transaction['paymentMethod'];

export interface ParsedQuickExpense {
  merchant: string;
  amount: number;
  type: 'debit' | 'credit';
  paymentMethod: PaymentMethod;
  category: string;
  date?: string;
}

const OTP_RE = /\b(otp|one[\s-]?time\s+password|verification\s+code|security\s+code|passcode|voucher\s+code|do\s+not\s+share)\b/i;
const TXN_WORD_RE = /\b(debit(?:ed)?|credit(?:ed)?|spent|paid|purchase[d]?|withdrawn|withdraw|sent|received|deposited|refund(?:ed)?)\b/i;

const CATEGORY_RULES: { category: string; keywords: RegExp }[] = [
  { category: 'Income', keywords: /\b(salary|interest\s+credit|dividend|refund|reversal|credited\s+by\s+employer)\b/i },
  { category: 'Food', keywords: /\b(swiggy|zomato|dominos|pizza|restaurant|cafe|starbucks|zepto|blinkit|bigbasket|instamart|grocery|food|dining|bakery|chai)\b/i },
  { category: 'Transport', keywords: /\b(uber|ola|rapido|metro|irctc|fuel|petrol|diesel|cab|auto|train|flight|indigo|redbus|toll|fastag)\b/i },
  { category: 'Shopping', keywords: /\b(amazon|flipkart|myntra|ajio|meesho|nykaa|store|mall|mart|fashion|shopping)\b/i },
  { category: 'Bills', keywords: /\b(airtel|jio|\bvi\b|bescom|electricity|water\s+bill|broadband|gas\s+bill|recharge|dth|tata\s+power|bsnl|postpaid|bill\s+pay)\b/i },
  { category: 'Entertainment', keywords: /\b(netflix|spotify|prime|hotstar|youtube|movie|pvr|inox|bookmyshow|game|disney)\b/i },
  { category: 'Health', keywords: /\b(pharmacy|apollo|medplus|hospital|clinic|health|1mg|pharmeasy|doctor|lab|diagnostic)\b/i },
  { category: 'Education', keywords: /\b(udemy|coursera|school|college|tuition|course|unacademy|byju)\b/i },
  { category: 'Rent', keywords: /\b(rent|landlord|maintenance|society)\b/i },
  { category: 'Investment', keywords: /\b(zerodha|groww|upstox|angel|sip|mutual\s+fund|nps|ppf|elss|nse|bse|demat)\b/i },
  { category: 'Transfer', keywords: /\b(transfer|imps|neft|rtgs|self)\b/i },
];

export function inferCategory(text: string, type: 'debit' | 'credit' = 'debit'): string {
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.test(text)) return rule.category;
  }
  return type === 'credit' ? 'Income' : 'Other';
}

function titleCase(input: string): string {
  return input
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function parseDateToken(text: string): string | undefined {
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = text.match(/\bon\s+(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/i);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    let yyyy = Number(dmy[3]);
    if (yyyy < 100) yyyy += yyyy < 50 ? 2000 : 1900;
    return `${yyyy}-${mm}-${dd}`;
  }
  return undefined;
}

function detectPaymentMethod(text: string): PaymentMethod {
  if (/\bupi\b/i.test(text)) return 'UPI';
  if (/\b(card|visa|mastercard|rupay|pos)\b/i.test(text)) return 'Card';
  if (/\b(atm|cash|withdrawn)\b/i.test(text)) return 'Cash';
  if (/\b(netbanking|net\s+banking|neft|imps|rtgs|bank)\b/i.test(text)) return 'NetBanking';
  return 'UPI';
}

function extractMerchant(text: string, type: 'debit' | 'credit'): string | null {
  const patterns =
    type === 'credit'
      ? [
          /\bfrom\s+([A-Za-z0-9&*._\- ]+?)(?=\s+(?:via|on|using|ref|for)\b|[.,]|\s*$)/i,
          /\b(?:to|at)\s+([A-Za-z0-9&*._\- ]+?)(?=\s+(?:via|on|using|ref|from)\b|[.,]|\s*$)/i,
        ]
      : [
          /\bto\s+([A-Za-z0-9&*._\- ]+?)(?=\s+(?:via|on|using|ref|from|for)\b|[.,]|\s*$)/i,
          /\bat\s+([A-Za-z0-9&*._\- ]+?)(?=\s+(?:via|on|using|ref|from)\b|[.,]|\s*$)/i,
        ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const cleaned = m[1].replace(/\b(a\/c|account|acct|xx\d+|\d{3,})\b/gi, '').trim();
      if (cleaned && !/^(a\/c|account)$/i.test(cleaned) && /\p{L}/u.test(cleaned)) return cleaned;
    }
  }
  return null;
}

/**
 * Parse a quick-add line — either natural language ("uber 280") or a pasted
 * Indian bank SMS ("Rs.450.00 debited from A/c XX1234 to SWIGGY via UPI").
 * Rejects OTP messages and balance-only alerts (never logs an OTP as money).
 */
export function parseQuickExpense(input: string): ParsedQuickExpense | null {
  if (typeof input !== 'string') return null;
  const text = input.replace(/\s+/g, ' ').trim();
  if (!text) return null;

  // Security guard: never treat OTP / security-code messages as expenses.
  if (OTP_RE.test(text)) return null;

  const hasCurrencyMarker = /(?:₹|\brs\.?\b|\binr\b)/i.test(text);

  // Reject balance-only alerts that carry no transaction verb.
  if (/\bbalance\b/i.test(text) && !TXN_WORD_RE.test(text)) return null;

  // Extract amount: currency-marked amount first, else the last standalone number.
  let amount: number | null = null;
  const currencyMatch = text.match(/(?:₹|\brs\.?\s*|\binr\s*)([\d,]+(?:\.\d{1,2})?)/i);
  if (currencyMatch) {
    amount = Number(currencyMatch[1].replace(/,/g, ''));
  } else {
    const numbers = [...text.matchAll(/(?:^|\s)(\d[\d,]*(?:\.\d{1,2})?)(?=\s|$)/g)].map((m) =>
      Number(m[1].replace(/,/g, ''))
    );
    if (numbers.length > 0) amount = numbers[numbers.length - 1];
  }
  if (amount === null || !Number.isFinite(amount) || amount <= 0) return null;

  // For SMS-style text with no transaction verb and no currency marker, reject.
  const looksLikeSms = /\b(a\/c|acct|account|xx\d+)\b/i.test(text);
  if (looksLikeSms && !TXN_WORD_RE.test(text)) return null;

  let type: 'debit' | 'credit' = 'debit';
  if (/\b(credited|received|refund(?:ed)?|deposited|salary\s+credit|reversal)\b/i.test(text)) {
    type = 'credit';
  } else if (!hasCurrencyMarker && !TXN_WORD_RE.test(text)) {
    // Natural language like "uber 280" implies a debit.
    type = 'debit';
  }

  const merchantRaw = extractMerchant(text, type);
  let merchant: string;
  if (merchantRaw) {
    merchant = titleCase(merchantRaw);
  } else {
    // Natural language: use the words before the amount.
    const beforeAmount = text
      .replace(/(?:₹|\brs\.?\s*|\binr\s*)?[\d,]+(?:\.\d{1,2})?/i, ' ')
      .replace(/\b(spent|paid|received|for|on|at|via|upi|rs|inr)\b/gi, ' ')
      .trim();
    if (!beforeAmount) return null;
    if (!hasCurrencyMarker && !TXN_WORD_RE.test(text) && !/\p{L}/u.test(beforeAmount)) return null;
    merchant = titleCase(beforeAmount.split(' ').slice(0, 3).join(' '));
  }

  if (!merchant) return null;

  const category = inferCategory(`${merchant} ${text}`, type);
  const paymentMethod = detectPaymentMethod(text);
  const date = parseDateToken(text);

  return {
    merchant,
    amount: Math.round(amount * 100) / 100,
    type,
    paymentMethod,
    category,
    ...(date ? { date } : {}),
  };
}

export interface DetectedSubscription {
  merchant: string;
  avgAmount: number;
  cadenceDays: number;
  annualCost: number;
  priceHikedPct: number | null;
  lastDate: string;
}

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Detect recurring subscription debits (monthly/weekly/yearly cadence) and
 * flag price hikes between the earliest and latest charge.
 */
export function detectSubscriptions(transactions: Transaction[]): DetectedSubscription[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (!t || t.type !== 'debit' || !Number.isFinite(t.amount) || t.amount <= 0) continue;
    const key = t.merchant.trim().toUpperCase();
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(t);
    groups.set(key, list);
  }

  const results: DetectedSubscription[] = [];

  for (const [merchant, items] of groups) {
    if (items.length < 3) continue;
    const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
    const times = sorted.map((t) => new Date(t.date).getTime()).filter((n) => Number.isFinite(n));
    if (times.length < 3) continue;

    const diffs: number[] = [];
    for (let i = 1; i < times.length; i++) {
      const d = (times[i] - times[i - 1]) / 86400000;
      if (d > 0) diffs.push(d);
    }
    const cadence = median(diffs);
    let annualMultiplier: number | null = null;
    if (cadence >= 24 && cadence <= 36) annualMultiplier = 12;
    else if (cadence >= 6 && cadence <= 8) annualMultiplier = 52;
    else if (cadence >= 350 && cadence <= 380) annualMultiplier = 1;
    if (annualMultiplier === null) continue;

    const amounts = sorted.map((t) => t.amount);
    const avgAmount = amounts.reduce((s, a) => s + a, 0) / amounts.length;
    const latestAmount = amounts[amounts.length - 1];
    const earliestAmount = amounts[0];
    const priceHikedPct =
      earliestAmount > 0 && latestAmount > earliestAmount
        ? Math.round(((latestAmount - earliestAmount) / earliestAmount) * 10000) / 100
        : null;

    results.push({
      merchant,
      avgAmount: Math.round(avgAmount * 100) / 100,
      cadenceDays: Math.round(cadence),
      annualCost: Math.round(latestAmount * annualMultiplier * 100) / 100,
      priceHikedPct,
      lastDate: sorted[sorted.length - 1].date,
    });
  }

  return results.sort((a, b) => b.annualCost - a.annualCost);
}

/* ══════════════════════════════════════════════════════════════
   BANK / BROKER CSV IMPORTER
   ══════════════════════════════════════════════════════════════ */

export interface BankCsvPreset {
  id: string;
  label: string;
  institution: string;
  kind: 'bank' | 'broker';
  dateCandidates: string[];
  descriptionCandidates: string[];
  debitCandidates: string[];
  creditCandidates: string[];
  amountCandidates: string[];
  quantityCandidates?: string[];
  priceCandidates?: string[];
  typeCandidates?: string[];
  symbolCandidates?: string[];
}

export const BANK_CSV_PRESETS: BankCsvPreset[] = [
  {
    id: 'hdfc',
    label: 'HDFC Bank statement',
    institution: 'HDFC Bank',
    kind: 'bank',
    dateCandidates: ['date', 'valuedt'],
    descriptionCandidates: ['narration', 'description', 'particulars'],
    debitCandidates: ['withdrawalamt', 'withdrawal', 'debit'],
    creditCandidates: ['depositamt', 'deposit', 'credit'],
    amountCandidates: ['amount'],
  },
  {
    id: 'icici',
    label: 'ICICI Bank statement',
    institution: 'ICICI Bank',
    kind: 'bank',
    dateCandidates: ['transactiondate', 'valuedate', 'date'],
    descriptionCandidates: ['transactionremarks', 'remarks', 'description', 'particulars'],
    debitCandidates: ['withdrawalamount', 'withdrawal', 'debit', 'dr'],
    creditCandidates: ['depositamount', 'deposit', 'credit', 'cr'],
    amountCandidates: ['amount'],
  },
  {
    id: 'sbi',
    label: 'SBI Bank statement',
    institution: 'State Bank of India',
    kind: 'bank',
    dateCandidates: ['txndate', 'transactiondate', 'valuedate', 'date'],
    descriptionCandidates: ['description', 'narration', 'particulars', 'remarks'],
    debitCandidates: ['debit', 'dr', 'withdrawal'],
    creditCandidates: ['credit', 'cr', 'deposit'],
    amountCandidates: ['amount'],
  },
  {
    id: 'axis',
    label: 'Axis Bank statement',
    institution: 'Axis Bank',
    kind: 'bank',
    dateCandidates: ['trandate', 'transactiondate', 'date'],
    descriptionCandidates: ['particulars', 'narration', 'description', 'remarks'],
    debitCandidates: ['dr', 'debit', 'withdrawal'],
    creditCandidates: ['cr', 'credit', 'deposit'],
    amountCandidates: ['amount'],
  },
  {
    id: 'kotak',
    label: 'Kotak Bank statement',
    institution: 'Kotak Mahindra Bank',
    kind: 'bank',
    dateCandidates: ['transactiondate', 'valuedate', 'date'],
    descriptionCandidates: ['description', 'narration', 'particulars', 'remarks'],
    debitCandidates: ['dr', 'debit', 'withdrawal'],
    creditCandidates: ['cr', 'credit', 'deposit'],
    amountCandidates: ['amount'],
  },
  {
    id: 'zerodha_tradebook',
    label: 'Zerodha Console tradebook',
    institution: 'Zerodha',
    kind: 'broker',
    dateCandidates: ['tradedate', 'date'],
    descriptionCandidates: ['symbol', 'stockname'],
    debitCandidates: [],
    creditCandidates: [],
    amountCandidates: [],
    quantityCandidates: ['quantity', 'qty'],
    priceCandidates: ['price', 'tradeprice'],
    typeCandidates: ['tradetype', 'type', 'transactiontype'],
    symbolCandidates: ['symbol', 'stockname'],
  },
  {
    id: 'groww_trades',
    label: 'Groww trade history',
    institution: 'Groww',
    kind: 'broker',
    dateCandidates: ['tradedate', 'date'],
    descriptionCandidates: ['stockname', 'symbol', 'companyname'],
    debitCandidates: [],
    creditCandidates: [],
    amountCandidates: [],
    quantityCandidates: ['quantity', 'qty'],
    priceCandidates: ['price', 'tradeprice'],
    typeCandidates: ['tradetype', 'type', 'transactiontype', 'ordertype'],
    symbolCandidates: ['symbol', 'stockname', 'companyname'],
  },
];

export interface ParsedImportRow {
  date: string;
  merchant: string;
  amount: number;
  type: 'debit' | 'credit';
  category: string;
  reference?: string;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizeCsvDate(raw: string): string | null {
  const s = (raw ?? '').trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (dmy) {
    let yyyy = Number(dmy[3]);
    if (yyyy < 100) yyyy += yyyy < 50 ? 2000 : 1900;
    return `${yyyy}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const named = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[a-z]*[\s-](\d{2,4})/);
  if (named) {
    const mm = MONTHS[named[2].toLowerCase()];
    if (mm) {
      let yyyy = Number(named[3]);
      if (yyyy < 100) yyyy += yyyy < 50 ? 2000 : 1900;
      return `${yyyy}-${String(mm).padStart(2, '0')}-${named[1].padStart(2, '0')}`;
    }
  }
  return null;
}

function cleanAmount(raw: string): number | null {
  if (raw === undefined || raw === null) return null;
  let s = String(raw).trim();
  if (!s || s === '-') return null;
  const negative = /^\(.*\)$/.test(s) || /\bdr\b/i.test(s);
  s = s.replace(/[₹$,\s]/g, '').replace(/\(|\)/g, '').replace(/\b(cr|dr)\b/gi, '');
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negative && n > 0 ? -n : n;
}

function detectDelimiter(sample: string): string {
  const counts = { ',': 0, ';': 0, '\t': 0 };
  for (const ch of sample) {
    if (ch === ',') counts[',']++;
    else if (ch === ';') counts[';']++;
    else if (ch === '\t') counts['\t']++;
  }
  if (counts['\t'] > counts[','] && counts['\t'] >= counts[';']) return '\t';
  if (counts[';'] > counts[',']) return ';';
  return ',';
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function findColumn(headers: string[], candidates: string[]): number {
  for (const cand of candidates) {
    const idx = headers.findIndex((h) => h === cand || h.includes(cand));
    if (idx !== -1) return idx;
  }
  return -1;
}

/**
 * Parse a bank or broker CSV statement using a preset. Handles quoted fields,
 * comma-grouped amounts, DD/MM/YYYY (and ISO / named-month) dates, and
 * debit/credit columns or signed single-amount columns.
 */
export function parseBankCsv(csvText: string, presetId: string): ParsedImportRow[] {
  const preset = BANK_CSV_PRESETS.find((p) => p.id === presetId);
  if (!preset || typeof csvText !== 'string') return [];

  const rawLines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (rawLines.length === 0) return [];

  const delimiter = detectDelimiter(rawLines.slice(0, 5).join('\n'));

  // Locate the header row within the first 25 non-empty lines.
  let headerIdx = -1;
  let headers: string[] = [];
  for (let i = 0; i < Math.min(rawLines.length, 25); i++) {
    const cells = parseCsvLine(rawLines[i], delimiter).map(normalizeHeader);
    const hasDate = preset.dateCandidates.some((c) => cells.some((h) => h.includes(c)));
    const hasDesc = preset.descriptionCandidates.some((c) => cells.some((h) => h.includes(c)));
    if (hasDate && hasDesc) {
      headerIdx = i;
      headers = cells;
      break;
    }
  }
  if (headerIdx === -1) return [];

  const dateCol = findColumn(headers, preset.dateCandidates);
  const descCol = findColumn(headers, preset.descriptionCandidates);
  const debitCol = findColumn(headers, preset.debitCandidates);
  const creditCol = findColumn(headers, preset.creditCandidates);
  const amountCol = findColumn(headers, preset.amountCandidates);
  const qtyCol = preset.quantityCandidates ? findColumn(headers, preset.quantityCandidates) : -1;
  const priceCol = preset.priceCandidates ? findColumn(headers, preset.priceCandidates) : -1;
  const typeCol = preset.typeCandidates ? findColumn(headers, preset.typeCandidates) : -1;
  const symbolCol = preset.symbolCandidates ? findColumn(headers, preset.symbolCandidates) : descCol;

  if (dateCol === -1) return [];

  const rows: ParsedImportRow[] = [];

  for (let i = headerIdx + 1; i < rawLines.length; i++) {
    const cells = parseCsvLine(rawLines[i], delimiter);
    if (cells.length <= dateCol) continue;

    const date = normalizeCsvDate(cells[dateCol]);
    if (!date) continue;

    const description = (descCol >= 0 ? cells[descCol] : '') || '';

    if (preset.kind === 'broker') {
      const qty = qtyCol >= 0 ? cleanAmount(cells[qtyCol]) : null;
      const price = priceCol >= 0 ? cleanAmount(cells[priceCol]) : null;
      if (!qty || !price || qty <= 0 || price <= 0) continue;
      const symbol = (symbolCol >= 0 ? cells[symbolCol] : description).trim();
      if (!symbol) continue;
      const rawType = typeCol >= 0 ? (cells[typeCol] || '').toLowerCase() : '';
      const isSell = /sell|s\b|sale/.test(rawType);
      rows.push({
        date,
        merchant: symbol.toUpperCase(),
        amount: Math.round(qty * price * 100) / 100,
        type: isSell ? 'credit' : 'debit',
        category: 'Investment',
      });
      continue;
    }

    let type: 'debit' | 'credit' = 'debit';
    let amount: number | null = null;

    const debit = debitCol >= 0 ? cleanAmount(cells[debitCol]) : null;
    const credit = creditCol >= 0 ? cleanAmount(cells[creditCol]) : null;

    if (debit !== null && Math.abs(debit) > 0) {
      type = 'debit';
      amount = Math.abs(debit);
    } else if (credit !== null && Math.abs(credit) > 0) {
      type = 'credit';
      amount = Math.abs(credit);
    } else if (amountCol >= 0) {
      const raw = cleanAmount(cells[amountCol]);
      if (raw === null || raw === 0) continue;
      type = raw < 0 ? 'debit' : 'credit';
      if (/\bdebit\b/i.test(cells[amountCol])) type = 'debit';
      amount = Math.abs(raw);
    }

    if (amount === null || !Number.isFinite(amount) || amount <= 0) continue;

    rows.push({
      date,
      merchant: description.trim(),
      amount: Math.round(amount * 100) / 100,
      type,
      category: inferCategory(description, type),
    });
  }

  return rows;
}

/**
 * Stable 16-hex-char hash used for import deduplication (`external_hash`).
 */
export function computeTransactionHash(row: {
  date: string;
  amount: number;
  merchant: string;
  type: 'debit' | 'credit';
}): string {
  const key = `${row.date}|${Math.abs(row.amount).toFixed(2)}|${(row.merchant || '').trim().toUpperCase()}|${row.type}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < key.length; i++) {
    const ch = key.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).slice(0, 16);
}
