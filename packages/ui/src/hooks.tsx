import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from 'react';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  Account,
  AnomalyReport,
  Budget,
  BudgetProgress,
  CashflowAnalysisReport,
  Category,
  CsvColumnMapping,
  CsvImportPreview,
  DevicePairingPayload,
  ExpenseCanvasAnalytics,
  FinancialCalendarEvent,
  Goal,
  GoalProgress,
  HousingReconciliationCandidate,
  MerchantRule,
  MonthForecast,
  NetWorthPoint,
  RecurringRule,
  Transaction,
} from '@tallyo/core';
import type {
  AccountWithBalance,
  CategoryBreakdownItem,
  CreateAccountInput,
  CreateCategoryInput,
  CreateRecurringRuleInput,
  CreateTransactionInput,
  CreateTransferInput,
  LegacyMigrationPreview,
  MonthTotals,
  ReceiptAttachmentRecord,
  SearchTransactionsFilter,
  SearchTransactionsResult,
  TopMerchantItem,
  TrendPoint,
  UpdateAccountInput,
  UpdateTransactionInput,
} from '@tallyo/db';
import type { SyncStatusSnapshot } from '@tallyo/sync';
import type {
  CategorizationResult,
  NlDraftTransaction,
  ReceiptDraft,
  SmsParsedTransactionDraft,
} from '@tallyo/ai';

export type HousingBillingMode =
  'month_end_current_period' | 'month_start_previous_utilities' | 'custom' | 'unconfigured';
export type HousingPricingMode =
  'fixed' | 'metered' | 'quantity' | 'per_day' | 'per_person' | 'per_item';
export interface HousingAgreement {
  id: string;
  propertyName: string;
  address: string | null;
  occupancyType: 'rental' | 'pg' | 'other';
  status: 'draft' | 'active' | 'notice_given' | 'vacated' | 'closed';
  startOn: string | null;
  endOn: string | null;
  rentDueDay: number | null;
  billingCycleMode: HousingBillingMode;
  billingCycleConfirmed: boolean;
  billingIssueTiming: string;
  billingIssueDay: number | null;
  rentPeriodOffsetMonths: number;
  meteredPeriodOffsetMonths: number;
  defaultDueAfterDays: number | null;
  monthlyRentMinor: number;
  securityDepositDueMinor: number;
  currency: string;
  notes: string | null;
}

