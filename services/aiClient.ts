import { ApiError, apiClient, buildApiUrl } from './apiClient';
import { getAccessToken } from './authClient';
import { inferMimeType, prepareAvatarUpload } from '../lib/imageUpload';

export interface AiChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface AiToolCallRecord {
  tool: string;
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
}

export interface AiChatResponse {
  reply: string;
  provider?: string | null;
  model?: string | null;
  aiGenerated?: boolean;
  usage?: Record<string, unknown> | null;
  badge?: string;
  grounded?: boolean;
  toolCalls?: AiToolCallRecord[];
  complianceFlagged?: boolean;
}

export interface AiBriefResponse {
  edition: 'morning' | 'evening' | string;
  aiGenerated: boolean;
  provider: string | null;
  model: string | null;
  aiBadge: string;
  headline: string;
  summary: string;
  actionItems: Array<{ title: string; detail?: string; actionUrl?: string } | string>;
  movers?: Array<{
    symbol: string;
    name?: string;
    price: number | null;
    changePercent: number | null;
    currency?: string;
  }>;
  upcoming?: Array<{ id?: string; merchant: string; amount: number; kind: string; daysUntil?: number }>;
  news?: Array<{ title: string; link: string; url?: string; source?: string }>;
  generatedAt?: string;
}

export interface AiCategorizeResponse {
  aiGenerated: boolean;
  provider: string;
  model: string | null;
  badge: string;
  results: Array<{ index: number; category: string; confidence: number }>;
  anomalies: Array<{
    type: string;
    severity: 'low' | 'medium' | 'high';
    description: string;
    transactionIndices?: number[];
    suggestion?: string;
  }>;
}

export interface AiParseDocumentResponse {
  kind: 'bank_statement' | 'itr' | 'invoice' | 'receipt';
  aiGenerated: boolean;
  provider: string;
  model: string | null;
  usage?: Record<string, unknown> | null;
  data: Record<string, unknown>;
  badge?: string;
}

export interface AiScreenerResponse {
  aiGenerated: boolean;
  provider: string;
  model: string | null;
  badge: string;
  summary: string;
  disclaimer: string;
  results: Array<{
    symbol: string;
    name?: string;
    exchange?: string;
    reasoning?: string;
    risk?: string;
    price: number | null;
    currency: string;
    quoteStatus: string;
    isStale: boolean;
    asOf: string | null;
  }>;
}

export interface AiCourseLesson {
  title: string;
  duration?: string;
  content: string;
}

export interface AiCourseData {
  title: string;
  description: string;
  icon?: string;
  color?: string;
  bg?: string;
  category?: string;
  lessons: AiCourseLesson[];
  progress?: number;
  isCompleted?: boolean;
}

export interface AiCourseResponse {
  aiGenerated: boolean;
  provider: string | null;
  model: string | null;
  badge: string;
  course: AiCourseData;
  disclaimer?: string;
}

export interface AiQuizQuestion {
  question: string;
  options: string[];
  correct: number;
  explanation?: string;
}

export interface AiQuizResponse {
  aiGenerated: boolean;
  provider: string | null;
  model: string | null;
  badge: string;
  questions: AiQuizQuestion[];
  date?: string;
  disclaimer?: string;
}

export interface UploadSignature {
  provider: 'vercel-blob' | 'cloudinary';
  uploadMethod: 'put' | 'post';
  token?: string;
  pathname?: string;
  uploadUrl?: string;
  apiKey?: string;
  folder?: string;
  signature?: string;
  timestamp?: number;
  contentType?: string;
  access?: string;
  maxSizeBytes?: number;
  expiresAt?: string;
}

function withByokHeaders(byokKey?: string | null): Record<string, string> | undefined {
  if (!byokKey || !byokKey.trim()) return undefined;
  return { 'x-user-ai-key': byokKey.trim() };
}

