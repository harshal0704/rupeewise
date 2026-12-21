import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetPublicRateLimitsForTests } from '@/api/_lib/rateLimit';
import { fetchNews, type CacheAdapter } from '@/api/_lib/marketProviders';
import newsHandler from '@/api/_routes/news';

const NOW = new Date('2026-12-21T06:00:00.000Z');

function xmlResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': 'application/xml' },
  });
}

function rss(items: Array<{ title: string; link: string; pubDate?: string; description?: string }>) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>Test Feed</title>
    <link>https://www.moneycontrol.com/</link>
    ${items
      .map(
        (item) => `<item>
      <title>${item.title}</title>
      <link>${item.link}</link>
      ${item.pubDate ? `<pubDate>${item.pubDate}</pubDate>` : ''}
      ${item.description ? `<description>${item.description}</description>` : ''}
    </item>`
      )
      .join('\n')}
  </channel>
</rss>`;
}

function createMemoryCache() {
  const store = new Map<
    string,
    { payload: unknown; source: string | null; fetchedAt: string; expiresAt: string }
  >();
  const adapter: CacheAdapter = {
    async get<T>(key: string) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        ...entry,
        payload: entry.payload as T,
        isStale: new Date(entry.expiresAt).getTime() <= Date.now(),
      };
    },
    async set(key, payload, ttlSeconds, source = null) {
      const now = Date.now();
      store.set(key, {
        payload: structuredClone(payload),
        source: source ?? null,
        fetchedAt: new Date(now).toISOString(),
        expiresAt: new Date(now + ttlSeconds * 1000).toISOString(),
      });
      return true;
    },
  };
  return {
    adapter,
    expireAll() {
      for (const entry of store.values()) {
        entry.expiresAt = new Date(Date.now() - 1000).toISOString();
      }
    },
    get size() {
      return store.size;
    },
  };
}

function createRes() {
  const headers: Record<string, string> = {};
  let body = '';
  let ended = false;
  return {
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
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) body += chunk.toString();
      ended = true;
    },
    get json() {
      return body ? JSON.parse(body) : undefined;
    },
    headers,
  };
}

beforeEach(() => {
  resetPublicRateLimitsForTests();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('RSS news provider', () => {
  it('parses RSS feeds, sanitizes HTML/entities, sorts newest first and dedupes headlines', async () => {
    const moneycontrol = rss([
      {
        title: '<![CDATA[<b>Sensex</b> &amp; Nifty rally]]>',
        link: 'https://www.moneycontrol.com/news/markets/sensex-rally-1.html',
        pubDate: 'Mon, 21 Dec 2026 05:30:00 GMT',
        description: '<![CDATA[<p>Markets <script>alert(1)</script>closed higher &amp; strong.</p>]]>',
      },
      {
        title: 'Markets rally: Sensex jumps 500 points!',
        link: 'https://www.moneycontrol.com/news/markets/rally-dupe.html',
        pubDate: 'Mon, 21 Dec 2026 04:00:00 GMT',
      },
    ]);
    const mint = rss([
      {
        title: 'markets rally — sensex jumps 500 points',
        link: 'https://www.livemint.com/market/markets-rally-sensex-jumps.html',
        pubDate: 'Mon, 21 Dec 2026 05:00:00 GMT',
      },
    ]);

    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('moneycontrol.com')) return xmlResponse(moneycontrol);
      if (url.includes('livemint.com')) return xmlResponse(mint);
      return new Response('down', { status: 503 });
    });

    const result = await fetchNews({ fetchImpl, now: NOW });
    expect(result.status).toBe('ok');
    expect(result.isStale).toBe(false);
    expect(result.fetchedAt).toBe(NOW.toISOString());
    expect(result.sources).toEqual(expect.arrayContaining(['Moneycontrol', 'LiveMint']));
    expect(result.sources).toHaveLength(2);

    // Duplicate headline (case/punctuation differences) collapses to newest (LiveMint 05:00).
    expect(result.items).toHaveLength(2);
    const top = result.items[0];
    expect(top).toMatchObject({
      title: 'Sensex & Nifty rally',
      source: 'Moneycontrol',
      link: 'https://www.moneycontrol.com/news/markets/sensex-rally-1.html',
      publishedAt: '2026-12-21T05:30:00.000Z',
      summary: 'Markets closed higher & strong.',
    });

    const second = result.items[1];
    expect(second).toMatchObject({
      title: 'markets rally — sensex jumps 500 points',
      source: 'LiveMint',
      link: 'https://www.livemint.com/market/markets-rally-sensex-jumps.html',
      publishedAt: '2026-12-21T05:00:00.000Z',
    });
    expect(JSON.stringify(result)).not.toContain('<script>');
    expect(JSON.stringify(result)).not.toContain('alert(1)');
    expect(JSON.stringify(result)).not.toContain('&amp;');
  });

  it('drops items with javascript:/data: links and decodes safe query entities', async () => {
    const feed = rss([
      {
        title: 'Phishing link',
        link: 'javascript:alert(1)',
        pubDate: 'Mon, 21 Dec 2026 05:40:00 GMT',
      },
      {
        title: 'Data link',
        link: 'data:text/html,<script>alert(2)</script>',
        pubDate: 'Mon, 21 Dec 2026 05:35:00 GMT',
      },
      {
        title: 'Safe link',
        link: 'https://www.moneycontrol.com/news/valid?a=1&amp;b=2',
        pubDate: 'Mon, 21 Dec 2026 05:20:00 GMT',
      },
      {
        title: 'Plain http link',
        link: 'http://www.moneycontrol.com/news/plain',
        pubDate: 'Mon, 21 Dec 2026 05:10:00 GMT',
      },
    ]);
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('moneycontrol.com')) return xmlResponse(feed);
      return new Response('down', { status: 503 });
    });
    const result = await fetchNews({ fetchImpl, now: NOW });
    expect(result.status).toBe('ok');
    expect(result.items.map((i) => i.title)).toEqual(['Safe link', 'Plain http link']);
    expect(result.items[0].link).toBe('https://www.moneycontrol.com/news/valid?a=1&b=2');
    expect(JSON.stringify(result)).not.toContain('javascript:');
    expect(JSON.stringify(result)).not.toContain('data:text/html');
  });

  it('parses Atom feeds with href links', async () => {
    const atom = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Atom Feed</title>
  <entry>
    <title>Rupee opens steady against dollar</title>
    <link rel="alternate" href="https://www.livemint.com/news/rupee-opens-steady.html"/>
    <updated>2026-12-21T05:45:00Z</updated>
    <summary type="html">&lt;p&gt;Forex markets&lt;/p&gt;</summary>
  </entry>
</feed>`;
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('livemint.com')) return xmlResponse(atom);
      return new Response('down', { status: 503 });
    });
    const result = await fetchNews({ fetchImpl, now: NOW });
    expect(result.status).toBe('ok');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      title: 'Rupee opens steady against dollar',
      link: 'https://www.livemint.com/news/rupee-opens-steady.html',
      publishedAt: '2026-12-21T05:45:00.000Z',
      source: 'LiveMint',
    });
  });

  it('returns unavailable with no items when every feed fails and cache is empty', async () => {
    const fetchImpl = vi.fn(async () => new Response('down', { status: 503 }));
    const result = await fetchNews({ fetchImpl, now: NOW });
    expect(fetchImpl).toHaveBeenCalledTimes(5);
    expect(result).toMatchObject({
      items: [],
      sources: [],
      status: 'unavailable',
      isStale: false,
    });
    expect(result.fetchedAt).toBe(NOW.toISOString());
  });

  it('serves stale cached news with original fetchedAt when all upstreams fail later', async () => {
    const cache = createMemoryCache();
    const feed = rss([
      {
        title: 'Cached headline',
        link: 'https://www.moneycontrol.com/news/cached.html',
        pubDate: 'Mon, 21 Dec 2026 05:00:00 GMT',
      },
    ]);
    let fail = false;
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (fail) return new Response('down', { status: 503 });
      if (String(input).includes('moneycontrol.com')) return xmlResponse(feed);
      return new Response('down', { status: 503 });
    });

    const fresh = await fetchNews({ fetchImpl, cache: cache.adapter, now: NOW });
    expect(fresh.status).toBe('ok');
    expect(fresh.isStale).toBe(false);
    expect(cache.size).toBe(1);

    cache.expireAll();
    fail = true;
    const later = new Date(NOW.getTime() + 20 * 60_000);
    const stale = await fetchNews({ fetchImpl, cache: cache.adapter, now: later });
    expect(stale.status).toBe('ok');
    expect(stale.isStale).toBe(true);
    expect(stale.fetchedAt).toBe(NOW.toISOString());
    expect(stale.items[0].title).toBe('Cached headline');
    expect(stale.sources).toEqual(['Moneycontrol']);
  });

  it('treats malformed XML as an upstream failure', async () => {
    const fetchImpl = vi.fn(async () => xmlResponse('<not-a-feed><oops>'));
    const result = await fetchNews({ fetchImpl, now: NOW });
    expect(result).toMatchObject({
      items: [],
      status: 'unavailable',
      isStale: false,
    });
  });
});

