import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { ConflictError, NotFoundError, ValidationError } from '@tallyo/core';
import {
  pgHousingAgreementsTable,
  pgHousingBillItemsTable,
  pgHousingBillsTable,
  pgHousingPaymentsTable,
} from './housing-schema.js';
import type { TallyoPgDb } from './server-repo.js';

const dateSchema = z.iso.date();
const billItemsInput = z
  .array(
    z.object({
      id: z.string().uuid(),
      name: z.string().trim().min(1).max(160),
      pricingMode: z.enum(['fixed', 'metered', 'quantity', 'per_day', 'per_person', 'per_item']),
      unitCode: z.enum([
        'flat',
        'unit',
        'kwh',
        'litre',
        'cylinder',
        'day',
        'person',
        'item',
        'month',
      ]),
      rateMinor: z.number().int().nonnegative().safe(),
      calculatedAmountMinor: z.number().int().nonnegative().safe(),
      manualAmountMinor: z.number().int().nonnegative().safe().nullable().default(null),
      amountMinor: z.number().int().nonnegative().safe(),
      isManualOverride: z.boolean().default(false),
      overrideReason: z.string().trim().min(1).max(500).nullable().default(null),
      categoryId: z.string().uuid().nullable().default(null),
      calculationSnapshotJson: z.record(z.string(), z.unknown()).default({}),
    }),
  )
  .min(1);

const agreementInput = z.object({
  propertyName: z.string().trim().min(1).max(160),
  address: z.string().trim().max(500).nullable().default(null),
  occupancyType: z.enum(['rental', 'pg', 'other']),
  status: z.enum(['draft', 'active', 'notice_given', 'vacated', 'closed']).default('active'),
  startOn: dateSchema.nullable().default(null),
  endOn: dateSchema.nullable().default(null),
  rentDueDay: z.number().int().min(1).max(28).nullable().default(null),
  monthlyRentMinor: z.number().int().nonnegative().safe().default(0),
  securityDepositDueMinor: z.number().int().nonnegative().safe().default(0),
  currency: z.string().length(3).default('INR'),
  notes: z.string().max(2000).nullable().default(null),
});

