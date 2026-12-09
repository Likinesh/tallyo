import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  createPgServerRepo,
  pgAccountsTable,
  pgBudgetsTable,
  pgCategoriesTable,
  pgGoalsTable,
  pgMerchantRulesTable,
  pgRecurringRulesTable,
  pgServerChangesTable,
  pgTagsTable,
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
} from './schemas.js';

function isIncomingNewer(
  existing: { updatedAt: Date; deviceId: string; version?: number } | undefined,
  incoming: { updatedAt: number; deviceId: string; version?: number },
): 'apply' | 'idempotent' | 'stale' {
  if (!existing) return 'apply';
  const existingMs = existing.updatedAt.getTime();
  if (incoming.updatedAt > existingMs) return 'apply';
  if (incoming.updatedAt < existingMs) return 'stale';
  if (incoming.deviceId === existing.deviceId) {
    return (incoming.version ?? 1) > (existing.version ?? 1) ? 'apply' : 'idempotent';
  }
  return incoming.deviceId > existing.deviceId ? 'apply' : 'stale';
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

    return { accepted, rejected, serverSeq, conflictsResolved };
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

  return { snapshotSeq: snap.snapshotSeq, changes };
}