/** Pick only writable agreement fields accepted by strict IPC create/update schemas. */
export function toHousingAgreementWriteInput(
  existing: HousingAgreement,
  overrides: Partial<Omit<HousingAgreement, 'id'>> = {},
): Omit<HousingAgreement, 'id'> {
  return {
    propertyName: overrides.propertyName ?? existing.propertyName,
    address: overrides.address !== undefined ? overrides.address : existing.address,
    occupancyType: overrides.occupancyType ?? existing.occupancyType,
    status: overrides.status ?? existing.status,
    startOn: overrides.startOn !== undefined ? overrides.startOn : existing.startOn,
    endOn: overrides.endOn !== undefined ? overrides.endOn : existing.endOn,
    rentDueDay: overrides.rentDueDay !== undefined ? overrides.rentDueDay : existing.rentDueDay,
    billingCycleMode: overrides.billingCycleMode ?? existing.billingCycleMode,
    billingCycleConfirmed: overrides.billingCycleConfirmed ?? existing.billingCycleConfirmed,
    billingIssueTiming: overrides.billingIssueTiming ?? existing.billingIssueTiming,
    billingIssueDay:
      overrides.billingIssueDay !== undefined
        ? overrides.billingIssueDay
        : existing.billingIssueDay,
    rentPeriodOffsetMonths: overrides.rentPeriodOffsetMonths ?? existing.rentPeriodOffsetMonths,
    meteredPeriodOffsetMonths:
      overrides.meteredPeriodOffsetMonths ?? existing.meteredPeriodOffsetMonths,
    defaultDueAfterDays:
      overrides.defaultDueAfterDays !== undefined
        ? overrides.defaultDueAfterDays
        : existing.defaultDueAfterDays,
    monthlyRentMinor: overrides.monthlyRentMinor ?? existing.monthlyRentMinor,
    securityDepositDueMinor: overrides.securityDepositDueMinor ?? existing.securityDepositDueMinor,
    currency: overrides.currency ?? existing.currency,
    notes: overrides.notes !== undefined ? overrides.notes : existing.notes,
  };
}
export interface HousingChargeDefinition {
  id: string;
  agreementId: string;
  code: string;
  name: string;
  pricingMode: HousingPricingMode;
  unitCode: 'flat' | 'unit' | 'kwh' | 'litre' | 'cylinder' | 'day' | 'person' | 'item' | 'month';
  rateMinor: number;
  categoryId: string | null;
  isActive: boolean;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  servicePeriodOffsetMonths: number | null;
}
export interface HousingBill {
  id: string;
  agreementId: string;
  periodStart: string;
  periodEnd: string;
  billingMonth: string | null;
  invoiceOn: string | null;
  rentPeriodStart: string | null;
  rentPeriodEnd: string | null;
  utilityPeriodStart: string | null;
  utilityPeriodEnd: string | null;
  dueOn: string | null;
  status: string;
  currency: string;
  totalMinor: number;
  paidMinor: number;
}
export interface HousingBillItem {
  id: string;
  billId: string;
  chargeDefinitionId: string | null;
  name: string;
  pricingMode: HousingPricingMode;
  unitCode: string;
  servicePeriodStart: string | null;
  servicePeriodEnd: string | null;
  servicePeriodOffsetMonths: number | null;
  quantityMilli: number | null;
  previousReadingMilli: number | null;
  currentReadingMilli: number | null;
  rateMinor: number;
  calculatedAmountMinor: number;
  manualAmountMinor: number | null;
  amountMinor: number;
  isManualOverride: boolean;
  overrideReason: string | null;
  categoryId: string | null;
  calculationSnapshotJson: string;
}
export interface HousingPayment {
  id: string;
  billId: string;
  paidOn: string;
  amountMinor: number;
  paidBy: string | null;
  paymentMethod: string | null;
  notes: string | null;
}
export interface HousingReportSummary {
  month: string;
  billedMinor: number;
  outstandingMinor: number;
  receivedMinor: number;
  prepaidRentAppliedMinor: number;
  refundableDepositAssetMinor: number;
  prepaidRentAssetMinor: number;
}
export interface HousingDeposit {
  id: string;
  agreementId: string;
  depositType: string;
  dueMinor: number;
  paidMinor: number;
  refundedMinor: number;
  retainedMinor: number;
  appliedMinor: number;
  paidOn: string | null;
  notes: string | null;
}

