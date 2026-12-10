import { afterEach, describe, expect, it, vi } from 'vitest';
import { DailyBackupScheduler } from '../main/daily-backup-scheduler.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('DailyBackupScheduler', () => {
  it('backs up immediately and repeats daily with the session passphrase', async () => {
    vi.useFakeTimers();
    const createBackup = vi.fn(async () => undefined);
    const scheduler = new DailyBackupScheduler(createBackup, vi.fn(), 1000);

    scheduler.start('session-passphrase');
    expect(scheduler.isActive()).toBe(true);
    await vi.waitFor(() => expect(createBackup).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(1000);

    expect(createBackup).toHaveBeenNthCalledWith(2, 'session-passphrase');
    scheduler.stop();
    expect(scheduler.isActive()).toBe(false);
  });

  it('stops future backups and clears the session passphrase', async () => {
    vi.useFakeTimers();
    const createBackup = vi.fn(async () => undefined);
    const scheduler = new DailyBackupScheduler(createBackup, vi.fn(), 1000);

    scheduler.start('session-passphrase');
    await vi.waitFor(() => expect(createBackup).toHaveBeenCalledTimes(1));
    scheduler.stop();
    await vi.advanceTimersByTimeAsync(3000);

    expect(createBackup).toHaveBeenCalledTimes(1);
    expect(scheduler.isActive()).toBe(false);
  });

  it('rejects short passphrases without scheduling a backup', () => {
    const createBackup = vi.fn(async () => undefined);
    const scheduler = new DailyBackupScheduler(createBackup, vi.fn(), 1000);

    expect(() => scheduler.start('short')).toThrow(/at least 6 characters/);
    expect(createBackup).not.toHaveBeenCalled();
    scheduler.stop();
  });

  it('does not overlap exports when a scheduled backup is still running', async () => {
    vi.useFakeTimers();
    let finishBackup: (() => void) | undefined;
    const createBackup = vi.fn(() => new Promise<void>((resolve) => (finishBackup = resolve)));
    const scheduler = new DailyBackupScheduler(createBackup, vi.fn(), 1000);

    scheduler.start('session-passphrase');
    await vi.waitFor(() => expect(createBackup).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(2000);
    expect(createBackup).toHaveBeenCalledTimes(1);
    finishBackup?.();
    scheduler.stop();
  });
});
