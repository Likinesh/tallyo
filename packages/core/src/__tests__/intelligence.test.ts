import { describe, expect, it } from 'vitest';
import {
  addDismissedAnomalyKey,
  buildDuplicateAlertKey,
  buildUnusualAlertKey,
  calculateGoalProgress,
  calculateMonthForecast,
  calculateNetWorthTimeline,
  detectAnomaliesAndSubscriptions,
  filterDismissedAnomalies,
  parseDismissedAnomaliesJson,
  parseSubscriptionPlansJson,
  serializeDismissedAnomaliesJson,
  upsertSubscriptionPlan,
  type Account,
  type Goal,
  type RecurringRule,
  type Transaction,
} from '../index.js';

const NOW = 1765000000000;
const DEVICE = '0192f0c4-0000-7000-8000-000000000001';

function tx(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'tx',
    accountId: 'acc-bank',
    categoryId: 'cat-food',
    amountMinor: -20000,
    currency: 'INR',
    occurredOn: '2026-12-01',
    merchant: 'Swiggy',
    note: null,
    transferGroupId: null,
    recurringRuleId: null,
    source: 'manual',
    aiCategoryConfidence: null,
    updatedAt: NOW,
    deletedAt: null,
    deviceId: DEVICE,
    version: 1,
    ...overrides,
  };
}

