import { Pool } from '@neondatabase/serverless';
import { describe, expect, it } from 'vitest';

const databaseUrl = process.env.DATABASE_URL;
const requireDb = process.env.CI_REQUIRE_DB === '1';

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const maybeDescribe = databaseUrl || requireDb ? describe : describe.skip;

maybeDescribe('Live Postgres RLS cross-tenant isolation', () => {
  it('enforces auth.uid() isolation under non-superuser role across user tables', async () => {
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is required when CI_REQUIRE_DB=1');
    }
    const pool = new Pool({ connectionString: databaseUrl });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `insert into neon_auth."user" (id, email, name)
         values ($1, 'rls-a@example.com', 'User A'),
                ($2, 'rls-b@example.com', 'User B')
         on conflict (id) do nothing`,
        [USER_A, USER_B]
      );

      // Seed rows owned by User A under admin role
      await client.query(
        `insert into public.bank_accounts (user_id, name, institution, account_type, balance)
         values ($1, 'A Savings', 'HDFC', 'savings', 50000)`,
        [USER_A]
      );
      await client.query(
        `insert into public.idempotency_keys (user_id, endpoint, idempotency_key, request_hash, status)
         values ($1, 'transactions:POST', 'rls-key-user-a-01', repeat('a', 64), 'completed')`,
        [USER_A]
      );
      await client.query(
        `insert into public.rate_limit_buckets (bucket_key, window_start, hit_count, expires_at)
         values ('pub:test:hash', now(), 1, now() + interval '1 hour')
         on conflict do nothing`
      );

      // Switch to NOBYPASSRLS role acting as User B
      await client.query('SET LOCAL ROLE rupeewise_rls_tester');
      await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [USER_B]);

      const accounts = await client.query('select * from public.bank_accounts');
      expect(accounts.rows).toHaveLength(0);

      const idem = await client.query('select * from public.idempotency_keys');
      expect(idem.rows).toHaveLength(0);

      // rate_limit_buckets is server-only deny-all
      const rl = await client.query('select * from public.rate_limit_buckets');
      expect(rl.rows).toHaveLength(0);

      // Switch to User A — must see own rows
      await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [USER_A]);
      const accountsA = await client.query('select * from public.bank_accounts');
      expect(accountsA.rows).toHaveLength(1);
      const idemA = await client.query('select * from public.idempotency_keys');
      expect(idemA.rows).toHaveLength(1);

      await client.query('ROLLBACK');
    } finally {
      client.release();
      await pool.end();
    }
  });
});
