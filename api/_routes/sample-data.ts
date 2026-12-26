import { randomUUID } from 'node:crypto';
import { requireAuth } from '../_lib/auth';
import { getDb } from '../_lib/db';
import {
  HttpError,
  requireMethod,
  withHandler,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http';
import { checkRateLimit } from '../_lib/rateLimit';
import { istDaysAgo } from '../_lib/rest';
import { sampleDataInputSchema } from '../../lib/validators';

type Sql = ((strings: TemplateStringsArray, ...params: unknown[]) => unknown) & {
  transaction: (queries: unknown[]) => Promise<unknown[]>;
};

interface SampleTransaction {
  id: string;
  accountId: string;
  date: string;
  merchant: string;
  amount: number;
  category: string;
  type: 'debit' | 'credit';
  paymentMethod: 'UPI' | 'Card' | 'Cash' | 'NetBanking' | 'Other';
  notes?: string;
  isRecurring?: boolean;
}

async function enforceStrictLimit(
  req: ApiRequest,
  res: ApiResponse,
  userId: string
): Promise<void> {
  const result = await checkRateLimit({
    userId,
    endpoint: 'sample-data',
    limit: 6,
    windowSeconds: 60,
  });
  if (!result.allowed) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((result.resetAt.getTime() - Date.now()) / 1000)
    );
    res.setHeader('Retry-After', String(retryAfterSec));
    throw new HttpError(429, 'Too many requests', 'RATE_LIMITED', {
      retryAfterSec,
    });
  }
}

function buildSampleTransactions(
  now: Date,
  hdfcId: string,
  iciciCardId: string,
  epfId: string
): SampleTransaction[] {
  const rows: SampleTransaction[] = [];
  const push = (row: Omit<SampleTransaction, 'id'>) => {
    rows.push({ id: randomUUID(), ...row });
  };

  // 3 monthly salary credits, rent, SIP and EPF contributions (90 days).
  for (let month = 0; month < 3; month++) {
    push({
      accountId: hdfcId,
      date: istDaysAgo(2 + month * 30, now),
      merchant: 'Salary Credit — Acme Technologies',
      amount: 115000,
      category: 'Salary',
      type: 'credit',
      paymentMethod: 'NetBanking',
      isRecurring: true,
    });
    push({
      accountId: hdfcId,
      date: istDaysAgo(4 + month * 30, now),
      merchant: 'Rent — Landlord',
      amount: 28000,
      category: 'Housing',
      type: 'debit',
      paymentMethod: 'NetBanking',
      isRecurring: true,
    });
    push({
      accountId: hdfcId,
      date: istDaysAgo(6 + month * 30, now),
      merchant: 'Parag Parikh Flexi Cap SIP',
      amount: 15000,
      category: 'Investment',
      type: 'debit',
      paymentMethod: 'NetBanking',
      isRecurring: true,
      notes: 'Monthly mutual fund SIP',
    });
    push({
      accountId: epfId,
      date: istDaysAgo(7 + month * 30, now),
      merchant: 'EPF Contribution',
      amount: 14400,
      category: 'Investment',
      type: 'debit',
      paymentMethod: 'NetBanking',
      notes: 'Employee + employer EPF share',
    });
    push({
      accountId: hdfcId,
      date: istDaysAgo(9 + month * 30, now),
      merchant: 'BESCOM Electricity',
      amount: 1840 + month * 35,
      category: 'Utilities',
      type: 'debit',
      paymentMethod: 'UPI',
      isRecurring: true,
    });
    push({
      accountId: hdfcId,
      date: istDaysAgo(8 + month * 30, now),
      merchant: 'Airtel Fiber',
      amount: month === 0 ? 799 : 699,
      category: 'Utilities',
      type: 'debit',
      paymentMethod: 'UPI',
      isRecurring: true,
    });
    push({
      accountId: hdfcId,
      date: istDaysAgo(12 + month * 30, now),
      merchant: 'HDFC Home Loan EMI',
      amount: 38900,
      category: 'Housing',
      type: 'debit',
      paymentMethod: 'NetBanking',
      isRecurring: true,
    });
    push({
      accountId: iciciCardId,
      date: istDaysAgo(14 + month * 30, now),
      merchant: 'CRED Credit Card Payment',
      amount: 12400,
      category: 'Bills',
      type: 'debit',
      paymentMethod: 'UPI',
    });
  }

  // Weekly food delivery / ride patterns (supports subscription detection).
  for (let i = 0; i < 13; i++) {
    const daysAgo = i * 7 + 1;
    if (daysAgo > 90) break;
    push({
      accountId: hdfcId,
      date: istDaysAgo(daysAgo, now),
      merchant: 'Swiggy',
      amount: 245 + (i % 5) * 65,
      category: 'Dining',
      type: 'debit',
      paymentMethod: 'UPI',
    });
    if (i % 2 === 0) {
      push({
        accountId: hdfcId,
        date: istDaysAgo(daysAgo + 2, now),
        merchant: 'Zomato',
        amount: 310 + (i % 4) * 55,
        category: 'Dining',
        type: 'debit',
        paymentMethod: 'UPI',
      });
    }
    push({
      accountId: hdfcId,
      date: istDaysAgo(daysAgo + 3, now),
      merchant: 'Uber India',
      amount: 180 + (i % 6) * 45,
      category: 'Transport',
      type: 'debit',
      paymentMethod: 'UPI',
    });
  }

  // Groceries & quick commerce across the quarter.
  for (let i = 0; i < 9; i++) {
    const daysAgo = 3 + i * 10;
    if (daysAgo > 90) break;
    push({
      accountId: hdfcId,
      date: istDaysAgo(daysAgo, now),
      merchant: 'Zepto',
      amount: 520 + (i % 4) * 180,
      category: 'Groceries',
      type: 'debit',
      paymentMethod: 'UPI',
    });
  }

  // A couple of card spends and cash withdrawals.
  push({
    accountId: iciciCardId,
    date: istDaysAgo(18, now),
    merchant: 'Amazon India',
    amount: 3249,
    category: 'Shopping',
    type: 'debit',
    paymentMethod: 'Card',
  });
  push({
    accountId: hdfcId,
    date: istDaysAgo(22, now),
    merchant: 'ATM Cash Withdrawal',
    amount: 4000,
    category: 'Cash',
    type: 'debit',
    paymentMethod: 'Cash',
  });
  push({
    accountId: hdfcId,
    date: istDaysAgo(27, now),
    merchant: 'Netflix India',
    amount: 649,
    category: 'Subscriptions',
    type: 'debit',
    paymentMethod: 'Card',
    isRecurring: true,
  });

  return rows;
}

