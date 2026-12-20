-- RupeeWise v2 — 0003_rls.sql
-- Row Level Security for every user-owned table plus server-only locks for
-- shared non-PII tables. Policies use auth.uid() and cover all four verbs.

-- Compatibility helper for Neon branches that do not already expose auth.uid().
-- The application also scopes every API query by verified user_id in code.
do $$
begin
  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'auth' and p.proname = 'uid'
  ) then
    create schema if not exists auth;
    execute $fn$
      create function auth.uid() returns uuid
      language sql stable
      as $body$
        select coalesce(
          nullif(current_setting('request.jwt.claim.sub', true), ''),
          nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
        )::uuid
      $body$;
    $fn$;
  end if;
end
$$;

-- ─────────────────────────────────────────────────────────────
-- profiles (owner column: id)
-- ─────────────────────────────────────────────────────────────
alter table public.profiles enable row level security;
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (auth.uid() = id);
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert with check (auth.uid() = id);
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
drop policy if exists profiles_delete_own on public.profiles;
create policy profiles_delete_own on public.profiles
  for delete using (auth.uid() = id);

-- ─────────────────────────────────────────────────────────────
-- user_preferences (owner column: user_id)
-- ─────────────────────────────────────────────────────────────
alter table public.user_preferences enable row level security;
drop policy if exists user_preferences_select_own on public.user_preferences;
create policy user_preferences_select_own on public.user_preferences
  for select using (auth.uid() = user_id);
drop policy if exists user_preferences_insert_own on public.user_preferences;
create policy user_preferences_insert_own on public.user_preferences
  for insert with check (auth.uid() = user_id);
drop policy if exists user_preferences_update_own on public.user_preferences;
create policy user_preferences_update_own on public.user_preferences
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists user_preferences_delete_own on public.user_preferences;
create policy user_preferences_delete_own on public.user_preferences
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- bank_accounts
-- ─────────────────────────────────────────────────────────────
alter table public.bank_accounts enable row level security;
drop policy if exists bank_accounts_select_own on public.bank_accounts;
create policy bank_accounts_select_own on public.bank_accounts
  for select using (auth.uid() = user_id);
drop policy if exists bank_accounts_insert_own on public.bank_accounts;
create policy bank_accounts_insert_own on public.bank_accounts
  for insert with check (auth.uid() = user_id);
drop policy if exists bank_accounts_update_own on public.bank_accounts;
create policy bank_accounts_update_own on public.bank_accounts
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists bank_accounts_delete_own on public.bank_accounts;
create policy bank_accounts_delete_own on public.bank_accounts
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- loans
-- ─────────────────────────────────────────────────────────────
alter table public.loans enable row level security;
drop policy if exists loans_select_own on public.loans;
create policy loans_select_own on public.loans
  for select using (auth.uid() = user_id);
drop policy if exists loans_insert_own on public.loans;
create policy loans_insert_own on public.loans
  for insert with check (auth.uid() = user_id);
drop policy if exists loans_update_own on public.loans;
create policy loans_update_own on public.loans
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists loans_delete_own on public.loans;
create policy loans_delete_own on public.loans
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- transactions
-- ─────────────────────────────────────────────────────────────
alter table public.transactions enable row level security;
drop policy if exists transactions_select_own on public.transactions;
create policy transactions_select_own on public.transactions
  for select using (auth.uid() = user_id);
drop policy if exists transactions_insert_own on public.transactions;
create policy transactions_insert_own on public.transactions
  for insert with check (auth.uid() = user_id);
drop policy if exists transactions_update_own on public.transactions;
create policy transactions_update_own on public.transactions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists transactions_delete_own on public.transactions;
create policy transactions_delete_own on public.transactions
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- split_entries
-- ─────────────────────────────────────────────────────────────
alter table public.split_entries enable row level security;
drop policy if exists split_entries_select_own on public.split_entries;
create policy split_entries_select_own on public.split_entries
  for select using (auth.uid() = user_id);