/** User-scoped Postgres repository for housing agreements and bill/payment state. */
export function createPgHousingRepo(db: TallyoPgDb) {
  return {
    async createAgreement(input: { userId: string; deviceId: string; id: string; data: unknown }) {
      const parsed = agreementInput.safeParse(input.data);
      if (!parsed.success) throw new ValidationError(parsed.error.message);
      const now = new Date();
      const row = {
        id: input.id,
        userId: input.userId,
        ...parsed.data,
        updatedAt: now,
        deletedAt: null,
        deviceId: input.deviceId,
        version: 1,
      };
      await db.insert(pgHousingAgreementsTable).values(row);
      return row;
    },
    async listAgreements(userId: string) {
      return db
        .select()
        .from(pgHousingAgreementsTable)
        .where(
          and(
            eq(pgHousingAgreementsTable.userId, userId),
            isNull(pgHousingAgreementsTable.deletedAt),
          ),
        )
        .orderBy(asc(pgHousingAgreementsTable.propertyName));
    },
    async createDraftBill(input: {
      userId: string;
      deviceId: string;
      id: string;
      agreementId: string;
      periodStart: string;
      periodEnd: string;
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
      const agreements = await db
        .select()
        .from(pgHousingAgreementsTable)
        .where(
          and(
            eq(pgHousingAgreementsTable.id, input.agreementId),
            eq(pgHousingAgreementsTable.userId, input.userId),
            isNull(pgHousingAgreementsTable.deletedAt),
          ),
        )
        .limit(1);
      if (!agreements[0]) throw new NotFoundError('Housing agreement', input.agreementId);
      const now = new Date();
      const row = {
        id: input.id,
        userId: input.userId,
        agreementId: input.agreementId,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        billingMonth: null,
        invoiceOn: null,
        rentPeriodStart: null,
        rentPeriodEnd: null,
        utilityPeriodStart: null,
        utilityPeriodEnd: null,
        dueOn: input.dueOn ?? null,
        status: 'draft',
        currency: input.currency ?? 'INR',
        totalMinor: 0,
        paidMinor: 0,
        notes: input.notes ?? null,
        updatedAt: now,
        deletedAt: null,
        deviceId: input.deviceId,
        version: 1,
      };
      await db.insert(pgHousingBillsTable).values(row);
      return row;
    },
    async listBills(userId: string, agreementId: string) {
      return db
        .select()
        .from(pgHousingBillsTable)
        .where(
          and(
            eq(pgHousingBillsTable.userId, userId),
            eq(pgHousingBillsTable.agreementId, agreementId),
            isNull(pgHousingBillsTable.deletedAt),
          ),
        )
        .orderBy(asc(pgHousingBillsTable.periodStart));
    },
    async replaceDraftBillItems(input: {
      userId: string;
      deviceId: string;
      billId: string;
      items: unknown;
    }) {
      const parsed = billItemsInput.safeParse(input.items);
      if (!parsed.success) throw new ValidationError(parsed.error.message);
      return db.transaction(async (tx) => {
        const bills = await tx
          .select()
          .from(pgHousingBillsTable)
          .where(
            and(
              eq(pgHousingBillsTable.id, input.billId),
              eq(pgHousingBillsTable.userId, input.userId),
              isNull(pgHousingBillsTable.deletedAt),
            ),
          )
          .limit(1);
        const bill = bills[0];
        if (!bill) throw new NotFoundError('Housing bill', input.billId);
        if (bill.status !== 'draft') throw new ConflictError('Issued bills are immutable');
        if (
          parsed.data.some(
            (item) =>
              item.isManualOverride &&
              (item.manualAmountMinor === null || !item.overrideReason?.trim()),
          )
        )
          throw new ValidationError('Manual overrides require an amount and reason');
        const now = new Date();
        const rows = parsed.data.map((item) => ({
          userId: input.userId,
          billId: bill.id,
          chargeDefinitionId: null,
          ...item,
          servicePeriodStart: null,
          servicePeriodEnd: null,
          servicePeriodOffsetMonths: null,
          previousReadingMilli: null,
          currentReadingMilli: null,
          quantityMilli: null,
          updatedAt: now,
          deletedAt: null,
          deviceId: input.deviceId,
          version: 1,
        }));
        await tx
          .delete(pgHousingBillItemsTable)
          .where(
            and(
              eq(pgHousingBillItemsTable.billId, bill.id),
              eq(pgHousingBillItemsTable.userId, input.userId),
            ),
          );
        await tx.insert(pgHousingBillItemsTable).values(rows);
        return rows;
      });
    },
    async issueBill(input: { userId: string; deviceId: string; billId: string }) {
      return db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(pgHousingBillsTable)
          .where(
            and(
              eq(pgHousingBillsTable.id, input.billId),
              eq(pgHousingBillsTable.userId, input.userId),
              isNull(pgHousingBillsTable.deletedAt),
            ),
          )
          .limit(1);
        const bill = rows[0];
        if (!bill) throw new NotFoundError('Housing bill', input.billId);
        if (bill.status !== 'draft') throw new ConflictError('Only draft bills can be issued');
        const items = await tx
          .select()
          .from(pgHousingBillItemsTable)
          .where(
            and(
              eq(pgHousingBillItemsTable.billId, bill.id),
              eq(pgHousingBillItemsTable.userId, input.userId),
              isNull(pgHousingBillItemsTable.deletedAt),
            ),
          );
        if (!items.length)
          throw new ValidationError('A bill must contain at least one item before it is issued');
        const totalMinor = items.reduce((sum, item) => sum + item.amountMinor, 0);
        const now = new Date();
        await tx
          .update(pgHousingBillsTable)
          .set({
            status: 'issued',
            totalMinor,
            updatedAt: now,
            deviceId: input.deviceId,
            version: bill.version + 1,
          })
          .where(
            and(eq(pgHousingBillsTable.id, bill.id), eq(pgHousingBillsTable.userId, input.userId)),
          );
        return {
          ...bill,
          status: 'issued',
          totalMinor,
          updatedAt: now,
          deviceId: input.deviceId,
          version: bill.version + 1,
        };
      });
    },
    async recordPayment(input: {
      userId: string;
      deviceId: string;
      id: string;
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
      return db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(pgHousingBillsTable)
          .where(
            and(
              eq(pgHousingBillsTable.id, input.billId),
              eq(pgHousingBillsTable.userId, input.userId),
              isNull(pgHousingBillsTable.deletedAt),
            ),
          )
          .limit(1);
        const bill = rows[0];
        if (!bill) throw new NotFoundError('Housing bill', input.billId);
        if (!['issued', 'part_paid', 'overdue'].includes(bill.status))
          throw new ConflictError('Payments can only be recorded against an issued bill');
        if (bill.paidMinor + input.amountMinor > bill.totalMinor)
          throw new ValidationError('Payment cannot exceed the remaining bill balance');
        const now = new Date();
        const payment = {
          id: input.id,
          userId: input.userId,
          billId: input.billId,
          paidOn: input.paidOn,
          amountMinor: input.amountMinor,
          paidBy: input.paidBy ?? null,
          paymentMethod: input.paymentMethod ?? null,
          transactionGroupId: null,
          notes: input.notes ?? null,
          updatedAt: now,
          deletedAt: null,
          deviceId: input.deviceId,
          version: 1,
        };
        await tx.insert(pgHousingPaymentsTable).values(payment);
        const paidMinor = bill.paidMinor + payment.amountMinor;
        await tx
          .update(pgHousingBillsTable)
          .set({
            paidMinor,
            status: paidMinor === bill.totalMinor ? 'paid' : 'part_paid',
            updatedAt: now,
            deviceId: input.deviceId,
            version: bill.version + 1,
          })
          .where(
            and(eq(pgHousingBillsTable.id, bill.id), eq(pgHousingBillsTable.userId, input.userId)),
          );
        return payment;
      });
    },
  };
}
