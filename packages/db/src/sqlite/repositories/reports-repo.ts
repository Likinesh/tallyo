import { and, desc, eq, gte, isNull, lte, ne, sql } from 'drizzle-orm';
import { MonthKeySchema, ValidationError, getMonthRange, shiftMonthKey } from '@tallyo/core';
import { accountsTable, categoriesTable, transactionsTable } from '../schema.js';
import type { TallyoSqliteDb } from '../connection.js';

/** Aggregated income, expense, and net totals for a calendar month. */
export interface MonthTotals {
  month: string;
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
  transactionCount: number;
}

/** Category spending breakdown row. */
export interface CategoryBreakdownItem {
  categoryId: string | null;
  categoryName: string;
  totalMinor: number;
  transactionCount: number;
}

/** Monthly trend series point. */
export interface TrendPoint {
  month: string;
  incomeMinor: number;
  expenseMinor: number;
}

/** Top merchant spend summary row. */
export interface TopMerchantItem {
  merchant: string;
  totalMinor: number;
  transactionCount: number;
}

/** Repository for indexed SQL dashboard & reporting queries (FR-06). */
export function createReportsRepo(db: TallyoSqliteDb) {
  return {
    /** Compute income, expense, and net totals for a YYYY-MM month excluding transfers. */
    async getMonthTotals(month: string): Promise<MonthTotals> {
      const parsed = MonthKeySchema.safeParse(month);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const { start, end } = getMonthRange(month);

      const rows = await db
        .select({
          incomeMinor:
            sql<number>`coalesce(sum(case when ${transactionsTable.amountMinor} > 0 then ${transactionsTable.amountMinor} else 0 end), 0)`.as(
              'income_minor',
            ),
          expenseMinor:
            sql<number>`coalesce(sum(case when ${transactionsTable.amountMinor} < 0 then abs(${transactionsTable.amountMinor}) else 0 end), 0)`.as(
              'expense_minor',
            ),
          txCount: sql<number>`count(*)`.as('tx_count'),
        })
        .from(transactionsTable)
        .innerJoin(accountsTable, eq(transactionsTable.accountId, accountsTable.id))
        .where(
          and(
            isNull(transactionsTable.deletedAt),
            ne(accountsTable.type, 'investment'),
            isNull(transactionsTable.transferGroupId),
            gte(transactionsTable.occurredOn, start),
            lte(transactionsTable.occurredOn, end),
          ),
        );

      const row = rows[0];
      const incomeMinor = Number(row?.incomeMinor ?? 0);
      const expenseMinor = Number(row?.expenseMinor ?? 0);
      return {
        month,
        incomeMinor,
        expenseMinor,
        netMinor: incomeMinor - expenseMinor,
        transactionCount: Number(row?.txCount ?? 0),
      };
    },

    /** Compute expense breakdown grouped by category for a YYYY-MM month. */
    async getCategoryBreakdown(month: string): Promise<CategoryBreakdownItem[]> {
      const parsed = MonthKeySchema.safeParse(month);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const { start, end } = getMonthRange(month);

      const rows = await db
        .select({
          categoryId: transactionsTable.categoryId,
          categoryName: sql<string>`coalesce(${categoriesTable.name}, 'Uncategorized')`.as(
            'category_name',
          ),
          totalMinor: sql<number>`coalesce(sum(abs(${transactionsTable.amountMinor})), 0)`.as(
            'total_minor',
          ),
          txCount: sql<number>`count(*)`.as('tx_count'),
        })
        .from(transactionsTable)
        .innerJoin(accountsTable, eq(transactionsTable.accountId, accountsTable.id))
        .leftJoin(categoriesTable, eq(transactionsTable.categoryId, categoriesTable.id))
        .where(
          and(
            isNull(transactionsTable.deletedAt),
            ne(accountsTable.type, 'investment'),
            isNull(transactionsTable.transferGroupId),
            gte(transactionsTable.occurredOn, start),
            lte(transactionsTable.occurredOn, end),
            sql`${transactionsTable.amountMinor} < 0`,
          ),
        )
        .groupBy(transactionsTable.categoryId, categoriesTable.name)
        .orderBy(desc(sql`total_minor`));

      return rows.map((r) => ({
        categoryId: r.categoryId,
        categoryName: r.categoryName,
        totalMinor: Number(r.totalMinor ?? 0),
        transactionCount: Number(r.txCount ?? 0),
      }));
    },

    /** Compute monthly income vs expense trend series ending at endMonth. */
    async getTrendSeries(endMonth: string, monthsCount = 6): Promise<TrendPoint[]> {
      const parsed = MonthKeySchema.safeParse(endMonth);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      if (!Number.isInteger(monthsCount) || monthsCount <= 0 || monthsCount > 36) {
        throw new ValidationError('monthsCount must be between 1 and 36');
      }

      const startMonth = shiftMonthKey(endMonth, -(monthsCount - 1));
      const { start } = getMonthRange(startMonth);
      const { end } = getMonthRange(endMonth);

      const rows = await db
        .select({
          month: sql<string>`substr(${transactionsTable.occurredOn}, 1, 7)`.as('month'),
          incomeMinor:
            sql<number>`coalesce(sum(case when ${transactionsTable.amountMinor} > 0 then ${transactionsTable.amountMinor} else 0 end), 0)`.as(
              'income_minor',
            ),
          expenseMinor:
            sql<number>`coalesce(sum(case when ${transactionsTable.amountMinor} < 0 then abs(${transactionsTable.amountMinor}) else 0 end), 0)`.as(
              'expense_minor',
            ),
        })
        .from(transactionsTable)
        .innerJoin(accountsTable, eq(transactionsTable.accountId, accountsTable.id))
        .where(
          and(
            isNull(transactionsTable.deletedAt),
            ne(accountsTable.type, 'investment'),
            isNull(transactionsTable.transferGroupId),
            gte(transactionsTable.occurredOn, start),
            lte(transactionsTable.occurredOn, end),
          ),
        )
        .groupBy(sql`substr(${transactionsTable.occurredOn}, 1, 7)`);

      const byMonth = new Map<string, { incomeMinor: number; expenseMinor: number }>();
      for (const r of rows) {
        byMonth.set(r.month, {
          incomeMinor: Number(r.incomeMinor ?? 0),
          expenseMinor: Number(r.expenseMinor ?? 0),
        });
      }

      const series: TrendPoint[] = [];
      for (let i = 0; i < monthsCount; i++) {
        const m = shiftMonthKey(startMonth, i);
        const point = byMonth.get(m) ?? { incomeMinor: 0, expenseMinor: 0 };
        series.push({ month: m, ...point });
      }
      return series;
    },

    /** Return top merchants by total expense spend for a YYYY-MM month. */
    async getTopMerchants(month: string, limit = 5): Promise<TopMerchantItem[]> {
      const parsed = MonthKeySchema.safeParse(month);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const { start, end } = getMonthRange(month);

      const rows = await db
        .select({
          merchant: sql<string>`coalesce(${transactionsTable.merchant}, 'Unknown')`.as(
            'merchant_name',
          ),
          totalMinor: sql<number>`coalesce(sum(abs(${transactionsTable.amountMinor})), 0)`.as(
            'total_minor',
          ),
          txCount: sql<number>`count(*)`.as('tx_count'),
        })
        .from(transactionsTable)
        .innerJoin(accountsTable, eq(transactionsTable.accountId, accountsTable.id))
        .where(
          and(
            isNull(transactionsTable.deletedAt),
            ne(accountsTable.type, 'investment'),
            isNull(transactionsTable.transferGroupId),
            gte(transactionsTable.occurredOn, start),
            lte(transactionsTable.occurredOn, end),
            sql`${transactionsTable.amountMinor} < 0`,
          ),
        )
        .groupBy(sql`coalesce(${transactionsTable.merchant}, 'Unknown')`)
        .orderBy(desc(sql`total_minor`))
        .limit(limit);

      return rows.map((r) => ({
        merchant: r.merchant,
        totalMinor: Number(r.totalMinor ?? 0),
        transactionCount: Number(r.txCount ?? 0),
      }));
    },
  };
}
