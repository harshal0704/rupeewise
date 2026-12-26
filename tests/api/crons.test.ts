import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest } from '@/api/_lib/http';
import { createFakeSql, createRes, type RecordedQuery } from './testUtils';

const H = vi.hoisted(() => ({
  sql: null as unknown as ReturnType<typeof createFakeSql>['sql'],
  calls: [] as RecordedQuery[],
  getQuotes: vi.fn(),
  getMutualFund: vi.fn(),
}));

vi.mock('@/api/_lib/db', () => ({
  getDb: () => H.sql,
}));

vi.mock('@/api/_lib/marketProviders', () => ({
  getQuotes: (...args: any[]) => H.getQuotes(...args),
  getMutualFund: (...args: any[]) => H.getMutualFund(...args),
}));

import checkAlertsHandler from '@/api/_routes/cron/check-alerts';
import snapshotPortfolioHandler from '@/api/_routes/cron/snapshot-portfolio';

const CRON_SECRET = 'cron-secret-test-123';
const savedCronSecret = process.env.CRON_SECRET;

function request(
  method = 'GET',
  headers: Record<string, string> = { authorization: `Bearer ${CRON_SECRET}` }
): ApiRequest {
  return { method, headers } as unknown as ApiRequest;
}

function quote(overrides: Record<string, unknown>) {
  return {
    symbol: 'RELIANCE.NS',
    name: 'Reliance Industries',
    price: 2895,
    previousClose: 2868,
    change: 27,
    changePercent: 0.94,
    currency: 'INR',
    exchange: 'NSE',
    asOf: '2026-12-21T02:25:00.000Z',
    source: 'yahoo',
    isStale: false,
    status: 'live',
    ...overrides,
  };
}

