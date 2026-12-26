-- RupeeWise v2.5 — 0007_replay_sessions.sql
-- Historical Volatility Paper-Replay Arena sessions (strict user RLS).

create table if not exists public.replay_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references neon_auth."user"(id) on delete cascade,
  regime_id text not null,
  symbol text not null,
  blind_mode boolean not null default false,
  starting_capital numeric(14, 2) not null default 1000000 check (starting_capital > 0),
  ending_capital numeric(14, 2) not null,
  max_drawdown_pct numeric(8, 2) not null default 0,
  expectancy numeric(14, 2) not null default 0,
  discipline_grade text not null check (discipline_grade in ('A', 'B', 'C', 'D')),
  fills jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_replay_sessions_user
  on public.replay_sessions(user_id, created_at desc);

alter table public.replay_sessions enable row level security;
drop policy if exists replay_sessions_select_own on public.replay_sessions;
create policy replay_sessions_select_own on public.replay_sessions for select using (auth.uid() = user_id);
drop policy if exists replay_sessions_insert_own on public.replay_sessions;
create policy replay_sessions_insert_own on public.replay_sessions for insert with check (auth.uid() = user_id);
drop policy if exists replay_sessions_delete_own on public.replay_sessions;
create policy replay_sessions_delete_own on public.replay_sessions for delete using (auth.uid() = user_id);
