import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  DEFAULT_SAVED_VIEWS,
  addDays,
  buildLocalAlerts,
  buildMerchantAutocompleteIndex,
  buildNoteAutocompleteIndex,
  buildOnboardingChecklist,
  buildRepeatLastDraft,
  buildSyntheticDemoDataset,
  filterAutocompleteSuggestions,
  formatDate,
  formatMoney,
  guestSessionExpiresAt,
  isGuestSessionExpired,
  isDateInLockedMonth,
  parseAppLockConfigJson,
  parseImportBatchesJson,
  parseLockedMonthsJson,
  parseMoney,
  parseMoneyExpression,
  parseQuickTemplatesJson,
  parseReviewInboxJson,
  parseSubscriptionPlansJson,
  parseSavedViewsJson,
  prependImportBatch,
  removeImportBatch,
  removeQuickTemplate,
  removeSavedView,
  serializeImportBatchesJson,
  serializeQuickTemplatesJson,
  serializeSavedViewsJson,
  toLocalDateString,
  upsertQuickTemplate,
  upsertSubscriptionPlan,
  upsertSavedView,
  type AccountType,
  type AutocompleteSuggestion,
  type CsvColumnMapping,
  type CsvImportPreview,
  type QuickTemplate,
  type RecurringFrequency,
  type SavedFilterView,
  type Transaction,
} from '@tallyo/core';
import type { AccountWithBalance } from '@tallyo/db';
import {
  budgetLevel,
  useAccounts,
  useAuthState,
  useBudgetsProgress,
  useCategories,
  useCreateAccount,
  useCreateTransaction,
  useDashboardReport,
  useDeleteTransaction,
  useGoals,
  useRecentActivity,
  useRecurringRules,
  useSettings,
  useSyncStatus,
  useTallyoBridge,
  useTransactionsSearch,
  useTrashTransactions,
  useUiStore,
  useUpdateTransaction,
  type TallyoTab,
  type ThemeName,
  type TallyoClientBridge,
} from '@tallyo/ui';
import { useQueryClient } from '@tanstack/react-query';
import { subscribeDesktopQuickAdd, subscribeDesktopSystemLock } from './bridge.js';
import { CanvasView } from './CanvasView.js';
import {
  CommandPaletteModal,
  KeyboardCheatSheetModal,
  type CommandActionItem,
} from './CommandAndHelpModals.js';
import { InboxAndDropPanel } from './InboxAndDropPanel.js';
import { LockScreenOverlay } from './LockScreenOverlay.js';
import { MerchantRulesPanel } from './MerchantRulesPanel.js';
import { TrustSettingsPanel } from './TrustSettingsPanel.js';
import { SubscriptionManagerPanel } from './SubscriptionManagerPanel.js';
import { UnderstandActPanel } from './UnderstandActPanel.js';
import { HousingManagerPanel } from './HousingManagerPanel.js';
import {
  CashflowAnalysisPanel,
  DocumentVaultPanel,
  FinancialCalendarPanel,
  LegacyMigrationPanel,
  SplitTransactionModal,
} from './CommandScreensPanel.js';

const TABS: readonly { id: TallyoTab; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'inbox', label: 'Inbox' },
  { id: 'canvas', label: 'Expense Canvas' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'budgets', label: 'Budgets & Recurring' },
  { id: 'categories', label: 'Categories' },
  { id: 'goals', label: 'Goals & Net Worth' },
  { id: 'housing', label: 'Housing Manager' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'cashflow', label: 'Cashflow' },
  { id: 'vault', label: 'Document Vault' },
  { id: 'reports', label: 'Reports & Trends' },
  { id: 'forecast', label: 'Forecast & Safe-to-spend' },
  { id: 'anomalies', label: 'Anomalies' },
  { id: 'subscriptions', label: 'Subscriptions' },
  { id: 'import-export', label: 'Import & Export' },
  { id: 'sync-backup', label: 'Sync & Backup' },
  { id: 'insights', label: 'Insights & Chat' },
  { id: 'finance-chat', label: 'Finance Chat' },
  { id: 'settings', label: 'Settings' },
];

const SIDEBAR_GROUPS: readonly { label: string; tabIds: readonly TallyoTab[] }[] = [
  { label: 'Home', tabIds: ['dashboard'] },
  { label: 'Activity', tabIds: ['transactions', 'inbox', 'canvas'] },
  { label: 'Plan', tabIds: ['budgets', 'goals', 'forecast', 'calendar', 'cashflow'] },
  { label: 'Property', tabIds: ['housing'] },
  {
    label: 'Insights',
    tabIds: ['reports', 'anomalies', 'subscriptions', 'insights', 'finance-chat'],
  },
  {
    label: 'Settings & Data',
    tabIds: ['accounts', 'categories', 'vault', 'import-export', 'sync-backup', 'settings'],
  },
];

