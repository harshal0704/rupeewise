import { ApiError, apiClient } from './apiClient';

export type JsonRecord = Record<string, any>;

export interface ListParams {
  page?: number;
  limit?: number;
  type?: 'debit' | 'credit';
  category?: string;
  from?: string;
  to?: string;
  search?: string;
}

export interface BootstrapResponse {
  user: { id: string; email: string | null };
  profile: JsonRecord;
  preferences: JsonRecord;
  unreadNotifications: number;
  recentTransactions: JsonRecord[];
  accounts: JsonRecord[];
  loans: JsonRecord[];
  goals: JsonRecord[];
  summary: {
    netWorth: number;
    estimatedNetWorth: number;
    cashBalance: number;
    liabilities: number;
    investedValue: number;
    holdingsCount: number;
    accountsCount: number;
    loansCount: number;
    goalsCount: number;
    isSampleSeeded: boolean;
    onboardingCompleted: boolean;
    latestSnapshot: JsonRecord | null;
    generatedAt: string;
  };
}

export const api = {
  /* ── Core ─────────────────────────────────────────────── */
  health: () => apiClient.get<JsonRecord>('/api/health', { auth: false }),

  bootstrap: {
    get: () => apiClient.get<BootstrapResponse>('/api/bootstrap'),
  },

  profile: {
    get: () => apiClient.get<{ profile: JsonRecord }>('/api/profile'),
    update: (input: JsonRecord) =>
      apiClient.put<{ profile: JsonRecord; goalsCreated?: number }>('/api/profile', input),
  },

  preferences: {
    get: () => apiClient.get<{ preferences: JsonRecord }>('/api/preferences'),
    update: (input: JsonRecord) =>
      apiClient.put<{ preferences: JsonRecord }>('/api/preferences', input),
  },

  account: {
    delete: (confirm: 'DELETE' = 'DELETE') =>
      apiClient.delete<{ deleted: boolean }>('/api/account', { confirm }),
    exportAll: () => apiClient.get<JsonRecord>('/api/account/export'),
  },

  sampleData: {
    seed: (profileHint?: JsonRecord) =>
      apiClient.post<JsonRecord>('/api/sample-data', profileHint ? { profileHint } : {}),
    clear: () => apiClient.delete<JsonRecord>('/api/sample-data'),
  },

  /* ── Accounts & Loans ─────────────────────────────────── */
  accounts: {
    list: () => apiClient.get<{ accounts: JsonRecord[]; summary: JsonRecord }>('/api/accounts'),
    create: (input: JsonRecord) =>
      apiClient.post<{ account: JsonRecord }>('/api/accounts', input),
    update: (id: string, input: JsonRecord) =>
      apiClient.patch<{ account: JsonRecord }>('/api/accounts', { id, ...input }),
    remove: (id: string) =>
      apiClient.delete<{ deleted: boolean; id: string }>('/api/accounts', { id }),
  },

  loans: {
    list: () => apiClient.get<{ loans: JsonRecord[]; summary: JsonRecord }>('/api/loans'),
    create: (input: JsonRecord) => apiClient.post<{ loan: JsonRecord }>('/api/loans', input),
    update: (id: string, input: JsonRecord) =>
      apiClient.patch<{ loan: JsonRecord }>('/api/loans', { id, ...input }),
    remove: (id: string) =>
      apiClient.delete<{ deleted: boolean; id: string }>('/api/loans', { id }),
  },

  /* ── Transactions, splits, budgets, recurring ─────────── */
  transactions: {
    getAll: async (params: ListParams = {}) => {
      const res = await apiClient.get<{
        transactions: JsonRecord[];
        total: number;
        page: number;
        limit: number;
        hasMore: boolean;
      }>('/api/transactions', { query: { limit: 200, ...params } });
      return res.transactions ?? [];
    },
    list: (params: ListParams = {}) =>
      apiClient.get<{
        transactions: JsonRecord[];
        total: number;
        page: number;
        limit: number;
        hasMore: boolean;
      }>('/api/transactions', { query: params as Record<string, any> }),
    add: async (transaction: JsonRecord) => {
      const res = await apiClient.post<{ transaction: JsonRecord; duplicate?: boolean }>(
        '/api/transactions',
        transaction
      );
      return res.transaction;
    },
    bulkAdd: (transactions: JsonRecord[]) =>
      apiClient.post<{
        created: number;
        skipped: number;
        transactions: JsonRecord[];
      }>('/api/transactions', { transactions }),
    update: (id: string, patch: JsonRecord) =>
      apiClient.patch<{ transaction: JsonRecord }>('/api/transactions', { id, ...patch }),
    remove: (id: string) =>
      apiClient.delete<{ deleted: boolean; id: string }>('/api/transactions', { id }),
  },

  splits: {
    list: () => apiClient.get<{ splits: JsonRecord[]; summary: JsonRecord }>('/api/splits'),
    create: (input: JsonRecord) => apiClient.post<{ split: JsonRecord }>('/api/splits', input),
    update: (id: string, patch: JsonRecord) =>
      apiClient.patch<{ split: JsonRecord }>('/api/splits', { id, ...patch }),
    remove: (id: string) =>
      apiClient.delete<{ deleted: boolean; id: string }>('/api/splits', { id }),
  },

  budgets: {
    list: () =>
      apiClient.get<{
        budgets: JsonRecord[];
        month: string;
        summary: JsonRecord;
      }>('/api/budgets'),
    upsert: (input: JsonRecord) =>
      apiClient.put<{ budget: JsonRecord }>('/api/budgets', input),
    remove: (idOrCategory: string) =>
      apiClient.delete<{ deleted: boolean }>('/api/budgets', { id: idOrCategory }),
  },

  recurring: {
    list: () =>
      apiClient.get<{
        recurring: JsonRecord[];
        detectedSubscriptions: JsonRecord[];
        leaks: JsonRecord[];
        summary: JsonRecord;
      }>('/api/recurring'),
    create: (input: JsonRecord) =>
      apiClient.post<{ recurring: JsonRecord }>('/api/recurring', input),
    update: (id: string, patch: JsonRecord) =>
      apiClient.patch<{ recurring: JsonRecord }>('/api/recurring', { id, ...patch }),
    remove: (id: string) =>
      apiClient.delete<{ deleted: boolean; id: string }>('/api/recurring', { id }),
  },

  /* ── Health, challenges, goals ─────────────────────────── */
  healthScore: {
    get: () => apiClient.get<JsonRecord>('/api/health-score'),
  },

  challenges: {
    list: () => apiClient.get<{ challenges: JsonRecord[]; summary: JsonRecord }>('/api/challenges'),
    create: (input: JsonRecord) =>
      apiClient.post<{ challenge: JsonRecord }>('/api/challenges', input),
    update: (id: string, patch: JsonRecord) =>
      apiClient.patch<{ challenge: JsonRecord }>('/api/challenges', { id, ...patch }),
  },

  goals: {
    list: () => apiClient.get<{ goals: JsonRecord[]; summary: JsonRecord }>('/api/goals'),
    create: (input: JsonRecord) => apiClient.post<{ goal: JsonRecord }>('/api/goals', input),
    update: (id: string, patch: JsonRecord) =>
      apiClient.patch<{ goal: JsonRecord; contributed?: number }>('/api/goals', { id, ...patch }),
    contribute: (id: string, amount: number) =>
      apiClient.patch<{ goal: JsonRecord; contributed: number }>('/api/goals', { id, contribution: amount }),
    remove: (id: string) =>
      apiClient.delete<{ deleted: boolean; id: string }>('/api/goals', { id }),
  },

  /* ── Portfolio, watchlist, trading ──────────────────────── */
  portfolio: {
    list: () => apiClient.get<JsonRecord>('/api/portfolio'),
    create: (input: JsonRecord) => apiClient.post<JsonRecord>('/api/portfolio', input),
    update: (id: string, patch: JsonRecord) =>
      apiClient.patch<JsonRecord>('/api/portfolio', { id, ...patch }),
    remove: (id: string) =>
      apiClient.delete<{ deleted: boolean; id: string }>('/api/portfolio', { id }),
  },

  watchlist: {
    list: () => apiClient.get<{ watchlist: JsonRecord[]; items: JsonRecord[]; count: number }>('/api/watchlist'),
    add: (input: JsonRecord) =>
      apiClient.post<{ item: JsonRecord; watchlistItem: JsonRecord }>('/api/watchlist', input),
    remove: (idOrSymbol: string | { id?: string; symbol: string; exchange?: string }) =>
      typeof idOrSymbol === 'string'
        ? apiClient.delete<{ deleted: boolean }>('/api/watchlist', { id: idOrSymbol })
        : apiClient.delete<{ deleted: boolean }>('/api/watchlist', idOrSymbol),
  },

  paperTrades: {
    list: () => apiClient.get<{ trades: JsonRecord[]; expectancy: JsonRecord; summary: JsonRecord }>('/api/paper-trades'),
    create: (input: JsonRecord) =>
      apiClient.post<{ trade: JsonRecord }>('/api/paper-trades', input),
    update: (id: string, patch: JsonRecord) =>
      apiClient.patch<{ trade: JsonRecord }>('/api/paper-trades', { id, ...patch }),
    remove: (id: string) =>
      apiClient.delete<{ deleted: boolean }>('/api/paper-trades', { id }),
  },

  alerts: {
    list: () => apiClient.get<{ alerts: JsonRecord[]; summary: JsonRecord }>('/api/alerts'),
    create: (input: JsonRecord) => apiClient.post<{ alert: JsonRecord }>('/api/alerts', input),
    update: (id: string, patch: JsonRecord) =>
      apiClient.patch<{ alert: JsonRecord }>('/api/alerts', { id, ...patch }),
    remove: (id: string) =>
      apiClient.delete<{ deleted: boolean }>('/api/alerts', { id }),
  },

  strategies: {
    list: () => apiClient.get<{ strategies: JsonRecord[] }>('/api/strategies'),
    save: (input: JsonRecord) => apiClient.post<{ strategy: JsonRecord }>('/api/strategies', input),
    remove: (id: string) =>
      apiClient.delete<{ deleted: boolean }>('/api/strategies', { id }),
  },

  /* ── Tax, courses, chat, notifications ──────────────────── */
  tax: {
    records: {
      list: (financialYear?: string) =>
        apiClient.get<{ records: JsonRecord[]; record: JsonRecord | null; financialYear: string | null }>(
          '/api/tax/records',
          { query: financialYear ? { financialYear } : undefined }
        ),
      save: (input: JsonRecord) =>
        apiClient.put<{ record: JsonRecord; financialYear: string }>('/api/tax/records', input),
    },
    harvest: (financialYear?: string) =>
      apiClient.get<JsonRecord>('/api/tax/harvest', {
        query: financialYear ? { fy: financialYear } : undefined,
      }),
    itr: {
      list: () => apiClient.get<{ documents: JsonRecord[]; itrDocuments: JsonRecord[] }>('/api/tax/itr'),
      create: (input: JsonRecord) =>
        apiClient.post<{ document: JsonRecord }>('/api/tax/itr', input),
      update: (id: string, patch: JsonRecord) =>
        apiClient.patch<{ document: JsonRecord }>('/api/tax/itr', { id, ...patch }),
      remove: (id: string) =>
        apiClient.delete<{ deleted: boolean }>('/api/tax/itr', { id }),
    },
    invoices: {
      list: () => apiClient.get<{ invoices: JsonRecord[]; summary: JsonRecord }>('/api/tax/invoices'),
      create: (input: JsonRecord) =>
        apiClient.post<{ invoice: JsonRecord }>('/api/tax/invoices', input),
      update: (id: string, patch: JsonRecord) =>
        apiClient.patch<{ invoice: JsonRecord }>('/api/tax/invoices', { id, ...patch }),
      remove: (id: string) =>
        apiClient.delete<{ deleted: boolean }>('/api/tax/invoices', { id }),
    },
  },

  courses: {
    list: () => apiClient.get<{ courses: JsonRecord[]; summary: JsonRecord }>('/api/courses'),
    upsert: (input: JsonRecord) =>
      apiClient.put<{ course: JsonRecord }>('/api/courses', input),
    remove: (idOrTitle: string | { id?: string; title?: string }) =>
      typeof idOrTitle === 'string'
        ? apiClient.delete<{ deleted: boolean }>('/api/courses', { id: idOrTitle })
        : apiClient.delete<{ deleted: boolean }>('/api/courses', idOrTitle),
  },

  chat: {
    list: (sessionId?: string) =>
      apiClient.get<{
        messages: JsonRecord[];
        sessionId: string | null;
        sessions: Array<{ sessionId: string; messageCount: number; lastTimestamp: string | null; preview: string }>;
      }>('/api/chat', { query: sessionId ? { sessionId } : undefined }),
    postMessage: (message: string, sessionId?: string, role?: 'user' | 'assistant') =>
      apiClient.post<{ message: JsonRecord; sessionId: string }>('/api/chat', {
        message,
        sessionId: sessionId ?? null,
        role,
      }),
    clear: (sessionId?: string) =>
      apiClient.delete<{ deleted: boolean; deletedCount: number }>(
        '/api/chat',
        sessionId ? { sessionId } : undefined
      ),
  },

  notifications: {
    list: () =>
      apiClient.get<{
        notifications: JsonRecord[];
        unreadCount: number;
        total: number;
      }>('/api/notifications'),
    markRead: (id: string) =>
      apiClient.patch<{ notification: JsonRecord; unreadCount: number }>('/api/notifications', {
        id,
        isRead: true,
      }),
    markAllRead: () =>
      apiClient.patch<{ updated: number; unreadCount: number }>('/api/notifications', {
        markAllRead: true,
      }),
    clearAll: () =>
      apiClient.delete<{ deleted: boolean; deletedCount: number }>('/api/notifications'),
    remove: (id: string) =>
      apiClient.delete<{ deleted: boolean; deletedCount: number }>('/api/notifications', { id }),
  },

  /* ── Market & news (public) ─────────────────────────────── */
  market: {
    indices: () => apiClient.get<JsonRecord>('/api/market/indices', { auth: false }),
    quote: (symbols: string | string[]) =>
      apiClient.get<{ quotes: JsonRecord[]; asOf: string | null; isStale: boolean }>(
        '/api/market/quote',
        {
          auth: false,
          query: { symbols: Array.isArray(symbols) ? symbols.join(',') : symbols },
        }
      ),
    history: (symbol: string, period = '1y', interval = '1d') =>
      apiClient.get<JsonRecord>('/api/market/history', {
        auth: false,
        query: { symbol, period, interval },
      }),
    actions: (symbols: string | string[]) =>
      apiClient.get<{ actions: JsonRecord[]; asOf: string | null; isStale: boolean }>(
        '/api/market/actions',
        {
          auth: false,
          query: { symbols: Array.isArray(symbols) ? symbols.join(',') : symbols },
        }
      ),
    search: (q: string) =>
      apiClient.get<JsonRecord>('/api/market/search', { auth: false, query: { q } }),
  },

  mf: {
    search: (q: string) =>
      apiClient.get<JsonRecord>('/api/mf/search', { auth: false, query: { q } }),
    get: (code: string | number) =>
      apiClient.get<JsonRecord>(`/api/mf/${encodeURIComponent(String(code))}`, { auth: false }),
  },

  news: {
    get: () => apiClient.get<{ items: JsonRecord[]; sources?: string[]; fetchedAt?: string; status?: string; isStale: boolean }>('/api/news', { auth: false }),
  },
};

export { ApiError };
export default api;
