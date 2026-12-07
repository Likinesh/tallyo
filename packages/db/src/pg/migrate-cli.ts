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
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(PG_MIGRATION_0001_SQL);
    await client.query('COMMIT');
    console.log('Applied Tallyo Postgres migration 0001_initial');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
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
