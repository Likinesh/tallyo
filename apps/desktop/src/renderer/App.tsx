import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  formatDate,
  formatMoney,
  parseMoney,
  toLocalDateString,
  type AccountType,
  type CsvColumnMapping,
  type RecurringFrequency,
  type Transaction,
} from '@tallyo/core';
import {
  useAccounts,
  useAuthState,
  useBudgetsProgress,
  useCategories,
  useCreateAccount,
  useCreateTransaction,
  useDashboardReport,
  useDeleteTransaction,
  useGoals,
  useRecurringRules,
  useSettings,
  useSyncStatus,
  useTallyoBridge,
  useTransactionsSearch,
  useUiStore,
  useUpdateTransaction,
  type TallyoTab,
} from '@tallyo/ui';
import { useQueryClient } from '@tanstack/react-query';
import { CanvasView } from './CanvasView.js';

const TABS: readonly { id: TallyoTab; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'canvas', label: 'Expense Canvas' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'budgets', label: 'Budgets & Recurring' },
  { id: 'categories', label: 'Categories' },
  { id: 'goals', label: 'Goals & Net Worth' },
  { id: 'insights', label: 'Insights & Chat' },
  { id: 'settings', label: 'Settings' },
];

function getLocalToday(): string {
  return toLocalDateString(Date.now(), -new Date().getTimezoneOffset());
}

