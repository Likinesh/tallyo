import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import {
  CSV_PRESETS,
  buildCashflowAnalysis,
  buildExpenseCanvasAnalytics,
  buildFinancialCalendar,
  buildHistoricalHousingReconciliationCandidates,
  calculateGoalProgress,
  calculateMonthForecast,
  calculateNetWorthTimeline,
  createIdGenerator,
  createOffsetClock,
  createPairingPayload,
  detectAnomaliesAndSubscriptions,
  exportTransactionsToCsv,
  mapCsvRowsToTransactions,
  parseCsvRows,
  previewCsvImportRows,
  verifyPairingPayloadCode,
  type DevicePairingPayload,
} from '@tallyo/core';
import {
  OnDeviceClassifier,
  ServerProxyAiProvider,
  buildMonthlySummaryAggregates,
  categorizeMerchant,
  generateMonthlySummaryText,
  parseNaturalLanguageWithFallback,
  parseReceiptText,
  parseSmsNotificationAlert,
  runFinanceChat,
} from '@tallyo/ai';
import {
  createRepositories,
  type CreateAccountInput,
  type CreateCategoryInput,
  type CreateTransactionInput,
  type CreateTransferInput,
  type SearchTransactionsFilter,
  type UpdateAccountInput,
  type UpdateTransactionInput,
} from '@tallyo/db';
import {
  openEncryptedSqliteVault,
  type EncryptedSqliteVault,
  type KeychainProvider,
} from '@tallyo/db/node';
import {
  SyncClient,
  createEncryptedBackup,
  createHttpSyncTransport,
  restoreEncryptedBackup,
  verifyEncryptedBackup,
  type SyncStatusSnapshot,
} from '@tallyo/sync';
import { resolveDesktopApiUrl } from './security.js';
import type { TallyoClientBridge } from '@tallyo/ui';

const AuthResponseSchema = z.object({
  token: z.string().min(1).max(4096),
  user: z.object({ email: z.string().email().max(320) }),
});
const DevicesResponseSchema = z.object({
  devices: z
    .array(
      z.object({
        id: z.string().uuid(),
        name: z.string().max(120),
        platform: z.string().max(40),
        lastSeenAt: z.string().datetime({ offset: true }),
        revokedAt: z.string().datetime({ offset: true }).nullable(),
      }),
    )
    .max(100),
});
const MAX_DESKTOP_NETWORK_RESPONSE_BYTES = 4 * 1024 * 1024;
const ApiErrorBodySchema = z.object({
  error: z.object({ message: z.string().min(1).max(300) }).optional(),
  message: z.string().min(1).max(300).optional(),
});

async function extractApiErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const raw = await response.text();
    if (raw && raw.length <= 4096) {
      const parsed = ApiErrorBodySchema.safeParse(JSON.parse(raw));
      if (parsed.success) {
        const msg = parsed.data.error?.message ?? parsed.data.message;
        if (msg) return msg;
      }
    }
  } catch {
    // Fall through to caller-provided fallback so IPC error contracts stay stable.
  }
  return fallback;
}

async function performApiFetch(
  fetchImpl: typeof fetch,
  url: string,
  init?: RequestInit,
): Promise<Response> {
  try {
    return await fetchImpl(url, init);
  } catch {
    throw new Error('Cannot reach the Tallyo server. Check your internet connection and try again.');
  }
}

async function parseNetworkJson<T>(
  response: Response,
  schema: z.ZodType<T>,
  operation: string,
): Promise<T> {
  const contentLength = response.headers.get('Content-Length');
  const declaredLength = contentLength ? Number.parseInt(contentLength, 10) : null;
  if (
    declaredLength !== null &&
    Number.isFinite(declaredLength) &&
    declaredLength > MAX_DESKTOP_NETWORK_RESPONSE_BYTES
  ) {
    throw new Error(`${operation} returned an invalid response.`);
  }

  let payload: unknown;
  try {
    const responseText = await response.text();
    if (new TextEncoder().encode(responseText).byteLength > MAX_DESKTOP_NETWORK_RESPONSE_BYTES) {
      throw new Error('response too large');
    }
    payload = JSON.parse(responseText) as unknown;
  } catch {
    throw new Error(`${operation} returned an invalid response.`);
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) throw new Error(`${operation} returned an invalid response.`);
  return parsed.data;
}

/** Desktop backend service wrapping encrypted SQLite vault, repositories, AI, OCR, backup, and sync. */
export interface DesktopBackendService extends TallyoClientBridge {
  housing: NonNullable<TallyoClientBridge['housing']>;
  /** Recognize receipt image via Tesseract.js and extract draft transaction fields. */
  ocrReceipt(imageBytesBase64: string): Promise<{
    merchant: string | null;
    occurredOn: string;
    amountMinor: number | null;
    rawText: string;
  }>;
  /** Export passphrase-encrypted portable backup as base64 string. */
  exportEncryptedBackupBase64(passphrase: string): Promise<string>;
  /** Restore passphrase-encrypted backup from base64 string. */
  restoreEncryptedBackupBase64(
    base64Payload: string,
    passphrase: string,
  ): Promise<{ transactions: number; accounts: number }>;
  /** Persist encrypted local database and close cleanly. */
  close(): Promise<void>;
  /** Close the active vault delegate and release the service reference while the app is locked. */
  lock(): Promise<void>;
  /** Reopen the encrypted vault delegate from protected key storage after unlock. */
  unlock(): Promise<void>;
}

