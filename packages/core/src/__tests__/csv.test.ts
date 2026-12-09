import { describe, expect, it } from 'vitest';
import {
  CSV_PRESETS,
  deduplicateImportRows,
  exportTransactionsToCsv,
  parseCsvRows,
  previewCsvImportRows,
  mapCsvRowsToTransactions,
  type Transaction,
} from '../index.js';

const NOW = 1765000000000;
const DEVICE = '0192f0c4-0000-7000-8000-000000000001';

describe('csv import and export', () => {
  it('round-trips Tallyo CSV export and import identically', () => {
    const original: Transaction[] = [
      {
        id: 'tx-1',
        accountId: 'acc-hdfc',
        categoryId: 'cat-food',
        amountMinor: -45050,
        currency: 'INR',
        occurredOn: '2026-12-05',
        merchant: 'Swiggy',
        note: 'Dinner, with "friends"',
        transferGroupId: null,
        recurringRuleId: null,
        source: 'manual',
        aiCategoryConfidence: null,
        updatedAt: NOW,
        deletedAt: null,
        deviceId: DEVICE,
        version: 1,
      },
      {
        id: 'tx-2',
        accountId: 'acc-hdfc',
        categoryId: 'cat-salary',
        amountMinor: 8500000,
        currency: 'INR',
        occurredOn: '2026-12-01',
        merchant: 'Employer',
        note: null,
        transferGroupId: null,
        recurringRuleId: null,
        source: 'manual',
        aiCategoryConfidence: null,
        updatedAt: NOW,
        deletedAt: null,
        deviceId: DEVICE,
        version: 1,
      },
    ];

    const csv = exportTransactionsToCsv(original, {
      accountNamesById: { 'acc-hdfc': 'HDFC Savings' },
      categoryNamesById: { 'cat-food': 'Food and Dining', 'cat-salary': 'Salary' },
    });

    const parsed = parseCsvRows(csv);
    const mapped = mapCsvRowsToTransactions(parsed, CSV_PRESETS.tallyo, {
      defaultAccountId: 'acc-hdfc',
      accountIdsByName: { 'HDFC Savings': 'acc-hdfc' },
      categoryIdsByName: { 'Food and Dining': 'cat-food', Salary: 'cat-salary' },
    });

    expect(mapped).toHaveLength(2);
    expect(mapped[0]?.amountMinor).toBe(-45050);
    expect(mapped[0]?.occurredOn).toBe('2026-12-05');
    expect(mapped[0]?.merchant).toBe('Swiggy');
    expect(mapped[0]?.note).toBe('Dinner, with "friends"');
    expect(mapped[0]?.accountId).toBe('acc-hdfc');
    expect(mapped[0]?.categoryId).toBe('cat-food');
    expect(mapped[1]?.amountMinor).toBe(8500000);
  });

  it('parses Indian bank and UPI presets (HDFC, ICICI, SBI, GPay/PhonePe)', () => {
    const hdfcCsv = [
      'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance',
      '05/12/2026,UPI-SWIGGY-123456,REF1,05/12/2026,450.50,,50000.00',
      '01/12/2026,NEFT SALARY,REF2,01/12/2026,,85000.00,50450.50',
    ].join('\n');

    const mappedHdfc = mapCsvRowsToTransactions(parseCsvRows(hdfcCsv), CSV_PRESETS.hdfc, {
      defaultAccountId: 'acc-hdfc',
    });
    expect(mappedHdfc[0]?.occurredOn).toBe('2026-12-05');
    expect(mappedHdfc[0]?.amountMinor).toBe(-45050);
    expect(mappedHdfc[1]?.amountMinor).toBe(8500000);

    const gpayCsv = [
      'Date,Description,Type,Amount,Status',
      '2026-12-06,Zomato Order,DEBIT,₹299.00,SUCCESS',
      '2026-12-04,Refund from Amazon,CREDIT,"₹1,200.00",SUCCESS',
    ].join('\n');
    const mappedGpay = mapCsvRowsToTransactions(parseCsvRows(gpayCsv), CSV_PRESETS.upi, {
      defaultAccountId: 'acc-upi',
    });
    expect(mappedGpay[0]?.amountMinor).toBe(-29900);
    expect(mappedGpay[1]?.amountMinor).toBe(120000);

    const iciciCsv = [
      'Transaction Date,Transaction Remarks,Withdrawal Amount (INR ),Deposit Amount (INR )',
      '05/12/2026,UPI/UBER,320.00,',
      '04/12/2026,IMPS/CLIENT,,15000.00',
    ].join('\n');
    const mappedIcici = mapCsvRowsToTransactions(parseCsvRows(iciciCsv), CSV_PRESETS.icici, {
      defaultAccountId: 'acc-icici',
    });
    expect(mappedIcici[0]?.amountMinor).toBe(-32000);
    expect(mappedIcici[1]?.amountMinor).toBe(1500000);

    const sbiCsv = [
      'Txn Date,Description,Ref No./Cheque No.,Debit,Credit',
      '05-12-2026,POS/DMART,REF99,1850.00,',
    ].join('\n');
    const mappedSbi = mapCsvRowsToTransactions(parseCsvRows(sbiCsv), CSV_PRESETS.sbi, {
      defaultAccountId: 'acc-sbi',
    });
    expect(mappedSbi[0]?.occurredOn).toBe('2026-12-05');
    expect(mappedSbi[0]?.amountMinor).toBe(-185000);
  });

  it('handles zero or dash placeholders in bank debit/credit columns and custom mappings', () => {
    const hdfcWithZeros = [
      'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance',
      '05/12/2026,NEFT BONUS,REF10,05/12/2026,0.00,15000.00,65000.00',
      '06/12/2026,ATM WITHDRAWAL,REF11,06/12/2026,2000.00,-,63000.00',
    ].join('\n');

    const mapped = mapCsvRowsToTransactions(parseCsvRows(hdfcWithZeros), CSV_PRESETS.hdfc, {
      defaultAccountId: 'acc-hdfc',
    });
    expect(mapped).toHaveLength(2);
    expect(mapped[0]?.amountMinor).toBe(1500000);
    expect(mapped[1]?.amountMinor).toBe(-200000);

    const customCsv = [
      'TxnDay,Particulars,DebitAmt,CreditAmt',
      '12/06/2026,Blue Tokai,350.00,',
    ].join('\n');
    const customMapped = mapCsvRowsToTransactions(
      parseCsvRows(customCsv),
      {
        name: 'Custom Bank',
        dateColumn: 'TxnDay',
        dateFormat: 'MM/DD/YYYY',
        debitColumn: 'DebitAmt',
        creditColumn: 'CreditAmt',
        merchantColumn: 'Particulars',
      },
      { defaultAccountId: 'acc-1' },
    );
    expect(customMapped[0]?.occurredOn).toBe('2026-12-06');
    expect(customMapped[0]?.amountMinor).toBe(-35000);
    expect(customMapped[0]?.merchant).toBe('Blue Tokai');
  });

  it('deduplicates imported rows on (accountId, occurredOn, amountMinor, merchant)', () => {
    const existing: Pick<Transaction, 'accountId' | 'occurredOn' | 'amountMinor' | 'merchant'>[] = [
      { accountId: 'acc-1', occurredOn: '2026-12-05', amountMinor: -45050, merchant: 'Swiggy' },
    ];
    const candidates = [
      {
        accountId: 'acc-1',
        categoryId: null,
        amountMinor: -45050,
        currency: 'INR',
        occurredOn: '2026-12-05',
        merchant: 'Swiggy',
        note: null,
      },
      {
        accountId: 'acc-1',
        categoryId: null,
        amountMinor: -45050,
        currency: 'INR',
        occurredOn: '2026-12-05',
        merchant: 'Swiggy',
        note: 'duplicate within batch',
      },
      {
        accountId: 'acc-1',
        categoryId: null,
        amountMinor: -30000,
        currency: 'INR',
        occurredOn: '2026-12-05',
        merchant: 'Zomato',
        note: null,
      },
    ];

    const deduped = deduplicateImportRows(candidates, existing);
    expect(deduped.unique).toHaveLength(1);
    expect(deduped.unique[0]?.merchant).toBe('Zomato');
    expect(deduped.duplicatesCount).toBe(2);

    const preview = previewCsvImportRows(candidates, existing);
    expect(preview.totalRows).toBe(3);
    expect(preview.newCount).toBe(1);
    expect(preview.duplicatesCount).toBe(2);
    expect(preview.sampleRows.map((r) => r.isDuplicate)).toEqual([true, true, false]);
  });
});
