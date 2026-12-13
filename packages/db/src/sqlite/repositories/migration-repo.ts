import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  classifyLegacyTransactionCandidate,
  LEGACY_CATEGORY_MAP,
  ValidationError,
  type LegacyClassificationSuggestion,
} from '@tallyo/core';
import { categoriesTable, transactionsTable } from '../schema.js';
import { appendChangeLog, type RepoContext } from './context.js';

const ApplyBatchInputSchema = z.object({
  decisions: z
    .array(
      z.object({
        transactionId: z.string().min(1),
        categoryId: z.string().min(1),
      }),
    )
    .min(1)
    .max(500),
});

/** One historical transaction awaiting legacy category migration review. */
export interface LegacyMigrationCandidateRow {
  transactionId: string;
  occurredOn: string;
  merchant: string | null;
  note: string | null;
  amountMinor: number;
  currentCategoryId: string | null;
  currentCategoryName: string;
  suggestion: LegacyClassificationSuggestion;
}

/** Summary + candidate rows for legacy-to-v4 taxonomy migration. */
export interface LegacyMigrationPreview {
  totalTransactionsScanned: number;
  candidateCount: number;
  highConfidenceCount: number;
  reviewRequiredCount: number;
  items: LegacyMigrationCandidateRow[];
}

/** Repository for inspecting and applying reversible legacy category migration batches. */
export function createMigrationRepo(ctx: RepoContext) {
  return {
    /** Preview legacy-category transactions and recommended v4 canonical category mappings. */
    async previewLegacyCategoryMigration(): Promise<LegacyMigrationPreview> {
      const [categories, transactions] = await Promise.all([
        ctx.db.select().from(categoriesTable).where(isNull(categoriesTable.deletedAt)),
        ctx.db
          .select()
          .from(transactionsTable)
          .where(isNull(transactionsTable.deletedAt))
          .orderBy(desc(transactionsTable.occurredOn)),
      ]);
      const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
      const legacyNames = new Set(Object.keys(LEGACY_CATEGORY_MAP));
      const items: LegacyMigrationCandidateRow[] = [];

      for (const tx of transactions) {
        const currentCategory = tx.categoryId ? categoryById.get(tx.categoryId) : undefined;
        const currentCategoryName = currentCategory?.name ?? 'Uncategorized';
        const isLegacyName =
          legacyNames.has(currentCategoryName) ||
          (currentCategory?.isSystem === false &&
            (currentCategoryName === 'Train' ||
              currentCategoryName === 'Food' ||
              currentCategoryName === 'Extra' ||
              currentCategoryName === 'Travel' ||
              currentCategoryName === 'Gift' ||
              currentCategoryName === 'Groceries & Misc' ||
              currentCategoryName === 'Savings' ||
              currentCategoryName === '1RK GGN' ||
              currentCategoryName === 'Noida PG' ||
              currentCategoryName === 'Hotel'));

        if (!isLegacyName && tx.categoryId !== null) continue;

        const suggestion = classifyLegacyTransactionCandidate({
          legacyCategoryName: currentCategoryName,
          description: [tx.merchant, tx.note].filter(Boolean).join(' '),
          amountMinor: tx.amountMinor,
        });
        if (suggestion.targetCategoryId === tx.categoryId && tx.categoryId !== null) {
          continue;
        }
        items.push({
          transactionId: tx.id,
          occurredOn: tx.occurredOn,
          merchant: tx.merchant,
          note: tx.note,
          amountMinor: tx.amountMinor,
          currentCategoryId: tx.categoryId,
          currentCategoryName,
          suggestion,
        });
      }

      return {
        totalTransactionsScanned: transactions.length,
        candidateCount: items.length,
        highConfidenceCount: items.filter((item) => !item.suggestion.needsReview).length,
        reviewRequiredCount: items.filter((item) => item.suggestion.needsReview).length,
        items,
      };
    },

    /** Apply user-approved category reassignments in one atomic transaction with change_log entries. */
    async applyLegacyCategoryBatch(raw: unknown): Promise<{ updatedCount: number }> {
      const parsed = ApplyBatchInputSchema.safeParse(raw);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const uniqueDecisions = new Map<string, string>();
      for (const decision of parsed.data.decisions) {
        uniqueDecisions.set(decision.transactionId, decision.categoryId);
      }
      const txIds = [...uniqueDecisions.keys()];
      const categoryIds = [...new Set(uniqueDecisions.values())];
      const now = ctx.clock.now();
      let updatedCount = 0;

      await ctx.db.transaction(async (tx) => {
        const validCategories = await tx
          .select({ id: categoriesTable.id })
          .from(categoriesTable)
          .where(and(inArray(categoriesTable.id, categoryIds), isNull(categoriesTable.deletedAt)));
        const validCategorySet = new Set(validCategories.map((c) => c.id));
        for (const catId of categoryIds) {
          if (!validCategorySet.has(catId)) {
            throw new ValidationError(`Target category ${catId} does not exist or was deleted.`);
          }
        }

        const existingRows = await tx
          .select()
          .from(transactionsTable)
          .where(and(inArray(transactionsTable.id, txIds), isNull(transactionsTable.deletedAt)));

        for (const row of existingRows) {
          const nextCategoryId = uniqueDecisions.get(row.id);
          if (!nextCategoryId || row.categoryId === nextCategoryId) continue;
          const nextRow = {
            ...row,
            categoryId: nextCategoryId,
            updatedAt: now,
            version: row.version + 1,
            deviceId: ctx.deviceId,
          };
          await tx
            .update(transactionsTable)
            .set({
              categoryId: nextCategoryId,
              updatedAt: now,
              version: nextRow.version,
              deviceId: ctx.deviceId,
            })
            .where(eq(transactionsTable.id, row.id));
          await appendChangeLog(tx, {
            tableName: 'transactions',
            rowId: row.id,
            op: 'upsert',
            payload: nextRow,
            createdAt: now,
          });
          updatedCount += 1;
        }
      });

      return { updatedCount };
    },
  };
}
