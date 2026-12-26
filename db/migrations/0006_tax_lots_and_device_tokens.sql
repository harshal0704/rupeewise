-- RupeeWise v2.5 — 0006_tax_lots_and_device_tokens.sql
-- FIFO tax lots, native push tokens (deferred remote push ready), and MF top-10 holdings cache.

create table if not exists public.trade_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  symbol text not null,
  isin text,
  asset_class text not null default 'listed_equity'
    check (asset_class in ('listed_equity', 'equity_mf', 'debt_mf', 'gold', 'other')),
  trade_date date not null,
  side text not null check (side in ('buy', 'sell')),
  quantity numeric(18, 4) not null check (quantity > 0),
  price numeric(18, 4) not null check (price > 0),
  fees numeric(14, 2) not null default 0 check (fees >= 0),
  broker text,
  external_hash text,
  created_at timestamptz not null default now(),
  unique (user_id, external_hash)
);

create index if not exists idx_trade_lots_user_date
  on public.trade_lots(user_id, symbol, trade_date);

create table if not exists public.device_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  platform text not null check (platform in ('android', 'ios', 'web')),
  token text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, token)
);

-- Non-PII public/curated MF top-10 constituent disclosures for Overlap X-Ray.
create table if not exists public.mf_top_holdings_cache (
  scheme_code text primary key,
  scheme_name text not null,
  ter_pct numeric(6, 3),
  as_of_month text not null,
  top_holdings jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.trade_lots enable row level security;
drop policy if exists trade_lots_select_own on public.trade_lots;
create policy trade_lots_select_own on public.trade_lots for select using (auth.uid() = user_id);
drop policy if exists trade_lots_insert_own on public.trade_lots;
create policy trade_lots_insert_own on public.trade_lots for insert with check (auth.uid() = user_id);
drop policy if exists trade_lots_update_own on public.trade_lots;
create policy trade_lots_update_own on public.trade_lots for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists trade_lots_delete_own on public.trade_lots;
create policy trade_lots_delete_own on public.trade_lots for delete using (auth.uid() = user_id);

alter table public.device_push_tokens enable row level security;
drop policy if exists device_push_tokens_select_own on public.device_push_tokens;
create policy device_push_tokens_select_own on public.device_push_tokens for select using (auth.uid() = user_id);
drop policy if exists device_push_tokens_insert_own on public.device_push_tokens;
create policy device_push_tokens_insert_own on public.device_push_tokens for insert with check (auth.uid() = user_id);
drop policy if exists device_push_tokens_update_own on public.device_push_tokens;
create policy device_push_tokens_update_own on public.device_push_tokens for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists device_push_tokens_delete_own on public.device_push_tokens;
create policy device_push_tokens_delete_own on public.device_push_tokens for delete using (auth.uid() = user_id);

alter table public.mf_top_holdings_cache enable row level security;
-- Server-only cache table: no non-owner user write policies.
drop policy if exists mf_top_holdings_cache_read on public.mf_top_holdings_cache;
create policy mf_top_holdings_cache_read on public.mf_top_holdings_cache for select using (true);
