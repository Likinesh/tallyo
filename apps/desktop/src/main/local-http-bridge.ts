import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { resolve } from 'node:path';
import { z } from 'zod';
import { createMemoryKeychainProvider } from '@tallyo/db/node';
import { createDesktopBackendService, type DesktopBackendService } from './bridge-service.js';
import { assertBoundedIpcArguments } from '../shared/ipc.js';

const MAX_RPC_BODY_BYTES = 16_000_000;
const RpcPayloadSchema = z
  .object({
    method: z.string().trim().min(1).max(100),
    args: z.array(z.unknown()).max(12).default([]),
  })
  .strict();
const LoopbackOriginPattern = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;

/** Start a local loopback RPC server exposing DesktopBackendService for Playwright/browser testing. */
export async function startLocalBridgeServer(options: {
  vaultPath: string;
  port?: number;
}): Promise<{
  port: number;
  capability: string;
  service: DesktopBackendService;
  close: () => Promise<void>;
}> {
  if (!process.env.TALLYO_API_URL) {
    const envCandidates = [
      resolve(process.cwd(), '.env.local'),
      resolve(import.meta.dirname, '../../../../.env.local'),
    ];
    for (const candidate of envCandidates) {
      if (existsSync(candidate)) {
        process.loadEnvFile(candidate);
        break;
      }
    }
  }
  const keychain = createMemoryKeychainProvider();
  const service = await createDesktopBackendService({
    vaultPath: options.vaultPath,
    keychain,
    serverBaseUrl: process.env.TALLYO_API_URL,
  });
  const capability = randomBytes(32).toString('base64url');

  const dispatch = async (method: string, args: unknown[]): Promise<unknown> => {
    switch (method) {
      case 'accounts.listWithBalances':
        return service.accounts.listWithBalances(args[0] as boolean | undefined);
      case 'accounts.create':
        return service.accounts.create(args[0] as Parameters<typeof service.accounts.create>[0]);
      case 'accounts.update':
        return service.accounts.update(
          args[0] as string,
          args[1] as Parameters<typeof service.accounts.update>[1],
        );
      case 'accounts.softDelete':
        return service.accounts.softDelete(args[0] as string);
      case 'categories.list':
        return service.categories.list();
      case 'categories.create':
        return service.categories.create(
          args[0] as Parameters<typeof service.categories.create>[0],
        );
      case 'categories.softDelete':
        return service.categories.softDelete(args[0] as string, args[1] as string | undefined);
      case 'transactions.search':
        return service.transactions.search(
          args[0] as Parameters<typeof service.transactions.search>[0],
        );
      case 'transactions.create':
        return service.transactions.create(
          args[0] as Parameters<typeof service.transactions.create>[0],
        );
      case 'transactions.update':
        return service.transactions.update(
          args[0] as string,
          args[1] as Parameters<typeof service.transactions.update>[1],
        );
      case 'transactions.softDelete':
        return service.transactions.softDelete(args[0] as string);
      case 'transactions.bulkUpdateCategory':
        return service.transactions.bulkUpdateCategory(
          args[0] as string[],
          args[1] as string | null,
        );
      case 'transactions.bulkSoftDelete':
        return service.transactions.bulkSoftDelete(args[0] as string[]);
      case 'transactions.listTrash':
        return service.transactions.listTrash(args[0] as number | undefined);
      case 'transactions.restore':
        return service.transactions.restore(args[0] as string);
      case 'transactions.permanentlyDelete':
        return service.transactions.permanentlyDelete(args[0] as string);
      case 'transactions.createTransfer':
        return service.transactions.createTransfer(
          args[0] as Parameters<typeof service.transactions.createTransfer>[0],
        );
      case 'transactions.exportCsv':
        return service.transactions.exportCsv();
      case 'transactions.previewCsv':
        return service.transactions.previewCsv(
          args[0] as string,
          args[1] as 'tallyo' | 'hdfc' | 'icici' | 'sbi' | 'upi',
          args[2] as string,
        );
      case 'transactions.previewCsvCustom':
        return service.transactions.previewCsvCustom(
          args[0] as string,
          args[1] as Parameters<typeof service.transactions.previewCsvCustom>[1],
          args[2] as string,
        );
      case 'transactions.importCsv':
        return service.transactions.importCsv(
          args[0] as string,
          args[1] as 'tallyo' | 'hdfc' | 'icici' | 'sbi' | 'upi',
          args[2] as string,
        );
      case 'transactions.importCsvCustom':
        return service.transactions.importCsvCustom(
          args[0] as string,
          args[1] as Parameters<typeof service.transactions.importCsvCustom>[1],
          args[2] as string,
        );
      case 'receipts.attach':
        return service.receipts.attach(args[0] as Parameters<typeof service.receipts.attach>[0]);
      case 'receipts.getByTransactionId':
        return service.receipts.getByTransactionId(args[0] as string);
      case 'receipts.removeByTransactionId':
        return service.receipts.removeByTransactionId(args[0] as string);
      case 'receipts.listAll':
        return service.receipts.listAll?.(args[0] as number | undefined);
      case 'splits.create':
        return service.splits?.create(
          args[0] as Parameters<NonNullable<typeof service.splits>['create']>[0],
        );
      case 'splits.getById':
        return service.splits?.getById(args[0] as string);
      case 'merchantRules.list':
        return service.merchantRules.list();
      case 'merchantRules.upsert':
        return service.merchantRules.upsert(
          args[0] as Parameters<typeof service.merchantRules.upsert>[0],
        );
      case 'merchantRules.update':
        return service.merchantRules.update(
          args[0] as string,
          args[1] as Parameters<typeof service.merchantRules.update>[1],
        );
      case 'merchantRules.softDelete':
        return service.merchantRules.softDelete(args[0] as string);
      case 'merchantRules.applyToPast':
        return service.merchantRules.applyToPast(args[0] as string);
      case 'activity.listRecent':
        return service.activity.listRecent(args[0] as number | undefined);
      case 'budgets.listProgressByMonth':
        return service.budgets.listProgressByMonth(args[0] as string);
      case 'budgets.upsert':
        return service.budgets.upsert(args[0] as Parameters<typeof service.budgets.upsert>[0]);
      case 'budgets.softDelete':
        return service.budgets.softDelete(args[0] as string);
      case 'recurring.list':
        return service.recurring.list();
      case 'recurring.create':
        return service.recurring.create(args[0] as Parameters<typeof service.recurring.create>[0]);
      case 'recurring.update':
        return service.recurring.update?.(
          args[0] as string,
          args[1] as Parameters<NonNullable<typeof service.recurring.update>>[1],
        );
      case 'recurring.softDelete':
        return service.recurring.softDelete(args[0] as string);
      case 'recurring.generateDue':
        return service.recurring.generateDue(args[0] as string | undefined);
      case 'goals.listWithProgress':
        return service.goals.listWithProgress();
      case 'goals.create':
        return service.goals.create(args[0] as Parameters<typeof service.goals.create>[0]);
      case 'goals.update':
        return service.goals.update(
          args[0] as string,
          args[1] as Parameters<typeof service.goals.update>[1],
        );
      case 'goals.contribute':
        return service.goals.contribute(args[0] as string, args[1] as number);
      case 'goals.softDelete':
        return service.goals.softDelete(args[0] as string);
      case 'reports.getDashboard':
        return service.reports.getDashboard(args[0] as string);
      case 'reports.getCanvas':
        return service.reports.getCanvas(args[0] as string | undefined);
      case 'reports.getCashflow':
        return service.reports.getCashflow?.(args[0] as string);
      case 'reports.getCalendar':
        return service.reports.getCalendar?.(args[0] as string);
      case 'housing.listAgreements':
        return service.housing.listAgreements();
      case 'housing.createAgreement':
        return service.housing.createAgreement(
          args[0] as Parameters<typeof service.housing.createAgreement>[0],
        );
      case 'housing.updateAgreement':
        return service.housing.updateAgreement(
          args[0] as string,
          args[1] as Parameters<typeof service.housing.updateAgreement>[1],
        );
      case 'housing.deleteAgreement':
        return service.housing.deleteAgreement?.(args[0] as string);
      case 'housing.importRecommendedAgreements':
        return service.housing.importRecommendedAgreements?.();
      case 'housing.createChargeDefinition':
        return service.housing.createChargeDefinition(
          args[0] as Parameters<typeof service.housing.createChargeDefinition>[0],
        );
      case 'housing.updateChargeDefinition':
        return service.housing.updateChargeDefinition?.(
          args[0] as string,
          args[1] as Parameters<NonNullable<typeof service.housing.updateChargeDefinition>>[1],
        );
      case 'housing.deleteChargeDefinition':
        return service.housing.deleteChargeDefinition?.(args[0] as string);
      case 'housing.listChargeDefinitions':
        return service.housing.listChargeDefinitions(args[0] as string);
      case 'housing.recordMeterReading':
        return service.housing.recordMeterReading?.(
          args[0] as Parameters<
            NonNullable<NonNullable<typeof service.housing>['recordMeterReading']>
          >[0],
        );
      case 'housing.listMeterReadings':
        return service.housing.listMeterReadings?.(args[0] as string);
      case 'housing.createDraftBill':
        return service.housing.createDraftBill(
          args[0] as Parameters<typeof service.housing.createDraftBill>[0],
        );
      case 'housing.updateBill':
        return service.housing.updateBill?.(
          args[0] as string,
          args[1] as Parameters<NonNullable<typeof service.housing.updateBill>>[1],
        );
      case 'housing.deleteBill':
        return service.housing.deleteBill?.(args[0] as string);
      case 'housing.replaceDraftBillItems':
        return service.housing.replaceDraftBillItems(
          args[0] as string,
          args[1] as Parameters<typeof service.housing.replaceDraftBillItems>[1],
        );
      case 'housing.listBills':
        return service.housing.listBills(args[0] as string);
      case 'housing.listBillItems':
        return service.housing.listBillItems(args[0] as string);
      case 'housing.issueBill':
        return service.housing.issueBill(args[0] as string);
      case 'housing.recordPayment':
        return service.housing.recordPayment(
          args[0] as Parameters<typeof service.housing.recordPayment>[0],
        );
      case 'housing.allocatePayment':
        return service.housing.allocatePayment?.(
          args[0] as Parameters<
            NonNullable<NonNullable<typeof service.housing>['allocatePayment']>
          >[0],
        );
      case 'housing.listPayments':
        return service.housing.listPayments(args[0] as string);
      case 'housing.createDeposit':
        return service.housing.createDeposit(
          args[0] as Parameters<typeof service.housing.createDeposit>[0],
        );
      case 'housing.deleteDeposit':
        return service.housing.deleteDeposit?.(args[0] as string);
      case 'housing.applyPrepaidRentCredit':
        return service.housing.applyPrepaidRentCredit(
          args[0] as Parameters<typeof service.housing.applyPrepaidRentCredit>[0],
        );
      case 'housing.listDeposits':
        return service.housing.listDeposits(args[0] as string);
      case 'migration.previewLegacyCategories':
        return service.migration?.previewLegacyCategories();
      case 'migration.applyLegacyCategoryBatch':
        return service.migration?.applyLegacyCategoryBatch(
          args[0] as readonly { transactionId: string; categoryId: string }[],
        );
      case 'migration.listHistoricalHousingReconciliation':
        return service.migration?.listHistoricalHousingReconciliation();
      case 'ai.suggestCategory':
        return service.ai.suggestCategory(args[0] as string, args[1] as number);
      case 'ai.parseNaturalLanguage':
        return service.ai.parseNaturalLanguage(args[0] as string);
      case 'ai.generateMonthlySummary':
        return service.ai.generateMonthlySummary(args[0] as string);
      case 'ai.askChat':
        return service.ai.askChat(args[0] as string);
      case 'ai.ocrReceipt':
        return service.ocrReceipt(args[0] as string);
      case 'ai.parseSmsAlert':
        return service.ai.parseSmsAlert ? service.ai.parseSmsAlert(args[0] as string) : null;
      case 'settings.getAll':
        return service.settings.getAll();
      case 'settings.set':
        return service.settings.set(args[0] as string, args[1] as string);
      case 'localData.clear':
        return service.localData.clear();
      case 'sync.getStatus':
        return service.sync.getStatus();
      case 'sync.syncNow':
        return service.sync.syncNow();
      case 'sync.dismissConflictWarnings':
        return service.sync.dismissConflictWarnings?.();
      case 'backup.export':
        return service.backup.exportBase64(args[0] as string);
      case 'backup.verify':
        return service.backup.verifyBase64(args[0] as string, args[1] as string);
      case 'backup.restore':
        return service.backup.restoreBase64(args[0] as string, args[1] as string);
      case 'backup.scheduleStatus':
        return false;
      case 'auth.getState':
        return service.auth.getState();
      case 'auth.signUp':
        return service.auth.signUp(
          args[0] as string,
          args[1] as string,
          args[2] as string | undefined,
        );
      case 'auth.signIn':
        return service.auth.signIn(args[0] as string, args[1] as string);
      case 'auth.signOut':
        return service.auth.signOut();
      case 'auth.requestPasswordReset':
        return service.auth.requestPasswordReset?.(args[0] as string);
      case 'auth.resetPassword':
        return service.auth.resetPassword?.(args[0] as string, args[1] as string);
      case 'auth.listDevices':
        return service.auth.listDevices();
      case 'auth.renameDevice':
        return service.auth.renameDevice(args[0] as string, args[1] as string);
      case 'auth.revokeDevice':
        return service.auth.revokeDevice(args[0] as string);
      case 'auth.signOutEverywhere':
        return service.auth.signOutEverywhere();
      case 'auth.createPairingCode':
        return service.auth.createPairingCode?.(args[0] as string);
      case 'auth.verifyPairingCode':
        return service.auth.verifyPairingCode?.(args[0] as string, args[1] as string);
      default:
        throw new Error(`Unknown RPC method: ${method}`);
    }
  };

  const server: Server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && !LoopbackOriginPattern.test(origin)) {
      res.writeHead(403);
      res.end();
      return;
    }
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Tallyo-RPC-Capability');
    if (req.method === 'OPTIONS') {
      const requestedHeaders = String(req.headers['access-control-request-headers'] ?? '')
        .toLowerCase()
        .split(',')
        .map((header) => header.trim());
      if (!requestedHeaders.includes('x-tallyo-rpc-capability')) {
        res.writeHead(401);
        res.end();
        return;
      }
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method !== 'POST' || req.url !== '/rpc') {
      res.writeHead(404);
      res.end();
      return;
    }

    if (req.headers['x-tallyo-rpc-capability'] !== capability) {
      res.writeHead(401);
      res.end();
      return;
    }
    const contentLength = Number(req.headers['content-length'] ?? 0);
    if (contentLength > MAX_RPC_BODY_BYTES) {
      res.writeHead(413);
      res.end();
      return;
    }

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    for await (const chunk of req) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += bytes.length;
      if (totalBytes > MAX_RPC_BODY_BYTES) {
        res.writeHead(413);
        res.end();
        req.destroy();
        return;
      }
      chunks.push(bytes);
    }
    try {
      const payload = RpcPayloadSchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      assertBoundedIpcArguments(payload.args);
      const result = await dispatch(payload.method, payload.args);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, result }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: false,
          error: err instanceof Error ? err.message : 'RPC error',
        }),
      );
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(options.port ?? 0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : (options.port ?? 0);

  return {
    port,
    capability,
    service,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      await service.close();
    },
  };
}