beforeEach(() => {
  process.env.CRON_SECRET = CRON_SECRET;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-21T02:30:00.000Z')); // 08:00 IST

  H.getQuotes.mockReset();
  H.getMutualFund.mockReset();

  const fake = createFakeSql(() => []);
  H.sql = fake.sql;
  H.calls = fake.calls;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (savedCronSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = savedCronSecret;
});

describe('cron CRON_SECRET guard', () => {
  it.each([
    ['check-alerts', checkAlertsHandler],
    ['snapshot-portfolio', snapshotPortfolioHandler],
  ])('%s rejects requests without Authorization bearer', async (_name, handler) => {
    const res = createRes();
    await handler(request('GET', {}), res);
    expect(res.statusCode).toBe(401);
    expect(res.json.code).toBe('UNAUTHORIZED');
    expect(H.calls).toHaveLength(0);
  });

  it.each([
    ['check-alerts', checkAlertsHandler],
    ['snapshot-portfolio', snapshotPortfolioHandler],
  ])('%s rejects a wrong secret', async (_name, handler) => {
    const res = createRes();
    await handler(request('GET', { authorization: 'Bearer wrong-secret' }), res);
    expect(res.statusCode).toBe(401);
    expect(res.json.code).toBe('UNAUTHORIZED');
    expect(H.calls).toHaveLength(0);
  });

  it.each([
    ['check-alerts', checkAlertsHandler],
    ['snapshot-portfolio', snapshotPortfolioHandler],
  ])('%s fails closed with 503 when CRON_SECRET is not configured', async (_name, handler) => {
    delete process.env.CRON_SECRET;
    const res = createRes();
    await handler(request('GET'), res);
    expect(res.statusCode).toBe(503);
    expect(res.json.code).toBe('CRON_NOT_CONFIGURED');
    expect(H.calls).toHaveLength(0);
  });

  it('rejects non-GET methods with 405', async () => {
    const res = createRes();
    await checkAlertsHandler(request('POST'), res);
    expect(res.statusCode).toBe(405);
    expect(H.calls).toHaveLength(0);
  });
});

describe('GET /api/cron/check-alerts', () => {
  it('evaluates active untriggered alerts, marks triggers, and inserts one notification', async () => {
    const fake = createFakeSql((text, params) => {
      if (/from public\.price_alerts/i.test(text) && /^select/i.test(text)) {
        return [
          {
            id: 'alert-1',
            user_id: 'user-a',
            symbol: 'RELIANCE.NS',
            exchange: 'NSE',
            condition: 'above',
            threshold: '2800',
            last_checked_price: '2790',
          },
          {
            id: 'alert-2',
            user_id: 'user-b',
            symbol: 'INFY',
            exchange: 'NSE',
            condition: 'below',
            threshold: '1300',
            last_checked_price: null,
          },
        ];
      }
      if (/update public\.price_alerts/i.test(text) && /is_triggered = true/i.test(text)) {
        const id = params.find((p) => p === 'alert-1' || p === 'alert-2');
        return id ? [{ id }] : [];
      }
      if (/insert into public\.notifications/i.test(text)) {
        return [{ id: 'notif-1' }];
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;

    H.getQuotes.mockResolvedValue([
      quote({ symbol: 'RELIANCE.NS', price: 2895 }),
      quote({ symbol: 'INFY.NS', price: 1450, name: 'Infosys' }),
    ]);

    const res = createRes();
    await checkAlertsHandler(request('GET'), res);

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      checked: 2,
      triggered: 1,
      notificationsCreated: 1,
      unavailable: 0,
      checkedAt: '2026-12-21T02:30:00.000Z',
    });

    expect(H.getQuotes).toHaveBeenCalledTimes(1);
    expect(H.getQuotes.mock.calls[0][0]).toEqual(
      expect.arrayContaining(['RELIANCE.NS', 'INFY.NS'])
    );
    expect(H.getQuotes.mock.calls[0][0]).toHaveLength(2);

    const selectCall = H.calls.find((c) => /from public\.price_alerts/i.test(c.text) && /^select/i.test(c.text));
    expect(selectCall?.text).toMatch(/is_active = true/i);
    expect(selectCall?.text).toMatch(/is_triggered = false/i);

    const triggerUpdate = H.calls.find(
      (c) => /update public\.price_alerts/i.test(c.text) && /is_triggered = true/i.test(c.text)
    );
    expect(triggerUpdate).toBeTruthy();
    expect(triggerUpdate?.params).toEqual(
      expect.arrayContaining(['alert-1', 'user-a', 2895])
    );
    expect(triggerUpdate?.text).toMatch(/notification_sent = true/i);
    expect(triggerUpdate?.text).toMatch(/triggered_at = now\(\)/i);
    expect(triggerUpdate?.text).toMatch(/is_triggered = false/i);

    const notificationInsert = H.calls.find((c) =>
      /insert into public\.notifications/i.test(c.text)
    );
    expect(notificationInsert).toBeTruthy();
    expect(notificationInsert?.params).toEqual(
      expect.arrayContaining([
        'user-a',
        expect.stringContaining('RELIANCE'),
        expect.stringContaining('2,895'),
        'price_alert',
      ])
    );
    expect(notificationInsert?.params).not.toContain('user-b');
    expect(notificationInsert?.params.some((p) => typeof p === 'string' && p.startsWith('/stock/'))).toBe(true);

    const dormantUpdate = H.calls.find(
      (c) => /update public\.price_alerts/i.test(c.text) && !/is_triggered/i.test(c.text)
    );
    expect(dormantUpdate).toBeTruthy();
    expect(dormantUpdate?.params).toEqual(expect.arrayContaining(['alert-2', 1450]));

    const notificationInserts = H.calls.filter((c) =>
      /insert into public\.notifications/i.test(c.text)
    );
    expect(notificationInserts).toHaveLength(1);
  });

  it('skips unavailable quotes without triggering or fabricating a price', async () => {
    const fake = createFakeSql((text, params) => {
      if (/from public\.price_alerts/i.test(text) && /^select/i.test(text)) {
        return [
          {
            id: 'alert-3',
            user_id: 'user-c',
            symbol: 'TCS.NS',
            exchange: 'NSE',
            condition: 'above',
            threshold: '4000',
            last_checked_price: null,
          },
        ];
      }
      if (/update public\.price_alerts/i.test(text)) {
        return params.find((p) => p === 'alert-3') ? [{ id: 'alert-3' }] : [];
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;
    H.getQuotes.mockResolvedValue([
      quote({ symbol: 'TCS.NS', price: null, change: null, changePercent: null, status: 'unavailable' }),
    ]);

    const res = createRes();
    await checkAlertsHandler(request('GET'), res);

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({ checked: 1, triggered: 0, notificationsCreated: 0, unavailable: 1 });
    expect(H.calls.some((c) => /update public\.price_alerts/i.test(c.text))).toBe(false);
    expect(H.calls.some((c) => /insert into public\.notifications/i.test(c.text))).toBe(false);
  });

  it('evaluates AMFI NAV alerts and percent-change alerts without stock quotes', async () => {
    const fake = createFakeSql((text, params) => {
      if (/from public\.price_alerts/i.test(text) && /^select/i.test(text)) {
        return [
          {
            id: 'alert-mf',
            user_id: 'user-mf',
            symbol: '122639',
            exchange: 'AMFI',
            condition: 'above',
            threshold: '90',
            last_checked_price: null,
          },
          {
            id: 'alert-pct',
            user_id: 'user-pct',
            symbol: 'TCS.NS',
            exchange: 'NSE',
            condition: 'percent_change',
            threshold: '3',
            last_checked_price: null,
          },
        ];
      }
      if (/update public\.price_alerts/i.test(text) && /is_triggered = true/i.test(text)) {
        return params.find((p) => p === 'alert-mf' || p === 'alert-pct') ? [{ id: 'updated' }] : [];
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;
    H.getMutualFund.mockResolvedValue({
      schemeCode: 122639,
      schemeName: 'Parag Parikh Flexi Cap',
      nav: 95.2,
      navDate: '2026-12-19',
      asOf: '2026-12-19',
      status: 'ok',
      source: 'amfi',
      isStale: false,
      history: [],
      schemeCategory: null,
      fundHouse: null,
      schemeType: null,
      isinGrowth: null,
    });
    H.getQuotes.mockResolvedValue([
      quote({ symbol: 'TCS.NS', price: 4200, changePercent: 3.5 }),
    ]);

    const res = createRes();
    await checkAlertsHandler(request('GET'), res);

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({ checked: 2, triggered: 2, notificationsCreated: 2 });
    expect(H.getMutualFund).toHaveBeenCalledWith('122639', expect.any(Object));
    expect(H.getQuotes.mock.calls[0][0]).toEqual(['TCS.NS']);
    const pctInsert = H.calls.find(
      (c) => /insert into public\.notifications/i.test(c.text) && c.params.includes('user-pct')
    );
    expect(String(pctInsert?.params[2])).toContain('+3.50%');
  });

  it('does not insert duplicate notifications when another worker already triggered the alert', async () => {
    const fake = createFakeSql((text) => {
      if (/from public\.price_alerts/i.test(text) && /^select/i.test(text)) {
        return [
          {
            id: 'alert-race',
            user_id: 'user-race',
            symbol: 'RELIANCE.NS',
            exchange: 'NSE',
            condition: 'above',
            threshold: '2800',
            last_checked_price: '2790',
          },
        ];
      }
      if (/update public\.price_alerts/i.test(text) && /is_triggered = true/i.test(text)) {
        return []; // lost race to concurrent invocation
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;
    H.getQuotes.mockResolvedValue([quote({ symbol: 'RELIANCE.NS', price: 2895 })]);

    const res = createRes();
    await checkAlertsHandler(request('GET'), res);

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({ checked: 1, triggered: 0, notificationsCreated: 0 });
    expect(H.calls.some((c) => /insert into public\.notifications/i.test(c.text))).toBe(false);
  });

  it('returns zero counts when there are no active alerts', async () => {
    H.getQuotes.mockResolvedValue([]);
    const res = createRes();
    await checkAlertsHandler(request('GET'), res);
    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({ checked: 0, triggered: 0, notificationsCreated: 0 });
    expect(H.getQuotes).not.toHaveBeenCalled();
  });
});

describe('GET /api/cron/snapshot-portfolio', () => {
  it('upserts daily snapshots with cash, liabilities, net worth, and live valued holdings', async () => {
    const fake = createFakeSql((text) => {
      if (/select id as user_id from public\.profiles/i.test(text)) {
        return [{ user_id: 'user-1' }];
      }
      if (/from public\.bank_accounts/i.test(text)) {
        return [
          { account_type: 'savings', balance: '184500' },
          { account_type: 'credit_card', balance: '18420' },
          { account_type: 'epf', balance: '412000' },
        ];
      }
      if (/from public\.loans/i.test(text)) {
        return [{ outstanding: '3820000', emi: '38900' }];
      }
      if (/from public\.portfolio_holdings/i.test(text)) {
        return [
          {
            symbol: 'RELIANCE.NS',
            type: 'stock',
            exchange: 'NSE',
            scheme_code: null,
            quantity: '10',
            avg_price: '2450',
          },
          {
            symbol: '122639',
            type: 'mutual_fund',
            exchange: 'AMFI',
            scheme_code: '122639',
            quantity: '420',
            avg_price: '62.4',
          },
        ];
      }
      if (/insert into public\.portfolio_snapshots/i.test(text)) {
        return [{ id: 'snap-1' }];
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;

    H.getQuotes.mockResolvedValue([
      quote({ symbol: 'RELIANCE.NS', price: 2900, change: 30 }),
    ]);
    H.getMutualFund.mockResolvedValue({
      schemeCode: 122639,
      schemeName: 'Parag Parikh Flexi Cap',
      nav: 95,
      navDate: '2026-12-19',
      asOf: '2026-12-19',
      status: 'ok',
      source: 'amfi',
      isStale: false,
      history: [],
      schemeCategory: null,
      fundHouse: null,
      schemeType: null,
      isinGrowth: null,
    });

    const res = createRes();
    await snapshotPortfolioHandler(request('GET'), res);

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      date: '2026-12-21',
      usersProcessed: 1,
      snapshotsWritten: 1,
      failed: 0,
      isStale: false,
      generatedAt: '2026-12-21T02:30:00.000Z',
    });

    const snapshotCall = H.calls.find((c) =>
      /insert into public\.portfolio_snapshots/i.test(c.text)
    );
    expect(snapshotCall).toBeTruthy();
    expect(snapshotCall?.text).toMatch(/cash_balance/i);
    expect(snapshotCall?.text).toMatch(/liabilities/i);
    expect(snapshotCall?.text).toMatch(/net_worth/i);
    expect(snapshotCall?.text).toMatch(/on conflict \(user_id, snapshot_date\) do update/i);
    expect(snapshotCall?.params).toEqual(
      expect.arrayContaining([
        'user-1',
        68900, // 10*2900 + 420*95
        50708, // 10*2450 + 420*62.4
        596500, // 184500 savings + 412000 EPF
        3838420, // 3820000 loan + 18420 credit card
        -3173020, // 68900 + 596500 - 3838420
        300, // day change 30*10
        0.44, // day change percent
        '2026-12-21',
      ])
    );
    expect(snapshotCall?.params).toContain('user-1');

    expect(H.getQuotes.mock.calls[0][0]).toEqual(['RELIANCE.NS']);
    expect(H.getMutualFund).toHaveBeenCalledWith('122639', expect.any(Object));
    expect(
      H.calls.some(
        (c) =>
          /from public\.bank_accounts/i.test(c.text) &&
          /from public\.loans/i.test(c.text)
      )
    ).toBe(false);
    const bankQuery = H.calls.find((c) => /from public\.bank_accounts/i.test(c.text));
    expect(bankQuery?.params).toContain('user-1');
    const loanQuery = H.calls.find((c) => /from public\.loans/i.test(c.text));
    expect(loanQuery?.params).toContain('user-1');
  });

  it('still writes a snapshot using invested values and flags isStale when quotes fail', async () => {
    const fake = createFakeSql((text) => {
      if (/select id as user_id from public\.profiles/i.test(text)) {
        return [{ user_id: 'user-2' }];
      }
      if (/from public\.bank_accounts/i.test(text)) {
        return [{ account_type: 'savings', balance: '10000' }];
      }
      if (/from public\.loans/i.test(text)) {
        return [];
      }
      if (/from public\.portfolio_holdings/i.test(text)) {
        return [
          {
            symbol: 'TCS.NS',
            type: 'stock',
            exchange: 'NSE',
            scheme_code: null,
            quantity: '2',
            avg_price: '4000',
          },
        ];
      }
      if (/insert into public\.portfolio_snapshots/i.test(text)) {
        return [{ id: 'snap-2' }];
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;
    H.getQuotes.mockRejectedValue(new Error('provider timeout'));

    const res = createRes();
    await snapshotPortfolioHandler(request('GET'), res);

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      usersProcessed: 1,
      snapshotsWritten: 1,
      failed: 0,
      isStale: true,
    });

    const snapshotCall = H.calls.find((c) =>
      /insert into public\.portfolio_snapshots/i.test(c.text)
    );
    expect(snapshotCall?.params).toEqual(expect.arrayContaining([8000, 8000, 10000, 0, 18000]));
  });

  it('returns zero counts cleanly when there are no profiles', async () => {
    const res = createRes();
    await snapshotPortfolioHandler(request('GET'), res);
    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({
      usersProcessed: 0,
      snapshotsWritten: 0,
      failed: 0,
    });
    expect(H.calls.some((c) => /insert into public\.portfolio_snapshots/i.test(c.text))).toBe(false);
  });

  it('uses IST calendar date for snapshots created between 00:00 and 05:30 IST', async () => {
    vi.setSystemTime(new Date('2026-12-20T19:30:00.000Z')); // 2026-12-21 01:00 IST
    const res = createRes();
    await snapshotPortfolioHandler(request('GET'), res);
    expect(res.statusCode).toBe(200);
    expect(res.json.date).toBe('2026-12-21');
  });

  it('reuses fetched stock quotes and mutual fund NAVs across users in a single run', async () => {
    const fake = createFakeSql((text, params) => {
      if (/select id as user_id from public\.profiles/i.test(text)) {
        return [{ user_id: 'user-1' }, { user_id: 'user-2' }];
      }
      if (/from public\.bank_accounts/i.test(text)) {
        return [{ account_type: 'savings', balance: '10000' }];
      }
      if (/from public\.loans/i.test(text)) {
        return [];
      }
      if (/from public\.portfolio_holdings/i.test(text)) {
        return [
          {
            symbol: 'RELIANCE.NS',
            type: 'stock',
            exchange: 'NSE',
            scheme_code: null,
            quantity: params[0] === 'user-1' ? '2' : '5',
            avg_price: '2500',
          },
          {
            symbol: '122639',
            type: 'mutual_fund',
            exchange: 'AMFI',
            scheme_code: '122639',
            quantity: '10',
            avg_price: '80',
          },
        ];
      }
      return [];
    });
    H.sql = fake.sql;
    H.calls = fake.calls;
    H.getQuotes.mockResolvedValue([quote({ symbol: 'RELIANCE.NS', price: 2900, change: 10 })]);
    H.getMutualFund.mockResolvedValue({
      schemeCode: 122639,
      nav: 95,
      isStale: false,
    });

    const res = createRes();
    await snapshotPortfolioHandler(request('GET'), res);

    expect(res.statusCode).toBe(200);
    expect(res.json).toMatchObject({ usersProcessed: 2, snapshotsWritten: 2, failed: 0 });
    expect(H.getQuotes).toHaveBeenCalledTimes(1);
    expect(H.getMutualFund).toHaveBeenCalledTimes(1);
  });
});
