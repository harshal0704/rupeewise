import { getAccessToken } from './authClient';

const API_BASE = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || ''
).replace(/\/+$/, '');

type UnauthorizedListener = () => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

/** Subscribe to 401 responses on authenticated API requests so AuthContext can reset state cleanly. */
export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  requestId?: string;

  constructor(
    message: string,
    status: number,
    code = 'API_ERROR',
    details?: unknown,
    requestId?: string
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
  auth?: boolean;
  headers?: Record<string, string>;
  /** Per-attempt timeout in milliseconds. Defaults to 15000ms. */
  timeoutMs?: number;
  /** Retry count for transient network / 502-504 errors. Defaults to 2 for GET, 0 for writes. */
  retries?: number;
  /** Optional Idempotency-Key attached to financial write requests. */
  idempotencyKey?: string;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

/** Compute jittered exponential backoff delay to prevent thundering-herd retries. */
export function computeBackoffDelayMs(attempt: number, random = Math.random): number {
  const base = Math.min(2_000, 200 * 2 ** Math.max(0, attempt));
  return Math.round(base * (0.5 + Math.max(0, Math.min(1, random())) * 0.5));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function buildApiUrl(path: string, query?: ApiRequestOptions['query']): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE}${normalized}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const {
    method = 'GET',
    body,
    query,
    signal,
    auth = true,
    headers = {},
    timeoutMs = DEFAULT_TIMEOUT_MS,
    retries = method === 'GET' ? 2 : 0,
    idempotencyKey,
  } = options;
  const requestHeaders: Record<string, string> = { Accept: 'application/json', ...headers };
  if (idempotencyKey) requestHeaders['Idempotency-Key'] = idempotencyKey;

  if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';

  // Fail fast when browser explicitly reports offline so UI never stalls through timeouts/retries.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ApiError(
      'You appear to be offline. Reconnect and try again.',
      0,
      'OFFLINE'
    );
  }

  if (auth) {
    const token = await getAccessToken();
    if (token) requestHeaders.Authorization = `Bearer ${token}`;
  }

  const performFetch = async (hdrs: Record<string, string>): Promise<Response> => {
    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      return await fetch(buildApiUrl(path, query), {
        method,
        headers: hdrs,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
        credentials: 'omit',
      });
    } catch (error) {
      if (timedOut) {
        throw new ApiError(
          'Request timed out — check your connection and try again.',
          408,
          'TIMEOUT'
        );
      }
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new ApiError(
        'Network error — check your connection and try again.',
        0,
        'NETWORK_ERROR'
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  };

  let response: Response | null = null;
  let lastError: unknown = null;
  const maxAttempts = Math.max(1, Math.floor(retries) + 1);

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      response = await performFetch(requestHeaders);
      if (RETRYABLE_STATUSES.has(response.status) && attempt < maxAttempts - 1) {
        await sleep(computeBackoffDelayMs(attempt), signal);
        continue;
      }
      break;
    } catch (error) {
      lastError = error;
      const isRetryable =
        error instanceof ApiError &&
        (error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT');
      if (!isRetryable || attempt >= maxAttempts - 1) throw error;
      await sleep(computeBackoffDelayMs(attempt), signal);
    }
  }

  if (!response) {
    throw lastError ?? new ApiError('Network error — check your connection and try again.', 0, 'NETWORK_ERROR');
  }

  // Retry once on 401 with a freshly minted EdDSA JWT from /api/auth/token before giving up.
  if (response.status === 401 && auth) {
    const refreshedToken = await getAccessToken(true);
    if (refreshedToken && refreshedToken !== requestHeaders.Authorization?.replace(/^Bearer\s+/i, '')) {
      requestHeaders.Authorization = `Bearer ${refreshedToken}`;
      response = await performFetch(requestHeaders);
    }
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { message: text.slice(0, 200) };
    }
  }

  if (!response.ok) {
    const obj = isRecord(payload) ? payload : null;
    const responseRequestId =
      response.headers?.get?.('x-request-id') ??
      (obj && typeof obj.requestId === 'string' ? obj.requestId : undefined);
    const message =
      (obj && typeof obj.message === 'string' && obj.message) ||
      (obj && typeof obj.error === 'string' && obj.error) ||
      `Request failed (${response.status})`;
    const code =
      (obj && typeof obj.code === 'string' && obj.code) || 'API_ERROR';
    if (response.status === 401 && auth) {
      // Session expired or revoked — notify listeners without wiping local drafts.
      unauthorizedListeners.forEach((listener) => {
        try {
          listener();
        } catch {
          // Listener errors must never mask the API error.
        }
      });
    }
    throw new ApiError(message, response.status, code, obj?.details ?? payload, responseRequestId);
  }

  return (payload ?? {}) as T;
}

export const apiClient = {
  get: <T = unknown>(path: string, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiFetch<T>(path, { ...options, method: 'GET' }),
  post: <T = unknown>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiFetch<T>(path, { ...options, method: 'POST', body }),
  put: <T = unknown>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiFetch<T>(path, { ...options, method: 'PUT', body }),
  patch: <T = unknown>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiFetch<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T = unknown>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    apiFetch<T>(path, { ...options, method: 'DELETE', body }),
};

export default apiClient;
