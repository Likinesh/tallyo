import { and, eq } from 'drizzle-orm';
import {
  CATEGORY_MASTER,
  CONSOLIDATED_CATEGORY_REMAP,
  CONSOLIDATED_PARENT_REMAP,
} from '../../category-master.js';
import {
  housingAgreementsTable,
  housingBillItemsTable,
  housingBillsTable,
  housingChargeDefinitionsTable,
  housingDepositsTable,
  housingMeterReadingsTable,
  housingPaymentAllocationsTable,
  housingPaymentsTable,
} from '../housing-schema.js';
import {
  accountsTable,
  budgetsTable,
  categoriesTable,
  goalsTable,
  merchantRulesTable,
  recurringRulesTable,
  tagsTable,
  transactionGroupsTable,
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
  local: { updatedAt: number; deviceId?: string; version?: number } | undefined,
  remote: { updatedAt: number; deviceId: string; version?: number },
): boolean {
  if (!local) return true;
  if (remote.updatedAt > local.updatedAt) return true;
  if (remote.updatedAt < local.updatedAt) return false;
  if (local.deviceId && remote.deviceId === local.deviceId) {
    return (remote.version ?? 1) > (local.version ?? 1);
  }
  return local.deviceId ? remote.deviceId > local.deviceId : false;
}

function toJsonText(val: unknown): string {
  if (typeof val === 'string') return val;
  return JSON.stringify(val ?? {});
}

const MISCELLANEOUS_CATEGORY_ID = '0192f0c4-0000-7000-8000-000000000118';
const RETIRED_CATEGORY_MAP = new Map<string, string>(CONSOLIDATED_CATEGORY_REMAP);
const PARENT_REMAP_MAP = new Map<string, string>(CONSOLIDATED_PARENT_REMAP);
const MASTER_CATEGORY_MAP = new Map(CATEGORY_MASTER.map((cat) => [cat.id, cat]));

const TABLE_APPLY_ORDER: Record<SyncedTableName, number> = {
  accounts: 1,
  categories: 2,
  recurring_rules: 4,
  tags: 5,
  transaction_groups: 6,
  transactions: 7,
  transaction_tags: 8,
  budgets: 9,
  goals: 10,
  merchant_rules: 11,
  housing_agreements: 12,
  housing_charge_definitions: 13,
  housing_meter_readings: 14,
  housing_bills: 15,
  housing_bill_items: 16,
  housing_payments: 17,
  housing_payment_allocations: 18,
  housing_deposits: 19,
};

function getApplyRank(change: RemoteChangeRecord): number {
  if (change.table === 'categories') {
    const hasParent = Boolean(change.data && change.data.parentId);
    return hasParent ? 3 : 2;
  }
  return TABLE_APPLY_ORDER[change.table] ?? 99;
}

function sortRemoteChangesForApply(changes: readonly RemoteChangeRecord[]): RemoteChangeRecord[] {
  return [...changes].sort((a, b) => getApplyRank(a) - getApplyRank(b));
}

function remapCategoryId(rawId: string | null | undefined): string | null {
  if (!rawId) return null;
  return RETIRED_CATEGORY_MAP.get(rawId) ?? rawId;
}

function remapParentCategoryId(rawParentId: string | null | undefined): string | null {
  if (!rawParentId) return null;
  const explicit = PARENT_REMAP_MAP.get(rawParentId);
  if (explicit) return explicit;
  const retiredTarget = RETIRED_CATEGORY_MAP.get(rawParentId);
  if (retiredTarget) {
    const master = MASTER_CATEGORY_MAP.get(retiredTarget);
    return master?.parentId ?? retiredTarget;
  }
  return rawParentId;
}

type SqliteTx = Parameters<Parameters<TallyoSqliteDb['transaction']>[0]>[0];

