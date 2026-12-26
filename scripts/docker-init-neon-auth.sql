-- Local dev & CI shim for Neon Auth schema referenced by RupeeWise migrations & RLS policies.
create schema if not exists neon_auth;

create table if not exists neon_auth."user" (
  id uuid primary key,
  email text unique not null,
  name text,
  image text,
  created_at timestamptz not null default now()
);

create schema if not exists auth;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
