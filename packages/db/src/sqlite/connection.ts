import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import { ALL_SQLITE_MIGRATIONS } from './migrations/0002_reporting_index.js';
import type { SqliteMigration } from './migrations/0001_initial.js';
import { sqliteSchema, type SqliteSchema } from './schema.js';

/** Typed Drizzle SQLite database handle shared across Node, Electron, and Mobile. */
export type TallyoSqliteDb = SqliteRemoteDatabase<SqliteSchema>;

/** Minimal async SQLite executor interface adaptable to node:sqlite, better-sqlite3, or expo-sqlite. */
export interface SqliteExecutor {
  /** Execute a parameterized query returning positional row arrays or empty for writes. */
  execute(
    sql: string,
    params: unknown[],
    method: 'run' | 'all' | 'values' | 'get',
  ): Promise<{ rows: unknown[] }>;
  /** Execute raw DDL/script SQL statements (used for migrations). */
  execScript(sql: string): Promise<void>;
  /** Close the underlying SQLite connection. */
  close(): Promise<void>;
}

/** High-level Tallyo SQLite connection wrapping Drizzle and raw execution. */
export interface TallyoSqliteConnection {
  db: TallyoSqliteDb;
  executor: SqliteExecutor;
  /** Run any pending forward-only migrations inside a transaction. */
  migrate(migrations?: readonly SqliteMigration[]): Promise<number[]>;
  /** Close the connection. */
  close(): Promise<void>;
}

/** Run forward-only numbered migrations inside a transaction on any SqliteExecutor. */
export async function runSqliteMigrations(
  executor: SqliteExecutor,
  migrations: readonly SqliteMigration[] = ALL_SQLITE_MIGRATIONS,
  nowMs: number = Date.now(),
): Promise<number[]> {
  await executor.execScript(
    `CREATE TABLE IF NOT EXISTS _tallyo_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );`,
  );

  const existing = await executor.execute(
    'SELECT version FROM _tallyo_migrations ORDER BY version ASC',
    [],
    'all',
  );
  const appliedSet = new Set<number>((existing.rows as unknown[][]).map((row) => Number(row[0])));

  const newlyApplied: number[] = [];
  for (const migration of migrations) {
    if (appliedSet.has(migration.version)) continue;
    await executor.execScript('BEGIN IMMEDIATE;');
    try {
      await executor.execScript(migration.sql);
      await executor.execute(
        'INSERT INTO _tallyo_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        [migration.version, migration.name, nowMs],
        'run',
      );
      await executor.execScript('COMMIT;');
      newlyApplied.push(migration.version);
    } catch (err) {
      await executor.execScript('ROLLBACK;');
      throw err;
    }
  }

  return newlyApplied;
}

/** Create a TallyoSqliteConnection from an arbitrary SqliteExecutor (used on Desktop and Mobile). */
export function createSqliteConnection(executor: SqliteExecutor): TallyoSqliteConnection {
  const db = drizzle(async (sql, params, method) => executor.execute(sql, params, method), {
    schema: sqliteSchema,
  });

  return {
    db,
    executor,
    migrate: (migrations) => runSqliteMigrations(executor, migrations),
    close: () => executor.close(),
  };
}
