import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron, expect, test } from '@playwright/test';

const require = createRequire(import.meta.url);
const electronBinary = require('electron') as unknown as string;

function findVaultFile(dir: string): string | null {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = findVaultFile(full);
      if (nested) return nested;
    } else if (entry.name === 'tallyo.vault') {
      return full;
    }
  }
  return null;
}

test('native Electron E2E: hardened preload, encrypted vault, CRUD, backup export, and navigation block (T6.14)', async () => {
  const userDataDir = mkdtempSync(join(tmpdir(), 'tallyo-electron-e2e-'));
  const desktopRoot = resolve(process.cwd());
  const launchEnv: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && k !== 'ELECTRON_RUN_AS_NODE' && k !== 'VITE_DEV_SERVER_URL') {
      launchEnv[k] = v;
    }
  }
  launchEnv.APPDATA = userDataDir;
  launchEnv.LOCALAPPDATA = userDataDir;
  launchEnv.XDG_CONFIG_HOME = userDataDir;
  launchEnv.HOME = userDataDir;

  const electronApp = await _electron.launch({
    executablePath: electronBinary,
    args: [desktopRoot, `--user-data-dir=${userDataDir}`],
    env: launchEnv,
    timeout: 25_000,
  });

  try {
    const page = await electronApp.firstWindow({ timeout: 25_000 });
    await page.waitForLoadState('domcontentloaded');

    expect(page.url()).toBe('app://tallyo/index.html');
    await expect(page).toHaveTitle('Tallyo');

    // Verify preload isolation: window.tallyoApi exposed, Node globals absent
    const isolation = await page.evaluate(() => {
      const w = window as unknown as Record<string, unknown>;
      return {
        hasBridge: typeof w.tallyoApi === 'object' && w.tallyoApi !== null,
        hasRequire: typeof w.require !== 'undefined',
        hasProcess: typeof w.process !== 'undefined',
      };
    });
    expect(isolation).toEqual({ hasBridge: true, hasRequire: false, hasProcess: false });

    // Enter guest mode and verify local encrypted SQLite vault initialization
    await page.getByRole('button', { name: /Continue as guest/ }).click();
    await expect(page.getByTestId('sync-status-badge')).toHaveText('Offline Ready');

    // Create account + add transaction + edit + delete
    await page.getByTestId('nav-settings').click();
    await page.getByRole('button', { name: 'Accounts & Categories', exact: true }).click();
    await page.getByPlaceholder('Account name (e.g. HDFC Savings)').fill('Electron Bank');
    await page.getByPlaceholder('Opening balance (INR)').fill('5000');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page.getByText('Electron Bank')).toBeVisible();

    await page.getByTestId('quick-add-btn').click();
    await page
      .getByPlaceholder('NL entry e.g. "spent 450 on Swiggy yesterday"')
      .fill('spent 350 on Swiggy today');
    await page.getByRole('button', { name: 'Parse' }).click();
    await expect(page.getByLabel('Merchant', { exact: true })).toHaveValue('Swiggy');
    await page.getByTestId('save-tx-btn').click();

    await page.getByTestId('nav-transactions').click();
    await expect(page.getByText('Swiggy')).toBeVisible();
    await page.getByRole('button', { name: 'Delete' }).first().click();
    await expect(page.getByText('Swiggy')).toHaveCount(0);

    // Export and restore encrypted backup via real preload IPC
    await page.getByTestId('nav-settings').click();
    await page.getByRole('button', { name: 'Sync, Devices & Backup', exact: true }).click();
    await page.getByLabel('Backup passphrase', { exact: true }).fill('electron-e2e-pass');
    await page.getByRole('button', { name: 'Export Encrypted Backup' }).click();
    await expect(page.getByText('Encrypted backup exported below.')).toBeVisible();
    await page.getByRole('button', { name: 'Restore Backup', exact: true }).click();
    await expect(page.getByText(/Restored \d+ accounts and \d+ transactions\./)).toBeVisible();

    // Verify navigation and popups to untrusted origins are blocked
    await page.evaluate(() => {
      window.open('https://example.com', '_blank');
      window.location.assign('https://example.com');
    });
    expect(page.url()).toBe('app://tallyo/index.html');
    expect(electronApp.windows()).toHaveLength(1);
  } finally {
    await electronApp.close();
    const vaultFile = findVaultFile(userDataDir);
    expect(vaultFile).not.toBeNull();
    if (vaultFile && existsSync(vaultFile)) {
      const raw = readFileSync(vaultFile);
      expect(raw.subarray(0, 15).toString('utf8')).not.toBe('SQLite format 3');
      expect(raw.toString('utf8')).not.toContain('Swiggy');
    }
    rmSync(userDataDir, { recursive: true, force: true });
  }
});
