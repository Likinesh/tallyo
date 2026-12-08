import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  MinorUnitsSchema,
  MonthKeySchema,
  NotFoundError,
  ValidationError,
  calculateBudgetProgress,
  shiftMonthKey,
  type Budget,
  type BudgetProgress,
} from '@tallyo/core';
import { budgetsTable, categoriesTable, transactionsTable } from '../schema.js';
import { appendChangeLog, type RepoContext } from './context.js';

const UpsertBudgetInputSchema = z.object({
  id: z.string().min(1).optional(),
  categoryId: z.string().min(1),
  month: MonthKeySchema,
  limitMinor: MinorUnitsSchema.nonnegative(),
  rollover: z.boolean().default(false),
});

/** Repository for monthly category budgets and progress calculation. */
export function createBudgetsRepo(ctx: RepoContext) {
  return {
    /** Create or update a monthly budget for (categoryId, month) and append to change_log. */
    async upsert(rawInput: z.input<typeof UpsertBudgetInputSchema>): Promise<Budget> {
      const parsed = UpsertBudgetInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const input = parsed.data;
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const existingRows = await tx
          .select()
          .from(budgetsTable)
          .where(
            and(eq(budgetsTable.categoryId, input.categoryId), eq(budgetsTable.month, input.month)),
          )
          .limit(1);
        const existing = existingRows[0];

        if (existing) {
          const updated: Budget = {
            ...existing,
            limitMinor: input.limitMinor,
            rollover: input.rollover,
            deletedAt: null,
            updatedAt: now,
            deviceId: ctx.deviceId,
            version: existing.version + 1,
          };

          await tx
            .update(budgetsTable)
            .set({
              limitMinor: updated.limitMinor,
              rollover: updated.rollover,
              deletedAt: null,
              updatedAt: updated.updatedAt,
              deviceId: updated.deviceId,
              version: updated.version,
            })
            .where(eq(budgetsTable.id, existing.id));

          await appendChangeLog(tx, {
            tableName: 'budgets',
            rowId: updated.id,
            op: 'upsert',
            payload: { ...updated },
            createdAt: now,
          });
          return updated;
        }

        const created: Budget = {
          id: input.id ?? ctx.generateId(),
          categoryId: input.categoryId,
          month: input.month,
          limitMinor: input.limitMinor,
          rollover: input.rollover,
          updatedAt: now,
          deletedAt: null,
          deviceId: ctx.deviceId,
          version: 1,
        };

        await tx.insert(budgetsTable).values(created);
        await appendChangeLog(tx, {
          tableName: 'budgets',
          rowId: created.id,
          op: 'upsert',
          payload: { ...created },
          createdAt: now,
        });
        return created;
      });
    },

    /** List budgets for a given YYYY-MM month enriched with progress and rollover. */
    async listProgressByMonth(month: string): Promise<BudgetProgress[]> {
      const parsedMonth = MonthKeySchema.safeParse(month);
      if (!parsedMonth.success) {
        throw new ValidationError(parsedMonth.error.message);
      }
      const prevMonth = shiftMonthKey(month, -1);

      const [monthBudgets, prevBudgets, categories, txs] = await Promise.all([
        ctx.db
          .select()
          .from(budgetsTable)
          .where(and(eq(budgetsTable.month, month), isNull(budgetsTable.deletedAt))),
        ctx.db
          .select()
          .from(budgetsTable)
          .where(and(eq(budgetsTable.month, prevMonth), isNull(budgetsTable.deletedAt))),
        ctx.db.select().from(categoriesTable).where(isNull(categoriesTable.deletedAt)),
        ctx.db.select().from(transactionsTable).where(isNull(transactionsTable.deletedAt)),
      ]);

      const prevByCategory = new Map<string, Budget>();
      for (const b of prevBudgets) {
        prevByCategory.set(b.categoryId, b);
      }

      return monthBudgets.map((b) =>
        calculateBudgetProgress(b, txs, categories, prevByCategory.get(b.categoryId)),
      );
    },

    /** List all non-deleted budgets across months. */
    async listAll(): Promise<Budget[]> {
      return ctx.db.select().from(budgetsTable).where(isNull(budgetsTable.deletedAt));
    },

    /** Soft-delete a budget and append a delete entry to change_log. */
    async softDelete(id: string): Promise<Budget> {
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(budgetsTable)
          .where(and(eq(budgetsTable.id, id), isNull(budgetsTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('Budget', id);
        }

        const deleted: Budget = {
          ...existing,
          deletedAt: now,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: existing.version + 1,
        };

        await tx
          .update(budgetsTable)
          .set({
            deletedAt: deleted.deletedAt,
            updatedAt: deleted.updatedAt,
            deviceId: deleted.deviceId,
            version: deleted.version,
          })
          .where(eq(budgetsTable.id, id));

        await appendChangeLog(tx, {
          tableName: 'budgets',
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
