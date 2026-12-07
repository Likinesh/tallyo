import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { ConflictError, NotFoundError, ValidationError, type Tag } from '@tallyo/core';
import { tagsTable } from '../schema.js';
import { appendChangeLog, type RepoContext } from './context.js';

const CreateTagInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(50),
});

/** Repository for tags. */
export function createTagsRepo(ctx: RepoContext) {
  return {
    /** Create a unique tag and append an upsert to change_log. */
    async create(rawInput: z.input<typeof CreateTagInputSchema>): Promise<Tag> {
      const parsed = CreateTagInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const now = ctx.clock.now();
      const id = parsed.data.id ?? ctx.generateId();

      return ctx.db.transaction(async (tx) => {
        const existing = await tx
          .select()
          .from(tagsTable)
          .where(eq(tagsTable.name, parsed.data.name))
          .limit(1);
        if (existing[0] && existing[0].deletedAt === null) {
          throw new ConflictError(`Tag already exists: ${parsed.data.name}`);
        }

        const record: Tag = {
          id,
          name: parsed.data.name,
          updatedAt: now,
          deletedAt: null,
          deviceId: ctx.deviceId,
          version: 1,
        };

        await tx.insert(tagsTable).values(record);
        await appendChangeLog(tx, {
          tableName: 'tags',
          rowId: record.id,
          op: 'upsert',
          payload: { ...record },
          createdAt: now,
        });
        return record;
      });
    },

    /** List all non-deleted tags. */
    async list(): Promise<Tag[]> {
      return ctx.db.select().from(tagsTable).where(isNull(tagsTable.deletedAt));
    },

    /** Soft-delete a tag and append a delete entry to change_log. */
    async softDelete(id: string): Promise<Tag> {
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(tagsTable)
          .where(and(eq(tagsTable.id, id), isNull(tagsTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('Tag', id);
        }

        const deleted: Tag = {
          ...existing,
          deletedAt: now,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: existing.version + 1,
        };

        await tx
          .update(tagsTable)
          .set({
            deletedAt: deleted.deletedAt,
            updatedAt: deleted.updatedAt,
            deviceId: deleted.deviceId,
            version: deleted.version,
          })
          .where(eq(tagsTable.id, id));

        await appendChangeLog(tx, {
          tableName: 'tags',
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