export const aiClient = {
  chat(payload: { messages: AiChatMessage[]; context?: Record<string, unknown> }, byokKey?: string | null) {
    return apiClient.post<AiChatResponse>('/api/ai/chat', payload, {
      headers: withByokHeaders(byokKey),
    });
  },
  brief(edition?: 'morning' | 'evening', refresh = false) {
    const query: Record<string, string> = {};
    if (edition) query.edition = edition;
    if (refresh) query.refresh = '1';
    return apiClient.get<AiBriefResponse>('/api/ai/brief', {
      query: Object.keys(query).length > 0 ? query : undefined,
    });
  },
  categorize(transactions: Array<{ id?: string; merchant: string; amount: number; date?: string; type?: 'debit' | 'credit' }>, byokKey?: string | null) {
    return apiClient.post<AiCategorizeResponse>(
      '/api/ai/categorize',
      { transactions },
      { headers: withByokHeaders(byokKey) }
    );
  },
  parseDocument(
    payload: {
      kind: 'bank_statement' | 'itr' | 'invoice' | 'receipt';
      fileName?: string;
      text?: string;
      imageUrl?: string;
      imageBase64?: string;
    },
    byokKey?: string | null
  ) {
    return apiClient.post<AiParseDocumentResponse>('/api/ai/parse-document', payload, {
      headers: withByokHeaders(byokKey),
    });
  },
  screener(query: string, byokKey?: string | null) {
    return apiClient.post<AiScreenerResponse>(
      '/api/ai/screener',
      { query },
      { headers: withByokHeaders(byokKey) }
    );
  },
  generateCourse(topic: string, level: 'beginner' | 'intermediate' | 'advanced' = 'beginner', byokKey?: string | null) {
    return apiClient.post<AiCourseResponse>(
      '/api/ai/course',
      { topic, level },
      { headers: withByokHeaders(byokKey) }
    );
  },
  generateQuiz(topic?: string, count = 5, byokKey?: string | null) {
    return apiClient.post<AiQuizResponse>(
      '/api/ai/quiz',
      { topic, count },
      { headers: withByokHeaders(byokKey) }
    );
  },
  tutor(question: string, byokKey?: string | null) {
    return apiClient.post<AiChatResponse>(
      '/api/ai/chat',
      {
        messages: [
          {
            role: 'user',
            content:
              `Act as a friendly and patient financial tutor for a beginner investor in India. ` +
              `Explain the following concept using simple analogies (ELI5), include Indian context where relevant ` +
              `(RBI, SEBI, tax rules, UPI, mutual funds), and end with a one-line takeaway: "${question}".`,
          },
        ],
      },
      { headers: withByokHeaders(byokKey) }
    );
  },
  async uploadFile(file: File, kind: 'avatar' | 'itr' | 'invoice' | 'statement' = 'avatar'): Promise<{ url: string; pathname?: string }> {
    if (kind === 'avatar') {
      const prepared = await prepareAvatarUpload(file);
      return apiClient.post<{ url: string; pathname?: string }>('/api/uploads/avatar', {
        dataUrl: prepared.dataUrl,
        filename: prepared.filename,
      });
    }

    const contentType = inferMimeType(file);
    const sign = await apiClient.post<UploadSignature>('/api/uploads/sign', {
      filename: file.name,
      contentType,
      kind,
      size: file.size,
    });

    if (sign.provider === 'vercel-blob' && sign.token && sign.pathname) {
      const { put } = await import('@vercel/blob/client');
      const access = sign.access === 'public' ? 'public' : 'private';
      const result = await put(sign.pathname, file, {
        access,
        token: sign.token,
        contentType: sign.contentType || contentType,
      });
      return { url: result.url, pathname: result.pathname };
    }

    if (sign.provider === 'cloudinary' && sign.uploadUrl) {
      const form = new FormData();
      form.append('file', file);
      form.append('api_key', sign.apiKey ?? '');
      form.append('timestamp', String(sign.timestamp ?? ''));
      form.append('signature', sign.signature ?? '');
      form.append('folder', sign.folder ?? '');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      let res: Response;
      try {
        res = await fetch(sign.uploadUrl, { method: 'POST', body: form, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) throw new ApiError('Upload failed', res.status, 'UPLOAD_FAILED');
      const json = (await res.json()) as { secure_url: string; public_id?: string };
      return { url: json.secure_url, pathname: json.public_id };
    }

    throw new ApiError('No upload provider is configured on the server.', 500, 'UPLOAD_UNAVAILABLE');
  },
  async fetchPrivateDocument(kind: 'itr' | 'invoice' | 'statement', blobKey: string): Promise<Blob> {
    const token = await getAccessToken();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const res = await fetch(buildApiUrl('/api/uploads/read', { kind, key: blobKey }), {
        method: 'GET',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        signal: controller.signal,
        credentials: 'omit',
      });
      if (!res.ok) {
        throw new ApiError('Could not load document.', res.status, 'DOCUMENT_FETCH_FAILED');
      }
      return await res.blob();
    } finally {
      clearTimeout(timer);
    }
  },
};

export default aiClient;
