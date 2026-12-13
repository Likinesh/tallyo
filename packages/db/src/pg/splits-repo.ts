import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { NotFoundError, ValidationError } from '@tallyo/core';
import { pgAccountsTable, pgTransactionsTable } from './schema.js';
import { pgTransactionGroupsTable } from './housing-schema.js';
import type { TallyoPgDb } from './server-repo.js';

const schema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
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
        id: z.string().uuid(),
        categoryId: z.string().uuid().nullable().default(null),
        amountMinor: z.number().int().safe(),
        note: z.string().trim().max(1000).nullable().default(null),
      }),
    )
    .min(2),
});

/** User-scoped Postgres split repository; every lookup and mutation includes userId. */
export function createPgSplitsRepo(db: TallyoPgDb) {
  return {
    async create(input: { userId: string; deviceId: string; data: unknown }) {
      const parsed = schema.safeParse(input.data);
      if (!parsed.success) throw new ValidationError(parsed.error.message);
      const value = parsed.data;
      if (value.lines.reduce((sum, line) => sum + line.amountMinor, 0) !== value.totalMinor)
        throw new ValidationError('Split line amounts must sum exactly to the source total');
      return db.transaction(async (tx) => {
        const accounts = await tx
          .select()
          .from(pgAccountsTable)
          .where(
            and(
              eq(pgAccountsTable.id, value.accountId),
              eq(pgAccountsTable.userId, input.userId),
              isNull(pgAccountsTable.deletedAt),
            ),
          )
          .limit(1);
        if (!accounts[0]) throw new NotFoundError('Account', value.accountId);
        const now = new Date();
        const group = {
          id: value.id,
          userId: input.userId,
          accountId: value.accountId,
          totalMinor: value.totalMinor,
          currency: value.currency,
          occurredOn: value.occurredOn,
          merchant: value.merchant,
          note: value.note,
          source: value.source,
          updatedAt: now,
          deletedAt: null,
          deviceId: input.deviceId,
          version: 1,
        };
        const lines = value.lines.map((line) => ({
          id: line.id,
          userId: input.userId,
          accountId: value.accountId,
          categoryId: line.categoryId,
          splitGroupId: group.id,
          amountMinor: line.amountMinor,
          currency: value.currency,
          occurredOn: value.occurredOn,
          merchant: value.merchant,
          note: line.note,
          transferGroupId: null,
          recurringRuleId: null,
          source: value.source,
          aiCategoryConfidence: null,
          updatedAt: now,
          deletedAt: null,
          deviceId: input.deviceId,
          version: 1,
        }));
        await tx.insert(pgTransactionGroupsTable).values(group);
        await tx.insert(pgTransactionsTable).values(lines);
        return { group, lines };
      });
    },
    async getById(userId: string, id: string) {
      const groups = await db
        .select()
        .from(pgTransactionGroupsTable)
        .where(
          and(
            eq(pgTransactionGroupsTable.userId, userId),
            eq(pgTransactionGroupsTable.id, id),
            isNull(pgTransactionGroupsTable.deletedAt),
          ),
        )
        .limit(1);
      const group = groups[0];
      if (!group) return null;
      const lines = await db
        .select()
        .from(pgTransactionsTable)
        .where(
          and(
            eq(pgTransactionsTable.userId, userId),
            eq(pgTransactionsTable.splitGroupId, id),
            isNull(pgTransactionsTable.deletedAt),
          ),
        );
      return { group, lines };
    },
  };
}