drop policy if exists split_entries_insert_own on public.split_entries;
create policy split_entries_insert_own on public.split_entries
  for insert with check (auth.uid() = user_id);
drop policy if exists split_entries_update_own on public.split_entries;
create policy split_entries_update_own on public.split_entries
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists split_entries_delete_own on public.split_entries;
create policy split_entries_delete_own on public.split_entries
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- budgets
-- ─────────────────────────────────────────────────────────────
alter table public.budgets enable row level security;
drop policy if exists budgets_select_own on public.budgets;
create policy budgets_select_own on public.budgets
  for select using (auth.uid() = user_id);
drop policy if exists budgets_insert_own on public.budgets;
create policy budgets_insert_own on public.budgets
  for insert with check (auth.uid() = user_id);
drop policy if exists budgets_update_own on public.budgets;
create policy budgets_update_own on public.budgets
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists budgets_delete_own on public.budgets;
create policy budgets_delete_own on public.budgets
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- recurring_transactions
-- ─────────────────────────────────────────────────────────────
alter table public.recurring_transactions enable row level security;
drop policy if exists recurring_transactions_select_own on public.recurring_transactions;
create policy recurring_transactions_select_own on public.recurring_transactions
  for select using (auth.uid() = user_id);
drop policy if exists recurring_transactions_insert_own on public.recurring_transactions;
create policy recurring_transactions_insert_own on public.recurring_transactions
  for insert with check (auth.uid() = user_id);
drop policy if exists recurring_transactions_update_own on public.recurring_transactions;
create policy recurring_transactions_update_own on public.recurring_transactions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists recurring_transactions_delete_own on public.recurring_transactions;
create policy recurring_transactions_delete_own on public.recurring_transactions
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- goals
-- ─────────────────────────────────────────────────────────────
alter table public.goals enable row level security;
drop policy if exists goals_select_own on public.goals;
create policy goals_select_own on public.goals
  for select using (auth.uid() = user_id);
drop policy if exists goals_insert_own on public.goals;
create policy goals_insert_own on public.goals
  for insert with check (auth.uid() = user_id);
drop policy if exists goals_update_own on public.goals;
create policy goals_update_own on public.goals
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists goals_delete_own on public.goals;
create policy goals_delete_own on public.goals
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- portfolio_holdings
-- ─────────────────────────────────────────────────────────────
alter table public.portfolio_holdings enable row level security;
drop policy if exists portfolio_holdings_select_own on public.portfolio_holdings;
create policy portfolio_holdings_select_own on public.portfolio_holdings
  for select using (auth.uid() = user_id);
drop policy if exists portfolio_holdings_insert_own on public.portfolio_holdings;
create policy portfolio_holdings_insert_own on public.portfolio_holdings
  for insert with check (auth.uid() = user_id);
drop policy if exists portfolio_holdings_update_own on public.portfolio_holdings;
create policy portfolio_holdings_update_own on public.portfolio_holdings
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists portfolio_holdings_delete_own on public.portfolio_holdings;
create policy portfolio_holdings_delete_own on public.portfolio_holdings
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- portfolio_snapshots
-- ─────────────────────────────────────────────────────────────
alter table public.portfolio_snapshots enable row level security;
drop policy if exists portfolio_snapshots_select_own on public.portfolio_snapshots;
create policy portfolio_snapshots_select_own on public.portfolio_snapshots
  for select using (auth.uid() = user_id);
drop policy if exists portfolio_snapshots_insert_own on public.portfolio_snapshots;
create policy portfolio_snapshots_insert_own on public.portfolio_snapshots
  for insert with check (auth.uid() = user_id);
drop policy if exists portfolio_snapshots_update_own on public.portfolio_snapshots;
create policy portfolio_snapshots_update_own on public.portfolio_snapshots
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists portfolio_snapshots_delete_own on public.portfolio_snapshots;
create policy portfolio_snapshots_delete_own on public.portfolio_snapshots
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- watchlist
-- ─────────────────────────────────────────────────────────────
alter table public.watchlist enable row level security;
drop policy if exists watchlist_select_own on public.watchlist;
create policy watchlist_select_own on public.watchlist
  for select using (auth.uid() = user_id);
