import { describe, expect, it } from 'vitest';
import {
  GUEST_SESSION_DURATION_MS,
  guestSessionExpiresAt,
  isGuestSessionExpired,
} from '../guest-session.js';

describe('guest sessions', () => {
  it('expires exactly 48 hours after it starts', () => {
    const startedAt = 1_700_000_000_000;
    expect(guestSessionExpiresAt(startedAt)).toBe(startedAt + GUEST_SESSION_DURATION_MS);
    expect(
      isGuestSessionExpired(
        guestSessionExpiresAt(startedAt),
        startedAt + GUEST_SESSION_DURATION_MS - 1,
      ),
    ).toBe(false);
    expect(
      isGuestSessionExpired(
        guestSessionExpiresAt(startedAt),
        startedAt + GUEST_SESSION_DURATION_MS,
      ),
    ).toBe(true);
  });
});
