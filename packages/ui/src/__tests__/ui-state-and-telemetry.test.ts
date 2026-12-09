import { describe, expect, it } from 'vitest';
import {
  TALLYO_TOKENS,
  budgetLevel,
  getChartColors,
  getPalette,
  sanitizeErrorForReporting,
  sanitizeTelemetryPayload,
  useSyncStore,
  useUiStore,
} from '../index.js';

describe('@tallyo/ui shared tokens, stores, and privacy telemetry', () => {
  it('provides light/dark Mocha/Latte tokens and Zustand UI/sync stores', () => {
    expect(TALLYO_TOKENS.light.primary).toBe('#8f6b1f');
    expect(TALLYO_TOKENS.dark.bg).toBe('#1a120e');
    expect(getPalette('mocha').accent).toBe('#d4af6a');
    expect(getPalette('latte').bgBase).toBe('#fbf6ee');
    expect(getChartColors('mocha')).toHaveLength(8);
    expect(budgetLevel(500, 1000)).toBe('ok');
    expect(budgetLevel(850, 1000)).toBe('warn');
    expect(budgetLevel(1100, 1000)).toBe('over');

    useUiStore.getState().setSelectedMonth('2026-11');
    useUiStore.getState().setFontScale(1.15);
    expect(useUiStore.getState().selectedMonth).toBe('2026-11');
    expect(useUiStore.getState().fontScale).toBe(1.15);

    useSyncStore.getState().setSnapshot({
      status: 'synced',
      lastSyncAt: 1765000000000,
      pendingCount: 0,
      conflictsResolved: 0,
      consecutiveFailures: 0,
      nextRetryAt: null,
      lastError: null,
    });
    expect(useSyncStore.getState().status).toBe('synced');
  });

  it('strips sensitive merchant, amount, token, and PII fields from telemetry', () => {
    const cleaned = sanitizeTelemetryPayload({
      merchant: 'Swiggy',
      amountMinor: -45000,
      token: 'secret-bearer-token',
      nested: {
        note: 'Paid to Rahul Sharma',
        detail: 'Failed syncing ₹1,200.00 for user@okicici',
      },
    }) as Record<string, unknown>;

    expect(cleaned.merchant).toBe('[REDACTED]');
    expect(cleaned.amountMinor).toBe('[REDACTED]');
    expect(cleaned.token).toBe('[REDACTED]');
    const nested = cleaned.nested as Record<string, string>;
    expect(nested.note).toBe('[REDACTED]');
    expect(nested.detail).not.toContain('1,200');
    expect(nested.detail).not.toContain('user@okicici');

    const safeErr = sanitizeErrorForReporting(
      new Error('Sync failed for rahul@gmail.com card 4532123456789012 ₹500'),
    );
    expect(safeErr.message).not.toContain('rahul@gmail.com');
    expect(safeErr.message).not.toContain('4532123456789012');
    expect(safeErr.message).not.toContain('500');
  });
});
