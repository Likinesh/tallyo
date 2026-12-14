import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

function loadLocalEnvIfNeeded(): void {
  if (process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL) return;
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(process.cwd(), '.env.local'),
    resolve(here, '../../../../.env.local'),
  ];
  for (const envPath of candidates) {
    if (existsSync(envPath)) {
      process.loadEnvFile(envPath);
      return;
    }
  }
}

/** Apply Postgres migrations to DATABASE_URL_UNPOOLED (Neon direct connection). */
export async function runPgMigrationCli(): Promise<void> {
  loadLocalEnvIfNeeded();
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL_UNPOOLED or DATABASE_URL must be set to run db:migrate');
  }
  const { PG_MIGRATION_0001_SQL } = (await import(
    new URL('./migrations/0001_initial.ts', import.meta.url).href
  )) as { PG_MIGRATION_0001_SQL: string };
  const { PG_MIGRATION_0002_SQL } = (await import(
    new URL('./migrations/0002_phase1_foundation.ts', import.meta.url).href
  )) as { PG_MIGRATION_0002_SQL: string };
  const { PG_MIGRATION_0003_SQL } = (await import(
    new URL('./migrations/0003_housing_prepaid_rent.ts', import.meta.url).href
  )) as { PG_MIGRATION_0003_SQL: string };
  const { PG_MIGRATION_0004_SQL } = (await import(
    new URL('./migrations/0004_consolidate_categories.ts', import.meta.url).href
  )) as { PG_MIGRATION_0004_SQL: string };
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(
      `CREATE TABLE IF NOT EXISTS tallyo_schema_migrations (version integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`,
    );
    const existing = await client.query<{ version: number }>(
      'SELECT version FROM tallyo_schema_migrations',
    );
    const applied = new Set(existing.rows.map((row) => Number(row.version)));

    if (!applied.has(1)) {
      await client.query('BEGIN');
      try {
        const hasBaseline = await client.query<{ exists: boolean }>(
          `SELECT to_regclass('public.users') IS NOT NULL AS exists`,
        );
        if (!hasBaseline.rows[0]?.exists) await client.query(PG_MIGRATION_0001_SQL);
        await client.query(
          `INSERT INTO tallyo_schema_migrations(version,name) VALUES (1,'0001_initial') ON CONFLICT (version) DO NOTHING`,
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    if (!applied.has(2)) {
      await client.query('BEGIN');
      try {
        await client.query(PG_MIGRATION_0002_SQL);
        await client.query(
          `INSERT INTO tallyo_schema_migrations(version,name) VALUES (2,'0002_phase1_foundation')`,
        );
        await client.query('COMMIT');
        console.log('Applied Tallyo Postgres migration 0002_phase1_foundation');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    if (!applied.has(3)) {
      await client.query('BEGIN');
      try {
        await client.query(PG_MIGRATION_0003_SQL);
        await client.query(
          `INSERT INTO tallyo_schema_migrations(version,name) VALUES (3,'0003_housing_prepaid_rent')`,
        );
        await client.query('COMMIT');
        console.log('Applied Tallyo Postgres migration 0003_housing_prepaid_rent');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    if (!applied.has(4)) {
      await client.query('BEGIN');
      try {
        await client.query(PG_MIGRATION_0004_SQL);
        await client.query(
          `INSERT INTO tallyo_schema_migrations(version,name) VALUES (4,'0004_consolidate_categories')`,
        );
        await client.query('COMMIT');
        console.log('Applied Tallyo Postgres migration 0004_consolidate_categories');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runPgMigrationCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