const AUTH_TOKEN_KEY = 'tallyo.auth.token';
const AUTH_EMAIL_KEY = 'tallyo.auth.email';

export interface UserVaultTarget {
  vaultPath: string;
  keyAlias: string;
}

/** Resolve an isolated encrypted vault file path and keychain alias per signed-in user email. */
export function resolveUserVaultTarget(
  baseVaultPath: string,
  email: string | null | undefined,
): UserVaultTarget {
  const normalized = email?.trim().toLowerCase();
  if (!normalized) {
    return { vaultPath: baseVaultPath, keyAlias: 'tallyo.local_db.master_key' };
  }
  const emailHash = createHash('sha256').update(normalized).digest('hex').slice(0, 16);
  return {
    vaultPath: join(dirname(baseVaultPath), 'vaults', `user-${emailHash}.vault`),
    keyAlias: `tallyo.local_db.master_key.${emailHash}`,
  };
}

/** Resolve an isolated encrypted vault file path per signed-in user email, or the base vault for guest mode. */
export function resolveUserVaultPath(
  baseVaultPath: string,
  email: string | null | undefined,
): string {
  return resolveUserVaultTarget(baseVaultPath, email).vaultPath;
}

type DesktopBackendServiceOptions = {
  vaultPath: string;
  baseVaultPath?: string;
  keyAlias?: string;
  keychain: KeychainProvider;
  serverBaseUrl?: string;
  packaged?: boolean;
  fetchImpl?: typeof fetch;
  getAuthToken?: () => Promise<string | null>;
  onSwitchVault?: (target: UserVaultTarget) => Promise<void>;
};
type DesktopBackendServiceDelegate = Omit<DesktopBackendService, 'lock' | 'unlock'>;