/** Unified client bridge implemented by Desktop Electron IPC and Mobile local SQLite repositories. */
export interface TallyoClientBridge {
  security?: {
    setLocked(locked: boolean): Promise<void>;
  };
  notifications?: {
    show(input: { title: string; body: string }): Promise<void>;
  };
  accounts: {
    listWithBalances(includeArchived?: boolean): Promise<AccountWithBalance[]>;
    create(input: CreateAccountInput): Promise<Account>;
    update(id: string, patch: UpdateAccountInput): Promise<Account>;
    softDelete(id: string): Promise<Account>;
  };
  categories: {
    list(): Promise<Category[]>;
    create(input: CreateCategoryInput): Promise<Category>;
    softDelete(id: string, reassignToCategoryId?: string): Promise<Category>;
  };
  transactions: {
    search(filter: SearchTransactionsFilter): Promise<SearchTransactionsResult>;
    create(input: CreateTransactionInput): Promise<Transaction>;
    update(id: string, patch: UpdateTransactionInput): Promise<Transaction>;
    softDelete(id: string): Promise<Transaction[]>;
    bulkUpdateCategory(
      ids: readonly string[],
      categoryId: string | null,
    ): Promise<{ updatedCount: number }>;
    bulkSoftDelete(ids: readonly string[]): Promise<{ deletedCount: number }>;
    listTrash(limit?: number): Promise<Transaction[]>;
    restore(id: string): Promise<Transaction[]>;
    permanentlyDelete(id: string): Promise<{ deletedCount: number }>;
    createTransfer(
      input: CreateTransferInput,
    ): Promise<{ outgoing: Transaction; incoming: Transaction }>;
    exportCsv(): Promise<string>;
    previewCsv(
      csvText: string,
      preset: 'tallyo' | 'hdfc' | 'icici' | 'sbi' | 'upi',
      accountId: string,
    ): Promise<CsvImportPreview>;
    previewCsvCustom(
      csvText: string,
      mapping: CsvColumnMapping,
      accountId: string,
    ): Promise<CsvImportPreview>;
    importCsv(
      csvText: string,
      preset: 'tallyo' | 'hdfc' | 'icici' | 'sbi' | 'upi',
      accountId: string,
    ): Promise<{ insertedCount: number; duplicatesCount: number; insertedIds: string[] }>;
    importCsvCustom(
      csvText: string,
      mapping: CsvColumnMapping,
      accountId: string,
    ): Promise<{ insertedCount: number; duplicatesCount: number; insertedIds: string[] }>;
  };
  receipts: {
    attach(input: {
      transactionId: string;
      imageBytesBase64: string;
      extractedText?: string | null;
    }): Promise<void>;
    getByTransactionId(transactionId: string): Promise<{ imageBytes: string | null } | null>;
    removeByTransactionId(transactionId: string): Promise<void>;
    listAll?(limit?: number): Promise<ReceiptAttachmentRecord[]>;
  };
  splits?: {
    create(input: {
      accountId: string;
      totalMinor: number;
      occurredOn: string;
      currency?: string;
      merchant?: string | null;
      note?: string | null;
      lines: readonly { categoryId: string | null; amountMinor: number; note?: string | null }[];
    }): Promise<{
      group: { id: string; totalMinor: number; merchant: string | null; occurredOn: string };
      lines: Transaction[];
    }>;
    getById(id: string): Promise<{
      group: {
        id: string;
        accountId: string;
        totalMinor: number;
        occurredOn: string;
        merchant: string | null;
        note: string | null;
      };
      lines: Transaction[];
    } | null>;
  };
  merchantRules: {
    list(): Promise<MerchantRule[]>;
    upsert(input: { pattern: string; categoryId: string }): Promise<MerchantRule>;
    update(
      id: string,
      patch: { pattern?: string; categoryId?: string; hits?: number },
    ): Promise<MerchantRule>;
    softDelete(id: string): Promise<MerchantRule>;
    applyToPast(id: string): Promise<{ matchedCount: number }>;
  };
  activity: {
    listRecent(
      days?: number,
    ): Promise<{ seq: number; tableName: string; rowId: string; op: string; createdAt: number }[]>;
  };
  budgets: {
    listProgressByMonth(month: string): Promise<BudgetProgress[]>;
    upsert(input: {
      categoryId: string;
      month: string;
      limitMinor: number;
      rollover?: boolean;
    }): Promise<Budget>;
    softDelete(id: string): Promise<Budget>;
  };
  recurring: {
    list(): Promise<RecurringRule[]>;
    create(input: CreateRecurringRuleInput): Promise<RecurringRule>;
    update?(
      id: string,
      patch: {
        merchant?: string | null;
        amountMinor?: number;
        frequency?: RecurringRule['frequency'];
        nextDueOn?: string;
        endsOn?: string | null;
      },
    ): Promise<RecurringRule>;
    softDelete(id: string): Promise<RecurringRule>;
    generateDue(upToDate?: string): Promise<Transaction[]>;
  };
  goals: {
    listWithProgress(): Promise<GoalProgress[]>;
    create(input: {
      name: string;
      targetMinor: number;
      savedMinor?: number;
      dueOn?: string | null;
    }): Promise<Goal>;
    update(
      id: string,
      patch: {
        name?: string;
        targetMinor?: number;
        savedMinor?: number;
        dueOn?: string | null;
      },
    ): Promise<Goal>;
    contribute(id: string, deltaMinor: number): Promise<Goal>;
    softDelete(id: string): Promise<Goal>;
  };
  housing?: {
    listAgreements(): Promise<HousingAgreement[]>;
    createAgreement(
      input: Partial<Omit<HousingAgreement, 'id'>> &
        Pick<HousingAgreement, 'propertyName' | 'occupancyType'>,
    ): Promise<HousingAgreement>;
    updateAgreement(
      id: string,
      input: Partial<Omit<HousingAgreement, 'id'>> &
        Pick<HousingAgreement, 'propertyName' | 'occupancyType'>,
    ): Promise<HousingAgreement>;
    deleteAgreement?(id: string): Promise<HousingAgreement>;
    createChargeDefinition(
      input: Omit<HousingChargeDefinition, 'id' | 'isActive'> & { notes?: string | null },
    ): Promise<HousingChargeDefinition>;
    updateChargeDefinition?(
      id: string,
      patch: Partial<
        Pick<
          HousingChargeDefinition,
          | 'name'
          | 'pricingMode'
          | 'unitCode'
          | 'rateMinor'
          | 'effectiveFrom'
          | 'effectiveTo'
          | 'servicePeriodOffsetMonths'
        >
      > & { notes?: string | null },
    ): Promise<HousingChargeDefinition>;
    deleteChargeDefinition?(id: string): Promise<HousingChargeDefinition>;
    listChargeDefinitions(agreementId: string): Promise<HousingChargeDefinition[]>;
    createDraftBill(input: {
      agreementId: string;
      billingMonth: string;
      dueOn?: string | null;
      notes?: string | null;
    }): Promise<HousingBill>;
    updateBill?(
      billId: string,
      patch: { invoiceOn?: string | null; dueOn?: string | null; notes?: string | null },
    ): Promise<HousingBill>;
    deleteBill?(billId: string): Promise<HousingBill>;
    replaceDraftBillItems(
      billId: string,
      items: readonly Omit<HousingBillItem, 'id' | 'billId'>[],
    ): Promise<HousingBillItem[]>;
    listBills(agreementId: string): Promise<HousingBill[]>;
    listBillItems(billId: string): Promise<HousingBillItem[]>;
    issueBill(billId: string): Promise<HousingBill>;
    recordPayment(input: {
      billId: string;
      paidOn: string;
      amountMinor: number;
      paidBy?: string | null;
      paymentMethod?: string | null;
      notes?: string | null;
      allocation?: { billItemId: string; amountMinor: number } | null;
    }): Promise<HousingPayment>;
    listPayments(billId: string): Promise<HousingPayment[]>;
    createDeposit(input: {
      agreementId: string;
      depositType?: 'security' | 'key' | 'utility' | 'prepaid_rent' | 'other';
      dueMinor?: number;
      paidMinor?: number;
      paidOn?: string | null;
      notes?: string | null;
    }): Promise<HousingDeposit>;
    applyPrepaidRentCredit(input: {
      depositId: string;
      billId: string;
      billItemId: string;
      amountMinor: number;
      appliedOn: string;
    }): Promise<HousingPayment>;
    listDeposits(agreementId: string): Promise<HousingDeposit[]>;
    deleteDeposit?(id: string): Promise<HousingDeposit>;
    recordMeterReading?(input: {
      agreementId: string;
      chargeDefinitionId: string;
      readingOn: string;
      readingMilli: number;
      note?: string | null;
    }): Promise<{
      id: string;
      chargeDefinitionId: string;
      readingOn: string;
      readingMilli: number;
      note: string | null;
    }>;
    listMeterReadings?(chargeDefinitionId: string): Promise<
      {
        id: string;
        chargeDefinitionId: string;
        readingOn: string;
        readingMilli: number;
        note: string | null;
      }[]
    >;
    allocatePayment?(input: {
      paymentId: string;
      billItemId: string;
      amountMinor: number;
    }): Promise<unknown>;
    importRecommendedAgreements?(): Promise<{
      createdCount: number;
      agreements: HousingAgreement[];
    }>;
  };
  migration?: {
    previewLegacyCategories(): Promise<LegacyMigrationPreview>;
    applyLegacyCategoryBatch(
      decisions: readonly { transactionId: string; categoryId: string }[],
    ): Promise<{ updatedCount: number }>;
    listHistoricalHousingReconciliation(): Promise<HousingReconciliationCandidate[]>;
  };
  reports: {
    getDashboard(month: string): Promise<{
      totals: MonthTotals;
      breakdown: CategoryBreakdownItem[];
      trends: TrendPoint[];
      topMerchants: TopMerchantItem[];
      forecast: MonthForecast;
      anomalies: AnomalyReport;
      netWorthTimeline: NetWorthPoint[];
      housing?: HousingReportSummary;
    }>;
    getCanvas(scopeMonth?: string): Promise<ExpenseCanvasAnalytics>;
    getCashflow?(month: string): Promise<CashflowAnalysisReport>;
    getCalendar?(month: string): Promise<FinancialCalendarEvent[]>;
  };
  ai: {
    suggestCategory(merchant: string, amountMinor: number): Promise<CategorizationResult>;
    parseNaturalLanguage(message: string): Promise<NlDraftTransaction>;
    generateMonthlySummary(month: string): Promise<{ text: string }>;
    askChat(question: string): Promise<{ answer: string }>;
    parseReceiptText?(rawText: string): Promise<ReceiptDraft>;
    parseSmsAlert?(rawText: string): Promise<SmsParsedTransactionDraft | null>;
    ocrReceipt?(imageBytesBase64: string): Promise<{
      merchant: string | null;
      occurredOn: string;
      amountMinor: number | null;
      rawText: string;
    }>;
  };
  settings: {
    getAll(): Promise<Record<string, string>>;
    set(key: string, value: string): Promise<void>;
  };
  localData: {
    clear(): Promise<void>;
  };
  sync: {
    getStatus(): Promise<SyncStatusSnapshot>;
    syncNow(): Promise<{ pushed: number; pulled: number }>;
    dismissConflictWarnings?(): Promise<void>;
  };
  backup: {
    exportBase64(passphrase: string): Promise<string>;
    verifyBase64(
      base64Payload: string,
      passphrase: string,
    ): Promise<{ transactions: number; accounts: number; categories: number; exportedAt: number }>;
    restoreBase64(
      base64Payload: string,
      passphrase: string,
    ): Promise<{ transactions: number; accounts: number }>;
    pickScheduledFolder?(): Promise<string | null>;
    runScheduledNow?(passphrase: string): Promise<{ filePath: string; prunedCount: number } | null>;
    scheduleForSession?(passphrase: string | null): Promise<boolean>;
    scheduleStatus?(): Promise<boolean>;
  };
  auth: {
    getState(): Promise<{ signedIn: boolean; email: string | null; deviceId: string }>;
    signUp(email: string, password: string, name?: string): Promise<{ email: string }>;
    signIn(email: string, password: string): Promise<{ email: string }>;
    signOut(): Promise<void>;
    requestPasswordReset?(email: string): Promise<{ message: string }>;
    resetPassword?(token: string, newPassword: string): Promise<{ message: string }>;
    listDevices(): Promise<
      { id: string; name: string; platform: string; lastSeenAt: string; revokedAt: string | null }[]
    >;
    renameDevice(deviceId: string, name: string): Promise<void>;
    revokeDevice(deviceId: string): Promise<void>;
    signOutEverywhere(): Promise<void>;
    createPairingCode?(
      oneTimeCode: string,
    ): Promise<{ payload: DevicePairingPayload; qrText: string }>;
    verifyPairingCode?(qrText: string, code: string): Promise<boolean>;
  };
}