function sampleWipeStatements(sql: Sql, userId: string) {
  return [
    { key: 'transactions', query: sql`delete from public.transactions where user_id = ${userId} and is_sample = true returning id` },
    { key: 'goals', query: sql`delete from public.goals where user_id = ${userId} and is_sample = true returning id` },
    { key: 'portfolioHoldings', query: sql`delete from public.portfolio_holdings where user_id = ${userId} and is_sample = true returning id` },
    { key: 'budgets', query: sql`delete from public.budgets where user_id = ${userId} and is_sample = true returning id` },
    { key: 'recurring', query: sql`delete from public.recurring_transactions where user_id = ${userId} and is_sample = true returning id` },
    { key: 'taxRecords', query: sql`delete from public.tax_records where user_id = ${userId} and is_sample = true returning id` },
    { key: 'loans', query: sql`delete from public.loans where user_id = ${userId} and is_sample = true returning id` },
    { key: 'bankAccounts', query: sql`delete from public.bank_accounts where user_id = ${userId} and is_sample = true returning id` },
  ] as const;
}

export default withHandler(async (req, res) => {
  const method = requireMethod(req, 'POST', 'DELETE');
  const { userId } = await requireAuth(req);
  await enforceStrictLimit(req, res, userId);
  const sql = getDb() as unknown as Sql;
  const now = new Date();

  if (method === 'DELETE') {
    const statements = sampleWipeStatements(sql, userId);
    const results = await sql.transaction([
      ...statements.map((s) => s.query),
      sql`
        update public.profiles
        set is_sample_seeded = false, updated_at = now()
        where id = ${userId}
        returning id
      `,
    ]);

    const removed: Record<string, number> = {};
    statements.forEach((statement, index) => {
      const rows = results?.[index];
      removed[statement.key] = Array.isArray(rows) ? rows.length : 0;
    });

    return {
      cleared: true,
      isSampleSeeded: false,
      removed,
    };
  }

  // POST — validate optional hint and re-seed sample rows atomically.
  if (req.body !== undefined) {
    const result = sampleDataInputSchema.safeParse(req.body);
    if (!result.success) {
      throw new HttpError(400, 'Validation failed', 'VALIDATION_ERROR', result.error.issues);
    }
  }

  const hdfcId = randomUUID();
  const iciciCardId = randomUUID();
  const epfId = randomUUID();
  const homeLoanId = randomUUID();
  const taxRecordId = randomUUID();
  const goalIds = [randomUUID(), randomUUID(), randomUUID()];
  const holdingIds = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
  ];

  const transactions = buildSampleTransactions(now, hdfcId, iciciCardId, epfId);
  const wipe = sampleWipeStatements(sql, userId);

  const queries: unknown[] = [
    ...wipe.map((s) => s.query),
    sql`
      insert into public.profiles (id, primary_goal, income_type, monthly_income, default_fy, is_sample_seeded, updated_at)
      values (${userId}, 'wealth', 'salaried', 115000, '2026-27', true, now())
      on conflict (id) do update set
        is_sample_seeded = true,
        monthly_income = case when public.profiles.monthly_income = 0 then 115000 else public.profiles.monthly_income end,
        income_type = case when public.profiles.income_type is null then 'salaried' else public.profiles.income_type end,
        updated_at = now()
      returning id
    `,
    sql`
      insert into public.bank_accounts (id, user_id, name, institution, account_type, balance, is_sample)
      values
        (${hdfcId}, ${userId}, 'HDFC Savings', 'HDFC Bank', 'savings', 184500, true),
        (${iciciCardId}, ${userId}, 'ICICI Credit Card', 'ICICI Bank', 'credit_card', 18420, true),
        (${epfId}, ${userId}, 'EPF', 'EPFO', 'epf', 412000, true)
      returning id
    `,
    sql`
      insert into public.loans (
        id, user_id, name, loan_type, principal, outstanding,
        interest_rate_pct, emi, remaining_months, is_sample
      )
      values (
        ${homeLoanId}, ${userId}, 'HDFC Home Loan', 'home', 4500000, 3820000,
        8.5, 38900, 216, true
      )
      returning id
    `,
    buildTransactionsInsert(sql, userId, transactions),
    sql`
      insert into public.portfolio_holdings (
        id, user_id, symbol, name, type, exchange, scheme_code, sector,
        quantity, avg_price, acquired_at, is_sample
      )
      values
        (${holdingIds[0]}, ${userId}, 'RELIANCE.NS', 'Reliance Industries', 'stock', 'NSE', null, 'Energy', 12, 2450, ${istDaysAgo(520, now)}::date, true),
        (${holdingIds[1]}, ${userId}, 'TCS.NS', 'Tata Consultancy Services', 'stock', 'NSE', null, 'IT', 6, 3750, ${istDaysAgo(430, now)}::date, true),
        (${holdingIds[2]}, ${userId}, 'HDFCBANK.NS', 'HDFC Bank', 'stock', 'NSE', null, 'Financials', 25, 1580, ${istDaysAgo(180, now)}::date, true),
        (${holdingIds[3]}, ${userId}, 'INFY.NS', 'Infosys', 'stock', 'NSE', null, 'IT', 20, 1520, ${istDaysAgo(120, now)}::date, true),
        (${holdingIds[4]}, ${userId}, '122639', 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth', 'mutual_fund', 'AMFI', '122639', 'Flexi Cap', 420, 62.4, ${istDaysAgo(510, now)}::date, true),
        (${holdingIds[5]}, ${userId}, '120503', 'Axis ELSS Tax Saver Fund - Direct Plan - Growth', 'mutual_fund', 'AMFI', '120503', 'ELSS', 520, 44.8, ${istDaysAgo(480, now)}::date, true)
      returning id
    `,
    sql`
      insert into public.goals (
        id, user_id, name, target_amount, current_amount, deadline, category,
        icon, monthly_contribution, expected_return_pct, is_sample
      )
      values
        (${goalIds[0]}, ${userId}, 'Emergency Fund', 300000, 120000, ${istDaysAgo(-180, now)}::date, 'Safety', 'Shield', 15000, 6.5, true),
        (${goalIds[1]}, ${userId}, 'Goa Trip', 75000, 18000, ${istDaysAgo(-150, now)}::date, 'Travel', 'Plane', 5000, 7, true),
        (${goalIds[2]}, ${userId}, 'Home Down Payment', 1500000, 280000, ${istDaysAgo(-900, now)}::date, 'Home', 'Home', 25000, 10, true)
      returning id
    `,
    sql`
      insert into public.budgets (user_id, category, monthly_limit, is_sample)
      values
        (${userId}, 'Dining', 6000, true),
        (${userId}, 'Groceries', 12000, true),
        (${userId}, 'Transport', 5000, true),
        (${userId}, 'Utilities', 4000, true),
        (${userId}, 'Shopping', 8000, true),
        (${userId}, 'Bills', 8000, true)
      on conflict (user_id, category) do update set
        monthly_limit = excluded.monthly_limit,
        is_sample = true,
        updated_at = now()
      returning id
    `,
    sql`
      insert into public.recurring_transactions (
        user_id, merchant, amount, category, type, frequency, next_due_date, kind, is_active, is_sample
      )
      values
        (${userId}, 'Salary Credit — Acme Technologies', 115000, 'Salary', 'credit', 'monthly', ${istDaysAgo(-2, now)}::date, 'salary', true, true),
        (${userId}, 'Rent — Landlord', 28000, 'Housing', 'debit', 'monthly', ${istDaysAgo(-4, now)}::date, 'bill', true, true),
        (${userId}, 'Parag Parikh Flexi Cap SIP', 15000, 'Investment', 'debit', 'monthly', ${istDaysAgo(-6, now)}::date, 'sip', true, true),
        (${userId}, 'HDFC Home Loan EMI', 38900, 'Housing', 'debit', 'monthly', ${istDaysAgo(-12, now)}::date, 'emi', true, true),
        (${userId}, 'Airtel Fiber', 799, 'Utilities', 'debit', 'monthly', ${istDaysAgo(-8, now)}::date, 'subscription', true, true)
      returning id
    `,
    sql`
      insert into public.tax_records (
        id, user_id, financial_year, income, deductions, regime_override, is_sample
      )
      values (
        ${taxRecordId},
        ${userId},
        '2026-27',
        ${JSON.stringify({
          salary: 1380000,
          business: 0,
          houseProperty: 0,
          other: 0,
          capitalGains: { stcg: 0, ltcg: 25000 },
        })}::jsonb,
        ${JSON.stringify({
          section80C: 150000,
          section80D: 25000,
          nps80CCD: 50000,
          hra: 0,
          homeLoanInterest24B: 200000,
        })}::jsonb,
        null,
        true
      )
      on conflict (user_id, financial_year) do update set
        income = excluded.income,
        deductions = excluded.deductions,
        is_sample = true,
        updated_at = now()
      returning id
    `,
  ];

  await sql.transaction(queries);

  return {
    seeded: true,
    isSampleSeeded: true,
    financialYear: '2026-27',
    counts: {
      accounts: 3,
      loans: 1,
      transactions: transactions.length,
      holdings: 6,
      goals: 3,
      budgets: 6,
      recurring: 5,
      taxRecords: 1,
    },
    seededAt: now.toISOString(),
  };
});

function buildTransactionsInsert(
  sql: Sql,
  userId: string,
  transactions: SampleTransaction[]
) {
  const payload = transactions.map((t) => ({
    id: t.id,
    account_id: t.accountId,
    date: t.date,
    merchant: t.merchant,
    amount: t.amount,
    category: t.category,
    type: t.type,
    payment_method: t.paymentMethod,
    notes: t.notes ?? null,
    is_recurring: Boolean(t.isRecurring),
    is_sample: true,
  }));
  return sql`
    insert into public.transactions (
      id, user_id, account_id, date, merchant, amount, category, type,
      payment_method, notes, is_recurring, is_sample
    )
    select
      (item->>'id')::uuid,
      ${userId},
      (item->>'account_id')::uuid,
      (item->>'date')::date,
      item->>'merchant',
      (item->>'amount')::numeric,
      item->>'category',
      item->>'type',
      item->>'payment_method',
      nullif(item->>'notes', ''),
      coalesce((item->>'is_recurring')::boolean, false),
      true
    from jsonb_array_elements(${JSON.stringify(payload)}::jsonb) as item
    returning id
  `;
}