/** Initialize one DesktopBackendService delegate backed by an AES-256-GCM encrypted local SQLite vault. */
async function createDesktopBackendServiceInstance(
  options: DesktopBackendServiceOptions,
): Promise<DesktopBackendServiceDelegate> {
  mkdirSync(dirname(options.vaultPath), { recursive: true });
  const vault: EncryptedSqliteVault = await openEncryptedSqliteVault(
    options.vaultPath,
    options.keychain,
    options.keyAlias ? { keyAlias: options.keyAlias } : undefined,
  );

  // IST offset (+330) default or host local offset
  const offsetMinutes = -new Date().getTimezoneOffset();
  const clock = createOffsetClock(() => Date.now(), offsetMinutes);
  const idGen = createIdGenerator(clock, (len) => new Uint8Array(randomBytes(len)));

  // Persist or retrieve stable device_id
  const tempRepos = createRepositories({
    db: vault.db,
    clock,
    deviceId: '0192f0c4-0000-7000-8000-000000000000',
    generateId: idGen,
  });
  let deviceId = await tempRepos.syncState.get('device_id');
  if (!deviceId) {
    deviceId = idGen();
    await tempRepos.syncState.set('device_id', deviceId);
  }

  const repos = createRepositories({
    db: vault.db,
    clock,
    deviceId,
    generateId: idGen,
  });

  // Generate any missed due recurring transactions on startup (FR-05)
  await repos.recurring.generateDueTransactions(clock.today());
  await vault.persist();

  const classifier = new OnDeviceClassifier();
  const baseUrl = resolveDesktopApiUrl(options.serverBaseUrl, options.packaged ?? false).replace(
    /\/+$/,
    '',
  );
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const baseVaultPath = options.baseVaultPath ?? options.vaultPath;

  const getToken = options.getAuthToken ?? (() => options.keychain.getKey(AUTH_TOKEN_KEY));

  const syncClient = new SyncClient({
    db: vault.db,
    deviceId,
    transport: createHttpSyncTransport({
      baseUrl,
      deviceId,
      getAuthToken: getToken,
      fetchImpl: fetchFn,
    }),
  });

  let closing = false;
  const inFlightWrites = new Set<Promise<unknown>>();
  let closePromise: Promise<void> | null = null;
  const pendingPairingPayloads = new Map<string, DevicePairingPayload>();

  async function resolveCloudAiProvider(): Promise<{
    provider: ServerProxyAiProvider | null;
    enabled: boolean;
  }> {
    const cloudFlag = await repos.settings.get('ai_cloud_enabled', 'false');
    if (cloudFlag !== 'true') return { provider: null, enabled: false };
    const token = await getToken();
    if (!token) return { provider: null, enabled: false };
    return {
      provider: new ServerProxyAiProvider({ baseUrl, getAuthToken: getToken }),
      enabled: true,
    };
  }

  async function persistWrite<T>(fn: () => Promise<T>): Promise<T> {
    if (closing) throw new Error('Tallyo is shutting down; new writes are not accepted.');
    const operation = (async () => {
      const res = await fn();
      await vault.persist();
      return res;
    })();
    inFlightWrites.add(operation);
    try {
      return await operation;
    } finally {
      inFlightWrites.delete(operation);
    }
  }

  return {
    accounts: {
      listWithBalances: (includeArchived) => repos.accounts.listWithBalances({ includeArchived }),
      create: (input: CreateAccountInput) => persistWrite(() => repos.accounts.create(input)),
      update: (id: string, patch: UpdateAccountInput) =>
        persistWrite(() => repos.accounts.update(id, patch)),
      softDelete: (id: string) => persistWrite(() => repos.accounts.softDelete(id)),
    },
    categories: {
      list: () => repos.categories.list(),
      create: (input: CreateCategoryInput) => persistWrite(() => repos.categories.create(input)),
      softDelete: (id: string, reassignToCategoryId?: string) =>
        persistWrite(() => repos.categories.softDelete(id, { reassignToCategoryId })),
    },
    transactions: {
      search: (filter: SearchTransactionsFilter) => repos.search.searchTransactions(filter),
      create: (input: CreateTransactionInput) =>
        persistWrite(async () => {
          const created = await repos.transactions.create(input);
          if (created.merchant && created.categoryId) {
            await repos.merchantRules.upsert({
              pattern: created.merchant,
              categoryId: created.categoryId,
            });
          }
          return created;
        }),
      update: (id: string, patch: UpdateTransactionInput) =>
        persistWrite(async () => {
          const existing = await repos.transactions.getById(id);
          const updated = await repos.transactions.update(id, patch);
          // User correction creates/updates a merchant rule (FR-11)
          if (
            patch.categoryId &&
            existing &&
            patch.categoryId !== existing.categoryId &&
            updated.merchant
          ) {
            await repos.merchantRules.upsert({
              pattern: updated.merchant,
              categoryId: patch.categoryId,
            });
          }
          return updated;
        }),
      softDelete: (id: string) => persistWrite(() => repos.transactions.softDelete(id)),
      bulkUpdateCategory: (ids: readonly string[], categoryId: string | null) =>
        persistWrite(() => repos.transactions.bulkUpdateCategory(ids, categoryId)),
      bulkSoftDelete: (ids: readonly string[]) =>
        persistWrite(() => repos.transactions.bulkSoftDelete(ids)),
      listTrash: (limit?: number) => repos.transactions.listTrash(limit),
      restore: (id: string) => persistWrite(() => repos.transactions.restore(id)),
      permanentlyDelete: (id: string) =>
        persistWrite(() => repos.transactions.permanentlyDelete(id)),
      createTransfer: (input: CreateTransferInput) =>
        persistWrite(() => repos.transactions.createTransfer(input)),
      exportCsv: async () => {
        const [accounts, categories, allTxs] = await Promise.all([
          repos.accounts.listWithBalances({ includeArchived: true }),
          repos.categories.list(),
          repos.transactions.listAllNonDeleted(),
        ]);
        const accountNamesById = Object.fromEntries(accounts.map((a) => [a.id, a.name]));
        const categoryNamesById = Object.fromEntries(categories.map((c) => [c.id, c.name]));
        return exportTransactionsToCsv(allTxs, {
          accountNamesById,
          categoryNamesById,
        });
      },
      previewCsv: async (csvText, preset, accountId) => {
        const [accounts, categories, existing] = await Promise.all([
          repos.accounts.listWithBalances({ includeArchived: true }),
          repos.categories.list(),
          repos.transactions.listAllNonDeleted(),
        ]);
        const mapped = mapCsvRowsToTransactions(parseCsvRows(csvText), CSV_PRESETS[preset], {
          defaultAccountId: accountId,
          accountIdsByName: Object.fromEntries(accounts.map((a) => [a.name, a.id])),
          categoryIdsByName: Object.fromEntries(categories.map((c) => [c.name, c.id])),
        });
        return previewCsvImportRows(mapped, existing);
      },
      previewCsvCustom: async (csvText, mapping, accountId) => {
        const [accounts, categories, existing] = await Promise.all([
          repos.accounts.listWithBalances({ includeArchived: true }),
          repos.categories.list(),
          repos.transactions.listAllNonDeleted(),
        ]);
        const mapped = mapCsvRowsToTransactions(parseCsvRows(csvText), mapping, {
          defaultAccountId: accountId,
          accountIdsByName: Object.fromEntries(accounts.map((a) => [a.name, a.id])),
          categoryIdsByName: Object.fromEntries(categories.map((c) => [c.name, c.id])),
        });
        return previewCsvImportRows(mapped, existing);
      },
      importCsv: (csvText, preset, accountId) =>
        persistWrite(async () => {
          const [accounts, categories] = await Promise.all([
            repos.accounts.listWithBalances({ includeArchived: true }),
            repos.categories.list(),
          ]);
          const parsed = parseCsvRows(csvText);
          const mapped = mapCsvRowsToTransactions(parsed, CSV_PRESETS[preset], {
            defaultAccountId: accountId,
            accountIdsByName: Object.fromEntries(accounts.map((a) => [a.name, a.id])),
            categoryIdsByName: Object.fromEntries(categories.map((c) => [c.name, c.id])),
          });
          const res = await repos.transactions.importBatch(mapped);
          return {
            insertedCount: res.inserted.length,
            duplicatesCount: res.duplicatesCount,
            insertedIds: res.inserted.map((t) => t.id),
          };
        }),
      importCsvCustom: (csvText, mapping, accountId) =>
        persistWrite(async () => {
          const [accounts, categories] = await Promise.all([
            repos.accounts.listWithBalances({ includeArchived: true }),
            repos.categories.list(),
          ]);
          const parsed = parseCsvRows(csvText);
          const mapped = mapCsvRowsToTransactions(parsed, mapping, {
            defaultAccountId: accountId,
            accountIdsByName: Object.fromEntries(accounts.map((a) => [a.name, a.id])),
            categoryIdsByName: Object.fromEntries(categories.map((c) => [c.name, c.id])),
          });
          const res = await repos.transactions.importBatch(mapped);
          return {
            insertedCount: res.inserted.length,
            duplicatesCount: res.duplicatesCount,
            insertedIds: res.inserted.map((t) => t.id),
          };
        }),
    },
    merchantRules: {
      list: () => repos.merchantRules.list(),
      upsert: (input) => persistWrite(() => repos.merchantRules.upsert(input)),
      update: (id, patch) => persistWrite(() => repos.merchantRules.update(id, patch)),
      softDelete: (id) => persistWrite(() => repos.merchantRules.softDelete(id)),
      applyToPast: (id) => persistWrite(() => repos.merchantRules.applyToPastTransactions(id)),
    },
    activity: {
      listRecent: async (days = 30) => {
        const since = clock.now() - Math.max(1, days) * 86_400_000;
        const rows = await repos.changeLog.listRecent(since, 200);
        return rows.map((r) => ({
          seq: r.seq,
          tableName: r.tableName,
          rowId: r.rowId,
          op: r.op,
          createdAt: r.createdAt,
        }));
      },
    },
    receipts: {
      attach: async ({ transactionId, imageBytesBase64, extractedText }) => {
        await repos.receipts.save({
          id: idGen(),
          transactionId,
          localPath: 'vault://receipt',
          imageBytes: imageBytesBase64,
          thumbnailDataUrl: null,
          extractedText: extractedText ?? null,
          createdAt: clock.now(),
        });
        await vault.persist();
      },
      getByTransactionId: (transactionId) => repos.receipts.getByTransactionId(transactionId),
      removeByTransactionId: async (transactionId) => {
        await repos.receipts.removeByTransactionId(transactionId);
        await vault.persist();
      },
      listAll: (limit) => repos.receipts.listAll(limit),
    },
    splits: {
      create: (input) => persistWrite(() => repos.splits.create(input)),
      getById: (id) => repos.splits.getById(id),
    },
    budgets: {
      listProgressByMonth: (month) => repos.budgets.listProgressByMonth(month),
      upsert: (input) => persistWrite(() => repos.budgets.upsert(input)),
      softDelete: (id) => persistWrite(() => repos.budgets.softDelete(id)),
    },
    recurring: {
      list: () => repos.recurring.list(),
      create: (input) => persistWrite(() => repos.recurring.create(input)),
      update: (id, patch) => persistWrite(() => repos.recurring.update(id, patch)),
      softDelete: (id) => persistWrite(() => repos.recurring.softDelete(id)),
      generateDue: (upToDate) =>
        persistWrite(() => repos.recurring.generateDueTransactions(upToDate)),
    },
    goals: {
      listWithProgress: async () => {
        const goals = await repos.goals.list();
        const today = clock.today();
        return goals.map((g) => calculateGoalProgress(g, today));
      },
      create: (input) => persistWrite(() => repos.goals.create(input)),
      update: (id, patch) => persistWrite(() => repos.goals.update(id, patch)),
      contribute: (id, deltaMinor) =>
        persistWrite(() => repos.goals.addContribution(id, deltaMinor)),
      softDelete: (id) => persistWrite(() => repos.goals.softDelete(id)),
    },
    housing: {
      listAgreements: () => repos.housing.listAgreements(),
      createAgreement: (input) => persistWrite(() => repos.housing.createAgreement(input)),
      updateAgreement: (id, input) => persistWrite(() => repos.housing.updateAgreement(id, input)),
      deleteAgreement: (id) => persistWrite(() => repos.housing.deleteAgreement(id)),
      createChargeDefinition: (input) =>
        persistWrite(() => repos.housing.createChargeDefinition(input)),
      updateChargeDefinition: (id, patch) =>
        persistWrite(() => repos.housing.updateChargeDefinition(id, patch)),
      deleteChargeDefinition: (id) => persistWrite(() => repos.housing.deleteChargeDefinition(id)),
      listChargeDefinitions: (agreementId) => repos.housing.listChargeDefinitions(agreementId),
      createDraftBill: (input) => persistWrite(() => repos.housing.createDraftBill(input)),
      updateBill: (billId, patch) => persistWrite(() => repos.housing.updateBill(billId, patch)),
      deleteBill: (billId) => persistWrite(() => repos.housing.deleteBill(billId)),
      replaceDraftBillItems: (billId, items) =>
        persistWrite(() => repos.housing.replaceDraftBillItems(billId, [...items])),
      listBills: (agreementId) => repos.housing.listBills(agreementId),
      listBillItems: (billId) => repos.housing.listBillItems(billId),
      issueBill: (billId) => persistWrite(() => repos.housing.issueBill(billId)),
      recordPayment: (input) => persistWrite(() => repos.housing.recordPayment(input)),
      listPayments: (billId) => repos.housing.listPayments(billId),
      createDeposit: (input) => persistWrite(() => repos.housing.createDeposit(input)),
      deleteDeposit: (id) => persistWrite(() => repos.housing.deleteDeposit(id)),
      applyPrepaidRentCredit: (input) =>
        persistWrite(() => repos.housing.applyPrepaidRentCredit(input)),
      listDeposits: (agreementId) => repos.housing.listDeposits(agreementId),
      recordMeterReading: (input) => persistWrite(() => repos.housing.recordMeterReading(input)),
      listMeterReadings: (chargeDefinitionId) =>
        repos.housing.listMeterReadings(chargeDefinitionId),
      allocatePayment: (input) => persistWrite(() => repos.housing.allocatePayment(input)),
      importRecommendedAgreements: () =>
        persistWrite(() => repos.housing.importRecommendedAgreements()),
    },
    migration: {
      previewLegacyCategories: () => repos.migration.previewLegacyCategoryMigration(),
      applyLegacyCategoryBatch: (decisions) =>
        persistWrite(() => repos.migration.applyLegacyCategoryBatch({ decisions })),
      listHistoricalHousingReconciliation: async () =>
        buildHistoricalHousingReconciliationCandidates(),
    },
    reports: {
      getDashboard: async (month) => {
        const [totals, breakdown, trends, topMerchants, accounts, allTxs, rules, housing] =
          await Promise.all([
            repos.reports.getMonthTotals(month),
            repos.reports.getCategoryBreakdown(month),
            repos.reports.getTrendSeries(month, 6),
            repos.reports.getTopMerchants(month, 5),
            repos.accounts.listWithBalances({ includeArchived: false }),
            repos.transactions.listAllNonDeleted(),
            repos.recurring.list(),
            repos.housing.getReport(month),
          ]);
        const forecast = calculateMonthForecast({
          today: clock.today(),
          accounts,
          transactions: allTxs,
          recurringRules: rules,
        });
        const anomalies = detectAnomaliesAndSubscriptions(allTxs);
        const netWorthTimeline = calculateNetWorthTimeline(accounts, allTxs, month, 6);
        return {
          totals,
          breakdown,
          trends,
          topMerchants,
          forecast,
          anomalies,
          netWorthTimeline,
          housing,
        };
      },
      getCanvas: async (scopeMonth) => {
        const [transactions, categories, budgets] = await Promise.all([
          repos.transactions.listAllNonDeleted(),
          repos.categories.list(),
          repos.budgets.listAll(),
        ]);
        return buildExpenseCanvasAnalytics({
          transactions,
          categories,
          budgets,
          scopeMonth,
        });
      },
      getCashflow: async (month) => {
        const [transactions, categories, accounts, recurringRules] = await Promise.all([
          repos.transactions.listAllNonDeleted(),
          repos.categories.list(),
          repos.accounts.listWithBalances({ includeArchived: true }),
          repos.recurring.list(),
        ]);
        return buildCashflowAnalysis({
          month,
          today: clock.today(),
          transactions,
          categories,
          accounts,
          recurringRules,
        });
      },
      getCalendar: async (month) => {
        const [agreements, recurringRules] = await Promise.all([
          repos.housing.listAgreements(),
          repos.recurring.list(),
        ]);
        const billGroups = await Promise.all(
          agreements.map(async (a) => {
            const bills = await repos.housing.listBills(a.id);
            return bills.map((b) => ({
              id: b.id,
              agreementId: a.id,
              propertyName: a.propertyName,
              billingMonth: b.billingMonth,
              invoiceOn: b.invoiceOn,
              dueOn: b.dueOn,
              rentPeriodStart: b.rentPeriodStart,
              rentPeriodEnd: b.rentPeriodEnd,
              utilityPeriodStart: b.utilityPeriodStart,
              utilityPeriodEnd: b.utilityPeriodEnd,
              totalMinor: b.totalMinor,
              paidMinor: b.paidMinor,
              status: b.status,
              paidOn: null,
            }));
          }),
        );
        return buildFinancialCalendar({
          month,
          bills: billGroups.flat(),
          recurringRules,
        });
      },
    },
    ai: {
      suggestCategory: async (merchant, amountMinor) => {
        const [categories, userRules, allTxs, cloud] = await Promise.all([
          repos.categories.list(),
          repos.merchantRules.list(),
          repos.transactions.listAllNonDeleted(),
          resolveCloudAiProvider(),
        ]);
        return categorizeMerchant({
          merchant,
          amountMinor,
          occurredOn: clock.today(),
          categories,
          userRules,
          history: allTxs,
          classifier,
          cloudProvider: cloud.provider,
          cloudEnabled: cloud.enabled,
        });
      },
      parseNaturalLanguage: async (message) => {
        const categories = await repos.categories.list();
        return parseNaturalLanguageWithFallback({
          message,
          today: clock.today(),
          categories: categories.map((c) => c.name),
          cloudEnabled: false,
        });
      },
      generateMonthlySummary: async (month) => {
        const [categories, budgets, allTxs, cloud] = await Promise.all([
          repos.categories.list(),
          repos.budgets.listProgressByMonth(month),
          repos.transactions.listAllNonDeleted(),
          resolveCloudAiProvider(),
        ]);
        const categoryNamesById = Object.fromEntries(categories.map((c) => [c.id, c.name]));
        const aggregates = buildMonthlySummaryAggregates({
          month,
          transactions: allTxs,
          categoryNamesById,
          budgetProgress: budgets,
        });
        try {
          const res = await generateMonthlySummaryText(aggregates, {
            provider: cloud.provider,
            cloudEnabled: cloud.enabled,
          });
          return { text: res.text };
        } catch {
          const fallback = await generateMonthlySummaryText(aggregates);
          return { text: fallback.text };
        }
      },
      askChat: async (question) => {
        const [accounts, categories, allTxs] = await Promise.all([
          repos.accounts.listWithBalances({ includeArchived: false }),
          repos.categories.list(),
          repos.transactions.listAllNonDeleted(),
        ]);
        const reply = await runFinanceChat({
          question,
          data: {
            accounts,
            categories,
            transactions: allTxs,
          },
        });
        return { answer: reply.answer };
      },
      ocrReceipt: async (imageBytesBase64) => {
        const { createWorker } = await import('tesseract.js');
        const worker = await createWorker('eng');
        try {
          const buf = Buffer.from(imageBytesBase64, 'base64');
          const ret = await worker.recognize(buf);
          const draft = parseReceiptText(ret.data.text, clock.today());
          return {
            merchant: draft.merchant,
            occurredOn: draft.occurredOn,
            amountMinor: draft.amountMinor,
            rawText: draft.rawText,
          };
        } finally {
          await worker.terminate();
        }
      },
      parseSmsAlert: async (rawText) => parseSmsNotificationAlert(rawText, clock.today()),
    },
    settings: {
      getAll: () => repos.settings.getAll(),
      set: (key, value) => persistWrite(() => repos.settings.set(key, value)),
    },
    localData: {
      clear: () => persistWrite(() => repos.localData.clear()),
    },
    sync: {
      getStatus: async (): Promise<SyncStatusSnapshot> => {
        const pendingCount = await repos.changeLog.countUnpushed();
        return { ...syncClient.getStatus(), pendingCount };
      },
      syncNow: async () => {
        if (closing) throw new Error('Tallyo is shutting down; sync is not accepted.');
        const res = await syncClient.syncNow();
        await vault.persist();
        return res;
      },
      dismissConflictWarnings: async () => {
        syncClient.dismissConflictWarnings();
      },
    },
    backup: {
      exportBase64: async (passphrase) => {
        const bytes = await createEncryptedBackup(vault.db, passphrase, clock.now());
        return Buffer.from(bytes).toString('base64');
      },
      verifyBase64: async (base64Payload, passphrase) => {
        const bytes = new Uint8Array(Buffer.from(base64Payload, 'base64'));
        const summary = await verifyEncryptedBackup(bytes, passphrase);
        return {
          transactions: summary.transactions,
          accounts: summary.accounts,
          categories: summary.categories,
          exportedAt: summary.exportedAt,
        };
      },
      restoreBase64: async (base64Payload, passphrase) => {
        return persistWrite(async () => {
          const bytes = new Uint8Array(Buffer.from(base64Payload, 'base64'));
          const summary = await restoreEncryptedBackup(vault.db, bytes, passphrase);
          return { transactions: summary.transactions, accounts: summary.accounts };
        });
      },
    },
    auth: {
      getState: async () => {
        const [token, email] = await Promise.all([
          getToken(),
          options.keychain.getKey(AUTH_EMAIL_KEY),
        ]);
        return { signedIn: Boolean(token), email, deviceId };
      },
      listDevices: async () => {
        const token = await getToken();
        if (!token) return [];
        const res = await performApiFetch(fetchFn, `${baseUrl}/api/devices`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          throw new Error(await extractApiErrorMessage(res, `Failed to fetch devices (${res.status}).`));
        }
        const data = await parseNetworkJson(res, DevicesResponseSchema, 'Device list');
        return data.devices;
      },
      renameDevice: async (targetDeviceId, name) => {
        const token = await getToken();
        if (!token) throw new Error('Sign in required to rename a device');
        const res = await performApiFetch(fetchFn, `${baseUrl}/api/devices`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ deviceId: targetDeviceId, name }),
        });
        if (!res.ok) {
          throw new Error(await extractApiErrorMessage(res, `Failed to rename device (${res.status}).`));
        }
      },
      revokeDevice: async (targetDeviceId) => {
        const token = await getToken();
        if (!token) throw new Error('Sign in required to revoke a device');
        const res = await performApiFetch(
          fetchFn,
          `${baseUrl}/api/devices?deviceId=${encodeURIComponent(targetDeviceId)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        if (!res.ok) {
          throw new Error(await extractApiErrorMessage(res, `Failed to revoke device (${res.status}).`));
        }
      },
      signOutEverywhere: async () => {
        const token = await getToken();
        if (token) {
          await fetchFn(`${baseUrl}/api/devices?all=true`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => undefined);
        }
        await options.keychain.deleteKey(AUTH_TOKEN_KEY);
        await options.keychain.deleteKey(AUTH_EMAIL_KEY);
        if (options.onSwitchVault) {
          await options.onSwitchVault(resolveUserVaultTarget(baseVaultPath, null));
        }
      },
      signUp: async (email, password, name) => {
        const cleanEmail = email.trim();
        const cleanName = name?.trim() || undefined;
        if (!cleanEmail || !password) {
          throw new Error('Please enter both your email and password.');
        }
        if (password.length < 8) {
          throw new Error('Password must be at least 8 characters.');
        }
        const res = await performApiFetch(fetchFn, `${baseUrl}/api/auth/sign-up`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, password, name: cleanName }),
        });
        if (!res.ok) {
          const message = await extractApiErrorMessage(res, `Sign up failed (${res.status}).`);
          throw new Error(message);
        }
        const data = await parseNetworkJson(res, AuthResponseSchema, 'Sign-up');
        await options.keychain.setKey(AUTH_TOKEN_KEY, data.token);
        await options.keychain.setKey(AUTH_EMAIL_KEY, data.user.email);
        if (options.onSwitchVault) {
          await options.onSwitchVault(resolveUserVaultTarget(baseVaultPath, data.user.email));
        }
        await fetchFn(`${baseUrl}/api/devices`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${data.token}`,
          },
          body: JSON.stringify({ deviceId, name: 'Tallyo Desktop', platform: 'desktop' }),
        }).catch(() => undefined);
        return { email: data.user.email };
      },
      signIn: async (email, password) => {
        const cleanEmail = email.trim();
        if (!cleanEmail || !password) {
          throw new Error('Please enter both your email and password.');
        }
        const res = await performApiFetch(fetchFn, `${baseUrl}/api/auth/sign-in`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, password }),
        });
        if (!res.ok) {
          const message = await extractApiErrorMessage(res, `Sign in failed (${res.status}).`);
          throw new Error(message);
        }
        const data = await parseNetworkJson(res, AuthResponseSchema, 'Sign-in');
        await options.keychain.setKey(AUTH_TOKEN_KEY, data.token);
        await options.keychain.setKey(AUTH_EMAIL_KEY, data.user.email);
        if (options.onSwitchVault) {
          await options.onSwitchVault(resolveUserVaultTarget(baseVaultPath, data.user.email));
        }
        await fetchFn(`${baseUrl}/api/devices`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${data.token}`,
          },
          body: JSON.stringify({ deviceId, name: 'Tallyo Desktop', platform: 'desktop' }),
        }).catch(() => undefined);
        return { email: data.user.email };
      },
      signOut: async () => {
        const token = await getToken();
        if (token) {
          await fetchFn(`${baseUrl}/api/auth/sign-out`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => undefined);
        }
        await options.keychain.deleteKey(AUTH_TOKEN_KEY);
        await options.keychain.deleteKey(AUTH_EMAIL_KEY);
        if (options.onSwitchVault) {
          await options.onSwitchVault(resolveUserVaultTarget(baseVaultPath, null));
        }
      },
      requestPasswordReset: async (email) => {
        const cleanEmail = email.trim();
        if (!cleanEmail) {
          throw new Error('Please enter your account email address.');
        }
        const res = await performApiFetch(fetchFn, `${baseUrl}/api/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail }),
        });
        if (!res.ok) {
          throw new Error(
            await extractApiErrorMessage(res, `Password reset request failed (${res.status}).`),
          );
        }
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        return {
          message:
            data.message ??
            'If an account exists for that email, a password reset link and token have been sent.',
        };
      },
      resetPassword: async (token, newPassword) => {
        const cleanToken = token.trim();
        if (!cleanToken) {
          throw new Error('Please enter the reset token from your email.');
        }
        if (newPassword.length < 8) {
          throw new Error('New password must be at least 8 characters.');
        }
        const res = await performApiFetch(fetchFn, `${baseUrl}/api/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: cleanToken, newPassword }),
        });
        if (!res.ok) {
          throw new Error(
            await extractApiErrorMessage(res, `Password reset failed (${res.status}).`),
          );
        }
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        return {
          message:
            data.message ?? 'Password updated. You can now sign in with your new password.',
        };
      },
      createPairingCode: async (oneTimeCode) => {
        const res = await createPairingPayload({
          deviceId,
          deviceName: 'Tallyo Desktop',
          oneTimeCode,
          wrappedKeyHint: `device:${deviceId.slice(0, 8)}`,
          nowMs: clock.now(),
        });
        pendingPairingPayloads.set(res.payload.pairingId, res.payload);
        return res;
      },
      verifyPairingCode: async (qrText, code) => {
        if (qrText.startsWith('tallyo://pair')) {
          const parsedUrl = new URL(qrText);
          const pairingId = parsedUrl.searchParams.get('id');
          const cached = pairingId ? pendingPairingPayloads.get(pairingId) : undefined;
          if (!cached) return false;
          return verifyPairingPayloadCode(cached, code, clock.now());
        }
        const parsed = z
          .object({
            pairingId: z.string(),
            deviceId: z.string(),
            deviceName: z.string(),
            wrappedKeyHint: z.string(),
            codeSalt: z.string(),
            codeDigest: z.string(),
            createdAtMs: z.number(),
            expiresAtMs: z.number(),
          })
          .safeParse(JSON.parse(qrText));
        if (!parsed.success) return false;
        return verifyPairingPayloadCode(parsed.data, code, clock.now());
      },
    },
    async ocrReceipt(imageBytesBase64) {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng');
      try {
        const buf = Buffer.from(imageBytesBase64, 'base64');
        const ret = await worker.recognize(buf);
        const draft = parseReceiptText(ret.data.text, clock.today());
        return {
          merchant: draft.merchant,
          occurredOn: draft.occurredOn,
          amountMinor: draft.amountMinor,
          rawText: draft.rawText,
        };
      } finally {
        await worker.terminate();
      }
    },
    async exportEncryptedBackupBase64(passphrase) {
      const bytes = await createEncryptedBackup(vault.db, passphrase, clock.now());
      return Buffer.from(bytes).toString('base64');
    },
    async restoreEncryptedBackupBase64(base64Payload, passphrase) {
      return persistWrite(async () => {
        const bytes = new Uint8Array(Buffer.from(base64Payload, 'base64'));
        const summary = await restoreEncryptedBackup(vault.db, bytes, passphrase);
        return { transactions: summary.transactions, accounts: summary.accounts };
      });
    },
    async close() {
      if (closePromise) return closePromise;
      closing = true;
      closePromise = (async () => {
        await Promise.all([...inFlightWrites]);
        await vault.persist();
        await vault.close();
      })();
      return closePromise;
    },
  };
}

/** Create a reloadable service facade that evicts the active vault delegate while the app is locked and isolates vaults per signed-in user. */
export async function createDesktopBackendService(
  options: Omit<DesktopBackendServiceOptions, 'onSwitchVault'>,
): Promise<DesktopBackendService> {
  const [initialToken, initialEmail] = await Promise.all([
    options.getAuthToken ? options.getAuthToken() : options.keychain.getKey(AUTH_TOKEN_KEY),
    options.keychain.getKey(AUTH_EMAIL_KEY),
  ]);
  let activeTarget = resolveUserVaultTarget(options.vaultPath, initialToken ? initialEmail : null);
  let delegate: DesktopBackendServiceDelegate | null = null;
  let mode: 'open' | 'locked' | 'closed' = 'open';
  let transition: Promise<void> = Promise.resolve();

  const enqueueTransition = (task: () => Promise<void>): Promise<void> => {
    const next = transition.then(task, task);
    transition = next.catch(() => undefined);
    return next;
  };

  const switchVault = (nextTarget: UserVaultTarget): Promise<void> =>
    enqueueTransition(async () => {
      if (mode === 'closed') return;
      if (nextTarget.vaultPath === activeTarget.vaultPath && delegate) return;
      const current = delegate;
      delegate = null;
      if (current) await current.close();
      activeTarget = nextTarget;
      delegate = await createDesktopBackendServiceInstance(instanceOptions(activeTarget));
      mode = 'open';
    });

  const instanceOptions = (target: UserVaultTarget): DesktopBackendServiceOptions => ({
    ...options,
    vaultPath: target.vaultPath,
    baseVaultPath: options.vaultPath,
    keyAlias: target.keyAlias,
    onSwitchVault: switchVault,
  });

  delegate = await createDesktopBackendServiceInstance(instanceOptions(activeTarget));

  // Use an empty stable target so the proxy itself does not retain the closed delegate.
  const proxyTarget = Object.create(null) as DesktopBackendServiceDelegate;
  return new Proxy(proxyTarget, {
    get(_target, property, receiver) {
      if (property === 'lock') {
        return () =>
          enqueueTransition(async () => {
            const current = delegate;
            if (!current) return;
            await current.close();
            delegate = null;
            mode = 'locked';
          });
      }
      if (property === 'unlock') {
        return () =>
          enqueueTransition(async () => {
            if (!delegate) {
              delegate = await createDesktopBackendServiceInstance(instanceOptions(activeTarget));
              mode = 'open';
            }
          });
      }
      if (property === 'close') {
        return () =>
          enqueueTransition(async () => {
            const current = delegate;
            delegate = null;
            mode = 'closed';
            if (current) await current.close();
          });
      }
      if (!delegate) {
        throw new Error(
          mode === 'closed'
            ? 'Tallyo is shutting down; new writes are not accepted.'
            : 'Tallyo is locked. Unlock the app before accessing ledger data.',
        );
      }
      return Reflect.get(delegate, property, receiver);
    },
  }) as DesktopBackendService;
}
