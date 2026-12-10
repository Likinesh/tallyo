export const DAILY_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

export class DailyBackupScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private passphrase: string | null = null;
  private running = false;

  constructor(
    private readonly createBackup: (passphrase: string) => Promise<void>,
    private readonly onError: (error: unknown) => void,
    private readonly intervalMs = DAILY_BACKUP_INTERVAL_MS,
  ) {}

  start(passphrase: string): void {
    this.stop();
    if (passphrase.length < 6) throw new Error('Backup passphrase must be at least 6 characters.');
    this.passphrase = passphrase;
    void this.runBackup();
    this.timer = setInterval(() => void this.runBackup(), this.intervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.passphrase = null;
  }

  isActive(): boolean {
    return this.passphrase !== null;
  }

  private async runBackup(): Promise<void> {
    const passphrase = this.passphrase;
    if (!passphrase || this.running) return;
    this.running = true;
    try {
      await this.createBackup(passphrase);
    } catch (error) {
      this.onError(error);
    } finally {
      this.running = false;
    }
  }
}