drop policy if exists watchlist_insert_own on public.watchlist;
create policy watchlist_insert_own on public.watchlist
  for insert with check (auth.uid() = user_id);
drop policy if exists watchlist_update_own on public.watchlist;
create policy watchlist_update_own on public.watchlist
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists watchlist_delete_own on public.watchlist;
create policy watchlist_delete_own on public.watchlist
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- price_alerts
-- ─────────────────────────────────────────────────────────────
alter table public.price_alerts enable row level security;
drop policy if exists price_alerts_select_own on public.price_alerts;
create policy price_alerts_select_own on public.price_alerts
  for select using (auth.uid() = user_id);
drop policy if exists price_alerts_insert_own on public.price_alerts;
create policy price_alerts_insert_own on public.price_alerts
  for insert with check (auth.uid() = user_id);
drop policy if exists price_alerts_update_own on public.price_alerts;
create policy price_alerts_update_own on public.price_alerts
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists price_alerts_delete_own on public.price_alerts;
create policy price_alerts_delete_own on public.price_alerts
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- paper_trades
-- ─────────────────────────────────────────────────────────────
alter table public.paper_trades enable row level security;
drop policy if exists paper_trades_select_own on public.paper_trades;
create policy paper_trades_select_own on public.paper_trades
  for select using (auth.uid() = user_id);
drop policy if exists paper_trades_insert_own on public.paper_trades;
create policy paper_trades_insert_own on public.paper_trades
  for insert with check (auth.uid() = user_id);
drop policy if exists paper_trades_update_own on public.paper_trades;
create policy paper_trades_update_own on public.paper_trades
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists paper_trades_delete_own on public.paper_trades;
create policy paper_trades_delete_own on public.paper_trades
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- strategies
-- ─────────────────────────────────────────────────────────────
alter table public.strategies enable row level security;
drop policy if exists strategies_select_own on public.strategies;
create policy strategies_select_own on public.strategies
  for select using (auth.uid() = user_id);
drop policy if exists strategies_insert_own on public.strategies;
create policy strategies_insert_own on public.strategies
  for insert with check (auth.uid() = user_id);
drop policy if exists strategies_update_own on public.strategies;
create policy strategies_update_own on public.strategies
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists strategies_delete_own on public.strategies;
create policy strategies_delete_own on public.strategies
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- tax_records
-- ─────────────────────────────────────────────────────────────
alter table public.tax_records enable row level security;
drop policy if exists tax_records_select_own on public.tax_records;
create policy tax_records_select_own on public.tax_records
  for select using (auth.uid() = user_id);
drop policy if exists tax_records_insert_own on public.tax_records;
create policy tax_records_insert_own on public.tax_records
  for insert with check (auth.uid() = user_id);
drop policy if exists tax_records_update_own on public.tax_records;
create policy tax_records_update_own on public.tax_records
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists tax_records_delete_own on public.tax_records;
create policy tax_records_delete_own on public.tax_records
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- itr_documents
-- ─────────────────────────────────────────────────────────────
alter table public.itr_documents enable row level security;
drop policy if exists itr_documents_select_own on public.itr_documents;
create policy itr_documents_select_own on public.itr_documents
  for select using (auth.uid() = user_id);
drop policy if exists itr_documents_insert_own on public.itr_documents;
create policy itr_documents_insert_own on public.itr_documents
  for insert with check (auth.uid() = user_id);
drop policy if exists itr_documents_update_own on public.itr_documents;
create policy itr_documents_update_own on public.itr_documents
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists itr_documents_delete_own on public.itr_documents;
create policy itr_documents_delete_own on public.itr_documents
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- invoices
-- ─────────────────────────────────────────────────────────────
alter table public.invoices enable row level security;
drop policy if exists invoices_select_own on public.invoices;
create policy invoices_select_own on public.invoices
  for select using (auth.uid() = user_id);