const TallyoBridgeContext = createContext<TallyoClientBridge | null>(null);

/** React context provider supplying TallyoClientBridge to shared hooks. */
export function TallyoBridgeProvider(props: { bridge: TallyoClientBridge; children: ReactNode }) {
  return (
    <TallyoBridgeContext.Provider value={props.bridge}>
      {props.children}
    </TallyoBridgeContext.Provider>
  );
}

/** Retrieve the injected TallyoClientBridge from context. */
export function useTallyoBridge(): TallyoClientBridge {
  const ctx = useContext(TallyoBridgeContext);
  if (!ctx) {
    throw new Error('useTallyoBridge must be used inside TallyoBridgeProvider');
  }
  return ctx;
}

/** Query accounts with derived balances. */
export function useAccounts(includeArchived = false): UseQueryResult<AccountWithBalance[]> {
  const bridge = useTallyoBridge();
  return useQuery({
    queryKey: ['accounts', includeArchived],
    queryFn: () => bridge.accounts.listWithBalances(includeArchived),
  });
}

/** Mutate to create a new account and invalidate dependent queries. */
export function useCreateAccount(): UseMutationResult<Account, Error, CreateAccountInput> {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input) => bridge.accounts.create(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['accounts'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['sync-status'] });
    },
  });
}

