-- RupeeWise v2 — 0001_init.sql
-- Core user-owned tables. All primary keys are uuid; all user_id columns
-- cascade from Neon Auth's neon_auth."user"(id).

-- ─────────────────────────────────────────────────────────────
-- Profiles & preferences (1:1 with auth user)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references neon_auth."user"(id) on delete cascade,
  full_name text,
  avatar_url text,
  job_title text,
  dream text,
  primary_goal text not null default 'wealth'
    check (primary_goal in ('wealth', 'retirement', 'tax', 'home', 'emergency')),
  experience_level text not null default 'beginner'
    check (experience_level in ('beginner', 'intermediate', 'pro')),
  income_type text not null default 'salaried'
    check (income_type in ('salaried', 'freelance', 'business', 'student')),
  monthly_income numeric(14, 2) not null default 0 check (monthly_income >= 0),
  default_fy text not null default '2026-27'
    check (default_fy in ('2024-25', '2025-26', '2026-27')),
  default_regime text not null default 'auto'
    check (default_regime in ('auto', 'Old', 'New')),
  onboarding_completed boolean not null default false,
  is_sample_seeded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_preferences (
  user_id uuid primary key references neon_auth."user"(id) on delete cascade,
  theme text not null default 'obsidian'
    check (theme in ('obsidian', 'midnight', 'aurora', 'porcelain', 'alabaster')),
  display_mode text not null default 'dark'
    check (display_mode in ('dark', 'light', 'system')),
  currency text not null default 'INR' check (currency in ('INR', 'USD')),
  language text not null default 'en',
  preferred_exchange text not null default 'NSE'
    check (preferred_exchange in ('NSE', 'BSE', 'US')),
  refresh_interval_sec integer not null default 60 check (refresh_interval_sec > 0),
  price_alerts_enabled boolean not null default true,
  daily_summary_enabled boolean not null default false,
  privacy_mode boolean not null default false,
  animations_enabled boolean not null default true,
  haptics_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Accounts & liabilities
-- ─────────────────────────────────────────────────────────────
create table if not exists public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  name text not null,
  institution text not null default 'Manual',
  account_type text not null default 'savings'
    check (account_type in ('savings', 'current', 'credit_card', 'cash', 'fd', 'epf', 'ppf')),
  balance numeric(14, 2) not null default 0,
  is_sample boolean not null default false,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  name text not null,
  loan_type text not null default 'personal'
    check (loan_type in ('home', 'car', 'personal', 'education', 'credit_card')),
  principal numeric(14, 2) not null default 0 check (principal >= 0),
  outstanding numeric(14, 2) not null default 0 check (outstanding >= 0),
  interest_rate_pct numeric(5, 2) not null default 0 check (interest_rate_pct >= 0),
  emi numeric(12, 2) not null default 0 check (emi >= 0),
  remaining_months integer not null default 0 check (remaining_months >= 0),
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Transactions, splits, budgets, recurring items
-- ─────────────────────────────────────────────────────────────
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  account_id uuid references public.bank_accounts(id) on delete set null,
  date date not null,
  merchant text not null,
  amount numeric(12, 2) not null check (amount > 0),
  category text not null default 'Other',
  type text not null check (type in ('debit', 'credit')),
  payment_method text not null default 'UPI'
    check (payment_method in ('UPI', 'Card', 'Cash', 'NetBanking', 'Other')),
  notes text,
  is_recurring boolean not null default false,
  is_sample boolean not null default false,
  external_hash text,
  created_at timestamptz not null default now()
);

create table if not exists public.split_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  person_name text not null,
  amount numeric(12, 2) not null check (amount > 0),
  direction text not null check (direction in ('owed_to_me', 'i_owe')),
  settled boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  category text not null,
  monthly_limit numeric(12, 2) not null check (monthly_limit > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, category)
);

