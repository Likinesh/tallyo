import { and, asc, eq, gte, isNull, lte } from 'drizzle-orm';
import { z } from 'zod';
import {
  addDays,
  buildHousingAgreementImportPresets,
  CANONICAL_IDS,
  ConflictError,
  getMonthRange,
  MonthKeySchema,
  NotFoundError,
  resolveHousingBillPeriod,
  ValidationError,
} from '@tallyo/core';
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
import { appendChangeLog, type RepoContext } from './context.js';

const idSchema = z.string().min(1).max(100);
const dateSchema = z.iso.date();
const moneySchema = z.number().int().nonnegative().safe();
const agreementSchema = z.object({
  propertyName: z.string().trim().min(1).max(160),
  address: z.string().trim().max(500).nullable().default(null),
  occupancyType: z.enum(['rental', 'pg', 'other']),
  status: z.enum(['draft', 'active', 'notice_given', 'vacated', 'closed']).default('active'),
  startOn: dateSchema.nullable().default(null),
  endOn: dateSchema.nullable().default(null),
  rentDueDay: z.number().int().min(1).max(28).nullable().default(null),
  billingCycleMode: z
    .enum(['month_end_current_period', 'month_start_previous_utilities', 'custom', 'unconfigured'])
    .default('unconfigured'),
  billingCycleConfirmed: z.boolean().default(false),
  billingIssueTiming: z.enum(['month_end', 'month_start', 'custom_day']).default('month_end'),
  billingIssueDay: z.number().int().min(1).max(28).nullable().default(null),
  rentPeriodOffsetMonths: z.number().int().min(-120).max(120).default(0),
  meteredPeriodOffsetMonths: z.number().int().min(-120).max(120).default(0),
  defaultDueAfterDays: z.number().int().min(0).max(90).nullable().default(null),
  monthlyRentMinor: moneySchema.default(0),
  securityDepositDueMinor: moneySchema.default(0),
  currency: z.string().length(3).default('INR'),
  notes: z.string().max(2000).nullable().default(null),
});
const billItemSchema = z.object({
  id: idSchema.optional(),
  chargeDefinitionId: idSchema.nullable().default(null),
  name: z.string().trim().min(1).max(160),
  pricingMode: z.enum(['fixed', 'metered', 'quantity', 'per_day', 'per_person', 'per_item']),
  unitCode: z.enum(['flat', 'unit', 'kwh', 'litre', 'cylinder', 'day', 'person', 'item', 'month']),
  rateMinor: moneySchema,
  calculatedAmountMinor: moneySchema,
  manualAmountMinor: moneySchema.nullable().default(null),
  amountMinor: moneySchema,
  isManualOverride: z.boolean().default(false),
  overrideReason: z.string().trim().max(500).nullable().default(null),
  categoryId: idSchema.nullable().default(null),
  servicePeriodStart: dateSchema.nullable().default(null),
  servicePeriodEnd: dateSchema.nullable().default(null),
  servicePeriodOffsetMonths: z.number().int().min(-120).max(120).nullable().default(null),
  previousReadingMilli: z.number().int().nonnegative().nullable().default(null),
  currentReadingMilli: z.number().int().nonnegative().nullable().default(null),
  quantityMilli: z.number().int().nonnegative().nullable().default(null),
  calculationSnapshotJson: z.string().max(20_000).default('{}'),
});