async function ensureAccountExists(
  tx: SqliteTx,
  accountId: string,
  currency: string,
  deviceId: string,
): Promise<boolean> {
  if (!accountId) return false;
  const existing = (
    await tx
      .select({ id: accountsTable.id })
      .from(accountsTable)
      .where(eq(accountsTable.id, accountId))
      .limit(1)
  )[0];
  if (existing) return true;
  await tx
    .insert(accountsTable)
    .values({
      id: accountId,
      name: 'Synced Account',
      type: 'bank',
      currency: currency || 'INR',
      openingBalanceMinor: 0,
      archived: false,
      updatedAt: 0,
      deletedAt: null,
      deviceId,
      version: 0,
    })
    .onConflictDoNothing();
  return true;
}

async function resolveLocalCategoryId(
  tx: SqliteTx,
  rawCategoryId: string | null | undefined,
  requiredFallbackId?: string,
): Promise<string | null> {
  const candidates = [remapCategoryId(rawCategoryId), requiredFallbackId ?? null].filter(
    (id): id is string => Boolean(id),
  );
  for (const candidate of candidates) {
    const existing = (
      await tx
        .select({ id: categoriesTable.id })
        .from(categoriesTable)
        .where(eq(categoriesTable.id, candidate))
        .limit(1)
    )[0];
    if (existing) return existing.id;
    const master = MASTER_CATEGORY_MAP.get(candidate);
    if (master) {
      if (master.parentId) {
        const parentMaster = MASTER_CATEGORY_MAP.get(master.parentId);
        if (parentMaster) {
          await tx
            .insert(categoriesTable)
            .values({
              id: parentMaster.id,
              name: parentMaster.name,
              parentId: null,
              kind: parentMaster.kind,
              icon: parentMaster.icon,
              color: parentMaster.color,
              isSystem: true,
              updatedAt: 0,
              deletedAt: null,
              deviceId: '0192f0c4-0000-7000-8000-000000000000',
              version: 1,
            })
            .onConflictDoNothing();
        }
      }
      await tx
        .insert(categoriesTable)
        .values({
          id: master.id,
          name: master.name,
          parentId: master.parentId,
          kind: master.kind,
          icon: master.icon,
          color: master.color,
          isSystem: true,
          updatedAt: 0,
          deletedAt: null,
          deviceId: '0192f0c4-0000-7000-8000-000000000000',
          version: 1,
        })
        .onConflictDoNothing();
      return master.id;
    }
  }
  return null;
}

