import { describe, expect, it } from 'vitest';
import {
  buildCashflowAnalysis,
  buildFinancialCalendar,
  createPairingPayload,
  verifyPairingPayloadCode,
} from '../command-screens.js';
import {
  LEGACY_CATEGORY_MAP,
  addDismissedHousingReconciliationId,
  buildHistoricalHousingReconciliationCandidates,
  buildHousingAgreementImportPresets,
  classifyLegacyTransactionCandidate,
  filterActiveHousingReconciliation,
  parseDismissedHousingReconciliationJson,
  serializeDismissedHousingReconciliationJson,
} from '../migration-rules.js';

describe('legacy migration rules & housing reconciliation presets', () => {
  it('classifies canonical subcategories, flags investments, and holds ambiguous rows for review', () => {
    const train = classifyLegacyTransactionCandidate({
      legacyCategoryName: 'Train',
      description: 'BZA - NDLS',
      amountMinor: -326_345,
    });
    expect(train.action).toBe('map_category');
    expect(train.targetCategoryId).toBe('0192f0c4-0000-7000-8000-000000000333');
    expect(train.confidence).toBe('high');

    const gold = classifyLegacyTransactionCandidate({
      legacyCategoryName: 'Savings',
      description: 'Phonepe gold',
      amountMinor: -20_000,
    });
    expect(gold.action).toBe('movement_investment');
    expect(gold.targetCategoryId).toBeNull();

    const pgSplit = classifyLegacyTransactionCandidate({
      legacyCategoryName: 'Noida PG',
      description: 'Noida Boys PG Rent + Deposit',
      amountMinor: -1_200_000,
    });
    expect(pgSplit.action).toBe('split_required');
    expect(pgSplit.needsReview).toBe(true);

    const extraUnclear = classifyLegacyTransactionCandidate({
      legacyCategoryName: 'Extra',
      description: 'Karol Bagh',
      amountMinor: -57_060,
    });
    expect(extraUnclear.action).toBe('review_required');
    expect(extraUnclear.needsReview).toBe(true);
    expect(Object.keys(LEGACY_CATEGORY_MAP).length).toBeGreaterThanOrEqual(20);
  });

  it('exposes Gurugram 1RK & Noida PG presets and 5 unposted historical reconciliation rows', () => {
    const presets = buildHousingAgreementImportPresets();
    expect(presets).toHaveLength(2);
    const ggn = presets.find((p) => p.key === 'HOUSING_GGN_1RK_2026');
    const noida = presets.find((p) => p.key === 'HOUSING_NOIDA_PG_2026');
    expect(ggn?.billingCycleMode).toBe('month_start_previous_utilities');
    expect(ggn?.billingCycleConfirmed).toBe(false);
    expect(noida?.billingCycleMode).toBe('unconfigured');
    expect(noida?.billingCycleConfirmed).toBe(false);

    const reconciliation = buildHistoricalHousingReconciliationCandidates();
    expect(reconciliation).toHaveLength(5);
    expect(reconciliation.every((r) => r.reviewStatus !== 'ALLOCATED')).toBe(true);
    expect(reconciliation[2]?.calculatedUtilityMinor).toBe(17_050);
    expect(reconciliation[2]?.recordedUtilityMinor).toBe(17_000);

    expect(parseDismissedHousingReconciliationJson(null)).toEqual([]);
    expect(parseDismissedHousingReconciliationJson('not-json')).toEqual([]);
    const dismissed = addDismissedHousingReconciliationId([], 'ggn-rec-2026-09-21');
    const deduped = addDismissedHousingReconciliationId(dismissed, 'ggn-rec-2026-09-21');
    expect(deduped).toEqual(['ggn-rec-2026-09-21']);
    const serialized = serializeDismissedHousingReconciliationJson(deduped);
    expect(parseDismissedHousingReconciliationJson(serialized)).toEqual(['ggn-rec-2026-09-21']);
    const remaining = filterActiveHousingReconciliation(reconciliation, deduped);
    expect(remaining).toHaveLength(4);
    expect(remaining.some((r) => r.id === 'ggn-rec-2026-09-21')).toBe(false);
  });
});