create table if not exists public.recurring_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  merchant text not null,
  amount numeric(12, 2) not null check (amount > 0),
  category text not null default 'Other',
  type text not null default 'debit' check (type in ('debit', 'credit')),
  frequency text not null default 'monthly'
    check (frequency in ('weekly', 'monthly', 'quarterly', 'yearly')),
  next_due_date date not null,
  kind text not null default 'bill'
    check (kind in ('sip', 'emi', 'bill', 'subscription', 'salary')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Goals / pots
-- ─────────────────────────────────────────────────────────────
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  name text not null,
  target_amount numeric(12, 2) not null check (target_amount > 0),
  current_amount numeric(12, 2) not null default 0 check (current_amount >= 0),
  deadline date,
  category text not null default 'General',
  color text,
  icon text not null default 'Target',
  monthly_contribution numeric(12, 2) not null default 0 check (monthly_contribution >= 0),
  expected_return_pct numeric(5, 2) not null default 10,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Portfolio, watchlist, alerts, paper trades, strategies
-- ─────────────────────────────────────────────────────────────
create table if not exists public.portfolio_holdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  symbol text not null,
  name text,
  quantity numeric(12, 4) not null check (quantity > 0),
  avg_price numeric(12, 2) not null check (avg_price >= 0),
  type text not null default 'stock'
    check (type in ('stock', 'mutual_fund', 'etf', 'crypto', 'gold', 'bond', 'other')),
  exchange text not null default 'NSE'
    check (exchange in ('NSE', 'BSE', 'US', 'AMFI')),
  scheme_code text,
  sector text,
  isin text,
  acquired_at date,
  target_allocation_pct numeric(5, 2) check (target_allocation_pct between 0 and 100),
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, symbol, exchange)
);

create table if not exists public.portfolio_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  total_value numeric(14, 2) not null default 0,
  total_invested numeric(14, 2) not null default 0,
  cash_balance numeric(14, 2) not null default 0,
  liabilities numeric(14, 2) not null default 0,
  net_worth numeric(14, 2) not null default 0,
  day_change numeric(14, 2) not null default 0,
  day_change_percent numeric(8, 2) not null default 0,
  snapshot_date date not null,
  created_at timestamptz not null default now(),
  unique (user_id, snapshot_date)
);

create table if not exists public.watchlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  symbol text not null,
  exchange text not null default 'NSE'
    check (exchange in ('NSE', 'BSE', 'US', 'AMFI')),
  name text,
  asset_type text not null default 'stock'
    check (asset_type in ('stock', 'etf', 'mf', 'index', 'crypto')),
  created_at timestamptz not null default now(),
  unique (user_id, symbol, exchange)
);

create table if not exists public.price_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  symbol text not null,
  exchange text not null default 'NSE'
    check (exchange in ('NSE', 'BSE', 'US', 'AMFI')),
  condition text not null default 'above'
    check (condition in ('above', 'below', 'percent_change', 'crosses')),
  threshold numeric(14, 2) not null,
  notes text,
  is_active boolean not null default true,
  is_triggered boolean not null default false,
  triggered_at timestamptz,
  notification_sent boolean not null default false,
  last_checked_price numeric(14, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.paper_trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  symbol text not null,
  exchange text not null default 'NSE' check (exchange in ('NSE', 'BSE', 'US')),
  entry_price numeric(14, 2) not null,
  quantity numeric(14, 4) not null,
  entry_date timestamptz not null default now(),
  exit_price numeric(14, 2),
  exit_date timestamptz,
  stop_loss numeric(14, 2),
  target_price numeric(14, 2),
  position_type text not null default 'long' check (position_type in ('long', 'short')),
  option_type text check (option_type in ('call', 'put')),
  strike_price numeric(14, 2),
  premium numeric(14, 2),
  fees numeric(10, 2) not null default 0 check (fees >= 0),
  strategy_tag text,
  status text not null default 'open' check (status in ('open', 'closed', 'cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.strategies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  name text not null,
  description text,
  rules jsonb not null default '{}'::jsonb,
  is_active boolean not null default false,
  backtest_results jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Indexes
-- ─────────────────────────────────────────────────────────────
create index if not exists idx_bank_accounts_user_id on public.bank_accounts(user_id);
create index if not exists idx_loans_user_id on public.loans(user_id);
create index if not exists idx_transactions_user_date on public.transactions(user_id, date desc);
create index if not exists idx_transactions_account_id on public.transactions(account_id);
create unique index if not exists idx_transactions_user_external_hash
  on public.transactions(user_id, external_hash)
  where external_hash is not null;
create index if not exists idx_split_entries_user_id on public.split_entries(user_id);
create index if not exists idx_split_entries_transaction_id on public.split_entries(transaction_id);
create index if not exists idx_budgets_user_id on public.budgets(user_id);
create index if not exists idx_recurring_user_due on public.recurring_transactions(user_id, next_due_date);
create index if not exists idx_goals_user_id on public.goals(user_id);
create index if not exists idx_holdings_user_id on public.portfolio_holdings(user_id);
create index if not exists idx_snapshots_user_date on public.portfolio_snapshots(user_id, snapshot_date desc);
create index if not exists idx_watchlist_user_id on public.watchlist(user_id);
create index if not exists idx_price_alerts_user_active on public.price_alerts(user_id) where is_active = true;
create index if not exists idx_paper_trades_user_date on public.paper_trades(user_id, entry_date desc);
create index if not exists idx_strategies_user_id on public.strategies(user_id);
