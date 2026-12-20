-- RupeeWise v2 — 0002_v2_features.sql
-- Tax records, documents, chat threads, academy, challenges, notifications,
-- shared market cache/catalog, AI rate limits, and the migration ledger.

create extension if not exists pg_trgm;

-- ─────────────────────────────────────────────────────────────
-- Tax
-- ─────────────────────────────────────────────────────────────
create table if not exists public.tax_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  financial_year text not null,
  income jsonb not null default '{}'::jsonb,
  deductions jsonb not null default '{}'::jsonb,
  regime_override text check (regime_override in ('Old', 'New')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, financial_year)
);

create table if not exists public.itr_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  assessment_year text not null,
  financial_year text,
  file_url text,
  blob_key text,
  file_name text not null,
  file_size integer check (file_size is null or file_size >= 0),
  file_type text,
  filing_status text not null default 'Processing'
    check (filing_status in ('Filed', 'Pending', 'Processing', 'Error')),
  extracted_data jsonb not null default '{}'::jsonb,
  ai_summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  file_url text,
  blob_key text,
  file_name text not null,
  file_type text,
  vendor_name text,
  invoice_number text,
  invoice_date date,
  due_date date,
  subtotal numeric(12, 2),
  tax_amount numeric(12, 2),
  total_amount numeric(12, 2),
  currency text not null default 'INR',
  gst_number text,
  line_items jsonb not null default '[]'::jsonb,
  category text,
  expense_type text not null default 'Business'
    check (expense_type in ('Business', 'Personal', 'Mixed')),
  status text not null default 'Draft'
    check (status in ('Draft', 'Approved', 'Rejected', 'Booked')),
  journal_entry text,
  anomaly_flag boolean not null default false,
  anomaly_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- AI Coach chat (threaded) & Academy courses
-- ─────────────────────────────────────────────────────────────
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  session_id uuid not null default gen_random_uuid(),
  role text not null check (role in ('user', 'model', 'assistant')),
  text text not null,
  timestamp timestamptz not null default now()
);

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  title text not null,
  description text,
  category text,
  icon text,
  color text,
  bg text,
  lessons jsonb not null default '[]'::jsonb,
  content jsonb,
  progress integer not null default 0 check (progress between 0 and 100),
  is_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, title)
);

-- ─────────────────────────────────────────────────────────────
-- Habit streaks / challenges & notifications
-- ─────────────────────────────────────────────────────────────
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  slug text not null,
  title text not null,
  target_value numeric(14, 2) not null check (target_value > 0),
  progress_value numeric(14, 2) not null default 0 check (progress_value >= 0),
  status text not null default 'active'
    check (status in ('active', 'completed', 'abandoned')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slug)
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  title text not null,
  message text not null,
  type text not null default 'info'
    check (type in ('info', 'success', 'warning', 'error', 'price_alert', 'tax')),
  action_url text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Shared non-PII cache & securities catalog (server-only)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.market_cache (
  cache_key text primary key,
  payload jsonb not null,
  source text,
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table if not exists public.securities_catalog (
  symbol text not null,
  exchange text not null check (exchange in ('NSE', 'BSE', 'US', 'AMFI')),
  name text not null,
  asset_type text not null default 'stock'
    check (asset_type in ('stock', 'etf', 'mf', 'index', 'crypto')),
  sector text,
  scheme_code text,
  primary key (exchange, symbol)
);

-- ─────────────────────────────────────────────────────────────
-- AI usage ledger (per-user rate limiting)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.ai_usage_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  endpoint text not null,
  provider text,
  model text,
  tokens_est integer not null default 0,
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Migration ledger (also created by db/migrate.ts)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.schema_migrations (
  filename text primary key,
  checksum text,
  applied_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Indexes
-- ─────────────────────────────────────────────────────────────
create index if not exists idx_tax_records_user_id on public.tax_records(user_id);
create index if not exists idx_itr_documents_user_ay on public.itr_documents(user_id, assessment_year);
create index if not exists idx_invoices_user_status on public.invoices(user_id, status);
create index if not exists idx_chat_messages_user_session on public.chat_messages(user_id, session_id, timestamp);
create index if not exists idx_courses_user_id on public.courses(user_id);
create index if not exists idx_challenges_user_status on public.challenges(user_id, status);
create index if not exists idx_notifications_user_created on public.notifications(user_id, created_at desc);
create index if not exists idx_notifications_user_unread on public.notifications(user_id) where is_read = false;
create index if not exists idx_market_cache_expires on public.market_cache(expires_at);
create index if not exists idx_securities_catalog_name_trgm
  on public.securities_catalog using gin (name gin_trgm_ops);
create index if not exists idx_securities_catalog_symbol_trgm
  on public.securities_catalog using gin (symbol gin_trgm_ops);
create index if not exists idx_securities_catalog_scheme_code on public.securities_catalog(scheme_code);
create index if not exists idx_ai_usage_user_endpoint_created
  on public.ai_usage_log(user_id, endpoint, created_at desc);
