import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { NotFoundError, ValidationError, type MerchantRule } from '@tallyo/core';
import { merchantRulesTable, transactionsTable } from '../schema.js';
import { appendChangeLog, type RepoContext } from './context.js';

const UpsertMerchantRuleSchema = z.object({
  pattern: z.string().trim().min(1).max(150),
  categoryId: z.string().min(1),
});

const UpdateMerchantRuleSchema = z.object({
  pattern: z.string().trim().min(1).max(150).optional(),
  categoryId: z.string().min(1).optional(),
  hits: z.number().int().min(1).optional(),
});

function normalizeMerchantPattern(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Repository for user-learned merchant categorization rules. */
export function createMerchantRulesRepo(ctx: RepoContext) {
  return {
    /** Create or update a merchant rule for a normalized pattern and append to change_log. */
    async upsert(rawInput: z.input<typeof UpsertMerchantRuleSchema>): Promise<MerchantRule> {
      const parsed = UpsertMerchantRuleSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const normalizedPattern = parsed.data.pattern.toLowerCase();
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const existingRows = await tx
          .select()
          .from(merchantRulesTable)
          .where(
            and(
              eq(merchantRulesTable.pattern, normalizedPattern),
              isNull(merchantRulesTable.deletedAt),
            ),
          )
          .limit(1);
        const existing = existingRows[0];

        if (existing) {
          const updated: MerchantRule = {
            ...existing,
            categoryId: parsed.data.categoryId,
            hits: existing.hits + 1,
            updatedAt: now,
            deviceId: ctx.deviceId,
            version: existing.version + 1,
          };

          await tx
            .update(merchantRulesTable)
            .set({
              categoryId: updated.categoryId,
              hits: updated.hits,
              updatedAt: updated.updatedAt,
              deviceId: updated.deviceId,
              version: updated.version,
            })
            .where(eq(merchantRulesTable.id, existing.id));

          await appendChangeLog(tx, {
            tableName: 'merchant_rules',
            rowId: updated.id,
            op: 'upsert',
            payload: { ...updated },
            createdAt: now,
          });
          return updated;
        }

        const created: MerchantRule = {
          id: ctx.generateId(),
          pattern: normalizedPattern,
          categoryId: parsed.data.categoryId,
          hits: 1,
          updatedAt: now,
          deletedAt: null,
          deviceId: ctx.deviceId,
          version: 1,
        };

        await tx.insert(merchantRulesTable).values(created);
        await appendChangeLog(tx, {
          tableName: 'merchant_rules',
          rowId: created.id,
          op: 'upsert',
          payload: { ...created },
          createdAt: now,
        });
        return created;
      });
    },

    /** List all active merchant rules sorted by hits descending. */
    async list(): Promise<MerchantRule[]> {
      return ctx.db
        .select()
        .from(merchantRulesTable)
        .where(isNull(merchantRulesTable.deletedAt))
        .orderBy(desc(merchantRulesTable.hits));
    },

    /** Update an existing merchant rule's pattern, target category, or priority hits. */
    async update(
      id: string,
      rawPatch: z.input<typeof UpdateMerchantRuleSchema>,
    ): Promise<MerchantRule> {
      const parsed = UpdateMerchantRuleSchema.safeParse(rawPatch);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const patch = parsed.data;
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(merchantRulesTable)
          .where(and(eq(merchantRulesTable.id, id), isNull(merchantRulesTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('MerchantRule', id);
        }

        const updated: MerchantRule = {
          ...existing,
          pattern: patch.pattern !== undefined ? patch.pattern.toLowerCase() : existing.pattern,
          categoryId: patch.categoryId ?? existing.categoryId,
          hits: patch.hits ?? existing.hits,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: existing.version + 1,
        };

        await tx
          .update(merchantRulesTable)
          .set({
            pattern: updated.pattern,
            categoryId: updated.categoryId,
            hits: updated.hits,
            updatedAt: updated.updatedAt,
            deviceId: updated.deviceId,
            version: updated.version,
          })
          .where(eq(merchantRulesTable.id, id));

        await appendChangeLog(tx, {
          tableName: 'merchant_rules',
          rowId: updated.id,
          op: 'upsert',
          payload: { ...updated },
          createdAt: now,
        });
        return updated;
      });
    },

    /** Apply a merchant rule to all matching non-deleted non-transfer transactions atomically. */
    async applyToPastTransactions(id: string): Promise<{ matchedCount: number }> {
      const now = ctx.clock.now();
      return ctx.db.transaction(async (tx) => {
        const ruleRows = await tx
          .select()
          .from(merchantRulesTable)
          .where(and(eq(merchantRulesTable.id, id), isNull(merchantRulesTable.deletedAt)))
          .limit(1);
        const rule = ruleRows[0];
        if (!rule) {
          throw new NotFoundError('MerchantRule', id);
        }

        const pat = normalizeMerchantPattern(rule.pattern);
        if (!pat) {
          return { matchedCount: 0 };
        }

        const candidates = await tx
          .select()
          .from(transactionsTable)
          .where(
            and(isNull(transactionsTable.deletedAt), isNull(transactionsTable.transferGroupId)),
          );

        let matchedCount = 0;
        for (const row of candidates) {
          if (!row.merchant) continue;
          const normMerchant = normalizeMerchantPattern(row.merchant);
          if (!normMerchant || (normMerchant !== pat && !normMerchant.includes(pat))) {
            continue;
          }
          if (row.categoryId === rule.categoryId) {
            continue;
          }
          const updated = {
            ...row,
            categoryId: rule.categoryId,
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
          matchedCount += 1;
        }
        return { matchedCount };
      });
    },

    /** Soft-delete a merchant rule. */
    async softDelete(id: string): Promise<MerchantRule> {
      const now = ctx.clock.now();
      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(merchantRulesTable)
          .where(and(eq(merchantRulesTable.id, id), isNull(merchantRulesTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('MerchantRule', id);
        }

        const deleted: MerchantRule = {
          ...existing,
          deletedAt: now,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: existing.version + 1,
        };

        await tx
          .update(merchantRulesTable)
          .set({
            deletedAt: deleted.deletedAt,
            updatedAt: deleted.updatedAt,
            deviceId: deleted.deviceId,
            version: deleted.version,
          })
          .where(eq(merchantRulesTable.id, id));

        await appendChangeLog(tx, {
          tableName: 'merchant_rules',
          rowId: id,
          op: 'delete',
          payload: {
            id,
            deletedAt: deleted.deletedAt,
            updatedAt: deleted.updatedAt,
            deviceId: deleted.deviceId,
            version: deleted.version,
          },
          createdAt: now,
        });

        return deleted;
      });
    },
  };
}
