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
    await page.goto(
      `${baseUrl}?rpcPort=${bridge.port}&rpcCapability=${encodeURIComponent(bridge.capability)}`,
    );

    // First-run access gate: choose the explicitly local-only guest path.
    await page.getByRole('button', { name: /Continue as guest/ }).click();

    // Verify offline badge and initial dashboard load
    await expect(page.getByTestId('sync-status-badge')).toHaveText('Offline Ready');

    // 1. Create account
    await page.getByTestId('nav-settings').click();
    await page.getByRole('button', { name: 'Accounts & Categories', exact: true }).click();
    await page.getByPlaceholder('Account name (e.g. HDFC Savings)').fill('E2E Bank');
    await page.getByPlaceholder('Opening balance (INR)').fill('10000');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page.getByText('E2E Bank')).toBeVisible();

    // 2. Add transaction via Quick Add modal (with NL parser + E-04 date preset chips!)
    await page.getByTestId('quick-add-btn').click();
    const todayVal = await page.getByLabel('Date', { exact: true }).inputValue();
    await page.getByRole('button', { name: 'Yesterday', exact: true }).click();
    await expect(page.getByLabel('Date', { exact: true })).not.toHaveValue(todayVal);
    await page.getByRole('button', { name: 'Today', exact: true }).click();
    await expect(page.getByLabel('Date', { exact: true })).toHaveValue(todayVal);
    await page
      .getByPlaceholder('NL entry e.g. "spent 450 on Swiggy yesterday"')
      .fill('spent 450 on Swiggy today');
    await page.getByRole('button', { name: 'Parse' }).click();
    await expect(page.getByLabel('Merchant', { exact: true })).toHaveValue('Swiggy');
    await page.getByTestId('save-tx-btn').click();

    // 3. View in Transactions, Edit amount, then Delete
    await page.getByTestId('nav-transactions').click();
    await expect(page.getByText('Swiggy')).toBeVisible();

    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.getByLabel('Amount', { exact: true }).fill('450+150');
    await expect(page.getByText('= ₹600.00')).toBeVisible();
    await page.getByTestId('save-tx-btn').click();
    await expect(page.getByText('-₹600.00')).toBeVisible();

    await page.getByRole('button', { name: 'Delete' }).first().click();
    await expect(page.getByText('Swiggy')).toHaveCount(0);

    // 4. Create second account and record a linked transfer
    await page.getByTestId('nav-settings').click();
    await page.getByRole('button', { name: 'Accounts & Categories', exact: true }).click();
    await page.getByPlaceholder('Account name (e.g. HDFC Savings)').fill('E2E Wallet');
    await page.getByPlaceholder('Opening balance (INR)').fill('500');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page.getByText('E2E Wallet')).toBeVisible();

    await page.getByTestId('quick-add-btn').click();
    await page.getByLabel('Transaction Type').selectOption('transfer');
    await page.getByLabel('Amount', { exact: true }).fill('1500');
    await page.getByLabel('Note', { exact: true }).fill('Wallet topup');
    await page.getByTestId('save-tx-btn').click();

    await page.getByTestId('nav-settings').click();
    await expect(page.getByText('₹8,500.00')).toBeVisible();
    await expect(page.getByText('₹2,000.00')).toBeVisible();

    // 4b. Edit an existing account
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.getByLabel('Edit account name').fill('E2E Bank Primary');
    await page.getByRole('button', { name: 'Save Account' }).click();
    await expect(page.getByText('E2E Bank Primary')).toBeVisible();

    // 4c. Create a sub-category under a main category via Settings -> Accounts & Categories & modal
    await page.getByPlaceholder('New category name').fill('Dining Out');
    await page.getByRole('button', { name: 'Add Category' }).click();
    await expect(page.locator('span').filter({ hasText: 'Dining Out (expense)' })).toBeVisible();

    await page.getByLabel('Parent Category').selectOption({ label: 'Under: Dining Out' });
    await page.getByPlaceholder('New sub-category name').fill('Street Food');
    await page.getByRole('button', { name: 'Add Sub-category' }).click();
    await expect(page.getByText('↳ Street Food', { exact: true })).toBeVisible();

    await page.getByTestId('quick-add-btn').click();
    // Verify Primary -> Sub-category flow and inline category search
    await page
      .getByLabel('Primary category', { exact: true })
      .selectOption({ label: 'Dining Out' });
    await page.getByLabel('Sub-category', { exact: true }).selectOption({ label: 'Street Food' });
    await expect(page.getByLabel('Category', { exact: true })).toContainText(
      'Dining Out → Street Food',
    );
    await page.getByLabel('Search category', { exact: true }).fill('Fuel');
    await page.getByRole('button', { name: /Transportation → Fuel/ }).click();
    await expect(page.getByLabel('Category', { exact: true })).toContainText(
      'Transportation → Fuel',
    );
    await page.getByRole('button', { name: '+ New Sub-category under Main Category' }).click();
    await page
      .getByLabel('Main category for new sub-category')
      .selectOption({ label: 'Dining Out' });
    await page.getByLabel('New sub-category name').fill('Midnight Snacks');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByLabel('Category', { exact: true })).toContainText('Midnight Snacks');
    await page.getByRole('button', { name: 'Close' }).click();

    // Verify deleting a custom sub-category works cleanly in Settings -> Accounts & Categories
    const midnightRow = page.locator('li', { hasText: '↳ Midnight Snacks' });
    await midnightRow.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('↳ Midnight Snacks', { exact: true })).toHaveCount(0);

    // 5. Encrypted backup export & restore in Settings -> Sync, Devices & Backup
    await page.getByTestId('nav-settings').click();
    await page.getByRole('button', { name: 'Sync, Devices & Backup', exact: true }).click();
    await page.getByLabel('Backup passphrase').fill('e2e-strong-pass');
    await page.getByRole('button', { name: 'Export Encrypted Backup' }).click();
    await expect(page.getByLabel('Encrypted backup payload')).not.toHaveValue('');

    // Delete the transfer, then restore backup and verify transfer returns
    await page.getByTestId('nav-transactions').click();
    await page.getByRole('button', { name: 'Delete' }).first().click();
    await expect(page.getByText('Wallet topup')).toHaveCount(0);

    await page.getByTestId('nav-settings').click();
    await page.getByRole('button', { name: 'Sync, Devices & Backup', exact: true }).click();
    await page.getByRole('button', { name: 'Restore Backup' }).click();
    await page.getByTestId('nav-transactions').click();
    await expect(page.getByText('Wallet topup')).toHaveCount(2);

    // 6. Smart defaults (E-04): last-used account is remembered on next Quick Add
    await page.getByTestId('quick-add-btn').click();
    const walletOptionValue = await page
      .getByLabel('Account', { exact: true })
      .locator('option', { hasText: 'E2E Wallet' })
      .getAttribute('value');
    expect(walletOptionValue).toBeTruthy();
    await page.getByLabel('Account', { exact: true }).selectOption(walletOptionValue ?? '');
    await page.getByLabel('Amount', { exact: true }).fill('25');
    await page.getByLabel('Merchant', { exact: true }).fill('Chai Point');
    await page.getByTestId('save-tx-btn').click();
    await expect(page.getByText('Chai Point')).toBeVisible();

    await page.getByTestId('quick-add-btn').click();
    await expect(page.getByLabel('Account', { exact: true })).toHaveValue(walletOptionValue ?? '');

    // 7. Repeat Last & Pin as Template (E-02)
    await page.getByRole('button', { name: 'Repeat Last' }).click();
    await expect(page.getByLabel('Merchant', { exact: true })).toHaveValue('Chai Point');
    await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('25');
    await page.getByRole('button', { name: 'Pin as Template' }).click();
    await expect(
      page.getByRole('button', { name: 'Chai Point ₹25.00', exact: true }),
    ).toBeVisible();

    // 8. Autocomplete merchant with last category & amount (E-05)
    await page.getByLabel('Merchant', { exact: true }).fill('Ch');
    await page.getByLabel('Amount', { exact: true }).fill('');
    await page
      .getByRole('listbox', { name: 'Merchant suggestions' })
      .getByRole('button', { name: /Chai Point/i })
      .click();
    await expect(page.getByLabel('Merchant', { exact: true })).toHaveValue('Chai Point');
    await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('25');
    await page.getByRole('button', { name: 'Close' }).click();

    // 9. Merchant Rules Manager (E-06)
    await page.getByTestId('nav-settings').click();
    await page.getByRole('button', { name: 'Accounts & Categories', exact: true }).click();
    await page.getByLabel('Rule merchant pattern').fill('chai point');
    await page.getByRole('button', { name: 'Add Rule' }).click();
    await page.getByLabel('Test merchant input').fill('CHAI POINT BENGALURU');
    await page.getByRole('button', { name: 'Test Match' }).click();
    await expect(page.getByText(/Matched:/i)).toBeVisible();
    await page.getByRole('button', { name: 'Apply to Past' }).first().click();

    // 10. CSV Import Preview + Undo Import (E-12) & Trash Restore + Activity (E-08) & Saved Views (E-07)
    await page.getByTestId('nav-transactions').click();
    const csvSample = [
      'occurred_on,account,category,amount_minor_or_decimal,currency,merchant,note',
      '2026-12-08,E2E Wallet,Food,-250.00,INR,Import Cafe,E2E batch',
    ].join('\n');
    await page.getByPlaceholder('Paste CSV content here...').fill(csvSample);
    await page.getByRole('button', { name: 'Preview Import' }).click();
    await expect(page.getByText('Preview: 1 rows · 1 new · 0 duplicates')).toBeVisible();
    await page.getByRole('button', { name: 'Import CSV' }).click();
    await expect(page.getByText('Import Cafe', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Undo Import' }).first().click();
    await expect(page.getByText('Import Cafe', { exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: /^Trash \(/ }).click();
    await expect(page.getByText('Import Cafe', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Restore' }).first().click();
    await page.getByRole('button', { name: 'Activity (30d)' }).click();
    await expect(page.getByText('Activity Log (Last 30 Days)')).toBeVisible();
    await page.getByRole('button', { name: 'Ledger' }).click();
    await page.getByRole('button', { name: 'Over ₹2,000' }).click();
    await page.getByRole('button', { name: 'All', exact: true }).click();

    // 11. Keyboard Cheat Sheet (?) & Command Palette (Ctrl+K) (E-10) + Checklist (E-09)
    await page.keyboard.press('?');
    await expect(
      page.getByRole('dialog', { name: 'Keyboard Shortcuts Cheat Sheet' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByTestId('nav-dashboard').click();
    await expect(page.getByText(/Getting Started Checklist/)).toBeVisible();

    // 12. Review Inbox + On-device SMS Alert Parser (F-01, F-02)
    await page.getByTestId('nav-transactions').click();
    await page.getByRole('button', { name: /^Inbox/ }).click();
    await page
      .getByLabel('Bank or UPI alert message')
      .fill('Rs. 180 debited from A/c XX4321 on 2026-12-08 to VPA metro@paytm (UPI Ref 999888).');
    await page.getByRole('button', { name: 'Extract Draft' }).click();
    await expect(page.getByText(/metro/i).first()).toBeVisible();
    await page.getByRole('button', { name: 'Approve', exact: true }).first().click();

    // 13. Insights: Weekly Digest, Month Close & Ask Tallyo Search (F-09, F-10, F-11)
    await page.getByTestId('nav-insights').click();
    await expect(page.getByLabel('Weekly Digest')).toBeVisible();
    await expect(page.getByLabel('Month Close Ritual')).toBeVisible();
    await page.getByLabel('Ask Tallyo search query').fill('last 30 days');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByText(/Tool: filterTransactions/i)).toBeVisible();

    // 13b. Dismiss a false-positive duplicate charge alert as valid
    await page.getByTestId('quick-add-btn').click();
    await page.getByLabel('Amount', { exact: true }).fill('10');
    await page.getByLabel('Merchant', { exact: true }).fill('Office Journey');
    await page.getByTestId('save-tx-btn').click();
    await page.getByTestId('quick-add-btn').click();
    await page.getByLabel('Amount', { exact: true }).fill('10');
    await page.getByLabel('Merchant', { exact: true }).fill('Office Journey');
    await page.getByTestId('save-tx-btn').click();

    await page.getByRole('button', { name: 'Subscriptions & Alerts', exact: true }).click();
    await expect(page.getByText('Possible Duplicate Charges')).toBeVisible();
    await page.getByRole('button', { name: 'Dismiss (Correct)' }).first().click();
    await expect(page.getByText('Possible Duplicate Charges')).toHaveCount(0);

    // 14. Budget edit & delete, Goal edit & delete, Backup Test Restore (F-18) & App Lock (F-19)
    await page.getByTestId('nav-budgets').click();
    await page.getByPlaceholder('Monthly limit (INR)').fill('5000');
    await page.getByRole('button', { name: 'Save Budget' }).click();
    await expect(page.getByText('/ ₹5,000.00')).toBeVisible();
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.getByLabel(/Edit .* budget limit/).fill('7500');
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect(page.getByText('/ ₹7,500.00')).toBeVisible();
    await page.getByRole('button', { name: 'Delete' }).first().click();
    await expect(page.getByText('/ ₹7,500.00')).toHaveCount(0);

    await page.getByRole('button', { name: 'Goals & Net Worth', exact: true }).click();
    await page.getByPlaceholder('Goal name').fill('Emergency Fund');
    await page.getByPlaceholder('Target amount (INR)').fill('50000');
    await page.getByRole('button', { name: 'Add Goal' }).click();
    await expect(page.getByText('Emergency Fund')).toBeVisible();
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await page.getByLabel('Edit Emergency Fund name').fill('Rainy Day Fund');
    await page.getByRole('button', { name: 'Save Goal' }).click();
    await expect(page.getByText('Rainy Day Fund', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Delete' }).first().click();
    await expect(page.getByText('Rainy Day Fund', { exact: true })).toHaveCount(0);

    await page.getByTestId('nav-settings').click();
    await page.getByRole('button', { name: 'Sync, Devices & Backup', exact: true }).click();
    await page.getByLabel('Backup passphrase').fill('e2e-strong-pass');
    await page.getByRole('button', { name: 'Test Restore (Verify Only)' }).click();
    await expect(page.getByRole('status')).toContainText(/Test restore verified/i);

    await page.getByLabel('Set App Lock passphrase').fill('vault-pass-123');
    await page.getByRole('button', { name: 'Enable App Lock' }).click();
    await expect(page.getByText('One-Time Recovery Key (Save Offline Now):')).toBeVisible();
    await page.getByRole('button', { name: 'Lock Now' }).click();
    await expect(page.getByRole('dialog', { name: 'App Lock Screen' })).toBeVisible();

    await page.getByLabel('Unlock passphrase').fill('vault-pass-123');
    await page.getByRole('button', { name: 'Unlock', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'App Lock Screen' })).toBeHidden({
      timeout: 1000,
    });
    await expect(page.getByTestId('nav-dashboard')).toBeEnabled({ timeout: 1000 });
  } finally {
    await viteServer.close();
    await bridge.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
