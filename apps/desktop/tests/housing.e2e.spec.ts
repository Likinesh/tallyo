import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { startLocalBridgeServer } from '../src/main/local-http-bridge.js';

test('Housing Manager keeps suggested billing unconfirmed and honors due-date settings', async ({
  page,
}) => {
  const dir = mkdtempSync(join(tmpdir(), 'tallyo-housing-e2e-'));
  const bridge = await startLocalBridgeServer({ vaultPath: join(dir, 'housing.e2e.vault') });
  const viteServer = await createServer({
    configFile: join(process.cwd(), 'vite.config.ts'),
    server: { port: 0 },
  });
  await viteServer.listen();

  try {
    const baseUrl = viteServer.resolvedUrls?.local?.[0] ?? 'http://localhost:5173/';
    await page.goto(
      `${baseUrl}?rpcPort=${bridge.port}&rpcCapability=${encodeURIComponent(bridge.capability)}`,
    );
    await page.getByRole('button', { name: /Continue as guest/ }).click();
    await expect(page.getByTestId('nav-dashboard')).toBeEnabled();
    await page.getByTestId('nav-budgets').click();
    await page.getByRole('button', { name: 'Housing', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'No housing agreements yet' })).toBeVisible();

    await page.getByRole('button', { name: 'Add suggested Gurugram and Noida profiles' }).click();
    await expect(page.getByText(/Gurugram billing is pending confirmation/)).toBeVisible();
    await expect(
      page.getByText(/Suggested convention — review the agreement and save to confirm/),
    ).toBeVisible();

    await page.getByRole('button', { name: /Noida Boys PG/ }).click();
    await expect(page.getByText(/Not configured: bill generation is blocked/)).toBeVisible();
    await page.getByRole('button', { name: 'Bills & payments' }).click();
    await expect(page.getByRole('button', { name: 'New draft' })).toBeDisabled();

    await page.getByRole('button', { name: /Gurugram 1RK/ }).click();
    await page.getByRole('button', { name: 'Overview', exact: true }).click();
    await page.getByLabel(/Due after invoice \(days\)/).fill('14');
    await page.getByRole('button', { name: 'Confirm convention' }).click();
    await expect(page.getByText(/Billing convention updated/)).toBeVisible();
    await expect(page.getByText('Due date', { exact: true })).toBeVisible();
    await expect(page.getByText('Not set', { exact: true })).toHaveCount(0);

    // Verify edit and remove flows in Housing & Financial Calendar
    await page.getByLabel('Rent billing month').fill('2026-12');
    await page.getByRole('button', { name: 'Create draft' }).click();
    await expect(page.getByText(/Draft for 2026-12 created/)).toBeVisible();

    await page.getByRole('button', { name: 'Calendar', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Financial Calendar/ })).toBeVisible();
    await expect(page.getByText('Gurugram 1RK invoice issued')).toBeVisible();
    await page.getByRole('button', { name: 'Edit Gurugram 1RK invoice issued' }).click();
    await page.getByLabel('Edit bill due date').fill('2026-12-10');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Housing bill dates updated.')).toBeVisible();
    await page.getByRole('button', { name: 'Remove Gurugram 1RK invoice issued' }).click();
    await expect(page.getByText('Gurugram 1RK invoice issued', { exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Housing', exact: true }).click();
    await page.getByRole('button', { name: 'Edit property' }).click();
    await page.getByLabel('Property name').fill('Gurugram 1RK Updated');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('button', { name: /Gurugram 1RK Updated/ })).toBeVisible();
    await page.getByRole('button', { name: 'Remove property' }).click();
    await page.getByRole('button', { name: 'Confirm remove' }).click();
    await expect(page.getByRole('button', { name: /Gurugram 1RK Updated/ })).toHaveCount(0);

    await page.getByRole('button', { name: 'Forecast & Cashflow', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Cashflow Analysis/ })).toBeVisible();
    await page.getByTestId('nav-settings').click();
    await page.getByRole('button', { name: 'Sync, Devices & Backup', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Document & Receipt Vault/ })).toBeVisible();
  } finally {
    await viteServer.close();
    await bridge.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