describe('GET /api/news', () => {
  it('returns sanitized news with public cache headers', async () => {
    const feed = rss([
      {
        title: '<b>Nifty</b> hits record high',
        link: 'https://www.moneycontrol.com/news/nifty-record.html',
        pubDate: 'Mon, 21 Dec 2026 05:50:00 GMT',
      },
      {
        title: 'Bad link',
        link: 'javascript:alert(1)',
        pubDate: 'Mon, 21 Dec 2026 05:49:00 GMT',
      },
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('moneycontrol.com')) return xmlResponse(feed);
        return new Response('down', { status: 503 });
      })
    );
    const req = new Request('https://app.example.test/api/news', {
      method: 'GET',
      headers: { 'x-forwarded-for': '203.0.113.10' },
    });
    const res = createRes();
    await (newsHandler as any)(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toContain('public');
    expect(res.headers['cache-control']).toContain('s-maxage=600');
    expect(res.json.status).toBe('ok');
    expect(res.json.items).toHaveLength(1);
    expect(res.json.items[0].title).toBe('Nifty hits record high');
    expect(JSON.stringify(res.json)).not.toContain('javascript:');
  });

  it('rejects non-GET methods with 405', async () => {
    const req = new Request('https://app.example.test/api/news', { method: 'POST' });
    const res = createRes();
    await (newsHandler as any)(req, res);
    expect(res.statusCode).toBe(405);
  });
});
