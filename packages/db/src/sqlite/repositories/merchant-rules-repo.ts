import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { NotFoundError, ValidationError, type MerchantRule } from '@tallyo/core';
import { merchantRulesTable } from '../schema.js';
import { appendChangeLog, type RepoContext } from './context.js';

const UpsertMerchantRuleSchema = z.object({
  pattern: z.string().trim().min(1).max(150),
  categoryId: z.string().min(1),
});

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
