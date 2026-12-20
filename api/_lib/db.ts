import { neon, type NeonQueryFunction } from '@neondatabase/serverless';

let cachedDb: NeonQueryFunction<false, false> | null = null;

/**
 * Lazily create a Neon serverless query function from the server-only
 * DATABASE_URL. Never import this module from browser code.
 */
export function getDb(): NeonQueryFunction<false, false> {
  if (cachedDb) return cachedDb;
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error('DATABASE_URL is not configured');
  }
  cachedDb = neon(url);
  return cachedDb;
}

/** Test helper to clear the singleton between environment changes. */
export function resetDbForTests(): void {
  cachedDb = null;
}
