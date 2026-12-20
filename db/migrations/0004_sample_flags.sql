-- RupeeWise v2 — 0004_sample_flags.sql
-- Track sample rows for tables that participate in opt-in Sample Data seeding
-- so DELETE /api/sample-data removes only seeded rows and never user data.
alter table public.budgets
  add column if not exists is_sample boolean not null default false;

alter table public.recurring_transactions
  add column if not exists is_sample boolean not null default false;

alter table public.tax_records
  add column if not exists is_sample boolean not null default false;
