import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  CategoryKindSchema,
  ConflictError,
  NotFoundError,
  ValidationError,
  type Category,
} from '@tallyo/core';
import { categoriesTable, transactionsTable } from '../schema.js';
import { appendChangeLog, type RepoContext } from './context.js';

const CreateCategoryInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(80),
  parentId: z.string().min(1).nullable().default(null),
  kind: CategoryKindSchema,
  icon: z.string().max(40).nullable().default(null),
  color: z.string().max(20).nullable().default(null),
});

const UpdateCategoryInputSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  parentId: z.string().min(1).nullable().optional(),
  icon: z.string().max(40).nullable().optional(),
  color: z.string().max(20).nullable().optional(),
});

/** Input payload for creating a category. */
export type CreateCategoryInput = z.input<typeof CreateCategoryInputSchema>;

/** Input payload for updating a category. */
export type UpdateCategoryInput = z.input<typeof UpdateCategoryInputSchema>;

/** Repository for managing categories (one level of nesting) and safe reassignment on delete. */
export function createCategoriesRepo(ctx: RepoContext) {
  return {
    /** Create a new category (enforcing at most one level of parent nesting). */
    async create(rawInput: CreateCategoryInput): Promise<Category> {
      const parsed = CreateCategoryInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const input = parsed.data;
      const now = ctx.clock.now();
      const id = input.id ?? ctx.generateId();

      return ctx.db.transaction(async (tx) => {
        if (input.parentId) {
          const parentRows = await tx
            .select()
            .from(categoriesTable)
            .where(and(eq(categoriesTable.id, input.parentId), isNull(categoriesTable.deletedAt)))
            .limit(1);
          const parent = parentRows[0];
          if (!parent) {
            throw new NotFoundError('Category', input.parentId);
          }
          if (parent.parentId !== null) {
            throw new ValidationError('Categories support at most one level of nesting');
          }
          if (parent.kind !== input.kind) {
            throw new ValidationError('Subcategory kind must match parent category kind');
          }
        }

        const record: Category = {
          id,
          name: input.name,
          parentId: input.parentId,
          kind: input.kind,
          icon: input.icon,
          color: input.color,
          isSystem: false,
          updatedAt: now,
          deletedAt: null,
          deviceId: ctx.deviceId,
          version: 1,
        };

        await tx.insert(categoriesTable).values(record);
        await appendChangeLog(tx, {
          tableName: 'categories',
          rowId: record.id,
          op: 'upsert',
          payload: { ...record },
          createdAt: now,
        });
        return record;
      });
    },

    /** List all non-deleted categories. */
    async list(): Promise<Category[]> {
      return ctx.db.select().from(categoriesTable).where(isNull(categoriesTable.deletedAt));
    },

    /** Update an existing category. */
    async update(id: string, rawPatch: UpdateCategoryInput): Promise<Category> {
      const parsed = UpdateCategoryInputSchema.safeParse(rawPatch);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const patch = parsed.data;
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(categoriesTable)
          .where(and(eq(categoriesTable.id, id), isNull(categoriesTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('Category', id);
        }
        if (existing.isSystem) {
          throw new ConflictError('System categories are managed by the canonical catalog');
        }

        const nextParentId = patch.parentId !== undefined ? patch.parentId : existing.parentId;
        if (nextParentId === id) {
          throw new ValidationError('Category cannot be its own parent');
        }
        if (nextParentId) {
          const parentRows = await tx
            .select()
            .from(categoriesTable)
            .where(and(eq(categoriesTable.id, nextParentId), isNull(categoriesTable.deletedAt)))
            .limit(1);
          const parent = parentRows[0];
          if (!parent) {
            throw new NotFoundError('Category', nextParentId);
          }
          if (parent.parentId !== null) {
            throw new ValidationError('Categories support at most one level of nesting');
          }
          if (parent.kind !== existing.kind) {
            throw new ValidationError('Subcategory kind must match parent category kind');
          }
        }

        const updated: Category = {
          ...existing,
          name: patch.name ?? existing.name,
          parentId: nextParentId,
          icon: patch.icon !== undefined ? patch.icon : existing.icon,
          color: patch.color !== undefined ? patch.color : existing.color,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: existing.version + 1,
        };

        await tx
          .update(categoriesTable)
          .set({
            name: updated.name,
            parentId: updated.parentId,
            icon: updated.icon,
            color: updated.color,
            updatedAt: updated.updatedAt,
            deviceId: updated.deviceId,
            version: updated.version,
          })
          .where(eq(categoriesTable.id, id));

        await appendChangeLog(tx, {
          tableName: 'categories',
          rowId: id,
          op: 'upsert',
          payload: { ...updated },
          createdAt: now,
        });

        return updated;
      });
    },

    /** Soft-delete a category; requires reassignToCategoryId if any non-deleted transactions reference it. */
    async softDelete(id: string, options?: { reassignToCategoryId?: string }): Promise<Category> {
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(categoriesTable)
          .where(and(eq(categoriesTable.id, id), isNull(categoriesTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('Category', id);
        }
        if (existing.isSystem) {
          throw new ConflictError('System categories are managed by the canonical catalog');
        }

        const childRows = await tx
          .select()
          .from(categoriesTable)
          .where(and(eq(categoriesTable.parentId, id), isNull(categoriesTable.deletedAt)));
        if (childRows.length > 0) {
          throw new ConflictError(
            'Delete or reparent subcategories before deleting parent category',
          );
        }

        const linkedTxs = await tx
          .select()
          .from(transactionsTable)
          .where(and(eq(transactionsTable.categoryId, id), isNull(transactionsTable.deletedAt)));

        if (linkedTxs.length > 0) {
          const replacementId = options?.reassignToCategoryId;
          if (!replacementId) {
            throw new ValidationError(
              'Deleting a category with existing transactions requires reassignToCategoryId',
            );
          }
          if (replacementId === id) {
            throw new ValidationError('Replacement category must differ from deleted category');
          }
          const replacementRows = await tx
            .select()
            .from(categoriesTable)
            .where(and(eq(categoriesTable.id, replacementId), isNull(categoriesTable.deletedAt)))
            .limit(1);
          if (!replacementRows[0]) {
            throw new NotFoundError('Category', replacementId);
          }

          for (const linkedTx of linkedTxs) {
            const nextVersion = linkedTx.version + 1;
            const updatedTx = {
              ...linkedTx,
              categoryId: replacementId,
              updatedAt: now,
              deviceId: ctx.deviceId,
              version: nextVersion,
            };
            await tx
              .update(transactionsTable)
              .set({
                categoryId: replacementId,
                updatedAt: now,
                deviceId: ctx.deviceId,
                version: nextVersion,
              })
              .where(eq(transactionsTable.id, linkedTx.id));
            await appendChangeLog(tx, {
              tableName: 'transactions',
              rowId: linkedTx.id,
              op: 'upsert',
              payload: updatedTx,
              createdAt: now,
            });
          }
        }

        const deleted: Category = {
          ...existing,
          deletedAt: now,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: existing.version + 1,
        };

        await tx
          .update(categoriesTable)
          .set({
            deletedAt: deleted.deletedAt,
            updatedAt: deleted.updatedAt,
            deviceId: deleted.deviceId,
            version: deleted.version,
          })
          .where(eq(categoriesTable.id, id));

        await appendChangeLog(tx, {
          tableName: 'categories',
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
