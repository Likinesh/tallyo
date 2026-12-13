import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  createPgServerRepo,
  pgAccountsTable,
  pgBudgetsTable,
  pgCategoriesTable,
  pgGoalsTable,
  pgHousingAgreementsTable,
  pgHousingBillItemsTable,
  pgHousingBillsTable,
  pgHousingChargeDefinitionsTable,
  pgHousingDepositsTable,
  pgHousingMeterReadingsTable,
  pgHousingPaymentAllocationsTable,
  pgHousingPaymentsTable,
  pgMerchantRulesTable,
  pgRecurringRulesTable,
  pgServerChangesTable,
  pgTagsTable,
  pgTransactionGroupsTable,
  pgTransactionsTable,
  pgTransactionTagsTable,
  type TallyoPgDb,
} from '@tallyo/db';
import {
  ChangeRecordSchema,
  TABLE_DATA_SCHEMAS,
  type ChangeRecord,
  type PullResponse,
  type PushResponse,
  type SnapshotResponse,
  type SyncConflictWarning,
} from './schemas.js';

function parseJsonObject(val: unknown): Record<string, unknown> {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  if (typeof val === 'string') {
    try {
      const parsed: unknown = JSON.parse(val);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return { raw: val };
    }
  }
  return {};
}

function isIncomingNewer(
  existing: { updatedAt: Date; deviceId?: string; version?: number } | undefined,
  incoming: { updatedAt: number; deviceId: string; version?: number },
): 'apply' | 'idempotent' | 'stale' {
  if (!existing) return 'apply';
  const existingMs = existing.updatedAt.getTime();
  if (incoming.updatedAt > existingMs) return 'apply';
  if (incoming.updatedAt < existingMs) return 'stale';
  if (existing.deviceId && incoming.deviceId === existing.deviceId) {
    return (incoming.version ?? 1) > (existing.version ?? 1) ? 'apply' : 'idempotent';
  }
  return existing.deviceId && incoming.deviceId > existing.deviceId ? 'apply' : 'stale';
}

