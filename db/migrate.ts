import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from '@neondatabase/serverless';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(__dirname, 'migrations');

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function isMissingDatabaseUrl(err: unknown): boolean {
  return err instanceof Error && /DATABASE_URL|connection string/i.test(err.message);
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  const files = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();

  if (files.length === 0) {
    throw new Error(`No migration files found in ${migrationsDir}`);
  }

  if (!databaseUrl) {
    // Static audit path: still fail clearly if someone runs against no DB,
    // but make the reason and discovered migrations visible.
    throw new Error(
      `DATABASE_URL is not set. Found ${files.length} migration(s): ${files.join(', ')}`
    );
  }

  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  try {
    await client.query(`
      create table if not exists public.schema_migrations (
        filename text primary key,
        checksum text,
        applied_at timestamptz not null default now()
      )
    `);

    for (const filename of files) {
      const filePath = path.join(migrationsDir, filename);
      const sqlText = await readFile(filePath, 'utf8');
      const checksum = sha256(sqlText);

      const { rows } = await client.query<{ checksum: string | null }>(
        'select checksum from public.schema_migrations where filename = $1',
        [filename]
      );

      if (rows.length > 0) {
        if (rows[0].checksum && rows[0].checksum !== checksum) {
          throw new Error(
            `Migration ${filename} was modified after being applied (checksum mismatch).`
          );
        }
        console.log(`skip ${filename} (already applied)`);
        continue;
      }

      console.log(`apply ${filename}`);
      await client.query('BEGIN');
      try {
        await client.query(sqlText);
        await client.query(
          'insert into public.schema_migrations (filename, checksum) values ($1, $2)',
          [filename, checksum]
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw Object.assign(new Error(`Migration ${filename} failed: ${(err as Error).message}`), {
          cause: err,
        });
      }
    }

    console.log('migrations complete');
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err: unknown) => {
  if (isMissingDatabaseUrl(err)) {
    console.error((err as Error).message);
    process.exitCode = 1;
    return;
  }
  console.error(err);
  process.exitCode = 1;
});