drop policy if exists invoices_insert_own on public.invoices;
create policy invoices_insert_own on public.invoices
  for insert with check (auth.uid() = user_id);
drop policy if exists invoices_update_own on public.invoices;
create policy invoices_update_own on public.invoices
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists invoices_delete_own on public.invoices;
create policy invoices_delete_own on public.invoices
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- chat_messages (includes DELETE policy)
-- ─────────────────────────────────────────────────────────────
alter table public.chat_messages enable row level security;
drop policy if exists chat_messages_select_own on public.chat_messages;
create policy chat_messages_select_own on public.chat_messages
  for select using (auth.uid() = user_id);
drop policy if exists chat_messages_insert_own on public.chat_messages;
create policy chat_messages_insert_own on public.chat_messages
  for insert with check (auth.uid() = user_id);
drop policy if exists chat_messages_update_own on public.chat_messages;
create policy chat_messages_update_own on public.chat_messages
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists chat_messages_delete_own on public.chat_messages;
create policy chat_messages_delete_own on public.chat_messages
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- courses (includes UPDATE policy)
-- ─────────────────────────────────────────────────────────────
alter table public.courses enable row level security;
drop policy if exists courses_select_own on public.courses;
create policy courses_select_own on public.courses
  for select using (auth.uid() = user_id);
drop policy if exists courses_insert_own on public.courses;
create policy courses_insert_own on public.courses
  for insert with check (auth.uid() = user_id);
drop policy if exists courses_update_own on public.courses;
create policy courses_update_own on public.courses
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists courses_delete_own on public.courses;
create policy courses_delete_own on public.courses
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- challenges
-- ─────────────────────────────────────────────────────────────
alter table public.challenges enable row level security;
drop policy if exists challenges_select_own on public.challenges;
create policy challenges_select_own on public.challenges
  for select using (auth.uid() = user_id);
drop policy if exists challenges_insert_own on public.challenges;
create policy challenges_insert_own on public.challenges
  for insert with check (auth.uid() = user_id);
drop policy if exists challenges_update_own on public.challenges;
create policy challenges_update_own on public.challenges
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists challenges_delete_own on public.challenges;
create policy challenges_delete_own on public.challenges
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- notifications
-- ─────────────────────────────────────────────────────────────
alter table public.notifications enable row level security;
drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select using (auth.uid() = user_id);
drop policy if exists notifications_insert_own on public.notifications;
create policy notifications_insert_own on public.notifications
  for insert with check (auth.uid() = user_id);
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists notifications_delete_own on public.notifications;
create policy notifications_delete_own on public.notifications
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- ai_usage_log
-- ─────────────────────────────────────────────────────────────
alter table public.ai_usage_log enable row level security;
drop policy if exists ai_usage_log_select_own on public.ai_usage_log;
create policy ai_usage_log_select_own on public.ai_usage_log
  for select using (auth.uid() = user_id);
drop policy if exists ai_usage_log_insert_own on public.ai_usage_log;
create policy ai_usage_log_insert_own on public.ai_usage_log
  for insert with check (auth.uid() = user_id);
drop policy if exists ai_usage_log_update_own on public.ai_usage_log;
create policy ai_usage_log_update_own on public.ai_usage_log
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists ai_usage_log_delete_own on public.ai_usage_log;
create policy ai_usage_log_delete_own on public.ai_usage_log
  for delete using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- Shared non-PII tables: RLS on, no client policies, server role only
-- ─────────────────────────────────────────────────────────────
alter table public.market_cache enable row level security;
revoke all on table public.market_cache from public;

alter table public.securities_catalog enable row level security;
revoke all on table public.securities_catalog from public;

alter table public.schema_migrations enable row level security;
revoke all on table public.schema_migrations from public;
