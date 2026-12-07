import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  AccountTypeSchema,
  CurrencyCodeSchema,
  DEFAULT_CURRENCY,
  MinorUnitsSchema,
  NotFoundError,
  ValidationError,
  type Account,
} from '@tallyo/core';
import { accountsTable, transactionsTable } from '../schema.js';
import { appendChangeLog, type RepoContext } from './context.js';

const CreateAccountInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(100),
  type: AccountTypeSchema,
  currency: CurrencyCodeSchema.default(DEFAULT_CURRENCY),
  openingBalanceMinor: MinorUnitsSchema.default(0),
  archived: z.boolean().default(false),
});

const UpdateAccountInputSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  type: AccountTypeSchema.optional(),
  currency: CurrencyCodeSchema.optional(),
  openingBalanceMinor: MinorUnitsSchema.optional(),
  archived: z.boolean().optional(),
});

/** Account entity enriched with derived current balance. */
export interface AccountWithBalance extends Account {
  balanceMinor: number;
}

/** Input payload to create an account. */
export type CreateAccountInput = z.input<typeof CreateAccountInputSchema>;

/** Input payload to update an account. */
export type UpdateAccountInput = z.input<typeof UpdateAccountInputSchema>;

/** Repository for managing accounts and deriving balances. */
export function createAccountsRepo(ctx: RepoContext) {
  return {
    /** Create a new account and record an upsert in change_log. */
    async create(rawInput: CreateAccountInput): Promise<Account> {
      const parsed = CreateAccountInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const input = parsed.data;
      const now = ctx.clock.now();
      const id = input.id ?? ctx.generateId();

      const record: Account = {
        id,
        name: input.name,
        type: input.type,
        currency: input.currency,
        openingBalanceMinor: input.openingBalanceMinor,
        archived: input.archived,
        updatedAt: now,
        deletedAt: null,
        deviceId: ctx.deviceId,
        version: 1,
      };

      await ctx.db.transaction(async (tx) => {
        await tx.insert(accountsTable).values(record);
        await appendChangeLog(tx, {
          tableName: 'accounts',
          rowId: record.id,
          op: 'upsert',
          payload: { ...record },
          createdAt: now,
        });
      });

      return record;
    },

    /** Fetch a single non-deleted account by ID. */
    async getById(id: string): Promise<Account | null> {
      const rows = await ctx.db
        .select()
        .from(accountsTable)
        .where(and(eq(accountsTable.id, id), isNull(accountsTable.deletedAt)))
        .limit(1);
      return rows[0] ?? null;
    },

    /** List all non-deleted accounts with computed current balances. */
    async listWithBalances(options?: { includeArchived?: boolean }): Promise<AccountWithBalance[]> {
      const accounts = await ctx.db
        .select()
        .from(accountsTable)
        .where(
          options?.includeArchived
            ? isNull(accountsTable.deletedAt)
            : and(isNull(accountsTable.deletedAt), eq(accountsTable.archived, false)),
        );

      const sums = await ctx.db
        .select({
          accountId: transactionsTable.accountId,
          txSum: sql<number>`coalesce(sum(${transactionsTable.amountMinor}), 0)`.as('tx_sum'),
        })
        .from(transactionsTable)
        .where(isNull(transactionsTable.deletedAt))
        .groupBy(transactionsTable.accountId);

      const sumMap = new Map<string, number>();
      for (const row of sums) {
        sumMap.set(row.accountId, Number(row.txSum ?? 0));
      }

      return accounts.map((acc) => ({
        ...acc,
        balanceMinor: acc.openingBalanceMinor + (sumMap.get(acc.id) ?? 0),
      }));
    },

    /** Update an existing account and append an upsert to change_log. */
    async update(id: string, rawPatch: UpdateAccountInput): Promise<Account> {
      const parsed = UpdateAccountInputSchema.safeParse(rawPatch);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const patch = parsed.data;
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const existingRows = await tx
          .select()
          .from(accountsTable)
          .where(and(eq(accountsTable.id, id), isNull(accountsTable.deletedAt)))
          .limit(1);
        const existing = existingRows[0];
        if (!existing) {
          throw new NotFoundError('Account', id);
        }

        const updated: Account = {
          ...existing,
          name: patch.name ?? existing.name,
          type: patch.type ?? existing.type,
          currency: patch.currency ?? existing.currency,
          openingBalanceMinor: patch.openingBalanceMinor ?? existing.openingBalanceMinor,
          archived: patch.archived ?? existing.archived,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: existing.version + 1,
        };

        await tx
          .update(accountsTable)
          .set({
            name: updated.name,
            type: updated.type,
            currency: updated.currency,
            openingBalanceMinor: updated.openingBalanceMinor,
            archived: updated.archived,
            updatedAt: updated.updatedAt,
            deviceId: updated.deviceId,
            version: updated.version,
          })
          .where(eq(accountsTable.id, id));

        await appendChangeLog(tx, {
          tableName: 'accounts',
          rowId: id,
          op: 'upsert',
          payload: { ...updated },
          createdAt: now,
        });

        return updated;
      });
    },

    /** Soft-delete an account and append a delete entry to change_log. */
    async softDelete(id: string): Promise<Account> {
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const existingRows = await tx
          .select()
          .from(accountsTable)
          .where(and(eq(accountsTable.id, id), isNull(accountsTable.deletedAt)))
          .limit(1);
        const existing = existingRows[0];
        if (!existing) {
          throw new NotFoundError('Account', id);
        }

        const deleted: Account = {
          ...existing,
          deletedAt: now,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: existing.version + 1,
        };

        await tx
          .update(accountsTable)
          .set({
            deletedAt: deleted.deletedAt,
            updatedAt: deleted.updatedAt,
            deviceId: deleted.deviceId,
            version: deleted.version,
          })
          .where(eq(accountsTable.id, id));

        await appendChangeLog(tx, {
          tableName: 'accounts',
          rowId: id,
          op: 'delete',
          payload: {
            id,
            deletedAt: deleted.deletedAt,
            updatedAt: deleted.updatedAt,
            deviceId: deleted.deviceId,
            version: deleted.version,
          },
          createdAt: now,
        });

        return deleted;
      });
    },
  };
}
