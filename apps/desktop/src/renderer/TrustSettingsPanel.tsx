import { useEffect, useState } from 'react';
import {
  formatRecoveryKeyFromHex,
  getBackupHealth,
  hashSecretWithSalt,
  isPassphraseValidFormat,
  parseAppLockConfigJson,
  serializeAppLockConfigJson,
} from '@tallyo/core';
import { useTallyoBridge, useSyncStatus } from '@tallyo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';

interface TrustSettingsPanelProps {
  settings: Readonly<Record<string, string>>;
  signedIn: boolean;
  currentDeviceId: string;
  backupPayload: string;
  backupPassphrase: string;
  onLockNow: () => void;
  onRefreshSignIn: () => void;
  onStatus: (msg: string) => void;
  onError: (err: unknown) => void;
}

function randomHex16(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Trust Settings panel for Scheduled Backups, App Lock, Devices, Animations, and Sync Diagnostics (F-18..F-21). */
export function TrustSettingsPanel({
  settings,
  signedIn,
  currentDeviceId,
  backupPayload,
  backupPassphrase,
  onLockNow,
  onRefreshSignIn,
  onStatus,
  onError,
}: TrustSettingsPanelProps) {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();
  const syncStatus = useSyncStatus();

  const [lockPassInput, setLockPassInput] = useState('');
  const [generatedRecoveryKey, setGeneratedRecoveryKey] = useState<string | null>(null);
  const [backupSchedulePassphrase, setBackupSchedulePassphrase] = useState('');
  const [renameDrafts, setRenameDrafts] = useState<Record<string, string>>({});
  const [diagnosticsText, setDiagnosticsText] = useState<string | null>(null);
  const [pairingCodeInput, setPairingCodeInput] = useState('482910');
  const [pairingQrText, setPairingQrText] = useState<string | null>(null);
  const [pairingVerifiedMsg, setPairingVerifiedMsg] = useState<string | null>(null);

  const devicesQuery = useQuery({
    queryKey: ['devices', signedIn],
    queryFn: () => bridge.auth.listDevices(),
    enabled: signedIn,
  });

  const lockConfig = parseAppLockConfigJson(settings.app_lock_config);
  const animationsEnabled = settings.animations_enabled !== 'false';
  const backupHealth = getBackupHealth(settings.last_backup_exported_at, Date.now());
  const scheduledDir = settings.scheduled_backup_dir;
  const scheduleBackupForSession = bridge.backup.scheduleForSession;
  const [backupScheduleActive, setBackupScheduleActive] = useState(false);

  useEffect(() => {
    let active = true;
    void bridge.backup
      .scheduleStatus?.()
      .then((scheduled) => {
        if (active) setBackupScheduleActive(scheduled);
      })
      .catch(onError);
    return () => {
      active = false;
    };
  }, [bridge.backup, onError]);

  async function handleEnableAppLock() {
    if (!isPassphraseValidFormat(lockPassInput)) {
      onStatus('App Lock passphrase must be at least 6 characters.');
      return;
    }
    try {
      const passSalt = randomHex16();
      const recSalt = randomHex16();
      const rawRecHex = randomHex16();
      const formattedRecovery = formatRecoveryKeyFromHex(rawRecHex);
      const next = {
        enabled: true,
        passphraseSalt: passSalt,
        passphraseHash: await hashSecretWithSalt(lockPassInput, passSalt),
        recoveryKeySalt: recSalt,
        recoveryKeyHash: await hashSecretWithSalt(rawRecHex.toUpperCase(), recSalt),
        idleTimeoutMinutes: lockConfig.idleTimeoutMinutes,
      };
      await bridge.settings.set('app_lock_config', serializeAppLockConfigJson(next));
      await qc.invalidateQueries({ queryKey: ['settings'] });
      setLockPassInput('');
      setGeneratedRecoveryKey(formattedRecovery);
      onStatus('App Lock enabled. Save the one-time Recovery Key shown below.');
    } catch (err) {
      onError(err);
    }
  }

  return (
    <div className="space-y-4">
      <div
        className="card flex items-center justify-between gap-3"
        aria-label="Local Notifications"
      >
        <div>
          <h3 className="font-semibold text-ink">Local Notifications</h3>
          <p className="text-xs text-ink-muted">Generic reminders; no amounts or merchant names.</p>
        </div>
        <input
          type="checkbox"
          aria-label="Enable local notifications"
          checked={settings.local_notifications_enabled === 'true'}
          onChange={async (event) => {
            await bridge.settings.set(
              'local_notifications_enabled',
              event.target.checked ? 'true' : 'false',
            );
            await qc.invalidateQueries({ queryKey: ['settings'] });
          }}
        />
      </div>

      <div className="card space-y-3" aria-label="Backup Health and Scheduled Backups">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-ink">Backup Health &amp; Test Restore</h3>
          <span className={`pill ${backupHealth.status === 'good' ? 'pill-gold' : 'pill-amber'}`}>
            {backupHealth.label}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => {
              if (!backupPayload.trim() || !backupPassphrase) {
                onStatus('Export or paste an encrypted backup payload and passphrase first.');
                return;
              }
              try {
                const res = await bridge.backup.verifyBase64(backupPayload, backupPassphrase);
                onStatus(
                  `Test restore verified: ${res.accounts} accounts, ${res.transactions} transactions, ${res.categories} categories.`,
                );
              } catch (err) {
                onError(err);
              }
            }}
            className="btn btn-secondary text-xs text-accent-text"
          >
            Test Restore (Verify Only)
          </button>
          {bridge.backup.pickScheduledFolder ? (
            <button
              type="button"
              onClick={async () => {
                try {
                  const folder = await bridge.backup.pickScheduledFolder?.();
                  if (folder) {
                    await qc.invalidateQueries({ queryKey: ['settings'] });
                    onStatus(`Scheduled backup folder set to ${folder}.`);
                  }
                } catch (err) {
                  onError(err);
                }
              }}
              className="btn btn-secondary text-xs"
            >
              Choose Backup Folder
            </button>
          ) : null}
          {bridge.backup.runScheduledNow && scheduledDir ? (
            <button
              type="button"
              onClick={async () => {
                if (!backupPassphrase || backupPassphrase.length < 6) {
                  onStatus('Enter your backup passphrase above before running backup.');
                  return;
                }
                try {
                  const res = await bridge.backup.runScheduledNow?.(backupPassphrase);
                  if (res) {
                    await qc.invalidateQueries({ queryKey: ['settings'] });
                    onStatus(`Saved scheduled backup (kept newest 7, pruned ${res.prunedCount}).`);
                  }
                } catch (err) {
                  onError(err);
                }
              }}
              className="btn btn-primary text-xs"
            >
              Run Scheduled Backup Now
            </button>
          ) : null}
          {scheduleBackupForSession && scheduledDir ? (
            <div className="flex flex-wrap gap-2">
              <input
                type="password"
                aria-label="Daily backup passphrase"
                placeholder="Passphrase to resume daily backups"
                value={backupSchedulePassphrase}
                onChange={(event) => setBackupSchedulePassphrase(event.target.value)}
                className="input w-auto text-xs"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    await scheduleBackupForSession(backupSchedulePassphrase);
                    setBackupSchedulePassphrase('');
                    setBackupScheduleActive(true);
                    onStatus('Daily encrypted backups resumed for this session.');
                  } catch (err) {
                    onError(err);
                  }
                }}
                disabled={backupSchedulePassphrase.length < 6}
                className="btn btn-secondary text-xs"
              >
                Resume Daily Backups
              </button>
            </div>
          ) : null}
          {scheduleBackupForSession ? (
            <button
              type="button"
              onClick={async () => {
                try {
                  await scheduleBackupForSession(null);
                  setBackupScheduleActive(false);
                  onStatus('Daily backups paused and the session passphrase cleared.');
                } catch (err) {
                  onError(err);
                }
              }}
              className="btn btn-secondary text-xs"
            >
              Pause Daily Backups
            </button>
          ) : null}
        </div>
        {scheduledDir ? (
          <div className="text-xs text-ink-muted">
            Folder: {scheduledDir}. Daily backups are {backupScheduleActive ? 'active' : 'paused'}{' '}
            for this session. After restart, enter the passphrase again to resume; it stays in
            memory only and is cleared when Tallyo closes.
          </div>
        ) : null}
      </div>

      <div className="card space-y-3" aria-label="App Lock Security">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-ink">App Lock &amp; Appearance Motion</h3>
            <p className="text-xs text-ink-muted">
              Locks on launch, idle timeout, or OS lock/sleep. Animations can be disabled anytime.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs text-ink-2">
            <input
              type="checkbox"
              aria-label="Enable UI animations"
              checked={animationsEnabled}
              onChange={async (e) => {
                await bridge.settings.set(
                  'animations_enabled',
                  e.target.checked ? 'true' : 'false',
                );
                await qc.invalidateQueries({ queryKey: ['settings'] });
              }}
            />
            Animations
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            aria-label="Set App Lock passphrase"
            placeholder="New lock passphrase (min 6 chars)"
            value={lockPassInput}
            onChange={(e) => setLockPassInput(e.target.value)}
            className="input w-auto text-xs"
          />
          <button type="button" onClick={handleEnableAppLock} className="btn btn-primary text-xs">
            {lockConfig.enabled ? 'Update Passphrase' : 'Enable App Lock'}
          </button>
          {lockConfig.enabled ? (
            <>
              <button
                type="button"
                onClick={onLockNow}
                className="btn btn-secondary text-xs text-accent-text"
              >
                Lock Now
              </button>
              <button
                type="button"
                onClick={async () => {
                  await bridge.settings.set(
                    'app_lock_config',
                    serializeAppLockConfigJson({ ...lockConfig, enabled: false }),
                  );
                  await qc.invalidateQueries({ queryKey: ['settings'] });
                  setGeneratedRecoveryKey(null);
                  onStatus('App Lock disabled.');
                }}
                className="text-xs text-danger hover:underline"
              >
                Disable Lock
              </button>
            </>
          ) : null}
        </div>

        {generatedRecoveryKey ? (
          <div className="rounded-lg border border-warn bg-raised p-3 text-xs">
            <div className="font-semibold text-warn-text">
              One-Time Recovery Key (Save Offline Now):
            </div>
            <div className="mt-1 select-all font-mono font-bold text-ink">
              {generatedRecoveryKey}
            </div>
          </div>
        ) : null}
      </div>

      <div className="card space-y-3" aria-label="Devices and Sync Health">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-ink">Devices &amp; Sync Health</h3>
          <button
            type="button"
            onClick={() => {
              const snap = syncStatus.data;
              setDiagnosticsText(
                JSON.stringify(
                  {
                    status: snap?.status ?? 'offline',
                    pendingChanges: snap?.pendingCount ?? 0,
                    conflictsResolved: snap?.conflictsResolved ?? 0,
                    lastSyncedAt: snap?.lastSyncAt ?? null,
                    deviceId: currentDeviceId,
                  },
                  null,
                  2,
                ),
              );
            }}
            className="btn btn-secondary text-xs"
          >
            Export Redacted Diagnostics
          </button>
        </div>

        <div className="text-xs text-ink-muted" aria-label="Sync health summary">
          Status: {syncStatus.data?.status ?? 'offline'} · Pending changes:{' '}
          {syncStatus.data?.pendingCount ?? 0} · Conflicts resolved:{' '}
          {syncStatus.data?.conflictsResolved ?? 0} · Last sync:{' '}
          {syncStatus.data?.lastSyncAt
            ? new Date(syncStatus.data.lastSyncAt).toLocaleString()
            : 'Never'}
        </div>

        <label className="flex items-center gap-2 text-xs text-ink">
          <input
            type="checkbox"
            checked={settings.auto_sync_enabled !== 'false'}
            onChange={async (e) => {
              await bridge.settings.set('auto_sync_enabled', e.target.checked ? 'true' : 'false');
              await qc.invalidateQueries({ queryKey: ['settings'] });
              onStatus(
                e.target.checked
                  ? 'Automatic background sync enabled (every 25s & after edits).'
                  : 'Automatic background sync paused.',
              );
            }}
          />
          Auto-sync in background (on launch, focus, edits, and every 25s)
        </label>

        <div className="rounded-lg border border-line-subtle bg-raised p-3 text-xs text-ink-2">
          <strong>Local Encrypted Vault:</strong> Ledger SQLite data stays encrypted on this machine
          via OS keychain sealing; enable periodic backups above before upgrading OS hardware.
        </div>

        {(syncStatus.data?.conflictWarnings?.length ?? 0) > 0 ? (
          <div
            className="rounded-lg border border-warn bg-raised p-3 text-xs space-y-2"
            role="alert"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-warn-text">
                {syncStatus.data?.conflictWarnings?.length} Sync Conflict(s) Flagged for Review
              </strong>
              <button
                type="button"
                onClick={async () => {
                  await bridge.sync.dismissConflictWarnings?.();
                  await qc.invalidateQueries({ queryKey: ['sync-status'] });
                  onStatus('Conflict warnings acknowledged.');
                }}
                className="btn btn-secondary text-xs"
              >
                Acknowledge
              </button>
            </div>
            {(syncStatus.data?.conflictWarnings ?? []).slice(0, 5).map((cw, idx) => (
              <div key={idx} className="text-ink-muted">
                {cw.table} ({cw.rowId}) · field `{cw.field}` · {cw.resolution}
              </div>
            ))}
          </div>
        ) : null}

        <div className="rounded-lg border border-line-subtle bg-raised p-3 space-y-2">
          <div className="text-xs font-semibold text-ink">
            One-Time Device Pairing (Zero Passphrase Exposure)
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={pairingCodeInput}
              onChange={(e) => setPairingCodeInput(e.target.value)}
              placeholder="6-digit pairing OTP"
              className="input w-40 py-1 text-xs"
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await bridge.auth.createPairingCode?.(pairingCodeInput);
                  if (res) {
                    setPairingQrText(res.qrText);
                    setPairingVerifiedMsg(null);
                    onStatus('Generated time-limited pairing payload.');
                  }
                } catch (err) {
                  onError(err);
                }
              }}
              className="btn btn-secondary text-xs"
            >
              Generate Pairing URI
            </button>
            {pairingQrText ? (
              <button
                type="button"
                onClick={async () => {
                  const ok = await bridge.auth.verifyPairingCode?.(pairingQrText, pairingCodeInput);
                  setPairingVerifiedMsg(
                    ok ? 'Pairing code verified & active.' : 'Invalid or expired code.',
                  );
                }}
                className="btn btn-secondary text-xs"
              >
                Verify Code
              </button>
            ) : null}
          </div>
          {pairingQrText ? (
            <pre className="overflow-x-auto rounded border border-line-subtle bg-surface p-2 font-mono text-[11px] text-ink-2">
              {pairingQrText}
            </pre>
          ) : null}
          {pairingVerifiedMsg ? (
            <div className="text-xs text-positive">{pairingVerifiedMsg}</div>
          ) : null}
        </div>

        {diagnosticsText ? (
          <pre className="rounded border border-line-subtle bg-raised p-2 font-mono text-xs text-ink-2">
            {diagnosticsText}
          </pre>
        ) : null}

        {signedIn ? (
          <div className="space-y-2">
            {(devicesQuery.data ?? []).map((dev) => (
              <div
                key={dev.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-subtle bg-raised px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-ink">{dev.name}</span>{' '}
                  <span className="text-ink-muted">
                    ({dev.platform}) {dev.id === currentDeviceId ? '· This device' : ''}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="New name"
                    value={renameDrafts[dev.id] ?? ''}
                    onChange={(e) =>
                      setRenameDrafts((prev) => ({ ...prev, [dev.id]: e.target.value }))
                    }
                    className="input w-28 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const nextName = (renameDrafts[dev.id] ?? '').trim();
                      if (!nextName) return;
                      try {
                        await bridge.auth.renameDevice(dev.id, nextName);
                        await qc.invalidateQueries({ queryKey: ['devices'] });
                        onStatus(`Renamed device to "${nextName}".`);
                      } catch (err) {
                        onError(err);
                      }
                    }}
                    className="text-accent-text hover:underline"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await bridge.auth.revokeDevice(dev.id);
                        await qc.invalidateQueries({ queryKey: ['devices'] });
                        onStatus('Device revoked.');
                      } catch (err) {
                        onError(err);
                      }
                    }}
                    className="text-danger hover:underline"
                  >
                    Revoke
                  </button>
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={async () => {
                try {
                  await bridge.auth.signOutEverywhere();
                  await qc.invalidateQueries();
                  onStatus('Signed out across all devices.');
                } catch (err) {
                  onError(err);
                }
              }}
              className="btn btn-secondary text-xs text-danger"
            >
              Sign Out Everywhere
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-muted">
              Sign in above to view active devices or revoke sessions remotely.
            </p>
            <button
              type="button"
              onClick={onRefreshSignIn}
              className="btn btn-secondary text-xs text-accent-text"
            >
              Refresh Sign In
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
