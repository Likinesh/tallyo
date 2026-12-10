/** Duration of a guest session in milliseconds. */
export const GUEST_SESSION_DURATION_MS = 48 * 60 * 60 * 1000;

/** Return the expiry timestamp for a guest session started at `startedAt`. */
export function guestSessionExpiresAt(startedAt: number): number {
  return startedAt + GUEST_SESSION_DURATION_MS;
}

/** Return whether a guest session has expired at the supplied timestamp. */
export function isGuestSessionExpired(expiresAt: number, now: number): boolean {
  return now >= expiresAt;
}