/** Apply remote sync changes inside one local transaction without creating change_log entries. */
export async function applyRemoteChanges(
  db: TallyoSqliteDb,
  changes: readonly RemoteChangeRecord[],
): Promise<{ applied: number; skipped: number }> {
  let applied = 0;
  let skipped = 0;
  const orderedChanges = sortRemoteChangesForApply(changes);

  await db.transaction(async (tx) => {
    for (const change of orderedChanges) {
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
          if (change.op === 'upsert' && RETIRED_CATEGORY_MAP.has(change.rowId)) {
            skipped++;
            break;
          }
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
            const parentId = remapParentCategoryId(data.parentId as string | null | undefined);
            const row = {
              id: change.rowId,
              name: String(data.name ?? existing?.name ?? 'Category'),
              parentId,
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
            const accountId = String(data.accountId ?? existing?.accountId ?? '');
            const currency = String(data.currency ?? existing?.currency ?? 'INR');
            if (!(await ensureAccountExists(tx, accountId, currency, change.deviceId))) {
              skipped++;
              break;
            }
            const categoryId = await resolveLocalCategoryId(
              tx,
              (data.categoryId as string | null | undefined) ?? null,
            );
            const rawRecurringId = (data.recurringRuleId as string | null | undefined) ?? null;
            const recurringRuleId = rawRecurringId
              ? ((
                  await tx
                    .select({ id: recurringRulesTable.id })
                    .from(recurringRulesTable)
                    .where(eq(recurringRulesTable.id, rawRecurringId))
                    .limit(1)
                )[0]?.id ?? null)
              : null;
            const row = {
              id: change.rowId,
              accountId,
              categoryId,
              amountMinor: Number(data.amountMinor ?? existing?.amountMinor ?? 0),
              currency,
              occurredOn: String(data.occurredOn ?? existing?.occurredOn ?? '2026-01-01'),
              merchant: (data.merchant as string | null | undefined) ?? null,
              note: (data.note as string | null | undefined) ?? null,
              transferGroupId: (data.transferGroupId as string | null | undefined) ?? null,
              splitGroupId: (data.splitGroupId as string | null | undefined) ?? null,
              recurringRuleId,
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
            const txExists = (
              await tx
                .select({ id: transactionsTable.id })
                .from(transactionsTable)
                .where(eq(transactionsTable.id, transactionId))
                .limit(1)
            )[0];
            const tagExists = (
              await tx
                .select({ id: tagsTable.id })
                .from(tagsTable)
                .where(eq(tagsTable.id, tagId))
                .limit(1)
            )[0];
            if (!txExists || !tagExists) {
              skipped++;
              break;
            }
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
          const resolvedCategoryId = await resolveLocalCategoryId(
            tx,
            String(data.categoryId ?? existingById?.categoryId ?? ''),
            MISCELLANEOUS_CATEGORY_ID,
          );
          if (!resolvedCategoryId) {
            skipped++;
            break;
          }
          const categoryId = resolvedCategoryId;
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
            const resolvedCategoryId = await resolveLocalCategoryId(
              tx,
              String(data.categoryId ?? existing?.categoryId ?? ''),
              MISCELLANEOUS_CATEGORY_ID,
            );
            if (!resolvedCategoryId) {
              skipped++;
              break;
            }
            const row = {
              id: change.rowId,
              pattern: String(data.pattern ?? existing?.pattern ?? ''),
              categoryId: resolvedCategoryId,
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

        case 'transaction_groups': {
          const existing = (
            await tx
              .select()
              .from(transactionGroupsTable)
              .where(eq(transactionGroupsTable.id, change.rowId))
              .limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(transactionGroupsTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(transactionGroupsTable.id, change.rowId));
            }
          } else {
            const accountId = String(data.accountId ?? existing?.accountId ?? '');
            const currency = String(data.currency ?? existing?.currency ?? 'INR');
            if (!(await ensureAccountExists(tx, accountId, currency, change.deviceId))) {
              skipped++;
              break;
            }
            const row = {
              id: change.rowId,
              accountId,
              totalMinor: Number(data.totalMinor ?? existing?.totalMinor ?? 0),
              currency,
              occurredOn: String(data.occurredOn ?? existing?.occurredOn ?? '2026-01-01'),
              merchant: (data.merchant as string | null | undefined) ?? null,
              note: (data.note as string | null | undefined) ?? null,
              source: String(data.source ?? existing?.source ?? 'manual'),
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(transactionGroupsTable)
              .values(row)
              .onConflictDoUpdate({ target: transactionGroupsTable.id, set: row });
          }
          applied++;
          break;
        }

        case 'housing_agreements': {
          const existing = (
            await tx
              .select()
              .from(housingAgreementsTable)
              .where(eq(housingAgreementsTable.id, change.rowId))
              .limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(housingAgreementsTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(housingAgreementsTable.id, change.rowId));
            }
          } else {
            const row = {
              id: change.rowId,
              propertyName: String(data.propertyName ?? existing?.propertyName ?? 'Property'),
              address: (data.address as string | null | undefined) ?? null,
              occupancyType: (data.occupancyType ??
                existing?.occupancyType ??
                'rental') as typeof housingAgreementsTable.$inferInsert.occupancyType,
              status: (data.status ??
                existing?.status ??
                'active') as typeof housingAgreementsTable.$inferInsert.status,
              startOn: (data.startOn as string | null | undefined) ?? null,
              endOn: (data.endOn as string | null | undefined) ?? null,
              rentDueDay: (data.rentDueDay as number | null | undefined) ?? null,
              billingCycleMode: (data.billingCycleMode ??
                existing?.billingCycleMode ??
                'unconfigured') as typeof housingAgreementsTable.$inferInsert.billingCycleMode,
              billingCycleConfirmed: Boolean(
                data.billingCycleConfirmed ?? existing?.billingCycleConfirmed ?? false,
              ),
              billingIssueTiming: (data.billingIssueTiming ??
                existing?.billingIssueTiming ??
                'month_end') as typeof housingAgreementsTable.$inferInsert.billingIssueTiming,
              billingIssueDay: (data.billingIssueDay as number | null | undefined) ?? null,
              rentPeriodOffsetMonths: Number(
                data.rentPeriodOffsetMonths ?? existing?.rentPeriodOffsetMonths ?? 0,
              ),
              meteredPeriodOffsetMonths: Number(
                data.meteredPeriodOffsetMonths ?? existing?.meteredPeriodOffsetMonths ?? 0,
              ),
              defaultDueAfterDays: (data.defaultDueAfterDays as number | null | undefined) ?? null,
              monthlyRentMinor: Number(data.monthlyRentMinor ?? existing?.monthlyRentMinor ?? 0),
              securityDepositDueMinor: Number(
                data.securityDepositDueMinor ?? existing?.securityDepositDueMinor ?? 0,
              ),
              lockInMonths: (data.lockInMonths as number | null | undefined) ?? null,
              noticePeriodDays: (data.noticePeriodDays as number | null | undefined) ?? null,
              minimumStayMonths: (data.minimumStayMonths as number | null | undefined) ?? null,
              currency: String(data.currency ?? existing?.currency ?? 'INR'),
              notes: (data.notes as string | null | undefined) ?? null,
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(housingAgreementsTable)
              .values(row)
              .onConflictDoUpdate({ target: housingAgreementsTable.id, set: row });
          }
          applied++;
          break;
        }

        case 'housing_charge_definitions': {
          const existing = (
            await tx
              .select()
              .from(housingChargeDefinitionsTable)
              .where(eq(housingChargeDefinitionsTable.id, change.rowId))
              .limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(housingChargeDefinitionsTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(housingChargeDefinitionsTable.id, change.rowId));
            }
          } else {
            const row = {
              id: change.rowId,
              agreementId: String(data.agreementId ?? existing?.agreementId ?? ''),
              code: String(data.code ?? existing?.code ?? ''),
              name: String(data.name ?? existing?.name ?? ''),
              pricingMode: (data.pricingMode ??
                existing?.pricingMode ??
                'fixed') as typeof housingChargeDefinitionsTable.$inferInsert.pricingMode,
              unitCode: (data.unitCode ??
                existing?.unitCode ??
                'flat') as typeof housingChargeDefinitionsTable.$inferInsert.unitCode,
              rateMinor: Number(data.rateMinor ?? existing?.rateMinor ?? 0),
              categoryId: remapCategoryId((data.categoryId as string | null | undefined) ?? null),
              isActive: Boolean(data.isActive ?? existing?.isActive ?? true),
              effectiveFrom: (data.effectiveFrom as string | null | undefined) ?? null,
              effectiveTo: (data.effectiveTo as string | null | undefined) ?? null,
              servicePeriodOffsetMonths:
                (data.servicePeriodOffsetMonths as number | null | undefined) ?? null,
              notes: (data.notes as string | null | undefined) ?? null,
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(housingChargeDefinitionsTable)
              .values(row)
              .onConflictDoUpdate({ target: housingChargeDefinitionsTable.id, set: row });
          }
          applied++;
          break;
        }

        case 'housing_meter_readings': {
          const existing = (
            await tx
              .select()
              .from(housingMeterReadingsTable)
              .where(eq(housingMeterReadingsTable.id, change.rowId))
              .limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(housingMeterReadingsTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(housingMeterReadingsTable.id, change.rowId));
            }
          } else {
            const row = {
              id: change.rowId,
              agreementId: String(data.agreementId ?? existing?.agreementId ?? ''),
              chargeDefinitionId: String(
                data.chargeDefinitionId ?? existing?.chargeDefinitionId ?? '',
              ),
              readingOn: String(data.readingOn ?? existing?.readingOn ?? '2026-01-01'),
              readingMilli: Number(data.readingMilli ?? existing?.readingMilli ?? 0),
              note: (data.note as string | null | undefined) ?? null,
              sourceDataJson:
                data.sourceDataJson !== undefined && data.sourceDataJson !== null
                  ? toJsonText(data.sourceDataJson)
                  : null,
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(housingMeterReadingsTable)
              .values(row)
              .onConflictDoUpdate({ target: housingMeterReadingsTable.id, set: row });
          }
          applied++;
          break;
        }

        case 'housing_bills': {
          const existing = (
            await tx
              .select()
              .from(housingBillsTable)
              .where(eq(housingBillsTable.id, change.rowId))
              .limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(housingBillsTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(housingBillsTable.id, change.rowId));
            }
          } else {
            const row = {
              id: change.rowId,
              agreementId: String(data.agreementId ?? existing?.agreementId ?? ''),
              periodStart: String(data.periodStart ?? existing?.periodStart ?? '2026-01-01'),
              periodEnd: String(data.periodEnd ?? existing?.periodEnd ?? '2026-01-31'),
              billingMonth: (data.billingMonth as string | null | undefined) ?? null,
              invoiceOn: (data.invoiceOn as string | null | undefined) ?? null,
              rentPeriodStart: (data.rentPeriodStart as string | null | undefined) ?? null,
              rentPeriodEnd: (data.rentPeriodEnd as string | null | undefined) ?? null,
              utilityPeriodStart: (data.utilityPeriodStart as string | null | undefined) ?? null,
              utilityPeriodEnd: (data.utilityPeriodEnd as string | null | undefined) ?? null,
              dueOn: (data.dueOn as string | null | undefined) ?? null,
              status: (data.status ??
                existing?.status ??
                'draft') as typeof housingBillsTable.$inferInsert.status,
              currency: String(data.currency ?? existing?.currency ?? 'INR'),
              totalMinor: Number(data.totalMinor ?? existing?.totalMinor ?? 0),
              paidMinor: Number(data.paidMinor ?? existing?.paidMinor ?? 0),
              notes: (data.notes as string | null | undefined) ?? null,
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(housingBillsTable)
              .values(row)
              .onConflictDoUpdate({ target: housingBillsTable.id, set: row });
          }
          applied++;
          break;
        }

        case 'housing_bill_items': {
          const existing = (
            await tx
              .select()
              .from(housingBillItemsTable)
              .where(eq(housingBillItemsTable.id, change.rowId))
              .limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(housingBillItemsTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(housingBillItemsTable.id, change.rowId));
            }
          } else {
            const row = {
              id: change.rowId,
              billId: String(data.billId ?? existing?.billId ?? ''),
              chargeDefinitionId: (data.chargeDefinitionId as string | null | undefined) ?? null,
              name: String(data.name ?? existing?.name ?? ''),
              pricingMode: (data.pricingMode ??
                existing?.pricingMode ??
                'fixed') as typeof housingBillItemsTable.$inferInsert.pricingMode,
              unitCode: (data.unitCode ??
                existing?.unitCode ??
                'flat') as typeof housingBillItemsTable.$inferInsert.unitCode,
              servicePeriodStart: (data.servicePeriodStart as string | null | undefined) ?? null,
              servicePeriodEnd: (data.servicePeriodEnd as string | null | undefined) ?? null,
              servicePeriodOffsetMonths:
                (data.servicePeriodOffsetMonths as number | null | undefined) ?? null,
              previousReadingMilli:
                (data.previousReadingMilli as number | null | undefined) ?? null,
              currentReadingMilli: (data.currentReadingMilli as number | null | undefined) ?? null,
              quantityMilli: (data.quantityMilli as number | null | undefined) ?? null,
              rateMinor: Number(data.rateMinor ?? existing?.rateMinor ?? 0),
              calculatedAmountMinor: Number(
                data.calculatedAmountMinor ?? existing?.calculatedAmountMinor ?? 0,
              ),
              manualAmountMinor: (data.manualAmountMinor as number | null | undefined) ?? null,
              amountMinor: Number(data.amountMinor ?? existing?.amountMinor ?? 0),
              isManualOverride: Boolean(data.isManualOverride ?? false),
              overrideReason: (data.overrideReason as string | null | undefined) ?? null,
              categoryId: remapCategoryId((data.categoryId as string | null | undefined) ?? null),
              calculationSnapshotJson: toJsonText(data.calculationSnapshotJson),
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(housingBillItemsTable)
              .values(row)
              .onConflictDoUpdate({ target: housingBillItemsTable.id, set: row });
          }
          applied++;
          break;
        }

        case 'housing_payments': {
          const existing = (
            await tx
              .select()
              .from(housingPaymentsTable)
              .where(eq(housingPaymentsTable.id, change.rowId))
              .limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(housingPaymentsTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(housingPaymentsTable.id, change.rowId));
            }
          } else {
            const row = {
              id: change.rowId,
              billId: String(data.billId ?? existing?.billId ?? ''),
              paidOn: String(data.paidOn ?? existing?.paidOn ?? '2026-01-01'),
              amountMinor: Number(data.amountMinor ?? existing?.amountMinor ?? 0),
              paidBy: (data.paidBy as string | null | undefined) ?? null,
              paymentMethod: (data.paymentMethod as string | null | undefined) ?? null,
              transactionGroupId: (data.transactionGroupId as string | null | undefined) ?? null,
              notes: (data.notes as string | null | undefined) ?? null,
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(housingPaymentsTable)
              .values(row)
              .onConflictDoUpdate({ target: housingPaymentsTable.id, set: row });
          }
          applied++;
          break;
        }

        case 'housing_payment_allocations': {
          const existing = (
            await tx
              .select()
              .from(housingPaymentAllocationsTable)
              .where(eq(housingPaymentAllocationsTable.id, change.rowId))
              .limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            await tx
              .delete(housingPaymentAllocationsTable)
              .where(eq(housingPaymentAllocationsTable.id, change.rowId));
          } else {
            const row = {
              id: change.rowId,
              paymentId: String(data.paymentId ?? existing?.paymentId ?? ''),
              billItemId: String(data.billItemId ?? existing?.billItemId ?? ''),
              amountMinor: Number(data.amountMinor ?? existing?.amountMinor ?? 0),
              updatedAt: change.updatedAt,
            };
            await tx
              .insert(housingPaymentAllocationsTable)
              .values(row)
              .onConflictDoUpdate({ target: housingPaymentAllocationsTable.id, set: row });
          }
          applied++;
          break;
        }

        case 'housing_deposits': {
          const existing = (
            await tx
              .select()
              .from(housingDepositsTable)
              .where(eq(housingDepositsTable.id, change.rowId))
              .limit(1)
          )[0];
          if (!shouldApplyRemote(existing, change)) {
            skipped++;
            break;
          }
          if (change.op === 'delete') {
            if (existing) {
              await tx
                .update(housingDepositsTable)
                .set({
                  deletedAt: (data.deletedAt as number | undefined) ?? change.updatedAt,
                  updatedAt: change.updatedAt,
                  deviceId: change.deviceId,
                  version: change.version,
                })
                .where(eq(housingDepositsTable.id, change.rowId));
            }
          } else {
            const row = {
              id: change.rowId,
              agreementId: String(data.agreementId ?? existing?.agreementId ?? ''),
              depositType: (data.depositType ??
                existing?.depositType ??
                'security') as typeof housingDepositsTable.$inferInsert.depositType,
              dueMinor: Number(data.dueMinor ?? existing?.dueMinor ?? 0),
              paidMinor: Number(data.paidMinor ?? existing?.paidMinor ?? 0),
              refundedMinor: Number(data.refundedMinor ?? existing?.refundedMinor ?? 0),
              retainedMinor: Number(data.retainedMinor ?? existing?.retainedMinor ?? 0),
              appliedMinor: Number(data.appliedMinor ?? existing?.appliedMinor ?? 0),
              paidOn: (data.paidOn as string | null | undefined) ?? null,
              refundOn: (data.refundOn as string | null | undefined) ?? null,
              transactionGroupId: (data.transactionGroupId as string | null | undefined) ?? null,
              notes: (data.notes as string | null | undefined) ?? null,
              updatedAt: change.updatedAt,
              deletedAt: (data.deletedAt as number | null | undefined) ?? null,
              deviceId: change.deviceId,
              version: change.version,
            };
            await tx
              .insert(housingDepositsTable)
              .values(row)
              .onConflictDoUpdate({ target: housingDepositsTable.id, set: row });
          }
          applied++;
          break;
        }
      }
    }
  });

  return { applied, skipped };
}
