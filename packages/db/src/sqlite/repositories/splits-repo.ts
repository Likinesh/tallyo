import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { NotFoundError, ValidationError } from '@tallyo/core';
import { accountsTable, transactionsTable, transactionGroupsTable } from '../schema.js';
import { appendChangeLog, type RepoContext } from './context.js';

const inputSchema = z.object({
  id: z.string().min(1).optional(),
  accountId: z.string().min(1),
  totalMinor: z
    .number()
    .int()
    .safe()
    .refine((amount) => amount !== 0),
  currency: z.string().length(3).default('INR'),
  occurredOn: z.iso.date(),
  merchant: z.string().trim().max(200).nullable().default(null),
  note: z.string().trim().max(1000).nullable().default(null),
  source: z.enum(['manual', 'import', 'nl', 'receipt', 'recurring']).default('manual'),
  lines: z
    .array(
      z.object({
        id: z.string().min(1).optional(),
        categoryId: z.string().min(1).nullable().default(null),
        amountMinor: z.number().int().safe(),
        note: z.string().trim().max(1000).nullable().default(null),
      }),
    )
    .min(2),
});

/** Creates and reads split transaction groups with exact integer balancing. */
export function createSplitsRepo(ctx: RepoContext) {
  return {
    async create(raw: unknown) {
      const parsed = inputSchema.safeParse(raw);
      if (!parsed.success) throw new ValidationError(parsed.error.message);
      const input = parsed.data;
      if (input.lines.reduce((sum, line) => sum + line.amountMinor, 0) !== input.totalMinor) {
        throw new ValidationError('Split line amounts must sum exactly to the source total');
      }
      const now = ctx.clock.now();
      const id = input.id ?? ctx.generateId();
      const group = {
        id,
        accountId: input.accountId,
        totalMinor: input.totalMinor,
        currency: input.currency,
        occurredOn: input.occurredOn,
        merchant: input.merchant,
        note: input.note,
        source: input.source,
        updatedAt: now,
        deletedAt: null,
        deviceId: ctx.deviceId,
        version: 1,
      };
      const lines = input.lines.map((line) => ({
        id: line.id ?? ctx.generateId(),
        accountId: input.accountId,
        categoryId: line.categoryId,
        splitGroupId: id,
        amountMinor: line.amountMinor,
        currency: input.currency,
        occurredOn: input.occurredOn,
        merchant: input.merchant,
        note: line.note,
        transferGroupId: null,
        recurringRuleId: null,
        source: input.source,
        aiCategoryConfidence: null,
        updatedAt: now,
        deletedAt: null,
        deviceId: ctx.deviceId,
        version: 1,
      }));
      await ctx.db.transaction(async (tx) => {
        const account = await tx
          .select()
          .from(accountsTable)
          .where(and(eq(accountsTable.id, input.accountId), isNull(accountsTable.deletedAt)))
          .limit(1);
        if (!account[0]) throw new NotFoundError('Account', input.accountId);
        await tx.insert(transactionGroupsTable).values(group);
        await tx.insert(transactionsTable).values(lines);
        await appendChangeLog(tx, {
          tableName: 'transaction_groups',
          rowId: group.id,
          op: 'upsert',
          payload: group,
          createdAt: now,
        });
        for (const line of lines)
          await appendChangeLog(tx, {
            tableName: 'transactions',
            rowId: line.id,
            op: 'upsert',
            payload: line,
            createdAt: now,
          });
      });
      return { group, lines };
    },
    async getById(id: string) {
      const groups = await ctx.db
        .select()
        .from(transactionGroupsTable)
        .where(and(eq(transactionGroupsTable.id, id), isNull(transactionGroupsTable.deletedAt)))
        .limit(1);
      const group = groups[0];
      if (!group) return null;
      const lines = await ctx.db
        .select()
        .from(transactionsTable)
        .where(and(eq(transactionsTable.splitGroupId, id), isNull(transactionsTable.deletedAt)));
      return { group, lines };
    },
  };
}
