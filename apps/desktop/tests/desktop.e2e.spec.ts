import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { startLocalBridgeServer } from '../src/main/local-http-bridge.js';

test('desktop offline flow: create account, add, edit, and delete transaction (T1.8, T1.9)', async ({
  page,
}) => {
  const dir = mkdtempSync(join(tmpdir(), 'tallyo-e2e-'));
  const bridge = await startLocalBridgeServer({ vaultPath: join(dir, 'e2e.vault') });
  const viteServer = await createServer({
    configFile: join(process.cwd(), 'vite.config.ts'),
    server: { port: 0 },
  });
  await viteServer.listen();

  try {
    const resolvedUrls = viteServer.resolvedUrls?.local ?? [];
    const baseUrl = resolvedUrls[0] ?? 'http://localhost:5173/';
    await page.goto(`${baseUrl}?rpcPort=${bridge.port}`);

    // Verify offline badge and initial dashboard load
    await expect(page.getByTestId('sync-status-badge')).toHaveText('Offline Ready');

    // 1. Create account
    await page.getByTestId('nav-accounts').click();
    await page.getByPlaceholder('Account name (e.g. HDFC Savings)').fill('E2E Bank');
    await page.getByPlaceholder('Opening balance (INR)').fill('10000');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page.getByText('E2E Bank')).toBeVisible();

    // 2. Add transaction via Quick Add modal (with NL parser!)
    await page.getByTestId('quick-add-btn').click();
    await page
      .getByPlaceholder('NL entry e.g. "spent 450 on Swiggy yesterday"')
      .fill('spent 450 on Swiggy today');
    await page.getByRole('button', { name: 'Parse' }).click();
    await expect(page.getByLabel('Merchant')).toHaveValue('Swiggy');
    await page.getByTestId('save-tx-btn').click();

    // 3. View in Transactions, Edit amount, then Delete
    await page.getByTestId('nav-transactions').click();
    await expect(page.getByText('Swiggy')).toBeVisible();

    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.getByLabel('Amount', { exact: true }).fill('600');
    await page.getByTestId('save-tx-btn').click();
    await expect(page.getByText('-₹600.00')).toBeVisible();

    await page.getByRole('button', { name: 'Delete' }).first().click();
    await expect(page.getByText('Swiggy')).toHaveCount(0);

    // 4. Create second account and record a linked transfer
    await page.getByTestId('nav-accounts').click();
    await page.getByPlaceholder('Account name (e.g. HDFC Savings)').fill('E2E Wallet');
    await page.getByPlaceholder('Opening balance (INR)').fill('500');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page.getByText('E2E Wallet')).toBeVisible();

    await page.getByTestId('quick-add-btn').click();
    await page.getByLabel('Transaction Type').selectOption('transfer');
    await page.getByLabel('Amount', { exact: true }).fill('1500');
    await page.getByLabel('Note', { exact: true }).fill('Wallet topup');
    await page.getByTestId('save-tx-btn').click();

    await page.getByTestId('nav-accounts').click();
    await expect(page.getByText('₹8,500.00')).toBeVisible();
    await expect(page.getByText('₹2,000.00')).toBeVisible();

    // 5. Encrypted backup export & restore in Settings
    await page.getByTestId('nav-settings').click();
    await page.getByLabel('Backup passphrase').fill('e2e-strong-pass');
    await page.getByRole('button', { name: 'Export Encrypted Backup' }).click();
    await expect(page.getByLabel('Encrypted backup payload')).not.toHaveValue('');

    // Delete the transfer, then restore backup and verify transfer returns
    await page.getByTestId('nav-transactions').click();
    await page.getByRole('button', { name: 'Delete' }).first().click();
    await expect(page.getByText('Wallet topup')).toHaveCount(0);

    await page.getByTestId('nav-settings').click();
    await page.getByRole('button', { name: 'Restore Backup' }).click();
    await page.getByTestId('nav-transactions').click();
    await expect(page.getByText('Wallet topup')).toHaveCount(2);
  } finally {
    await viteServer.close();
    await bridge.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
