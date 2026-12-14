import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  CurrencyCodeSchema,
  DEFAULT_CURRENCY,
  LocalDateSchema,
  MinorUnitsSchema,
  NotFoundError,
  RecurringFrequencySchema,
  ValidationError,
  collectDueRecurringOccurrences,
  type RecurringRule,
  type RecurringTemplate,
  type Transaction,
} from '@tallyo/core';
import { recurringRulesTable, transactionsTable } from '../schema.js';
import { appendChangeLog, type RepoContext } from './context.js';

const RecurringTemplateSchema = z.object({
  accountId: z.string().min(1),
  categoryId: z.string().min(1).nullable().default(null),
  amountMinor: MinorUnitsSchema,
  currency: CurrencyCodeSchema.default(DEFAULT_CURRENCY),
  merchant: z.string().trim().max(200).nullable().default(null),
  note: z.string().trim().max(1000).nullable().default(null),
});

const CreateRecurringRuleInputSchema = z.object({
  id: z.string().min(1).optional(),
  template: RecurringTemplateSchema,
  frequency: RecurringFrequencySchema,
  intervalN: z.number().int().positive().default(1),
  nextDueOn: LocalDateSchema,
  endsOn: LocalDateSchema.nullable().default(null),
});

/** Input payload for creating a recurring transaction rule. */
export type CreateRecurringRuleInput = z.input<typeof CreateRecurringRuleInputSchema>;

const UpdateRecurringRuleInputSchema = z.object({
  merchant: z.string().trim().max(200).nullable().optional(),
  amountMinor: MinorUnitsSchema.optional(),
  frequency: RecurringFrequencySchema.optional(),
  nextDueOn: LocalDateSchema.optional(),
  endsOn: LocalDateSchema.nullable().optional(),
});

/** Input payload for updating a recurring transaction rule. */
export type UpdateRecurringRuleInput = z.input<typeof UpdateRecurringRuleInputSchema>;

function rowToRule(row: typeof recurringRulesTable.$inferSelect): RecurringRule {
  return {
    id: row.id,
    template: JSON.parse(row.templateJson) as RecurringTemplate,
    frequency: row.frequency,
    intervalN: row.intervalN,
    nextDueOn: row.nextDueOn,
    endsOn: row.endsOn,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
    deviceId: row.deviceId,
    version: row.version,
  };
}

