-- RupeeWise v2.5 — Exhaustive RLS isolation verification for plain Postgres 16 CI (psql).
-- Runs under a NOBYPASSRLS role to prove auth.uid() blocks cross-tenant reads across ALL user tables.
\set ON_ERROR_STOP on

BEGIN;

INSERT INTO neon_auth."user" (id, email, name)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'rls-a@example.com', 'User A'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'rls-b@example.com', 'User B')
ON CONFLICT (id) DO NOTHING;

-- Verify every single user-scoped table in public schema has RLS enabled.
DO $$
DECLARE
  missing_rls text;
  user_table_count int;
  rec record;
  cnt bigint;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname)
    INTO missing_rls
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public'
     AND c.relkind = 'r'
     AND NOT c.relrowsecurity;

  IF missing_rls IS NOT NULL THEN
    RAISE EXCEPTION 'Tables missing ENABLE ROW LEVEL SECURITY: %', missing_rls;
  END IF;

  -- Seed User A rows across representative tables (including 0005/0006/0007).
  INSERT INTO public.profiles (id, full_name) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'User A') ON CONFLICT DO NOTHING;
  INSERT INTO public.user_preferences (user_id) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') ON CONFLICT DO NOTHING;
  INSERT INTO public.bank_accounts (user_id, name, institution, account_type, balance)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'A Savings', 'HDFC', 'savings', 50000);
  INSERT INTO public.loans (user_id, name) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'A Loan');
  INSERT INTO public.transactions (user_id, date, merchant, amount, type)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', current_date, 'A Coffee', 250, 'debit');
  INSERT INTO public.budgets (user_id, category, monthly_limit)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Food', 10000);
  INSERT INTO public.recurring_transactions (user_id, merchant, amount, next_due_date)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'A OTT', 499, current_date);
  INSERT INTO public.goals (user_id, name, target_amount)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'A Goal', 100000);
  INSERT INTO public.portfolio_holdings (user_id, symbol, quantity, avg_price)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'TCS', 5, 3800);
  INSERT INTO public.watchlist (user_id, symbol)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'INFY');
  INSERT INTO public.price_alerts (user_id, symbol, threshold)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'TCS', 4000);
  INSERT INTO public.paper_trades (user_id, symbol, entry_price, quantity)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'TCS', 3800, 1);
  INSERT INTO public.strategies (user_id, name)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'A Strat');
  INSERT INTO public.tax_records (user_id, financial_year)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-27');
  INSERT INTO public.itr_documents (user_id, assessment_year, file_name)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2027-28', 'itr.pdf');
  INSERT INTO public.invoices (user_id, file_name)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'inv.pdf');
  INSERT INTO public.chat_messages (user_id, role, text)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'user', 'hi');
  INSERT INTO public.courses (user_id, title)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'A Course');
  INSERT INTO public.challenges (user_id, slug, title, target_value)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'save-10k', 'Save 10k', 10000);
  INSERT INTO public.notifications (user_id, title, message)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Hi', 'Msg');
  INSERT INTO public.ai_usage_log (user_id, endpoint)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'ai-chat');
  INSERT INTO public.idempotency_keys (user_id, endpoint, idempotency_key, request_hash, status)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'transactions:POST', 'rls-key-user-a-01', repeat('a', 64), 'completed');
  INSERT INTO public.rate_limit_buckets (bucket_key, window_start, hit_count, expires_at)
    VALUES ('pub:test:hash', now(), 1, now() + interval '1 hour')
    ON CONFLICT DO NOTHING;
  INSERT INTO public.trade_lots (user_id, symbol, asset_class, trade_date, side, quantity, price)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'TCS', 'listed_equity', '2026-01-15', 'buy', 10, 3800);
  INSERT INTO public.device_push_tokens (user_id, platform, token)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'android', 'rls-token-a');
  INSERT INTO public.replay_sessions (user_id, regime_id, symbol, ending_capital, discipline_grade)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'covid_2020_crash', '^NSEI', 1050000, 'A');

  -- Switch to NOBYPASSRLS role acting as User B.
  EXECUTE 'SET LOCAL ROLE rupeewise_rls_tester';
  PERFORM set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true);

  user_table_count := 0;
  FOR rec IN
    SELECT table_name
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND column_name IN ('user_id', 'id')
       AND table_name NOT IN ('market_cache', 'securities_catalog', 'schema_migrations', 'mf_top_holdings_cache', 'rate_limit_buckets')
     GROUP BY table_name
  LOOP
    -- Skip non-user-owned child id checks by restricting to user_id tables + profiles
    IF rec.table_name = 'profiles' OR EXISTS (
      SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = rec.table_name AND column_name = 'user_id'
    ) THEN
      user_table_count := user_table_count + 1;
      EXECUTE format('SELECT count(*) FROM public.%I', rec.table_name) INTO cnt;
      IF cnt <> 0 THEN
        RAISE EXCEPTION 'RLS LEAK: User B saw % row(s) in public.%', cnt, rec.table_name;
      END IF;
    END IF;
  END LOOP;

  -- Server-only tables must also return 0 rows to User B.
  SELECT count(*) INTO cnt FROM public.rate_limit_buckets;
  IF cnt <> 0 THEN
    RAISE EXCEPTION 'RLS LEAK: User B saw % row(s) in public.rate_limit_buckets', cnt;
  END IF;
  SELECT count(*) INTO cnt FROM public.market_cache;
  IF cnt <> 0 THEN
    RAISE EXCEPTION 'RLS LEAK: User B saw % row(s) in public.market_cache', cnt;
  END IF;

  IF user_table_count < 25 THEN
    RAISE EXCEPTION 'Expected >= 25 user tables checked, got %', user_table_count;
  END IF;

  -- Switch to User A — must see own seeded rows.
  PERFORM set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);
  SELECT count(*) INTO cnt FROM public.bank_accounts;
  IF cnt <> 1 THEN
    RAISE EXCEPTION 'RLS ERROR: User A expected 1 row in bank_accounts, got %', cnt;
  END IF;
  SELECT count(*) INTO cnt FROM public.trade_lots;
  IF cnt <> 1 THEN
    RAISE EXCEPTION 'RLS ERROR: User A expected 1 row in trade_lots, got %', cnt;
  END IF;
  SELECT count(*) INTO cnt FROM public.replay_sessions;
  IF cnt <> 1 THEN
    RAISE EXCEPTION 'RLS ERROR: User A expected 1 row in replay_sessions, got %', cnt;
  END IF;

  RAISE NOTICE 'RLS isolation verified across % user tables + server-only tables.', user_table_count;
END $$;

ROLLBACK;
