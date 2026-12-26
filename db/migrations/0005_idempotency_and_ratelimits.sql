-- RupeeWise v2.5 — 0005_idempotency_and_ratelimits.sql
-- Atomic financial write idempotency & shared DB-backed rate limit buckets.

create table if not exists public.idempotency_keys (
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  endpoint text not null,
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 128),
  request_hash text not null,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed')),
  response_status integer,
  response_body jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  primary key (user_id, endpoint, idempotency_key)
);

create index if not exists idx_idempotency_keys_expires
  on public.idempotency_keys(expires_at);

-- Shared fixed-window bucket counter for both per-user DB writes and public IP market limits.
create table if not exists public.rate_limit_buckets (
  bucket_key text not null,
  window_start timestamptz not null,
  hit_count integer not null default 1 check (hit_count >= 0),
  expires_at timestamptz not null,
  primary key (bucket_key, window_start)
);

create index if not exists idx_rate_limit_buckets_expires
  on public.rate_limit_buckets(expires_at);

-- RLS: user-owned read/write on idempotency_keys; server-only deny-all on rate_limit_buckets.
alter table public.idempotency_keys enable row level security;
drop policy if exists idempotency_keys_select_own on public.idempotency_keys;
create policy idempotency_keys_select_own on public.idempotency_keys
  for select using (auth.uid() = user_id);
drop policy if exists idempotency_keys_insert_own on public.idempotency_keys;
create policy idempotency_keys_insert_own on public.idempotency_keys
  for insert with check (auth.uid() = user_id);
drop policy if exists idempotency_keys_update_own on public.idempotency_keys;
create policy idempotency_keys_update_own on public.idempotency_keys
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists idempotency_keys_delete_own on public.idempotency_keys;
create policy idempotency_keys_delete_own on public.idempotency_keys
  for delete using (auth.uid() = user_id);

alter table public.rate_limit_buckets enable row level security;
-- Zero user policies on rate_limit_buckets => deny-all for non-owner roles.