/** Repository for recurring rules and deterministic due-transaction generation. */
export function createRecurringRepo(ctx: RepoContext) {
  return {
    /** Create a recurring rule and append an upsert to change_log. */
    async create(rawInput: z.input<typeof CreateRecurringRuleInputSchema>): Promise<RecurringRule> {
      const parsed = CreateRecurringRuleInputSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const input = parsed.data;
      const now = ctx.clock.now();
      const id = input.id ?? ctx.generateId();
      const templateJson = JSON.stringify(input.template);

      await ctx.db.transaction(async (tx) => {
        await tx.insert(recurringRulesTable).values({
          id,
          templateJson,
          frequency: input.frequency,
          intervalN: input.intervalN,
          nextDueOn: input.nextDueOn,
          endsOn: input.endsOn,
          updatedAt: now,
          deletedAt: null,
          deviceId: ctx.deviceId,
          version: 1,
        });

        await appendChangeLog(tx, {
          tableName: 'recurring_rules',
          rowId: id,
          op: 'upsert',
          payload: {
            id,
            templateJson,
            frequency: input.frequency,
            intervalN: input.intervalN,
            nextDueOn: input.nextDueOn,
            endsOn: input.endsOn,
            updatedAt: now,
            deletedAt: null,
            deviceId: ctx.deviceId,
            version: 1,
          },
          createdAt: now,
        });
      });

      return {
        id,
        template: input.template,
        frequency: input.frequency,
        intervalN: input.intervalN,
        nextDueOn: input.nextDueOn,
        endsOn: input.endsOn,
        updatedAt: now,
        deletedAt: null,
        deviceId: ctx.deviceId,
        version: 1,
      };
    },

    /** List all non-deleted recurring rules. */
    async list(): Promise<RecurringRule[]> {
      const rows = await ctx.db
        .select()
        .from(recurringRulesTable)
        .where(isNull(recurringRulesTable.deletedAt));
      return rows.map(rowToRule);
    },

    /** Generate all due recurring transactions up to upToDate without creating duplicates. */
    async generateDueTransactions(upToDate: string = ctx.clock.today()): Promise<Transaction[]> {
      const parsedDate = LocalDateSchema.safeParse(upToDate);
      if (!parsedDate.success) {
        throw new ValidationError(parsedDate.error.message);
      }
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const ruleRows = await tx
          .select()
          .from(recurringRulesTable)
          .where(isNull(recurringRulesTable.deletedAt));

        const existingRecurringTxs = await tx
          .select({
            recurringRuleId: transactionsTable.recurringRuleId,
            occurredOn: transactionsTable.occurredOn,
            deletedAt: transactionsTable.deletedAt,
          })
          .from(transactionsTable)
          .where(isNull(transactionsTable.deletedAt));

        const created: Transaction[] = [];

        for (const row of ruleRows) {
          const rule = rowToRule(row);
          const { dueDates, nextDueOn } = collectDueRecurringOccurrences(
            rule,
            upToDate,
            existingRecurringTxs,
          );

          for (const dueDate of dueDates) {
            const txRecord: Transaction = {
              id: ctx.generateId(),
              accountId: rule.template.accountId,
              categoryId: rule.template.categoryId,
              amountMinor: rule.template.amountMinor,
              currency: rule.template.currency,
              occurredOn: dueDate,
              merchant: rule.template.merchant,
              note: rule.template.note,
              transferGroupId: null,
              recurringRuleId: rule.id,
              source: 'recurring',
              aiCategoryConfidence: null,
              updatedAt: now,
              deletedAt: null,
              deviceId: ctx.deviceId,
              version: 1,
            };

            await tx.insert(transactionsTable).values(txRecord);
            await appendChangeLog(tx, {
              tableName: 'transactions',
              rowId: txRecord.id,
              op: 'upsert',
              payload: { ...txRecord },
              createdAt: now,
            });
            created.push(txRecord);
          }

          if (nextDueOn !== rule.nextDueOn) {
            const nextVersion = rule.version + 1;
            await tx
              .update(recurringRulesTable)
              .set({
                nextDueOn,
                updatedAt: now,
                deviceId: ctx.deviceId,
                version: nextVersion,
              })
              .where(eq(recurringRulesTable.id, rule.id));

            await appendChangeLog(tx, {
              tableName: 'recurring_rules',
              rowId: rule.id,
              op: 'upsert',
              payload: {
                id: rule.id,
                templateJson: row.templateJson,
                frequency: rule.frequency,
                intervalN: rule.intervalN,
                nextDueOn,
                endsOn: rule.endsOn,
                updatedAt: now,
                deletedAt: null,
                deviceId: ctx.deviceId,
                version: nextVersion,
              },
              createdAt: now,
            });
          }
        }

        return created;
      });
    },

    /** Update a recurring rule and append an upsert entry to change_log. */
    async update(
      id: string,
      rawPatch: z.input<typeof UpdateRecurringRuleInputSchema>,
    ): Promise<RecurringRule> {
      const parsed = UpdateRecurringRuleInputSchema.safeParse(rawPatch);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.message);
      }
      const patch = parsed.data;
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(recurringRulesTable)
          .where(and(eq(recurringRulesTable.id, id), isNull(recurringRulesTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('RecurringRule', id);
        }

        const currentTemplate = JSON.parse(existing.templateJson) as RecurringTemplate;
        const nextTemplate: RecurringTemplate = {
          ...currentTemplate,
          ...(patch.merchant !== undefined ? { merchant: patch.merchant } : {}),
          ...(patch.amountMinor !== undefined ? { amountMinor: patch.amountMinor } : {}),
        };
        const nextTemplateJson = JSON.stringify(nextTemplate);
        const nextFrequency = patch.frequency ?? existing.frequency;
        const nextDueOn = patch.nextDueOn ?? existing.nextDueOn;
        const nextEndsOn = patch.endsOn !== undefined ? patch.endsOn : existing.endsOn;
        const nextVersion = existing.version + 1;

        await tx
          .update(recurringRulesTable)
          .set({
            templateJson: nextTemplateJson,
            frequency: nextFrequency,
            nextDueOn,
            endsOn: nextEndsOn,
            updatedAt: now,
            deviceId: ctx.deviceId,
            version: nextVersion,
          })
          .where(eq(recurringRulesTable.id, id));

        await appendChangeLog(tx, {
          tableName: 'recurring_rules',
          rowId: id,
          op: 'upsert',
          payload: {
            id,
            templateJson: nextTemplateJson,
            frequency: nextFrequency,
            intervalN: existing.intervalN,
            nextDueOn,
            endsOn: nextEndsOn,
            updatedAt: now,
            deletedAt: null,
            deviceId: ctx.deviceId,
            version: nextVersion,
          },
          createdAt: now,
        });

        return {
          ...rowToRule(existing),
          template: nextTemplate,
          frequency: nextFrequency,
          nextDueOn,
          endsOn: nextEndsOn,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: nextVersion,
        };
      });
    },

    /** Soft-delete a recurring rule and append a delete entry to change_log. */
    async softDelete(id: string): Promise<RecurringRule> {
      const now = ctx.clock.now();

      return ctx.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(recurringRulesTable)
          .where(and(eq(recurringRulesTable.id, id), isNull(recurringRulesTable.deletedAt)))
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new NotFoundError('RecurringRule', id);
        }

        const nextVersion = existing.version + 1;
        await tx
          .update(recurringRulesTable)
          .set({
            deletedAt: now,
            updatedAt: now,
            deviceId: ctx.deviceId,
            version: nextVersion,
          })
          .where(eq(recurringRulesTable.id, id));

        await appendChangeLog(tx, {
          tableName: 'recurring_rules',
          rowId: id,
          op: 'delete',
          payload: {
            id,
            deletedAt: now,
            updatedAt: now,
            deviceId: ctx.deviceId,
            version: nextVersion,
          },
          createdAt: now,
        });

        return {
          ...rowToRule(existing),
          deletedAt: now,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: nextVersion,
        };
      });
    },
  };
}