/** Main Tallyo Desktop application component. */
export function DesktopApp() {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();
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

  const accountsQuery = useAccounts();
  const categoriesQuery = useCategories();
  const dashboardQuery = useDashboardReport(selectedMonth);
  const budgetsQuery = useBudgetsProgress(selectedMonth);
  const recurringQuery = useRecurringRules();
  const goalsQuery = useGoals();
  const settingsQuery = useSettings();
  const syncStatusQuery = useSyncStatus();
  const authStateQuery = useAuthState();
  const searchResults = useTransactionsSearch({
    text: searchQuery || undefined,
    accountId: searchAccountId || undefined,
    categoryId: searchCategoryId || undefined,
    fromDate: filterFromDate || undefined,
    toDate: filterToDate || undefined,
    minAmountMinor: parseOptionalMinor(filterMinRupees),
    maxAmountMinor: parseOptionalMinor(filterMaxRupees),
    limit: pageSize,
    offset: pageOffset,
  });

  const createAccount = useCreateAccount();
  const createTx = useCreateTransaction();
  const updateTx = useUpdateTransaction();
  const deleteTx = useDeleteTransaction();

  // Transaction modal state (add or edit)
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txType, setTxType] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txMerchant, setTxMerchant] = useState('');
  const [txDate, setTxDate] = useState(() => getLocalToday());
  const [txAccountId, setTxAccountId] = useState('');
  const [txToAccountId, setTxToAccountId] = useState('');
  const [txCategoryId, setTxCategoryId] = useState('');
  const [txNote, setTxNote] = useState('');
  const [nlPhrase, setNlPhrase] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Account creation form state
  const [newAccName, setNewAccName] = useState('');
  const [newAccType, setNewAccType] = useState<AccountType>('bank');
  const [newAccOpening, setNewAccOpening] = useState('0');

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
  const [reassignTargetId, setReassignTargetId] = useState('');

  // Backup & Auth state in Settings
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupPayload, setBackupPayload] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');

  const accounts = accountsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const expenseCategories = categories.filter((c) => c.kind === 'expense');
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));
  const accountNameById = new Map(accounts.map((a) => [a.id, a.name]));

  const defaultAccountId = txAccountId || accounts[0]?.id || '';
  const defaultToAccountId =
    txToAccountId || accounts.find((a) => a.id !== defaultAccountId)?.id || '';
  const effectiveModalKind = txType === 'income' ? 'income' : 'expense';
  const defaultCategoryId =
    txCategoryId ||
    categories.find((c) => c.kind === effectiveModalKind)?.id ||
    categories[0]?.id ||
    '';

  function reportError(err: unknown) {
    setStatusBanner(err instanceof Error ? err.message : 'Operation failed.');
  }

  function openAddModal() {
    setEditingTx(null);
    setTxType('expense');
    setTxAmount('');
    setTxMerchant('');
    setTxDate(getLocalToday());
    setTxAccountId(accounts[0]?.id ?? '');
    setTxToAccountId(accounts[1]?.id ?? '');
    setTxCategoryId(expenseCategories[0]?.id ?? '');
    setTxNote('');
    setQuickAddOpen(true);
  }

  function openEditModal(tx: Transaction) {
    setEditingTx(tx);
    setTxType(tx.amountMinor < 0 ? 'expense' : 'income');
    setTxAmount(String(Math.abs(tx.amountMinor) / 100));
    setTxMerchant(tx.merchant ?? '');
    setTxDate(tx.occurredOn);
    setTxAccountId(tx.accountId);
    setTxCategoryId(tx.categoryId ?? '');
    setTxNote(tx.note ?? '');
    setQuickAddOpen(true);
  }

  async function handleSaveTransaction(e: FormEvent) {
    e.preventDefault();
    try {
      const absMinor = Math.abs(parseMoney(txAmount));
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
        if (cat) setTxCategoryId(cat.id);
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
        setStatusBanner(`Suggested category: ${res.categoryName} (${res.source})`);
      }
    } catch (err) {
      reportError(err);
    }
  }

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

  const isDark = theme === 'dark';

  return (
    <div className={isDark ? 'dark' : ''} style={{ fontSize: `${Math.round(16 * fontScale)}px` }}>
      <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        {/* Sidebar */}
        <aside
          aria-label="Primary Navigation"
          className="w-60 shrink-0 border-r border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h1 className="text-xl font-bold text-teal-700 dark:text-teal-400">Tallyo</h1>
              <p className="text-xs text-slate-500">Offline-First Ledger</p>
            </div>
            <span
              data-testid="sync-status-badge"
              title={syncSnap?.lastError ?? undefined}
              className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
            >
              {syncBadgeLabel}
            </span>
          </div>

          <button
            type="button"
            data-testid="quick-add-btn"
            onClick={openAddModal}
            className="mb-4 w-full rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-800"
          >
            + Add Transaction
          </button>

          <nav className="space-y-1">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`nav-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`w-full rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                  activeTab === tab.id
                    ? 'bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="mt-6 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <label className="block text-xs font-medium text-slate-500">
              Active Month
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700"
              />
            </label>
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
                className="w-full rounded border border-teal-600 px-2 py-1 text-xs font-semibold text-teal-700 dark:text-teal-400"
              >
                Sync Now
              </button>
            ) : null}
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1 p-6">
          {statusBanner ? (
            <div
              role="status"
              className="mb-4 flex items-center justify-between rounded-lg border border-teal-200 bg-teal-50 px-4 py-2 text-sm text-teal-900 dark:border-teal-800 dark:bg-teal-950 dark:text-teal-200"
            >
              <span>{statusBanner}</span>
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="text-xs underline"
              >
                Dismiss
              </button>
            </div>
          ) : null}

          {activeTab === 'dashboard' && (
            <section className="space-y-6" aria-label="Dashboard">
              <h2 className="text-2xl font-bold">Dashboard ({selectedMonth})</h2>
              <div className="grid gap-4 md:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-xs text-slate-500">Month Income</div>
                  <div className="mt-1 text-2xl font-bold text-emerald-600">
                    {formatMoney(dashboardQuery.data?.totals.incomeMinor ?? 0)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-xs text-slate-500">Month Spend</div>
                  <div className="mt-1 text-2xl font-bold text-rose-600">
                    {formatMoney(dashboardQuery.data?.totals.expenseMinor ?? 0)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-xs text-slate-500">Safe to Spend Today</div>
                  <div className="mt-1 text-2xl font-bold text-teal-700 dark:text-teal-400">
                    {formatMoney(dashboardQuery.data?.forecast.safeToSpendTodayMinor ?? 0)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-xs text-slate-500">Projected Month-End Range</div>
                  <div className="mt-1 text-sm font-semibold">
                    {formatMoney(dashboardQuery.data?.forecast.projectedRangeMinor.low ?? 0)} –{' '}
                    {formatMoney(dashboardQuery.data?.forecast.projectedRangeMinor.high ?? 0)}
                  </div>
                </div>
              </div>

              <div className="grid gap-6 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="mb-3 font-semibold">Account Balances</h3>
                  {accounts.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No accounts yet. Create one in Accounts.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {accounts.map((acc) => (
                        <li
                          key={acc.id}
                          className="flex items-center justify-between border-b border-slate-100 pb-2 text-sm dark:border-slate-800"
                        >
                          <span>
                            {acc.name}{' '}
                            <span className="text-xs uppercase text-slate-400">({acc.type})</span>
                          </span>
                          <span className="font-semibold">
                            {formatMoney(acc.balanceMinor, { currency: acc.currency })}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="mb-3 font-semibold">Top Spending Categories</h3>
                  <ul className="space-y-2">
                    {(dashboardQuery.data?.breakdown ?? []).slice(0, 6).map((item) => (
                      <li
                        key={item.categoryName}
                        className="flex items-center justify-between text-sm"
                      >
                        <span>{item.categoryName}</span>
                        <span className="font-semibold">{formatMoney(item.totalMinor)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-3 font-semibold">6-Month Income vs Expense Trend</h3>
                <div className="grid gap-2 md:grid-cols-6">
                  {(dashboardQuery.data?.trends ?? []).map((pt) => (
                    <div
                      key={pt.month}
                      className="rounded-lg border border-slate-100 p-2 text-xs dark:border-slate-800"
                    >
                      <div className="font-semibold text-slate-500">{pt.month}</div>
                      <div className="text-emerald-600">+{formatMoney(pt.incomeMinor)}</div>
                      <div className="text-rose-600">-{formatMoney(pt.expenseMinor)}</div>
                    </div>
                  ))}
                </div>
              </div>

              {dashboardQuery.data &&
              (dashboardQuery.data.anomalies.duplicates.length > 0 ||
                dashboardQuery.data.anomalies.unusualAmounts.length > 0 ||
                dashboardQuery.data.anomalies.subscriptions.length > 0) ? (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  <h3 className="font-semibold">Detected Alerts & Subscriptions</h3>
                  <p>
                    Duplicates: {dashboardQuery.data.anomalies.duplicates.length} | Unusual:{' '}
                    {dashboardQuery.data.anomalies.unusualAmounts.length} | Subscriptions:{' '}
                    {dashboardQuery.data.anomalies.subscriptions.length}
                  </p>
                </div>
              ) : null}
            </section>
          )}

          {activeTab === 'canvas' && (
            <CanvasView
              activeMonth={selectedMonth}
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
                <h2 className="text-2xl font-bold">Transactions</h2>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const csv = await bridge.transactions.exportCsv();
                      setCsvText(csv);
                      setStatusBanner('Exported CSV into import/export box below.');
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700"
                  >
                    Export CSV
                  </button>
                  <button
                    type="button"
                    onClick={openAddModal}
                    className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white"
                  >
                    + New
                  </button>
                </div>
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
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
                <select
                  aria-label="Filter by account"
                  value={searchAccountId ?? ''}
                  onChange={(e) => {
                    setSearchAccountId(e.target.value || null);
                    setPageOffset(0);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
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
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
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
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
                <input
                  type="date"
                  aria-label="To date"
                  value={filterToDate}
                  onChange={(e) => {
                    setFilterToDate(e.target.value);
                    setPageOffset(0);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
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
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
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
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                    <tr>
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
                        className="border-b border-slate-100 dark:border-slate-800"
                      >
                        <td className="px-4 py-2.5">{formatDate(tx.occurredOn)}</td>
                        <td className="px-4 py-2.5 font-medium">{tx.merchant || tx.note || '—'}</td>
                        <td className="px-4 py-2.5">
                          {accountNameById.get(tx.accountId) ?? tx.accountId}
                        </td>
                        <td className="px-4 py-2.5">
                          {tx.transferGroupId
                            ? 'Transfer'
                            : tx.categoryId
                              ? (categoryNameById.get(tx.categoryId) ?? 'Uncategorized')
                              : 'Uncategorized'}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-semibold ${
                            tx.amountMinor < 0 ? 'text-rose-600' : 'text-emerald-600'
                          }`}
                        >
                          {formatMoney(tx.amountMinor, { currency: tx.currency })}
                        </td>
                        <td className="space-x-2 px-4 py-2.5 text-right">
                          {!tx.transferGroupId ? (
                            <button
                              type="button"
                              onClick={() => openEditModal(tx)}
                              className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
                            >
                              Edit
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => deleteTx.mutate(tx.id)}
                            className="text-xs font-medium text-rose-600 hover:underline"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Total matching: {searchResults.data?.totalCount ?? 0}</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={pageOffset === 0}
                    onClick={() => setPageOffset((p) => Math.max(0, p - pageSize))}
                    className="rounded border border-slate-300 px-2 py-1 disabled:opacity-40 dark:border-slate-700"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={!searchResults.data?.hasMore}
                    onClick={() => setPageOffset((p) => p + pageSize)}
                    className="rounded border border-slate-300 px-2 py-1 disabled:opacity-40 dark:border-slate-700"
                  >
                    Next
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-2 font-semibold">CSV Import / Export</h3>
                <div className="mb-2 flex flex-wrap gap-2">
                  <select
                    aria-label="CSV Preset"
                    value={csvPreset}
                    onChange={(e) =>
                      setCsvPreset(
                        e.target.value as 'tallyo' | 'hdfc' | 'icici' | 'sbi' | 'upi' | 'custom',
                      )
                    }
                    className="rounded border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700"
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
                        await qc.invalidateQueries();
                        setStatusBanner(
                          `Imported ${res.insertedCount} transactions (${res.duplicatesCount} duplicates skipped).`,
                        );
                      } catch (err) {
                        reportError(err);
                      }
                    }}
                    className="rounded bg-teal-700 px-3 py-1 text-sm font-medium text-white"
                  >
                    Import CSV
                  </button>
                </div>

                {csvPreset === 'custom' ? (
                  <div className="mb-2 grid gap-2 md:grid-cols-3">
                    <input
                      type="text"
                      aria-label="Date column header"
                      placeholder="Date column"
                      value={customDateCol}
                      onChange={(e) => setCustomDateCol(e.target.value)}
                      className="rounded border border-slate-300 bg-transparent px-2 py-1 text-xs dark:border-slate-700"
                    />
                    <select
                      aria-label="Date format"
                      value={customDateFmt}
                      onChange={(e) =>
                        setCustomDateFmt(e.target.value as CsvColumnMapping['dateFormat'])
                      }
                      className="rounded border border-slate-300 bg-transparent px-2 py-1 text-xs dark:border-slate-700"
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
                      className="rounded border border-slate-300 bg-transparent px-2 py-1 text-xs dark:border-slate-700"
                    />
                    <input
                      type="text"
                      aria-label="Amount column header"
                      placeholder="Amount column (or leave blank)"
                      value={customAmountCol}
                      onChange={(e) => setCustomAmountCol(e.target.value)}
                      className="rounded border border-slate-300 bg-transparent px-2 py-1 text-xs dark:border-slate-700"
                    />
                    <input
                      type="text"
                      aria-label="Debit column header"
                      placeholder="Debit column (optional)"
                      value={customDebitCol}
                      onChange={(e) => setCustomDebitCol(e.target.value)}
                      className="rounded border border-slate-300 bg-transparent px-2 py-1 text-xs dark:border-slate-700"
                    />
                    <input
                      type="text"
                      aria-label="Credit column header"
                      placeholder="Credit column (optional)"
                      value={customCreditCol}
                      onChange={(e) => setCustomCreditCol(e.target.value)}
                      className="rounded border border-slate-300 bg-transparent px-2 py-1 text-xs dark:border-slate-700"
                    />
                  </div>
                ) : null}

                <textarea
                  rows={4}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder="Paste CSV content here..."
                  className="w-full rounded border border-slate-300 bg-transparent p-2 font-mono text-xs dark:border-slate-700"
                />
              </div>
            </section>
          )}

          {activeTab === 'accounts' && (
            <section className="space-y-4" aria-label="Accounts">
              <h2 className="text-2xl font-bold">Accounts</h2>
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
                className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <input
                  type="text"
                  required
                  placeholder="Account name (e.g. HDFC Savings)"
                  value={newAccName}
                  onChange={(e) => setNewAccName(e.target.value)}
                  className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                />
                <select
                  aria-label="Account type"
                  value={newAccType}
                  onChange={(e) => setNewAccType(e.target.value as AccountType)}
                  className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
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
                  className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                />
                <button
                  type="submit"
                  className="rounded bg-teal-700 px-4 py-1.5 text-sm font-semibold text-white"
                >
                  Create Account
                </button>
              </form>

              <div className="grid gap-3 md:grid-cols-3">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="text-xs uppercase text-slate-400">{acc.type}</div>
                    <div className="text-lg font-bold">{acc.name}</div>
                    <div className="mt-2 text-xl font-semibold text-teal-700 dark:text-teal-400">
                      {formatMoney(acc.balanceMinor, { currency: acc.currency })}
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
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <select
                    aria-label="Budget category"
                    value={budgetCatId || expenseCategories[0]?.id || ''}
                    onChange={(e) => setBudgetCatId(e.target.value)}
                    className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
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
                    className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                  />
                  <label className="flex items-center gap-1 text-sm">
                    <input
                      type="checkbox"
                      checked={budgetRollover}
                      onChange={(e) => setBudgetRollover(e.target.checked)}
                    />
                    Rollover
                  </label>
                  <button
                    type="submit"
                    className="rounded bg-teal-700 px-4 py-1.5 text-sm font-semibold text-white"
                  >
                    Save Budget
                  </button>
                </form>

                <div className="space-y-3">
                  {(budgetsQuery.data ?? []).map((b) => (
                    <div
                      key={b.budgetId}
                      className={`rounded-xl border p-4 ${
                        b.isOverBudget
                          ? 'border-rose-400 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/30'
                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex justify-between font-semibold">
                        <span>{categoryNameById.get(b.categoryId) ?? b.categoryId}</span>
                        <span>
                          {formatMoney(b.spentMinor)} / {formatMoney(b.effectiveLimitMinor)}
                          {b.isOverBudget ? ' (OVER BUDGET)' : ''}
                        </span>
                      </div>
                    </div>
                  ))}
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
                    className="rounded border border-teal-600 px-3 py-1 text-xs font-semibold text-teal-700 dark:text-teal-400"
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
                  className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <input
                    type="text"
                    required
                    placeholder="Merchant / label (e.g. Rent)"
                    value={recMerchant}
                    onChange={(e) => setRecMerchant(e.target.value)}
                    className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Amount (INR)"
                    value={recAmount}
                    onChange={(e) => setRecAmount(e.target.value)}
                    className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                  />
                  <select
                    aria-label="Recurring frequency"
                    value={recFreq}
                    onChange={(e) => setRecFreq(e.target.value as RecurringFrequency)}
                    className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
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
                    className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                  />
                  <button
                    type="submit"
                    className="rounded bg-teal-700 px-4 py-1.5 text-sm font-semibold text-white"
                  >
                    Add Rule
                  </button>
                </form>

                {(recurringQuery.data ?? []).map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm dark:border-slate-800 dark:bg-slate-900"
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
                        className="text-xs text-rose-600 hover:underline"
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
              <h2 className="text-2xl font-bold">Categories</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await bridge.categories.create({
                      name: newCategoryName,
                      kind: newCategoryKind,
                    });
                    await qc.invalidateQueries({ queryKey: ['categories'] });
                    setNewCategoryName('');
                    setStatusBanner('Category created.');
                  } catch (err) {
                    reportError(err);
                  }
                }}
                className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <input
                  type="text"
                  required
                  placeholder="New category name"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                />
                <select
                  aria-label="Category kind"
                  value={newCategoryKind}
                  onChange={(e) => setNewCategoryKind(e.target.value as 'expense' | 'income')}
                  className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                >
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                </select>
                <button
                  type="submit"
                  className="rounded bg-teal-700 px-4 py-1.5 text-sm font-semibold text-white"
                >
                  Add Category
                </button>
              </form>

              <div className="mb-2">
                <label className="text-xs text-slate-500">
                  Reassign transactions to (when deleting a category):
                  <select
                    value={reassignTargetId}
                    onChange={(e) => setReassignTargetId(e.target.value)}
                    className="ml-2 rounded border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700"
                  >
                    <option value="">None</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid gap-2 md:grid-cols-3">
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <span>
                      {cat.name} <span className="text-xs text-slate-400">({cat.kind})</span>
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await bridge.categories.softDelete(cat.id, reassignTargetId || undefined);
                          await qc.invalidateQueries({ queryKey: ['categories'] });
                        } catch (err) {
                          reportError(err);
                        }
                      }}
                      className="text-xs text-rose-600 hover:underline"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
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
                    });
                    await qc.invalidateQueries({ queryKey: ['goals'] });
                    setGoalName('');
                    setGoalTarget('');
                  } catch (err) {
                    reportError(err);
                  }
                }}
                className="flex gap-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <input
                  type="text"
                  required
                  placeholder="Goal name"
                  value={goalName}
                  onChange={(e) => setGoalName(e.target.value)}
                  className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                />
                <input
                  type="text"
                  required
                  placeholder="Target amount (INR)"
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                />
                <button
                  type="submit"
                  className="rounded bg-teal-700 px-4 py-1.5 text-sm font-semibold text-white"
                >
                  Add Goal
                </button>
              </form>
              <div className="space-y-3">
                {(goalsQuery.data ?? []).map((g) => (
                  <div
                    key={g.goalId}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <div className="font-bold">{g.name}</div>
                      <div className="text-sm text-slate-500">
                        {formatMoney(g.savedMinor)} / {formatMoney(g.targetMinor)} (
                        {g.percentComplete}
                        %)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await bridge.goals.contribute(g.goalId, 100000);
                        await qc.invalidateQueries({ queryKey: ['goals'] });
                      }}
                      className="rounded border border-teal-600 px-3 py-1 text-xs font-semibold text-teal-700 dark:text-teal-400"
                    >
                      + ₹1,000
                    </button>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="mb-3 font-semibold">Net Worth Timeline (6 Months)</h3>
                <div className="grid gap-2 md:grid-cols-6">
                  {(dashboardQuery.data?.netWorthTimeline ?? []).map((pt) => (
                    <div
                      key={pt.month}
                      className="rounded-lg border border-slate-100 p-2 text-xs dark:border-slate-800"
                    >
                      <div className="font-semibold text-slate-500">{pt.month}</div>
                      <div className="font-bold text-teal-700 dark:text-teal-400">
                        {formatMoney(pt.netWorthMinor)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {activeTab === 'insights' && (
            <section className="space-y-6" aria-label="Insights and Chat">
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold">Monthly Summary ({selectedMonth})</h2>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await bridge.ai.generateMonthlySummary(selectedMonth);
                      setSummaryText(res.text);
                    }}
                    className="rounded bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white"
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

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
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
                    className="flex-1 rounded border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
                  />
                  <button
                    type="submit"
                    className="rounded bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
                  >
                    Ask
                  </button>
                </form>
                {chatAnswer ? <p className="mt-3 text-sm">{chatAnswer}</p> : null}
              </div>
            </section>
          )}

          {activeTab === 'settings' && (
            <section className="space-y-4" aria-label="Settings">
              <h2 className="text-2xl font-bold">Settings, Sync & Backup</h2>
              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span>Appearance Theme</span>
                  <select
                    aria-label="Theme"
                    value={theme}
                    onChange={(e) => setTheme(e.target.value as 'light' | 'dark' | 'system')}
                    className="rounded border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700"
                  >
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                    <option value="system">System</option>
                  </select>
                </div>
                <div className="flex items-center justify-between">
                  <span>Text Size (Accessibility)</span>
                  <select
                    aria-label="Text Size"
                    value={String(fontScale)}
                    onChange={(e) => setFontScale(Number(e.target.value) as 1 | 1.15 | 1.3)}
                    className="rounded border border-slate-300 bg-transparent px-2 py-1 text-sm dark:border-slate-700"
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

              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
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
                            setStatusBanner(`Synced: pushed ${res.pushed}, pulled ${res.pulled}.`);
                          } catch (err) {
                            reportError(err);
                          }
                        }}
                        className="rounded bg-teal-700 px-3 py-1 text-xs font-semibold text-white"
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
                        className="rounded border border-slate-300 px-3 py-1 text-xs dark:border-slate-700"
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
                      className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                    />
                    <input
                      type="password"
                      placeholder="Password (min 8 chars)"
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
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
                      className="rounded bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white"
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
                      className="rounded border border-teal-600 px-3 py-1.5 text-sm font-semibold text-teal-700 dark:text-teal-400"
                    >
                      Sign Up
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="font-semibold">Encrypted Backup & Restore</h3>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="password"
                    aria-label="Backup passphrase"
                    placeholder="Passphrase (min 6 chars)"
                    value={backupPassphrase}
                    onChange={(e) => setBackupPassphrase(e.target.value)}
                    className="rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const b64 = await bridge.backup.exportBase64(backupPassphrase);
                        setBackupPayload(b64);
                        setStatusBanner('Encrypted backup exported below.');
                      } catch (err) {
                        reportError(err);
                      }
                    }}
                    className="rounded bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white"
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
                    className="rounded border border-teal-600 px-3 py-1.5 text-sm font-semibold text-teal-700 dark:text-teal-400"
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
                  className="w-full rounded border border-slate-300 bg-transparent p-2 font-mono text-xs dark:border-slate-700"
                />
              </div>
            </section>
          )}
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
            className="w-full max-w-lg space-y-3 rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">
                {editingTx ? 'Edit Transaction' : 'Quick Add Transaction'}
              </h3>
              <button
                type="button"
                onClick={() => setQuickAddOpen(false)}
                className="text-sm text-slate-500"
              >
                Close
              </button>
            </div>

            {!editingTx ? (
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder='NL entry e.g. "spent 450 on Swiggy yesterday"'
                    value={nlPhrase}
                    onChange={(e) => setNlPhrase(e.target.value)}
                    className="flex-1 rounded border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={handleParseNaturalLanguage}
                    className="rounded border border-teal-600 px-3 py-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400"
                  >
                    Parse
                  </button>
                </div>
                {bridge.ai.ocrReceipt ? (
                  <label className="block text-xs text-slate-500">
                    Scan Receipt Image (on-device OCR):
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleReceiptUpload}
                      className="mt-1 block w-full text-xs"
                    />
                  </label>
                ) : null}
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Transaction Type"
                value={txType}
                onChange={(e) => setTxType(e.target.value as 'expense' | 'income' | 'transfer')}
                className="rounded border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                {!editingTx ? <option value="transfer">Transfer</option> : null}
              </select>
              <input
                type="text"
                required
                aria-label="Amount"
                placeholder="Amount (e.g. 450.00)"
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                className="rounded border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            {txType !== 'transfer' ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label="Merchant"
                  placeholder="Merchant (e.g. Swiggy)"
                  value={txMerchant}
                  onChange={(e) => setTxMerchant(e.target.value)}
                  className="flex-1 rounded border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={handleSuggestCategory}
                  className="rounded border border-slate-300 px-3 py-2 text-xs dark:border-slate-700"
                >
                  Suggest Category
                </button>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label={txType === 'transfer' ? 'From Account' : 'Account'}
                value={defaultAccountId}
                onChange={(e) => setTxAccountId(e.target.value)}
                className="rounded border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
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
                  className="rounded border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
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
                  onChange={(e) => setTxCategoryId(e.target.value)}
                  className="rounded border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
                >
                  {categories
                    .filter((c) => c.kind === effectiveModalKind)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                required
                aria-label="Date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="rounded border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              />
              <input
                type="text"
                aria-label="Note"
                placeholder="Note (optional)"
                value={txNote}
                onChange={(e) => setTxNote(e.target.value)}
                className="rounded border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>

            <button
              type="submit"
              data-testid="save-tx-btn"
              className="w-full rounded-lg bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
            >
              {editingTx ? 'Update Transaction' : 'Save Transaction'}
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
