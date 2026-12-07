import { drizzle as drizzleNeon } from 'drizzle-orm/neon-serverless';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { Pool as NeonPool } from '@neondatabase/serverless';
import pg from 'pg';
import { pgSchema, type TallyoPgDb } from '@tallyo/db';

let overrideDb: TallyoPgDb | null = null;
let cachedDb: TallyoPgDb | null = null;

/** Inject an in-process PGlite Drizzle DB instance for integration tests. */
export function setServerDbForTests(db: TallyoPgDb | null): void {
  overrideDb = db;
}

/** Return the server Postgres Drizzle database handle (Neon serverless or standard pg). */
export function getServerDb(): TallyoPgDb {
  if (overrideDb) return overrideDb;
  if (cachedDb) return cachedDb;

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL environment variable is required');
  }

  if (url.includes('neon.tech')) {
    const pool = new NeonPool({ connectionString: url });
    cachedDb = drizzleNeon(pool, { schema: pgSchema }) as unknown as TallyoPgDb;
  } else {
    const pool = new pg.Pool({ connectionString: url });
    cachedDb = drizzlePg(pool, { schema: pgSchema }) as unknown as TallyoPgDb;
  }

  return cachedDb;
}
