import { describe, expect, it } from 'vitest';
import { ConflictError, ValidationError, createFixedClock } from '@tallyo/core';
import { SEED_CATEGORIES, applyRemoteChanges, createRepositories } from '../index.js';
import { openNodeSqliteConnection } from '../node.js';

function makeContext(conn: Awaited<ReturnType<typeof openNodeSqliteConnection>>) {
  let time = 1765000000000;
  let seq = 0;
  const clock = {
    now: () => ++time,
    today: () => createFixedClock(time, 330).today(),
  };
  return createRepositories({
    db: conn.db,
    clock,
    deviceId: '0192f0c4-0000-7000-8000-000000000001',
    generateId: () => `0192f0c4-0000-7000-8000-${String(++seq).padStart(12, '0')}`,
  });
}

describe('SQLite repositories and change_log invariants', () => {
  it('protects catalog categories and enforces housing bill/payment invariants', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const repos = makeContext(conn);
      const catalogId = '0192f0c4-0000-7000-8000-000000000105';
      await expect(repos.categories.update(catalogId, { name: 'Changed' })).rejects.toThrow(
        ConflictError,
      );
      await expect(repos.categories.softDelete(catalogId)).rejects.toThrow(ConflictError);

      const agreement = await repos.housing.createAgreement({
        propertyName: 'Flat 4B',
        occupancyType: 'rental',
        monthlyRentMinor: 4200000,
        billingCycleMode: 'month_end_current_period',
        billingCycleConfirmed: true,
        defaultDueAfterDays: 14,
        billingIssueTiming: 'month_end',
      });
      const bill = await repos.housing.createDraftBill({
        agreementId: agreement.id,
        billingMonth: '2026-12',
      });
      expect(bill.dueOn).toBe('2027-01-14');
      await repos.housing.replaceDraftBillItems(bill.id, [
        {
          name: 'Rent',
          pricingMode: 'fixed',
          unitCode: 'month',
          rateMinor: 4200000,
          calculatedAmountMinor: 4200000,
          amountMinor: 4200000,
        },
      ]);
      await repos.housing.issueBill(bill.id);
      await expect(
        repos.housing.replaceDraftBillItems(bill.id, [
          {
            name: 'Updated rent',
            pricingMode: 'fixed',
            unitCode: 'month',
            rateMinor: 4200000,
            calculatedAmountMinor: 4200000,
            amountMinor: 4200000,
          },
        ]),
      ).rejects.toThrow(ConflictError);
      await expect(
        repos.housing.recordPayment({
          billId: bill.id,
          paidOn: '2026-12-10',
          amountMinor: 4200001,
        }),
      ).rejects.toThrow(ValidationError);
      await repos.housing.recordPayment({
        billId: bill.id,
        paidOn: '2026-12-10',
        amountMinor: 4200000,
      });
      expect((await repos.housing.listBills(agreement.id))[0]?.status).toBe('paid');
    } finally {
      await conn.close();
    }
  });
  it('applies prepaid rent atomically to issued rent and reports its remaining asset without cash double-counting', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const repos = makeContext(conn);
      const suggested = await repos.housing.createAgreement({
        propertyName: 'Unconfirmed profile',
        occupancyType: 'rental',
        billingCycleMode: 'month_start_previous_utilities',
        billingCycleConfirmed: false,
      });
      await expect(
        repos.housing.createDraftBill({ agreementId: suggested.id, billingMonth: '2026-10' }),
      ).rejects.toThrow(ValidationError);
      const agreement = await repos.housing.createAgreement({
        propertyName: 'Prepaid home',
        occupancyType: 'rental',
        monthlyRentMinor: 50000,
        billingCycleMode: 'month_end_current_period',
        billingCycleConfirmed: true,
        billingIssueTiming: 'month_end',
      });
      const rent = await repos.housing.createChargeDefinition({
        agreementId: agreement.id,
        code: 'rent',
        name: 'Rent',
        pricingMode: 'fixed',
        unitCode: 'month',
        rateMinor: 50000,
      });
      const bill = await repos.housing.createDraftBill({
        agreementId: agreement.id,
        billingMonth: '2026-10',
      });
      const [item] = await repos.housing.replaceDraftBillItems(bill.id, [
        {
          chargeDefinitionId: rent.id,
          name: 'Rent',
          pricingMode: 'fixed',
          unitCode: 'month',
          rateMinor: 50000,
          calculatedAmountMinor: 50000,
          amountMinor: 50000,
          servicePeriodStart: bill.rentPeriodStart,
          servicePeriodEnd: bill.rentPeriodEnd,
          calculationSnapshotJson: JSON.stringify({ rateMinor: 50000 }),
        },
      ]);
      if (!item) throw new Error('Expected the draft rent item to be created.');
      await repos.housing.issueBill(bill.id);
      const prepaid = await repos.housing.createDeposit({
        agreementId: agreement.id,
        depositType: 'prepaid_rent',
        dueMinor: 50000,
        paidMinor: 50000,
        paidOn: '2026-09-20',
      });
      await expect(
        repos.housing.applyPrepaidRentCredit({
          depositId: prepaid.id,
          billId: bill.id,
          billItemId: item.id,
          amountMinor: 60000,
          appliedOn: '2026-10-05',
        }),
      ).rejects.toThrow(ValidationError);
      await repos.housing.applyPrepaidRentCredit({
        depositId: prepaid.id,
        billId: bill.id,
        billItemId: item.id,
        amountMinor: 30000,
        appliedOn: '2026-10-05',
      });
      expect(await repos.housing.getReport('2026-10')).toMatchObject({
        billedMinor: 50000,
        outstandingMinor: 20000,
        receivedMinor: 0,
        prepaidRentAppliedMinor: 30000,
        prepaidRentAssetMinor: 20000,
      });
    } finally {
      await conn.close();
    }
  });

  it('reports split children once and keeps transfers, investments, and housing assets out of expense totals', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const repos = makeContext(conn);
      const bank = await repos.accounts.create({ name: 'Bank', type: 'bank' });
      const cash = await repos.accounts.create({ name: 'Cash', type: 'cash' });
      const investment = await repos.accounts.create({ name: 'Investment', type: 'investment' });
      await repos.transactions.create({
        accountId: bank.id,
        amountMinor: -1000,
        occurredOn: '2026-12-05',
      });
      await repos.transactions.create({
        accountId: bank.id,
        amountMinor: 1500,
        occurredOn: '2026-12-05',
      });
      await repos.splits.create({
        accountId: bank.id,
        totalMinor: -5000,
        occurredOn: '2026-12-05',
        lines: [{ amountMinor: -2000 }, { amountMinor: -3000 }],
      });
      await repos.transactions.createTransfer({
        fromAccountId: bank.id,
        toAccountId: cash.id,
        amountMinor: 7000,
        occurredOn: '2026-12-05',
      });
      await repos.transactions.create({
        accountId: investment.id,
        amountMinor: -9000,
        occurredOn: '2026-12-05',
      });
      const totals = await repos.reports.getMonthTotals('2026-12');
      expect(totals).toMatchObject({ incomeMinor: 1500, expenseMinor: 6000, netMinor: -4500 });
      expect(
        (await repos.reports.getCategoryBreakdown('2026-12')).reduce(
          (sum, row) => sum + row.totalMinor,
          0,
        ),
      ).toBe(6000);
      expect(await repos.reports.getTrendSeries('2026-12', 1)).toMatchObject([
        { incomeMinor: 1500, expenseMinor: 6000 },
      ]);
      expect(
        (await repos.reports.getTopMerchants('2026-12')).reduce(
          (sum, row) => sum + row.totalMinor,
          0,
        ),
      ).toBe(6000);

      const agreement = await repos.housing.createAgreement({
        propertyName: 'Flat 4B',
        occupancyType: 'rental',
      });
      await repos.housing.createDeposit({
        agreementId: agreement.id,
        depositType: 'security',
        paidMinor: 10000,
      });
      await repos.housing.createDeposit({
        agreementId: agreement.id,
        depositType: 'prepaid_rent',
        paidMinor: 5000,
      });
      expect(await repos.housing.getReport('2026-12')).toMatchObject({
        refundableDepositAssetMinor: 10000,
        prepaidRentAssetMinor: 5000,
        billedMinor: 0,
      });
    } finally {
      await conn.close();
    }
  });

  it('stores split transactions only when child amounts balance exactly', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const repos = makeContext(conn);
      const account = await repos.accounts.create({ name: 'Split account', type: 'bank' });
      await expect(
        repos.splits.create({
          accountId: account.id,
          totalMinor: -1000,
          occurredOn: '2026-12-10',
          lines: [{ amountMinor: -400 }, { amountMinor: -500 }],
        }),
      ).rejects.toThrow(ValidationError);
      const split = await repos.splits.create({
        accountId: account.id,
        totalMinor: -1000,
        occurredOn: '2026-12-10',
        lines: [{ amountMinor: -400 }, { amountMinor: -600 }],
      });
      expect(split.lines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(
        split.group.totalMinor,
      );
      expect((await repos.splits.getById(split.group.id))?.lines).toHaveLength(2);
    } finally {
      await conn.close();
    }
  });

  it('writes exactly one change_log row per mutation and preserves soft-deleted rows', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const repos = makeContext(conn);
      const foodCatId = '0192f0c4-0000-7000-8000-000000000315';

      const acc = await repos.accounts.create({
        name: 'HDFC',
        type: 'bank',
        openingBalanceMinor: 100000,
      });
      expect(await repos.changeLog.countUnpushed()).toBe(1);

      const tx = await repos.transactions.create({
        accountId: acc.id,
        categoryId: foodCatId,
        amountMinor: -45000,
        occurredOn: '2026-12-06',
        merchant: 'Swiggy',
      });
      expect(await repos.changeLog.countUnpushed()).toBe(2);

      const updated = await repos.transactions.update(tx.id, { amountMinor: -50000 });
      expect(updated.version).toBe(2);
      expect(await repos.changeLog.countUnpushed()).toBe(3);

      const accounts = await repos.accounts.listWithBalances();
      expect(accounts[0]?.balanceMinor).toBe(50000);

      // Soft delete keeps physical row with deleted_at set and writes 1 delete entry
      await repos.transactions.softDelete(tx.id);
      expect(await repos.transactions.getById(tx.id)).toBeNull();
      const rawRow = conn.raw
        .prepare('SELECT deleted_at FROM transactions WHERE id = ?')
        .get(tx.id) as { deleted_at: number | null };
      expect(rawRow.deleted_at).not.toBeNull();

      const allChanges = await repos.changeLog.listAll();
      expect(allChanges).toHaveLength(4);
      expect(allChanges[3]?.op).toBe('delete');

      // Reassign a custom category on delete; built-in catalog entries are immutable.
      const temporaryCategory = await repos.categories.create({
        name: 'Temporary',
        kind: 'expense',
      });
      const replacementCategory = await repos.categories.create({
        name: 'Replacement',
        kind: 'expense',
      });
      const tx2 = await repos.transactions.create({
        accountId: acc.id,
        categoryId: temporaryCategory.id,
        amountMinor: -20000,
        occurredOn: '2026-12-06',
        merchant: 'Zomato',
      });
      await expect(repos.categories.softDelete(temporaryCategory.id)).rejects.toThrow(
        ValidationError,
      );
      await repos.categories.softDelete(temporaryCategory.id, {
        reassignToCategoryId: replacementCategory.id,
      });
      const reassigned = await repos.transactions.getById(tx2.id);
      expect(reassigned?.categoryId).toBe(replacementCategory.id);
    } finally {
      await conn.close();
    }
  });

  it('handles linked transfer pairs, budget rollover, and duplicate-free recurring generation', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const repos = makeContext(conn);
      const foodCatId = SEED_CATEGORIES[0]?.id ?? '';

      const bank = await repos.accounts.create({
        name: 'Bank',
        type: 'bank',
        openingBalanceMinor: 500000,
      });
      const wallet = await repos.accounts.create({
        name: 'Wallet',
        type: 'wallet',
        openingBalanceMinor: 0,
      });

      const pair = await repos.transactions.createTransfer({
        fromAccountId: bank.id,
        toAccountId: wallet.id,
        amountMinor: 100000,
        occurredOn: '2026-12-05',
      });

      await repos.transactions.updateTransfer(pair.outgoing.transferGroupId ?? '', {
        amountMinor: 120000,
      });

      const balances = await repos.accounts.listWithBalances();
      const bankBal = balances.find((a) => a.id === bank.id)?.balanceMinor;
      const walletBal = balances.find((a) => a.id === wallet.id)?.balanceMinor;
      expect(bankBal).toBe(380000);
      expect(walletBal).toBe(120000);

      // Budget rollover
      await repos.budgets.upsert({
        categoryId: foodCatId,
        month: '2026-11',
        limitMinor: 50000,
        rollover: true,
      });
      await repos.budgets.upsert({
        categoryId: foodCatId,
        month: '2026-12',
        limitMinor: 50000,
        rollover: true,
      });
      await repos.transactions.create({
        accountId: bank.id,
        categoryId: foodCatId,
        amountMinor: -30000,
        occurredOn: '2026-11-10',
        merchant: 'Lunch',
      });
      const decProgress = await repos.budgets.listProgressByMonth('2026-12');
      expect(decProgress[0]?.effectiveLimitMinor).toBe(70000);

      // Recurring rule generates missed occurrences without duplicates
      await repos.recurring.create({
        template: {
          accountId: bank.id,
          categoryId: foodCatId,
          amountMinor: -5000,
          currency: 'INR',
          merchant: 'Newspaper',
        },
        frequency: 'daily',
        intervalN: 1,
        nextDueOn: '2026-12-01',
        endsOn: '2026-12-03',
      });
      const gen1 = await repos.recurring.generateDueTransactions('2026-12-06');
      expect(gen1).toHaveLength(3);
      const gen2 = await repos.recurring.generateDueTransactions('2026-12-06');
      expect(gen2).toHaveLength(0);
    } finally {
      await conn.close();
    }
  });

  it('applies remote changes without creating change_log entries', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const repos = makeContext(conn);
      const beforeCount = (await repos.changeLog.listAll()).length;

      const result = await applyRemoteChanges(conn.db, [
        {
          table: 'accounts',
          rowId: '0192f0c4-0000-7000-8000-000000009999',
          op: 'upsert',
          version: 1,
          updatedAt: 1765000010000,
          deviceId: '0192f0c4-0000-7000-8000-000000000002',
          data: {
            name: 'Remote Cash',
            type: 'cash',
            currency: 'INR',
            openingBalanceMinor: 25000,
            archived: false,
          },
        },
      ]);

      expect(result.applied).toBe(1);
      expect((await repos.changeLog.listAll()).length).toBe(beforeCount);
      const acc = await repos.accounts.getById('0192f0c4-0000-7000-8000-000000009999');
      expect(acc?.name).toBe('Remote Cash');
    } finally {
      await conn.close();
    }
  });

  it('lists all >200 non-deleted transactions and resolves natural-key + same-ms remote conflicts', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const repos = makeContext(conn);
      const acc = await repos.accounts.create({ name: 'Main', type: 'bank' });
      const foodCatId = SEED_CATEGORIES[0]?.id ?? '';

      for (let i = 0; i < 215; i++) {
        await repos.transactions.create({
          accountId: acc.id,
          categoryId: foodCatId,
          amountMinor: -100 * (i + 1),
          occurredOn: '2026-12-06',
          merchant: `Merchant ${i}`,
        });
      }
      const allTxs = await repos.transactions.listAllNonDeleted();
      expect(allTxs).toHaveLength(215);

      // Local budget and tag exist with local IDs; remote device sends newer versions with different IDs
      await repos.budgets.upsert({
        categoryId: foodCatId,
        month: '2026-12',
        limitMinor: 50000,
        rollover: false,
      });
      await repos.tags.create({ name: 'travel' });

      const remoteRes = await applyRemoteChanges(conn.db, [
        {
          table: 'budgets',
          rowId: '0192f0c4-0000-7000-8000-00000000aaaa',
          op: 'upsert',
          version: 2,
          updatedAt: 1765999999000,
          deviceId: '0192f0c4-0000-7000-8000-000000000002',
          data: {
            categoryId: foodCatId,
            month: '2026-12',
            limitMinor: 90000,
            rollover: true,
          },
        },
        {
          table: 'tags',
          rowId: '0192f0c4-0000-7000-8000-00000000bbbb',
          op: 'upsert',
          version: 2,
          updatedAt: 1765999999000,
          deviceId: '0192f0c4-0000-7000-8000-000000000002',
          data: { name: 'travel' },
        },
      ]);
      expect(remoteRes.applied).toBe(2);

      const budgets = await repos.budgets.listProgressByMonth('2026-12');
      expect(budgets).toHaveLength(1);
      expect(budgets[0]?.limitMinor).toBe(90000);
      expect(await repos.tags.list()).toHaveLength(1);
    } finally {
      await conn.close();
    }
  });

  it('updates merchant rules and applies rules to matching past transactions with change_log', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const repos = makeContext(conn);
      const bank = await repos.accounts.create({ name: 'Main Bank', type: 'bank' });
      const foodCatId = SEED_CATEGORIES[0]?.id ?? '';
      const travelCatId = SEED_CATEGORIES[1]?.id ?? '';

      const tx1 = await repos.transactions.create({
        accountId: bank.id,
        categoryId: null,
        amountMinor: -35000,
        occurredOn: '2026-12-01',
        merchant: 'Uber Trip Airport',
      });
      const tx2 = await repos.transactions.create({
        accountId: bank.id,
        categoryId: foodCatId,
        amountMinor: -20000,
        occurredOn: '2026-12-02',
        merchant: 'Uber Eats Lunch',
      });

      const rule = await repos.merchantRules.upsert({
        pattern: 'uber trip',
        categoryId: foodCatId,
      });
      const edited = await repos.merchantRules.update(rule.id, {
        pattern: 'uber',
        categoryId: travelCatId,
      });
      expect(edited.pattern).toBe('uber');
      expect(edited.categoryId).toBe(travelCatId);

      const beforeLogCount = (await repos.changeLog.listAll()).length;
      const applied = await repos.merchantRules.applyToPastTransactions(edited.id);
      expect(applied.matchedCount).toBe(2);

      const updated1 = await repos.transactions.getById(tx1.id);
      const updated2 = await repos.transactions.getById(tx2.id);
      expect(updated1?.categoryId).toBe(travelCatId);
      expect(updated2?.categoryId).toBe(travelCatId);
      expect((await repos.changeLog.listAll()).length).toBe(beforeLogCount + 2);
    } finally {
      await conn.close();
    }
  });

  it('filters uncategorized/absMinAmount, supports bulk edit/delete, and restores from trash (E-07, E-08)', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const repos = makeContext(conn);
      const bank = await repos.accounts.create({ name: 'Main', type: 'bank' });
      const foodCatId = SEED_CATEGORIES[0]?.id ?? '';
      const travelCatId = SEED_CATEGORIES[1]?.id ?? '';

      const smallUncat = await repos.transactions.create({
        accountId: bank.id,
        categoryId: null,
        amountMinor: -15000,
        occurredOn: '2026-12-08',
        merchant: 'Local Tea',
      });
      const bigExpense = await repos.transactions.create({
        accountId: bank.id,
        categoryId: foodCatId,
        amountMinor: -250000,
        occurredOn: '2026-12-09',
        merchant: 'Big Grocery',
      });

      const uncatRes = await repos.search.searchTransactions({ uncategorizedOnly: true });
      expect(uncatRes.items.map((t) => t.id)).toEqual([smallUncat.id]);

      const over2kRes = await repos.search.searchTransactions({ absMinAmountMinor: 200000 });
      expect(over2kRes.items.map((t) => t.id)).toEqual([bigExpense.id]);

      const bulkUpd = await repos.transactions.bulkUpdateCategory(
        [smallUncat.id, bigExpense.id],
        travelCatId,
      );
      expect(bulkUpd.updatedCount).toBe(2);

      const bulkDel = await repos.transactions.bulkSoftDelete([smallUncat.id]);
      expect(bulkDel.deletedCount).toBe(1);

      const trash = await repos.transactions.listTrash();
      expect(trash.map((t) => t.id)).toEqual([smallUncat.id]);

      await repos.transactions.restore(smallUncat.id);
      expect(await repos.transactions.listTrash()).toEqual([]);
      const restored = await repos.transactions.getById(smallUncat.id);
      expect(restored?.deletedAt).toBeNull();
      expect(restored?.categoryId).toBe(travelCatId);

      await repos.transactions.softDelete(smallUncat.id);
      expect((await repos.transactions.listTrash()).map((t) => t.id)).toEqual([smallUncat.id]);
      await repos.transactions.permanentlyDelete(smallUncat.id);
      expect(await repos.transactions.getById(smallUncat.id)).toBeNull();
      expect(await repos.transactions.listTrash()).toEqual([]);

      const activity = await repos.changeLog.listRecent(0, 50);
      expect(activity.length).toBeGreaterThan(0);
    } finally {
      await conn.close();
    }
  });

  it('previews and applies legacy category migration, lists receipts, and idempotently imports housing presets', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const repos = makeContext(conn);
      const bank = await repos.accounts.create({ name: 'Main Bank', type: 'bank' });
      const legacyFood = await repos.categories.create({ name: 'Food', kind: 'expense' });
      const legacyExtra = await repos.categories.create({ name: 'Extra', kind: 'expense' });

      const curdTx = await repos.transactions.create({
        accountId: bank.id,
        categoryId: legacyFood.id,
        amountMinor: -2000,
        occurredOn: '2026-08-25',
        merchant: 'Curd',
        note: 'Curd',
      });
      const zeptoTx = await repos.transactions.create({
        accountId: bank.id,
        categoryId: legacyExtra.id,
        amountMinor: -81100,
        occurredOn: '2026-10-30',
        merchant: 'Zepto',
        note: 'Zepto supplies',
      });

      const preview = await repos.migration.previewLegacyCategoryMigration();
      expect(preview.candidateCount).toBeGreaterThanOrEqual(2);
      const curdCandidate = preview.items.find((i) => i.transactionId === curdTx.id);
      const zeptoCandidate = preview.items.find((i) => i.transactionId === zeptoTx.id);
      expect(curdCandidate?.suggestion.targetCategoryLabel).toBe('Food & Dining > Dairy & Curd');
      expect(zeptoCandidate?.suggestion.targetCategoryLabel).toBe(
        'Groceries & Household > Online Groceries',
      );

      if (curdCandidate?.suggestion.targetCategoryId) {
        const applied = await repos.migration.applyLegacyCategoryBatch({
          decisions: [
            {
              transactionId: curdTx.id,
              categoryId: curdCandidate.suggestion.targetCategoryId,
            },
          ],
        });
        expect(applied.updatedCount).toBe(1);
        const updated = await repos.transactions.getById(curdTx.id);
        expect(updated?.categoryId).toBe(curdCandidate.suggestion.targetCategoryId);
      }

      await repos.receipts.save({
        id: 'rcpt-1',
        transactionId: curdTx.id,
        localPath: '/tmp/receipt.jpg',
        imageBytes: 'AQID',
        thumbnailDataUrl: 'data:image/png;base64,AAAA',
        extractedText: 'Curd 20.00',
        createdAt: 1765000000000,
      });
      const allReceipts = await repos.receipts.listAll();
      expect(allReceipts.map((r) => r.id)).toEqual(['rcpt-1']);

      const firstImport = await repos.housing.importRecommendedAgreements();
      expect(firstImport.createdCount).toBe(2);
      const ggn = firstImport.agreements.find((a) => a.propertyName.includes('Gurugram 1RK'));
      expect(ggn?.billingCycleConfirmed).toBe(false);
      expect(ggn?.billingCycleMode).toBe('month_start_previous_utilities');

      const secondImport = await repos.housing.importRecommendedAgreements();
      expect(secondImport.createdCount).toBe(0);
    } finally {
      await conn.close();
    }
  });

  it('supports editing and removing recurring rules and housing agreements, charges, bills, and deposits', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const repos = makeContext(conn);
      const bank = await repos.accounts.create({ name: 'Bank', type: 'bank' });

      const rec = await repos.recurring.create({
        template: { accountId: bank.id, amountMinor: -50000, merchant: 'Old Fiber' },
        frequency: 'monthly',
        nextDueOn: '2026-12-05',
      });
      const recUpdated = await repos.recurring.update(rec.id, {
        merchant: 'New Fiber',
        amountMinor: -75000,
        nextDueOn: '2026-12-10',
      });
      expect(recUpdated.template.merchant).toBe('New Fiber');
      expect(recUpdated.template.amountMinor).toBe(-75000);
      expect(recUpdated.nextDueOn).toBe('2026-12-10');

      const agr = await repos.housing.createAgreement({
        propertyName: 'Temp Stay',
        occupancyType: 'rental',
        billingCycleMode: 'month_start_previous_utilities',
        billingCycleConfirmed: true,
        billingIssueTiming: 'month_start',
        billingIssueDay: 1,
        defaultDueAfterDays: 5,
      });
      const charge = await repos.housing.createChargeDefinition({
        agreementId: agr.id,
        code: 'rent',
        name: 'Base Rent',
        pricingMode: 'fixed',
        unitCode: 'flat',
        rateMinor: 1500000,
      });
      const editedCharge = await repos.housing.updateChargeDefinition(charge.id, {
        name: 'Monthly Rent',
        rateMinor: 1600000,
      });
      expect(editedCharge.name).toBe('Monthly Rent');
      expect(editedCharge.rateMinor).toBe(1600000);

      const bill = await repos.housing.createDraftBill({
        agreementId: agr.id,
        billingMonth: '2026-12',
      });
      const updatedBill = await repos.housing.updateBill(bill.id, {
        invoiceOn: '2026-12-02',
        dueOn: '2026-12-08',
      });
      expect(updatedBill.invoiceOn).toBe('2026-12-02');
      expect(updatedBill.dueOn).toBe('2026-12-08');

      await repos.housing.deleteBill(bill.id);
      expect(await repos.housing.listBills(agr.id)).toEqual([]);

      await repos.housing.deleteChargeDefinition(charge.id);
      expect(await repos.housing.listChargeDefinitions(agr.id)).toEqual([]);

      const dep = await repos.housing.createDeposit({
        agreementId: agr.id,
        depositType: 'security',
        paidMinor: 100000,
      });
      await repos.housing.deleteDeposit(dep.id);
      expect(await repos.housing.listDeposits(agr.id)).toEqual([]);

      await repos.housing.deleteAgreement(agr.id);
      expect(await repos.housing.listAgreements()).toEqual([]);
    } finally {
      await conn.close();
    }
  });

  it('remaps retired categories and handles out-of-order/dangling FKs during applyRemoteChanges', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const repos = makeContext(conn);
      const retiredCatId = '0192f0c4-0000-7000-8000-000000000314'; // retired Food -> 0315
      const survivingCatId = '0192f0c4-0000-7000-8000-000000000315';
      const remoteAccId = '0192f0c4-0000-7000-8000-000000008881';
      const missingAccId = '0192f0c4-0000-7000-8000-000000008882';
      const deviceId = '0192f0c4-0000-7000-8000-000000000002';

      const res = await applyRemoteChanges(conn.db, [
        // 1. Transaction arrives BEFORE account and references a retired pre-0007 category
        {
          table: 'transactions',
          rowId: '0192f0c4-0000-7000-8000-000000009001',
          op: 'upsert',
          version: 4,
          updatedAt: 1765999000000,
          deviceId,
          data: {
            accountId: remoteAccId,
            categoryId: retiredCatId,
            amountMinor: -126000,
            currency: 'INR',
            occurredOn: '2026-11-18',
            merchant: 'Cyber Hub Hotel',
            note: 'Office Party',
            source: 'import',
            recurringRuleId: '0192f0c4-0000-7000-8000-000000007777',
          },
        },
        // 2. Transaction references an account not present in this batch & missing category
        {
          table: 'transactions',
          rowId: '0192f0c4-0000-7000-8000-000000009002',
          op: 'upsert',
          version: 1,
          updatedAt: 1765999001000,
          deviceId,
          data: {
            accountId: missingAccId,
            categoryId: '0192f0c4-0000-7000-8000-000000009991',
            amountMinor: -5000,
            currency: 'INR',
            occurredOn: '2026-11-19',
            merchant: 'Orphan Cat Shop',
            source: 'manual',
          },
        },
        // 3. Account arrives AFTER transactions in the batch
        {
          table: 'accounts',
          rowId: remoteAccId,
          op: 'upsert',
          version: 1,
          updatedAt: 1765998000000,
          deviceId,
          data: { name: 'Remote Primary', type: 'bank', currency: 'INR', openingBalanceMinor: 0 },
        },
        // 4. Legacy retired category upsert should be skipped (never resurrect)
        {
          table: 'categories',
          rowId: retiredCatId,
          op: 'upsert',
          version: 1,
          updatedAt: 1765998000000,
          deviceId,
          data: {
            name: 'Old Lunch',
            parentId: '0192f0c4-0000-7000-8000-000000000101',
            kind: 'expense',
          },
        },
        // 5. Budget referencing retired category should remap cleanly
        {
          table: 'budgets',
          rowId: '0192f0c4-0000-7000-8000-000000009003',
          op: 'upsert',
          version: 1,
          updatedAt: 1765999002000,
          deviceId,
          data: { categoryId: retiredCatId, month: '2026-11', limitMinor: 500000, rollover: false },
        },
      ]);

      expect(res.applied).toBe(4);
      expect(res.skipped).toBe(1);

      const tx1 = await repos.transactions.getById('0192f0c4-0000-7000-8000-000000009001');
      expect(tx1?.categoryId).toBe(survivingCatId);
      expect(tx1?.recurringRuleId).toBeNull();
      expect((await repos.accounts.getById(remoteAccId))?.name).toBe('Remote Primary');

      const tx2 = await repos.transactions.getById('0192f0c4-0000-7000-8000-000000009002');
      expect(tx2?.categoryId).toBeNull();
      expect((await repos.accounts.getById(missingAccId))?.name).toBe('Synced Account');

      const retiredCat = (await repos.categories.list()).find((c) => c.id === retiredCatId);
      expect(retiredCat).toBeUndefined();

      const novBudgets = await repos.budgets.listProgressByMonth('2026-11');
      expect(novBudgets[0]?.categoryId).toBe(survivingCatId);
    } finally {
      await conn.close();
    }
  });
});
