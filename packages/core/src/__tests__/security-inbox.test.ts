import { describe, expect, it } from 'vitest';
import {
  formatRecoveryKeyFromHex,
  getBackupHealth,
  hashSecretWithSalt,
  isPassphraseValidFormat,
  normalizeRecoveryKeyInput,
  parseAppLockConfigJson,
  serializeAppLockConfigJson,
  verifySecretHash,
} from '../security.js';
import {
  enqueueInboxItems,
  parseReviewInboxJson,
  removeInboxItem,
  serializeReviewInboxJson,
  updateInboxItem,
} from '../inbox.js';

describe('app lock, recovery key, and backup health (F-18, F-19, SEC-4)', () => {
  it('verifies salted SHA-256 secrets and recovery key formatting', async () => {
    expect(isPassphraseValidFormat('short')).toBe(false);
    expect(isPassphraseValidFormat('strong-pass-1')).toBe(true);

    const hash = await hashSecretWithSalt('strong-pass-1', 'salt-1');
    expect(await verifySecretHash('strong-pass-1', 'salt-1', hash)).toBe(true);
    expect(await verifySecretHash('wrong-pass', 'salt-1', hash)).toBe(false);

    const formatted = formatRecoveryKeyFromHex('abcdef0123456789abcdef0123456789');
    expect(formatted).toBe('ABCD-EF01-2345-6789-ABCD-EF01-2345-6789');
    expect(normalizeRecoveryKeyInput('abcd ef01-2345-6789-abcd-ef01-2345-6789')).toBe(
      'ABCDEF0123456789ABCDEF0123456789',
    );
  });

  it('round-trips AppLockConfig and computes backup age health badge', () => {
    expect(parseAppLockConfigJson(undefined).enabled).toBe(false);
    const json = serializeAppLockConfigJson({
      enabled: true,
      passphraseSalt: 's1',
      passphraseHash: 'h1',
      recoveryKeySalt: 'rs1',
      recoveryKeyHash: 'rh1',
      idleTimeoutMinutes: 5,
    });
    expect(parseAppLockConfigJson(json)).toMatchObject({
      enabled: true,
      idleTimeoutMinutes: 5,
    });

    const now = 1765000000000;
    expect(getBackupHealth(undefined, now).status).toBe('missing');
    expect(getBackupHealth(String(now - 2 * 86_400_000), now)).toMatchObject({
      status: 'good',
      ageDays: 2,
    });
    expect(getBackupHealth(String(now - 10 * 86_400_000), now)).toMatchObject({
      status: 'stale',
      ageDays: 10,
    });
  });
});

describe('review inbox queue (F-01)', () => {
  it('enqueues deduplicated drafts, supports editing, and removes processed items', () => {
    const first = enqueueInboxItems(
      [],
      [
        {
          id: 'inb-1',
          source: 'sms',
          createdAt: 1000,
          type: 'expense',
          amountMinor: 45000,
          merchant: 'Swiggy',
          occurredOn: '2026-12-09',
          accountId: 'acc-1',
          categoryId: 'cat-food',
          accountHint: 'XX1234',
          note: null,
          confidence: 0.9,
        },
        {
          id: 'inb-dup',
          source: 'sms',
          createdAt: 1001,
          type: 'expense',
          amountMinor: 45000,
          merchant: 'swiggy',
          occurredOn: '2026-12-09',
          accountId: 'acc-1',
          categoryId: 'cat-food',
          accountHint: 'XX1234',
          note: null,
          confidence: 0.9,
        },
      ],
    );
    expect(first).toHaveLength(1);

    const edited = updateInboxItem(first, 'inb-1', {
      merchant: 'Swiggy Instamart',
      amountMinor: 48000,
    });
    expect(edited[0]?.merchant).toBe('Swiggy Instamart');

    const roundTrip = parseReviewInboxJson(serializeReviewInboxJson(edited));
    expect(roundTrip).toHaveLength(1);
    expect(removeInboxItem(roundTrip, 'inb-1')).toEqual([]);
  });
});
