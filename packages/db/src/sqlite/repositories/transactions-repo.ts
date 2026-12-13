import { and, desc, eq, gte, inArray, isNotNull, isNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  CurrencyCodeSchema,
  DEFAULT_CURRENCY,
  LocalDateSchema,
  MinorUnitsSchema,
  NotFoundError,
  TransactionSourceSchema,
  ValidationError,
  buildTransferPair,
  deduplicateImportRows,
  updateTransferPair,
  type ImportedTransactionCandidate,
  type Transaction,
} from '@tallyo/core';
import { transactionsTable, transactionTagsTable } from '../schema.js';
import { appendChangeLog, type RepoContext } from './context.js';

const CreateTransactionInputSchema = z.object({
  id: z.string().min(1).optional(),
  accountId: z.string().min(1),
  categoryId: z.string().min(1).nullable().default(null),
  amountMinor: MinorUnitsSchema,
  currency: CurrencyCodeSchema.default(DEFAULT_CURRENCY),
  occurredOn: LocalDateSchema,
  merchant: z.string().trim().max(200).nullable().default(null),
  note: z.string().trim().max(1000).nullable().default(null),
  transferGroupId: z.string().min(1).nullable().default(null),
  splitGroupId: z.string().min(1).nullable().default(null),
  recurringRuleId: z.string().min(1).nullable().default(null),
  source: TransactionSourceSchema.default('manual'),
  aiCategoryConfidence: z.number().min(0).max(1).nullable().default(null),
  tagIds: z.array(z.string().min(1)).optional(),
});

const UpdateTransactionInputSchema = z.object({
  accountId: z.string().min(1).optional(),
  categoryId: z.string().min(1).nullable().optional(),
  amountMinor: MinorUnitsSchema.optional(),
  currency: CurrencyCodeSchema.optional(),
  occurredOn: LocalDateSchema.optional(),
  merchant: z.string().trim().max(200).nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
  tagIds: z.array(z.string().min(1)).optional(),
});

const CreateTransferInputSchema = z.object({
  fromAccountId: z.string().min(1),
  toAccountId: z.string().min(1),
  amountMinor: MinorUnitsSchema.positive(),
  currency: CurrencyCodeSchema.default(DEFAULT_CURRENCY),
  occurredOn: LocalDateSchema,
  note: z.string().trim().max(1000).nullable().default(null),
});

const UpdateTransferInputSchema = z.object({
  amountMinor: MinorUnitsSchema.positive().optional(),
  occurredOn: LocalDateSchema.optional(),
  note: z.string().trim().max(1000).nullable().optional(),
});

/** Input payload for creating a single transaction. */
export type CreateTransactionInput = z.input<typeof CreateTransactionInputSchema>;

/** Input payload for updating a single transaction. */
export type UpdateTransactionInput = z.input<typeof UpdateTransactionInputSchema>;

/** Input payload for creating a linked transfer pair. */
export type CreateTransferInput = z.input<typeof CreateTransferInputSchema>;

/** Input payload for updating a linked transfer pair. */
export type UpdateTransferInput = z.input<typeof UpdateTransferInputSchema>;