describe('Phase 4 intelligence (FR-15, FR-16, FR-18)', () => {
  it('stores editable subscription renewal notes by normalized merchant', () => {
    const parsed = parseSubscriptionPlansJson(
      JSON.stringify([{ merchant: 'Netflix', renewalOn: '2027-01-05', note: 'Family plan' }]),
    );
    const updated = upsertSubscriptionPlan(parsed, {
      merchant: 'NETFLIX',
      renewalOn: '2027-02-05',
      note: 'Renew after payday',
    });
    expect(updated).toHaveLength(1);
    expect(updated[0]?.renewalOn).toBe('2027-02-05');
    expect(updated[0]?.note).toBe('Renew after payday');
    expect(parseSubscriptionPlansJson('{broken')).toEqual([]);
  });

  it('computes safe-to-spend and month-end balance range excluding 95th percentile outliers', () => {
    const accounts: Account[] = [
      {
        id: 'acc-bank',
        name: 'HDFC',
        type: 'bank',
        currency: 'INR',
        openingBalanceMinor: 5000000, // 50,000 INR
        archived: false,
        updatedAt: NOW,
        deletedAt: null,
        deviceId: DEVICE,
        version: 1,
      },
    ];

    // Trailing 3 months (Sep, Oct, Nov 2026): steady ~500 INR/day spend + 1 huge outlier
    const history: Transaction[] = [];
    for (const m of ['2026-09', '2026-10', '2026-11']) {
      for (let d = 1; d <= 20; d++) {
        history.push(
          tx({
            id: `h-${m}-${d}`,
            occurredOn: `${m}-${String(d).padStart(2, '0')}`,
            amountMinor: -50000, // 500 INR
          }),
        );
      }
    }
    // One-off huge laptop purchase outlier in Oct
    history.push(tx({ id: 'outlier', occurredOn: '2026-10-15', amountMinor: -12000000 }));

    const rules: RecurringRule[] = [
      {
        id: 'r-rent',
        template: {
          accountId: 'acc-bank',
          categoryId: 'cat-rent',
          amountMinor: -1500000, // 15,000 INR due on Dec 10
          currency: 'INR',
          merchant: 'Landlord',
          note: null,
        },
        frequency: 'monthly',
        intervalN: 1,
        nextDueOn: '2026-12-10',
        endsOn: null,
        updatedAt: NOW,
        deletedAt: null,
        deviceId: DEVICE,
        version: 1,
      },
    ];

    const forecast = calculateMonthForecast({
      today: '2026-12-06',
      accounts,
      transactions: history,
      recurringRules: rules,
    });

    expect(forecast.upcomingRecurringNetMinor).toBe(-1500000);
    expect(forecast.daysRemainingInMonth).toBe(25);
    expect(forecast.projectedEndBalanceMinor).toBeLessThan(forecast.currentBalanceMinor);
    expect(forecast.projectedRangeMinor.low).toBeLessThanOrEqual(forecast.projectedEndBalanceMinor);
    expect(forecast.projectedRangeMinor.high).toBeGreaterThanOrEqual(
      forecast.projectedEndBalanceMinor,
    );
  });

  it('detects duplicate charges, unusual MAD outliers, and monthly subscriptions', () => {
    const txs: Transaction[] = [
      // Duplicate within 24 hours
      tx({ id: 'd1', occurredOn: '2026-12-05', amountMinor: -45000, merchant: 'Swiggy' }),
      tx({ id: 'd2', occurredOn: '2026-12-05', amountMinor: -45000, merchant: 'SWIGGY UPI' }),
      // Normal Swiggy orders + 1 huge anomaly
      tx({ id: 'n1', occurredOn: '2026-11-01', amountMinor: -40000, merchant: 'Swiggy' }),
      tx({ id: 'n2', occurredOn: '2026-11-10', amountMinor: -42000, merchant: 'Swiggy' }),
      tx({ id: 'n3', occurredOn: '2026-11-20', amountMinor: -45000, merchant: 'Swiggy' }),
      tx({ id: 'anom', occurredOn: '2026-12-06', amountMinor: -500000, merchant: 'Swiggy' }),
      // Monthly Netflix subscription (3 occurrences ~30 days apart)
      tx({ id: 'sub1', occurredOn: '2026-10-05', amountMinor: -64900, merchant: 'Netflix' }),
      tx({ id: 'sub2', occurredOn: '2026-11-05', amountMinor: -64900, merchant: 'Netflix' }),
      tx({ id: 'sub3', occurredOn: '2026-12-05', amountMinor: -64900, merchant: 'Netflix' }),
    ];

    const report = detectAnomaliesAndSubscriptions(txs);
    expect(report.duplicates.length).toBeGreaterThanOrEqual(1);
    expect(report.unusualAmounts.some((u) => u.transaction.id === 'anom')).toBe(true);
    const netflixSub = report.subscriptions.find((s) =>
      s.merchant.toLowerCase().includes('netflix'),
    );
    expect(netflixSub).toBeDefined();
    expect(netflixSub?.nextExpectedOn).toBe('2027-01-05');

    // Dismissing duplicate and unusual alerts keeps subscriptions intact and persists cleanly
    expect(buildDuplicateAlertKey('d2', 'd1')).toBe('dup:d1:d2');
    const dupKey = buildDuplicateAlertKey('d1', 'd2');
    const unusualKey = buildUnusualAlertKey('anom');
    let dismissed = addDismissedAnomalyKey([], dupKey);
    dismissed = addDismissedAnomalyKey(dismissed, unusualKey);
    dismissed = addDismissedAnomalyKey(dismissed, dupKey); // idempotent
    const roundTripped = parseDismissedAnomaliesJson(serializeDismissedAnomaliesJson(dismissed));
    expect(roundTripped).toEqual([dupKey, unusualKey]);

    const filtered = filterDismissedAnomalies(report, roundTripped);
    expect(filtered.duplicates).toHaveLength(0);
    expect(filtered.unusualAmounts.some((u) => u.transaction.id === 'anom')).toBe(false);
    expect(filtered.subscriptions).toHaveLength(report.subscriptions.length);
  });

  it('computes goal progress and net worth timeline across months', () => {
    const goal: Goal = {
      id: 'g1',
      name: 'Emergency Fund',
      targetMinor: 1000000,
      savedMinor: 400000,
      dueOn: '2027-06-06',
      updatedAt: NOW,
      deletedAt: null,
      deviceId: DEVICE,
      version: 1,
    };
    const gp = calculateGoalProgress(goal, '2026-12-06');
    expect(gp.percentComplete).toBe(40);
    expect(gp.remainingMinor).toBe(600000);
    expect(gp.requiredMonthlyMinor).toBe(100000);
    expect(gp.requiredDailyMinor).toBe(3297);

    const accounts: Account[] = [
      {
        id: 'acc-bank',
        name: 'HDFC',
        type: 'bank',
        currency: 'INR',
        openingBalanceMinor: 100000,
        archived: false,
        updatedAt: NOW,
        deletedAt: null,
        deviceId: DEVICE,
        version: 1,
      },
      {
        id: 'acc-loan',
        name: 'Car Loan',
        type: 'loan',
        currency: 'INR',
        openingBalanceMinor: 50000,
        archived: false,
        updatedAt: NOW,
        deletedAt: null,
        deviceId: DEVICE,
        version: 1,
      },
    ];
    const timeline = calculateNetWorthTimeline(
      accounts,
      [
        tx({ id: 't1', accountId: 'acc-bank', amountMinor: 50000, occurredOn: '2026-10-15' }),
        tx({ id: 't2', accountId: 'acc-bank', amountMinor: 30000, occurredOn: '2026-12-01' }),
      ],
      '2026-12',
      3,
    );

    expect(timeline).toEqual([
      { month: '2026-10', assetsMinor: 150000, liabilitiesMinor: 50000, netWorthMinor: 100000 },
      { month: '2026-11', assetsMinor: 150000, liabilitiesMinor: 50000, netWorthMinor: 100000 },
      { month: '2026-12', assetsMinor: 180000, liabilitiesMinor: 50000, netWorthMinor: 130000 },
    ]);
  });
});
