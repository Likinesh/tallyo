import { describe, expect, it } from 'vitest';
import { openNodeSqliteConnection } from '@tallyo/db/node';
import { createMobileBridge } from '../services/mobile-bridge.js';

describe('@tallyo/mobile bridge', () => {
  it('initializes SQLite, parses NL quick-add, suggests categories, and computes forecast offline', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const bridge = await createMobileBridge({ connection: conn });

      const acc = await bridge.accounts.create({
        name: 'GPay UPI',
        type: 'wallet',
        openingBalanceMinor: 100000,
      });

      const draft = await bridge.ai.parseNaturalLanguage('spent 450 on Swiggy yesterday');
      expect(draft.amountMinor).toBe(-45000);
      expect(draft.merchant).toBe('Swiggy');

      const suggestion = await bridge.ai.suggestCategory('Swiggy', -45000);
      expect(suggestion.categoryName).toBe('Food & Dining');

      await bridge.transactions.create({
        accountId: acc.id,
        categoryId: suggestion.categoryId,
        amountMinor: draft.amountMinor ?? -45000,
        occurredOn: '2026-12-05',
        merchant: draft.merchant,
      });

      const balances = await bridge.accounts.listWithBalances();
      expect(balances[0]?.balanceMinor).toBe(55000);

      const syncStatus = await bridge.sync.getStatus();
      // 1 account + 1 transaction + 1 learned merchant_rule
      expect(syncStatus.pendingCount).toBe(3);

      // Backup export & restore works through Mobile bridge
      const b64 = await bridge.backup.exportBase64('mobile-pass-123');
      expect(b64.length).toBeGreaterThan(20);
      const restored = await bridge.backup.restoreBase64(b64, 'mobile-pass-123');
      expect(restored.accounts).toBe(1);
      expect(restored.transactions).toBe(1);
    } finally {
      await conn.close();
    }
  });

  it('supports FR-01..FR-08 and AI features (accounts edit/archive, tx edit/transfer, categories, budgets, recurring, goals, CSV, receipt, summary & chat)', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const bridge = await createMobileBridge({ connection: conn });

      // FR-01: Accounts create, update, archive, listWithBalances
      const hdfc = await bridge.accounts.create({
        name: 'HDFC Bank',
        type: 'bank',
        openingBalanceMinor: 500000,
      });
      const cash = await bridge.accounts.create({
        name: 'Wallet Cash',
        type: 'cash',
        openingBalanceMinor: 100000,
      });
      const tempAcc = await bridge.accounts.create({
        name: 'Old Card',
        type: 'card',
        openingBalanceMinor: 0,
      });
      await bridge.accounts.update(tempAcc.id, { name: 'Archived Card', archived: true });
      const activeOnly = await bridge.accounts.listWithBalances(false);
      expect(activeOnly.map((a) => a.name)).toEqual(['HDFC Bank', 'Wallet Cash']);
      const withArchived = await bridge.accounts.listWithBalances(true);
      expect(withArchived.some((a) => a.name === 'Archived Card' && a.archived)).toBe(true);

      // FR-03: Categories create (parent + nested) & delete with reassignment
      const categories = await bridge.categories.list();
      const foodCat = categories.find((c) => c.name === 'Food & Dining');
      if (!foodCat) throw new Error('Expected Food & Dining seed category');
      const snacksCat = await bridge.categories.create({
        name: 'Evening Snacks',
        kind: 'expense',
        parentId: foodCat?.id ?? null,
      });
      const tx = await bridge.transactions.create({
        accountId: hdfc.id,
        categoryId: snacksCat.id,
        amountMinor: -25000,
        occurredOn: '2026-12-03',
        merchant: 'Chai Point',
      });
      // Edit transaction (FR-02 + FR-11 rule learning)
      const updatedTx = await bridge.transactions.update(tx.id, {
        amountMinor: -30000,
        note: 'Team tea',
      });
      expect(updatedTx.amountMinor).toBe(-30000);
      expect(updatedTx.note).toBe('Team tea');

      // Delete category reassigning linked transaction to Food & Dining
      await bridge.categories.softDelete(snacksCat.id, foodCat?.id);
      const afterReassign = await bridge.transactions.search({ text: 'Chai Point' });
      expect(afterReassign.items[0]?.categoryId).toBe(foodCat?.id);

      // FR-02: Transfer between two accounts
      const transferPair = await bridge.transactions.createTransfer({
        fromAccountId: hdfc.id,
        toAccountId: cash.id,
        amountMinor: 50000,
        occurredOn: '2026-12-04',
        note: 'ATM withdrawal',
      });
      expect(transferPair.outgoing.amountMinor).toBe(-50000);
      expect(transferPair.incoming.amountMinor).toBe(50000);
      const balancesAfterTransfer = await bridge.accounts.listWithBalances(false);
      const hdfcBal = balancesAfterTransfer.find((a) => a.id === hdfc.id)?.balanceMinor;
      const cashBal = balancesAfterTransfer.find((a) => a.id === cash.id)?.balanceMinor;
      expect(hdfcBal).toBe(420000); // 500000 - 30000 - 50000
      expect(cashBal).toBe(150000); // 100000 + 50000

      // FR-04: Budgets with rollover
      await bridge.budgets.upsert({
        categoryId: foodCat.id,
        month: '2026-11',
        limitMinor: 100000,
        rollover: true,
      });
      await bridge.budgets.upsert({
        categoryId: foodCat.id,
        month: '2026-12',
        limitMinor: 50000,
        rollover: true,
      });
      const budgetProg = await bridge.budgets.listProgressByMonth('2026-12');
      expect(budgetProg.length).toBe(1);
      expect(budgetProg[0]?.spentMinor).toBe(30000);
      expect(budgetProg[0]?.effectiveLimitMinor).toBe(150000);

      // FR-05: Recurring rules create, generateDue, list, softDelete
      const rule = await bridge.recurring.create({
        template: {
          accountId: hdfc.id,
          categoryId: foodCat.id,
          amountMinor: -19900,
          currency: 'INR',
          merchant: 'Coffee Club',
        },
        frequency: 'monthly',
        intervalN: 1,
        nextDueOn: '2026-12-01',
      });
      const generated = await bridge.recurring.generateDue('2026-12-05');
      expect(generated.length).toBe(1);
      expect(generated[0]?.merchant).toBe('Coffee Club');
      expect((await bridge.recurring.list()).length).toBe(1);
      await bridge.recurring.softDelete(rule.id);
      expect((await bridge.recurring.list()).length).toBe(0);

      // FR-18: Goals create & contribute + Net worth timeline
      const goal = await bridge.goals.create({
        name: 'Goa Trip',
        targetMinor: 200000,
        dueOn: '2027-03-01',
      });
      await bridge.goals.contribute(goal.id, 50000);
      const goals = await bridge.goals.listWithProgress();
      expect(goals[0]?.savedMinor).toBe(50000);
      expect(goals[0]?.percentComplete).toBe(25);

      // FR-08: CSV Export & Import round-trip + Custom mapping
      const exportedCsv = await bridge.transactions.exportCsv();
      expect(exportedCsv).toContain('Chai Point');
      const customImport = await bridge.transactions.importCsvCustom(
        'TxnDate,MerchantName,TxnAmount\n2026-12-06,Blue Tokai,-350.00',
        {
          name: 'Custom Bank',
          dateColumn: 'TxnDate',
          dateFormat: 'YYYY-MM-DD',
          merchantColumn: 'MerchantName',
          amountColumn: 'TxnAmount',
        },
        hdfc.id,
      );
      expect(customImport.insertedCount).toBe(1);

      // FR-13: Receipt text extraction helper
      const receiptDraft = await bridge.ai.parseReceiptText?.(
        'THIRD WAVE COFFEE\nDate: 2026-12-05\nGrand Total: Rs. 280.00',
      );
      expect(receiptDraft?.merchant).toBe('THIRD WAVE COFFEE');
      expect(receiptDraft?.occurredOn).toBe('2026-12-05');
      expect(receiptDraft?.amountMinor).toBe(-28000);

      // FR-14 & FR-17: Monthly summary & Finance chat + Dashboard report
      const summary = await bridge.ai.generateMonthlySummary('2026-12');
      expect(summary.text.length).toBeGreaterThan(20);
      const chat = await bridge.ai.askChat('What are my account balances?');
      expect(chat.answer).toContain('HDFC Bank');

      const dash = await bridge.reports.getDashboard('2026-12');
      expect(dash.netWorthTimeline.length).toBe(6);

      const canvas = await bridge.reports.getCanvas('ALL');
      expect(canvas.availableMonths).toEqual(['2026-12']);
      expect(canvas.kpis.totalSpentMinor).toBe(84900);
      expect(canvas.ledgerRows).toHaveLength(3);

      // Settings getAll / set
      await bridge.settings.set('ai_cloud_enabled', 'true');
      const settings = await bridge.settings.getAll();
      expect(settings.ai_cloud_enabled).toBe('true');

      // Phase 4-6 parity: splits, housing presets, calendar, cashflow, migration preview, pairing
      const splitRes = await bridge.splits?.create({
        accountId: hdfc.id,
        totalMinor: -50000,
        occurredOn: '2026-12-08',
        merchant: 'Mobile Split',
        lines: [
          { categoryId: foodCat.id, amountMinor: -30000 },
          { categoryId: null, amountMinor: -20000 },
        ],
      });
      expect(splitRes?.lines).toHaveLength(2);
      const presets = await bridge.housing?.importRecommendedAgreements?.();
      expect(presets?.createdCount).toBe(2);
      const recon = await bridge.migration?.listHistoricalHousingReconciliation();
      expect((recon ?? []).length).toBeGreaterThanOrEqual(3);
      const cashflow = await bridge.reports.getCashflow?.('2026-12');
      expect(cashflow?.month).toBe('2026-12');
      const cal = await bridge.reports.getCalendar?.('2026-12');
      expect(Array.isArray(cal)).toBe(true);
      const pairing = await bridge.auth.createPairingCode?.('123456');
      expect(await bridge.auth.verifyPairingCode?.(pairing?.qrText ?? '', '123456')).toBe(true);
    } finally {
      await conn.close();
    }
  });
});
