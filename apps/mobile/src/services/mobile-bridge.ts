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
  type TallyoSqliteConnection,
  type UpdateAccountInput,
  type UpdateTransactionInput,
} from '@tallyo/db';
import {
  SyncClient,
  createEncryptedBackup,
  createHttpSyncTransport,
  restoreEncryptedBackup,
  verifyEncryptedBackup,
  type SyncStatusSnapshot,
} from '@tallyo/sync';
import type { TallyoClientBridge } from '@tallyo/ui';

/** Keychain storage interface used by Mobile bridge for auth tokens and secrets. */
export interface MobileKeyStorage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

function createMemoryStorage(): MobileKeyStorage {
  const store = new Map<string, string>();
  return {
    async get(key) {
      return store.get(key) ?? null;
    },
    async set(key, value) {
      store.set(key, value);
    },
    async remove(key) {
      store.delete(key);
    },
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function extractMobileApiError(response: Response, fallback: string): Promise<string> {
  try {
    const raw = await response.text();
    if (raw && raw.length <= 4096) {
      const parsed = JSON.parse(raw) as { error?: { message?: string }; message?: string };
      const msg = parsed?.error?.message ?? parsed?.message;
      if (typeof msg === 'string' && msg.trim()) return msg.trim();
    }
  } catch {
    // Fall through to status-based fallback below.
  }
  if (response.status === 401) return 'Invalid email or password.';
  if (response.status === 403) return 'Access denied for this account.';
  if (response.status >= 500) {
    return 'The Tallyo server is temporarily unavailable. Please try again.';
  }
  return fallback;
}

async function performMobileFetch(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new Error('Cannot reach the Tallyo server. Check your internet connection and try again.');
  }
}

/** Create the Mobile TallyoClientBridge backed by any TallyoSqliteConnection (expo-sqlite or node:sqlite). */
export async function createMobileBridge(options: {
  connection: TallyoSqliteConnection;
  apiBaseUrl?: string;
  getAuthToken?: () => Promise<string | null>;
  keyStorage?: MobileKeyStorage;
  getRandomBytes?: (length: number) => Uint8Array;
}): Promise<TallyoClientBridge> {
  await options.connection.migrate();

  const offsetMinutes = -new Date().getTimezoneOffset();
  const clock = createOffsetClock(() => Date.now(), offsetMinutes);
  const randomBytesFn =
    options.getRandomBytes ??
    ((len: number) => {
      const buf = new Uint8Array(len);
      if (globalThis.crypto?.getRandomValues) {
        globalThis.crypto.getRandomValues(buf);
      } else {
        for (let i = 0; i < len; i++) {
          buf[i] = Math.floor(Math.random() * 256);
        }
      }
      return buf;
    });
  const idGen = createIdGenerator(clock, randomBytesFn);

  const bootstrapRepos = createRepositories({
    db: options.connection.db,
    clock,
    deviceId: '0192f0c4-0000-7000-8000-000000000000',
    generateId: idGen,
  });

  let deviceId = await bootstrapRepos.syncState.get('device_id');
  if (!deviceId) {
    deviceId = idGen();
    await bootstrapRepos.syncState.set('device_id', deviceId);
  }

  const repos = createRepositories({
    db: options.connection.db,
    clock,
    deviceId,
    generateId: idGen,
  });

  await repos.recurring.generateDueTransactions(clock.today());

  const storage = options.keyStorage ?? createMemoryStorage();
  const AUTH_TOKEN_KEY = 'tallyo.auth.token';
  const AUTH_EMAIL_KEY = 'tallyo.auth.email';
  const baseUrl = (options.apiBaseUrl ?? 'http://localhost:3000').replace(/\/+$/, '');
  const getToken = options.getAuthToken ?? (() => storage.get(AUTH_TOKEN_KEY));

  const classifier = new OnDeviceClassifier();
  const pendingPairingPayloads = new Map<string, DevicePairingPayload>();
  const syncClient = new SyncClient({
    db: options.connection.db,
    deviceId,
    transport: createHttpSyncTransport({
      baseUrl,
      deviceId,
      getAuthToken: getToken,
    }),
  });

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

  return {
    accounts: {
      listWithBalances: (includeArchived) => repos.accounts.listWithBalances({ includeArchived }),
      create: (input: CreateAccountInput) => repos.accounts.create(input),
      update: (id: string, patch: UpdateAccountInput) => repos.accounts.update(id, patch),
      softDelete: (id: string) => repos.accounts.softDelete(id),
    },
    categories: {
      list: () => repos.categories.list(),
      create: (input: CreateCategoryInput) => repos.categories.create(input),
      softDelete: (id: string, reassignId?: string) =>
        repos.categories.softDelete(id, { reassignToCategoryId: reassignId }),
    },
    transactions: {
      search: (filter: SearchTransactionsFilter) => repos.search.searchTransactions(filter),
      create: async (input: CreateTransactionInput) => {
        const created = await repos.transactions.create(input);
        if (created.merchant && created.categoryId) {
          await repos.merchantRules.upsert({
            pattern: created.merchant,
            categoryId: created.categoryId,
          });
        }
        return created;
      },
      update: async (id: string, patch: UpdateTransactionInput) => {
        const existing = await repos.transactions.getById(id);
        const updated = await repos.transactions.update(id, patch);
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
      },
      softDelete: (id: string) => repos.transactions.softDelete(id),
      bulkUpdateCategory: (ids: readonly string[], categoryId: string | null) =>
        repos.transactions.bulkUpdateCategory(ids, categoryId),
      bulkSoftDelete: (ids: readonly string[]) => repos.transactions.bulkSoftDelete(ids),
      listTrash: (limit?: number) => repos.transactions.listTrash(limit),
      restore: (id: string) => repos.transactions.restore(id),
      permanentlyDelete: (id: string) => repos.transactions.permanentlyDelete(id),
      createTransfer: (input: CreateTransferInput) => repos.transactions.createTransfer(input),
      exportCsv: async () => {
        const [accounts, categories, allTxs] = await Promise.all([
          repos.accounts.listWithBalances({ includeArchived: true }),
          repos.categories.list(),
          repos.transactions.listAllNonDeleted(),
        ]);
        return exportTransactionsToCsv(allTxs, {
          accountNamesById: Object.fromEntries(accounts.map((a) => [a.id, a.name])),
          categoryNamesById: Object.fromEntries(categories.map((c) => [c.id, c.name])),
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
      importCsv: async (csvText, preset, accountId) => {
        const [accounts, categories] = await Promise.all([
          repos.accounts.listWithBalances({ includeArchived: true }),
          repos.categories.list(),
        ]);
        const mapped = mapCsvRowsToTransactions(parseCsvRows(csvText), CSV_PRESETS[preset], {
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
      },
      importCsvCustom: async (csvText, mapping, accountId) => {
        const [accounts, categories] = await Promise.all([
          repos.accounts.listWithBalances({ includeArchived: true }),
          repos.categories.list(),
        ]);
        const mapped = mapCsvRowsToTransactions(parseCsvRows(csvText), mapping, {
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
      },
      getByTransactionId: (transactionId) => repos.receipts.getByTransactionId(transactionId),
      removeByTransactionId: (transactionId) => repos.receipts.removeByTransactionId(transactionId),
      listAll: (limit) => repos.receipts.listAll(limit),
    },
    splits: {
      create: (input) => repos.splits.create(input),
      getById: (id) => repos.splits.getById(id),
    },
    merchantRules: {
      list: () => repos.merchantRules.list(),
      upsert: (input) => repos.merchantRules.upsert(input),
      update: (id, patch) => repos.merchantRules.update(id, patch),
      softDelete: (id) => repos.merchantRules.softDelete(id),
      applyToPast: (id) => repos.merchantRules.applyToPastTransactions(id),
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
    budgets: {
      listProgressByMonth: (month) => repos.budgets.listProgressByMonth(month),
      upsert: (input) => repos.budgets.upsert(input),
      softDelete: (id) => repos.budgets.softDelete(id),
    },
    recurring: {
      list: () => repos.recurring.list(),
      create: (input) => repos.recurring.create(input),
      update: (id, patch) => repos.recurring.update(id, patch),
      softDelete: (id) => repos.recurring.softDelete(id),
      generateDue: (upToDate) => repos.recurring.generateDueTransactions(upToDate),
    },
    goals: {
      listWithProgress: async () => {
        const goals = await repos.goals.list();
        const today = clock.today();
        return goals.map((g) => calculateGoalProgress(g, today));
      },
      create: (input) => repos.goals.create(input),
      update: (id, patch) => repos.goals.update(id, patch),
      contribute: (id, deltaMinor) => repos.goals.addContribution(id, deltaMinor),
      softDelete: (id) => repos.goals.softDelete(id),
    },
    housing: {
      listAgreements: () => repos.housing.listAgreements(),
      createAgreement: (input) => repos.housing.createAgreement(input),
      updateAgreement: (id, input) => repos.housing.updateAgreement(id, input),
      deleteAgreement: (id) => repos.housing.deleteAgreement(id),
      createChargeDefinition: (input) => repos.housing.createChargeDefinition(input),
      updateChargeDefinition: (id, patch) => repos.housing.updateChargeDefinition(id, patch),
      deleteChargeDefinition: (id) => repos.housing.deleteChargeDefinition(id),
      listChargeDefinitions: (agreementId) => repos.housing.listChargeDefinitions(agreementId),
      createDraftBill: (input) => repos.housing.createDraftBill(input),
      updateBill: (billId, patch) => repos.housing.updateBill(billId, patch),
      deleteBill: (billId) => repos.housing.deleteBill(billId),
      replaceDraftBillItems: (billId, items) =>
        repos.housing.replaceDraftBillItems(billId, [...items]),
      listBills: (agreementId) => repos.housing.listBills(agreementId),
      listBillItems: (billId) => repos.housing.listBillItems(billId),
      issueBill: (billId) => repos.housing.issueBill(billId),
      recordPayment: (input) => repos.housing.recordPayment(input),
      listPayments: (billId) => repos.housing.listPayments(billId),
      createDeposit: (input) => repos.housing.createDeposit(input),
      applyPrepaidRentCredit: (input) => repos.housing.applyPrepaidRentCredit(input),
      listDeposits: (agreementId) => repos.housing.listDeposits(agreementId),
      deleteDeposit: (id) => repos.housing.deleteDeposit(id),
      recordMeterReading: (input) => repos.housing.recordMeterReading(input),
      listMeterReadings: (chargeDefinitionId) =>
        repos.housing.listMeterReadings(chargeDefinitionId),
      allocatePayment: (input) => repos.housing.allocatePayment(input),
      importRecommendedAgreements: () => repos.housing.importRecommendedAgreements(),
    },
    migration: {
      previewLegacyCategories: () => repos.migration.previewLegacyCategoryMigration(),
      applyLegacyCategoryBatch: (decisions) =>
        repos.migration.applyLegacyCategoryBatch({ decisions }),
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
        return {
          totals,
          breakdown,
          trends,
          topMerchants,
          forecast: calculateMonthForecast({
            today: clock.today(),
            accounts,
            transactions: allTxs,
            recurringRules: rules,
          }),
          anomalies: detectAnomaliesAndSubscriptions(allTxs),
          netWorthTimeline: calculateNetWorthTimeline(accounts, allTxs, month, 6),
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
        const aggregates = buildMonthlySummaryAggregates({
          month,
          transactions: allTxs,
          categoryNamesById: Object.fromEntries(categories.map((c) => [c.id, c.name])),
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
        const res = await runFinanceChat({
          question,
          data: { accounts, categories, transactions: allTxs },
        });
        return { answer: res.answer };
      },
      parseReceiptText: async (rawText) => parseReceiptText(rawText, clock.today()),
      parseSmsAlert: async (rawText) => parseSmsNotificationAlert(rawText, clock.today()),
    },
    settings: {
      getAll: () => repos.settings.getAll(),
      set: (key, value) => repos.settings.set(key, value),
    },
    localData: {
      clear: () => repos.localData.clear(),
    },
    sync: {
      getStatus: async (): Promise<SyncStatusSnapshot> => {
        const pendingCount = await repos.changeLog.countUnpushed();
        return { ...syncClient.getStatus(), pendingCount };
      },
      syncNow: () => syncClient.syncNow(),
      dismissConflictWarnings: async () => {
        syncClient.dismissConflictWarnings();
      },
    },
    backup: {
      exportBase64: async (passphrase) => {
        const bytes = await createEncryptedBackup(options.connection.db, passphrase, clock.now());
        return bytesToBase64(bytes);
      },
      verifyBase64: async (base64Payload, passphrase) => {
        const bytes = base64ToBytes(base64Payload);
        const summary = await verifyEncryptedBackup(bytes, passphrase);
        return {
          transactions: summary.transactions,
          accounts: summary.accounts,
          categories: summary.categories,
          exportedAt: summary.exportedAt,
        };
      },
      restoreBase64: async (base64Payload, passphrase) => {
        const bytes = base64ToBytes(base64Payload);
        const summary = await restoreEncryptedBackup(options.connection.db, bytes, passphrase);
        return { transactions: summary.transactions, accounts: summary.accounts };
      },
    },
    auth: {
      getState: async () => {
        const [token, email] = await Promise.all([getToken(), storage.get(AUTH_EMAIL_KEY)]);
        return { signedIn: Boolean(token), email, deviceId };
      },
      listDevices: async () => {
        const token = await getToken();
        if (!token) return [];
        const res = await performMobileFetch(`${baseUrl}/api/devices`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          throw new Error(await extractMobileApiError(res, `Failed to fetch devices (${res.status}).`));
        }
        const data = (await res.json()) as {
          devices: {
            id: string;
            name: string;
            platform: string;
            lastSeenAt: string;
            revokedAt: string | null;
          }[];
        };
        return data.devices;
      },
      renameDevice: async (targetDeviceId, name) => {
        const token = await getToken();
        if (!token) throw new Error('Sign in required to rename a device');
        const res = await performMobileFetch(`${baseUrl}/api/devices`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ deviceId: targetDeviceId, name }),
        });
        if (!res.ok) {
          throw new Error(await extractMobileApiError(res, `Failed to rename device (${res.status}).`));
        }
      },
      revokeDevice: async (targetDeviceId) => {
        const token = await getToken();
        if (!token) throw new Error('Sign in required to revoke a device');
        const res = await performMobileFetch(
          `${baseUrl}/api/devices?deviceId=${encodeURIComponent(targetDeviceId)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          },
        );
        if (!res.ok) {
          throw new Error(await extractMobileApiError(res, `Failed to revoke device (${res.status}).`));
        }
      },
      signOutEverywhere: async () => {
        const token = await getToken();
        if (token) {
          await fetch(`${baseUrl}/api/devices?all=true`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => undefined);
        }
        await storage.remove(AUTH_TOKEN_KEY);
        await storage.remove(AUTH_EMAIL_KEY);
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
        const res = await performMobileFetch(`${baseUrl}/api/auth/sign-up`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, password, name: cleanName }),
        });
        if (!res.ok) {
          throw new Error(await extractMobileApiError(res, `Sign up failed (${res.status}).`));
        }
        const data = (await res.json()) as { token: string; user: { email: string } };
        await storage.set(AUTH_TOKEN_KEY, data.token);
        await storage.set(AUTH_EMAIL_KEY, data.user.email);
        await fetch(`${baseUrl}/api/devices`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${data.token}`,
          },
          body: JSON.stringify({ deviceId, name: 'Tallyo Mobile', platform: 'mobile' }),
        }).catch(() => undefined);
        return { email: data.user.email };
      },
      signIn: async (email, password) => {
        const cleanEmail = email.trim();
        if (!cleanEmail || !password) {
          throw new Error('Please enter both your email and password.');
        }
        const res = await performMobileFetch(`${baseUrl}/api/auth/sign-in`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, password }),
        });
        if (!res.ok) {
          throw new Error(await extractMobileApiError(res, `Sign in failed (${res.status}).`));
        }
        const data = (await res.json()) as { token: string; user: { email: string } };
        await storage.set(AUTH_TOKEN_KEY, data.token);
        await storage.set(AUTH_EMAIL_KEY, data.user.email);
        await fetch(`${baseUrl}/api/devices`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${data.token}`,
          },
          body: JSON.stringify({ deviceId, name: 'Tallyo Mobile', platform: 'mobile' }),
        }).catch(() => undefined);
        return { email: data.user.email };
      },
      signOut: async () => {
        const token = await getToken();
        if (token) {
          await fetch(`${baseUrl}/api/auth/sign-out`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => undefined);
        }
        await storage.remove(AUTH_TOKEN_KEY);
        await storage.remove(AUTH_EMAIL_KEY);
      },
      requestPasswordReset: async (email) => {
        const cleanEmail = email.trim();
        if (!cleanEmail) {
          throw new Error('Please enter your account email address.');
        }
        const res = await performMobileFetch(`${baseUrl}/api/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail }),
        });
        if (!res.ok) {
          throw new Error(
            await extractMobileApiError(res, `Password reset request failed (${res.status}).`),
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
        const res = await performMobileFetch(`${baseUrl}/api/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: cleanToken, newPassword }),
        });
        if (!res.ok) {
          throw new Error(
            await extractMobileApiError(res, `Password reset failed (${res.status}).`),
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
          deviceName: 'Tallyo Mobile',
          oneTimeCode,
          wrappedKeyHint: `device:${deviceId.slice(0, 8)}`,
          nowMs: clock.now(),
        });
        pendingPairingPayloads.set(res.payload.pairingId, res.payload);
        return res;
      },
      verifyPairingCode: async (qrText, code) => {
        try {
          if (qrText.startsWith('tallyo://pair')) {
            const parsedUrl = new URL(qrText);
            const pairingId = parsedUrl.searchParams.get('id');
            const cached = pairingId ? pendingPairingPayloads.get(pairingId) : undefined;
            if (!cached) return false;
            return verifyPairingPayloadCode(cached, code, clock.now());
          }
          const parsed = JSON.parse(qrText) as {
            payload?: Parameters<typeof verifyPairingPayloadCode>[0];
          };
          if (!parsed.payload) return false;
          return verifyPairingPayloadCode(parsed.payload, code, clock.now());
        } catch {
          return false;
        }
      },
    },
  };
}
