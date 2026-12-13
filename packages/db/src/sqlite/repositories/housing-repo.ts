import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { ConflictError, NotFoundError, ValidationError } from '@tallyo/core';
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
import { type RepoContext } from './context.js';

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
  monthlyRentMinor: moneySchema.default(0),
  securityDepositDueMinor: moneySchema.default(0),
  currency: z.string().length(3).default('INR'),
  notes: z.string().max(2000).nullable().default(null),
});
const billItemSchema = z.object({
  id: idSchema.optional(),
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
  calculationSnapshotJson: z.string().default('{}'),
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
      await ctx.db.insert(housingAgreementsTable).values(record);
      return record;
    },
    async listAgreements() {
      return ctx.db
        .select()
        .from(housingAgreementsTable)
        .where(isNull(housingAgreementsTable.deletedAt))
        .orderBy(asc(housingAgreementsTable.propertyName));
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
      pricingMode: string;
      unitCode: string;
      rateMinor: number;
      categoryId?: string | null;
      effectiveFrom?: string | null;
      effectiveTo?: string | null;
      notes?: string | null;
    }) {
      if (
        !idSchema.safeParse(input.agreementId).success ||
        !input.code.trim() ||
        !input.name.trim() ||
        !moneySchema.safeParse(input.rateMinor).success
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
        servicePeriodOffsetMonths: null,
        isActive: true,
        ...stamp(),
      };
      await ctx.db.insert(housingChargeDefinitionsTable).values(record);
      return record;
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
      await ctx.db.insert(housingMeterReadingsTable).values(record);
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
      periodStart: string;
      periodEnd: string;
      billingMonth?: string | null;
      invoiceOn?: string | null;
      dueOn?: string | null;
      currency?: string;
      notes?: string | null;
    }) {
      if (
        !dateSchema.safeParse(input.periodStart).success ||
        !dateSchema.safeParse(input.periodEnd).success ||
        input.periodEnd < input.periodStart
      )
        throw new ValidationError('Bill period must be a valid, ordered date range');
      if (!(await this.getAgreement(input.agreementId)))
        throw new NotFoundError('Housing agreement', input.agreementId);
      const record = {
        id: ctx.generateId(),
        ...input,
        billingMonth: input.billingMonth ?? null,
        invoiceOn: input.invoiceOn ?? null,
        dueOn: input.dueOn ?? null,
        rentPeriodStart: null,
        rentPeriodEnd: null,
        utilityPeriodStart: null,
        utilityPeriodEnd: null,
        status: 'draft',
        currency: input.currency ?? 'INR',
        totalMinor: 0,
        paidMinor: 0,
        notes: input.notes ?? null,
        ...stamp(),
      };
      await ctx.db.insert(housingBillsTable).values(record);
      return record;
    },
    async replaceDraftBillItems(billId: string, rawItems: unknown[]) {
      const parsed = z.array(billItemSchema).min(1).safeParse(rawItems);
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
          chargeDefinitionId: null,
          ...item,
          calculationSnapshotJson: item.calculationSnapshotJson,
          manualAmountMinor: item.manualAmountMinor,
          overrideReason: item.overrideReason,
          servicePeriodStart: null,
          servicePeriodEnd: null,
          servicePeriodOffsetMonths: null,
          previousReadingMilli: null,
          currentReadingMilli: null,
          quantityMilli: null,
          ...stamp(),
        }));
        await tx.delete(housingBillItemsTable).where(eq(housingBillItemsTable.billId, billId));
        await tx.insert(housingBillItemsTable).values(rows);
        const totalMinor = rows.reduce((sum, item) => sum + item.amountMinor, 0);
        await tx
          .update(housingBillsTable)
          .set({
            totalMinor,
            updatedAt: ctx.clock.now(),
            version: bill.version + 1,
            deviceId: ctx.deviceId,
          })
          .where(eq(housingBillsTable.id, billId));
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
        const now = ctx.clock.now();
        await tx
          .update(housingBillsTable)
          .set({
            status: 'issued',
            totalMinor: items.reduce((sum, item) => sum + item.amountMinor, 0),
            updatedAt: now,
            version: bill.version + 1,
            deviceId: ctx.deviceId,
          })
          .where(eq(housingBillsTable.id, billId));
        return {
          ...bill,
          status: 'issued',
          updatedAt: now,
          version: bill.version + 1,
          deviceId: ctx.deviceId,
        };
      });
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
    async recordPayment(input: {
      billId: string;
      paidOn: string;
      amountMinor: number;
      paidBy?: string | null;
      paymentMethod?: string | null;
      notes?: string | null;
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
        const payment = {
          id: ctx.generateId(),
          ...input,
          paidBy: input.paidBy ?? null,
          paymentMethod: input.paymentMethod ?? null,
          transactionGroupId: null,
          notes: input.notes ?? null,
          ...stamp(),
        };
        await tx.insert(housingPaymentsTable).values(payment);
        const paidMinor = bill.paidMinor + input.amountMinor;
        await tx
          .update(housingBillsTable)
          .set({
            paidMinor,
            status: paidMinor === bill.totalMinor ? 'paid' : 'part_paid',
            updatedAt: ctx.clock.now(),
            version: bill.version + 1,
            deviceId: ctx.deviceId,
          })
          .where(eq(housingBillsTable.id, bill.id));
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
        return allocation;
      });
    },
    async createDeposit(input: {
      agreementId: string;
      depositType?: 'security' | 'key' | 'utility' | 'other';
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
        paidOn: input.paidOn ?? null,
        refundOn: null,
        transactionGroupId: null,
        notes: input.notes ?? null,
        ...stamp(),
      };
      await ctx.db.insert(housingDepositsTable).values(record);
      return record;
    },
  };
}