/** Validate and apply a batch of client changes inside one Postgres transaction with LWW and idempotency. */
export async function processPushBatch(params: {
  db: TallyoPgDb;
  userId: string;
  deviceId: string;
  changes: readonly ChangeRecord[];
}): Promise<PushResponse> {
  return params.db.transaction(async (tx) => {
    const accepted: string[] = [];
    const rejected: { rowId: string; reason: string }[] = [];
    const conflictWarnings: SyncConflictWarning[] = [];
    let conflictsResolved = 0;

    const latestRows = await tx
      .select({ serverSeq: pgServerChangesTable.serverSeq })
      .from(pgServerChangesTable)
      .where(eq(pgServerChangesTable.userId, params.userId))
      .orderBy(desc(pgServerChangesTable.serverSeq))
      .limit(1);
    let serverSeq = latestRows[0]?.serverSeq ?? 0;

    const pendingServerChanges: {
      userId: string;
      deviceId: string;
      tableName: string;
      rowId: string;
      op: string;
      payload: Record<string, unknown>;
      updatedAt: Date;
    }[] = [];

    // Preload existing accounts (including owner userId) in one query to avoid N+1 round-trips on serverless
    const accountIds = [
      ...new Set(params.changes.filter((c) => c.table === 'accounts').map((c) => c.rowId)),
    ];
    const existingAccountsMap = new Map<
      string,
      { userId: string; updatedAt: Date; deviceId: string; version: number }
    >();
    if (accountIds.length > 0) {
      const existingAccountRows = await tx
        .select({
          id: pgAccountsTable.id,
          userId: pgAccountsTable.userId,
          updatedAt: pgAccountsTable.updatedAt,
          deviceId: pgAccountsTable.deviceId,
          version: pgAccountsTable.version,
        })
        .from(pgAccountsTable)
        .where(inArray(pgAccountsTable.id, accountIds));
      for (const r of existingAccountRows) {
        existingAccountsMap.set(r.id, {
          userId: r.userId,
          updatedAt: r.updatedAt,
          deviceId: r.deviceId,
          version: r.version,
        });
      }
    }

    for (const rawChange of params.changes) {
      const envelopeParsed = ChangeRecordSchema.safeParse(rawChange);
      if (!envelopeParsed.success) {
        rejected.push({
          rowId: rawChange.rowId ?? 'unknown',
          reason: envelopeParsed.error.message,
        });
        continue;
      }
      const change = envelopeParsed.data;

      let validatedData: Record<string, unknown> = {};
      if (change.op === 'upsert') {
        const schema = TABLE_DATA_SCHEMAS[change.table];
        const dataParsed = schema.safeParse(change.data ?? {});
        if (!dataParsed.success) {
          rejected.push({ rowId: change.rowId, reason: dataParsed.error.message });
          continue;
        }
        validatedData = dataParsed.data;
      }

      const incomingMeta = {
        updatedAt: change.updatedAt,
        deviceId: change.deviceId,
        version: change.version,
      };
      const updatedAtDate = new Date(change.updatedAt);
      const deletedAtDate = change.op === 'delete' ? updatedAtDate : null;
      let status: 'apply' | 'idempotent' | 'stale' = 'apply';
      let rejectedReason: string | null = null;

      switch (change.table) {
        case 'accounts': {
          const existing = existingAccountsMap.get(change.rowId);
          if (existing && existing.userId !== params.userId) {
            rejectedReason = 'Row ID belongs to another user';
            break;
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (status === 'apply') {
            existingAccountsMap.set(change.rowId, {
              userId: params.userId,
              updatedAt: updatedAtDate,
              deviceId: change.deviceId,
              version: change.version,
            });
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgAccountsTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(
                      eq(pgAccountsTable.id, change.rowId),
                      eq(pgAccountsTable.userId, params.userId),
                    ),
                  );
              }
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                name: String(validatedData.name),
                type: String(validatedData.type),
                currency: String(validatedData.currency),
                openingBalanceMinor: Number(validatedData.openingBalanceMinor),
                archived: Boolean(validatedData.archived),
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgAccountsTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgAccountsTable.id,
                  set: row,
                  where: eq(pgAccountsTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'categories': {
          const existing = (
            await tx
              .select()
              .from(pgCategoriesTable)
              .where(
                and(
                  eq(pgCategoriesTable.id, change.rowId),
                  eq(pgCategoriesTable.userId, params.userId),
                ),
              )
              .limit(1)
          )[0];
          if (!existing) {
            const collision = await tx
              .select({ userId: pgCategoriesTable.userId })
              .from(pgCategoriesTable)
              .where(eq(pgCategoriesTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgCategoriesTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(
                      eq(pgCategoriesTable.id, change.rowId),
                      eq(pgCategoriesTable.userId, params.userId),
                    ),
                  );
              }
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                name: String(validatedData.name),
                parentId: (validatedData.parentId as string | null) ?? null,
                kind: String(validatedData.kind),
                icon: (validatedData.icon as string | null) ?? null,
                color: (validatedData.color as string | null) ?? null,
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgCategoriesTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgCategoriesTable.id,
                  set: row,
                  where: eq(pgCategoriesTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'recurring_rules': {
          const existing = (
            await tx
              .select()
              .from(pgRecurringRulesTable)
              .where(
                and(
                  eq(pgRecurringRulesTable.id, change.rowId),
                  eq(pgRecurringRulesTable.userId, params.userId),
                ),
              )
              .limit(1)
          )[0];
          if (!existing) {
            const collision = await tx
              .select({ userId: pgRecurringRulesTable.userId })
              .from(pgRecurringRulesTable)
              .where(eq(pgRecurringRulesTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgRecurringRulesTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(
                      eq(pgRecurringRulesTable.id, change.rowId),
                      eq(pgRecurringRulesTable.userId, params.userId),
                    ),
                  );
              }
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                templateJson: String(validatedData.templateJson),
                frequency: String(validatedData.frequency),
                intervalN: Number(validatedData.intervalN),
                nextDueOn: String(validatedData.nextDueOn),
                endsOn: (validatedData.endsOn as string | null) ?? null,
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgRecurringRulesTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgRecurringRulesTable.id,
                  set: row,
                  where: eq(pgRecurringRulesTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'transactions': {
          const existing = (
            await tx
              .select()
              .from(pgTransactionsTable)
              .where(
                and(
                  eq(pgTransactionsTable.id, change.rowId),
                  eq(pgTransactionsTable.userId, params.userId),
                ),
              )
              .limit(1)
          )[0];
          if (!existing) {
            const collision = await tx
              .select({ userId: pgTransactionsTable.userId })
              .from(pgTransactionsTable)
              .where(eq(pgTransactionsTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (
            existing &&
            change.op === 'upsert' &&
            existing.deviceId !== change.deviceId &&
            status !== 'idempotent'
          ) {
            const resolution =
              status === 'apply' ? 'applied_incoming_flagged' : 'kept_local_flagged';
            if (existing.amountMinor !== Number(validatedData.amountMinor)) {
              conflictWarnings.push({
                table: 'transactions',
                rowId: change.rowId,
                field: 'amountMinor',
                localValue: existing.amountMinor,
                incomingValue: Number(validatedData.amountMinor),
                resolution,
              });
            }
            if (existing.accountId !== String(validatedData.accountId)) {
              conflictWarnings.push({
                table: 'transactions',
                rowId: change.rowId,
                field: 'accountId',
                localValue: existing.accountId,
                incomingValue: String(validatedData.accountId),
                resolution,
              });
            }
          }
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgTransactionsTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(
                      eq(pgTransactionsTable.id, change.rowId),
                      eq(pgTransactionsTable.userId, params.userId),
                    ),
                  );
              }
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                accountId: String(validatedData.accountId),
                categoryId: (validatedData.categoryId as string | null) ?? null,
                splitGroupId: (validatedData.splitGroupId as string | null) ?? null,
                amountMinor: Number(validatedData.amountMinor),
                currency: String(validatedData.currency),
                occurredOn: String(validatedData.occurredOn),
                merchant: (validatedData.merchant as string | null) ?? null,
                note: (validatedData.note as string | null) ?? null,
                transferGroupId: (validatedData.transferGroupId as string | null) ?? null,
                recurringRuleId: (validatedData.recurringRuleId as string | null) ?? null,
                source: String(validatedData.source),
                aiCategoryConfidence: (validatedData.aiCategoryConfidence as number | null) ?? null,
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgTransactionsTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgTransactionsTable.id,
                  set: row,
                  where: eq(pgTransactionsTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'tags': {
          const existingById = (
            await tx
              .select()
              .from(pgTagsTable)
              .where(and(eq(pgTagsTable.id, change.rowId), eq(pgTagsTable.userId, params.userId)))
              .limit(1)
          )[0];
          if (!existingById) {
            const collision = await tx
              .select({ userId: pgTagsTable.userId })
              .from(pgTagsTable)
              .where(eq(pgTagsTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          const tagName = change.op === 'upsert' ? String(validatedData.name) : '';
          const existingByName =
            !existingById && change.op === 'upsert'
              ? (
                  await tx
                    .select()
                    .from(pgTagsTable)
                    .where(
                      and(eq(pgTagsTable.userId, params.userId), eq(pgTagsTable.name, tagName)),
                    )
                    .limit(1)
                )[0]
              : undefined;
          const existing = existingById ?? existingByName;
          status = isIncomingNewer(existing, incomingMeta);
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgTagsTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(eq(pgTagsTable.id, existing.id), eq(pgTagsTable.userId, params.userId)),
                  );
              }
            } else {
              if (existingByName && existingByName.id !== change.rowId) {
                const oldLinks = await tx
                  .select()
                  .from(pgTransactionTagsTable)
                  .where(
                    and(
                      eq(pgTransactionTagsTable.userId, params.userId),
                      eq(pgTransactionTagsTable.tagId, existingByName.id),
                    ),
                  );
                await tx
                  .delete(pgTransactionTagsTable)
                  .where(
                    and(
                      eq(pgTransactionTagsTable.userId, params.userId),
                      eq(pgTransactionTagsTable.tagId, existingByName.id),
                    ),
                  );
                await tx
                  .delete(pgTagsTable)
                  .where(
                    and(
                      eq(pgTagsTable.id, existingByName.id),
                      eq(pgTagsTable.userId, params.userId),
                    ),
                  );
                await tx.insert(pgTagsTable).values({
                  id: change.rowId,
                  userId: params.userId,
                  name: tagName,
                  updatedAt: updatedAtDate,
                  deletedAt: null,
                  deviceId: change.deviceId,
                  version: change.version,
                });
                for (const link of oldLinks) {
                  await tx
                    .insert(pgTransactionTagsTable)
                    .values({
                      userId: params.userId,
                      transactionId: link.transactionId,
                      tagId: change.rowId,
                    })
                    .onConflictDoNothing();
                }
              } else {
                const row = {
                  id: change.rowId,
                  userId: params.userId,
                  name: tagName,
                  updatedAt: updatedAtDate,
                  deletedAt: null,
                  deviceId: change.deviceId,
                  version: change.version,
                };
                await tx
                  .insert(pgTagsTable)
                  .values(row)
                  .onConflictDoUpdate({
                    target: pgTagsTable.id,
                    set: row,
                    where: eq(pgTagsTable.userId, params.userId),
                  });
              }
            }
          }
          break;
        }

        case 'transaction_tags': {
          const transactionId = String(
            validatedData.transactionId ?? change.rowId.split(':')[0] ?? '',
          );
          const tagId = String(validatedData.tagId ?? change.rowId.split(':')[1] ?? '');
          const txOwner = await tx
            .select({ userId: pgTransactionsTable.userId })
            .from(pgTransactionsTable)
            .where(eq(pgTransactionsTable.id, transactionId))
            .limit(1);
          if (txOwner[0] && txOwner[0].userId !== params.userId) {
            rejectedReason = 'Transaction belongs to another user';
            break;
          }
          if (change.op === 'delete') {
            await tx
              .delete(pgTransactionTagsTable)
              .where(
                and(
                  eq(pgTransactionTagsTable.userId, params.userId),
                  eq(pgTransactionTagsTable.transactionId, transactionId),
                  eq(pgTransactionTagsTable.tagId, tagId),
                ),
              );
          } else {
            await tx
              .insert(pgTransactionTagsTable)
              .values({ userId: params.userId, transactionId, tagId })
              .onConflictDoNothing();
          }
          break;
        }

        case 'budgets': {
          const existingById = (
            await tx
              .select()
              .from(pgBudgetsTable)
              .where(
                and(eq(pgBudgetsTable.id, change.rowId), eq(pgBudgetsTable.userId, params.userId)),
              )
              .limit(1)
          )[0];
          if (!existingById) {
            const collision = await tx
              .select({ userId: pgBudgetsTable.userId })
              .from(pgBudgetsTable)
              .where(eq(pgBudgetsTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          const categoryId = change.op === 'upsert' ? String(validatedData.categoryId) : '';
          const month = change.op === 'upsert' ? String(validatedData.month) : '';
          const existingByKey =
            !existingById && change.op === 'upsert'
              ? (
                  await tx
                    .select()
                    .from(pgBudgetsTable)
                    .where(
                      and(
                        eq(pgBudgetsTable.userId, params.userId),
                        eq(pgBudgetsTable.categoryId, categoryId),
                        eq(pgBudgetsTable.month, month),
                      ),
                    )
                    .limit(1)
                )[0]
              : undefined;
          const existing = existingById ?? existingByKey;
          status = isIncomingNewer(existing, incomingMeta);
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgBudgetsTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(
                      eq(pgBudgetsTable.id, existing.id),
                      eq(pgBudgetsTable.userId, params.userId),
                    ),
                  );
              }
            } else {
              if (existingByKey && existingByKey.id !== change.rowId) {
                await tx
                  .delete(pgBudgetsTable)
                  .where(
                    and(
                      eq(pgBudgetsTable.id, existingByKey.id),
                      eq(pgBudgetsTable.userId, params.userId),
                    ),
                  );
              }
              const row = {
                id: change.rowId,
                userId: params.userId,
                categoryId,
                month,
                limitMinor: Number(validatedData.limitMinor),
                rollover: Boolean(validatedData.rollover),
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgBudgetsTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgBudgetsTable.id,
                  set: row,
                  where: eq(pgBudgetsTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'goals': {
          const existing = (
            await tx
              .select()
              .from(pgGoalsTable)
              .where(and(eq(pgGoalsTable.id, change.rowId), eq(pgGoalsTable.userId, params.userId)))
              .limit(1)
          )[0];
          if (!existing) {
            const collision = await tx
              .select({ userId: pgGoalsTable.userId })
              .from(pgGoalsTable)
              .where(eq(pgGoalsTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgGoalsTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(eq(pgGoalsTable.id, change.rowId), eq(pgGoalsTable.userId, params.userId)),
                  );
              }
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                name: String(validatedData.name),
                targetMinor: Number(validatedData.targetMinor),
                savedMinor: Number(validatedData.savedMinor),
                dueOn: (validatedData.dueOn as string | null) ?? null,
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgGoalsTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgGoalsTable.id,
                  set: row,
                  where: eq(pgGoalsTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'transaction_groups': {
          const existing = (
            await tx
              .select()
              .from(pgTransactionGroupsTable)
              .where(
                and(
                  eq(pgTransactionGroupsTable.id, change.rowId),
                  eq(pgTransactionGroupsTable.userId, params.userId),
                ),
              )
              .limit(1)
          )[0];
          if (!existing) {
            const collision = await tx
              .select({ userId: pgTransactionGroupsTable.userId })
              .from(pgTransactionGroupsTable)
              .where(eq(pgTransactionGroupsTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgTransactionGroupsTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(
                      eq(pgTransactionGroupsTable.id, change.rowId),
                      eq(pgTransactionGroupsTable.userId, params.userId),
                    ),
                  );
              }
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                accountId: String(validatedData.accountId),
                totalMinor: Number(validatedData.totalMinor),
                currency: String(validatedData.currency),
                occurredOn: String(validatedData.occurredOn),
                merchant: (validatedData.merchant as string | null) ?? null,
                note: (validatedData.note as string | null) ?? null,
                source: String(validatedData.source),
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgTransactionGroupsTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgTransactionGroupsTable.id,
                  set: row,
                  where: eq(pgTransactionGroupsTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'housing_agreements': {
          const existing = (
            await tx
              .select()
              .from(pgHousingAgreementsTable)
              .where(
                and(
                  eq(pgHousingAgreementsTable.id, change.rowId),
                  eq(pgHousingAgreementsTable.userId, params.userId),
                ),
              )
              .limit(1)
          )[0];
          if (!existing) {
            const collision = await tx
              .select({ userId: pgHousingAgreementsTable.userId })
              .from(pgHousingAgreementsTable)
              .where(eq(pgHousingAgreementsTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgHousingAgreementsTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(
                      eq(pgHousingAgreementsTable.id, change.rowId),
                      eq(pgHousingAgreementsTable.userId, params.userId),
                    ),
                  );
              }
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                propertyName: String(validatedData.propertyName),
                address: (validatedData.address as string | null) ?? null,
                occupancyType: String(validatedData.occupancyType),
                status: String(validatedData.status),
                startOn: (validatedData.startOn as string | null) ?? null,
                endOn: (validatedData.endOn as string | null) ?? null,
                rentDueDay: (validatedData.rentDueDay as number | null) ?? null,
                billingCycleMode: String(validatedData.billingCycleMode),
                billingCycleConfirmed: Boolean(validatedData.billingCycleConfirmed),
                billingIssueTiming: String(validatedData.billingIssueTiming),
                billingIssueDay: (validatedData.billingIssueDay as number | null) ?? null,
                rentPeriodOffsetMonths: Number(validatedData.rentPeriodOffsetMonths),
                meteredPeriodOffsetMonths: Number(validatedData.meteredPeriodOffsetMonths),
                defaultDueAfterDays: (validatedData.defaultDueAfterDays as number | null) ?? null,
                monthlyRentMinor: Number(validatedData.monthlyRentMinor),
                securityDepositDueMinor: Number(validatedData.securityDepositDueMinor),
                lockInMonths: (validatedData.lockInMonths as number | null) ?? null,
                noticePeriodDays: (validatedData.noticePeriodDays as number | null) ?? null,
                minimumStayMonths: (validatedData.minimumStayMonths as number | null) ?? null,
                currency: String(validatedData.currency),
                notes: (validatedData.notes as string | null) ?? null,
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgHousingAgreementsTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgHousingAgreementsTable.id,
                  set: row,
                  where: eq(pgHousingAgreementsTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'housing_charge_definitions': {
          const existing = (
            await tx
              .select()
              .from(pgHousingChargeDefinitionsTable)
              .where(
                and(
                  eq(pgHousingChargeDefinitionsTable.id, change.rowId),
                  eq(pgHousingChargeDefinitionsTable.userId, params.userId),
                ),
              )
              .limit(1)
          )[0];
          if (!existing) {
            const collision = await tx
              .select({ userId: pgHousingChargeDefinitionsTable.userId })
              .from(pgHousingChargeDefinitionsTable)
              .where(eq(pgHousingChargeDefinitionsTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgHousingChargeDefinitionsTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(
                      eq(pgHousingChargeDefinitionsTable.id, change.rowId),
                      eq(pgHousingChargeDefinitionsTable.userId, params.userId),
                    ),
                  );
              }
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                agreementId: String(validatedData.agreementId),
                code: String(validatedData.code),
                name: String(validatedData.name),
                pricingMode: String(validatedData.pricingMode),
                unitCode: String(validatedData.unitCode),
                rateMinor: Number(validatedData.rateMinor),
                categoryId: (validatedData.categoryId as string | null) ?? null,
                isActive: Boolean(validatedData.isActive),
                effectiveFrom: (validatedData.effectiveFrom as string | null) ?? null,
                effectiveTo: (validatedData.effectiveTo as string | null) ?? null,
                servicePeriodOffsetMonths:
                  (validatedData.servicePeriodOffsetMonths as number | null) ?? null,
                notes: (validatedData.notes as string | null) ?? null,
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgHousingChargeDefinitionsTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgHousingChargeDefinitionsTable.id,
                  set: row,
                  where: eq(pgHousingChargeDefinitionsTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'housing_meter_readings': {
          const existing = (
            await tx
              .select()
              .from(pgHousingMeterReadingsTable)
              .where(
                and(
                  eq(pgHousingMeterReadingsTable.id, change.rowId),
                  eq(pgHousingMeterReadingsTable.userId, params.userId),
                ),
              )
              .limit(1)
          )[0];
          if (!existing) {
            const collision = await tx
              .select({ userId: pgHousingMeterReadingsTable.userId })
              .from(pgHousingMeterReadingsTable)
              .where(eq(pgHousingMeterReadingsTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgHousingMeterReadingsTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(
                      eq(pgHousingMeterReadingsTable.id, change.rowId),
                      eq(pgHousingMeterReadingsTable.userId, params.userId),
                    ),
                  );
              }
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                agreementId: String(validatedData.agreementId),
                chargeDefinitionId: String(validatedData.chargeDefinitionId),
                readingOn: String(validatedData.readingOn),
                readingMilli: Number(validatedData.readingMilli),
                note: (validatedData.note as string | null) ?? null,
                sourceDataJson: validatedData.sourceDataJson
                  ? parseJsonObject(validatedData.sourceDataJson)
                  : null,
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgHousingMeterReadingsTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgHousingMeterReadingsTable.id,
                  set: row,
                  where: eq(pgHousingMeterReadingsTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'housing_bills': {
          const existing = (
            await tx
              .select()
              .from(pgHousingBillsTable)
              .where(
                and(
                  eq(pgHousingBillsTable.id, change.rowId),
                  eq(pgHousingBillsTable.userId, params.userId),
                ),
              )
              .limit(1)
          )[0];
          if (!existing) {
            const collision = await tx
              .select({ userId: pgHousingBillsTable.userId })
              .from(pgHousingBillsTable)
              .where(eq(pgHousingBillsTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (
            existing &&
            change.op === 'upsert' &&
            existing.deviceId !== change.deviceId &&
            status !== 'idempotent' &&
            existing.totalMinor !== Number(validatedData.totalMinor)
          ) {
            conflictWarnings.push({
              table: 'housing_bills',
              rowId: change.rowId,
              field: 'totalMinor',
              localValue: existing.totalMinor,
              incomingValue: Number(validatedData.totalMinor),
              resolution: status === 'apply' ? 'applied_incoming_flagged' : 'kept_local_flagged',
            });
          }
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgHousingBillsTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(
                      eq(pgHousingBillsTable.id, change.rowId),
                      eq(pgHousingBillsTable.userId, params.userId),
                    ),
                  );
              }
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                agreementId: String(validatedData.agreementId),
                periodStart: String(validatedData.periodStart),
                periodEnd: String(validatedData.periodEnd),
                billingMonth: (validatedData.billingMonth as string | null) ?? null,
                invoiceOn: (validatedData.invoiceOn as string | null) ?? null,
                rentPeriodStart: (validatedData.rentPeriodStart as string | null) ?? null,
                rentPeriodEnd: (validatedData.rentPeriodEnd as string | null) ?? null,
                utilityPeriodStart: (validatedData.utilityPeriodStart as string | null) ?? null,
                utilityPeriodEnd: (validatedData.utilityPeriodEnd as string | null) ?? null,
                dueOn: (validatedData.dueOn as string | null) ?? null,
                status: String(validatedData.status),
                currency: String(validatedData.currency),
                totalMinor: Number(validatedData.totalMinor),
                paidMinor: Number(validatedData.paidMinor),
                notes: (validatedData.notes as string | null) ?? null,
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgHousingBillsTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgHousingBillsTable.id,
                  set: row,
                  where: eq(pgHousingBillsTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'housing_bill_items': {
          const existing = (
            await tx
              .select()
              .from(pgHousingBillItemsTable)
              .where(
                and(
                  eq(pgHousingBillItemsTable.id, change.rowId),
                  eq(pgHousingBillItemsTable.userId, params.userId),
                ),
              )
              .limit(1)
          )[0];
          if (!existing) {
            const collision = await tx
              .select({ userId: pgHousingBillItemsTable.userId })
              .from(pgHousingBillItemsTable)
              .where(eq(pgHousingBillItemsTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgHousingBillItemsTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(
                      eq(pgHousingBillItemsTable.id, change.rowId),
                      eq(pgHousingBillItemsTable.userId, params.userId),
                    ),
                  );
              }
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                billId: String(validatedData.billId),
                chargeDefinitionId: (validatedData.chargeDefinitionId as string | null) ?? null,
                name: String(validatedData.name),
                pricingMode: String(validatedData.pricingMode),
                unitCode: String(validatedData.unitCode),
                servicePeriodStart: (validatedData.servicePeriodStart as string | null) ?? null,
                servicePeriodEnd: (validatedData.servicePeriodEnd as string | null) ?? null,
                servicePeriodOffsetMonths:
                  (validatedData.servicePeriodOffsetMonths as number | null) ?? null,
                previousReadingMilli: (validatedData.previousReadingMilli as number | null) ?? null,
                currentReadingMilli: (validatedData.currentReadingMilli as number | null) ?? null,
                quantityMilli: (validatedData.quantityMilli as number | null) ?? null,
                rateMinor: Number(validatedData.rateMinor),
                calculatedAmountMinor: Number(validatedData.calculatedAmountMinor),
                manualAmountMinor: (validatedData.manualAmountMinor as number | null) ?? null,
                amountMinor: Number(validatedData.amountMinor),
                isManualOverride: Boolean(validatedData.isManualOverride),
                overrideReason: (validatedData.overrideReason as string | null) ?? null,
                categoryId: (validatedData.categoryId as string | null) ?? null,
                calculationSnapshotJson: parseJsonObject(validatedData.calculationSnapshotJson),
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgHousingBillItemsTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgHousingBillItemsTable.id,
                  set: row,
                  where: eq(pgHousingBillItemsTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'housing_payments': {
          const existing = (
            await tx
              .select()
              .from(pgHousingPaymentsTable)
              .where(
                and(
                  eq(pgHousingPaymentsTable.id, change.rowId),
                  eq(pgHousingPaymentsTable.userId, params.userId),
                ),
              )
              .limit(1)
          )[0];
          if (!existing) {
            const collision = await tx
              .select({ userId: pgHousingPaymentsTable.userId })
              .from(pgHousingPaymentsTable)
              .where(eq(pgHousingPaymentsTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (
            existing &&
            change.op === 'upsert' &&
            existing.deviceId !== change.deviceId &&
            status !== 'idempotent' &&
            existing.amountMinor !== Number(validatedData.amountMinor)
          ) {
            conflictWarnings.push({
              table: 'housing_payments',
              rowId: change.rowId,
              field: 'amountMinor',
              localValue: existing.amountMinor,
              incomingValue: Number(validatedData.amountMinor),
              resolution: status === 'apply' ? 'applied_incoming_flagged' : 'kept_local_flagged',
            });
          }
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgHousingPaymentsTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(
                      eq(pgHousingPaymentsTable.id, change.rowId),
                      eq(pgHousingPaymentsTable.userId, params.userId),
                    ),
                  );
              }
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                billId: String(validatedData.billId),
                paidOn: String(validatedData.paidOn),
                amountMinor: Number(validatedData.amountMinor),
                paidBy: (validatedData.paidBy as string | null) ?? null,
                paymentMethod: (validatedData.paymentMethod as string | null) ?? null,
                transactionGroupId: (validatedData.transactionGroupId as string | null) ?? null,
                notes: (validatedData.notes as string | null) ?? null,
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgHousingPaymentsTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgHousingPaymentsTable.id,
                  set: row,
                  where: eq(pgHousingPaymentsTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'housing_payment_allocations': {
          const existing = (
            await tx
              .select()
              .from(pgHousingPaymentAllocationsTable)
              .where(
                and(
                  eq(pgHousingPaymentAllocationsTable.id, change.rowId),
                  eq(pgHousingPaymentAllocationsTable.userId, params.userId),
                ),
              )
              .limit(1)
          )[0];
          if (!existing) {
            const collision = await tx
              .select({ userId: pgHousingPaymentAllocationsTable.userId })
              .from(pgHousingPaymentAllocationsTable)
              .where(eq(pgHousingPaymentAllocationsTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (status === 'apply') {
            if (change.op === 'delete') {
              await tx
                .delete(pgHousingPaymentAllocationsTable)
                .where(
                  and(
                    eq(pgHousingPaymentAllocationsTable.id, change.rowId),
                    eq(pgHousingPaymentAllocationsTable.userId, params.userId),
                  ),
                );
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                paymentId: String(validatedData.paymentId),
                billItemId: String(validatedData.billItemId),
                amountMinor: Number(validatedData.amountMinor),
                updatedAt: updatedAtDate,
              };
              await tx
                .insert(pgHousingPaymentAllocationsTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgHousingPaymentAllocationsTable.id,
                  set: row,
                  where: eq(pgHousingPaymentAllocationsTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'housing_deposits': {
          const existing = (
            await tx
              .select()
              .from(pgHousingDepositsTable)
              .where(
                and(
                  eq(pgHousingDepositsTable.id, change.rowId),
                  eq(pgHousingDepositsTable.userId, params.userId),
                ),
              )
              .limit(1)
          )[0];
          if (!existing) {
            const collision = await tx
              .select({ userId: pgHousingDepositsTable.userId })
              .from(pgHousingDepositsTable)
              .where(eq(pgHousingDepositsTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgHousingDepositsTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(
                      eq(pgHousingDepositsTable.id, change.rowId),
                      eq(pgHousingDepositsTable.userId, params.userId),
                    ),
                  );
              }
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                agreementId: String(validatedData.agreementId),
                depositType: String(validatedData.depositType),
                dueMinor: Number(validatedData.dueMinor),
                paidMinor: Number(validatedData.paidMinor),
                refundedMinor: Number(validatedData.refundedMinor),
                retainedMinor: Number(validatedData.retainedMinor),
                appliedMinor: Number(validatedData.appliedMinor),
                paidOn: (validatedData.paidOn as string | null) ?? null,
                refundOn: (validatedData.refundOn as string | null) ?? null,
                transactionGroupId: (validatedData.transactionGroupId as string | null) ?? null,
                notes: (validatedData.notes as string | null) ?? null,
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgHousingDepositsTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgHousingDepositsTable.id,
                  set: row,
                  where: eq(pgHousingDepositsTable.userId, params.userId),
                });
            }
          }
          break;
        }

        case 'merchant_rules': {
          const existing = (
            await tx
              .select()
              .from(pgMerchantRulesTable)
              .where(
                and(
                  eq(pgMerchantRulesTable.id, change.rowId),
                  eq(pgMerchantRulesTable.userId, params.userId),
                ),
              )
              .limit(1)
          )[0];
          if (!existing) {
            const collision = await tx
              .select({ userId: pgMerchantRulesTable.userId })
              .from(pgMerchantRulesTable)
              .where(eq(pgMerchantRulesTable.id, change.rowId))
              .limit(1);
            if (collision[0] && collision[0].userId !== params.userId) {
              rejectedReason = 'Row ID belongs to another user';
              break;
            }
          }
          status = isIncomingNewer(existing, incomingMeta);
          if (status === 'apply') {
            if (change.op === 'delete') {
              if (existing) {
                await tx
                  .update(pgMerchantRulesTable)
                  .set({
                    deletedAt: deletedAtDate,
                    updatedAt: updatedAtDate,
                    deviceId: change.deviceId,
                    version: change.version,
                  })
                  .where(
                    and(
                      eq(pgMerchantRulesTable.id, change.rowId),
                      eq(pgMerchantRulesTable.userId, params.userId),
                    ),
                  );
              }
            } else {
              const row = {
                id: change.rowId,
                userId: params.userId,
                pattern: String(validatedData.pattern),
                categoryId: String(validatedData.categoryId),
                hits: Number(validatedData.hits),
                updatedAt: updatedAtDate,
                deletedAt: null,
                deviceId: change.deviceId,
                version: change.version,
              };
              await tx
                .insert(pgMerchantRulesTable)
                .values(row)
                .onConflictDoUpdate({
                  target: pgMerchantRulesTable.id,
                  set: row,
                  where: eq(pgMerchantRulesTable.userId, params.userId),
                });
            }
          }
          break;
        }
      }

      if (rejectedReason) {
        rejected.push({ rowId: change.rowId, reason: rejectedReason });
        continue;
      }

      if (status === 'stale') conflictsResolved += 1;

      if (status === 'apply') {
        pendingServerChanges.push({
          userId: params.userId,
          deviceId: params.deviceId,
          tableName: change.table,
          rowId: change.rowId,
          op: change.op,
          payload: {
            ...validatedData,
            version: change.version,
            ...(change.op === 'delete' ? { deletedAt: change.updatedAt } : {}),
          },
          updatedAt: updatedAtDate,
        });
      }

      accepted.push(change.rowId);
    }

    if (pendingServerChanges.length > 0) {
      const inserted = await tx
        .insert(pgServerChangesTable)
        .values(pendingServerChanges)
        .returning({ serverSeq: pgServerChangesTable.serverSeq });
      const last = inserted.at(-1)?.serverSeq;
      if (last !== undefined) {
        serverSeq = Number(last);
      }
    }

    return {
      accepted,
      rejected,
      serverSeq,
      conflictsResolved,
      ...(conflictWarnings.length > 0 ? { conflictWarnings } : {}),
    };
  });
}

/** Pull paged remote changes for userId after cursor, excluding requestingDeviceId. */
export async function processPull(params: {
  db: TallyoPgDb;
  userId: string;
  deviceId: string;
  cursor: number;
  limit?: number;
}): Promise<PullResponse> {
  const repo = createPgServerRepo(params.db);
  const res = await repo.pullChanges({
    userId: params.userId,
    cursor: params.cursor,
    limit: Math.min(500, Math.max(1, params.limit ?? 500)),
    requestingDeviceId: params.deviceId,
  });

  const changes: ChangeRecord[] = res.rows.map((row) => {
    const payload = row.payload ?? {};
    const version = Number(payload.version ?? 1);
    return {
      table: row.tableName as ChangeRecord['table'],
      rowId: row.rowId,
      op: row.op as 'upsert' | 'delete',
      version,
      updatedAt: row.updatedAt.getTime(),
      deviceId: row.deviceId,
      data: row.op === 'upsert' ? payload : undefined,
    };
  });

  return {
    changes,
    nextCursor: res.nextCursor,
    hasMore: res.hasMore,
  };
}

/** Build a full user-scoped snapshot as ChangeRecords for bootstrapping a new device. */
export async function processSnapshot(params: {
  db: TallyoPgDb;
  userId: string;
}): Promise<SnapshotResponse> {
  const repo = createPgServerRepo(params.db);
  const snap = await repo.getSnapshot(params.userId);
  const changes: ChangeRecord[] = [];

  for (const a of snap.accounts) {
    changes.push({
      table: 'accounts',
      rowId: a.id,
      op: a.deletedAt ? 'delete' : 'upsert',
      version: a.version,
      updatedAt: a.updatedAt.getTime(),
      deviceId: a.deviceId,
      data: a.deletedAt
        ? undefined
        : {
            name: a.name,
            type: a.type,
            currency: a.currency,
            openingBalanceMinor: a.openingBalanceMinor,
            archived: a.archived,
          },
    });
  }
  for (const c of snap.categories) {
    changes.push({
      table: 'categories',
      rowId: c.id,
      op: c.deletedAt ? 'delete' : 'upsert',
      version: c.version,
      updatedAt: c.updatedAt.getTime(),
      deviceId: c.deviceId,
      data: c.deletedAt
        ? undefined
        : { name: c.name, parentId: c.parentId, kind: c.kind, icon: c.icon, color: c.color },
    });
  }
  for (const tg of snap.transactionGroups) {
    changes.push({
      table: 'transaction_groups',
      rowId: tg.id,
      op: tg.deletedAt ? 'delete' : 'upsert',
      version: tg.version,
      updatedAt: tg.updatedAt.getTime(),
      deviceId: tg.deviceId,
      data: tg.deletedAt
        ? undefined
        : {
            accountId: tg.accountId,
            totalMinor: tg.totalMinor,
            currency: tg.currency,
            occurredOn: tg.occurredOn,
            merchant: tg.merchant,
            note: tg.note,
            source: tg.source,
          },
    });
  }
  for (const r of snap.recurringRules) {
    changes.push({
      table: 'recurring_rules',
      rowId: r.id,
      op: r.deletedAt ? 'delete' : 'upsert',
      version: r.version,
      updatedAt: r.updatedAt.getTime(),
      deviceId: r.deviceId,
      data: r.deletedAt
        ? undefined
        : {
            templateJson: r.templateJson,
            frequency: r.frequency,
            intervalN: r.intervalN,
            nextDueOn: r.nextDueOn,
            endsOn: r.endsOn,
          },
    });
  }
  for (const t of snap.transactions) {
    changes.push({
      table: 'transactions',
      rowId: t.id,
      op: t.deletedAt ? 'delete' : 'upsert',
      version: t.version,
      updatedAt: t.updatedAt.getTime(),
      deviceId: t.deviceId,
      data: t.deletedAt
        ? undefined
        : {
            accountId: t.accountId,
            categoryId: t.categoryId,
            amountMinor: t.amountMinor,
            currency: t.currency,
            occurredOn: t.occurredOn,
            merchant: t.merchant,
            note: t.note,
            transferGroupId: t.transferGroupId,
            splitGroupId: t.splitGroupId,
            recurringRuleId: t.recurringRuleId,
            source: t.source,
            aiCategoryConfidence: t.aiCategoryConfidence,
          },
    });
  }
  for (const g of snap.goals) {
    changes.push({
      table: 'goals',
      rowId: g.id,
      op: g.deletedAt ? 'delete' : 'upsert',
      version: g.version,
      updatedAt: g.updatedAt.getTime(),
      deviceId: g.deviceId,
      data: g.deletedAt
        ? undefined
        : { name: g.name, targetMinor: g.targetMinor, savedMinor: g.savedMinor, dueOn: g.dueOn },
    });
  }
  for (const b of snap.budgets) {
    changes.push({
      table: 'budgets',
      rowId: b.id,
      op: b.deletedAt ? 'delete' : 'upsert',
      version: b.version,
      updatedAt: b.updatedAt.getTime(),
      deviceId: b.deviceId,
      data: b.deletedAt
        ? undefined
        : {
            categoryId: b.categoryId,
            month: b.month,
            limitMinor: b.limitMinor,
            rollover: b.rollover,
          },
    });
  }
  for (const mr of snap.merchantRules) {
    changes.push({
      table: 'merchant_rules',
      rowId: mr.id,
      op: mr.deletedAt ? 'delete' : 'upsert',
      version: mr.version,
      updatedAt: mr.updatedAt.getTime(),
      deviceId: mr.deviceId,
      data: mr.deletedAt
        ? undefined
        : { pattern: mr.pattern, categoryId: mr.categoryId, hits: mr.hits },
    });
  }
  for (const tag of snap.tags) {
    changes.push({
      table: 'tags',
      rowId: tag.id,
      op: tag.deletedAt ? 'delete' : 'upsert',
      version: tag.version,
      updatedAt: tag.updatedAt.getTime(),
      deviceId: tag.deviceId,
      data: tag.deletedAt ? undefined : { name: tag.name },
    });
  }
  for (const tt of snap.transactionTags) {
    changes.push({
      table: 'transaction_tags',
      rowId: `${tt.transactionId}:${tt.tagId}`,
      op: 'upsert',
      version: 1,
      updatedAt: 0,
      deviceId: '0192f0c4-0000-7000-8000-000000000000',
      data: { transactionId: tt.transactionId, tagId: tt.tagId },
    });
  }
  for (const ag of snap.housingAgreements) {
    changes.push({
      table: 'housing_agreements',
      rowId: ag.id,
      op: ag.deletedAt ? 'delete' : 'upsert',
      version: ag.version,
      updatedAt: ag.updatedAt.getTime(),
      deviceId: ag.deviceId,
      data: ag.deletedAt
        ? undefined
        : {
            propertyName: ag.propertyName,
            address: ag.address,
            occupancyType: ag.occupancyType,
            status: ag.status,
            startOn: ag.startOn,
            endOn: ag.endOn,
            rentDueDay: ag.rentDueDay,
            billingCycleMode: ag.billingCycleMode,
            billingCycleConfirmed: ag.billingCycleConfirmed,
            billingIssueTiming: ag.billingIssueTiming,
            billingIssueDay: ag.billingIssueDay,
            rentPeriodOffsetMonths: ag.rentPeriodOffsetMonths,
            meteredPeriodOffsetMonths: ag.meteredPeriodOffsetMonths,
            defaultDueAfterDays: ag.defaultDueAfterDays,
            monthlyRentMinor: ag.monthlyRentMinor,
            securityDepositDueMinor: ag.securityDepositDueMinor,
            lockInMonths: ag.lockInMonths,
            noticePeriodDays: ag.noticePeriodDays,
            minimumStayMonths: ag.minimumStayMonths,
            currency: ag.currency,
            notes: ag.notes,
          },
    });
  }
  for (const cd of snap.housingChargeDefinitions) {
    changes.push({
      table: 'housing_charge_definitions',
      rowId: cd.id,
      op: cd.deletedAt ? 'delete' : 'upsert',
      version: cd.version,
      updatedAt: cd.updatedAt.getTime(),
      deviceId: cd.deviceId,
      data: cd.deletedAt
        ? undefined
        : {
            agreementId: cd.agreementId,
            code: cd.code,
            name: cd.name,
            pricingMode: cd.pricingMode,
            unitCode: cd.unitCode,
            rateMinor: cd.rateMinor,
            categoryId: cd.categoryId,
            isActive: cd.isActive,
            effectiveFrom: cd.effectiveFrom,
            effectiveTo: cd.effectiveTo,
            servicePeriodOffsetMonths: cd.servicePeriodOffsetMonths,
            notes: cd.notes,
          },
    });
  }
  for (const mr of snap.housingMeterReadings) {
    changes.push({
      table: 'housing_meter_readings',
      rowId: mr.id,
      op: mr.deletedAt ? 'delete' : 'upsert',
      version: mr.version,
      updatedAt: mr.updatedAt.getTime(),
      deviceId: mr.deviceId,
      data: mr.deletedAt
        ? undefined
        : {
            agreementId: mr.agreementId,
            chargeDefinitionId: mr.chargeDefinitionId,
            readingOn: mr.readingOn,
            readingMilli: mr.readingMilli,
            note: mr.note,
            sourceDataJson: mr.sourceDataJson,
          },
    });
  }
  for (const bill of snap.housingBills) {
    changes.push({
      table: 'housing_bills',
      rowId: bill.id,
      op: bill.deletedAt ? 'delete' : 'upsert',
      version: bill.version,
      updatedAt: bill.updatedAt.getTime(),
      deviceId: bill.deviceId,
      data: bill.deletedAt
        ? undefined
        : {
            agreementId: bill.agreementId,
            periodStart: bill.periodStart,
            periodEnd: bill.periodEnd,
            billingMonth: bill.billingMonth,
            invoiceOn: bill.invoiceOn,
            rentPeriodStart: bill.rentPeriodStart,
            rentPeriodEnd: bill.rentPeriodEnd,
            utilityPeriodStart: bill.utilityPeriodStart,
            utilityPeriodEnd: bill.utilityPeriodEnd,
            dueOn: bill.dueOn,
            status: bill.status,
            currency: bill.currency,
            totalMinor: bill.totalMinor,
            paidMinor: bill.paidMinor,
            notes: bill.notes,
          },
    });
  }
  for (const item of snap.housingBillItems) {
    changes.push({
      table: 'housing_bill_items',
      rowId: item.id,
      op: item.deletedAt ? 'delete' : 'upsert',
      version: item.version,
      updatedAt: item.updatedAt.getTime(),
      deviceId: item.deviceId,
      data: item.deletedAt
        ? undefined
        : {
            billId: item.billId,
            chargeDefinitionId: item.chargeDefinitionId,
            name: item.name,
            pricingMode: item.pricingMode,
            unitCode: item.unitCode,
            servicePeriodStart: item.servicePeriodStart,
            servicePeriodEnd: item.servicePeriodEnd,
            servicePeriodOffsetMonths: item.servicePeriodOffsetMonths,
            previousReadingMilli: item.previousReadingMilli,
            currentReadingMilli: item.currentReadingMilli,
            quantityMilli: item.quantityMilli,
            rateMinor: item.rateMinor,
            calculatedAmountMinor: item.calculatedAmountMinor,
            manualAmountMinor: item.manualAmountMinor,
            amountMinor: item.amountMinor,
            isManualOverride: item.isManualOverride,
            overrideReason: item.overrideReason,
            categoryId: item.categoryId,
            calculationSnapshotJson: item.calculationSnapshotJson,
          },
    });
  }
  for (const pay of snap.housingPayments) {
    changes.push({
      table: 'housing_payments',
      rowId: pay.id,
      op: pay.deletedAt ? 'delete' : 'upsert',
      version: pay.version,
      updatedAt: pay.updatedAt.getTime(),
      deviceId: pay.deviceId,
      data: pay.deletedAt
        ? undefined
        : {
            billId: pay.billId,
            paidOn: pay.paidOn,
            amountMinor: pay.amountMinor,
            paidBy: pay.paidBy,
            paymentMethod: pay.paymentMethod,
            transactionGroupId: pay.transactionGroupId,
            notes: pay.notes,
          },
    });
  }
  for (const alloc of snap.housingPaymentAllocations) {
    changes.push({
      table: 'housing_payment_allocations',
      rowId: alloc.id,
      op: 'upsert',
      version: 1,
      updatedAt: alloc.updatedAt.getTime(),
      deviceId: '0192f0c4-0000-7000-8000-000000000000',
      data: {
        paymentId: alloc.paymentId,
        billItemId: alloc.billItemId,
        amountMinor: alloc.amountMinor,
      },
    });
  }
  for (const dep of snap.housingDeposits) {
    changes.push({
      table: 'housing_deposits',
      rowId: dep.id,
      op: dep.deletedAt ? 'delete' : 'upsert',
      version: dep.version,
      updatedAt: dep.updatedAt.getTime(),
      deviceId: dep.deviceId,
      data: dep.deletedAt
        ? undefined
        : {
            agreementId: dep.agreementId,
            depositType: dep.depositType,
            dueMinor: dep.dueMinor,
            paidMinor: dep.paidMinor,
            refundedMinor: dep.refundedMinor,
            retainedMinor: dep.retainedMinor,
            appliedMinor: dep.appliedMinor,
            paidOn: dep.paidOn,
            refundOn: dep.refundOn,
            transactionGroupId: dep.transactionGroupId,
            notes: dep.notes,
          },
    });
  }

  return { snapshotSeq: snap.snapshotSeq, changes };
}