/** Query categories list. */
export function useCategories(): UseQueryResult<Category[]> {
  const bridge = useTallyoBridge();
  return useQuery({
    queryKey: ['categories'],
    queryFn: () => bridge.categories.list(),
  });
}

/** Query paginated and filtered transactions. */
export function useTransactionsSearch(
  filter: SearchTransactionsFilter,
): UseQueryResult<SearchTransactionsResult> {
  const bridge = useTallyoBridge();
  return useQuery({
    queryKey: ['transactions', filter],
    queryFn: () => bridge.transactions.search(filter),
  });
}

/** Mutate to create a transaction. */
export function useCreateTransaction(): UseMutationResult<
  Transaction,
  Error,
  CreateTransactionInput
> {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input) => bridge.transactions.create(input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['transactions'] });
      void qc.invalidateQueries({ queryKey: ['accounts'] });
      void qc.invalidateQueries({ queryKey: ['budgets'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['canvas'] });
      void qc.invalidateQueries({ queryKey: ['sync-status'] });
    },
  });
}

/** Mutate to update a transaction. */
export function useUpdateTransaction(): UseMutationResult<
  Transaction,
  Error,
  { id: string; patch: UpdateTransactionInput }
> {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }) => bridge.transactions.update(id, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['transactions'] });
      void qc.invalidateQueries({ queryKey: ['accounts'] });
      void qc.invalidateQueries({ queryKey: ['budgets'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['canvas'] });
      void qc.invalidateQueries({ queryKey: ['sync-status'] });
    },
  });
}

