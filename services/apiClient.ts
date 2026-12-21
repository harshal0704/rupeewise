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

  constructor(message: string, status: number, code = 'API_ERROR', details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
  auth?: boolean;
  headers?: Record<string, string>;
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
  const { method = 'GET', body, query, signal, auth = true, headers = {} } = options;
  const requestHeaders: Record<string, string> = { Accept: 'application/json', ...headers };

  if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';

  if (auth) {
    const token = await getAccessToken();
    if (token) requestHeaders.Authorization = `Bearer ${token}`;
  }

  const performFetch = async (hdrs: Record<string, string>) => {
    try {
      return await fetch(buildApiUrl(path, query), {
        method,
        headers: hdrs,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
        credentials: 'omit',
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new ApiError(
        'Network error — check your connection and try again.',
        0,
        'NETWORK_ERROR'
      );
    }
  };

  let response = await performFetch(requestHeaders);

  // Retry once on 401 with a freshly minted EdDSA JWT from /api/auth/token before giving up.
  if (response.status === 401 && auth) {
    const refreshedToken = await getAccessToken(true);
    if (refreshedToken && refreshedToken !== requestHeaders.Authorization?.replace(/^Bearer\s+/i, '')) {
      requestHeaders.Authorization = `Bearer ${refreshedToken}`;
      response = await performFetch(requestHeaders);
    }
  }

  const text = await response.text();
  let payload: any = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { message: text.slice(0, 200) };
    }
  }

  if (!response.ok) {
    const message =
      (payload && typeof payload.message === 'string' && payload.message) ||
      (payload && typeof payload.error === 'string' && payload.error) ||
      `Request failed (${response.status})`;
    const code =
      (payload && typeof payload.code === 'string' && payload.code) || 'API_ERROR';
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
    throw new ApiError(message, response.status, code, payload?.details ?? payload);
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
