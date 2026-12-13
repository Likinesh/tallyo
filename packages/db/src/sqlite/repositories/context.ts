import type { Clock } from '@tallyo/core';
import type { SQLiteTransaction } from 'drizzle-orm/sqlite-core';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import type { SqliteRemoteResult } from 'drizzle-orm/sqlite-proxy';
import { changeLogTable, type SqliteSchema } from '../schema.js';
import type { TallyoSqliteDb } from '../connection.js';

/** Transaction handle compatible with TallyoSqliteDb queries and mutations. */
export type TallyoSqliteTx = SQLiteTransaction<
  'async',
  SqliteRemoteResult,
  SqliteSchema,
  ExtractTablesWithRelations<SqliteSchema>
>;

/** Shared execution context passed to SQLite repositories. */
export interface RepoContext {
  db: TallyoSqliteDb;
  clock: Clock;
  deviceId: string;
  generateId: () => string;
}

/** Synced table names tracked in change_log. */
export type SyncedTableName =
  | 'accounts'
  | 'categories'
  | 'transaction_groups'
  | 'transactions'
  | 'tags'
  | 'transaction_tags'
  | 'budgets'
  | 'recurring_rules'
  | 'goals'
  | 'merchant_rules'
  | 'housing_agreements'
  | 'housing_charge_definitions'
  | 'housing_meter_readings'
  | 'housing_bills'
  | 'housing_bill_items'
  | 'housing_payments'
  | 'housing_payment_allocations'
  | 'housing_deposits';

/** Append a change_log entry inside an active database transaction. */
export async function appendChangeLog(
  tx: TallyoSqliteTx,
  entry: {
    tableName: SyncedTableName;
    rowId: string;
    op: 'upsert' | 'delete';
    payload: Record<string, unknown>;
    createdAt: number;
  },
): Promise<void> {
  await tx.insert(changeLogTable).values({
    tableName: entry.tableName,
    rowId: entry.rowId,
    op: entry.op,
    payloadJson: JSON.stringify(entry.payload),
    createdAt: entry.createdAt,
    pushed: 0,
  });
}
