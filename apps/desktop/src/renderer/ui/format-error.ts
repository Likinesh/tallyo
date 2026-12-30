/**
 * Strip Electron IPC wrapper prefixes and translate raw network/runtime errors
 * into crisp, user-facing messages across the entire Tallyo desktop renderer.
 */
export function formatUiError(err: unknown, fallback = 'Operation failed.'): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : fallback;

  let cleaned = raw
    .replace(/^Error invoking remote method '[^']+':\s*(?:[A-Za-z]*Error:\s*)?/i, '')
    .replace(/^(?:Error|TypeError):\s*/i, '')
    .trim();

  if (!cleaned) return fallback;

  if (/fetch failed|failed to fetch|networkerror|econnrefused|enotfound|etimedout|eai_again/i.test(cleaned)) {
    return 'Cannot reach the Tallyo server. Check your internet connection and try again.';
  }
  if (/^sign in failed \(401\)\.?$/i.test(cleaned)) {
    return 'Invalid email or password.';
  }
  if (/^sign up failed \(403\)\.?$/i.test(cleaned)) {
    return 'Sign-up is invite-only for authorized emails.';
  }
  if (/\(50[0-4]\)\.?$/.test(cleaned)) {
    return 'The Tallyo server is temporarily unavailable. Please try again in a moment.';
  }
  if (/failed to fetch devices \(401\)/i.test(cleaned)) {
    return 'Your session expired. Please sign in again.';
  }

  return cleaned;
}