function DesktopAccessGate(props: { bridge: TallyoClientBridge; onComplete: () => void }) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    try {
      setError(null);
      if (mode === 'forgot') {
        setError('Password reset is not connected to the server yet.');
        return;
      }
      if (mode === 'signup') await props.bridge.auth.signUp(email, password, name);
      else await props.bridge.auth.signIn(email, password);
      await props.bridge.settings.set('access_mode', 'signed-in');
      props.onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to continue');
    }
  };
  const continueAsGuest = async () => {
    const startedAt = Date.now();
    await props.bridge.settings.set('guest_started_at', String(startedAt));
    await props.bridge.settings.set('guest_expires_at', String(guestSessionExpiresAt(startedAt)));
    await props.bridge.settings.set('access_mode', 'guest');
    props.onComplete();
  };
  return (
    <div className="min-h-screen bg-base p-8 text-ink">
      <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-5xl items-center gap-8 md:grid-cols-2">
        <div className="rounded-3xl bg-surface p-10 shadow-xl">
          <h1 className="font-display text-4xl font-semibold text-accent-text">Tallyo</h1>
          <p className="mt-3 text-lg text-ink-2">A calmer way to understand your money.</p>
          <p className="mt-6 text-sm text-ink-muted">
            Private local-first finance tracking with sync only when you choose it.
          </p>
        </div>
        <div className="card space-y-4">
          <h2 className="text-2xl font-bold">
            {mode === 'signin'
              ? 'Welcome back'
              : mode === 'forgot'
                ? 'Reset your password'
                : 'Create your account'}
          </h2>
          {mode === 'forgot' ? (
            <p className="text-sm text-ink-muted">
              Enter your email to request a password reset link.
            </p>
          ) : null}
          {mode === 'signup' ? (
            <input
              className="input"
              placeholder="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          ) : null}
          <input
            className="input"
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {mode !== 'forgot' ? (
            <input
              className="input"
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <button type="button" className="btn btn-primary w-full" onClick={() => void submit()}>
            {mode === 'signin'
              ? 'Sign in'
              : mode === 'forgot'
                ? 'Request reset link'
                : 'Create account'}
          </button>
          {mode === 'signin' ? (
            <button
              type="button"
              className="w-full text-sm font-semibold text-accent-text"
              onClick={() => setMode('forgot')}
            >
              Forgot password?
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-secondary w-full"
            onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
          >
            {mode === 'signin' ? 'Create an account' : 'Back to sign in'}
          </button>
          <button
            type="button"
            className="w-full text-sm font-semibold text-accent-text"
            onClick={() => void continueAsGuest()}
          >
            Continue as guest · local data expires in 48 hours
          </button>
        </div>
      </div>
    </div>
  );
}

function getLocalToday(): string {
  return toLocalDateString(Date.now(), -new Date().getTimezoneOffset());
}

function getLocalYesterday(): string {
  return addDays(getLocalToday(), -1);
}

function getCalculatorPreview(expr: string): string | null {
  if (!/[+\-*/()]/.test(expr)) return null;
  try {
    return formatMoney(Math.abs(parseMoneyExpression(expr)));
  } catch {
    return null;
  }
}

/** Main Tallyo Desktop application component. */
export function DesktopApp() {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();
  const notifiedAlertIds = useRef<Set<string>>(new Set());
  const {
    activeTab,
    selectedMonth,
    theme,
    fontScale,
    quickAddOpen,
    searchQuery,
    searchAccountId,
    searchCategoryId,
    setActiveTab,
    setSelectedMonth,
    setTheme,
    setFontScale,
    setQuickAddOpen,
    setSearchQuery,
    setSearchAccountId,
    setSearchCategoryId,
  } = useUiStore();

  const [filterFromDate, setFilterFromDate] = useState('');
  const [filterToDate, setFilterToDate] = useState('');
  const [filterMinRupees, setFilterMinRupees] = useState('');
  const [filterMaxRupees, setFilterMaxRupees] = useState('');
  const [filterAbsMinRupees, setFilterAbsMinRupees] = useState('');
  const [filterUncategorizedOnly, setFilterUncategorizedOnly] = useState(false);
  const [activeSavedViewId, setActiveSavedViewId] = useState<string>('all');
  const [txSubView, setTxSubView] = useState<'ledger' | 'trash' | 'activity'>('ledger');
  const [selectedTxIds, setSelectedTxIds] = useState<string[]>([]);
  const [bulkCategoryId, setBulkCategoryId] = useState('');
  const [customViewName, setCustomViewName] = useState('');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [csvPreview, setCsvPreview] = useState<CsvImportPreview | null>(null);
  const [pageOffset, setPageOffset] = useState(0);
  const pageSize = 50;

  const parseOptionalMinor = (val: string): number | undefined => {
    const trimmed = val.trim();
    if (!trimmed) return undefined;
    try {
      return parseMoney(trimmed);
    } catch {
      return undefined;
    }
  };

  const [showArchivedAccounts, setShowArchivedAccounts] = useState(false);
  const allAccountsQuery = useAccounts(showArchivedAccounts);
  const accountsQuery = useAccounts(false);
  const categoriesQuery = useCategories();
  const dashboardQuery = useDashboardReport(selectedMonth);
  const budgetsQuery = useBudgetsProgress(selectedMonth);
  const recurringQuery = useRecurringRules();
  const goalsQuery = useGoals();
  const settingsQuery = useSettings();
  const syncStatusQuery = useSyncStatus();
  const authStateQuery = useAuthState();
  const [accessReady, setAccessReady] = useState(false);
  const [accessRequired, setAccessRequired] = useState(false);
  const trashQuery = useTrashTransactions(100);
  const activityQuery = useRecentActivity(30);
  const recentHistoryQuery = useTransactionsSearch({ limit: 200, offset: 0 });
  const searchResults = useTransactionsSearch({
    text: searchQuery || undefined,
    accountId: searchAccountId || undefined,
    categoryId: searchCategoryId || undefined,
    fromDate: filterFromDate || undefined,
    toDate: filterToDate || undefined,
    minAmountMinor: parseOptionalMinor(filterMinRupees),
    maxAmountMinor: parseOptionalMinor(filterMaxRupees),
    absMinAmountMinor: parseOptionalMinor(filterAbsMinRupees),
    uncategorizedOnly: filterUncategorizedOnly || undefined,
    limit: pageSize,
    offset: pageOffset,
  });

  const createAccount = useCreateAccount();
  const createTx = useCreateTransaction();
  const updateTx = useUpdateTransaction();
  const deleteTx = useDeleteTransaction();

  useEffect(() => {
    if (!settingsQuery.isSuccess || !authStateQuery.isSuccess) return;
    if (authStateQuery.data.signedIn) {
      setAccessRequired(false);
      setAccessReady(true);
      return;
    }
    const expiresAt = Number(settingsQuery.data?.guest_expires_at ?? 0);
    if (expiresAt > 0 && isGuestSessionExpired(expiresAt, Date.now())) {
      void bridge.localData.clear().then(() => qc.invalidateQueries());
      setAccessRequired(true);
    } else if (settingsQuery.data?.access_mode === 'guest' && expiresAt > Date.now()) {
      setAccessRequired(false);
    } else {
      setAccessRequired(true);
    }
    setAccessReady(true);
  }, [
    authStateQuery.data,
    authStateQuery.isSuccess,
    bridge,
    qc,
    settingsQuery.data,
    settingsQuery.isSuccess,
  ]);

  // Transaction modal state (add or edit)
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editingReceiptBase64, setEditingReceiptBase64] = useState<string | null>(null);
  const [txType, setTxType] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txMerchant, setTxMerchant] = useState('');
  const [txDate, setTxDate] = useState(() => getLocalToday());
  const [txAccountId, setTxAccountId] = useState('');
  const [txToAccountId, setTxToAccountId] = useState('');
  const [txCategoryId, setTxCategoryId] = useState('');
  const [txNote, setTxNote] = useState('');
  const [nlPhrase, setNlPhrase] = useState('');
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [suggestedCategoryHint, setSuggestedCategoryHint] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  useEffect(() => {
    if (!statusBanner) return;
    const timeoutId = window.setTimeout(() => setStatusBanner(null), 7000);
    return () => window.clearTimeout(timeoutId);
  }, [statusBanner]);

  useEffect(() => {
    const activeGroup = SIDEBAR_GROUPS.find((group) => group.tabIds.includes(activeTab));
    if (!activeGroup) return;
    setCollapsedGroups((current) => {
      if (!current.has(activeGroup.label)) return current;
      const next = new Set(current);
      next.delete(activeGroup.label);
      return next;
    });
  }, [activeTab]);

  // Account creation & edit form state
  const [newAccName, setNewAccName] = useState('');
  const [newAccType, setNewAccType] = useState<AccountType>('bank');
  const [newAccOpening, setNewAccOpening] = useState('0');
  const [editingAccount, setEditingAccount] = useState<AccountWithBalance | null>(null);
  const [editAccName, setEditAccName] = useState('');
  const [editAccType, setEditAccType] = useState<AccountType>('bank');
  const [editAccOpening, setEditAccOpening] = useState('0');

  // Budget & Recurring form state
  const [budgetCatId, setBudgetCatId] = useState('');
  const [budgetLimit, setBudgetLimit] = useState('');
  const [budgetRollover, setBudgetRollover] = useState(true);
  const [recMerchant, setRecMerchant] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recFreq, setRecFreq] = useState<RecurringFrequency>('monthly');
  const [recNextDueOn, setRecNextDueOn] = useState(() => getLocalToday());

  // Goal form state
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalDueOn, setGoalDueOn] = useState('');

  // CSV import state
  const [csvText, setCsvText] = useState('');
  const [csvPreset, setCsvPreset] = useState<
    'tallyo' | 'hdfc' | 'icici' | 'sbi' | 'upi' | 'custom'
  >('tallyo');
  const [customDateCol, setCustomDateCol] = useState('Date');
  const [customDateFmt, setCustomDateFmt] = useState<CsvColumnMapping['dateFormat']>('YYYY-MM-DD');
  const [customAmountCol, setCustomAmountCol] = useState('Amount');
  const [customDebitCol, setCustomDebitCol] = useState('');
  const [customCreditCol, setCustomCreditCol] = useState('');
  const [customMerchantCol, setCustomMerchantCol] = useState('Merchant');

  // Insights & chat state
  const [summaryText, setSummaryText] = useState('');
  const [chatQuestion, setChatQuestion] = useState('');
  const [chatAnswer, setChatAnswer] = useState('');

  // Category create & delete reassignment state
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryKind, setNewCategoryKind] = useState<'expense' | 'income'>('expense');
  const [newCategoryParentId, setNewCategoryParentId] = useState('');
  const [reassignTargetId, setReassignTargetId] = useState('');

  // Inline sub-category creator inside Quick Add / Edit modal
  const [inlineSubCatOpen, setInlineSubCatOpen] = useState(false);
  const [inlineSubCatParentId, setInlineSubCatParentId] = useState('');
  const [inlineSubCatName, setInlineSubCatName] = useState('');

  // Backup & Auth state in Settings
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupPayload, setBackupPayload] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [hideAmounts, setHideAmounts] = useState(false);
  const [appLocked, setAppLocked] = useState(false);
  const [unlockAnimating, setUnlockAnimating] = useState(false);
  const [hasCheckedInitialLock, setHasCheckedInitialLock] = useState(false);

  async function setAppLockState(nextLocked: boolean): Promise<void> {
    setAppLocked(nextLocked);
    try {
      await bridge.security?.setLocked(nextLocked);
    } catch (error) {
      setAppLocked(!nextLocked);
      reportError(error);
    }
  }

  const effectiveThemeName: ThemeName =
    theme === 'light'
      ? 'latte'
      : theme === 'system' &&
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-color-scheme: light)').matches
        ? 'latte'
        : 'mocha';
  const fontScaleClass =
    fontScale === 1.3
      ? 'font-scale-extra-large'
      : fontScale === 1.15
        ? 'font-scale-large'
        : 'font-scale-default';

  useEffect(() => {
    document.documentElement.dataset.theme = effectiveThemeName;
    document.documentElement.dataset.animations =
      settingsQuery.data?.animations_enabled === 'false' ? 'off' : 'on';
  }, [effectiveThemeName, settingsQuery.data?.animations_enabled]);

  useEffect(() => {
    const lockCfg = parseAppLockConfigJson(settingsQuery.data?.app_lock_config);
    if (!hasCheckedInitialLock && settingsQuery.isSuccess) {
      setHasCheckedInitialLock(true);
      if (lockCfg.enabled) {
        setAppLockState(true);
      }
    }
    if (!lockCfg.enabled) return;

    const unsubSystemLock = subscribeDesktopSystemLock(() => setAppLockState(true));
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        setAppLockState(true);
      }, lockCfg.idleTimeoutMinutes * 60_000);
    };
    resetIdleTimer();
    window.addEventListener('keydown', resetIdleTimer);
    window.addEventListener('mousedown', resetIdleTimer);
    return () => {
      unsubSystemLock();
      if (idleTimer) clearTimeout(idleTimer);
      window.removeEventListener('keydown', resetIdleTimer);
      window.removeEventListener('mousedown', resetIdleTimer);
    };
  }, [hasCheckedInitialLock, settingsQuery.isSuccess, settingsQuery.data?.app_lock_config]);

  useEffect(() => {
    return subscribeDesktopQuickAdd(() => {
      setEditingTx(null);
      setTxType('expense');
      setTxAmount('');
      setTxMerchant('');
      setTxDate(getLocalToday());
      setTxAccountId('');
      setTxToAccountId('');
      setTxCategoryId('');
      setTxNote('');
      setCategoryTouched(false);
      setSuggestedCategoryHint(null);
      setInlineSubCatOpen(false);
      setQuickAddOpen(true);
    });
  }, [setQuickAddOpen]);

  useEffect(() => {
    function onKeyDown(ev: KeyboardEvent) {
      const target = ev.target as HTMLElement | null;
      const isTypingTarget =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && ev.key.toLowerCase() === 'h') {
        ev.preventDefault();
        setHideAmounts((prev) => !prev);
      } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      } else if (ev.key === '?' && !isTypingTarget) {
        ev.preventDefault();
        setCheatSheetOpen((prev) => !prev);
      } else if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && ev.key.toLowerCase() === 'n') {
        ev.preventDefault();
        setEditingTx(null);
        setTxType('expense');
        setTxAmount('');
        setTxMerchant('');
        setTxDate(getLocalToday());
        setTxAccountId('');
        setTxToAccountId('');
        setTxCategoryId('');
        setTxNote('');
        setCategoryTouched(false);
        setSuggestedCategoryHint(null);
        setInlineSubCatOpen(false);
        setQuickAddOpen(true);
      } else if (ev.key === 'Escape') {
        if (commandPaletteOpen) setCommandPaletteOpen(false);
        else if (cheatSheetOpen) setCheatSheetOpen(false);
        else if (quickAddOpen) setQuickAddOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandPaletteOpen, cheatSheetOpen, quickAddOpen, setQuickAddOpen]);

  const money = (minor: number, currency?: string) =>
    hideAmounts ? '••••••' : formatMoney(minor, currency ? { currency } : undefined);

  const allAccounts = allAccountsQuery.data ?? [];
  const accounts = accountsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const expenseCategories = categories.filter((c) => c.kind === 'expense');
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));
  const accountNameById = new Map(allAccounts.map((a) => [a.id, a.name]));

  const rawLastAccountId = settingsQuery.data?.last_used_account_id;
  const rememberedAccountId =
    rawLastAccountId && accounts.some((a) => a.id === rawLastAccountId)
      ? rawLastAccountId
      : (accounts[0]?.id ?? '');
  const quickTemplates = parseQuickTemplatesJson(settingsQuery.data?.quick_add_templates);
  const customSavedViews = parseSavedViewsJson(settingsQuery.data?.saved_filter_views);
  const allSavedViews: SavedFilterView[] = [...DEFAULT_SAVED_VIEWS, ...customSavedViews];
  const importBatches = parseImportBatchesJson(settingsQuery.data?.import_batches);
  const lockConfig = parseAppLockConfigJson(settingsQuery.data?.app_lock_config);
  const inboxItems = parseReviewInboxJson(settingsQuery.data?.review_inbox_items);
  const lockedMonths = parseLockedMonthsJson(settingsQuery.data?.locked_months);
  const summaryReviewedMonths = (settingsQuery.data?.summary_reviewed_months ?? '')
    .split(',')
    .filter(Boolean);
  const localAlerts = buildLocalAlerts({
    today: getLocalToday(),
    nowMs: Date.now(),
    budgetsProgress: budgetsQuery.data ?? [],
    recurringRules: recurringQuery.data ?? [],
    lastBackupAt: settingsQuery.data?.last_backup_exported_at,
    pendingSyncCount: syncStatusQuery.data?.pendingCount ?? 0,
    lastSyncedAt: syncStatusQuery.data?.lastSyncAt,
    unusualTransactions: dashboardQuery.data?.anomalies.unusualAmounts.map(
      (item) => item.transaction,
    ),
  });
  useEffect(() => {
    const storedIds = settingsQuery.data?.local_notification_ids;
    if (!settingsQuery.data || !bridge.notifications) return;
    for (const id of (storedIds ?? '').split(',')) {
      if (id) notifiedAlertIds.current.add(id);
    }

    const freshAlerts = localAlerts
      .filter((alert) => !notifiedAlertIds.current.has(alert.id))
      .slice(0, 4);
    if (freshAlerts.length === 0) return;
    for (const alert of freshAlerts) {
      notifiedAlertIds.current.add(alert.id);
      const copy =
        alert.kind === 'upcoming_bill'
          ? { title: 'Tallyo reminder', body: 'A recurring item is due soon.' }
          : alert.kind === 'budget_warning'
            ? { title: 'Tallyo reminder', body: 'A budget is nearing its limit.' }
            : alert.kind === 'stale_backup'
              ? { title: 'Tallyo reminder', body: 'Your encrypted backup needs attention.' }
              : alert.kind === 'sync_stuck'
                ? { title: 'Tallyo reminder', body: 'Some changes are waiting to sync.' }
                : { title: 'Tallyo alert', body: 'Review recent activity in the app.' };
      void bridge.notifications.show(copy).catch(reportError);
    }
    void bridge.settings
      .set('local_notification_ids', [...notifiedAlertIds.current].slice(-200).join(','))
      .catch(reportError);
  }, [bridge.notifications, bridge.settings, localAlerts, settingsQuery.data]);
  const onboardingDismissed = settingsQuery.data?.dismiss_onboarding_checklist === 'true';
  const onboardingChecklist = buildOnboardingChecklist({
    accountsCount: allAccounts.length,
    transactionsCount: recentHistoryQuery.data?.totalCount ?? 0,
    budgetsCount: (budgetsQuery.data ?? []).length,
    lastBackupAt: settingsQuery.data?.last_backup_exported_at,
  });
  const recentHistoryItems = recentHistoryQuery.data?.items ?? [];
  const merchantAutocompleteIndex = buildMerchantAutocompleteIndex(recentHistoryItems);
  const noteAutocompleteIndex = buildNoteAutocompleteIndex(recentHistoryItems);
  const merchantSuggestions =
    !editingTx && txType !== 'transfer' && txMerchant.trim().length >= 1
      ? filterAutocompleteSuggestions(merchantAutocompleteIndex, txMerchant, 5)
      : [];
  const noteSuggestions =
    !editingTx && txNote.trim().length >= 1
      ? filterAutocompleteSuggestions(noteAutocompleteIndex, txNote, 4)
      : [];

  const defaultAccountId = txAccountId || rememberedAccountId || accounts[0]?.id || '';
  const defaultToAccountId =
    txToAccountId || accounts.find((a) => a.id !== defaultAccountId)?.id || '';
  const effectiveModalKind = txType === 'income' ? 'income' : 'expense';
  const defaultCategoryId =
    txCategoryId ||
    categories.find((c) => c.kind === effectiveModalKind)?.id ||
    categories[0]?.id ||
    '';

  useEffect(() => {
    if (!quickAddOpen || editingTx || txType === 'transfer' || categoryTouched) {
      return;
    }
    const merchant = txMerchant.trim();
    if (merchant.length < 2) {
      setSuggestedCategoryHint(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      let signedMinor = txType === 'income' ? 10000 : -10000;
      if (txAmount.trim()) {
        try {
          const abs = Math.abs(parseMoneyExpression(txAmount));
          if (abs > 0) signedMinor = txType === 'income' ? abs : -abs;
        } catch {
          // ignore partial calculator expressions while typing
        }
      }
      void bridge.ai
        .suggestCategory(merchant, signedMinor)
        .then((res) => {
          if (cancelled || !res.categoryId) return;
          const matchingCat = categories.find(
            (c) => c.id === res.categoryId && c.kind === effectiveModalKind,
          );
          if (matchingCat) {
            setTxCategoryId(matchingCat.id);
            setSuggestedCategoryHint(`Auto: ${res.categoryName} (${res.source})`);
          }
        })
        .catch(() => {
          // keep default category if suggestion fails offline
        });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    quickAddOpen,
    editingTx,
    txType,
    txMerchant,
    txAmount,
    categoryTouched,
    categories,
    effectiveModalKind,
    bridge.ai,
  ]);

  function reportError(err: unknown) {
    setStatusBanner(err instanceof Error ? err.message : 'Operation failed.');
  }

  function openAddModal() {
    setEditingTx(null);
    setTxType('expense');
    setTxAmount('');
    setTxMerchant('');
    setTxDate(getLocalToday());
    setTxAccountId(rememberedAccountId);
    setTxToAccountId(accounts.find((a) => a.id !== rememberedAccountId)?.id ?? '');
    setTxCategoryId(expenseCategories[0]?.id ?? '');
    setTxNote('');
    setCategoryTouched(false);
    setSuggestedCategoryHint(null);
    setInlineSubCatOpen(false);
    setInlineSubCatName('');
    setInlineSubCatParentId('');
    setQuickAddOpen(true);
  }

  function openEditModal(tx: Transaction) {
    setEditingTx(tx);
    setEditingReceiptBase64(null);
    void bridge.receipts
      .getByTransactionId(tx.id)
      .then((receipt) => {
        setEditingReceiptBase64(receipt?.imageBytes ?? null);
      })
      .catch(reportError);
    setTxType(tx.amountMinor < 0 ? 'expense' : 'income');
    setTxAmount(String(Math.abs(tx.amountMinor) / 100));
    setTxMerchant(tx.merchant ?? '');
    setTxDate(tx.occurredOn);
    setTxAccountId(tx.accountId);
    setTxCategoryId(tx.categoryId ?? '');
    setTxNote(tx.note ?? '');
    setCategoryTouched(true);
    setSuggestedCategoryHint(null);
    setInlineSubCatOpen(false);
    setInlineSubCatName('');
    setInlineSubCatParentId('');
    setQuickAddOpen(true);
  }

  const modalParentCategories = categories.filter(
    (c) => c.kind === effectiveModalKind && !c.parentId,
  );
  const modalSubcategoriesByParent = new Map<string, typeof categories>();
  for (const cat of categories) {
    if (cat.kind === effectiveModalKind && cat.parentId) {
      const list = modalSubcategoriesByParent.get(cat.parentId) ?? [];
      list.push(cat);
      modalSubcategoriesByParent.set(cat.parentId, list);
    }
  }
  const orderedModalCategories = [
    ...modalParentCategories.flatMap((parent) => [
      parent,
      ...(modalSubcategoriesByParent.get(parent.id) ?? []),
    ]),
    ...categories.filter(
      (c) =>
        c.kind === effectiveModalKind &&
        c.parentId !== null &&
        !modalParentCategories.some((p) => p.id === c.parentId),
    ),
  ];

  async function handleSaveTransaction(e: FormEvent) {
    e.preventDefault();
    try {
      if (isDateInLockedMonth(txDate, lockedMonths)) {
        setStatusBanner(
          `Month ${txDate.slice(0, 7)} is locked in Month Close. Unlock it first to save changes.`,
        );
        return;
      }
      const absMinor = Math.abs(parseMoneyExpression(txAmount));
      if (txType === 'transfer' && !editingTx) {
        if (!defaultAccountId || !defaultToAccountId || defaultAccountId === defaultToAccountId) {
          setStatusBanner('Select two different accounts for a transfer.');
          return;
        }
        await bridge.transactions.createTransfer({
          fromAccountId: defaultAccountId,
          toAccountId: defaultToAccountId,
          amountMinor: absMinor,
          occurredOn: txDate,
          note: txNote || null,
        });
        await bridge.settings.set('last_used_account_id', defaultAccountId);
        await qc.invalidateQueries();
        setStatusBanner('Transfer saved offline.');
        setQuickAddOpen(false);
        return;
      }

      const signedMinor = txType === 'expense' ? -absMinor : absMinor;

      if (editingTx) {
        await updateTx.mutateAsync({
          id: editingTx.id,
          patch: {
            accountId: defaultAccountId,
            categoryId: defaultCategoryId || null,
            amountMinor: signedMinor,
            occurredOn: txDate,
            merchant: txMerchant || null,
            note: txNote || null,
          },
        });
        if (defaultAccountId) {
          await bridge.settings.set('last_used_account_id', defaultAccountId);
          await qc.invalidateQueries({ queryKey: ['settings'] });
        }
        setStatusBanner('Transaction updated locally.');
      } else {
        await createTx.mutateAsync({
          accountId: defaultAccountId,
          categoryId: defaultCategoryId || null,
          amountMinor: signedMinor,
          occurredOn: txDate,
          merchant: txMerchant || null,
          note: txNote || null,
        });
        if (defaultAccountId) {
          await bridge.settings.set('last_used_account_id', defaultAccountId);
          await qc.invalidateQueries({ queryKey: ['settings'] });
        }
        setStatusBanner('Transaction saved offline.');
      }
      setQuickAddOpen(false);
    } catch (err) {
      reportError(err);
    }
  }

  async function handleParseNaturalLanguage() {
    if (!nlPhrase.trim()) return;
    try {
      const draft = await bridge.ai.parseNaturalLanguage(nlPhrase);
      if (draft.type === 'transfer') {
        setTxType('transfer');
      } else if (draft.amountMinor !== null) {
        setTxType(draft.amountMinor < 0 ? 'expense' : 'income');
      }
      if (draft.amountMinor !== null) {
        setTxAmount(String(Math.abs(draft.amountMinor) / 100));
      }
      if (draft.occurredOn) setTxDate(draft.occurredOn);
      if (draft.merchant) setTxMerchant(draft.merchant);
      if (draft.categoryName) {
        const cat = categories.find(
          (c) => c.name.toLowerCase() === draft.categoryName?.toLowerCase(),
        );
        if (cat) {
          setTxCategoryId(cat.id);
          setCategoryTouched(true);
          setSuggestedCategoryHint(null);
        }
      }
    } catch (err) {
      reportError(err);
    }
  }

  async function handleReceiptUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !bridge.ai.ocrReceipt) return;
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (const b of bytes) {
        binary += String.fromCharCode(b);
      }
      const base64 = btoa(binary);
      const draft = await bridge.ai.ocrReceipt(base64);
      if (draft.amountMinor !== null) {
        setTxType('expense');
        setTxAmount(String(Math.abs(draft.amountMinor) / 100));
      }
      if (draft.occurredOn) setTxDate(draft.occurredOn);
      if (draft.merchant) setTxMerchant(draft.merchant);
      setStatusBanner('Receipt scanned on device. Review and confirm draft.');
    } catch (err) {
      reportError(err);
    }
  }

  async function handleSuggestCategory() {
    if (!txMerchant.trim()) return;
    try {
      const minor = txAmount ? -Math.abs(parseMoney(txAmount)) : -10000;
      const res = await bridge.ai.suggestCategory(txMerchant, minor);
      if (res.categoryId) {
        setTxCategoryId(res.categoryId);
        setCategoryTouched(true);
        setSuggestedCategoryHint(`Auto: ${res.categoryName} (${res.source})`);
        setStatusBanner(`Suggested category: ${res.categoryName} (${res.source})`);
      }
    } catch (err) {
      reportError(err);
    }
  }

  function applyQuickTemplate(tpl: QuickTemplate) {
    setTxType(tpl.type);
    setTxAmount(String(tpl.amountMinor / 100));
    setTxMerchant(tpl.merchant ?? '');
    setTxNote(tpl.note ?? '');
    setTxDate(getLocalToday());
    if (tpl.accountId && accounts.some((a) => a.id === tpl.accountId)) {
      setTxAccountId(tpl.accountId);
    }
    const matchedCat =
      (tpl.categoryId ? categories.find((c) => c.id === tpl.categoryId) : undefined) ??
      (tpl.categoryName
        ? categories.find(
            (c) => c.name.toLowerCase() === tpl.categoryName?.toLowerCase() && c.kind === tpl.type,
          )
        : undefined);
    if (matchedCat) {
      setTxCategoryId(matchedCat.id);
      setCategoryTouched(true);
    }
    setSuggestedCategoryHint(null);
  }

  function applyMerchantSuggestion(suggestion: AutocompleteSuggestion) {
    setTxMerchant(suggestion.value);
    setTxType(suggestion.lastType);
    if (!txAmount.trim()) {
      setTxAmount(String(suggestion.lastAmountMinor / 100));
    }
    if (suggestion.lastCategoryId && categories.some((c) => c.id === suggestion.lastCategoryId)) {
      setTxCategoryId(suggestion.lastCategoryId);
      setCategoryTouched(true);
    }
    if (suggestion.lastAccountId && accounts.some((a) => a.id === suggestion.lastAccountId)) {
      setTxAccountId(suggestion.lastAccountId);
    }
    setSuggestedCategoryHint(null);
  }

  function applyNoteSuggestion(suggestion: AutocompleteSuggestion) {
    setTxNote(suggestion.value);
    if (txType !== 'transfer') {
      if (!txMerchant.trim() && suggestion.lastMerchant) {
        setTxMerchant(suggestion.lastMerchant);
      }
      if (!txAmount.trim()) {
        setTxAmount(String(suggestion.lastAmountMinor / 100));
      }
      if (suggestion.lastCategoryId && categories.some((c) => c.id === suggestion.lastCategoryId)) {
        setTxCategoryId(suggestion.lastCategoryId);
        setCategoryTouched(true);
      }
    }
    setSuggestedCategoryHint(null);
  }

  async function handleRepeatLast() {
    try {
      const recent = await bridge.transactions.search({ limit: 15, offset: 0 });
      const draft = buildRepeatLastDraft(recent.items);
      if (!draft) {
        setStatusBanner('No recent non-transfer transaction to repeat.');
        return;
      }
      setTxType(draft.type);
      setTxAmount(String(draft.amountMinor / 100));
      setTxMerchant(draft.merchant);
      setTxNote(draft.note);
      setTxDate(getLocalToday());
      if (draft.accountId && accounts.some((a) => a.id === draft.accountId)) {
        setTxAccountId(draft.accountId);
      }
      if (draft.categoryId) {
        setTxCategoryId(draft.categoryId);
        setCategoryTouched(true);
      }
      setSuggestedCategoryHint(null);
      setStatusBanner('Filled from your latest transaction.');
    } catch (err) {
      reportError(err);
    }
  }

  async function handlePinTemplate() {
    if (txType === 'transfer' || !txAmount.trim()) return;
    try {
      const absMinor = Math.abs(parseMoneyExpression(txAmount));
      if (absMinor <= 0) {
        setStatusBanner('Enter a positive amount to pin a template.');
        return;
      }
      const cat = categories.find((c) => c.id === defaultCategoryId);
      const baseName = txMerchant.trim() || cat?.name || (txType === 'income' ? 'Income' : 'Spend');
      const priceTag = formatMoney(absMinor);
      const maxBaseLen = Math.max(1, 38 - priceTag.length);
      const label = `${baseName.slice(0, maxBaseLen)} ${priceTag}`.trim();
      const next = upsertQuickTemplate(quickTemplates, {
        id: `tpl-${Date.now().toString(36)}`,
        label,
        type: txType,
        amountMinor: absMinor,
        merchant: txMerchant.trim() || null,
        categoryName: cat?.name ?? null,
        categoryId: cat?.id ?? null,
        accountId: defaultAccountId || null,
        note: txNote.trim() || null,
      });
      await bridge.settings.set('quick_add_templates', serializeQuickTemplatesJson(next));
      await qc.invalidateQueries({ queryKey: ['settings'] });
      setStatusBanner(`Pinned template "${label}".`);
    } catch (err) {
      reportError(err);
    }
  }

  async function handleRemoveTemplate(id: string) {
    try {
      const next = removeQuickTemplate(quickTemplates, id);
      await bridge.settings.set('quick_add_templates', serializeQuickTemplatesJson(next));
      await qc.invalidateQueries({ queryKey: ['settings'] });
    } catch (err) {
      reportError(err);
    }
  }

  function applySavedFilterView(view: SavedFilterView | null) {
    if (!view) {
      setActiveSavedViewId('all');
      setSearchQuery('');
      setSearchAccountId(null);
      setSearchCategoryId(null);
      setFilterFromDate('');
      setFilterToDate('');
      setFilterMinRupees('');
      setFilterMaxRupees('');
      setFilterAbsMinRupees('');
      setFilterUncategorizedOnly(false);
      setPageOffset(0);
      return;
    }
    setActiveSavedViewId(view.id);
    setSearchQuery(view.text ?? '');
    setSearchAccountId(view.accountId ?? null);
    setSearchCategoryId(view.categoryId ?? null);
    setFilterUncategorizedOnly(Boolean(view.uncategorizedOnly));
    setFilterAbsMinRupees(
      view.absMinAmountMinor !== undefined ? String(view.absMinAmountMinor / 100) : '',
    );
    setFilterMinRupees('');
    setFilterMaxRupees('');
    if (view.daysWindow) {
      const today = getLocalToday();
      setFilterFromDate(addDays(today, -(view.daysWindow - 1)));
      setFilterToDate(today);
    } else {
      setFilterFromDate('');
      setFilterToDate('');
    }
    setPageOffset(0);
  }

  async function handleSaveCustomView() {
    const trimmed = customViewName.trim();
    if (!trimmed) return;
    try {
      const view: SavedFilterView = {
        id: `view-${Date.now().toString(36)}`,
        name: trimmed.slice(0, 40),
        text: searchQuery || undefined,
        uncategorizedOnly: filterUncategorizedOnly || undefined,
        absMinAmountMinor: parseOptionalMinor(filterAbsMinRupees),
        accountId: searchAccountId || undefined,
        categoryId: searchCategoryId || undefined,
      };
      const next = upsertSavedView(customSavedViews, view);
      await bridge.settings.set('saved_filter_views', serializeSavedViewsJson(next));
      await qc.invalidateQueries({ queryKey: ['settings'] });
      setCustomViewName('');
      setActiveSavedViewId(view.id);
      setStatusBanner(`Saved filter view "${view.name}".`);
    } catch (err) {
      reportError(err);
    }
  }

  async function handleLoadDemoData() {
    try {
      const demo = buildSyntheticDemoDataset(getLocalToday());
      const createdAccountIds: string[] = [];
      for (const acc of demo.accounts) {
        const created = await bridge.accounts.create(acc);
        createdAccountIds.push(created.id);
      }
      const catIdByName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
      for (const tx of demo.transactions) {
        const accId = createdAccountIds[tx.accountIndex] ?? createdAccountIds[0];
        if (!accId) continue;
        await bridge.transactions.create({
          accountId: accId,
          categoryId: catIdByName.get(tx.categoryName.toLowerCase()) ?? null,
          amountMinor: tx.amountMinor,
          occurredOn: tx.occurredOn,
          merchant: tx.merchant,
          note: tx.note,
        });
      }
      for (const b of demo.budgets) {
        const catId = catIdByName.get(b.categoryName.toLowerCase());
        if (catId) {
          await bridge.budgets.upsert({
            categoryId: catId,
            month: b.month,
            limitMinor: b.limitMinor,
            rollover: false,
          });
        }
      }
      for (const g of demo.goals) {
        await bridge.goals.create(g);
      }
      await qc.invalidateQueries();
      setStatusBanner('Loaded synthetic demo accounts, transactions, budgets, and goals.');
    } catch (err) {
      reportError(err);
    }
  }

  const commandActions: CommandActionItem[] = [
    {
      id: 'cmd-quick-add',
      label: 'Quick Add Transaction',
      shortcut: 'Ctrl+N',
      section: 'Quick Action',
      run: openAddModal,
    },
    {
      id: 'cmd-repeat-last',
      label: 'Quick Add: Repeat Last Transaction',
      section: 'Quick Action',
      run: () => {
        openAddModal();
        void handleRepeatLast();
      },
    },
    {
      id: 'cmd-privacy',
      label: hideAmounts ? 'Show Currency Amounts' : 'Hide Currency Amounts (Privacy Mode)',
      shortcut: 'Ctrl+Shift+H',
      section: 'Quick Action',
      run: () => setHideAmounts((p) => !p),
    },
    {
      id: 'cmd-theme',
      label: `Switch Theme to ${effectiveThemeName === 'mocha' ? 'Latte' : 'Mocha'}`,
      section: 'Quick Action',
      run: () => setTheme(effectiveThemeName === 'mocha' ? 'light' : 'dark'),
    },
    {
      id: 'cmd-trash',
      label: 'Open Trash & 30-Day Activity Log',
      section: 'Quick Action',
      run: () => {
        setActiveTab('transactions');
        setTxSubView('trash');
      },
    },
    {
      id: 'cmd-cheat-sheet',
      label: 'Open Keyboard Shortcuts Cheat Sheet',
      shortcut: '?',
      section: 'Quick Action',
      run: () => setCheatSheetOpen(true),
    },
    ...(lockConfig.enabled
      ? [
          {
            id: 'cmd-lock-now',
            label: 'Lock Tallyo Now',
            section: 'Quick Action' as const,
            run: () => setAppLockState(true),
          },
        ]
      : []),
    ...TABS.map((tab): CommandActionItem => ({
      id: `cmd-nav-${tab.id}`,
      label: `Go to ${tab.label}`,
      section: 'Navigation',
      run: () => setActiveTab(tab.id),
    })),
  ];

  const syncSnap = syncStatusQuery.data;
  const syncBadgeLabel = !syncSnap
    ? 'Offline Ready'
    : syncSnap.status === 'syncing'
      ? 'Syncing...'
      : syncSnap.status === 'error' || syncSnap.status === 'rate_limited'
        ? 'Sync Error'
        : syncSnap.status === 'synced' && syncSnap.pendingCount === 0
          ? 'Synced'
          : syncSnap.pendingCount > 0 && authStateQuery.data?.signedIn
            ? `Pending (${syncSnap.pendingCount})`
            : 'Offline Ready';

  if (!accessReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-base text-ink">
        Loading Tallyo…
      </div>
    );
  }
  if (accessRequired) {
    return (
      <DesktopAccessGate
        bridge={bridge}
        onComplete={() => {
          setAccessRequired(false);
          void qc.invalidateQueries({ queryKey: ['settings'] });
          void qc.invalidateQueries({ queryKey: ['auth-state'] });
        }}
      />
    );
  }

  return (
    <div className={fontScaleClass}>
      <div className="flex h-screen min-h-0 overflow-hidden bg-base text-ink">
        {/* Sidebar */}
        <aside
          aria-label="Primary Navigation"
          className="tallyo-sidebar flex h-full w-60 shrink-0 flex-col overflow-hidden border-r border-line-subtle bg-surface p-4"
        >
          <div className="mb-6 flex shrink-0 items-center justify-between gap-2">
            <div>
              <h1 className="font-display text-xl font-semibold text-accent-text">Tallyo</h1>
              <p className="text-xs text-ink-muted">Private Ledger</p>
            </div>
            <span
              data-testid="sync-status-badge"
              title={syncSnap?.lastError ?? undefined}
              className="pill pill-gold"
            >
              {syncBadgeLabel}
            </span>
          </div>

          <button
            type="button"
            data-testid="quick-add-btn"
            onClick={openAddModal}
            className="btn btn-primary mb-4 w-full shrink-0"
          >
            + Add Transaction
          </button>

          <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain pr-1">
            {SIDEBAR_GROUPS.map((group) => (
              <div key={group.label} className="sidebar-group">
                <button
                  type="button"
                  className="sidebar-group-label w-full text-left"
                  aria-expanded={!collapsedGroups.has(group.label)}
                  onClick={() =>
                    setCollapsedGroups((current) => {
                      const next = new Set(current);
                      if (next.has(group.label)) next.delete(group.label);
                      else next.add(group.label);
                      return next;
                    })
                  }
                >
                  <span>{group.label}</span>
                  <span aria-hidden="true">{collapsedGroups.has(group.label) ? '+' : '−'}</span>
                </button>
                {!collapsedGroups.has(group.label) &&
                  group.tabIds.map((tabId) => {
                    const tab = TABS.find((item) => item.id === tabId);
                    if (!tab) return null;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        data-testid={`nav-${tab.id}`}
                        aria-current={activeTab === tab.id ? 'page' : undefined}
                        onClick={() => setActiveTab(tab.id)}
                        className="nav-item w-full text-left text-sm font-medium"
                      >
                        {tab.id === 'inbox' && inboxItems.length > 0
                          ? `${tab.label} (${inboxItems.length})`
                          : tab.label}
                      </button>
                    );
                  })}
              </div>
            ))}
          </nav>

          <div className="mt-6 shrink-0 space-y-3 border-t border-line-subtle pt-4">
            <label className="block text-xs font-medium text-ink-muted">
              Active Month
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="input mt-1 text-sm"
              />
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setHideAmounts((p) => !p)}
                title="Toggle privacy mode (Ctrl+Shift+H)"
                className="btn btn-secondary flex-1 text-xs"
              >
                {hideAmounts ? 'Show ₹' : 'Hide ₹'}
              </button>
              <button
                type="button"
                onClick={() => setTheme(effectiveThemeName === 'mocha' ? 'light' : 'dark')}
                className="btn btn-secondary flex-1 text-xs"
              >
                {effectiveThemeName === 'mocha' ? 'Latte' : 'Mocha'}
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                className="btn btn-secondary flex-1 text-xs"
              >
                Palette (Ctrl+K)
              </button>
              <button
                type="button"
                onClick={() => setCheatSheetOpen(true)}
                className="btn btn-secondary text-xs"
                title="Keyboard Shortcuts (?)"
              >
                ?
              </button>
            </div>
            {authStateQuery.data?.signedIn ? (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await bridge.sync.syncNow();
                    await qc.invalidateQueries();
                    setStatusBanner(`Synced: pushed ${res.pushed}, pulled ${res.pulled}.`);
                  } catch (err) {
                    reportError(err);
                  }
                }}
                className="btn btn-secondary w-full text-xs text-accent-text"
              >
                Sync Now
              </button>
            ) : null}
          </div>
        </aside>

        {/* Main content */}
        <main className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1200px] p-6">
            {statusBanner ? (
              <div
                role="status"
                className="mb-4 flex items-center justify-between rounded-lg border border-accent/40 bg-raised px-4 py-2 text-sm text-ink"
              >
                <span>{statusBanner}</span>
                <button
                  type="button"
                  onClick={() => setStatusBanner(null)}
                  className="text-xs text-accent-text underline"
                >
                  Dismiss
                </button>
              </div>
            ) : null}

            {activeTab === 'dashboard' && (
              <section
                className={`space-y-6 ${unlockAnimating ? 'gold-leaf-overview' : ''}`}
                aria-label="Dashboard"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-ink">Dashboard ({selectedMonth})</h2>
                  {allAccounts.length === 0 || recentHistoryItems.length === 0 ? (
                    <button
                      type="button"
                      onClick={handleLoadDemoData}
                      className="btn btn-secondary text-xs text-accent-text"
                    >
                      Load Demo Data
                    </button>
                  ) : null}
                </div>

                {!onboardingDismissed && !onboardingChecklist.allComplete ? (
                  <div className="card space-y-2 border-accent/30" aria-label="First-run Checklist">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-ink">
                          Getting Started Checklist ({onboardingChecklist.completedCount}/
                          {onboardingChecklist.totalCount})
                        </h3>
                        <p className="text-xs text-ink-muted">
                          Complete these quick setup steps or try synthetic demo data.
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleLoadDemoData}
                          className="btn btn-secondary text-xs text-accent-text"
                        >
                          Load Demo Data
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await bridge.settings.set('dismiss_onboarding_checklist', 'true');
                            await qc.invalidateQueries({ queryKey: ['settings'] });
                          }}
                          className="text-xs text-ink-muted hover:underline"
                        >
                          Dismiss Checklist
                        </button>
                      </div>
                    </div>
                    <div className="grid gap-1.5 md:grid-cols-2">
                      {onboardingChecklist.items.map((item) => (
                        <div
                          key={item.id}
                          className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                            item.done
                              ? 'border-positive/30 bg-positive/5 text-ink'
                              : 'border-line-subtle bg-raised text-ink-2'
                          }`}
                        >
                          <span>{item.done ? '✓' : '○'}</span>
                          <span className={item.done ? 'line-through opacity-80' : ''}>
                            {item.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                <div className="grid gap-4 md:grid-cols-4">
                  <div className="card">
                    <div className="kpi-label">Month Income</div>
                    <div className="kpi-value mt-2 text-positive">
                      +{money(dashboardQuery.data?.totals.incomeMinor ?? 0)}
                    </div>
                  </div>
                  <div className="card">
                    <div className="kpi-label">Month Spend</div>
                    <div className="kpi-value mt-2 text-ink">
                      −{money(dashboardQuery.data?.totals.expenseMinor ?? 0)}
                    </div>
                  </div>
                  <div className="card">
                    <div className="kpi-label">Safe to Spend Today</div>
                    <div className="kpi-value mt-2 text-accent-text">
                      {money(dashboardQuery.data?.forecast.safeToSpendTodayMinor ?? 0)}
                    </div>
                  </div>
                  <div className="card">
                    <div className="kpi-label">Projected Month-End</div>
                    <div className="num mt-2 text-sm font-semibold text-ink-2">
                      {money(dashboardQuery.data?.forecast.projectedRangeMinor.low ?? 0)} –{' '}
                      {money(dashboardQuery.data?.forecast.projectedRangeMinor.high ?? 0)}
                    </div>
                  </div>
                </div>

                <div className="grid gap-6 md:grid-cols-2">
                  <div className="card">
                    <h3 className="mb-3 font-semibold text-ink">Account Balances</h3>
                    {accounts.length === 0 ? (
                      <p className="text-sm text-ink-muted">
                        No accounts yet. Create one in Accounts.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {accounts.map((acc) => (
                          <li
                            key={acc.id}
                            className="flex items-center justify-between border-b border-line-subtle pb-2 text-sm"
                          >
                            <span className="text-ink">
                              {acc.name}{' '}
                              <span className="text-xs uppercase text-ink-muted">({acc.type})</span>
                            </span>
                            <span className="num font-semibold text-ink">
                              {money(acc.balanceMinor, acc.currency)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="card">
                    <h3 className="mb-3 font-semibold text-ink">Top Spending Categories</h3>
                    <ul className="space-y-2">
                      {(dashboardQuery.data?.breakdown ?? []).slice(0, 6).map((item) => (
                        <li
                          key={item.categoryName}
                          className="flex items-center justify-between border-b border-line-subtle pb-2 text-sm"
                        >
                          <span className="text-ink-2">{item.categoryName}</span>
                          <span className="num font-semibold text-ink">
                            {money(item.totalMinor)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="card">
                  <h3 className="mb-3 font-semibold text-ink">6-Month Income vs Expense Trend</h3>
                  <div className="grid gap-2 md:grid-cols-6">
                    {(dashboardQuery.data?.trends ?? []).map((pt) => (
                      <div
                        key={pt.month}
                        className="rounded-lg border border-line-subtle bg-raised p-2.5 text-xs"
                      >
                        <div className="font-semibold text-ink-muted">{pt.month}</div>
                        <div className="num text-positive">+{money(pt.incomeMinor)}</div>
                        <div className="num text-ink">−{money(pt.expenseMinor)}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {localAlerts.length > 0 ? (
                  <div
                    className="card space-y-1.5 border-warn/40"
                    aria-label="Proactive Local Alerts"
                  >
                    <h3 className="text-sm font-semibold text-warn-text">
                      Local Reminders &amp; Alerts ({localAlerts.length})
                    </h3>
                    {localAlerts.slice(0, 4).map((al) => (
                      <div key={al.id} className="text-xs text-ink-2">
                        <strong>{al.title}:</strong> {al.detail}
                      </div>
                    ))}
                  </div>
                ) : null}

                {dashboardQuery.data &&
                (dashboardQuery.data.anomalies.duplicates.length > 0 ||
                  dashboardQuery.data.anomalies.unusualAmounts.length > 0 ||
                  dashboardQuery.data.anomalies.subscriptions.length > 0) ? (
                  <div className="card border-warn/40 bg-raised text-sm text-warn-text">
                    <h3 className="font-semibold">Detected Alerts & Subscriptions</h3>
                    <p className="mt-1 text-ink-2">
                      Duplicates: {dashboardQuery.data.anomalies.duplicates.length} | Unusual:{' '}
                      {dashboardQuery.data.anomalies.unusualAmounts.length} | Subscriptions:{' '}
                      {dashboardQuery.data.anomalies.subscriptions.length}
                    </p>
                  </div>
                ) : null}
              </section>
            )}

            {activeTab === 'inbox' && (
              <InboxAndDropPanel
                items={inboxItems}
                accounts={accounts}
                categories={categories}
                lockedMonths={lockedMonths}
                defaultAccountId={defaultAccountId}
                recurringRules={recurringQuery.data ?? []}
                onStatus={setStatusBanner}
                onError={reportError}
              />
            )}

            {activeTab === 'canvas' && (
              <CanvasView
                activeMonth={selectedMonth}
                themeName={effectiveThemeName}
                hideAmounts={hideAmounts}
                onAddExpense={openAddModal}
                onEditTransaction={openEditModal}
                onDeleteTransaction={(id) => deleteTx.mutate(id)}
                onSaveBudgetTarget={async (categoryId, month, limitMinor) => {
                  try {
                    await bridge.budgets.upsert({
                      categoryId,
                      month,
                      limitMinor,
                      rollover: false,
                    });
                    await Promise.all([
                      qc.invalidateQueries({ queryKey: ['budgets'] }),
                      qc.invalidateQueries({ queryKey: ['canvas'] }),
                    ]);
                    setStatusBanner('Budget target saved.');
                  } catch (err) {
                    reportError(err);
                  }
                }}
              />
            )}

            {activeTab === 'transactions' && (
              <section className="space-y-4" aria-label="Transactions">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-2xl font-bold">Transactions</h2>
                    <div className="flex rounded-lg border border-line-subtle bg-raised p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setTxSubView('ledger')}
                        className={`rounded-md px-2.5 py-1 font-medium ${
                          txSubView === 'ledger'
                            ? 'bg-accent text-base font-semibold'
                            : 'text-ink-2'
                        }`}
                      >
                        Ledger
                      </button>
                      <button
                        type="button"
                        onClick={() => setTxSubView('trash')}
                        className={`rounded-md px-2.5 py-1 font-medium ${
                          txSubView === 'trash' ? 'bg-accent text-base font-semibold' : 'text-ink-2'
                        }`}
                      >
                        Trash ({(trashQuery.data ?? []).length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setTxSubView('activity')}
                        className={`rounded-md px-2.5 py-1 font-medium ${
                          txSubView === 'activity'
                            ? 'bg-accent text-base font-semibold'
                            : 'text-ink-2'
                        }`}
                      >
                        Activity (30d)
                      </button>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSplitModalOpen(true)}
                      className="btn btn-secondary text-sm"
                    >
                      Split Transaction
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const csv = await bridge.transactions.exportCsv();
                        setCsvText(csv);
                        setStatusBanner('Exported CSV into import/export box below.');
                      }}
                      className="btn btn-secondary text-sm"
                    >
                      Export CSV
                    </button>
                    <button
                      type="button"
                      onClick={openAddModal}
                      className="btn btn-primary text-sm"
                    >
                      + New
                    </button>
                  </div>
                </div>

                {txSubView === 'trash' ? (
                  <div className="card space-y-2" aria-label="Trash Recovery">
                    <h3 className="font-semibold text-ink">Deleted Transactions (Restore)</h3>
                    {(trashQuery.data ?? []).length === 0 ? (
                      <p className="text-xs text-ink-muted">Trash is empty.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {(trashQuery.data ?? []).map((tx) => (
                          <div
                            key={tx.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-subtle bg-raised px-3 py-2 text-sm"
                          >
                            <div>
                              <span className="font-medium text-ink">
                                {tx.merchant || tx.note || 'Transaction'}
                              </span>
                              <span className="ml-2 text-xs text-ink-muted">
                                {formatDate(tx.occurredOn)} ·{' '}
                                {accountNameById.get(tx.accountId) ?? tx.accountId}
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="num font-semibold text-ink">
                                {money(tx.amountMinor, tx.currency)}
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await bridge.transactions.restore(tx.id);
                                    await qc.invalidateQueries();
                                    setStatusBanner('Transaction restored from Trash.');
                                  } catch (err) {
                                    reportError(err);
                                  }
                                }}
                                className="text-xs font-semibold text-accent-text hover:underline"
                              >
                                Restore
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (
                                    !window.confirm(
                                      'Permanently delete this transaction? This cannot be undone.',
                                    )
                                  )
                                    return;
                                  try {
                                    await bridge.transactions.permanentlyDelete(tx.id);
                                    await qc.invalidateQueries();
                                    setStatusBanner('Transaction permanently deleted.');
                                  } catch (err) {
                                    reportError(err);
                                  }
                                }}
                                className="text-xs font-semibold text-danger hover:underline"
                              >
                                Permanently Delete
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                {txSubView === 'activity' ? (
                  <div className="card space-y-2" aria-label="30-Day Activity Log">
                    <h3 className="font-semibold text-ink">Activity Log (Last 30 Days)</h3>
                    {(activityQuery.data ?? []).length === 0 ? (
                      <p className="text-xs text-ink-muted">No recorded local activity yet.</p>
                    ) : (
                      <div className="max-h-[min(60vh,36rem)] space-y-1 overflow-y-auto overscroll-contain pb-2 pr-1 text-xs">
                        {(activityQuery.data ?? []).map((entry) => (
                          <div
                            key={entry.seq}
                            className="grid min-h-10 grid-cols-[minmax(0,1fr)_max-content] items-center gap-3 border-b border-line-subtle px-1 py-2"
                          >
                            <span className="min-w-0 truncate">
                              <span className="mr-2 rounded bg-raised px-1.5 py-0.5 font-mono uppercase text-accent-text">
                                {entry.op}
                              </span>
                              <span className="font-medium text-ink">{entry.tableName}</span>{' '}
                              <span className="text-ink-muted">({entry.rowId.slice(0, 8)}…)</span>
                            </span>
                            <span className="whitespace-nowrap text-right text-ink-muted">
                              {new Date(entry.createdAt).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                {txSubView === 'ledger' ? (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-ink-muted">Saved Views:</span>
                      <button
                        type="button"
                        onClick={() => applySavedFilterView(null)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                          activeSavedViewId === 'all'
                            ? 'border-accent bg-accent-muted text-accent-text'
                            : 'border-line-subtle bg-raised text-ink-2'
                        }`}
                      >
                        All
                      </button>
                      {allSavedViews.map((v) => {
                        const isCustom = !DEFAULT_SAVED_VIEWS.some((d) => d.id === v.id);
                        return (
                          <span key={v.id} className="inline-flex items-center">
                            <button
                              type="button"
                              onClick={() => applySavedFilterView(v)}
                              className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                                activeSavedViewId === v.id
                                  ? 'border-accent bg-accent-muted text-accent-text'
                                  : 'border-line-subtle bg-raised text-ink-2'
                              }`}
                            >
                              {v.name}
                            </button>
                            {isCustom ? (
                              <button
                                type="button"
                                aria-label={`Remove saved view ${v.name}`}
                                onClick={async () => {
                                  const next = removeSavedView(customSavedViews, v.id);
                                  await bridge.settings.set(
                                    'saved_filter_views',
                                    serializeSavedViewsJson(next),
                                  );
                                  await qc.invalidateQueries({ queryKey: ['settings'] });
                                  if (activeSavedViewId === v.id) applySavedFilterView(null);
                                }}
                                className="ml-0.5 px-1 text-xs text-ink-muted hover:text-danger"
                              >
                                ×
                              </button>
                            ) : null}
                          </span>
                        );
                      })}
                      <input
                        type="text"
                        aria-label="Custom view name"
                        placeholder="New view name..."
                        value={customViewName}
                        onChange={(e) => setCustomViewName(e.target.value)}
                        className="input w-36 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleSaveCustomView}
                        className="btn btn-secondary py-1 text-xs text-accent-text"
                      >
                        Save View
                      </button>
                    </div>

                    <div className="grid gap-2 md:grid-cols-3">
                      <input
                        type="search"
                        placeholder="Search merchant or note..."
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setPageOffset(0);
                        }}
                        className="input"
                      />
                      <select
                        aria-label="Filter by account"
                        value={searchAccountId ?? ''}
                        onChange={(e) => {
                          setSearchAccountId(e.target.value || null);
                          setPageOffset(0);
                        }}
                        className="input"
                      >
                        <option value="">All Accounts</option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Filter by category"
                        value={searchCategoryId ?? ''}
                        onChange={(e) => {
                          setSearchCategoryId(e.target.value || null);
                          setPageOffset(0);
                        }}
                        className="input"
                      >
                        <option value="">All Categories</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid gap-2 md:grid-cols-4">
                      <input
                        type="date"
                        aria-label="From date"
                        value={filterFromDate}
                        onChange={(e) => {
                          setFilterFromDate(e.target.value);
                          setPageOffset(0);
                        }}
                        className="input"
                      />
                      <input
                        type="date"
                        aria-label="To date"
                        value={filterToDate}
                        onChange={(e) => {
                          setFilterToDate(e.target.value);
                          setPageOffset(0);
                        }}
                        className="input"
                      />
                      <input
                        type="text"
                        aria-label="Min signed amount"
                        placeholder="Min amount (e.g. -500)"
                        value={filterMinRupees}
                        onChange={(e) => {
                          setFilterMinRupees(e.target.value);
                          setPageOffset(0);
                        }}
                        className="input"
                      />
                      <input
                        type="text"
                        aria-label="Max signed amount"
                        placeholder="Max amount (e.g. 5000)"
                        value={filterMaxRupees}
                        onChange={(e) => {
                          setFilterMaxRupees(e.target.value);
                          setPageOffset(0);
                        }}
                        className="input"
                      />
                    </div>

                    {selectedTxIds.length > 0 ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/40 bg-raised px-3 py-2 text-xs">
                        <span className="font-semibold text-ink">
                          {selectedTxIds.length} selected
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label="Bulk recategorize category"
                            value={bulkCategoryId || categories[0]?.id || ''}
                            onChange={(e) => setBulkCategoryId(e.target.value)}
                            className="input w-auto text-xs"
                          >
                            <option value="">Uncategorized</option>
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.parentId ? `↳ ${c.name}` : c.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const targetCat = bulkCategoryId || categories[0]?.id || null;
                                const res = await bridge.transactions.bulkUpdateCategory(
                                  selectedTxIds,
                                  targetCat,
                                );
                                setSelectedTxIds([]);
                                await qc.invalidateQueries();
                                setStatusBanner(`Recategorized ${res.updatedCount} transactions.`);
                              } catch (err) {
                                reportError(err);
                              }
                            }}
                            className="btn btn-secondary text-xs text-accent-text"
                          >
                            Apply Category
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await bridge.transactions.bulkSoftDelete(selectedTxIds);
                                setSelectedTxIds([]);
                                await qc.invalidateQueries();
                                setStatusBanner(`Moved ${res.deletedCount} transactions to Trash.`);
                              } catch (err) {
                                reportError(err);
                              }
                            }}
                            className="btn btn-secondary text-xs text-danger"
                          >
                            Delete Selected
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedTxIds([])}
                            className="text-ink-muted hover:underline"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                    ) : null}

                    <div className="card overflow-x-auto p-0">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-line-subtle bg-raised text-xs uppercase text-ink-muted">
                          <tr>
                            <th className="w-8 px-3 py-3">
                              <input
                                type="checkbox"
                                aria-label="Select all visible transactions"
                                checked={
                                  (searchResults.data?.items ?? []).length > 0 &&
                                  (searchResults.data?.items ?? []).every((t) =>
                                    selectedTxIds.includes(t.id),
                                  )
                                }
                                onChange={(e) => {
                                  const visibleIds = (searchResults.data?.items ?? []).map(
                                    (t) => t.id,
                                  );
                                  setSelectedTxIds(e.target.checked ? visibleIds : []);
                                }}
                              />
                            </th>
                            <th className="px-4 py-3">Date</th>
                            <th className="px-4 py-3">Merchant</th>
                            <th className="px-4 py-3">Account</th>
                            <th className="px-4 py-3">Category</th>
                            <th className="px-4 py-3 text-right">Amount</th>
                            <th className="px-4 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(searchResults.data?.items ?? []).map((tx) => (
                            <tr
                              key={tx.id}
                              data-testid={`tx-row-${tx.id}`}
                              className="border-b border-line-subtle transition hover:bg-hover"
                            >
                              <td className="px-3 py-2.5">
                                <input
                                  type="checkbox"
                                  aria-label={`Select transaction ${tx.merchant || tx.id}`}
                                  checked={selectedTxIds.includes(tx.id)}
                                  onChange={(e) => {
                                    setSelectedTxIds((prev) =>
                                      e.target.checked
                                        ? [...prev, tx.id]
                                        : prev.filter((id) => id !== tx.id),
                                    );
                                  }}
                                />
                              </td>
                              <td className="px-4 py-2.5 text-ink-2">
                                {formatDate(tx.occurredOn)}
                              </td>
                              <td className="px-4 py-2.5 font-medium text-ink">
                                {tx.merchant || tx.note || '—'}
                              </td>
                              <td className="px-4 py-2.5 text-ink-2">
                                {accountNameById.get(tx.accountId) ?? tx.accountId}
                              </td>
                              <td className="px-4 py-2.5">
                                <span className="pill">
                                  {tx.transferGroupId
                                    ? 'Transfer'
                                    : tx.categoryId
                                      ? (categoryNameById.get(tx.categoryId) ?? 'Uncategorized')
                                      : 'Uncategorized'}
                                </span>
                              </td>
                              <td
                                className={`num px-4 py-2.5 text-right font-semibold ${
                                  tx.amountMinor < 0 ? 'text-ink' : 'text-positive'
                                }`}
                              >
                                {hideAmounts
                                  ? '••••••'
                                  : formatMoney(tx.amountMinor, { currency: tx.currency })}
                              </td>
                              <td className="space-x-2 px-4 py-2.5 text-right">
                                {!tx.transferGroupId ? (
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(tx)}
                                    className="text-xs font-medium text-accent-text hover:underline"
                                  >
                                    Edit
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() => deleteTx.mutate(tx.id)}
                                  className="text-xs font-medium text-danger hover:underline"
                                >
                                  Delete
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>Total matching: {searchResults.data?.totalCount ?? 0}</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={pageOffset === 0}
                          onClick={() => setPageOffset((p) => Math.max(0, p - pageSize))}
                          className="btn btn-secondary text-xs"
                        >
                          Previous
                        </button>
                        <button
                          type="button"
                          disabled={!searchResults.data?.hasMore}
                          onClick={() => setPageOffset((p) => p + pageSize)}
                          className="btn btn-secondary text-xs"
                        >
                          Next
                        </button>
                      </div>
                    </div>

                    <div className="card">
                      <h3 className="mb-2 font-semibold">CSV Import / Export</h3>
                      <div className="mb-2 flex flex-wrap gap-2">
                        <select
                          aria-label="CSV Preset"
                          value={csvPreset}
                          onChange={(e) =>
                            setCsvPreset(
                              e.target.value as
                                'tallyo' | 'hdfc' | 'icici' | 'sbi' | 'upi' | 'custom',
                            )
                          }
                          className="input w-auto"
                        >
                          <option value="tallyo">Tallyo CSV</option>
                          <option value="hdfc">HDFC Bank</option>
                          <option value="icici">ICICI Bank</option>
                          <option value="sbi">SBI Statement</option>
                          <option value="upi">GPay / PhonePe UPI</option>
                          <option value="custom">Custom Column Mapping</option>
                        </select>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!csvText.trim() || !defaultAccountId) return;
                            try {
                              const preview =
                                csvPreset === 'custom'
                                  ? await bridge.transactions.previewCsvCustom(
                                      csvText,
                                      {
                                        name: 'Custom Mapping',
                                        dateColumn: customDateCol,
                                        dateFormat: customDateFmt,
                                        amountColumn: customAmountCol || undefined,
                                        debitColumn: customDebitCol || undefined,
                                        creditColumn: customCreditCol || undefined,
                                        merchantColumn: customMerchantCol || undefined,
                                      },
                                      defaultAccountId,
                                    )
                                  : await bridge.transactions.previewCsv(
                                      csvText,
                                      csvPreset,
                                      defaultAccountId,
                                    );
                              setCsvPreview(preview);
                            } catch (err) {
                              reportError(err);
                            }
                          }}
                          className="btn btn-secondary text-sm"
                        >
                          Preview Import
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!csvText.trim() || !defaultAccountId) return;
                            try {
                              const res =
                                csvPreset === 'custom'
                                  ? await bridge.transactions.importCsvCustom(
                                      csvText,
                                      {
                                        name: 'Custom Mapping',
                                        dateColumn: customDateCol,
                                        dateFormat: customDateFmt,
                                        amountColumn: customAmountCol || undefined,
                                        debitColumn: customDebitCol || undefined,
                                        creditColumn: customCreditCol || undefined,
                                        merchantColumn: customMerchantCol || undefined,
                                      },
                                      defaultAccountId,
                                    )
                                  : await bridge.transactions.importCsv(
                                      csvText,
                                      csvPreset,
                                      defaultAccountId,
                                    );
                              if (res.insertedIds.length > 0) {
                                const nextBatches = prependImportBatch(importBatches, {
                                  batchId: `imp-${Date.now().toString(36)}`,
                                  presetName: csvPreset,
                                  accountName:
                                    accountNameById.get(defaultAccountId) ?? defaultAccountId,
                                  createdAt: Date.now(),
                                  insertedIds: res.insertedIds,
                                  duplicatesCount: res.duplicatesCount,
                                });
                                await bridge.settings.set(
                                  'import_batches',
                                  serializeImportBatchesJson(nextBatches),
                                );
                              }
                              setCsvPreview(null);
                              await qc.invalidateQueries();
                              setStatusBanner(
                                `Imported ${res.insertedCount} transactions (${res.duplicatesCount} duplicates skipped).`,
                              );
                            } catch (err) {
                              reportError(err);
                            }
                          }}
                          className="btn btn-primary text-sm"
                        >
                          Import CSV
                        </button>
                      </div>

                      {csvPreview ? (
                        <div className="mb-3 space-y-1.5 rounded-lg border border-line-subtle bg-raised p-3 text-xs">
                          <div className="flex items-center justify-between font-semibold text-ink">
                            <span>
                              Preview: {csvPreview.totalRows} rows · {csvPreview.newCount} new ·{' '}
                              {csvPreview.duplicatesCount} duplicates
                            </span>
                            <button
                              type="button"
                              onClick={() => setCsvPreview(null)}
                              className="text-ink-muted hover:underline"
                            >
                              Dismiss Preview
                            </button>
                          </div>
                          {csvPreview.sampleRows.map((row, idx) => (
                            <div key={idx} className="flex justify-between text-ink-2">
                              <span>
                                {row.occurredOn} · {row.merchant ?? '—'}{' '}
                                {row.isDuplicate ? '(Duplicate)' : '(New)'}
                              </span>
                              <span className="num">{formatMoney(row.amountMinor)}</span>
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {csvPreset === 'custom' ? (
                        <div className="mb-2 grid gap-2 md:grid-cols-3">
                          <input
                            type="text"
                            aria-label="Date column header"
                            placeholder="Date column"
                            value={customDateCol}
                            onChange={(e) => setCustomDateCol(e.target.value)}
                            className="input text-xs"
                          />
                          <select
                            aria-label="Date format"
                            value={customDateFmt}
                            onChange={(e) =>
                              setCustomDateFmt(e.target.value as CsvColumnMapping['dateFormat'])
                            }
                            className="input text-xs"
                          >
                            <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                            <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                            <option value="DD-MM-YYYY">DD-MM-YYYY</option>
                            <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                          </select>
                          <input
                            type="text"
                            aria-label="Merchant column header"
                            placeholder="Merchant column"
                            value={customMerchantCol}
                            onChange={(e) => setCustomMerchantCol(e.target.value)}
                            className="input text-xs"
                          />
                          <input
                            type="text"
                            aria-label="Amount column header"
                            placeholder="Amount column (or leave blank)"
                            value={customAmountCol}
                            onChange={(e) => setCustomAmountCol(e.target.value)}
                            className="input text-xs"
                          />
                          <input
                            type="text"
                            aria-label="Debit column header"
                            placeholder="Debit column (optional)"
                            value={customDebitCol}
                            onChange={(e) => setCustomDebitCol(e.target.value)}
                            className="input text-xs"
                          />
                          <input
                            type="text"
                            aria-label="Credit column header"
                            placeholder="Credit column (optional)"
                            value={customCreditCol}
                            onChange={(e) => setCustomCreditCol(e.target.value)}
                            className="input text-xs"
                          />
                        </div>
                      ) : null}

                      <textarea
                        rows={4}
                        value={csvText}
                        onChange={(e) => setCsvText(e.target.value)}
                        placeholder="Paste CSV content here..."
                        className="w-full rounded-lg border border-line bg-raised p-2 font-mono text-xs text-ink"
                      />

                      {importBatches.length > 0 ? (
                        <div className="mt-3 space-y-1.5 border-t border-line-subtle pt-2.5 text-xs">
                          <div className="font-semibold text-ink">Recent Import Batches</div>
                          {importBatches.map((batch) => (
                            <div
                              key={batch.batchId}
                              className="flex flex-wrap items-center justify-between gap-2 rounded bg-raised px-2.5 py-1.5"
                            >
                              <span className="text-ink-2">
                                {batch.presetName.toUpperCase()} → {batch.accountName} ·{' '}
                                {batch.insertedIds.length} added ({batch.duplicatesCount} dupes
                                skipped)
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    const del = await bridge.transactions.bulkSoftDelete(
                                      batch.insertedIds,
                                    );
                                    const nextBatches = removeImportBatch(
                                      importBatches,
                                      batch.batchId,
                                    );
                                    await bridge.settings.set(
                                      'import_batches',
                                      serializeImportBatchesJson(nextBatches),
                                    );
                                    await qc.invalidateQueries();
                                    setStatusBanner(
                                      `Undid import batch (${del.deletedCount} transactions moved to Trash).`,
                                    );
                                  } catch (err) {
                                    reportError(err);
                                  }
                                }}
                                className="font-semibold text-danger hover:underline"
                              >
                                Undo Import
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </>
                ) : null}
              </section>
            )}

            {activeTab === 'accounts' && (
              <section className="space-y-4" aria-label="Accounts">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-2xl font-bold text-ink">Accounts</h2>
                  <label className="flex items-center gap-2 text-xs text-ink-2">
                    <input
                      type="checkbox"
                      aria-label="Show archived accounts"
                      checked={showArchivedAccounts}
                      onChange={(e) => setShowArchivedAccounts(e.target.checked)}
                    />
                    Show Archived Accounts
                  </label>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await createAccount.mutateAsync({
                        name: newAccName,
                        type: newAccType,
                        openingBalanceMinor: parseMoney(newAccOpening || '0'),
                      });
                      setNewAccName('');
                      setNewAccOpening('0');
                      setStatusBanner('Account created.');
                    } catch (err) {
                      reportError(err);
                    }
                  }}
                  className="flex flex-wrap gap-2 card"
                >
                  <input
                    type="text"
                    required
                    placeholder="Account name (e.g. HDFC Savings)"
                    value={newAccName}
                    onChange={(e) => setNewAccName(e.target.value)}
                    className="input w-auto"
                  />
                  <select
                    aria-label="Account type"
                    value={newAccType}
                    onChange={(e) => setNewAccType(e.target.value as AccountType)}
                    className="input w-auto"
                  >
                    <option value="bank">Bank</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="wallet">Wallet</option>
                    <option value="loan">Loan</option>
                    <option value="investment">Investment</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Opening balance (INR)"
                    value={newAccOpening}
                    onChange={(e) => setNewAccOpening(e.target.value)}
                    className="input w-auto"
                  />
                  <button type="submit" className="btn btn-primary text-sm">
                    Create Account
                  </button>
                </form>

                {editingAccount ? (
                  <form
                    aria-label="Edit Account"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!editAccName.trim()) return;
                      try {
                        await bridge.accounts.update(editingAccount.id, {
                          name: editAccName.trim(),
                          type: editAccType,
                          openingBalanceMinor: parseMoney(editAccOpening || '0'),
                        });
                        await Promise.all([
                          qc.invalidateQueries({ queryKey: ['accounts'] }),
                          qc.invalidateQueries({ queryKey: ['dashboard'] }),
                          qc.invalidateQueries({ queryKey: ['canvas'] }),
                        ]);
                        setEditingAccount(null);
                        setStatusBanner('Account updated.');
                      } catch (err) {
                        reportError(err);
                      }
                    }}
                    className="card space-y-3 border-accent"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-ink">
                        Edit Account: {editingAccount.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setEditingAccount(null)}
                        className="text-xs text-ink-muted hover:text-ink"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        required
                        aria-label="Edit account name"
                        placeholder="Updated account name"
                        value={editAccName}
                        onChange={(e) => setEditAccName(e.target.value)}
                        className="input w-auto"
                      />
                      <select
                        aria-label="Edit account type"
                        value={editAccType}
                        onChange={(e) => setEditAccType(e.target.value as AccountType)}
                        className="input w-auto"
                      >
                        <option value="bank">Bank</option>
                        <option value="cash">Cash</option>
                        <option value="card">Card</option>
                        <option value="wallet">Wallet</option>
                        <option value="loan">Loan</option>
                        <option value="investment">Investment</option>
                      </select>
                      <input
                        type="text"
                        aria-label="Edit opening balance"
                        placeholder="Updated opening balance (INR)"
                        value={editAccOpening}
                        onChange={(e) => setEditAccOpening(e.target.value)}
                        className="input w-auto"
                      />
                      <button type="submit" className="btn btn-primary text-sm">
                        Save Account
                      </button>
                    </div>
                  </form>
                ) : null}

                <div className="grid gap-3 md:grid-cols-3">
                  {allAccounts.map((acc) => (
                    <div key={acc.id} className="card space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="kpi-label">{acc.type}</span>
                        {acc.archived ? <span className="pill">Archived</span> : null}
                      </div>
                      <div className="text-lg font-bold text-ink">{acc.name}</div>
                      <div className="kpi-value text-2xl text-accent-text">
                        {money(acc.balanceMinor, acc.currency)}
                      </div>
                      <div className="flex flex-wrap gap-3 border-t border-line-subtle pt-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAccount(acc);
                            setEditAccName(acc.name);
                            setEditAccType(acc.type);
                            setEditAccOpening(String(acc.openingBalanceMinor / 100));
                          }}
                          className="font-medium text-accent-text hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await bridge.accounts.update(acc.id, { archived: !acc.archived });
                              await Promise.all([
                                qc.invalidateQueries({ queryKey: ['accounts'] }),
                                qc.invalidateQueries({ queryKey: ['dashboard'] }),
                              ]);
                              setStatusBanner(
                                acc.archived ? 'Account restored.' : 'Account archived.',
                              );
                            } catch (err) {
                              reportError(err);
                            }
                          }}
                          className="font-medium text-ink-2 hover:underline"
                        >
                          {acc.archived ? 'Unarchive' : 'Archive'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await bridge.accounts.softDelete(acc.id);
                              if (editingAccount?.id === acc.id) setEditingAccount(null);
                              await Promise.all([
                                qc.invalidateQueries({ queryKey: ['accounts'] }),
                                qc.invalidateQueries({ queryKey: ['dashboard'] }),
                              ]);
                              setStatusBanner('Account deleted.');
                            } catch (err) {
                              reportError(err);
                            }
                          }}
                          className="font-medium text-danger hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {activeTab === 'budgets' && (
              <section className="space-y-6" aria-label="Budgets and Recurring">
                <div className="space-y-4">
                  <h2 className="text-2xl font-bold">Budgets ({selectedMonth})</h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const catId = budgetCatId || expenseCategories[0]?.id;
                      if (!catId) return;
                      try {
                        await bridge.budgets.upsert({
                          categoryId: catId,
                          month: selectedMonth,
                          limitMinor: Math.abs(parseMoney(budgetLimit)),
                          rollover: budgetRollover,
                        });
                        await qc.invalidateQueries({ queryKey: ['budgets'] });
                        setBudgetLimit('');
                        setStatusBanner('Budget saved.');
                      } catch (err) {
                        reportError(err);
                      }
                    }}
                    className="flex flex-wrap items-center gap-2 card"
                  >
                    <select
                      aria-label="Budget category"
                      value={budgetCatId || expenseCategories[0]?.id || ''}
                      onChange={(e) => setBudgetCatId(e.target.value)}
                      className="input w-auto"
                    >
                      {expenseCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      placeholder="Monthly limit (INR)"
                      value={budgetLimit}
                      onChange={(e) => setBudgetLimit(e.target.value)}
                      className="input w-auto"
                    />
                    <label className="flex items-center gap-1 text-sm">
                      <input
                        type="checkbox"
                        checked={budgetRollover}
                        onChange={(e) => setBudgetRollover(e.target.checked)}
                      />
                      Rollover
                    </label>
                    <button type="submit" className="btn btn-primary text-sm">
                      Save Budget
                    </button>
                  </form>

                  <div className="space-y-3">
                    {(budgetsQuery.data ?? []).map((b) => {
                      const level = budgetLevel(b.spentMinor, b.effectiveLimitMinor);
                      const pct =
                        b.effectiveLimitMinor > 0
                          ? Math.min(100, Math.round((b.spentMinor / b.effectiveLimitMinor) * 100))
                          : 0;
                      return (
                        <div
                          key={b.budgetId}
                          className={`card ${level === 'over' ? 'border-danger' : ''}`}
                        >
                          <div className="flex justify-between font-semibold text-ink">
                            <span>{categoryNameById.get(b.categoryId) ?? b.categoryId}</span>
                            <span className="num">
                              {money(b.spentMinor)} / {money(b.effectiveLimitMinor)}
                              {b.isOverBudget ? ' (OVER BUDGET)' : ''}
                            </span>
                          </div>
                          <progress
                            className="bar-progress mt-2"
                            data-level={level}
                            value={pct}
                            max={100}
                            aria-label={`${categoryNameById.get(b.categoryId) ?? b.categoryId} budget usage`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold">Recurring Rules</h3>
                    <button
                      type="button"
                      onClick={async () => {
                        const generated = await bridge.recurring.generateDue(getLocalToday());
                        await qc.invalidateQueries();
                        setStatusBanner(
                          `Generated ${generated.length} due recurring transaction(s).`,
                        );
                      }}
                      className="btn btn-secondary text-xs text-accent-text"
                    >
                      Generate Due Today
                    </button>
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!defaultAccountId) {
                        setStatusBanner('Create an account first.');
                        return;
                      }
                      try {
                        await bridge.recurring.create({
                          template: {
                            accountId: defaultAccountId,
                            categoryId: expenseCategories[0]?.id ?? null,
                            amountMinor: -Math.abs(parseMoney(recAmount)),
                            currency: 'INR',
                            merchant: recMerchant.trim() || null,
                          },
                          frequency: recFreq,
                          intervalN: 1,
                          nextDueOn: recNextDueOn,
                        });
                        await qc.invalidateQueries({ queryKey: ['recurring'] });
                        setRecMerchant('');
                        setRecAmount('');
                        setStatusBanner('Recurring rule saved.');
                      } catch (err) {
                        reportError(err);
                      }
                    }}
                    className="flex flex-wrap gap-2 card"
                  >
                    <input
                      type="text"
                      required
                      placeholder="Merchant / label (e.g. Rent)"
                      value={recMerchant}
                      onChange={(e) => setRecMerchant(e.target.value)}
                      className="input w-auto"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Amount (INR)"
                      value={recAmount}
                      onChange={(e) => setRecAmount(e.target.value)}
                      className="input w-auto"
                    />
                    <select
                      aria-label="Recurring frequency"
                      value={recFreq}
                      onChange={(e) => setRecFreq(e.target.value as RecurringFrequency)}
                      className="input w-auto"
                    >
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                      <option value="yearly">Yearly</option>
                    </select>
                    <input
                      type="date"
                      aria-label="Next due date"
                      value={recNextDueOn}
                      onChange={(e) => setRecNextDueOn(e.target.value)}
                      className="input w-auto"
                    />
                    <button type="submit" className="btn btn-primary text-sm">
                      Add Rule
                    </button>
                  </form>

                  {(recurringQuery.data ?? []).map((rule) => (
                    <div
                      key={rule.id}
                      className="flex items-center justify-between rounded-lg border border-line-subtle bg-surface px-4 py-2 text-sm text-ink"
                    >
                      <span>
                        {rule.template.merchant ?? 'Recurring'} ({rule.frequency}) — Next:{' '}
                        {rule.nextDueOn}
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="font-semibold">
                          {formatMoney(rule.template.amountMinor)}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await bridge.recurring.softDelete(rule.id);
                            await qc.invalidateQueries({ queryKey: ['recurring'] });
                          }}
                          className="text-xs text-danger hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {activeTab === 'categories' && (
              <section className="space-y-4" aria-label="Categories">
                <h2 className="text-2xl font-bold text-ink">Categories & Sub-categories</h2>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await bridge.categories.create({
                        name: newCategoryName,
                        kind: newCategoryKind,
                        parentId: newCategoryParentId || null,
                      });
                      await Promise.all([
                        qc.invalidateQueries({ queryKey: ['categories'] }),
                        qc.invalidateQueries({ queryKey: ['canvas'] }),
                      ]);
                      setNewCategoryName('');
                      setNewCategoryParentId('');
                      setStatusBanner(
                        newCategoryParentId ? 'Sub-category created.' : 'Category created.',
                      );
                    } catch (err) {
                      reportError(err);
                    }
                  }}
                  className="flex flex-wrap items-center gap-2 card"
                >
                  <input
                    type="text"
                    required
                    placeholder={
                      newCategoryParentId ? 'New sub-category name' : 'New category name'
                    }
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    className="input w-auto"
                  />
                  <select
                    aria-label="Category kind"
                    value={newCategoryKind}
                    onChange={(e) => {
                      setNewCategoryKind(e.target.value as 'expense' | 'income');
                      setNewCategoryParentId('');
                    }}
                    className="input w-auto"
                  >
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </select>
                  <select
                    aria-label="Parent Category"
                    value={newCategoryParentId}
                    onChange={(e) => setNewCategoryParentId(e.target.value)}
                    className="input w-auto"
                  >
                    <option value="">Main Category (Top-level)</option>
                    {categories
                      .filter((c) => c.kind === newCategoryKind && !c.parentId)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          Under: {c.name}
                        </option>
                      ))}
                  </select>
                  <button type="submit" className="btn btn-primary text-sm">
                    {newCategoryParentId ? 'Add Sub-category' : 'Add Category'}
                  </button>
                </form>

                <div className="mb-2">
                  <label className="text-xs text-ink-muted">
                    Reassign transactions to (when deleting a category):
                    <select
                      value={reassignTargetId}
                      onChange={(e) => setReassignTargetId(e.target.value)}
                      className="ml-2 input w-auto"
                    >
                      <option value="">None</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.parentId ? `${categoryNameById.get(c.parentId) ?? ''} → ` : ''}
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {categories
                    .filter((c) => !c.parentId)
                    .map((mainCat) => {
                      const subs = categories.filter((s) => s.parentId === mainCat.id);
                      return (
                        <div key={mainCat.id} className="card space-y-2 p-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-ink">
                              {mainCat.name}{' '}
                              <span className="text-xs font-normal text-ink-muted">
                                ({mainCat.kind})
                              </span>
                            </span>
                            <div className="flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  setNewCategoryKind(mainCat.kind);
                                  setNewCategoryParentId(mainCat.id);
                                }}
                                className="font-medium text-accent-text hover:underline"
                              >
                                + Sub-category
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await bridge.categories.softDelete(
                                      mainCat.id,
                                      reassignTargetId || undefined,
                                    );
                                    await qc.invalidateQueries({ queryKey: ['categories'] });
                                  } catch (err) {
                                    reportError(err);
                                  }
                                }}
                                className="text-danger hover:underline"
                              >
                                Delete
                              </button>
                            </div>
                          </div>

                          {subs.length > 0 ? (
                            <ul className="space-y-1 border-t border-line-subtle pt-2">
                              {subs.map((sub) => (
                                <li
                                  key={sub.id}
                                  className="flex items-center justify-between rounded bg-raised px-2.5 py-1.5 text-xs text-ink-2"
                                >
                                  <span>↳ {sub.name}</span>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await bridge.categories.softDelete(
                                          sub.id,
                                          reassignTargetId || undefined,
                                        );
                                        await qc.invalidateQueries({ queryKey: ['categories'] });
                                      } catch (err) {
                                        reportError(err);
                                      }
                                    }}
                                    className="text-danger hover:underline"
                                  >
                                    Delete
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                      );
                    })}
                </div>

                <MerchantRulesPanel
                  categories={categories}
                  onStatus={setStatusBanner}
                  onError={reportError}
                />
                <LegacyMigrationPanel
                  bridge={bridge}
                  onStatus={setStatusBanner}
                  onError={reportError}
                />
              </section>
            )}

            {activeTab === 'goals' && (
              <section className="space-y-4" aria-label="Goals">
                <h2 className="text-2xl font-bold">Goals & Net Worth</h2>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await bridge.goals.create({
                        name: goalName,
                        targetMinor: Math.abs(parseMoney(goalTarget)),
                        dueOn: goalDueOn || null,
                      });
                      await qc.invalidateQueries({ queryKey: ['goals'] });
                      setGoalName('');
                      setGoalTarget('');
                      setGoalDueOn('');
                    } catch (err) {
                      reportError(err);
                    }
                  }}
                  className="flex gap-2 card"
                >
                  <input
                    type="text"
                    required
                    placeholder="Goal name"
                    value={goalName}
                    onChange={(e) => setGoalName(e.target.value)}
                    className="input w-auto"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Target amount (INR)"
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(e.target.value)}
                    className="input w-auto"
                  />
                  <input
                    type="date"
                    aria-label="Goal target date"
                    value={goalDueOn}
                    onChange={(e) => setGoalDueOn(e.target.value)}
                    className="input w-auto"
                  />
                  <button type="submit" className="btn btn-primary text-sm">
                    Add Goal
                  </button>
                </form>
                <div className="space-y-3">
                  {(goalsQuery.data ?? []).map((g) => (
                    <div key={g.goalId} className="flex items-center justify-between card">
                      <div>
                        <div className="font-bold">{g.name}</div>
                        <div className="text-sm text-ink-muted">
                          {formatMoney(g.savedMinor)} / {formatMoney(g.targetMinor)} (
                          {g.percentComplete}
                          %)
                        </div>
                        {g.requiredDailyMinor !== null ? (
                          <div className="text-xs text-ink-muted">
                            Save {formatMoney(g.requiredDailyMinor)} per day to meet the target
                            date.
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await bridge.goals.contribute(g.goalId, 100000);
                          await qc.invalidateQueries({ queryKey: ['goals'] });
                        }}
                        className="btn btn-secondary text-xs text-accent-text"
                      >
                        + ₹1,000
                      </button>
                    </div>
                  ))}
                </div>

                <div className="card">
                  <h3 className="mb-3 font-semibold">Net Worth Timeline (6 Months)</h3>
                  <div className="grid gap-2 md:grid-cols-6">
                    {(dashboardQuery.data?.netWorthTimeline ?? []).map((pt) => (
                      <div
                        key={pt.month}
                        className="rounded-lg border border-line-subtle bg-raised p-2 text-xs"
                      >
                        <div className="font-semibold text-ink-muted">{pt.month}</div>
                        <div className="font-bold text-accent-text">
                          {formatMoney(pt.netWorthMinor)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'reports' && (
              <section className="space-y-4" aria-label="Reports">
                <h2 className="text-2xl font-bold">Reports &amp; Trends</h2>
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="card">
                    <div className="kpi-label">Income this month</div>
                    <div className="kpi-value mt-2 text-positive">
                      {money(dashboardQuery.data?.totals.incomeMinor ?? 0)}
                    </div>
                  </div>
                  <div className="card">
                    <div className="kpi-label">Spent this month</div>
                    <div className="kpi-value mt-2">
                      {money(dashboardQuery.data?.totals.expenseMinor ?? 0)}
                    </div>
                  </div>
                  <div className="card">
                    <div className="kpi-label">Top category</div>
                    <div className="mt-2 font-semibold">
                      {dashboardQuery.data?.breakdown[0]?.categoryName ?? 'No data'}
                    </div>
                  </div>
                </div>
                {dashboardQuery.data?.housing ? (
                  <section className="card space-y-4" aria-label="Housing asset and billing report">
                    <header>
                      <h3 className="text-lg font-semibold">Housing · billing and assets</h3>
                      <p className="mt-1 text-sm text-ink-muted">
                        Shown separately from transaction spending to avoid counting a bill and its
                        payment twice.
                      </p>
                    </header>
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                      <div>
                        <p className="kpi-label">Bills issued for month</p>
                        <p className="num mt-2 text-xl font-semibold">
                          {money(dashboardQuery.data.housing.billedMinor)}
                        </p>
                      </div>
                      <div>
                        <p className="kpi-label">Outstanding on those bills</p>
                        <p className="num mt-2 text-xl font-semibold">
                          {money(dashboardQuery.data.housing.outstandingMinor)}
                        </p>
                      </div>
                      <div>
                        <p className="kpi-label">Payments received this month</p>
                        <p className="num mt-2 text-xl font-semibold">
                          {money(dashboardQuery.data.housing.receivedMinor)}
                        </p>
                      </div>
                      <div>
                        <p className="kpi-label">Prepaid rent applied</p>
                        <p className="num mt-2 text-xl font-semibold">
                          {money(dashboardQuery.data.housing.prepaidRentAppliedMinor)}
                        </p>
                      </div>
                      <div>
                        <p className="kpi-label">Refundable deposit assets</p>
                        <p className="num mt-2 text-xl font-semibold">
                          {money(dashboardQuery.data.housing.refundableDepositAssetMinor)}
                        </p>
                      </div>
                      <div>
                        <p className="kpi-label">Prepaid-rent asset balance</p>
                        <p className="num mt-2 text-xl font-semibold">
                          {money(dashboardQuery.data.housing.prepaidRentAssetMinor)}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-ink-muted">
                      Transaction reports count split child postings, exclude internal transfers and
                      investment-account activity, and do not add housing bill totals or
                      deposit/prepaid-rent assets to consumption expense.
                    </p>
                  </section>
                ) : null}
                <div className="card">
                  <h3 className="mb-3 font-semibold">Monthly trend</h3>
                  <div className="grid gap-2 md:grid-cols-6">
                    {(dashboardQuery.data?.trends ?? []).map((pt) => (
                      <div
                        key={pt.month}
                        className="rounded-lg border border-line-subtle bg-raised p-3 text-xs"
                      >
                        <div className="font-semibold text-ink-muted">{pt.month}</div>
                        <div className="num text-positive">+{money(pt.incomeMinor)}</div>
                        <div className="num">−{money(pt.expenseMinor)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'housing' && <HousingManagerPanel bridge={bridge} />}

            {activeTab === 'calendar' && (
              <FinancialCalendarPanel bridge={bridge} selectedMonth={selectedMonth} />
            )}

            {activeTab === 'cashflow' && (
              <CashflowAnalysisPanel bridge={bridge} selectedMonth={selectedMonth} />
            )}

            {activeTab === 'vault' && <DocumentVaultPanel bridge={bridge} />}

            {activeTab === 'forecast' && (
              <section className="space-y-4" aria-label="Forecast and Safe-to-spend">
                <header>
                  <h2 className="text-2xl font-bold">Forecast &amp; Safe-to-spend</h2>
                  <p className="mt-1 text-sm text-ink-muted">
                    Plan ahead using your current balance and upcoming commitments.
                  </p>
                </header>
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="card">
                    <div className="kpi-label">Safe to spend today</div>
                    <div className="kpi-value mt-2 text-accent-text">
                      {money(dashboardQuery.data?.forecast.safeToSpendTodayMinor ?? 0)}
                    </div>
                    <p className="mt-2 text-xs text-ink-muted">Daily variable-spend allowance</p>
                  </div>
                  <div className="card">
                    <div className="kpi-label">Projected month-end</div>
                    <div className="kpi-value mt-2">
                      {money(dashboardQuery.data?.forecast.projectedEndBalanceMinor ?? 0)}
                    </div>
                    <p className="mt-2 text-xs text-ink-muted">
                      {dashboardQuery.data?.forecast.daysRemainingInMonth ?? 0} days remaining
                    </p>
                  </div>
                  <div className="card">
                    <div className="kpi-label">Upcoming recurring</div>
                    <div className="kpi-value mt-2">
                      {money(dashboardQuery.data?.forecast.upcomingRecurringNetMinor ?? 0)}
                    </div>
                    <p className="mt-2 text-xs text-ink-muted">Scheduled net impact</p>
                  </div>
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="card">
                    <h3 className="mb-3 font-semibold">Confidence range</h3>
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="kpi-value">
                        {money(dashboardQuery.data?.forecast.projectedRangeMinor.low ?? 0)}
                      </div>
                      <span className="pb-1 text-ink-muted">to</span>
                      <div className="kpi-value text-accent-text">
                        {money(dashboardQuery.data?.forecast.projectedRangeMinor.high ?? 0)}
                      </div>
                    </div>
                    <p className="mt-3 text-sm text-ink-muted">
                      A range accounts for normal spending variation.
                    </p>
                  </div>
                  <div className="card">
                    <h3 className="mb-3 font-semibold">Forecast inputs</h3>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span>Current balance</span>
                        <span className="num font-semibold">
                          {money(dashboardQuery.data?.forecast.currentBalanceMinor ?? 0)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Average daily variable spend</span>
                        <span className="num font-semibold">
                          {money(dashboardQuery.data?.forecast.averageDailyVariableSpendMinor ?? 0)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'anomalies' && (
              <section className="space-y-4" aria-label="Anomalies">
                <h2 className="text-2xl font-bold">Anomalies & Duplicate Detection</h2>
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="card">
                    <div className="kpi-label">Duplicates</div>
                    <div className="kpi-value mt-2">
                      {dashboardQuery.data?.anomalies.duplicates.length ?? 0}
                    </div>
                  </div>
                  <div className="card">
                    <div className="kpi-label">Unusual amounts</div>
                    <div className="kpi-value mt-2">
                      {dashboardQuery.data?.anomalies.unusualAmounts.length ?? 0}
                    </div>
                  </div>
                  <div className="card">
                    <div className="kpi-label">Recurring charges</div>
                    <div className="kpi-value mt-2">
                      {dashboardQuery.data?.anomalies.subscriptions.length ?? 0}
                    </div>
                  </div>
                </div>
                <div className="card">
                  <p className="text-sm text-ink-2">
                    Review flagged transactions before changing your budget or recurring rules.
                  </p>
                </div>
              </section>
            )}

            {activeTab === 'subscriptions' && (
              <section className="space-y-4" aria-label="Subscriptions">
                <h2 className="text-2xl font-bold">Subscriptions</h2>
                <SubscriptionManagerPanel
                  detections={dashboardQuery.data?.anomalies.subscriptions ?? []}
                  plans={parseSubscriptionPlansJson(settingsQuery.data?.subscription_plans)}
                  onSave={async (plan) => {
                    const plans = parseSubscriptionPlansJson(
                      settingsQuery.data?.subscription_plans,
                    );
                    await bridge.settings.set(
                      'subscription_plans',
                      JSON.stringify(upsertSubscriptionPlan(plans, plan)),
                    );
                    await qc.invalidateQueries({ queryKey: ['settings'] });
                  }}
                />
              </section>
            )}

            {activeTab === 'import-export' && (
              <section className="space-y-4" aria-label="Import and Export">
                <header>
                  <h2 className="text-2xl font-bold">Transactions</h2>
                  <p className="mt-1 text-sm text-ink-muted">
                    Bring statements in and take data out
                  </p>
                </header>
                <div className="card min-h-[640px] space-y-6 rounded-[22px] p-8">
                  <div>
                    <h3 className="text-xl font-bold">csv</h3>
                    <p className="mt-2 text-sm text-ink-muted">
                      Bring statements in and take data out
                    </p>
                  </div>
                  <div className="space-y-4">
                    {[
                      ['Upload statement', 'Review and continue', 'transactions'],
                      ['Map columns', 'View details', 'transactions'],
                      ['Review duplicates', 'View details', 'transactions'],
                    ].map(([title, detail, destination], index) => (
                      <button
                        key={title}
                        type="button"
                        onClick={() => setActiveTab(destination as TallyoTab)}
                        className={`design-flow-row ${index === 0 ? 'design-flow-row-active' : ''}`}
                      >
                        <span>
                          <span className="block text-base font-semibold text-ink">{title}</span>
                          <span className="mt-1 block text-xs text-ink-muted">{detail}</span>
                        </span>
                        <span className="text-2xl font-bold text-accent-text">›</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-1 items-end justify-end">
                    <button
                      type="button"
                      className="btn btn-primary min-w-56"
                      onClick={() => setActiveTab('transactions')}
                    >
                      Continue
                    </button>
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'sync-backup' && (
              <section className="space-y-4" aria-label="Sync and Backup">
                <h2 className="text-2xl font-bold">Sync, Devices & Backup</h2>
                <div className="card space-y-3">
                  <p className="text-sm text-ink-2">
                    Manage encrypted backups, connected devices, offline changes, and cloud sync.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setActiveTab('settings')}
                    >
                      Open sync & backup settings
                    </button>
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'finance-chat' && (
              <section className="space-y-4" aria-label="Finance Chat">
                <h2 className="text-2xl font-bold">Chat with Your Finances</h2>
                <div className="card">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!chatQuestion.trim()) return;
                      const res = await bridge.ai.askChat(chatQuestion);
                      setChatAnswer(res.answer);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      className="input flex-1"
                      value={chatQuestion}
                      onChange={(e) => setChatQuestion(e.target.value)}
                      placeholder="Ask about your own transactions"
                    />
                    <button type="submit" className="btn btn-primary">
                      Ask
                    </button>
                  </form>
                  {chatAnswer ? <p className="mt-3 text-sm">{chatAnswer}</p> : null}
                </div>
              </section>
            )}

            {activeTab === 'insights' && (
              <section className="space-y-6" aria-label="Insights and Chat">
                <SubscriptionManagerPanel
                  detections={dashboardQuery.data?.anomalies.subscriptions ?? []}
                  plans={parseSubscriptionPlansJson(settingsQuery.data?.subscription_plans)}
                  onSave={async (plan) => {
                    try {
                      const plans = parseSubscriptionPlansJson(
                        settingsQuery.data?.subscription_plans,
                      );
                      await bridge.settings.set(
                        'subscription_plans',
                        JSON.stringify(upsertSubscriptionPlan(plans, plan)),
                      );
                      await qc.invalidateQueries({ queryKey: ['settings'] });
                      setStatusBanner(`Saved subscription details for ${plan.merchant}.`);
                    } catch (err) {
                      reportError(err);
                    }
                  }}
                />
                <div className="card">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold">Monthly Summary ({selectedMonth})</h2>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await bridge.ai.generateMonthlySummary(selectedMonth);
                        setSummaryText(res.text);
                        if (!summaryReviewedMonths.includes(selectedMonth)) {
                          await bridge.settings.set(
                            'summary_reviewed_months',
                            [...summaryReviewedMonths, selectedMonth].join(','),
                          );
                          await qc.invalidateQueries({ queryKey: ['settings'] });
                        }
                      }}
                      className="btn btn-primary text-sm"
                    >
                      Generate Summary
                    </button>
                  </div>
                  {summaryText ? (
                    <pre className="mt-3 whitespace-pre-wrap font-sans text-sm leading-relaxed">
                      {summaryText}
                    </pre>
                  ) : null}
                </div>

                <div className="card">
                  <h2 className="mb-2 text-xl font-bold">Chat with Your Finances</h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!chatQuestion.trim()) return;
                      const res = await bridge.ai.askChat(chatQuestion);
                      setChatAnswer(res.answer);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      placeholder="Ask e.g. What are my account balances or top merchants?"
                      value={chatQuestion}
                      onChange={(e) => setChatQuestion(e.target.value)}
                      className="flex-1 input"
                    />
                    <button type="submit" className="btn btn-primary text-sm">
                      Ask
                    </button>
                  </form>
                  {chatAnswer ? <p className="mt-3 text-sm">{chatAnswer}</p> : null}
                </div>

                <UnderstandActPanel
                  month={selectedMonth}
                  today={getLocalToday()}
                  transactions={recentHistoryItems}
                  categories={categories}
                  accounts={allAccounts}
                  recurringRules={recurringQuery.data ?? []}
                  lockedMonths={lockedMonths}
                  summaryReviewedMonths={summaryReviewedMonths}
                  onStatus={setStatusBanner}
                  onError={reportError}
                />
              </section>
            )}

            {activeTab === 'settings' && (
              <section className="space-y-4" aria-label="Settings">
                <h2 className="text-2xl font-bold">Settings, Sync & Backup</h2>
                <div className="space-y-3 card">
                  <div className="flex items-center justify-between">
                    <span>Appearance Theme</span>
                    <select
                      aria-label="Theme"
                      value={theme}
                      onChange={(e) => setTheme(e.target.value as 'light' | 'dark' | 'system')}
                      className="input w-auto"
                    >
                      <option value="light">Latte (Light)</option>
                      <option value="dark">Mocha (Dark)</option>
                      <option value="system">System</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Text Size (Accessibility)</span>
                    <select
                      aria-label="Text Size"
                      value={String(fontScale)}
                      onChange={(e) => setFontScale(Number(e.target.value) as 1 | 1.15 | 1.3)}
                      className="input w-auto"
                    >
                      <option value="1">Default (100%)</option>
                      <option value="1.15">Large (115%)</option>
                      <option value="1.3">Extra Large (130%)</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Cloud AI Suggestions (Opt-in)</span>
                    <input
                      type="checkbox"
                      aria-label="Enable Cloud AI"
                      checked={settingsQuery.data?.ai_cloud_enabled === 'true'}
                      onChange={async (e) => {
                        await bridge.settings.set(
                          'ai_cloud_enabled',
                          e.target.checked ? 'true' : 'false',
                        );
                        await qc.invalidateQueries({ queryKey: ['settings'] });
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-3 card">
                  <h3 className="font-semibold">Cloud Sync Account</h3>
                  {authStateQuery.data?.signedIn ? (
                    <div className="flex items-center justify-between text-sm">
                      <span>Signed in as {authStateQuery.data.email ?? 'User'}</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await bridge.sync.syncNow();
                              await qc.invalidateQueries();
                              setStatusBanner(
                                `Synced: pushed ${res.pushed}, pulled ${res.pulled}.`,
                              );
                            } catch (err) {
                              reportError(err);
                            }
                          }}
                          className="btn btn-primary text-xs"
                        >
                          Sync Now
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await bridge.auth.signOut();
                            await qc.invalidateQueries({ queryKey: ['auth-state'] });
                            setStatusBanner('Signed out.');
                          }}
                          className="btn btn-secondary text-xs"
                        >
                          Sign Out
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="email"
                        placeholder="Email"
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        className="input w-auto"
                      />
                      <input
                        type="password"
                        placeholder="Password (min 8 chars)"
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        className="input w-auto"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await bridge.auth.signIn(authEmail, authPassword);
                            await qc.invalidateQueries({ queryKey: ['auth-state'] });
                            setStatusBanner('Signed in.');
                          } catch (err) {
                            reportError(err);
                          }
                        }}
                        className="btn btn-primary text-sm"
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await bridge.auth.signUp(authEmail, authPassword);
                            await qc.invalidateQueries({ queryKey: ['auth-state'] });
                            setStatusBanner('Account created & signed in.');
                          } catch (err) {
                            reportError(err);
                          }
                        }}
                        className="btn btn-secondary text-sm text-accent-text"
                      >
                        Sign Up
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-3 card">
                  <h3 className="font-semibold">Encrypted Backup & Restore</h3>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="password"
                      aria-label="Backup passphrase"
                      placeholder="Passphrase (min 6 chars)"
                      value={backupPassphrase}
                      onChange={(e) => setBackupPassphrase(e.target.value)}
                      className="input w-auto"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const b64 = await bridge.backup.exportBase64(backupPassphrase);
                          setBackupPayload(b64);
                          await bridge.settings.set('last_backup_exported_at', String(Date.now()));
                          await qc.invalidateQueries({ queryKey: ['settings'] });
                          setStatusBanner('Encrypted backup exported below.');
                        } catch (err) {
                          reportError(err);
                        }
                      }}
                      className="btn btn-primary text-sm"
                    >
                      Export Encrypted Backup
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const summary = await bridge.backup.restoreBase64(
                            backupPayload,
                            backupPassphrase,
                          );
                          await qc.invalidateQueries();
                          setStatusBanner(
                            `Restored ${summary.accounts} accounts and ${summary.transactions} transactions.`,
                          );
                        } catch (err) {
                          reportError(err);
                        }
                      }}
                      className="btn btn-secondary text-sm text-accent-text"
                    >
                      Restore Backup
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    aria-label="Encrypted backup payload"
                    placeholder="Encrypted backup payload (base64)..."
                    value={backupPayload}
                    onChange={(e) => setBackupPayload(e.target.value)}
                    className="w-full w-full rounded-lg border border-line bg-raised p-2 font-mono text-xs text-ink"
                  />
                </div>

                <TrustSettingsPanel
                  settings={settingsQuery.data ?? {}}
                  signedIn={Boolean(authStateQuery.data?.signedIn)}
                  currentDeviceId={authStateQuery.data?.deviceId ?? ''}
                  backupPayload={backupPayload}
                  backupPassphrase={backupPassphrase}
                  onLockNow={() => setAppLockState(true)}
                  onRefreshSignIn={() => setAccessRequired(true)}
                  onStatus={setStatusBanner}
                  onError={reportError}
                />
              </section>
            )}
          </div>
        </main>
      </div>

      {/* Add / Edit Transaction Modal */}
      {quickAddOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingTx ? 'Edit Transaction' : 'Add Transaction'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={handleSaveTransaction}
            className="w-full max-w-lg space-y-3 rounded-2xl border border-line bg-surface p-6 text-ink shadow-pop"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-ink">
                {editingTx ? 'Edit Transaction' : 'Quick Add Transaction'}
              </h3>
              <button
                type="button"
                onClick={() => setQuickAddOpen(false)}
                className="text-sm text-ink-muted hover:text-ink"
              >
                Close
              </button>
            </div>

            {editingTx && editingReceiptBase64 ? (
              <div className="space-y-2" aria-label="Receipt Attachment">
                <img
                  src={`data:image/jpeg;base64,${editingReceiptBase64}`}
                  alt="Attached receipt"
                  className="max-h-48 rounded border border-line-subtle object-contain"
                />
                <button
                  type="button"
                  className="text-xs text-danger hover:underline"
                  onClick={async () => {
                    await bridge.receipts.removeByTransactionId(editingTx.id);
                    setEditingReceiptBase64(null);
                  }}
                >
                  Remove receipt
                </button>
              </div>
            ) : null}

            {!editingTx ? (
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder='NL entry e.g. "spent 450 on Swiggy yesterday"'
                    value={nlPhrase}
                    onChange={(e) => setNlPhrase(e.target.value)}
                    className="flex-1 input w-auto"
                  />
                  <button
                    type="button"
                    onClick={handleParseNaturalLanguage}
                    className="btn btn-secondary text-xs text-accent-text"
                  >
                    Parse
                  </button>
                </div>
                {bridge.ai.ocrReceipt ? (
                  <label className="block text-xs text-ink-muted">
                    Scan Receipt Image (on-device OCR):
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleReceiptUpload}
                      className="mt-1 block w-full text-xs"
                    />
                  </label>
                ) : null}

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={handleRepeatLast}
                    className="rounded-md border border-accent bg-accent-muted px-2.5 py-1 text-xs font-semibold text-accent-text hover:opacity-90"
                  >
                    Repeat Last
                  </button>
                  {quickTemplates.map((tpl) => (
                    <span
                      key={tpl.id}
                      className="inline-flex items-center rounded-md border border-line-subtle bg-raised text-xs text-ink-secondary"
                    >
                      <button
                        type="button"
                        onClick={() => applyQuickTemplate(tpl)}
                        className="px-2 py-1 font-medium hover:text-ink"
                      >
                        {tpl.label}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove template ${tpl.label}`}
                        onClick={() => handleRemoveTemplate(tpl.id)}
                        className="border-l border-line-subtle px-1.5 py-1 text-ink-muted hover:text-danger-text"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Transaction Type"
                value={txType}
                onChange={(e) => setTxType(e.target.value as 'expense' | 'income' | 'transfer')}
                className="input"
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                {!editingTx ? <option value="transfer">Transfer</option> : null}
              </select>
              <input
                type="text"
                required
                aria-label="Amount"
                placeholder="Amount (e.g. 450 or 450+120)"
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                className="input"
              />
            </div>

            {getCalculatorPreview(txAmount) ? (
              <div className="num text-xs font-medium text-accent-text">
                = {getCalculatorPreview(txAmount)}
              </div>
            ) : null}

            {txType !== 'transfer' ? (
              <div className="space-y-1.5">
                <div className="flex gap-2">
                  <input
                    type="text"
                    aria-label="Merchant"
                    placeholder="Merchant (e.g. Swiggy)"
                    value={txMerchant}
                    onChange={(e) => setTxMerchant(e.target.value)}
                    className="flex-1 input"
                  />
                  <button
                    type="button"
                    onClick={handleSuggestCategory}
                    className="btn btn-secondary text-xs"
                  >
                    Suggest Category
                  </button>
                </div>
                {merchantSuggestions.length > 0 ? (
                  <div
                    role="listbox"
                    aria-label="Merchant suggestions"
                    className="flex flex-wrap gap-1.5"
                  >
                    {merchantSuggestions.map((s) => {
                      const catLabel = s.lastCategoryId
                        ? categoryNameById.get(s.lastCategoryId)
                        : null;
                      return (
                        <button
                          key={s.value}
                          type="button"
                          onClick={() => applyMerchantSuggestion(s)}
                          className="rounded-md border border-line-subtle bg-raised px-2 py-0.5 text-xs text-ink-secondary hover:border-accent hover:text-ink"
                        >
                          {s.value} · {formatMoney(s.lastAmountMinor)}
                          {catLabel ? ` · ${catLabel}` : ''}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label={txType === 'transfer' ? 'From Account' : 'Account'}
                value={defaultAccountId}
                onChange={(e) => setTxAccountId(e.target.value)}
                className="input"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              {txType === 'transfer' ? (
                <select
                  aria-label="To Account"
                  value={defaultToAccountId}
                  onChange={(e) => setTxToAccountId(e.target.value)}
                  className="input"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  aria-label="Category"
                  value={defaultCategoryId}
                  onChange={(e) => {
                    setTxCategoryId(e.target.value);
                    setCategoryTouched(true);
                    setSuggestedCategoryHint(null);
                  }}
                  className="input"
                >
                  {orderedModalCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parentId ? `↳ ${c.name}` : c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {suggestedCategoryHint && txType !== 'transfer' ? (
              <div className="text-xs font-medium text-accent-text">{suggestedCategoryHint}</div>
            ) : null}

            {txType !== 'transfer' ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setInlineSubCatOpen((prev) => !prev);
                    if (!inlineSubCatParentId) {
                      const currentParent =
                        categories.find((c) => c.id === defaultCategoryId && !c.parentId)?.id ??
                        modalParentCategories[0]?.id ??
                        '';
                      setInlineSubCatParentId(currentParent);
                    }
                  }}
                  className="text-xs font-semibold text-accent-text hover:underline"
                >
                  {inlineSubCatOpen
                    ? 'Cancel Sub-category'
                    : '+ New Sub-category under Main Category'}
                </button>

                {inlineSubCatOpen ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line-subtle bg-raised p-2.5">
                    <select
                      aria-label="Main category for new sub-category"
                      value={inlineSubCatParentId || modalParentCategories[0]?.id || ''}
                      onChange={(e) => setInlineSubCatParentId(e.target.value)}
                      className="input w-auto text-xs"
                    >
                      {modalParentCategories.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      aria-label="New sub-category name"
                      placeholder="Sub-category name"
                      value={inlineSubCatName}
                      onChange={(e) => setInlineSubCatName(e.target.value)}
                      className="input flex-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const parentId = inlineSubCatParentId || modalParentCategories[0]?.id;
                        if (!parentId || !inlineSubCatName.trim()) return;
                        try {
                          const created = await bridge.categories.create({
                            name: inlineSubCatName.trim(),
                            kind: effectiveModalKind,
                            parentId,
                          });
                          await Promise.all([
                            qc.invalidateQueries({ queryKey: ['categories'] }),
                            qc.invalidateQueries({ queryKey: ['canvas'] }),
                          ]);
                          setTxCategoryId(created.id);
                          setCategoryTouched(true);
                          setSuggestedCategoryHint(null);
                          setInlineSubCatName('');
                          setInlineSubCatOpen(false);
                          setStatusBanner(`Created sub-category "${created.name}".`);
                        } catch (err) {
                          reportError(err);
                        }
                      }}
                      className="btn btn-secondary text-xs text-accent-text"
                    >
                      Add
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-ink-muted">Date preset:</span>
                <button
                  type="button"
                  onClick={() => setTxDate(getLocalToday())}
                  className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                    txDate === getLocalToday()
                      ? 'border-accent bg-accent-muted text-accent-text'
                      : 'border-line-subtle bg-raised text-ink-secondary hover:bg-surface'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setTxDate(getLocalYesterday())}
                  className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                    txDate === getLocalYesterday()
                      ? 'border-accent bg-accent-muted text-accent-text'
                      : 'border-line-subtle bg-raised text-ink-secondary hover:bg-surface'
                  }`}
                >
                  Yesterday
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  required
                  aria-label="Date"
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="input"
                />
                <input
                  type="text"
                  aria-label="Note"
                  placeholder="Note (optional)"
                  value={txNote}
                  onChange={(e) => setTxNote(e.target.value)}
                  className="input"
                />
              </div>
              {noteSuggestions.length > 0 ? (
                <div
                  role="listbox"
                  aria-label="Note suggestions"
                  className="flex flex-wrap gap-1.5"
                >
                  {noteSuggestions.map((s) => (
                    <button
                      key={s.value}
                      type="button"
                      onClick={() => applyNoteSuggestion(s)}
                      className="rounded-md border border-line-subtle bg-raised px-2 py-0.5 text-xs text-ink-secondary hover:border-accent hover:text-ink"
                    >
                      {s.value} · {formatMoney(s.lastAmountMinor)}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="flex gap-2">
              <button type="submit" data-testid="save-tx-btn" className="btn btn-primary flex-1">
                {editingTx ? 'Update Transaction' : 'Save Transaction'}
              </button>
              {!editingTx && txType !== 'transfer' ? (
                <button
                  type="button"
                  onClick={handlePinTemplate}
                  className="btn btn-secondary text-xs text-accent-text"
                >
                  Pin as Template
                </button>
              ) : null}
            </div>
          </form>
        </div>
      ) : null}

      <CommandPaletteModal
        open={commandPaletteOpen}
        actions={commandActions}
        onClose={() => setCommandPaletteOpen(false)}
      />
      <KeyboardCheatSheetModal open={cheatSheetOpen} onClose={() => setCheatSheetOpen(false)} />
      <SplitTransactionModal
        open={splitModalOpen}
        bridge={bridge}
        accounts={accounts}
        categories={categories}
        onClose={() => setSplitModalOpen(false)}
        onStatus={setStatusBanner}
        onError={reportError}
      />
      <LockScreenOverlay
        locked={appLocked}
        unlockAnimating={unlockAnimating}
        config={lockConfig}
        onUnlocked={async () => {
          await setAppLockState(false);
          setUnlockAnimating(true);
          setTimeout(() => setUnlockAnimating(false), 520);
        }}
        onSkipUnlockAnimation={() => setUnlockAnimating(false)}
      />
    </div>
  );
}
