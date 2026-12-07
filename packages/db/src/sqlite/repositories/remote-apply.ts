import { and, eq } from 'drizzle-orm';
import {
  accountsTable,
  budgetsTable,
  categoriesTable,
  goalsTable,
  merchantRulesTable,
  recurringRulesTable,
  tagsTable,
  transactionsTable,
  transactionTagsTable,
} from '../schema.js';
import type { TallyoSqliteDb } from '../connection.js';
import type { SyncedTableName } from './context.js';

/** Remote change envelope applied locally without emitting change_log entries. */
export interface RemoteChangeRecord {
  table: SyncedTableName;
  rowId: string;
  op: 'upsert' | 'delete';
  version: number;
  updatedAt: number;
  deviceId: string;
  data?: Record<string, unknown>;
}

function shouldApplyRemote(
  local: { updatedAt: number; deviceId: string; version?: number } | undefined,
  remote: { updatedAt: number; deviceId: string; version?: number },
): boolean {
  if (!local) return true;
  if (remote.updatedAt > local.updatedAt) return true;
  if (remote.updatedAt < local.updatedAt) return false;
  if (remote.deviceId === local.deviceId) {
    return (remote.version ?? 1) > (local.version ?? 1);
  }
  return remote.deviceId > local.deviceId;
}