/** Local-first repository for housing agreements, billing evidence, payments, and deposits. */
export function createHousingRepo(ctx: RepoContext) {
  const stamp = () => ({
    updatedAt: ctx.clock.now(),
    deletedAt: null,
    deviceId: ctx.deviceId,
    version: 1,
  });
  return {
    async createAgreement(raw: unknown) {
      const parsed = agreementSchema.safeParse(raw);
      if (!parsed.success) throw new ValidationError(parsed.error.message);
      const record = { id: ctx.generateId(), ...parsed.data, ...stamp() };
      await ctx.db.transaction(async (tx) => {
        await tx.insert(housingAgreementsTable).values(record);
        await appendChangeLog(tx, {
          tableName: 'housing_agreements',
          rowId: record.id,
          op: 'upsert',
          payload: { ...record },
          createdAt: record.updatedAt,
        });
      });
      return record;
    },
    async updateAgreement(id: string, raw: unknown) {
      const parsed = agreementSchema.safeParse(raw);
      if (!parsed.success) throw new ValidationError(parsed.error.message);
      const existing = await this.getAgreement(id);
      if (!existing) throw new NotFoundError('Housing agreement', id);
      const now = ctx.clock.now();
      const updated = {
        ...existing,
        ...parsed.data,
        updatedAt: now,
        version: existing.version + 1,
        deviceId: ctx.deviceId,
      };
      await ctx.db.transaction(async (tx) => {
        await tx
          .update(housingAgreementsTable)
          .set(updated)
          .where(eq(housingAgreementsTable.id, id));
        await appendChangeLog(tx, {
          tableName: 'housing_agreements',
          rowId: id,
          op: 'upsert',
          payload: { ...updated },
          createdAt: now,
        });
      });
      return updated;
    },
    /** Soft-delete a housing agreement and its non-settled child housing records cleanly. */
    async deleteAgreement(id: string) {
      const existing = await this.getAgreement(id);
      if (!existing) throw new NotFoundError('Housing agreement', id);
      const now = ctx.clock.now();
      return ctx.db.transaction(async (tx) => {
        const [bills, charges, readings, deposits] = await Promise.all([
          tx
            .select()
            .from(housingBillsTable)
            .where(and(eq(housingBillsTable.agreementId, id), isNull(housingBillsTable.deletedAt))),
          tx
            .select()
            .from(housingChargeDefinitionsTable)
            .where(
              and(
                eq(housingChargeDefinitionsTable.agreementId, id),
                isNull(housingChargeDefinitionsTable.deletedAt),
              ),
            ),
          tx
            .select()
            .from(housingMeterReadingsTable)
            .where(
              and(
                eq(housingMeterReadingsTable.agreementId, id),
                isNull(housingMeterReadingsTable.deletedAt),
              ),
            ),
          tx
            .select()
            .from(housingDepositsTable)
            .where(
              and(eq(housingDepositsTable.agreementId, id), isNull(housingDepositsTable.deletedAt)),
            ),
        ]);

        const markDeleted = async (
          tableName:
            | 'housing_agreements'
            | 'housing_bills'
            | 'housing_bill_items'
            | 'housing_charge_definitions'
            | 'housing_meter_readings'
            | 'housing_deposits',
          rowId: string,
          version: number,
        ) => {
          await appendChangeLog(tx, {
            tableName,
            rowId,
            op: 'delete',
            payload: {
              id: rowId,
              deletedAt: now,
              updatedAt: now,
              deviceId: ctx.deviceId,
              version: version + 1,
            },
            createdAt: now,
          });
        };

        for (const b of bills) {
          const billItems = await tx
            .select()
            .from(housingBillItemsTable)
            .where(
              and(eq(housingBillItemsTable.billId, b.id), isNull(housingBillItemsTable.deletedAt)),
            );
          for (const item of billItems) {
            await tx
              .update(housingBillItemsTable)
              .set({
                deletedAt: now,
                updatedAt: now,
                deviceId: ctx.deviceId,
                version: item.version + 1,
              })
              .where(eq(housingBillItemsTable.id, item.id));
            await markDeleted('housing_bill_items', item.id, item.version);
          }
          await tx
            .update(housingBillsTable)
            .set({
              deletedAt: now,
              updatedAt: now,
              deviceId: ctx.deviceId,
              version: b.version + 1,
            })
            .where(eq(housingBillsTable.id, b.id));
          await markDeleted('housing_bills', b.id, b.version);
        }

        for (const r of readings) {
          await tx
            .update(housingMeterReadingsTable)
            .set({
              deletedAt: now,
              updatedAt: now,
              deviceId: ctx.deviceId,
              version: r.version + 1,
            })
            .where(eq(housingMeterReadingsTable.id, r.id));
          await markDeleted('housing_meter_readings', r.id, r.version);
        }

        for (const c of charges) {
          await tx
            .update(housingChargeDefinitionsTable)
            .set({
              deletedAt: now,
              updatedAt: now,
              deviceId: ctx.deviceId,
              version: c.version + 1,
            })
            .where(eq(housingChargeDefinitionsTable.id, c.id));
          await markDeleted('housing_charge_definitions', c.id, c.version);
        }

        for (const d of deposits) {
          await tx
            .update(housingDepositsTable)
            .set({
              deletedAt: now,
              updatedAt: now,
              deviceId: ctx.deviceId,
              version: d.version + 1,
            })
            .where(eq(housingDepositsTable.id, d.id));
          await markDeleted('housing_deposits', d.id, d.version);
        }

        const deletedAgreement = {
          ...existing,
          deletedAt: now,
          updatedAt: now,
          deviceId: ctx.deviceId,
          version: existing.version + 1,
        };
        await tx
          .update(housingAgreementsTable)
          .set({
            deletedAt: now,
            updatedAt: now,
            deviceId: ctx.deviceId,
            version: deletedAgreement.version,
          })
          .where(eq(housingAgreementsTable.id, id));
        await markDeleted('housing_agreements', id, existing.version);
        return deletedAgreement;
      });
    },
    async listAgreements() {
      return ctx.db
        .select()
        .from(housingAgreementsTable)
        .where(isNull(housingAgreementsTable.deletedAt))
        .orderBy(asc(housingAgreementsTable.propertyName));
    },
    /** Idempotently import recommended 06 housing agreement presets with unconfirmed cycle flags. */
    async importRecommendedAgreements() {
      const presets = buildHousingAgreementImportPresets();
      const existing = await this.listAgreements();
      const existingNames = new Set(existing.map((row) => row.propertyName.toLowerCase()));
      const created: Array<typeof housingAgreementsTable.$inferSelect> = [];
      await ctx.db.transaction(async (tx) => {
        for (const preset of presets) {
          if (existingNames.has(preset.propertyName.toLowerCase())) continue;
          const agreement = {
            id: ctx.generateId(),
            propertyName: preset.propertyName,
            address: null,
            occupancyType: preset.occupancyType,
            status: preset.status,
            startOn: preset.startOn,
            endOn: preset.endOn,
            rentDueDay: preset.billingIssueDay,
            billingCycleMode: preset.billingCycleMode,
            billingCycleConfirmed: preset.billingCycleConfirmed,
            billingIssueTiming: preset.billingIssueTiming,
            billingIssueDay: preset.billingIssueDay,
            rentPeriodOffsetMonths: 0,
            meteredPeriodOffsetMonths: preset.meteredPeriodOffsetMonths,
            defaultDueAfterDays: 5,
            monthlyRentMinor: preset.monthlyRentMinor,
            securityDepositDueMinor: preset.securityDepositDueMinor,
            currency: 'INR',
            lockInMonths: preset.lockInMonths,
            noticePeriodDays: preset.noticePeriodDays,
            minimumStayMonths: preset.minimumStayMonths,
            notes: preset.notes,
            ...stamp(),
          };
          await tx.insert(housingAgreementsTable).values(agreement);
          await appendChangeLog(tx, {
            tableName: 'housing_agreements',
            rowId: agreement.id,
            op: 'upsert',
            payload: { ...agreement },
            createdAt: agreement.updatedAt,
          });
          if (preset.monthlyRentMinor > 0) {
            const rentDef = {
              id: ctx.generateId(),
              agreementId: agreement.id,
              code: 'rent',
              name: preset.occupancyType === 'pg' ? 'PG Monthly Stay & Rent' : 'Monthly Rent',
              pricingMode: 'fixed' as const,
              unitCode: 'month' as const,
              rateMinor: preset.monthlyRentMinor,
              categoryId:
                preset.occupancyType === 'pg'
                  ? CANONICAL_IDS.HOUSING_PG
                  : CANONICAL_IDS.HOUSING_RENT,
              effectiveFrom: preset.startOn,
              effectiveTo: preset.endOn,
              servicePeriodOffsetMonths: 0,
              notes: null,
              isActive: true,
              ...stamp(),
            };
            await tx.insert(housingChargeDefinitionsTable).values(rentDef);
            await appendChangeLog(tx, {
              tableName: 'housing_charge_definitions',
              rowId: rentDef.id,
              op: 'upsert',
              payload: { ...rentDef },
              createdAt: rentDef.updatedAt,
            });
          }
          if (preset.electricityRateMinor > 0) {
            const elecDef = {
              id: ctx.generateId(),
              agreementId: agreement.id,
              code: 'electricity',
              name: 'Metered Electricity',
              pricingMode: 'metered' as const,
              unitCode: 'kwh' as const,
              rateMinor: preset.electricityRateMinor,
              categoryId: CANONICAL_IDS.HOUSING_ELECTRICITY,
              effectiveFrom: preset.startOn,
              effectiveTo: preset.endOn,
              servicePeriodOffsetMonths: preset.meteredPeriodOffsetMonths,
              notes: 'Rate seeded from historical preset',
              isActive: true,
              ...stamp(),
            };
            await tx.insert(housingChargeDefinitionsTable).values(elecDef);
            await appendChangeLog(tx, {
              tableName: 'housing_charge_definitions',
              rowId: elecDef.id,
              op: 'upsert',
              payload: { ...elecDef },
              createdAt: elecDef.updatedAt,
            });
          }
          created.push(agreement);
        }
      });
      return { createdCount: created.length, agreements: await this.listAgreements() };
    },
    async getAgreement(id: string) {
      const rows = await ctx.db
        .select()
        .from(housingAgreementsTable)
        .where(and(eq(housingAgreementsTable.id, id), isNull(housingAgreementsTable.deletedAt)))
        .limit(1);
      return rows[0] ?? null;
    },
    async createChargeDefinition(input: {
      agreementId: string;
      code: string;
      name: string;
      pricingMode: 'fixed' | 'metered' | 'quantity' | 'per_day' | 'per_person' | 'per_item';
      unitCode:
        'flat' | 'unit' | 'kwh' | 'litre' | 'cylinder' | 'day' | 'person' | 'item' | 'month';
      rateMinor: number;
      categoryId?: string | null;
      effectiveFrom?: string | null;
      effectiveTo?: string | null;
      servicePeriodOffsetMonths?: number | null;
      notes?: string | null;
    }) {
      if (
        !idSchema.safeParse(input.agreementId).success ||
        !input.code.trim() ||
        !input.name.trim() ||
        !moneySchema.safeParse(input.rateMinor).success ||
        (input.effectiveFrom && !dateSchema.safeParse(input.effectiveFrom).success) ||
        (input.effectiveTo && !dateSchema.safeParse(input.effectiveTo).success) ||
        (input.effectiveFrom && input.effectiveTo && input.effectiveTo < input.effectiveFrom) ||
        (input.servicePeriodOffsetMonths !== undefined &&
          input.servicePeriodOffsetMonths !== null &&
          (!Number.isInteger(input.servicePeriodOffsetMonths) ||
            Math.abs(input.servicePeriodOffsetMonths) > 120))
      )
        throw new ValidationError('Invalid housing charge definition');
      const agreement = await this.getAgreement(input.agreementId);
      if (!agreement) throw new NotFoundError('Housing agreement', input.agreementId);
      const record = {
        id: ctx.generateId(),
        ...input,
        categoryId: input.categoryId ?? null,
        effectiveFrom: input.effectiveFrom ?? null,
        effectiveTo: input.effectiveTo ?? null,
        servicePeriodOffsetMonths: input.servicePeriodOffsetMonths ?? null,
        isActive: true,
        ...stamp(),
      };
      await ctx.db.transaction(async (tx) => {
        await tx.insert(housingChargeDefinitionsTable).values(record);
        await appendChangeLog(tx, {
          tableName: 'housing_charge_definitions',
          rowId: record.id,
          op: 'upsert',
          payload: { ...record },
          createdAt: record.updatedAt,
        });
      });
      return record;
    },
    async updateChargeDefinition(
      id: string,
      patch: {
        name?: string;
        pricingMode?: 'fixed' | 'metered' | 'quantity' | 'per_day' | 'per_person' | 'per_item';
        unitCode?:
          'flat' | 'unit' | 'kwh' | 'litre' | 'cylinder' | 'day' | 'person' | 'item' | 'month';
        rateMinor?: number;
        effectiveFrom?: string | null;
        effectiveTo?: string | null;
        servicePeriodOffsetMonths?: number | null;
        notes?: string | null;
      },
    ) {
      const existing = (
        await ctx.db
          .select()
          .from(housingChargeDefinitionsTable)
          .where(
            and(
              eq(housingChargeDefinitionsTable.id, id),
              isNull(housingChargeDefinitionsTable.deletedAt),
            ),
          )
          .limit(1)
      )[0];
      if (!existing) throw new NotFoundError('Housing charge definition', id);
      const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
      const nextRate = patch.rateMinor ?? existing.rateMinor;
      const nextFrom =
        patch.effectiveFrom !== undefined ? patch.effectiveFrom : existing.effectiveFrom;
      const nextTo = patch.effectiveTo !== undefined ? patch.effectiveTo : existing.effectiveTo;
      const nextOffset =
        patch.servicePeriodOffsetMonths !== undefined
          ? patch.servicePeriodOffsetMonths
          : existing.servicePeriodOffsetMonths;
      if (
        !nextName ||
        !moneySchema.safeParse(nextRate).success ||
        (nextFrom && !dateSchema.safeParse(nextFrom).success) ||
        (nextTo && !dateSchema.safeParse(nextTo).success) ||
        (nextFrom && nextTo && nextTo < nextFrom) ||
        (nextOffset !== null && (!Number.isInteger(nextOffset) || Math.abs(nextOffset) > 120))
      ) {
        throw new ValidationError('Invalid housing charge definition');
      }
      const now = ctx.clock.now();
      const updated = {
        ...existing,
        name: nextName,
        pricingMode: patch.pricingMode ?? existing.pricingMode,
        unitCode: patch.unitCode ?? existing.unitCode,
        rateMinor: nextRate,
        effectiveFrom: nextFrom,
        effectiveTo: nextTo,
        servicePeriodOffsetMonths: nextOffset,
        notes: patch.notes !== undefined ? patch.notes : existing.notes,
        updatedAt: now,
        deviceId: ctx.deviceId,
        version: existing.version + 1,
      };
      await ctx.db.transaction(async (tx) => {
        await tx
          .update(housingChargeDefinitionsTable)
          .set(updated)
          .where(eq(housingChargeDefinitionsTable.id, id));
        await appendChangeLog(tx, {
          tableName: 'housing_charge_definitions',
          rowId: id,
          op: 'upsert',
          payload: { ...updated },
          createdAt: now,
        });
      });
      return updated;
    },
    async deleteChargeDefinition(id: string) {
      const existing = (
        await ctx.db
          .select()
          .from(housingChargeDefinitionsTable)
          .where(
            and(
              eq(housingChargeDefinitionsTable.id, id),
              isNull(housingChargeDefinitionsTable.deletedAt),
            ),
          )
          .limit(1)
      )[0];
      if (!existing) throw new NotFoundError('Housing charge definition', id);
      const now = ctx.clock.now();
      const nextVersion = existing.version + 1;
      await ctx.db.transaction(async (tx) => {
        await tx
          .update(housingChargeDefinitionsTable)
          .set({
            deletedAt: now,
            updatedAt: now,
            deviceId: ctx.deviceId,
            version: nextVersion,
          })
          .where(eq(housingChargeDefinitionsTable.id, id));
        await appendChangeLog(tx, {
          tableName: 'housing_charge_definitions',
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
      });
      return { ...existing, deletedAt: now, updatedAt: now, version: nextVersion };
    },
    async listChargeDefinitions(agreementId: string) {
      return ctx.db
        .select()
        .from(housingChargeDefinitionsTable)
        .where(
          and(
            eq(housingChargeDefinitionsTable.agreementId, agreementId),
            isNull(housingChargeDefinitionsTable.deletedAt),
          ),
        )
        .orderBy(asc(housingChargeDefinitionsTable.name));
    },
    async recordMeterReading(input: {
      agreementId: string;
      chargeDefinitionId: string;
      readingOn: string;
      readingMilli: number;
      note?: string | null;
      sourceDataJson?: string | null;
    }) {
      if (
        !dateSchema.safeParse(input.readingOn).success ||
        !Number.isSafeInteger(input.readingMilli) ||
        input.readingMilli < 0
      )
        throw new ValidationError(
          'Meter reading requires a valid date and non-negative milli-unit value',
        );
      const charge = await ctx.db
        .select()
        .from(housingChargeDefinitionsTable)
        .where(
          and(
            eq(housingChargeDefinitionsTable.id, input.chargeDefinitionId),
            eq(housingChargeDefinitionsTable.agreementId, input.agreementId),
            isNull(housingChargeDefinitionsTable.deletedAt),
          ),
        )
        .limit(1);
      if (!charge[0])
        throw new NotFoundError('Housing charge definition', input.chargeDefinitionId);
      const record = {
        id: ctx.generateId(),
        ...input,
        note: input.note ?? null,
        sourceDataJson: input.sourceDataJson ?? null,
        ...stamp(),
      };
      await ctx.db.transaction(async (tx) => {
        await tx.insert(housingMeterReadingsTable).values(record);
        await appendChangeLog(tx, {
          tableName: 'housing_meter_readings',
          rowId: record.id,
          op: 'upsert',
          payload: { ...record },
          createdAt: record.updatedAt,
        });
      });
      return record;
    },
    async listMeterReadings(chargeDefinitionId: string) {
      return ctx.db
        .select()
        .from(housingMeterReadingsTable)
        .where(
          and(
            eq(housingMeterReadingsTable.chargeDefinitionId, chargeDefinitionId),
            isNull(housingMeterReadingsTable.deletedAt),
          ),
        )
        .orderBy(asc(housingMeterReadingsTable.readingOn));
    },
    async createDraftBill(input: {
      agreementId: string;
      billingMonth: string;
      dueOn?: string | null;
      notes?: string | null;
    }) {
      const agreement = await this.getAgreement(input.agreementId);
      if (!agreement) throw new NotFoundError('Housing agreement', input.agreementId);
      if (agreement.billingCycleMode === 'unconfigured' || !agreement.billingCycleConfirmed) {
        throw new ValidationError('Confirm a billing convention before creating a bill.');
      }
      const periods = resolveHousingBillPeriod({
        billingMonth: input.billingMonth,
        mode: agreement.billingCycleMode as
          'month_end_current_period' | 'month_start_previous_utilities' | 'custom' | 'unconfigured',
        issueDay: agreement.billingIssueDay,
        rentPeriodOffsetMonths: agreement.rentPeriodOffsetMonths,
        utilityPeriodOffsetMonths: agreement.meteredPeriodOffsetMonths,
      });
      const dueOn =
        input.dueOn ??
        (agreement.defaultDueAfterDays === null
          ? null
          : addDays(periods.invoiceOn, agreement.defaultDueAfterDays));
      if (dueOn && !dateSchema.safeParse(dueOn).success)
        throw new ValidationError('Due date must be a valid calendar date.');
      const record = {
        id: ctx.generateId(),
        agreementId: input.agreementId,
        periodStart: periods.rentPeriodStart,
        periodEnd: periods.rentPeriodEnd,
        billingMonth: periods.billingMonth,
        invoiceOn: periods.invoiceOn,
        dueOn,
        rentPeriodStart: periods.rentPeriodStart,
        rentPeriodEnd: periods.rentPeriodEnd,
        utilityPeriodStart: periods.utilityPeriodStart,
        utilityPeriodEnd: periods.utilityPeriodEnd,
        status: 'draft' as const,
        currency: agreement.currency,
        totalMinor: 0,
        paidMinor: 0,
        notes: input.notes ?? null,
        ...stamp(),
      };
      await ctx.db.transaction(async (tx) => {
        await tx.insert(housingBillsTable).values(record);
        await appendChangeLog(tx, {
          tableName: 'housing_bills',
          rowId: record.id,
          op: 'upsert',
          payload: { ...record },
          createdAt: record.updatedAt,
        });
      });
      return record;
    },
    async replaceDraftBillItems(billId: string, rawItems: unknown[]) {
      const parsed = z.array(billItemSchema).safeParse(rawItems);
      if (!parsed.success) throw new ValidationError(parsed.error.message);
      return ctx.db.transaction(async (tx) => {
        const bills = await tx
          .select()
          .from(housingBillsTable)
          .where(and(eq(housingBillsTable.id, billId), isNull(housingBillsTable.deletedAt)))
          .limit(1);
        const bill = bills[0];
        if (!bill) throw new NotFoundError('Housing bill', billId);
        if (bill.status !== 'draft') throw new ConflictError('Issued bills are immutable');
        if (
          parsed.data.some(
            (item) =>
              item.isManualOverride &&
              (item.manualAmountMinor === null || !item.overrideReason?.trim()),
          )
        )
          throw new ValidationError('Manual overrides require an amount and reason');
        const rows = parsed.data.map((item) => ({
          id: item.id ?? ctx.generateId(),
          billId,
          ...item,
          calculationSnapshotJson: item.calculationSnapshotJson,
          manualAmountMinor: item.manualAmountMinor,
          overrideReason: item.overrideReason,
          servicePeriodStart: item.servicePeriodStart,
          servicePeriodEnd: item.servicePeriodEnd,
          servicePeriodOffsetMonths: item.servicePeriodOffsetMonths,
          previousReadingMilli: item.previousReadingMilli,
          currentReadingMilli: item.currentReadingMilli,
          quantityMilli: item.quantityMilli,
          ...stamp(),
        }));
        const previousItems = await tx
          .select()
          .from(housingBillItemsTable)
          .where(eq(housingBillItemsTable.billId, billId));
        await tx.delete(housingBillItemsTable).where(eq(housingBillItemsTable.billId, billId));
        if (rows.length > 0) {
          await tx.insert(housingBillItemsTable).values(rows);
        }
        const totalMinor = rows.reduce((sum, item) => sum + item.amountMinor, 0);
        const billUpdatedAt = ctx.clock.now();
        const updatedBill = {
          ...bill,
          totalMinor,
          updatedAt: billUpdatedAt,
          version: bill.version + 1,
          deviceId: ctx.deviceId,
        };
        await tx
          .update(housingBillsTable)
          .set({
            totalMinor,
            updatedAt: billUpdatedAt,
            version: updatedBill.version,
            deviceId: ctx.deviceId,
          })
          .where(eq(housingBillsTable.id, billId));
        for (const prev of previousItems) {
          await appendChangeLog(tx, {
            tableName: 'housing_bill_items',
            rowId: prev.id,
            op: 'delete',
            payload: {
              id: prev.id,
              deletedAt: billUpdatedAt,
              updatedAt: billUpdatedAt,
              deviceId: ctx.deviceId,
              version: prev.version + 1,
            },
            createdAt: billUpdatedAt,
          });
        }
        for (const item of rows) {
          await appendChangeLog(tx, {
            tableName: 'housing_bill_items',
            rowId: item.id,
            op: 'upsert',
            payload: { ...item },
            createdAt: item.updatedAt,
          });
        }
        await appendChangeLog(tx, {
          tableName: 'housing_bills',
          rowId: billId,
          op: 'upsert',
          payload: { ...updatedBill },
          createdAt: billUpdatedAt,
        });
        return rows;
      });
    },
    async issueBill(billId: string) {
      return ctx.db.transaction(async (tx) => {
        const bills = await tx
          .select()
          .from(housingBillsTable)
          .where(and(eq(housingBillsTable.id, billId), isNull(housingBillsTable.deletedAt)))
          .limit(1);
        const bill = bills[0];
        if (!bill) throw new NotFoundError('Housing bill', billId);
        if (bill.status !== 'draft') throw new ConflictError('Only draft bills can be issued');
        const items = await tx
          .select()
          .from(housingBillItemsTable)
          .where(
            and(eq(housingBillItemsTable.billId, billId), isNull(housingBillItemsTable.deletedAt)),
          );
        if (!items.length)
          throw new ValidationError('A bill must contain at least one item before it is issued');
        if (items.some((item) => item.isManualOverride && !item.overrideReason?.trim())) {
          throw new ValidationError('Every manual amount override needs a reason before issue.');
        }
        const totalMinor = items.reduce((sum, item) => sum + item.amountMinor, 0);
        if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) {
          throw new ValidationError('An issued bill must have a positive, valid total.');
        }
        const now = ctx.clock.now();
        const issuedBill = {
          ...bill,
          status: 'issued' as const,
          totalMinor,
          updatedAt: now,
          version: bill.version + 1,
          deviceId: ctx.deviceId,
        };
        await tx
          .update(housingBillsTable)
          .set({
            status: 'issued',
            totalMinor,
            updatedAt: now,
            version: issuedBill.version,
            deviceId: ctx.deviceId,
          })
          .where(eq(housingBillsTable.id, billId));
        await appendChangeLog(tx, {
          tableName: 'housing_bills',
          rowId: billId,
          op: 'upsert',
          payload: { ...issuedBill },
          createdAt: now,
        });
        return issuedBill;
      });
    },
    /** Update housing bill metadata (invoice date, due date, notes). */
    async updateBill(
      billId: string,
      patch: { invoiceOn?: string | null; dueOn?: string | null; notes?: string | null },
    ) {
      const existing = (
        await ctx.db
          .select()
          .from(housingBillsTable)
          .where(and(eq(housingBillsTable.id, billId), isNull(housingBillsTable.deletedAt)))
          .limit(1)
      )[0];
      if (!existing) throw new NotFoundError('Housing bill', billId);
      const nextInvoiceOn = patch.invoiceOn !== undefined ? patch.invoiceOn : existing.invoiceOn;
      const nextDueOn = patch.dueOn !== undefined ? patch.dueOn : existing.dueOn;
      if (
        (nextInvoiceOn && !dateSchema.safeParse(nextInvoiceOn).success) ||
        (nextDueOn && !dateSchema.safeParse(nextDueOn).success)
      ) {
        throw new ValidationError('Invalid bill date');
      }
      const now = ctx.clock.now();
      const updated = {
        ...existing,
        invoiceOn: nextInvoiceOn,
        dueOn: nextDueOn,
        notes: patch.notes !== undefined ? patch.notes : existing.notes,
        updatedAt: now,
        deviceId: ctx.deviceId,
        version: existing.version + 1,
      };
      await ctx.db.transaction(async (tx) => {
        await tx.update(housingBillsTable).set(updated).where(eq(housingBillsTable.id, billId));
        await appendChangeLog(tx, {
          tableName: 'housing_bills',
          rowId: billId,
          op: 'upsert',
          payload: { ...updated },
          createdAt: now,
        });
      });
      return updated;
    },
    /** Soft-delete a housing bill and its line items (refusing bills that already have recorded payments). */
    async deleteBill(billId: string) {
      const existing = (
        await ctx.db
          .select()
          .from(housingBillsTable)
          .where(and(eq(housingBillsTable.id, billId), isNull(housingBillsTable.deletedAt)))
          .limit(1)
      )[0];
      if (!existing) throw new NotFoundError('Housing bill', billId);
      if (existing.paidMinor > 0) {
        throw new ConflictError('Cannot delete a housing bill with recorded payments.');
      }
      const now = ctx.clock.now();
      const nextVersion = existing.version + 1;
      await ctx.db.transaction(async (tx) => {
        const items = await tx
          .select()
          .from(housingBillItemsTable)
          .where(
            and(eq(housingBillItemsTable.billId, billId), isNull(housingBillItemsTable.deletedAt)),
          );
        for (const item of items) {
          await tx
            .update(housingBillItemsTable)
            .set({
              deletedAt: now,
              updatedAt: now,
              deviceId: ctx.deviceId,
              version: item.version + 1,
            })
            .where(eq(housingBillItemsTable.id, item.id));
          await appendChangeLog(tx, {
            tableName: 'housing_bill_items',
            rowId: item.id,
            op: 'delete',
            payload: {
              id: item.id,
              deletedAt: now,
              updatedAt: now,
              deviceId: ctx.deviceId,
              version: item.version + 1,
            },
            createdAt: now,
          });
        }
        await tx
          .update(housingBillsTable)
          .set({
            deletedAt: now,
            updatedAt: now,
            deviceId: ctx.deviceId,
            version: nextVersion,
          })
          .where(eq(housingBillsTable.id, billId));
        await appendChangeLog(tx, {
          tableName: 'housing_bills',
          rowId: billId,
          op: 'delete',
          payload: {
            id: billId,
            deletedAt: now,
            updatedAt: now,
            deviceId: ctx.deviceId,
            version: nextVersion,
          },
          createdAt: now,
        });
      });
      return { ...existing, deletedAt: now, updatedAt: now, version: nextVersion };
    },
    async listBills(agreementId: string) {
      return ctx.db
        .select()
        .from(housingBillsTable)
        .where(
          and(eq(housingBillsTable.agreementId, agreementId), isNull(housingBillsTable.deletedAt)),
        )
        .orderBy(asc(housingBillsTable.periodStart));
    },
    async listBillItems(billId: string) {
      return ctx.db
        .select()
        .from(housingBillItemsTable)
        .where(
          and(eq(housingBillItemsTable.billId, billId), isNull(housingBillItemsTable.deletedAt)),
        )
        .orderBy(asc(housingBillItemsTable.name));
    },
    async listPayments(billId: string) {
      return ctx.db
        .select()
        .from(housingPaymentsTable)
        .where(and(eq(housingPaymentsTable.billId, billId), isNull(housingPaymentsTable.deletedAt)))
        .orderBy(asc(housingPaymentsTable.paidOn));
    },
    async recordPayment(input: {
      billId: string;
      paidOn: string;
      amountMinor: number;
      paidBy?: string | null;
      paymentMethod?: string | null;
      notes?: string | null;
      allocation?: { billItemId: string; amountMinor: number } | null;
    }) {
      if (
        !dateSchema.safeParse(input.paidOn).success ||
        !Number.isSafeInteger(input.amountMinor) ||
        input.amountMinor <= 0
      )
        throw new ValidationError('Payment requires a valid date and positive integer amount');
      return ctx.db.transaction(async (tx) => {
        const bills = await tx
          .select()
          .from(housingBillsTable)
          .where(and(eq(housingBillsTable.id, input.billId), isNull(housingBillsTable.deletedAt)))
          .limit(1);
        const bill = bills[0];
        if (!bill) throw new NotFoundError('Housing bill', input.billId);
        if (!['issued', 'part_paid', 'overdue'].includes(bill.status))
          throw new ConflictError('Payments can only be recorded against an issued bill');
        if (bill.paidMinor + input.amountMinor > bill.totalMinor)
          throw new ValidationError('Payment cannot exceed the remaining bill balance');
        let allocationItem: typeof housingBillItemsTable.$inferSelect | null = null;
        if (input.allocation) {
          if (
            !Number.isSafeInteger(input.allocation.amountMinor) ||
            input.allocation.amountMinor <= 0 ||
            input.allocation.amountMinor > input.amountMinor
          ) {
            throw new ValidationError(
              'A payment allocation must be positive and cannot exceed the payment amount.',
            );
          }
          const matchingItems = await tx
            .select()
            .from(housingBillItemsTable)
            .where(
              and(
                eq(housingBillItemsTable.id, input.allocation.billItemId),
                eq(housingBillItemsTable.billId, bill.id),
                isNull(housingBillItemsTable.deletedAt),
              ),
            )
            .limit(1);
          allocationItem = matchingItems[0] ?? null;
          if (!allocationItem) throw new ValidationError('Choose a line item from this bill.');
          const allocations = await tx
            .select()
            .from(housingPaymentAllocationsTable)
            .where(eq(housingPaymentAllocationsTable.billItemId, allocationItem.id));
          const allocatedMinor = allocations.reduce((sum, row) => sum + row.amountMinor, 0);
          if (allocatedMinor + input.allocation.amountMinor > allocationItem.amountMinor) {
            throw new ValidationError('This allocation exceeds the remaining line-item balance.');
          }
        }
        const payment = {
          id: ctx.generateId(),
          billId: input.billId,
          paidOn: input.paidOn,
          amountMinor: input.amountMinor,
          paidBy: input.paidBy ?? null,
          paymentMethod: input.paymentMethod ?? null,
          transactionGroupId: null,
          notes: input.notes ?? null,
          ...stamp(),
        };
        await tx.insert(housingPaymentsTable).values(payment);
        await appendChangeLog(tx, {
          tableName: 'housing_payments',
          rowId: payment.id,
          op: 'upsert',
          payload: { ...payment },
          createdAt: payment.updatedAt,
        });
        if (input.allocation && allocationItem) {
          const allocRow = {
            id: ctx.generateId(),
            paymentId: payment.id,
            billItemId: allocationItem.id,
            amountMinor: input.allocation.amountMinor,
            updatedAt: ctx.clock.now(),
          };
          await tx.insert(housingPaymentAllocationsTable).values(allocRow);
          await appendChangeLog(tx, {
            tableName: 'housing_payment_allocations',
            rowId: allocRow.id,
            op: 'upsert',
            payload: { ...allocRow },
            createdAt: allocRow.updatedAt,
          });
        }
        const paidMinor = bill.paidMinor + input.amountMinor;
        const payUpdatedAt = ctx.clock.now();
        const nextBill = {
          ...bill,
          paidMinor,
          status: (paidMinor === bill.totalMinor ? 'paid' : 'part_paid') as 'paid' | 'part_paid',
          updatedAt: payUpdatedAt,
          version: bill.version + 1,
          deviceId: ctx.deviceId,
        };
        await tx
          .update(housingBillsTable)
          .set({
            paidMinor,
            status: nextBill.status,
            updatedAt: payUpdatedAt,
            version: nextBill.version,
            deviceId: ctx.deviceId,
          })
          .where(eq(housingBillsTable.id, bill.id));
        await appendChangeLog(tx, {
          tableName: 'housing_bills',
          rowId: bill.id,
          op: 'upsert',
          payload: { ...nextBill },
          createdAt: payUpdatedAt,
        });
        return payment;
      });
    },
    async applyPrepaidRentCredit(input: {
      depositId: string;
      billId: string;
      billItemId: string;
      amountMinor: number;
      appliedOn: string;
    }) {
      if (
        !Number.isSafeInteger(input.amountMinor) ||
        input.amountMinor <= 0 ||
        !dateSchema.safeParse(input.appliedOn).success
      ) {
        throw new ValidationError(
          'Prepaid rent credit requires a valid date and positive integer amount.',
        );
      }
      return ctx.db.transaction(async (tx) => {
        const deposits = await tx
          .select()
          .from(housingDepositsTable)
          .where(
            and(
              eq(housingDepositsTable.id, input.depositId),
              isNull(housingDepositsTable.deletedAt),
            ),
          )
          .limit(1);
        const deposit = deposits[0];
        if (!deposit) throw new NotFoundError('Housing prepaid-rent asset', input.depositId);
        if (deposit.depositType !== 'prepaid_rent')
          throw new ValidationError('Only a prepaid-rent asset can be applied to rent.');
        const bills = await tx
          .select()
          .from(housingBillsTable)
          .where(and(eq(housingBillsTable.id, input.billId), isNull(housingBillsTable.deletedAt)))
          .limit(1);
        const bill = bills[0];
        if (!bill || bill.agreementId !== deposit.agreementId)
          throw new ValidationError('The rent bill must belong to the prepaid-rent agreement.');
        if (!['issued', 'part_paid', 'overdue'].includes(bill.status))
          throw new ConflictError('Prepaid rent can only be applied to an issued bill.');
        const items = await tx
          .select()
          .from(housingBillItemsTable)
          .where(
            and(
              eq(housingBillItemsTable.id, input.billItemId),
              eq(housingBillItemsTable.billId, bill.id),
              isNull(housingBillItemsTable.deletedAt),
            ),
          )
          .limit(1);
        const item = items[0];
        if (!item?.chargeDefinitionId) throw new ValidationError('Choose a saved rent line item.');
        const definitions = await tx
          .select()
          .from(housingChargeDefinitionsTable)
          .where(
            and(
              eq(housingChargeDefinitionsTable.id, item.chargeDefinitionId),
              eq(housingChargeDefinitionsTable.agreementId, bill.agreementId),
              isNull(housingChargeDefinitionsTable.deletedAt),
            ),
          )
          .limit(1);
        if (definitions[0]?.code !== 'rent')
          throw new ValidationError('Prepaid rent can only be applied to a rent charge line.');
        const assetAvailable =
          deposit.paidMinor - deposit.refundedMinor - deposit.retainedMinor - deposit.appliedMinor;
        if (input.amountMinor > assetAvailable)
          throw new ValidationError('Credit exceeds the remaining prepaid-rent asset balance.');
        if (bill.paidMinor + input.amountMinor > bill.totalMinor)
          throw new ValidationError('Credit exceeds the remaining bill balance.');
        const allocations = await tx
          .select()
          .from(housingPaymentAllocationsTable)
          .where(eq(housingPaymentAllocationsTable.billItemId, item.id));
        if (
          allocations.reduce((sum, row) => sum + row.amountMinor, 0) + input.amountMinor >
          item.amountMinor
        ) {
          throw new ValidationError('Credit exceeds the remaining rent-line balance.');
        }
        const payment = {
          id: ctx.generateId(),
          billId: bill.id,
          paidOn: input.appliedOn,
          amountMinor: input.amountMinor,
          paidBy: 'Prepaid rent credit',
          paymentMethod: 'prepaid_rent',
          transactionGroupId: null,
          notes: 'Applied from the housing prepaid-rent asset.',
          ...stamp(),
        };
        await tx.insert(housingPaymentsTable).values(payment);
        const prepaidAlloc = {
          id: ctx.generateId(),
          paymentId: payment.id,
          billItemId: item.id,
          amountMinor: input.amountMinor,
          updatedAt: ctx.clock.now(),
        };
        await tx.insert(housingPaymentAllocationsTable).values(prepaidAlloc);
        const updatedAt = ctx.clock.now();
        const nextBill = {
          ...bill,
          paidMinor: bill.paidMinor + input.amountMinor,
          status: (bill.paidMinor + input.amountMinor === bill.totalMinor
            ? 'paid'
            : 'part_paid') as 'paid' | 'part_paid',
          updatedAt,
          version: bill.version + 1,
          deviceId: ctx.deviceId,
        };
        const nextDeposit = {
          ...deposit,
          appliedMinor: deposit.appliedMinor + input.amountMinor,
          updatedAt,
          version: deposit.version + 1,
          deviceId: ctx.deviceId,
        };
        await tx
          .update(housingBillsTable)
          .set({
            paidMinor: nextBill.paidMinor,
            status: nextBill.status,
            updatedAt,
            version: nextBill.version,
            deviceId: ctx.deviceId,
          })
          .where(eq(housingBillsTable.id, bill.id));
        await tx
          .update(housingDepositsTable)
          .set({
            appliedMinor: nextDeposit.appliedMinor,
            updatedAt,
            version: nextDeposit.version,
            deviceId: ctx.deviceId,
          })
          .where(eq(housingDepositsTable.id, deposit.id));
        await appendChangeLog(tx, {
          tableName: 'housing_payments',
          rowId: payment.id,
          op: 'upsert',
          payload: { ...payment },
          createdAt: payment.updatedAt,
        });
        await appendChangeLog(tx, {
          tableName: 'housing_payment_allocations',
          rowId: prepaidAlloc.id,
          op: 'upsert',
          payload: { ...prepaidAlloc },
          createdAt: prepaidAlloc.updatedAt,
        });
        await appendChangeLog(tx, {
          tableName: 'housing_bills',
          rowId: bill.id,
          op: 'upsert',
          payload: { ...nextBill },
          createdAt: updatedAt,
        });
        await appendChangeLog(tx, {
          tableName: 'housing_deposits',
          rowId: deposit.id,
          op: 'upsert',
          payload: { ...nextDeposit },
          createdAt: updatedAt,
        });
        return payment;
      });
    },
    async allocatePayment(input: { paymentId: string; billItemId: string; amountMinor: number }) {
      if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0)
        throw new ValidationError('Allocation must be a positive integer amount');
      return ctx.db.transaction(async (tx) => {
        const payments = await tx
          .select()
          .from(housingPaymentsTable)
          .where(
            and(
              eq(housingPaymentsTable.id, input.paymentId),
              isNull(housingPaymentsTable.deletedAt),
            ),
          )
          .limit(1);
        const payment = payments[0];
        const items = await tx
          .select()
          .from(housingBillItemsTable)
          .where(
            and(
              eq(housingBillItemsTable.id, input.billItemId),
              isNull(housingBillItemsTable.deletedAt),
            ),
          )
          .limit(1);
        const item = items[0];
        if (!payment) throw new NotFoundError('Housing payment', input.paymentId);
        if (!item || item.billId !== payment.billId)
          throw new ValidationError('Allocation item must belong to the payment bill');
        const existing = await tx
          .select()
          .from(housingPaymentAllocationsTable)
          .where(eq(housingPaymentAllocationsTable.paymentId, payment.id));
        if (
          existing.reduce((sum, allocation) => sum + allocation.amountMinor, 0) +
            input.amountMinor >
          payment.amountMinor
        )
          throw new ValidationError('Allocations cannot exceed payment amount');
        const allocation = { id: ctx.generateId(), ...input, updatedAt: ctx.clock.now() };
        await tx.insert(housingPaymentAllocationsTable).values(allocation);
        await appendChangeLog(tx, {
          tableName: 'housing_payment_allocations',
          rowId: allocation.id,
          op: 'upsert',
          payload: { ...allocation },
          createdAt: allocation.updatedAt,
        });
        return allocation;
      });
    },
    async createDeposit(input: {
      agreementId: string;
      depositType?: 'security' | 'key' | 'utility' | 'prepaid_rent' | 'other';
      dueMinor?: number;
      paidMinor?: number;
      paidOn?: string | null;
      notes?: string | null;
    }) {
      const dueMinor = input.dueMinor ?? 0;
      const paidMinor = input.paidMinor ?? 0;
      if (
        !moneySchema.safeParse(dueMinor).success ||
        !moneySchema.safeParse(paidMinor).success ||
        (input.paidOn && !dateSchema.safeParse(input.paidOn).success)
      )
        throw new ValidationError('Invalid housing deposit values');
      if (!(await this.getAgreement(input.agreementId)))
        throw new NotFoundError('Housing agreement', input.agreementId);
      const record = {
        id: ctx.generateId(),
        agreementId: input.agreementId,
        depositType: input.depositType ?? 'security',
        dueMinor,
        paidMinor,
        refundedMinor: 0,
        retainedMinor: 0,
        appliedMinor: 0,
        paidOn: input.paidOn ?? null,
        refundOn: null,
        transactionGroupId: null,
        notes: input.notes ?? null,
        ...stamp(),
      };
      await ctx.db.transaction(async (tx) => {
        await tx.insert(housingDepositsTable).values(record);
        await appendChangeLog(tx, {
          tableName: 'housing_deposits',
          rowId: record.id,
          op: 'upsert',
          payload: { ...record },
          createdAt: record.updatedAt,
        });
      });
      return record;
    },
    async deleteDeposit(id: string) {
      const existing = (
        await ctx.db
          .select()
          .from(housingDepositsTable)
          .where(and(eq(housingDepositsTable.id, id), isNull(housingDepositsTable.deletedAt)))
          .limit(1)
      )[0];
      if (!existing) throw new NotFoundError('Housing deposit', id);
      if (existing.appliedMinor > 0 || existing.refundedMinor > 0) {
        throw new ConflictError('Cannot delete a deposit that has applied or refunded amounts.');
      }
      const now = ctx.clock.now();
      const nextVersion = existing.version + 1;
      await ctx.db.transaction(async (tx) => {
        await tx
          .update(housingDepositsTable)
          .set({
            deletedAt: now,
            updatedAt: now,
            deviceId: ctx.deviceId,
            version: nextVersion,
          })
          .where(eq(housingDepositsTable.id, id));
        await appendChangeLog(tx, {
          tableName: 'housing_deposits',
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
      });
      return { ...existing, deletedAt: now, updatedAt: now, version: nextVersion };
    },
    async listDeposits(agreementId: string) {
      return ctx.db
        .select()
        .from(housingDepositsTable)
        .where(
          and(
            eq(housingDepositsTable.agreementId, agreementId),
            isNull(housingDepositsTable.deletedAt),
          ),
        )
        .orderBy(asc(housingDepositsTable.paidOn));
    },
    async getReport(month: string) {
      if (!MonthKeySchema.safeParse(month).success)
        throw new ValidationError('Housing report month is invalid.');
      const { start, end } = getMonthRange(month);
      const [bills, payments, assets] = await Promise.all([
        ctx.db
          .select()
          .from(housingBillsTable)
          .where(
            and(eq(housingBillsTable.billingMonth, month), isNull(housingBillsTable.deletedAt)),
          ),
        ctx.db
          .select()
          .from(housingPaymentsTable)
          .where(
            and(
              gte(housingPaymentsTable.paidOn, start),
              lte(housingPaymentsTable.paidOn, end),
              isNull(housingPaymentsTable.deletedAt),
            ),
          ),
        ctx.db.select().from(housingDepositsTable).where(isNull(housingDepositsTable.deletedAt)),
      ]);
      const activeBills = bills.filter((row) => row.status !== 'draft' && row.status !== 'void');
      const refundableDepositAssetMinor = assets
        .filter((row) => row.depositType !== 'prepaid_rent')
        .reduce(
          (sum, row) =>
            sum +
            Math.max(0, row.paidMinor - row.refundedMinor - row.retainedMinor - row.appliedMinor),
          0,
        );
      const prepaidRentAssetMinor = assets
        .filter((row) => row.depositType === 'prepaid_rent')
        .reduce(
          (sum, row) =>
            sum +
            Math.max(0, row.paidMinor - row.refundedMinor - row.retainedMinor - row.appliedMinor),
          0,
        );
      return {
        month,
        billedMinor: activeBills.reduce((sum, row) => sum + row.totalMinor, 0),
        outstandingMinor: activeBills.reduce(
          (sum, row) => sum + Math.max(0, row.totalMinor - row.paidMinor),
          0,
        ),
        receivedMinor: payments
          .filter((row) => row.paymentMethod !== 'prepaid_rent')
          .reduce((sum, row) => sum + row.amountMinor, 0),
        prepaidRentAppliedMinor: payments
          .filter((row) => row.paymentMethod === 'prepaid_rent')
          .reduce((sum, row) => sum + row.amountMinor, 0),
        refundableDepositAssetMinor,
        prepaidRentAssetMinor,
      };
    },
  };
}
