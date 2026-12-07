import { DatabaseSync } from 'node:sqlite';
import {
  createSqliteConnection,
  type SqliteExecutor,
  type TallyoSqliteConnection,
} from './connection.js';

function normalizeSqlParam(value: unknown): string | number | bigint | Uint8Array | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    value instanceof Uint8Array
  ) {
    return value;
  }
  return String(value);
}

/** Create a SqliteExecutor backed by Node 24's built-in node:sqlite DatabaseSync. */
export function createNodeSqliteExecutor(
  filenameOrMemory = ':memory:',
  options?: { enableWal?: boolean },
): { executor: SqliteExecutor; raw: DatabaseSync } {
  const raw = new DatabaseSync(filenameOrMemory);
  raw.exec('PRAGMA foreign_keys = ON; PRAGMA temp_store = MEMORY;');
  if (filenameOrMemory !== ':memory:' && options?.enableWal !== false) {
    raw.exec('PRAGMA journal_mode = WAL;');
  }

  const stmtCache = new Map<string, ReturnType<DatabaseSync['prepare']>>();
  const getStmt = (sql: string, returnArrays: boolean) => {
    const cacheKey = `${returnArrays ? '1' : '0'}:${sql}`;
    let stmt = stmtCache.get(cacheKey);
    if (!stmt) {
      stmt = raw.prepare(sql);
      if (returnArrays) {
        stmt.setReturnArrays(true);
      }
      stmtCache.set(cacheKey, stmt);
    }
    return stmt;
  };

  const executor: SqliteExecutor = {
    async execute(sql, params, method) {
      const bound = params.map(normalizeSqlParam);
      if (method === 'run') {
        getStmt(sql, false).run(...bound);
        return { rows: [] };
      }
      const stmt = getStmt(sql, true);
      if (method === 'get') {
        const row = stmt.get(...bound) as unknown as unknown[] | undefined;
        return { rows: row as unknown[] };
      }
      const rows = stmt.all(...bound) as unknown as unknown[][];
      return { rows };
    },
    async execScript(sql) {
      raw.exec(sql);
    },
    async close() {
      raw.close();
    },
  };

  return { executor, raw };
}

/** Open a Node/Electron SQLite connection and optionally apply migrations. */
export async function openNodeSqliteConnection(
  filenameOrMemory = ':memory:',
  options?: { migrate?: boolean; enableWal?: boolean },
): Promise<TallyoSqliteConnection & { raw: DatabaseSync }> {
  const { executor, raw } = createNodeSqliteExecutor(filenameOrMemory, options);
  const conn = createSqliteConnection(executor);
  if (options?.migrate !== false) {
    await conn.migrate();
  }
  return { ...conn, raw };
}
