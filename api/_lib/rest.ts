import { getQueryParam, HttpError, type ApiRequest } from './http';
export { getQueryParam };
import { getISTParts } from '../../lib/format';

export type DbRow = Record<string, unknown>;

export function asRecord(value: unknown): DbRow {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as DbRow)
    : {};
}

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_BODY_BYTES = 4_500_000;

export function asNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

export function asNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = asNumber(value, NaN);
  return Number.isFinite(n) ? n : null;
}

export function asBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value === 'true' || value === 't';
  return fallback;
}

export function asString(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return null;
  return String(value);
}

export function toIsoDate(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
  }
  return null;
}

export function toIsoDateTime(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (typeof value === 'string') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
  }
  return null;
}

export function parseJsonObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // fall through
    }
  }
  return {};
}

export function parseJsonArray<T = unknown>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (Array.isArray(parsed)) return parsed as T[];
    } catch {
      // fall through
    }
  }
  return [];
}

export function currentFinancialYearIST(now: Date = new Date()): string {
  const parts = getISTParts(now);
  const startYear = parts.month >= 4 ? parts.year : parts.year - 1;
  const endYear = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endYear}`;
}

export interface IstMonthRange {
  year: number;
  month: number; // 1-12
  monthKey: string; // YYYY-MM
  daysInMonth: number;
  dayOfMonth: number;
  start: string; // YYYY-MM-01
  end: string; // YYYY-MM-last
  ymd: string;
}

export function istMonthRange(now: Date = new Date()): IstMonthRange {
  const parts = getISTParts(now);
  const daysInMonth = new Date(Date.UTC(parts.year, parts.month, 0)).getUTCDate();
  const month = String(parts.month).padStart(2, '0');
  return {
    year: parts.year,
    month: parts.month,
    monthKey: `${parts.year}-${month}`,
    daysInMonth,
    dayOfMonth: parts.day,
    start: `${parts.year}-${month}-01`,
    end: `${parts.year}-${month}-${String(daysInMonth).padStart(2, '0')}`,
    ymd: parts.ymd,
  };
}

export function istDaysAgo(days: number, now: Date = new Date()): string {
  const shifted = new Date(now.getTime() - Math.max(0, days) * 86_400_000);
  return getISTParts(shifted).ymd;
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export function validationError(field: string, message: string): HttpError {
  return new HttpError(400, 'Validation failed', 'VALIDATION_ERROR', [
    { field, message },
  ]);
}

export function requireUuid(
  raw: unknown,
  field = 'id'
): string {
  if (typeof raw !== 'string' || !UUID_RE.test(raw.trim())) {
    throw validationError(field, 'A valid UUID is required');
  }
  return raw.trim();
}

export function getQueryString(req: ApiRequest, ...names: string[]): string | undefined {
  for (const name of names) {
    const value = getQueryParam(req, name);
    if (value !== undefined && value !== '') return value;
  }
  return undefined;
}

export function getQueryInt(
  req: ApiRequest,
  name: string,
  fallback: number,
  min: number,
  max: number
): number {
  const raw = getQueryParam(req, name);
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

async function readRawBody(req: ApiRequest): Promise<unknown> {
  const r = req as unknown as {
    body?: unknown;
    text?: () => Promise<string>;
    json?: () => Promise<unknown>;
    [Symbol.asyncIterator]?: () => AsyncIterator<Buffer | string>;
  };

  if (Object.prototype.hasOwnProperty.call(r, 'body') && r.body !== undefined) {
    return r.body;
  }
  if (typeof r.text === 'function') {
    return r.text();
  }
  if (typeof r.json === 'function') {
    return r.json();
  }
  if (typeof r[Symbol.asyncIterator] === 'function') {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of r as unknown as AsyncIterable<Buffer | string>) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > MAX_BODY_BYTES) {
        throw new HttpError(413, 'Request body too large', 'PAYLOAD_TOO_LARGE');
      }
      chunks.push(buf);
    }
    return Buffer.concat(chunks).toString('utf8');
  }
  return undefined;
}

/**
 * Read an optional JSON object body (used by DELETE/PATCH lookup handlers that
 * accept an id in the body as well as the query string).
 */
export async function readOptionalJsonObject(
  req: ApiRequest
): Promise<Record<string, unknown>> {
  let raw: unknown;
  try {
    raw = await readRawBody(req);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    return {};
  }
  if (raw === undefined || raw === null) return {};
  if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
  if (typeof raw === 'string') {
    if (!raw.trim()) return {};
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request body too large', 'PAYLOAD_TOO_LARGE');
    }
    try {
      raw = JSON.parse(raw);
    } catch {
      throw new HttpError(400, 'Invalid JSON body', 'INVALID_JSON');
    }
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  throw new HttpError(400, 'Invalid JSON body', 'INVALID_JSON');
}

/** Read a resource id from the JSON body or `?id=` query string. */
export async function resolveIdFromRequest(
  req: ApiRequest,
  field = 'id'
): Promise<string> {
  const body = await readOptionalJsonObject(req);
  const raw = body[field] ?? body.id ?? getQueryParam(req, field) ?? getQueryParam(req, 'id');
  return requireUuid(raw, field);
}

/** Normalize a holding symbol to Yahoo Finance format (.NS / .BO for un-suffixed NSE/BSE symbols). */
export function yahooSymbol(symbol: string, exchange?: string | null): string {
  const raw = symbol.trim().toUpperCase();
  if (!raw) return raw;
  if (raw.startsWith('^') || raw.includes('.')) return raw;
  const ex = exchange?.trim().toUpperCase();
  if (ex === 'BSE') return `${raw}.BO`;
  if (ex === 'NSE') return `${raw}.NS`;
  return raw;
}

/** Extract `[id]` dynamic route segment after a path prefix (Vercel path routing). */
export function pathParam(req: ApiRequest, prefix: string): string | undefined {
  const url = (req as unknown as { url?: string }).url;
  if (typeof url !== 'string') return undefined;
  try {
    const pathname = new URL(url, 'https://localhost').pathname;
    if (!pathname.startsWith(prefix)) return undefined;
    const segment = pathname.slice(prefix.length).split('/')[0] ?? '';
    return segment ? decodeURIComponent(segment) : undefined;
  } catch {
    return undefined;
  }
}