/** Repository for transactions, linked transfers, tag assignments, and deduplicated batch imports. */
export function createTransactionsRepo(ctx: RepoContext) {
  return {
    /** Create a transaction (with optional tags) and append to change_log atomically. */
    async create(rawInput: CreateTransactionInput): Promise<Transaction> {
      const parsed = CreateTransactionInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const input = parsed.data;
      const now = ctx.clock.now();
      const id = input.id ?? ctx.generateId();

      const record: Transaction = {
        id,
        accountId: input.accountId,
        categoryId: input.categoryId,
        amountMinor: input.amountMinor,
        currency: input.currency,
        occurredOn: input.occurredOn,
        merchant: input.merchant,
        note: input.note,
        transferGroupId: input.transferGroupId,
        splitGroupId: input.splitGroupId,
        recurringRuleId: input.recurringRuleId,
        source: input.source,
        aiCategoryConfidence: input.aiCategoryConfidence,
        updatedAt: now,
        deletedAt: null,
        deviceId: ctx.deviceId,
        version: 1,
      };

      await ctx.db.transaction(async (tx) => {
        await tx.insert(transactionsTable).values(record);
        await appendChangeLog(tx, {
          tableName: 'transactions',
          rowId: record.id,
          op: 'upsert',
          payload: { ...record },
          createdAt: now,
        });

        if (input.tagIds && input.tagIds.length > 0) {
          const uniqueTags = [...new Set(input.tagIds)];
          for (const tagId of uniqueTags) {
            await tx.insert(transactionTagsTable).values({ transactionId: record.id, tagId });
            await appendChangeLog(tx, {
              tableName: 'transaction_tags',
              rowId: `${record.id}:${tagId}`,
              op: 'upsert',
              payload: { transactionId: record.id, tagId },
              createdAt: now,
            });
          }
        }
      });

      return record;
    },

    /** Fetch a single non-deleted transaction by ID. */
    async getById(id: string): Promise<Transaction | null> {
      const rows = await ctx.db
        .select()
        .from(transactionsTable)
        .where(and(eq(transactionsTable.id, id), isNull(transactionsTable.deletedAt)))
        .limit(1);
      return rows[0] ?? null;
    },

    /** List recent non-deleted transactions. */
    async listRecent(limit = 100): Promise<Transaction[]> {
      return ctx.db
        .select()
        .from(transactionsTable)
        .where(isNull(transactionsTable.deletedAt))
        .orderBy(desc(transactionsTable.occurredOn), desc(transactionsTable.updatedAt))
        .limit(limit);
    },

    /** List all non-deleted transactions (optionally from a calendar date) without a 200-row cap. */
    async listAllNonDeleted(options?: { fromDate?: string }): Promise<Transaction[]> {
      const cond = options?.fromDate
        ? and(
            isNull(transactionsTable.deletedAt),
            gte(transactionsTable.occurredOn, options.fromDate),
          )
        : isNull(transactionsTable.deletedAt);
      return ctx.db
        .select()
        .from(transactionsTable)
        .where(cond)
        .orderBy(desc(transactionsTable.occurredOn), desc(transactionsTable.updatedAt));
    },

    /** Update an existing non-transfer transaction and append to change_log. */
    async update(id: string, rawPatch: UpdateTransactionInput): Promise<Transaction> {
      const parsed = UpdateTransactionInputSchema.safeParse(rawPatch);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const patch = parsed.data;
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(transactionsTable)
          .where(and(eq(transactionsTable.id, id), isNull(transactionsTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('Transaction', id);
        }
        if (existing.transferGroupId) {
          throw new ValidationError('Use updateTransfer to edit linked transfer rows');
        }

        const updated: Transaction = {
          ...existing,
          accountId: patch.accountId ?? existing.accountId,
          categoryId: patch.categoryId !== undefined ? patch.categoryId : existing.categoryId,
          amountMinor: patch.amountMinor ?? existing.amountMinor,
          currency: patch.currency ?? existing.currency,
          occurredOn: patch.occurredOn ?? existing.occurredOn,
          merchant: patch.merchant !== undefined ? patch.merchant : existing.merchant,
          note: patch.note !== undefined ? patch.note : existing.note,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: existing.version + 1,
        };

        await tx
          .update(transactionsTable)
          .set({
            accountId: updated.accountId,
            categoryId: updated.categoryId,
            amountMinor: updated.amountMinor,
            currency: updated.currency,
            occurredOn: updated.occurredOn,
            merchant: updated.merchant,
            note: updated.note,
            updatedAt: updated.updatedAt,
            deviceId: updated.deviceId,
            version: updated.version,
          })
          .where(eq(transactionsTable.id, id));

        await appendChangeLog(tx, {
          tableName: 'transactions',
          rowId: id,
          op: 'upsert',
          payload: { ...updated },
          createdAt: now,
        });

        if (patch.tagIds !== undefined) {
          const existingLinks = await tx
            .select()
            .from(transactionTagsTable)
            .where(eq(transactionTagsTable.transactionId, id));
          await tx.delete(transactionTagsTable).where(eq(transactionTagsTable.transactionId, id));
          for (const oldLink of existingLinks) {
            await appendChangeLog(tx, {
              tableName: 'transaction_tags',
              rowId: `${id}:${oldLink.tagId}`,
              op: 'delete',
              payload: { transactionId: id, tagId: oldLink.tagId },
              createdAt: now,
            });
          }
          for (const tagId of [...new Set(patch.tagIds)]) {
            await tx.insert(transactionTagsTable).values({ transactionId: id, tagId });
            await appendChangeLog(tx, {
              tableName: 'transaction_tags',
              rowId: `${id}:${tagId}`,
              op: 'upsert',
              payload: { transactionId: id, tagId },
              createdAt: now,
            });
          }
        }

        return updated;
      });
    },

    /** Soft-delete a transaction (or both legs if part of a transfer) and log to change_log. */
    async softDelete(id: string): Promise<Transaction[]> {
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(transactionsTable)
          .where(and(eq(transactionsTable.id, id), isNull(transactionsTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('Transaction', id);
        }

        const targets = existing.transferGroupId
          ? await tx
              .select()
              .from(transactionsTable)
              .where(
                and(
                  eq(transactionsTable.transferGroupId, existing.transferGroupId),
                  isNull(transactionsTable.deletedAt),
                ),
              )
          : [existing];

        const deletedRows: Transaction[] = [];
        for (const target of targets) {
          const deleted: Transaction = {
            ...target,
            deletedAt: now,
            updatedAt: now,
            deviceId: ctx.deviceId,
            version: target.version + 1,
          };
          await tx
            .update(transactionsTable)
            .set({
              deletedAt: deleted.deletedAt,
              updatedAt: deleted.updatedAt,
              deviceId: deleted.deviceId,
              version: deleted.version,
            })
            .where(eq(transactionsTable.id, target.id));
          await appendChangeLog(tx, {
            tableName: 'transactions',
            rowId: target.id,
            op: 'delete',
            payload: {
              id: target.id,
              deletedAt: deleted.deletedAt,
              updatedAt: deleted.updatedAt,
              deviceId: deleted.deviceId,
              version: deleted.version,
            },
            createdAt: now,
          });
          deletedRows.push(deleted);
        }

        return deletedRows;
      });
    },

    /** Bulk update categoryId for selected non-deleted non-transfer transactions atomically. */
    async bulkUpdateCategory(
      ids: readonly string[],
      categoryId: string | null,
    ): Promise<{ updatedCount: number }> {
      const uniqueIds = [...new Set(ids.filter((id) => id.length > 0))];
      if (uniqueIds.length === 0) return { updatedCount: 0 };
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(transactionsTable)
          .where(
            and(inArray(transactionsTable.id, uniqueIds), isNull(transactionsTable.deletedAt)),
          );

        let updatedCount = 0;
        for (const row of rows) {
          if (row.transferGroupId) continue;
          const updated: Transaction = {
            ...row,
            categoryId,
            updatedAt: now,
            deviceId: ctx.deviceId,
            version: row.version + 1,
          };
          await tx
            .update(transactionsTable)
            .set({
              categoryId: updated.categoryId,
              updatedAt: updated.updatedAt,
              deviceId: updated.deviceId,
              version: updated.version,
            })
            .where(eq(transactionsTable.id, row.id));
          await appendChangeLog(tx, {
            tableName: 'transactions',
            rowId: row.id,
            op: 'upsert',
            payload: { ...updated },
            createdAt: now,
          });
          updatedCount += 1;
        }
        return { updatedCount };
      });
    },

    /** Bulk soft-delete selected transactions (and any linked transfer peer) atomically. */
    async bulkSoftDelete(ids: readonly string[]): Promise<{ deletedCount: number }> {
      const uniqueIds = [...new Set(ids.filter((id) => id.length > 0))];
      if (uniqueIds.length === 0) return { deletedCount: 0 };
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(transactionsTable)
          .where(
            and(inArray(transactionsTable.id, uniqueIds), isNull(transactionsTable.deletedAt)),
          );

        const transferGroups = new Set<string>();
        const targetMap = new Map<string, Transaction>();
        for (const r of rows) {
          targetMap.set(r.id, r);
          if (r.transferGroupId) transferGroups.add(r.transferGroupId);
        }
        if (transferGroups.size > 0) {
          const peers = await tx
            .select()
            .from(transactionsTable)
            .where(
              and(
                inArray(transactionsTable.transferGroupId, [...transferGroups]),
                isNull(transactionsTable.deletedAt),
              ),
            );
          for (const p of peers) {
            targetMap.set(p.id, p);
          }
        }

        let deletedCount = 0;
        for (const target of targetMap.values()) {
          const nextVersion = target.version + 1;
          await tx
            .update(transactionsTable)
            .set({
              deletedAt: now,
              updatedAt: now,
              deviceId: ctx.deviceId,
              version: nextVersion,
            })
            .where(eq(transactionsTable.id, target.id));
          await appendChangeLog(tx, {
            tableName: 'transactions',
            rowId: target.id,
            op: 'delete',
            payload: {
              id: target.id,
              deletedAt: now,
              updatedAt: now,
              deviceId: ctx.deviceId,
              version: nextVersion,
            },
            createdAt: now,
          });
          deletedCount += 1;
        }
        return { deletedCount };
      });
    },

    /** List recently soft-deleted transactions for Trash recovery. */
    async listTrash(limit = 100): Promise<Transaction[]> {
      return ctx.db
        .select()
        .from(transactionsTable)
        .where(isNotNull(transactionsTable.deletedAt))
        .orderBy(desc(transactionsTable.deletedAt))
        .limit(limit);
    },

    /** Restore a soft-deleted transaction (or both legs if part of a transfer). */
    async restore(id: string): Promise<Transaction[]> {
      const now = ctx.clock.now();
      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(transactionsTable)
          .where(and(eq(transactionsTable.id, id), isNotNull(transactionsTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('Transaction', id);
        }

        const targets = existing.transferGroupId
          ? await tx
              .select()
              .from(transactionsTable)
              .where(
                and(
                  eq(transactionsTable.transferGroupId, existing.transferGroupId),
                  isNotNull(transactionsTable.deletedAt),
                ),
              )
          : [existing];

        const restoredRows: Transaction[] = [];
        for (const target of targets) {
          const restored: Transaction = {
            ...target,
            deletedAt: null,
            updatedAt: now,
            deviceId: ctx.deviceId,
            version: target.version + 1,
          };
          await tx
            .update(transactionsTable)
            .set({
              deletedAt: null,
              updatedAt: restored.updatedAt,
              deviceId: restored.deviceId,
              version: restored.version,
            })
            .where(eq(transactionsTable.id, target.id));
          await appendChangeLog(tx, {
            tableName: 'transactions',
            rowId: target.id,
            op: 'upsert',
            payload: { ...restored },
            createdAt: now,
          });
          restoredRows.push(restored);
        }
        return restoredRows;
      });
    },

    /** Permanently remove a transaction already in Trash (and linked transfer legs). */
    async permanentlyDelete(id: string): Promise<{ deletedCount: number }> {
      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(transactionsTable)
          .where(and(eq(transactionsTable.id, id), isNotNull(transactionsTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('Transaction', id);
        }

        const targets = existing.transferGroupId
          ? await tx
              .select()
              .from(transactionsTable)
              .where(
                and(
                  eq(transactionsTable.transferGroupId, existing.transferGroupId),
                  isNotNull(transactionsTable.deletedAt),
                ),
              )
          : [existing];

        for (const target of targets) {
          await tx
            .delete(transactionTagsTable)
            .where(eq(transactionTagsTable.transactionId, target.id));
          await tx.delete(transactionsTable).where(eq(transactionsTable.id, target.id));
        }
        return { deletedCount: targets.length };
      });
    },

    /** Create two linked transfer rows in one atomic transaction. */
    async createTransfer(
      rawInput: CreateTransferInput,
    ): Promise<{ outgoing: Transaction; incoming: Transaction }> {
      const parsed = CreateTransferInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const input = parsed.data;
      const now = ctx.clock.now();
      const pair = buildTransferPair({
        fromTxId: ctx.generateId(),
        toTxId: ctx.generateId(),
        transferGroupId: ctx.generateId(),
        fromAccountId: input.fromAccountId,
        toAccountId: input.toAccountId,
        amountMinor: input.amountMinor,
        currency: input.currency,
        occurredOn: input.occurredOn,
        note: input.note,
        now,
        deviceId: ctx.deviceId,
      });

      await ctx.db.transaction(async (tx) => {
        await tx.insert(transactionsTable).values([pair.outgoing, pair.incoming]);
        await appendChangeLog(tx, {
          tableName: 'transactions',
          rowId: pair.outgoing.id,
          op: 'upsert',
          payload: { ...pair.outgoing },
          createdAt: now,
        });
        await appendChangeLog(tx, {
          tableName: 'transactions',
          rowId: pair.incoming.id,
          op: 'upsert',
          payload: { ...pair.incoming },
          createdAt: now,
        });
      });

      return pair;
    },

    /** Update both linked rows of a transfer pair atomically. */
    async updateTransfer(
      transferGroupId: string,
      rawPatch: UpdateTransferInput,
    ): Promise<{ outgoing: Transaction; incoming: Transaction }> {
      const parsed = UpdateTransferInputSchema.safeParse(rawPatch);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const patch = parsed.data;
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const legs = await tx
          .select()
          .from(transactionsTable)
          .where(
            and(
              eq(transactionsTable.transferGroupId, transferGroupId),
              isNull(transactionsTable.deletedAt),
            ),
          );

        const outgoing = legs.find((r) => r.amountMinor < 0);
        const incoming = legs.find((r) => r.amountMinor > 0);
        if (!outgoing || !incoming) {
          throw new NotFoundError('TransferGroup', transferGroupId);
        }

        const updated = updateTransferPair(outgoing, incoming, {
          amountMinor: patch.amountMinor,
          occurredOn: patch.occurredOn,
          note: patch.note,
          now,
          deviceId: ctx.deviceId,
        });

        for (const leg of [updated.outgoing, updated.incoming]) {
          await tx
            .update(transactionsTable)
            .set({
              amountMinor: leg.amountMinor,
              occurredOn: leg.occurredOn,
              note: leg.note,
              updatedAt: leg.updatedAt,
              deviceId: leg.deviceId,
              version: leg.version,
            })
            .where(eq(transactionsTable.id, leg.id));

          await appendChangeLog(tx, {
            tableName: 'transactions',
            rowId: leg.id,
            op: 'upsert',
            payload: { ...leg },
            createdAt: now,
          });
        }

        return updated;
      });
    },

    /** Import candidate transactions, deduplicating against existing non-deleted rows. */
    async importBatch(
      candidates: readonly ImportedTransactionCandidate[],
    ): Promise<{ inserted: Transaction[]; duplicatesCount: number }> {
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const existing = await tx
          .select({
            accountId: transactionsTable.accountId,
            occurredOn: transactionsTable.occurredOn,
            amountMinor: transactionsTable.amountMinor,
            merchant: transactionsTable.merchant,
          })
          .from(transactionsTable)
          .where(isNull(transactionsTable.deletedAt));

        const { unique, duplicatesCount } = deduplicateImportRows(candidates, existing);
        const inserted: Transaction[] = [];

        for (const item of unique) {
          const record: Transaction = {
            id: ctx.generateId(),
            accountId: item.accountId,
            categoryId: item.categoryId,
            amountMinor: item.amountMinor,
            currency: item.currency,
            occurredOn: item.occurredOn,
            merchant: item.merchant,
            note: item.note,
            transferGroupId: null,
            recurringRuleId: null,
            source: item.source ?? 'import',
            aiCategoryConfidence: null,
            updatedAt: now,
            deletedAt: null,
            deviceId: ctx.deviceId,
            version: 1,
          };

          await tx.insert(transactionsTable).values(record);
          await appendChangeLog(tx, {
            tableName: 'transactions',
            rowId: record.id,
            op: 'upsert',
            payload: { ...record },
            createdAt: now,
          });
          inserted.push(record);
        }

        return { inserted, duplicatesCount };
      });
    },

    /** Return tag IDs assigned to a transaction. */
    async getTagIds(transactionId: string): Promise<string[]> {
      const rows = await ctx.db
        .select()
        .from(transactionTagsTable)
        .where(eq(transactionTagsTable.transactionId, transactionId));
      return rows.map((r) => r.tagId);
    },
  };
}
