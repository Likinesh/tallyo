import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createFixedClock } from '@tallyo/core';
import {
  PG_MIGRATION_0001_SQL,
  PG_MIGRATION_0002_SQL,
  PG_MIGRATION_0003_SQL,
  createRepositories,
  pgSchema,
  pgUsersTable,
} from '@tallyo/db';
import { openNodeSqliteConnection } from '@tallyo/db/node';
import { SyncClient, createInProcessSyncTransport, processPushBatch } from '../index.js';

let pglite: PGlite;
let pgDb: ReturnType<typeof drizzle<typeof pgSchema>>;

async function resetDb() {
  await pglite.exec(
    `TRUNCATE TABLE server_changes, housing_payment_allocations, housing_payments, housing_bill_items,
     housing_bills, housing_meter_readings, housing_charge_definitions, housing_deposits,
     housing_agreements, transaction_groups, transaction_tags, tags, transactions,
     recurring_rules, budgets, goals, merchant_rules, categories, accounts, devices,
     sessions, verifications, users RESTART IDENTITY CASCADE;`,
  );
  await pgDb.insert(pgUsersTable).values({
    id: 'user-housing-sync',
    email: 'housing@example.com',
    name: 'Housing Tester',
  });
}

describe('housing & split group two-device sync convergence', () => {
  beforeAll(async () => {
    pglite = new PGlite();
    await pglite.exec(PG_MIGRATION_0001_SQL);
    await pglite.exec(PG_MIGRATION_0002_SQL);
    await pglite.exec(PG_MIGRATION_0003_SQL);
    pgDb = drizzle(pglite, { schema: pgSchema });
  }, 30_000);

  afterAll(async () => {
    await pglite.close();
  });

  beforeEach(async () => {
    await resetDb();
  });

  it('syncs housing agreements, charges, meter readings, bills, payments, prepaid deposits, and splits cleanly', async () => {
    const connA = await openNodeSqliteConnection(':memory:');
    const connB = await openNodeSqliteConnection(':memory:');
    try {
      const deviceA = '0192f0c4-0000-7000-8000-0000000000a1';
      const deviceB = '0192f0c4-0000-7000-8000-0000000000b1';
      const deviceC = '0192f0c4-0000-7000-8000-0000000000c1';
      let seqA = 10;
      let time = 1765100000000;

      const reposA = createRepositories({
        db: connA.db,
        clock: { now: () => ++time, today: () => createFixedClock(time, 330).today() },
        deviceId: deviceA,
        generateId: () => `0192f0c4-0000-7000-8000-${String(++seqA).padStart(12, '0')}`,
      });
      const reposB = createRepositories({
        db: connB.db,
        clock: { now: () => ++time, today: () => createFixedClock(time, 330).today() },
        deviceId: deviceB,
        generateId: () => `0192f0c4-0000-7000-8000-${String(++seqA).padStart(12, '0')}`,
      });

      const bank = await reposA.accounts.create({
        name: 'HDFC',
        type: 'bank',
        openingBalanceMinor: 5_000_000,
      });
      const ag = await reposA.housing.createAgreement({
        propertyName: 'Gurugram 1RK',
        occupancyType: 'rental',
        billingCycleMode: 'month_start_previous_utilities',
        billingCycleConfirmed: true,
        billingIssueTiming: 'month_start',
        meteredPeriodOffsetMonths: -1,
        monthlyRentMinor: 1_600_000,
      });
      const rentDef = await reposA.housing.createChargeDefinition({
        agreementId: ag.id,
        code: 'rent',
        name: 'Monthly Rent',
        pricingMode: 'fixed',
        unitCode: 'month',
        rateMinor: 1_600_000,
        categoryId: '0192f0c4-0000-7000-8000-000000000301',
      });
      const elecDef = await reposA.housing.createChargeDefinition({
        agreementId: ag.id,
        code: 'electricity',
        name: 'Electricity',
        pricingMode: 'metered',
        unitCode: 'unit',
        rateMinor: 1_100,
        categoryId: '0192f0c4-0000-7000-8000-000000000303',
      });
      await reposA.housing.recordMeterReading({
        agreementId: ag.id,
        chargeDefinitionId: elecDef.id,
        readingOn: '2026-09-01',
        readingMilli: 52_000,
      });
      await reposA.housing.recordMeterReading({
        agreementId: ag.id,
        chargeDefinitionId: elecDef.id,
        readingOn: '2026-09-30',
        readingMilli: 67_500,
      });

      const draft = await reposA.housing.createDraftBill({
        agreementId: ag.id,
        billingMonth: '2026-10',
      });
      const items = await reposA.housing.replaceDraftBillItems(draft.id, [
        {
          chargeDefinitionId: rentDef.id,
          name: 'Monthly Rent',
          pricingMode: 'fixed',
          unitCode: 'month',
          rateMinor: 1_600_000,
          calculatedAmountMinor: 1_600_000,
          amountMinor: 1_600_000,
          servicePeriodStart: draft.rentPeriodStart,
          servicePeriodEnd: draft.rentPeriodEnd,
          categoryId: '0192f0c4-0000-7000-8000-000000000301',
        },
        {
          chargeDefinitionId: elecDef.id,
          name: 'Electricity',
          pricingMode: 'metered',
          unitCode: 'unit',
          rateMinor: 1_100,
          previousReadingMilli: 52_000,
          currentReadingMilli: 67_500,
          quantityMilli: 15_500,
          calculatedAmountMinor: 17_050,
          amountMinor: 17_050,
          servicePeriodStart: draft.utilityPeriodStart,
          servicePeriodEnd: draft.utilityPeriodEnd,
          categoryId: '0192f0c4-0000-7000-8000-000000000303',
        },
      ]);
      await reposA.housing.issueBill(draft.id);

      const rentItem = items.find((i) => i.pricingMode === 'fixed');
      const elecItem = items.find((i) => i.pricingMode === 'metered');
      if (!rentItem || !elecItem) throw new Error('Expected rent and electricity items');

      await reposA.housing.recordPayment({
        billId: draft.id,
        paidOn: '2026-10-04',
        amountMinor: 1_617_050,
        allocation: { billItemId: rentItem.id, amountMinor: 1_600_000 },
      });
      await reposA.housing.createDeposit({
        agreementId: ag.id,
        depositType: 'prepaid_rent',
        dueMinor: 500_000,
        paidMinor: 500_000,
        paidOn: '2026-09-21',
      });
      await reposA.splits.create({
        accountId: bank.id,
        totalMinor: -1_617_050,
        occurredOn: '2026-10-04',
        merchant: 'Gurugram Landlord',
        lines: [
          {
            categoryId: '0192f0c4-0000-7000-8000-000000000301',
            amountMinor: -1_600_000,
          },
          {
            categoryId: '0192f0c4-0000-7000-8000-000000000303',
            amountMinor: -17_050,
          },
        ],
      });

      const transportA = createInProcessSyncTransport({
        db: pgDb,
        userId: 'user-housing-sync',
        deviceId: deviceA,
      });
      const transportB = createInProcessSyncTransport({
        db: pgDb,
        userId: 'user-housing-sync',
        deviceId: deviceB,
      });
      const transportC = createInProcessSyncTransport({
        db: pgDb,
        userId: 'user-housing-sync',
        deviceId: deviceC,
      });

      const clientA = new SyncClient({ db: connA.db, transport: transportA, deviceId: deviceA });
      const clientB = new SyncClient({ db: connB.db, transport: transportB, deviceId: deviceB });

      const pushed = await clientA.syncNow();
      expect(pushed.pushed).toBeGreaterThan(5);

      await clientB.syncNow();
      expect(await reposB.housing.listAgreements()).toHaveLength(1);
      const billsB = await reposB.housing.listBills(ag.id);
      expect(billsB).toHaveLength(1);
      expect(billsB[0]?.totalMinor).toBe(1_617_050);
      expect(billsB[0]?.status).toBe('paid');
      expect((await reposB.housing.listDeposits(ag.id))[0]?.depositType).toBe('prepaid_rent');
      expect((await reposB.accounts.listWithBalances())[0]?.balanceMinor).toBe(
        5_000_000 - 1_617_050,
      );

      // Snapshot bootstrap onto fresh device C also converges cleanly
      const connC = await openNodeSqliteConnection(':memory:');
      try {
        const clientC = new SyncClient({
          db: connC.db,
          transport: transportC,
          deviceId: deviceC,
        });
        await clientC.bootstrapFromSnapshot();
        const reposC = createRepositories({
          db: connC.db,
          clock: { now: () => ++time, today: () => createFixedClock(time, 330).today() },
          deviceId: deviceC,
          generateId: () => 'unused',
        });
        expect((await reposC.housing.listBills(ag.id))[0]?.paidMinor).toBe(1_617_050);
      } finally {
        await connC.close();
      }
    } finally {
      await connA.close();
      await connB.close();
    }
  }, 25_000);

  it('flags amount/account conflicts for user review instead of dropping metadata silently', async () => {
    const deviceA = '0192f0c4-0000-7000-8000-0000000000a1';
    const deviceB = '0192f0c4-0000-7000-8000-0000000000b1';
    const accId = '0192f0c4-0000-7000-8000-000000000101';
    const txId = '0192f0c4-0000-7000-8000-000000000201';

    await processPushBatch({
      db: pgDb,
      userId: 'user-housing-sync',
      deviceId: deviceA,
      changes: [
        {
          table: 'accounts',
          rowId: accId,
          op: 'upsert',
          version: 1,
          updatedAt: 1765100000000,
          deviceId: deviceA,
          data: {
            name: 'Bank',
            type: 'bank',
            currency: 'INR',
            openingBalanceMinor: 0,
            archived: false,
          },
        },
        {
          table: 'transactions',
          rowId: txId,
          op: 'upsert',
          version: 1,
          updatedAt: 1765100001000,
          deviceId: deviceA,
          data: {
            accountId: accId,
            amountMinor: -50_000,
            currency: 'INR',
            occurredOn: '2026-10-05',
          },
        },
      ],
    });

    const conflictPush = await processPushBatch({
      db: pgDb,
      userId: 'user-housing-sync',
      deviceId: deviceB,
      changes: [
        {
          table: 'transactions',
          rowId: txId,
          op: 'upsert',
          version: 2,
          updatedAt: 1765100002000,
          deviceId: deviceB,
          data: {
            accountId: accId,
            amountMinor: -75_000,
            currency: 'INR',
            occurredOn: '2026-10-05',
          },
        },
      ],
    });

    expect(conflictPush.conflictWarnings).toBeDefined();
    expect(conflictPush.conflictWarnings).toHaveLength(1);
    expect(conflictPush.conflictWarnings?.[0]?.field).toBe('amountMinor');
    expect(conflictPush.conflictWarnings?.[0]?.resolution).toBe('applied_incoming_flagged');

    // Also verify SyncClient retains conflictWarnings and allows dismissing them.
    const deviceC = '0192f0c4-0000-7000-8000-0000000000c2';
    const connClient = await openNodeSqliteConnection(':memory:');
    try {
      const repos = createRepositories({
        db: connClient.db,
        deviceId: deviceC,
        clock: createFixedClock(1765100005000),
        generateId: () => `id-${Math.random()}`,
      });
      const client = new SyncClient({
        db: connClient.db,
        deviceId: deviceC,
        transport: createInProcessSyncTransport({
          db: pgDb,
          userId: 'user-housing-sync',
          deviceId: deviceC,
        }),
        now: () => 1765100006000,
      });
      await client.syncNow();
      await repos.transactions.update(txId, { amountMinor: -99_000 });
      await client.syncNow();
      expect(client.getStatus().conflictWarnings).toBeDefined();
      expect(client.getStatus().conflictWarnings?.length).toBeGreaterThanOrEqual(1);
      client.dismissConflictWarnings();
      expect(client.getStatus().conflictWarnings).toEqual([]);
    } finally {
      await connClient.close();
    }
  });
});
