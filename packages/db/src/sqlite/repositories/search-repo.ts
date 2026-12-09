import { and, desc, eq, gte, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { LocalDateSchema, MinorUnitsSchema, ValidationError, type Transaction } from '@tallyo/core';
import { transactionsTable } from '../schema.js';
import type { TallyoSqliteDb } from '../connection.js';

const SearchTransactionsFilterSchema = z.object({
  text: z.string().trim().max(120).optional(),
  fromDate: LocalDateSchema.optional(),
  toDate: LocalDateSchema.optional(),
  categoryId: z.string().min(1).optional(),
  accountId: z.string().min(1).optional(),
  minAmountMinor: MinorUnitsSchema.optional(),
  maxAmountMinor: MinorUnitsSchema.optional(),
  absMinAmountMinor: MinorUnitsSchema.nonnegative().optional(),
  uncategorizedOnly: z.boolean().optional(),
  limit: z.number().int().min(1).max(200).default(50),
  offset: z.number().int().min(0).default(0),
});

/** Search and pagination filter input for transactions (FR-07). */
export type SearchTransactionsFilter = z.input<typeof SearchTransactionsFilterSchema>;

/** Paginated transaction search result. */
export interface SearchTransactionsResult {
  items: Transaction[];
  totalCount: number;
  hasMore: boolean;
}

/** Repository for fast indexed transaction search and filtering (FR-07). */
export function createSearchRepo(db: TallyoSqliteDb) {
  return {
    /** Filter non-deleted transactions by text, date, category, account, and amount with pagination. */
    async searchTransactions(
      rawFilter: SearchTransactionsFilter = {},
    ): Promise<SearchTransactionsResult> {
      const parsed = SearchTransactionsFilterSchema.safeParse(rawFilter);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const filter = parsed.data;

      const conditions: SQL[] = [isNull(transactionsTable.deletedAt)];

      if (filter.fromDate) {
        conditions.push(gte(transactionsTable.occurredOn, filter.fromDate));
      }
      if (filter.toDate) {
        conditions.push(lte(transactionsTable.occurredOn, filter.toDate));
      }
      if (filter.categoryId) {
        conditions.push(eq(transactionsTable.categoryId, filter.categoryId));
      }
      if (filter.accountId) {
        conditions.push(eq(transactionsTable.accountId, filter.accountId));
      }
      if (filter.minAmountMinor !== undefined) {
        conditions.push(gte(transactionsTable.amountMinor, filter.minAmountMinor));
      }
      if (filter.maxAmountMinor !== undefined) {
        conditions.push(lte(transactionsTable.amountMinor, filter.maxAmountMinor));
      }
      if (filter.absMinAmountMinor !== undefined) {
        const threshold = Math.abs(filter.absMinAmountMinor);
        const absCond = or(
          lte(transactionsTable.amountMinor, -threshold),
          gte(transactionsTable.amountMinor, threshold),
        );
        if (absCond) {
          conditions.push(absCond);
        }
      }
      if (filter.uncategorizedOnly) {
        conditions.push(isNull(transactionsTable.categoryId));
      }
      if (filter.text && filter.text.length > 0) {
        const escaped = filter.text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
        const pattern = `%${escaped}%`;
        // SQLite LIKE is ASCII case-insensitive natively; avoiding lower(coalesce(...)) prevents per-row allocations at 100k rows.
        const textCond = or(
          sql`${transactionsTable.merchant} like ${pattern} escape '\\'`,
          sql`${transactionsTable.note} like ${pattern} escape '\\'`,
        );
        if (textCond) {
          conditions.push(textCond);
        }
      }

      const whereClause = and(...conditions);

      const [items, countRows] = await Promise.all([
        db
          .select()
          .from(transactionsTable)
          .where(whereClause)
          .orderBy(desc(transactionsTable.occurredOn), desc(transactionsTable.updatedAt))
          .limit(filter.limit)
          .offset(filter.offset),
        db
          .select({ totalCount: sql<number>`count(*)`.as('total_count') })
          .from(transactionsTable)
          .where(whereClause),
      ]);

      const totalCount = Number(countRows[0]?.totalCount ?? 0);
      return {
        items,
        totalCount,
        hasMore: filter.offset + items.length < totalCount,
      };
    },
  };
}