/** Apply remote sync changes inside one local transaction without creating change_log entries. */
export async function applyRemoteChanges(
  db: TallyoSqliteDb,
  changes: readonly RemoteChangeRecord[],
): Promise<{ applied: number; skipped: number }> {
  let applied = 0;
  let skipped = 0;

  await db.transaction(async (tx) => {
    for (const change of changes) {
      const data = change.data ?? {};
      switch (change.table) {
        case 'accounts': {
          const existing = (
            await tx.select().from(accountsTable).where(eq(accountsTable.id, change.rowId)).limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(accountsTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(accountsTable.id, change.rowId));
            }
          } else {
            const row = {
              id: change.rowId,
              name: String(data.name ?? existing?.name ?? 'Account'),
              type: (data.type ??
                existing?.type ??
                'bank') as typeof accountsTable.$inferInsert.type,
              currency: String(data.currency ?? existing?.currency ?? 'INR'),
              openingBalanceMinor: Number(
                data.openingBalanceMinor ?? existing?.openingBalanceMinor ?? 0,
              ),
              archived: Boolean(data.archived ?? existing?.archived ?? false),
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(accountsTable)
              .values(row)
              .onConflictDoUpdate({ target: accountsTable.id, set: row });
          }
          applied++;
          break;
        }

        case 'categories': {
          const existing = (
            await tx
              .select()
              .from(categoriesTable)
              .where(eq(categoriesTable.id, change.rowId))
              .limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(categoriesTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(categoriesTable.id, change.rowId));
            }
          } else {
            const row = {
              id: change.rowId,
              name: String(data.name ?? existing?.name ?? 'Category'),
              parentId: (data.parentId as string | null | undefined) ?? null,
              kind: (data.kind ?? existing?.kind ?? 'expense') as 'expense' | 'income',
              icon: (data.icon as string | null | undefined) ?? null,
              color: (data.color as string | null | undefined) ?? null,
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(categoriesTable)
              .values(row)
              .onConflictDoUpdate({ target: categoriesTable.id, set: row });
          }
          applied++;
          break;
        }

        case 'recurring_rules': {
          const existing = (
            await tx
              .select()
              .from(recurringRulesTable)
              .where(eq(recurringRulesTable.id, change.rowId))
              .limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(recurringRulesTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(recurringRulesTable.id, change.rowId));
            }
          } else {
            const row = {
              id: change.rowId,
              templateJson: String(data.templateJson ?? existing?.templateJson ?? '{}'),
              frequency: (data.frequency ?? existing?.frequency ?? 'monthly') as
                'daily' | 'weekly' | 'monthly' | 'yearly',
              intervalN: Number(data.intervalN ?? existing?.intervalN ?? 1),
              nextDueOn: String(data.nextDueOn ?? existing?.nextDueOn ?? '2026-01-01'),
              endsOn: (data.endsOn as string | null | undefined) ?? null,
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(recurringRulesTable)
              .values(row)
              .onConflictDoUpdate({ target: recurringRulesTable.id, set: row });
          }
          applied++;
          break;
        }

        case 'transactions': {
          const existing = (
            await tx
              .select()
              .from(transactionsTable)
              .where(eq(transactionsTable.id, change.rowId))
              .limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(transactionsTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(transactionsTable.id, change.rowId));
            }
          } else {
            const row = {
              id: change.rowId,
              accountId: String(data.accountId ?? existing?.accountId ?? ''),
              categoryId: (data.categoryId as string | null | undefined) ?? null,
              amountMinor: Number(data.amountMinor ?? existing?.amountMinor ?? 0),
              currency: String(data.currency ?? existing?.currency ?? 'INR'),
              occurredOn: String(data.occurredOn ?? existing?.occurredOn ?? '2026-01-01'),
              merchant: (data.merchant as string | null | undefined) ?? null,
              note: (data.note as string | null | undefined) ?? null,
              transferGroupId: (data.transferGroupId as string | null | undefined) ?? null,
              recurringRuleId: (data.recurringRuleId as string | null | undefined) ?? null,
              source: (data.source ?? existing?.source ?? 'manual') as
                'manual' | 'import' | 'nl' | 'receipt' | 'recurring',
              aiCategoryConfidence:
                (data.aiCategoryConfidence as number | null | undefined) ?? null,
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(transactionsTable)
              .values(row)
              .onConflictDoUpdate({ target: transactionsTable.id, set: row });
          }
          applied++;
          break;
        }

        case 'tags': {
          const existingById = (
            await tx.select().from(tagsTable).where(eq(tagsTable.id, change.rowId)).limit(1)
          )[0];
          const tagName = String(data.name ?? existingById?.name ?? change.rowId);
          const existingByName =
            !existingById && change.op === 'upsert'
              ? (await tx.select().from(tagsTable).where(eq(tagsTable.name, tagName)).limit(1))[0]
              : undefined;
          const existing = existingById ?? existingByName;
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(tagsTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(tagsTable.id, existing.id));
            }
          } else {
            if (existingByName && existingByName.id !== change.rowId) {
              const oldLinks = await tx
                .select()
                .from(transactionTagsTable)
                .where(eq(transactionTagsTable.tagId, existingByName.id));
              await tx
                .delete(transactionTagsTable)
                .where(eq(transactionTagsTable.tagId, existingByName.id));
              await tx.delete(tagsTable).where(eq(tagsTable.id, existingByName.id));
              const row = {
                id: change.rowId,
                name: tagName,
                updatedAt: change.updatedAt,
                deletedAt: (data.deletedAt as number | null | undefined) ?? null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx.insert(tagsTable).values(row);
              for (const link of oldLinks) {
                await tx
                  .insert(transactionTagsTable)
                  .values({ transactionId: link.transactionId, tagId: change.rowId })
                  .onConflictDoNothing();
              }
            } else {
              const row = {
                id: change.rowId,
                name: tagName,
                updatedAt: change.updatedAt,
                deletedAt: (data.deletedAt as number | null | undefined) ?? null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(tagsTable)
                .values(row)
                .onConflictDoUpdate({ target: tagsTable.id, set: row });
            }
          }
          applied++;
          break;
        }

        case 'transaction_tags': {
          const transactionId = String(data.transactionId ?? change.rowId.split(':')[0] ?? '');
          const tagId = String(data.tagId ?? change.rowId.split(':')[1] ?? '');
          if (!transactionId || !tagId) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            await tx
              .delete(transactionTagsTable)
              .where(
                and(
                  eq(transactionTagsTable.transactionId, transactionId),
                  eq(transactionTagsTable.tagId, tagId),
                ),
              );
          } else {
            await tx
              .insert(transactionTagsTable)
              .values({ transactionId, tagId })
              .onConflictDoNothing();
          }
          applied++;
          break;
        }

        case 'budgets': {
          const existingById = (
            await tx.select().from(budgetsTable).where(eq(budgetsTable.id, change.rowId)).limit(1)
          )[0];
          const categoryId = String(data.categoryId ?? existingById?.categoryId ?? '');
          const month = String(data.month ?? existingById?.month ?? '2026-01');
          const existingByKey =
            !existingById && change.op === 'upsert' && categoryId
              ? (
                  await tx
                    .select()
                    .from(budgetsTable)
                    .where(
                      and(eq(budgetsTable.categoryId, categoryId), eq(budgetsTable.month, month)),
                    )
                    .limit(1)
                )[0]
              : undefined;
          const existing = existingById ?? existingByKey;
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(budgetsTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(budgetsTable.id, existing.id));
            }
          } else {
            if (existingByKey && existingByKey.id !== change.rowId) {
              await tx.delete(budgetsTable).where(eq(budgetsTable.id, existingByKey.id));
            }
            const row = {
              id: change.rowId,
              categoryId,
              month,
              limitMinor: Number(data.limitMinor ?? existing?.limitMinor ?? 0),
              rollover: Boolean(data.rollover ?? existing?.rollover ?? false),
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(budgetsTable)
              .values(row)
              .onConflictDoUpdate({ target: budgetsTable.id, set: row });
          }
          applied++;
          break;
        }

        case 'goals': {
          const existing = (
            await tx.select().from(goalsTable).where(eq(goalsTable.id, change.rowId)).limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(goalsTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(goalsTable.id, change.rowId));
            }
          } else {
            const row = {
              id: change.rowId,
              name: String(data.name ?? existing?.name ?? 'Goal'),
              targetMinor: Number(data.targetMinor ?? existing?.targetMinor ?? 0),
              savedMinor: Number(data.savedMinor ?? existing?.savedMinor ?? 0),
              dueOn: (data.dueOn as string | null | undefined) ?? null,
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(goalsTable)
              .values(row)
              .onConflictDoUpdate({ target: goalsTable.id, set: row });
          }
          applied++;
          break;
        }

        case 'merchant_rules': {
          const existing = (
            await tx
              .select()
              .from(merchantRulesTable)
              .where(eq(merchantRulesTable.id, change.rowId))
              .limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(merchantRulesTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(merchantRulesTable.id, change.rowId));
            }
          } else {
            const row = {
              id: change.rowId,
              pattern: String(data.pattern ?? existing?.pattern ?? ''),
              categoryId: String(data.categoryId ?? existing?.categoryId ?? ''),
              hits: Number(data.hits ?? existing?.hits ?? 0),
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(merchantRulesTable)
              .values(row)
              .onConflictDoUpdate({ target: merchantRulesTable.id, set: row });
          }
          applied++;
          break;
        }
      }
    }
  });

  return { applied, skipped };
}