describe('command-center screen engines (Cashflow, Calendar, Device Pairing)', () => {
  it('computes cashflow excluding own-account transfers and investment contributions', () => {
    const categories = [
      {
        id: '0192f0c4-0000-7000-8000-000000000105',
        name: 'Housing',
        parentId: null,
        kind: 'expense' as const,
        icon: null,
        color: null,
        updatedAt: 1,
        deletedAt: null,
        deviceId: 'd',
        version: 1,
      },
      {
        id: '0192f0c4-0000-7000-8000-000000000301',
        name: 'Rent',
        parentId: '0192f0c4-0000-7000-8000-000000000105',
        kind: 'expense' as const,
        icon: null,
        color: null,
        updatedAt: 1,
        deletedAt: null,
        deviceId: 'd',
        version: 1,
      },
      {
        id: '0192f0c4-0000-7000-8000-000000000111',
        name: 'Entertainment',
        parentId: null,
        kind: 'expense' as const,
        icon: null,
        color: null,
        updatedAt: 1,
        deletedAt: null,
        deviceId: 'd',
        version: 1,
      },
    ];
    const accounts = [
      {
        id: 'bank-1',
        name: 'HDFC',
        type: 'bank' as const,
        currency: 'INR',
        openingBalanceMinor: 0,
        archived: false,
        updatedAt: 1,
        deletedAt: null,
        deviceId: 'd',
        version: 1,
      },
      {
        id: 'inv-1',
        name: 'Gold Vault',
        type: 'investment' as const,
        currency: 'INR',
        openingBalanceMinor: 0,
        archived: false,
        updatedAt: 1,
        deletedAt: null,
        deviceId: 'd',
        version: 1,
      },
    ];
    const transactions = [
      {
        id: 't1',
        accountId: 'bank-1',
        categoryId: null,
        amountMinor: 10_000_000,
        currency: 'INR',
        occurredOn: '2026-10-01',
        merchant: 'Salary',
        note: null,
        transferGroupId: null,
        recurringRuleId: null,
        source: 'manual' as const,
        aiCategoryConfidence: null,
        updatedAt: 1,
        deletedAt: null,
        deviceId: 'd',
        version: 1,
      },
      {
        id: 't2',
        accountId: 'bank-1',
        categoryId: '0192f0c4-0000-7000-8000-000000000301',
        amountMinor: -1_600_000,
        currency: 'INR',
        occurredOn: '2026-10-04',
        merchant: 'Rent',
        note: null,
        transferGroupId: null,
        recurringRuleId: null,
        source: 'manual' as const,
        aiCategoryConfidence: null,
        updatedAt: 1,
        deletedAt: null,
        deviceId: 'd',
        version: 1,
      },
      {
        id: 't3',
        accountId: 'bank-1',
        categoryId: '0192f0c4-0000-7000-8000-000000000111',
        amountMinor: -50_000,
        currency: 'INR',
        occurredOn: '2026-10-06',
        merchant: 'Cinema',
        note: null,
        transferGroupId: null,
        recurringRuleId: null,
        source: 'manual' as const,
        aiCategoryConfidence: null,
        updatedAt: 1,
        deletedAt: null,
        deviceId: 'd',
        version: 1,
      },
      // Transfer & investment should NOT inflate consumption outflow
      {
        id: 't4',
        accountId: 'bank-1',
        categoryId: null,
        amountMinor: -200_000,
        currency: 'INR',
        occurredOn: '2026-10-07',
        merchant: 'Transfer',
        note: null,
        transferGroupId: 'tr-1',
        recurringRuleId: null,
        source: 'manual' as const,
        aiCategoryConfidence: null,
        updatedAt: 1,
        deletedAt: null,
        deviceId: 'd',
        version: 1,
      },
      {
        id: 't5',
        accountId: 'inv-1',
        categoryId: null,
        amountMinor: -100_000,
        currency: 'INR',
        occurredOn: '2026-10-08',
        merchant: 'PhonePe Gold',
        note: null,
        transferGroupId: null,
        recurringRuleId: null,
        source: 'manual' as const,
        aiCategoryConfidence: null,
        updatedAt: 1,
        deletedAt: null,
        deviceId: 'd',
        version: 1,
      },
    ];

    const analysis = buildCashflowAnalysis({
      month: '2026-10',
      today: '2026-10-15',
      accounts,
      categories,
      transactions,
      recurringRules: [],
    });

    expect(analysis.actualIncomeMinor).toBe(10_000_000);
    expect(analysis.essentialOutflowMinor).toBe(1_600_000);
    expect(analysis.discretionaryOutflowMinor).toBe(50_000);
    expect(analysis.actualOutflowMinor).toBe(1_650_000);
    expect(analysis.excludedTransfersAndInvestmentsMinor).toBe(300_000);
  });

  it('builds financial calendar keeping invoice, service period, due date, and paid date distinct', () => {
    const events = buildFinancialCalendar({
      month: '2026-10',
      bills: [
        {
          id: 'b-1',
          propertyName: 'Gurugram 1RK',
          billingMonth: '2026-10',
          invoiceOn: '2026-10-01',
          dueOn: '2026-10-05',
          rentPeriodStart: '2026-10-01',
          rentPeriodEnd: '2026-10-31',
          utilityPeriodStart: '2026-09-01',
          utilityPeriodEnd: '2026-09-30',
          totalMinor: 1_617_050,
          paidMinor: 1_617_050,
          status: 'paid',
          paidOn: '2026-10-04',
        },
      ],
      recurringRules: [
        {
          id: 'r-1',
          template: {
            accountId: 'a',
            categoryId: null,
            amountMinor: -49_900,
            currency: 'INR',
            merchant: 'Fiber Internet',
            note: null,
          },
          frequency: 'monthly',
          intervalN: 1,
          nextDueOn: '2026-10-12',
          endsOn: null,
          updatedAt: 1,
          deletedAt: null,
          deviceId: 'd',
          version: 1,
        },
      ],
    });

    expect(events.some((e) => e.kind === 'housing_invoice' && e.date === '2026-10-01')).toBe(true);
    expect(events.some((e) => e.kind === 'housing_payment' && e.date === '2026-10-04')).toBe(true);
    expect(events.some((e) => e.kind === 'housing_due' && e.date === '2026-10-05')).toBe(true);
    expect(events.some((e) => e.kind === 'recurring' && e.date === '2026-10-12')).toBe(true);
  });

  it('creates authenticated one-time device pairing payloads without leaking raw secrets', async () => {
    const now = 1_765_500_000_000;
    const { payload, qrText } = await createPairingPayload({
      deviceId: '0192f0c4-0000-7000-8000-0000000000a1',
      deviceName: 'Pixel 9 Pro',
      oneTimeCode: '849201',
      wrappedKeyHint: 'wk_v1_aesgcm_9f8a',
      nowMs: now,
      ttlMinutes: 10,
    });

    expect(qrText).not.toContain('849201');
    expect(qrText).toContain('tallyo://pair?');
    expect(await verifyPairingPayloadCode(payload, '849201', now + 60_000)).toBe(true);
    expect(await verifyPairingPayloadCode(payload, '000000', now + 60_000)).toBe(false);
    expect(await verifyPairingPayloadCode(payload, '849201', now + 11 * 60_000)).toBe(false);
  });
});