/** Mutate to soft-delete a transaction. */
export function useDeleteTransaction(): UseMutationResult<Transaction[], Error, string> {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => bridge.transactions.softDelete(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['transactions'] });
      void qc.invalidateQueries({ queryKey: ['accounts'] });
      void qc.invalidateQueries({ queryKey: ['budgets'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['canvas'] });
      void qc.invalidateQueries({ queryKey: ['sync-status'] });
    },
  });
}

/** Query monthly budget progress with rollover. */
export function useBudgetsProgress(month: string): UseQueryResult<BudgetProgress[]> {
  const bridge = useTallyoBridge();
  return useQuery({
    queryKey: ['budgets', month],
    queryFn: () => bridge.budgets.listProgressByMonth(month),
  });
}

/** Query savings goals with progress. */
export function useGoals(): UseQueryResult<GoalProgress[]> {
  const bridge = useTallyoBridge();
  return useQuery({
    queryKey: ['goals'],
    queryFn: () => bridge.goals.listWithProgress(),
  });
}

/** Query full dashboard metrics, forecast, anomalies, and net worth timeline. */
export function useDashboardReport(month: string) {
  const bridge = useTallyoBridge();
  return useQuery({
    queryKey: ['dashboard', month],
    queryFn: () => bridge.reports.getDashboard(month),
  });
}

/** Query Monthly Expense Tracker Canvas analytics scoped to ALL or a YYYY-MM month. */
export function useExpenseCanvas(scopeMonth = 'ALL'): UseQueryResult<ExpenseCanvasAnalytics> {
  const bridge = useTallyoBridge();
  return useQuery({
    queryKey: ['canvas', scopeMonth],
    queryFn: () => bridge.reports.getCanvas(scopeMonth),
  });
}

/** Query local application settings. */
export function useSettings(): UseQueryResult<Record<string, string>> {
  const bridge = useTallyoBridge();
  return useQuery({
    queryKey: ['settings'],
    queryFn: () => bridge.settings.getAll(),
  });
}

/** Query recurring transaction rules. */
export function useRecurringRules(): UseQueryResult<RecurringRule[]> {
  const bridge = useTallyoBridge();
  return useQuery({
    queryKey: ['recurring'],
    queryFn: () => bridge.recurring.list(),
  });
}

/** Query current offline-first sync status snapshot. */
export function useSyncStatus(): UseQueryResult<SyncStatusSnapshot> {
  const bridge = useTallyoBridge();
  return useQuery({
    queryKey: ['sync-status'],
    queryFn: () => bridge.sync.getStatus(),
    refetchInterval: 10_000,
  });
}

