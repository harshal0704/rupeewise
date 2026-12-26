import type { TradeFill } from './taxLots';

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === ',' && !inQuotes) {
      out.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  out.push(current.trim());
  return out;
}

function normalizeDate(raw: string): string | null {
  const clean = raw.trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const dmy = raw.trim().match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return null;
}

/**
 * Parse Zerodha Console & Groww equity/MF tradebook CSV exports into normalized FIFO fills.
 */
export function parseBrokerTradebookCsv(csvText: string): TradeFill[] {
  if (!csvText || typeof csvText !== 'string') return [];
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const col = (...candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h.includes(c)));

  const symIdx = col('symbol', 'stock', 'scrip');
  const isinIdx = col('isin');
  const dateIdx = col('trade_date', 'trade date', 'date', 'execution');
  const sideIdx = col('trade_type', 'type', 'side', 'buy/sell');
  const qtyIdx = col('quantity', 'qty');
  const priceIdx = col('price', 'rate');

  if (symIdx === -1 || dateIdx === -1 || sideIdx === -1 || qtyIdx === -1 || priceIdx === -1) {
    return [];
  }

  const fills: TradeFill[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cells = splitCsvLine(lines[i]);
    const symbol = (cells[symIdx] ?? '').toUpperCase();
    const date = normalizeDate(cells[dateIdx] ?? '');
    const sideRaw = (cells[sideIdx] ?? '').toLowerCase();
    const side: 'buy' | 'sell' | null = sideRaw.includes('buy')
      ? 'buy'
      : sideRaw.includes('sell')
        ? 'sell'
        : null;
    const quantity = Number((cells[qtyIdx] ?? '').replace(/,/g, ''));
    const price = Number((cells[priceIdx] ?? '').replace(/[,₹]/g, ''));
    if (!symbol || !date || !side || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(price) || price <= 0) {
      continue;
    }
    fills.push({
      symbol,
      isin: isinIdx >= 0 && cells[isinIdx] ? cells[isinIdx] : null,
      assetClass: 'listed_equity',
      date,
      side,
      quantity,
      price,
    });
  }
  return fills;
}
