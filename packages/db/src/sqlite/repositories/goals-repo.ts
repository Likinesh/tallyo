import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  LocalDateSchema,
  MinorUnitsSchema,
  NotFoundError,
  ValidationError,
  type Goal,
} from '@tallyo/core';
import { goalsTable } from '../schema.js';
import { appendChangeLog, type RepoContext } from './context.js';

const CreateGoalInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(120),
  targetMinor: MinorUnitsSchema.positive(),
  savedMinor: MinorUnitsSchema.nonnegative().default(0),
  dueOn: LocalDateSchema.nullable().default(null),
});

const UpdateGoalInputSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  targetMinor: MinorUnitsSchema.positive().optional(),
  savedMinor: MinorUnitsSchema.nonnegative().optional(),
  dueOn: LocalDateSchema.nullable().optional(),
});

/** Repository for savings goals and contributions. */
export function createGoalsRepo(ctx: RepoContext) {
  return {
    /** Create a savings goal and append an upsert to change_log. */
    async create(rawInput: z.input<typeof CreateGoalInputSchema>): Promise<Goal> {
      const parsed = CreateGoalInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const input = parsed.data;
      const now = ctx.clock.now();
      const record: Goal = {
        id: input.id ?? ctx.generateId(),
        name: input.name,
        targetMinor: input.targetMinor,
        savedMinor: input.savedMinor,
        dueOn: input.dueOn,
        updatedAt: now,
        deletedAt: null,
        deviceId: ctx.deviceId,
        version: 1,
      };

      await ctx.db.transaction(async (tx) => {
        await tx.insert(goalsTable).values(record);
        await appendChangeLog(tx, {
          tableName: 'goals',
          rowId: record.id,
          op: 'upsert',
          payload: { ...record },
          createdAt: now,
        });
      });

      return record;
    },

    /** List all non-deleted goals. */
    async list(): Promise<Goal[]> {
      return ctx.db.select().from(goalsTable).where(isNull(goalsTable.deletedAt));
    },

    /** Update a goal and append an upsert to change_log. */
    async update(id: string, rawPatch: z.input<typeof UpdateGoalInputSchema>): Promise<Goal> {
      const parsed = UpdateGoalInputSchema.safeParse(rawPatch);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const patch = parsed.data;
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(goalsTable)
          .where(and(eq(goalsTable.id, id), isNull(goalsTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('Goal', id);
        }

        const updated: Goal = {
          ...existing,
          name: patch.name ?? existing.name,
          targetMinor: patch.targetMinor ?? existing.targetMinor,
          savedMinor: patch.savedMinor ?? existing.savedMinor,
          dueOn: patch.dueOn !== undefined ? patch.dueOn : existing.dueOn,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: existing.version + 1,
        };

        await tx
          .update(goalsTable)
          .set({
            name: updated.name,
            targetMinor: updated.targetMinor,
            savedMinor: updated.savedMinor,
            dueOn: updated.dueOn,
            updatedAt: updated.updatedAt,
            deviceId: updated.deviceId,
            version: updated.version,
          })
          .where(eq(goalsTable.id, id));

        await appendChangeLog(tx, {
          tableName: 'goals',
          rowId: id,
          op: 'upsert',
          payload: { ...updated },
          createdAt: now,
        });

        return updated;
      });
    },

    /** Add a contribution amount (signed minor units) to a goal. */
    async addContribution(id: string, deltaMinor: number): Promise<Goal> {
      if (!Number.isSafeInteger(deltaMinor)) {
        throw new ValidationError(`Contribution must be a safe integer: ${deltaMinor}`);
      }
      const now = ctx.clock.now();
      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(goalsTable)
          .where(and(eq(goalsTable.id, id), isNull(goalsTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('Goal', id);
        }

        const nextSaved = Math.max(0, existing.savedMinor + deltaMinor);
        const updated: Goal = {
          ...existing,
          savedMinor: nextSaved,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: existing.version + 1,
        };

        await tx
          .update(goalsTable)
          .set({
            savedMinor: updated.savedMinor,
            updatedAt: updated.updatedAt,
            deviceId: updated.deviceId,
            version: updated.version,
          })
          .where(eq(goalsTable.id, id));

        await appendChangeLog(tx, {
          tableName: 'goals',
          rowId: id,
          op: 'upsert',
          payload: { ...updated },
          createdAt: now,
        });
        return updated;
      });
    },

    /** Soft-delete a goal and append a delete entry to change_log. */
    async softDelete(id: string): Promise<Goal> {
      const now = ctx.clock.now();
      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(goalsTable)
          .where(and(eq(goalsTable.id, id), isNull(goalsTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('Goal', id);
        }

        const deleted: Goal = {
          ...existing,
          deletedAt: now,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: existing.version + 1,
        };

        await tx
          .update(goalsTable)
          .set({
            deletedAt: deleted.deletedAt,
            updatedAt: deleted.updatedAt,
            deviceId: deleted.deviceId,
            version: deleted.version,
          })
          .where(eq(goalsTable.id, id));

        await appendChangeLog(tx, {
          tableName: 'goals',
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
