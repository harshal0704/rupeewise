import type { ApiResponse } from '@/api/_lib/http';

export function createRes() {
  const headers: Record<string, string> = {};
  let body = '';
  let ended = false;
  const res = {
    statusCode: 200,
    get headersSent() {
      return ended;
    },
    get writableEnded() {
      return ended;
    },
    setHeader(name: string, value: string | number | readonly string[]) {
      headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
    },
    getHeader(name: string) {
      return headers[name.toLowerCase()];
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) body += chunk.toString();
      ended = true;
    },
    get body() {
      return body;
    },
    get json() {
      return body ? JSON.parse(body) : undefined;
    },
    get headers() {
      return headers;
    },
  };
  return res as unknown as ApiResponse & {
    body: string;
    json: any;
    headers: Record<string, string>;
    statusCode: number;
  };
}

export interface RecordedQuery {
  text: string;
  params: unknown[];
}

export function createFakeSql(
  responder?: (text: string, params: unknown[]) => unknown
) {
  const calls: RecordedQuery[] = [];
  const sql = (async (strings: TemplateStringsArray, ...params: unknown[]) => {
    const text = strings.join('?').replace(/\s+/g, ' ').trim();
    calls.push({ text, params });
    return responder ? responder(text, params) : [];
  }) as unknown as {
    (strings: TemplateStringsArray, ...params: unknown[]): Promise<any>;
    transaction?: (queriesOrFn: unknown) => Promise<any>;
  };

  sql.transaction = async (queriesOrFn: unknown) => {
    const list =
      typeof queriesOrFn === 'function'
        ? (queriesOrFn as (txn: unknown) => unknown[])(sql)
        : (queriesOrFn as unknown[]);
    return Promise.all(list);
  };

  return { sql, calls };
}
