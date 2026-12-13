import { asc, desc, eq, gte, inArray } from 'drizzle-orm';
import {
  accountsTable,
  budgetsTable,
  categoriesTable,
  changeLogTable,
  goalsTable,
  merchantRulesTable,
  receiptAttachmentsTable,
  recurringRulesTable,
  settingsTable,
  syncStateTable,
  tagsTable,
  transactionTagsTable,
  transactionsTable,
} from '../schema.js';
import type { TallyoSqliteDb } from '../connection.js';

/** Unpushed local change_log row. */
export type ChangeLogEntry = typeof changeLogTable.$inferSelect;

/** Local receipt attachment record (stays on capturing device in v1). */
export type ReceiptAttachmentRecord = typeof receiptAttachmentsTable.$inferSelect;

/** Repository for reading and acknowledging change_log entries. */
export function createChangeLogRepo(db: TallyoSqliteDb) {
  return {
    /** Fetch unpushed change_log entries ordered by seq ascending. */
    async listUnpushed(limit = 500): Promise<ChangeLogEntry[]> {
      return db
        .select()
        .from(changeLogTable)
        .where(eq(changeLogTable.pushed, 0))
        .orderBy(asc(changeLogTable.seq))
        .limit(limit);
    },

    /** Count remaining unpushed change_log entries. */
    async countUnpushed(): Promise<number> {
      const rows = await db.select().from(changeLogTable).where(eq(changeLogTable.pushed, 0));
      return rows.length;
    },

    /** Mark a batch of change_log seq IDs as pushed after server confirmation. */
    async markPushed(seqs: readonly number[]): Promise<void> {
      if (seqs.length === 0) return;
      await db
        .update(changeLogTable)
        .set({ pushed: 1 })
        .where(inArray(changeLogTable.seq, [...seqs]));
    },

    /** List all change_log rows (for audit/testing). */
    async listAll(): Promise<ChangeLogEntry[]> {
      return db.select().from(changeLogTable).orderBy(asc(changeLogTable.seq));
    },

    /** List recent change_log activity entries since a UTC epoch ms timestamp. */
    async listRecent(sinceEpochMs: number, limit = 200): Promise<ChangeLogEntry[]> {
      return db
        .select()
        .from(changeLogTable)
        .where(gte(changeLogTable.createdAt, sinceEpochMs))
        .orderBy(desc(changeLogTable.seq))
        .limit(limit);
    },
  };
}

/** Repository for local sync_state key-value entries. */
export function createSyncStateRepo(db: TallyoSqliteDb) {
  return {
    /** Read a sync_state value by key. */
    async get(key: string): Promise<string | null> {
      const rows = await db
        .select()
        .from(syncStateTable)
        .where(eq(syncStateTable.key, key))
        .limit(1);
      return rows[0]?.value ?? null;
    },

    /** Upsert a sync_state key-value pair. */
    async set(key: string, value: string): Promise<void> {
      await db.insert(syncStateTable).values({ key, value }).onConflictDoUpdate({
        target: syncStateTable.key,
        set: { value },
      });
    },
  };
}

/** Repository for local application settings (never synced). */
export function createSettingsRepo(db: TallyoSqliteDb) {
  return {
    /** Read a setting value or return defaultValue if unset. */
    async get(key: string, defaultValue?: string): Promise<string | null> {
      const rows = await db.select().from(settingsTable).where(eq(settingsTable.key, key)).limit(1);
      return rows[0]?.value ?? defaultValue ?? null;
    },

    /** Upsert a setting value. */
    async set(key: string, value: string): Promise<void> {
      await db.insert(settingsTable).values({ key, value }).onConflictDoUpdate({
        target: settingsTable.key,
        set: { value },
      });
    },

    /** Return all settings as a key-value map. */
    async getAll(): Promise<Record<string, string>> {
      const rows = await db.select().from(settingsTable);
      const result: Record<string, string> = {};
      for (const r of rows) {
        result[r.key] = r.value;
      }
      return result;
    },
  };
}

/** Permanently clear all local finance data for an expired guest session. */
export function createLocalDataRepo(db: TallyoSqliteDb) {
  return {
    async clear(): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.delete(receiptAttachmentsTable);
        await tx.delete(transactionTagsTable);
        await tx.delete(changeLogTable);
        await tx.delete(syncStateTable);
        await tx.delete(settingsTable);
        await tx.delete(transactionsTable);
        await tx.delete(budgetsTable);
        await tx.delete(goalsTable);
        await tx.delete(merchantRulesTable);
        await tx.delete(recurringRulesTable);
        await tx.delete(tagsTable);
        await tx.delete(categoriesTable);
        await tx.delete(accountsTable);
      });
    },
  };
}

/** Repository for local-only receipt attachments (never synced in v1). */
export function createReceiptsRepo(db: TallyoSqliteDb) {
  return {
    /** Store a local receipt attachment record linked optionally to a transaction. */
    async save(record: ReceiptAttachmentRecord): Promise<ReceiptAttachmentRecord> {
      await db
        .insert(receiptAttachmentsTable)
        .values(record)
        .onConflictDoUpdate({
          target: receiptAttachmentsTable.id,
          set: {
            transactionId: record.transactionId,
            localPath: record.localPath,
            imageBytes: record.imageBytes,
            thumbnailDataUrl: record.thumbnailDataUrl,
            extractedText: record.extractedText,
          },
        });
      return record;
    },

    /** Fetch receipt attachment for a transaction if present on this device. */
    async getByTransactionId(transactionId: string): Promise<ReceiptAttachmentRecord | null> {
      const rows = await db
        .select()
        .from(receiptAttachmentsTable)
        .where(eq(receiptAttachmentsTable.transactionId, transactionId))
        .limit(1);
      return rows[0] ?? null;
    },

    /** List all local receipt attachments ordered newest first (never synced in v1). */
    async listAll(limit = 100): Promise<ReceiptAttachmentRecord[]> {
      return db
        .select()
        .from(receiptAttachmentsTable)
        .orderBy(desc(receiptAttachmentsTable.createdAt))
        .limit(limit);
    },

    /** Remove a local-only receipt attachment from the encrypted vault. */
    async removeByTransactionId(transactionId: string): Promise<void> {
      await db
        .delete(receiptAttachmentsTable)
        .where(eq(receiptAttachmentsTable.transactionId, transactionId));
    },
  };
}
