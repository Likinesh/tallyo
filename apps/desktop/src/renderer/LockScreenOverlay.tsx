import { useState, type FormEvent } from 'react';
import { normalizeRecoveryKeyInput, verifySecretHash, type AppLockConfig } from '@tallyo/core';

interface LockScreenOverlayProps {
  locked: boolean;
  unlockAnimating: boolean;
  config: AppLockConfig;
  onUnlocked: () => void | Promise<void>;
  onSkipUnlockAnimation: () => void;
}

/** Full-window Mocha/Latte App Lock overlay + Gold-Leaf unlock transition (F-19, SEC-4, NEXT_PHASE §2). */
export function LockScreenOverlay({
  locked,
  unlockAnimating,
  config,
  onUnlocked,
  onSkipUnlockAnimation,
}: LockScreenOverlayProps) {
  const [passphrase, setPassphrase] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!locked && !unlockAnimating) {
    return null;
  }

  if (!locked && unlockAnimating) {
    return (
      <div
        role="presentation"
        onClick={onSkipUnlockAnimation}
        onKeyDown={onSkipUnlockAnimation}
        className="pointer-events-none fixed inset-0 z-50"
      >
        <div className="gold-leaf-line h-1 w-full" />
      </div>
    );
  }

  async function handleUnlockSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const ok = useRecovery
        ? await verifySecretHash(
            normalizeRecoveryKeyInput(recoveryInput),
            config.recoveryKeySalt,
            config.recoveryKeyHash,
          )
        : await verifySecretHash(passphrase, config.passphraseSalt, config.passphraseHash);

      if (!ok) {
        setError(useRecovery ? 'Invalid recovery key.' : 'Incorrect passphrase.');
        return;
      }
      setPassphrase('');
      setRecoveryInput('');
      await onUnlocked();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="App Lock Screen"
      className="fixed inset-0 z-50 flex items-center justify-center bg-base p-4 text-ink"
    >
      <form
        onSubmit={handleUnlockSubmit}
        className="w-full max-w-sm space-y-4 rounded-2xl border border-line bg-surface p-6 shadow-pop"
      >
        <div>
          <h2 className="font-display text-xl font-semibold text-accent-text">Tallyo Locked</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Enter your {useRecovery ? 'one-time recovery key' : 'passphrase'} to unlock your ledger.
          </p>
        </div>

        {useRecovery ? (
          <input
            type="text"
            autoFocus
            aria-label="Recovery key"
            placeholder="XXXX-XXXX-XXXX-XXXX..."
            value={recoveryInput}
            onChange={(e) => setRecoveryInput(e.target.value)}
            className="input font-mono text-xs"
          />
        ) : (
          <input
            type="password"
            autoFocus
            aria-label="Unlock passphrase"
            placeholder="Passphrase"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            className="input"
          />
        )}

        {error ? (
          <p role="alert" className="text-xs font-medium text-danger">
            {error}
          </p>
        ) : null}

        <button type="submit" disabled={busy} className="btn btn-primary w-full">
          {busy ? 'Unlocking...' : 'Unlock'}
        </button>

        <button
          type="button"
          onClick={() => {
            setUseRecovery((p) => !p);
            setError(null);
          }}
          className="w-full text-center text-xs text-accent-text hover:underline"
        >
          {useRecovery ? 'Use passphrase instead' : 'Forgot passphrase? Use Recovery Key'}
        </button>
      </form>
    </div>
  );
}