/** Options configuring automatic background sync (FR-09). */
export interface UseAutoSyncOptions {
  enabled: boolean;
  signedIn: boolean;
  pendingCount: number;
  syncStatus?: SyncStatusSnapshot | null;
  /** Increment on app foreground, window focus, or network reconnect to trigger an immediate pass. */
  triggerTick?: number;
  /** Periodic background sync interval in ms (defaults to 25s, inside the 30s FR-09 SLA). */
  intervalMs?: number;
  /** Debounce delay in ms before pushing newly created local changes. */
  debounceMs?: number;
}

/** Automatically sync on launch/sign-in, periodic ticks, foreground/online events, and local edits. */
export function useAutoSync(options: UseAutoSyncOptions): void {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();
  const {
    enabled,
    signedIn,
    pendingCount,
    syncStatus,
    triggerTick = 0,
    intervalMs = 25_000,
    debounceMs = 1_500,
  } = options;

  const inFlightRef = useRef(false);
  const wasActiveRef = useRef(false);
  const lastTriggerTickRef = useRef(triggerTick);
  const nextRetryAtRef = useRef<number | null>(null);
  nextRetryAtRef.current = syncStatus?.nextRetryAt ?? null;

  const runSync = useCallback(
    async (ignoreBackoff: boolean) => {
      if (!enabled || !signedIn || inFlightRef.current) return;
      if (!ignoreBackoff && nextRetryAtRef.current && nextRetryAtRef.current > Date.now()) {
        return;
      }
      inFlightRef.current = true;
      try {
        const res = await bridge.sync.syncNow();
        await qc.invalidateQueries({ queryKey: ['sync-status'] });
        if (res.pushed > 0 || res.pulled > 0) {
          await qc.invalidateQueries();
        }
      } catch {
        // Background sync errors are surfaced cleanly via useSyncStatus() without disrupting UX.
        await qc.invalidateQueries({ queryKey: ['sync-status'] }).catch(() => undefined);
      } finally {
        inFlightRef.current = false;
      }
    },
    [bridge, enabled, qc, signedIn],
  );

  // Initial sync on sign-in / launch + periodic 25s sync loop
  useEffect(() => {
    const active = enabled && signedIn;
    if (!active) {
      wasActiveRef.current = false;
      return;
    }
    if (!wasActiveRef.current) {
      wasActiveRef.current = true;
      void runSync(true);
    }
    const timer = setInterval(() => {
      void runSync(false);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [enabled, intervalMs, runSync, signedIn]);

  // Debounced push shortly after local edits land in change_log
  useEffect(() => {
    if (!enabled || !signedIn || pendingCount <= 0) return;
    const timer = setTimeout(() => {
      void runSync(false);
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [debounceMs, enabled, pendingCount, runSync, signedIn]);

  // Immediate sync on foreground/focus/reconnect signal
  useEffect(() => {
    if (triggerTick === lastTriggerTickRef.current) return;
    lastTriggerTickRef.current = triggerTick;
    if (enabled && signedIn) {
      void runSync(true);
    }
  }, [enabled, runSync, signedIn, triggerTick]);
}

/** Query current cloud authentication state. */
export function useAuthState() {
  const bridge = useTallyoBridge();
  return useQuery({
    queryKey: ['auth-state'],
    queryFn: () => bridge.auth.getState(),
  });
}

/** Query user-learned merchant categorization rules. */
export function useMerchantRules(): UseQueryResult<MerchantRule[]> {
  const bridge = useTallyoBridge();
  return useQuery({
    queryKey: ['merchant-rules'],
    queryFn: () => bridge.merchantRules.list(),
  });
}

/** Query soft-deleted transactions sitting in Trash. */
export function useTrashTransactions(limit = 100): UseQueryResult<Transaction[]> {
  const bridge = useTallyoBridge();
  return useQuery({
    queryKey: ['trash-transactions', limit],
    queryFn: () => bridge.transactions.listTrash(limit),
  });
}

/** Query recent local change_log activity entries. */
export function useRecentActivity(days = 30) {
  const bridge = useTallyoBridge();
  return useQuery({
    queryKey: ['activity-log', days],
    queryFn: () => bridge.activity.listRecent(days),
  });
}
