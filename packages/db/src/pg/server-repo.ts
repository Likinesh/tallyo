import { and, asc, eq, gt, isNull, ne } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import {
  pgHousingAgreementsTable,
  pgHousingBillItemsTable,
  pgHousingBillsTable,
  pgHousingChargeDefinitionsTable,
  pgHousingDepositsTable,
  pgHousingMeterReadingsTable,
  pgHousingPaymentAllocationsTable,
  pgHousingPaymentsTable,
  pgTransactionGroupsTable,
} from './housing-schema.js';
import {
  pgAccountsTable,
  pgAiCacheTable,
  pgAiUsageDailyTable,
  pgBudgetsTable,
  pgCategoriesTable,
  pgDevicesTable,
  pgGoalsTable,
  pgMerchantRulesTable,
  pgRecurringRulesTable,
  pgServerChangesTable,
  pgSessionsTable,
  pgTagsTable,
  pgTransactionsTable,
  pgTransactionTagsTable,
  pgUsersTable,
  type PgSchema,
} from './schema.js';

/** Generic Drizzle Postgres database handle (works with PGlite, Neon, and node-postgres). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type TallyoPgDb = PgDatabase<any, PgSchema>;

/** Server-side user-scoped queries ensuring every query filters by userId. */
export function createPgServerRepo(db: TallyoPgDb) {
  return {
    /** Register or update a user's device record. */
    async registerDevice(params: {
      userId: string;
      deviceId: string;
      name: string;
      platform?: string;
    }) {
      const now = new Date();
      await db
        .insert(pgDevicesTable)
        .values({
          id: params.deviceId,
          userId: params.userId,
          name: params.name,
          platform: params.platform ?? 'unknown',
          lastSeenAt: now,
        })
        .onConflictDoUpdate({
          target: pgDevicesTable.id,
          set: {
            name: params.name,
            platform: params.platform ?? 'unknown',
            lastSeenAt: now,
            revokedAt: null,
          },
          where: eq(pgDevicesTable.userId, params.userId),
        });

      const rows = await db
        .select()
        .from(pgDevicesTable)
        .where(
          and(eq(pgDevicesTable.id, params.deviceId), eq(pgDevicesTable.userId, params.userId)),
        )
        .limit(1);
      return rows[0] ?? null;
    },

    /** List active devices owned by a user. */
    async listDevices(userId: string) {
      return db
        .select()
        .from(pgDevicesTable)
        .where(and(eq(pgDevicesTable.userId, userId), isNull(pgDevicesTable.revokedAt)));
    },

    /** Rename an owned device cleanly (F-20 / SEC-5). */
    async renameDevice(params: { userId: string; deviceId: string; name: string }) {
      await db
        .update(pgDevicesTable)
        .set({ name: params.name.trim() })
        .where(
          and(eq(pgDevicesTable.id, params.deviceId), eq(pgDevicesTable.userId, params.userId)),
        );
      const rows = await db
        .select()
        .from(pgDevicesTable)
        .where(
          and(eq(pgDevicesTable.id, params.deviceId), eq(pgDevicesTable.userId, params.userId)),
        )
        .limit(1);
      return rows[0] ?? null;
    },

    /** Revoke a specific device owned by a user (F-20 / SEC-5). */
    async revokeDevice(params: { userId: string; deviceId: string }) {
      await db
        .update(pgDevicesTable)
        .set({ revokedAt: new Date() })
        .where(
          and(eq(pgDevicesTable.id, params.deviceId), eq(pgDevicesTable.userId, params.userId)),
        );
    },

    /** Revoke all user sessions and optionally mark all devices revoked ("Sign out everywhere"). */
    async revokeAllSessionsAndDevices(userId: string) {
      await db.transaction(async (tx) => {
        await tx.delete(pgSessionsTable).where(eq(pgSessionsTable.userId, userId));
        await tx
          .update(pgDevicesTable)
          .set({ revokedAt: new Date() })
          .where(and(eq(pgDevicesTable.userId, userId), isNull(pgDevicesTable.revokedAt)));
      });
    },

    /** Fetch user's accounts strictly filtered by userId. */
    async listAccounts(userId: string) {
      return db
        .select()
        .from(pgAccountsTable)
        .where(and(eq(pgAccountsTable.userId, userId), isNull(pgAccountsTable.deletedAt)));
    },

    /** Fetch user's transactions strictly filtered by userId. */
    async listTransactions(userId: string) {
      return db
        .select()
        .from(pgTransactionsTable)
        .where(and(eq(pgTransactionsTable.userId, userId), isNull(pgTransactionsTable.deletedAt)));
    },

    /** Pull server changes for userId after cursor, excluding requestingDeviceId. */
    async pullChanges(params: {
      userId: string;
      cursor: number;
      limit: number;
      requestingDeviceId: string;
    }) {
      const rows = await db
        .select()
        .from(pgServerChangesTable)
        .where(
          and(
            eq(pgServerChangesTable.userId, params.userId),
            gt(pgServerChangesTable.serverSeq, params.cursor),
            ne(pgServerChangesTable.deviceId, params.requestingDeviceId),
          ),
        )
        .orderBy(asc(pgServerChangesTable.serverSeq))
        .limit(params.limit + 1);

      const hasMore = rows.length > params.limit;
      const sliced = hasMore ? rows.slice(0, params.limit) : rows;
      const lastSeq = sliced.at(-1)?.serverSeq ?? params.cursor;
      return {
        rows: sliced,
        nextCursor: lastSeq,
        hasMore,
      };
    },

    /** Return full user-scoped snapshot across all synced tables for new device bootstrap. */
    async getSnapshot(userId: string) {
      const [
        accounts,
        categories,
        transactionGroups,
        recurringRules,
        transactions,
        tags,
        transactionTags,
        budgets,
        goals,
        merchantRules,
        housingAgreements,
        housingChargeDefinitions,
        housingMeterReadings,
        housingBills,
        housingBillItems,
        housingPayments,
        housingPaymentAllocations,
        housingDeposits,
        latestSeqRows,
      ] = await Promise.all([
        db.select().from(pgAccountsTable).where(eq(pgAccountsTable.userId, userId)),
        db.select().from(pgCategoriesTable).where(eq(pgCategoriesTable.userId, userId)),
        db
          .select()
          .from(pgTransactionGroupsTable)
          .where(eq(pgTransactionGroupsTable.userId, userId)),
        db.select().from(pgRecurringRulesTable).where(eq(pgRecurringRulesTable.userId, userId)),
        db.select().from(pgTransactionsTable).where(eq(pgTransactionsTable.userId, userId)),
        db.select().from(pgTagsTable).where(eq(pgTagsTable.userId, userId)),
        db.select().from(pgTransactionTagsTable).where(eq(pgTransactionTagsTable.userId, userId)),
        db.select().from(pgBudgetsTable).where(eq(pgBudgetsTable.userId, userId)),
        db.select().from(pgGoalsTable).where(eq(pgGoalsTable.userId, userId)),
        db.select().from(pgMerchantRulesTable).where(eq(pgMerchantRulesTable.userId, userId)),
        db
          .select()
          .from(pgHousingAgreementsTable)
          .where(eq(pgHousingAgreementsTable.userId, userId)),
        db
          .select()
          .from(pgHousingChargeDefinitionsTable)
          .where(eq(pgHousingChargeDefinitionsTable.userId, userId)),
        db
          .select()
          .from(pgHousingMeterReadingsTable)
          .where(eq(pgHousingMeterReadingsTable.userId, userId)),
        db.select().from(pgHousingBillsTable).where(eq(pgHousingBillsTable.userId, userId)),
        db.select().from(pgHousingBillItemsTable).where(eq(pgHousingBillItemsTable.userId, userId)),
        db.select().from(pgHousingPaymentsTable).where(eq(pgHousingPaymentsTable.userId, userId)),
        db
          .select()
          .from(pgHousingPaymentAllocationsTable)
          .where(eq(pgHousingPaymentAllocationsTable.userId, userId)),
        db.select().from(pgHousingDepositsTable).where(eq(pgHousingDepositsTable.userId, userId)),
        db
          .select({ serverSeq: pgServerChangesTable.serverSeq })
          .from(pgServerChangesTable)
          .where(eq(pgServerChangesTable.userId, userId))
          .orderBy(asc(pgServerChangesTable.serverSeq)),
      ]);

      const snapshotSeq = latestSeqRows.at(-1)?.serverSeq ?? 0;

      return {
        snapshotSeq,
        accounts,
        categories,
        transactionGroups,
        recurringRules,
        transactions,
        tags,
        transactionTags,
        budgets,
        goals,
        merchantRules,
        housingAgreements,
        housingChargeDefinitions,
        housingMeterReadings,
        housingBills,
        housingBillItems,
        housingPayments,
        housingPaymentAllocations,
        housingDeposits,
      };
    },

    /** Read cached AI response by key if present. */
    async getAiCache(cacheKey: string): Promise<string | null> {
      const rows = await db
        .select()
        .from(pgAiCacheTable)
        .where(eq(pgAiCacheTable.cacheKey, cacheKey))
        .limit(1);
      return rows[0]?.responseJson ?? null;
    },

    /** Store cached AI response by key. */
    async setAiCache(cacheKey: string, endpoint: string, responseJson: string): Promise<void> {
      await db
        .insert(pgAiCacheTable)
        .values({ cacheKey, endpoint, responseJson })
        .onConflictDoUpdate({
          target: pgAiCacheTable.cacheKey,
          set: { responseJson },
        });
    },

    /** Atomically check and increment daily AI quota for a user (limit 10/day). */
    async consumeAiDailyQuota(
      userId: string,
      usageDate: string,
      dailyLimit = 10,
    ): Promise<boolean> {
      return db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(pgAiUsageDailyTable)
          .where(
            and(
              eq(pgAiUsageDailyTable.userId, userId),
              eq(pgAiUsageDailyTable.usageDate, usageDate),
            ),
          )
          .limit(1);
        const current = rows[0]?.callCount ?? 0;
        if (current >= dailyLimit) {
          return false;
        }
        await tx
          .insert(pgAiUsageDailyTable)
          .values({ userId, usageDate, callCount: current + 1 })
          .onConflictDoUpdate({
            target: [pgAiUsageDailyTable.userId, pgAiUsageDailyTable.usageDate],
            set: { callCount: current + 1 },
          });
        return true;
      });
    },

    /** Permanently delete a user account and all cascaded data (security checklist). */
    async deleteUserAccount(userId: string): Promise<void> {
      await db.delete(pgUsersTable).where(eq(pgUsersTable.id, userId));
    },
  };
}
