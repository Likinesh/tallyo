import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  Activity,
  ArrowRight,
  Command,
  Eye,
  EyeOff,
  Home,
  Keyboard,
  Loader2,
  Lock,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Plus,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { BackgroundBeams } from './ui/background-beams.js';
import { CardSpotlight } from './ui/card-spotlight.js';
import { CashflowAreaChart, CategoryDonutChart } from './ui/charts.js';
import { ChromaticImage } from './ui/chromatic-image.js';
import { FloatingDock, type DockItem } from './ui/floating-dock.js';
import { formatUiError } from './ui/format-error.js';
import { HoverBorderGradient } from './ui/hover-border-gradient.js';
import { MovingBorderFrame } from './ui/moving-border-frame.js';
import { NumberTicker } from './ui/number-ticker.js';
import { ProgressRing } from './ui/progress-ring.js';
import { SpotlightBeam } from './ui/spotlight-beam.js';
import { TabGlowPill } from './ui/tab-glow-pill.js';
import { TextGenerateEffect } from './ui/text-generate-effect.js';
import {
  DEFAULT_SAVED_VIEWS,
  addDays,
  addDismissedAnomalyKey,
  buildDuplicateAlertKey,
  buildLocalAlerts,
  buildMerchantAutocompleteIndex,
  buildNoteAutocompleteIndex,
  buildOnboardingChecklist,
  buildRepeatLastDraft,
  buildSyntheticDemoDataset,
  buildUnusualAlertKey,
  filterAutocompleteSuggestions,
  filterDismissedAnomalies,
  formatDate,
  formatMoney,
  guestSessionExpiresAt,
  isGuestSessionExpired,
  isDateInLockedMonth,
  parseAppLockConfigJson,
  parseDismissedAnomaliesJson,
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
  resolveCategorySelection,
  serializeDismissedAnomaliesJson,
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
  useAutoSync,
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
import { CategoryPicker } from './CategoryPicker.js';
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

type PrimaryTabId = 'dashboard' | 'transactions' | 'budgets' | 'insights' | 'settings';
type ActivitySubView = 'ledger' | 'inbox' | 'breakdown' | 'trash' | 'activity';
type PlanSubView = 'budgets' | 'goals' | 'forecast' | 'calendar' | 'housing';
type InsightsSubView = 'overview' | 'alerts';
type SettingsSubView = 'accounts' | 'sync' | 'preferences';

const PRIMARY_TABS: readonly { id: PrimaryTabId; label: string }[] = [
  { id: 'dashboard', label: 'Home' },
  { id: 'transactions', label: 'Activity' },
  { id: 'budgets', label: 'Plan' },
  { id: 'insights', label: 'Insights' },
  { id: 'settings', label: 'Settings' },
];

function toPrimaryTab(tab: TallyoTab): PrimaryTabId {
  switch (tab) {
    case 'dashboard':
      return 'dashboard';
    case 'transactions':
    case 'inbox':
    case 'canvas':
    case 'import-export':
      return 'transactions';
    case 'budgets':
    case 'goals':
    case 'forecast':
    case 'cashflow':
    case 'calendar':
    case 'housing':
    case 'reports':
      return 'budgets';
    case 'insights':
    case 'finance-chat':
    case 'subscriptions':
    case 'anomalies':
      return 'insights';
    case 'settings':
    case 'accounts':
    case 'categories':
    case 'sync-backup':
    case 'vault':
      return 'settings';
  }
}

function DesktopAccessGate(props: { bridge: TallyoClientBridge; onComplete: () => void }) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const switchMode = (next: 'signin' | 'signup' | 'forgot' | 'reset') => {
    setMode(next);
    setError(null);
    setInfo(null);
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const cleanEmail = email.trim();
    setError(null);
    setInfo(null);

    if (mode === 'forgot') {
      if (!cleanEmail) {
        setError('Please enter your account email address.');
        return;
      }
      if (!props.bridge.auth.requestPasswordReset) {
        setError('Password reset is not available in this build.');
        return;
      }
      try {
        setSubmitting(true);
        const res = await props.bridge.auth.requestPasswordReset(cleanEmail);
        setInfo(res.message);
        toast.success('Check your email for the reset link and token.');
      } catch (err) {
        const msg = formatUiError(err, 'Could not request a password reset.');
        setError(msg);
        toast.error(msg);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'reset') {
      const cleanToken = resetToken.trim();
      if (!cleanToken) {
        setError('Please paste the reset token from your email.');
        return;
      }
      if (password.length < 8) {
        setError('New password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (!props.bridge.auth.resetPassword) {
        setError('Password reset is not available in this build.');
        return;
      }
      try {
        setSubmitting(true);
        const res = await props.bridge.auth.resetPassword(cleanToken, password);
        setPassword('');
        setConfirmPassword('');
        setResetToken('');
        setMode('signin');
        setInfo(res.message);
        toast.success('Password updated! Sign in with your new password.');
      } catch (err) {
        const msg = formatUiError(err, 'Invalid or expired reset token.');
        setError(msg);
        toast.error(msg);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!cleanEmail || !password) {
      setError('Please enter both your email and password.');
      return;
    }
    if (mode === 'signup' && password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    try {
      setSubmitting(true);
      if (mode === 'signup')
        await props.bridge.auth.signUp(cleanEmail, password, name.trim() || undefined);
      else await props.bridge.auth.signIn(cleanEmail, password);
      await props.bridge.settings.set('access_mode', 'signed-in');
      toast.success(mode === 'signup' ? 'Account created & signed in.' : 'Welcome back to Tallyo.');
      props.onComplete();
    } catch (err) {
      const msg = formatUiError(err, 'Unable to continue. Please try again.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const continueAsGuest = async () => {
    const startedAt = Date.now();
    await props.bridge.settings.set('guest_started_at', String(startedAt));
    await props.bridge.settings.set('guest_expires_at', String(guestSessionExpiresAt(startedAt)));
    await props.bridge.settings.set('access_mode', 'guest');
    props.onComplete();
  };

  const isInvalidCreds =
    mode === 'signin' && error !== null && /invalid email|unauthorized|401/i.test(error);

  return (
    <div className="tallyo-dot-grid relative flex min-h-screen w-full flex-col overflow-x-hidden bg-base text-ink lg:h-screen lg:overflow-hidden">
      {/* Subtle ambient lighting + offline beams */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -left-40 -top-40 h-[420px] w-[420px] rounded-full bg-accent/10 blur-[110px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-44 -right-44 h-[420px] w-[420px] rounded-full bg-positive/10 blur-[120px]"
      />
      <BackgroundBeams className="opacity-40" />

      <div className="relative z-10 flex w-full flex-1 flex-col lg:min-h-0 lg:flex-row">
        {/* Left Hero Showcase — fills viewport height cleanly without clipping */}
        <section className="flex flex-1 flex-col justify-between gap-5 px-6 py-6 sm:px-10 lg:w-[58%] lg:border-r lg:border-line-subtle/60 lg:px-12 lg:py-7 xl:w-[60%] xl:px-16">
          {/* Compact Top Brand Row */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-accent/40 bg-accent/15 text-accent-text shadow-sm">
                <Sparkles className="h-4 w-4" />
              </div>
              <span className="font-display text-lg font-semibold tracking-tight text-ink">
                Tallyo
              </span>
            </div>
            <span className="rounded-full border border-accent/30 bg-surface/80 px-3 py-1 text-[11px] font-medium tracking-wide text-accent-text backdrop-blur-md">
              Local-First Vault
            </span>
          </div>

          {/* Center Hero Content + ChromaticImage preview */}
          <div className="my-auto flex flex-col gap-5 py-2">
            <div className="space-y-2.5">
              <TextGenerateEffect
                words="A calmer way to master your money."
                highlightWords={['calmer', 'money']}
                className="max-w-2xl text-3xl leading-[1.08] sm:text-4xl xl:text-[46px]"
                duration={0.5}
                staggerDelay={0.07}
              />
              <p className="max-w-lg text-sm leading-relaxed text-ink-2">
                AES-256-GCM encrypted SQLite ledger, on-device receipt OCR, and optional
                multi-device sync — private by default.
              </p>
            </div>

            <ChromaticImage
              className="w-full max-w-[540px]"
              badge="AES-256-GCM"
              caption="Offline-ready"
            />
          </div>

          {/* Bottom Trust Strip — always visible inside 100vh */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle/60 pt-4 text-xs text-ink-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-positive" />
                Zero tracking
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-accent-text" />
                OS keychain sealed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-accent-text" />
                On-device OCR
              </span>
            </div>
            <span className="text-[11px] text-ink-muted">Hover preview for optical tilt</span>
          </div>
        </section>

        {/* Right Auth Panel — vertically centered inside full screen height */}
        <section className="flex flex-col items-center justify-center px-6 py-8 sm:px-10 lg:w-[42%] lg:px-10 lg:py-6 xl:w-[40%]">
          <MovingBorderFrame
            className="w-full max-w-[400px] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)]"
            innerClassName="p-6 sm:p-7"
          >
            <form onSubmit={(e) => void submit(e)} className="space-y-4">
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-semibold text-ink">
                  {mode === 'signin'
                    ? 'Welcome back'
                    : mode === 'signup'
                      ? 'Create your account'
                      : mode === 'forgot'
                        ? 'Reset your password'
                        : 'Set a new password'}
                </h2>
                <p className="text-xs leading-relaxed text-ink-muted">
                  {mode === 'signin'
                    ? 'Sign in to sync your encrypted vault across devices.'
                    : mode === 'signup'
                      ? 'Create an account to enable optional cloud backup & sync.'
                      : mode === 'forgot'
                        ? 'Enter your email and we will send a one-time reset link and token.'
                        : 'Paste the reset token from your email and choose a new password.'}
                </p>
              </div>

              {mode === 'signup' ? (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-ink-2" htmlFor="gate-name">
                    Name
                  </label>
                  <input
                    id="gate-name"
                    className="input"
                    placeholder="Your name"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              ) : null}

              {mode !== 'reset' ? (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-ink-2" htmlFor="gate-email">
                    Email
                  </label>
                  <input
                    id="gate-email"
                    className="input"
                    type="email"
                    placeholder="you@example.com"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-ink-2" htmlFor="gate-reset-token">
                    Reset token
                  </label>
                  <input
                    id="gate-reset-token"
                    className="input font-mono text-xs"
                    type="text"
                    placeholder="Paste token from email"
                    value={resetToken}
                    onChange={(e) => {
                      setResetToken(e.target.value);
                      if (error) setError(null);
                    }}
                  />
                </div>
              )}

              {mode !== 'forgot' ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-ink-2" htmlFor="gate-password">
                      {mode === 'reset' ? 'New password' : 'Password'}
                    </label>
                    {mode === 'signin' ? (
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-xs font-medium text-accent-text hover:underline"
                      >
                        Forgot password?
                      </button>
                    ) : null}
                  </div>
                  <input
                    id="gate-password"
                    className="input"
                    type="password"
                    placeholder={
                      mode === 'signin' ? 'Enter your password' : 'At least 8 characters'
                    }
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                  />
                </div>
              ) : null}

              {mode === 'reset' ? (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-ink-2" htmlFor="gate-confirm-password">
                    Confirm new password
                  </label>
                  <input
                    id="gate-confirm-password"
                    className="input"
                    type="password"
                    placeholder="Re-enter new password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (error) setError(null);
                    }}
                  />
                </div>
              ) : null}

              {info ? (
                <div
                  role="status"
                  className="rounded-xl border border-positive/40 bg-positive/10 px-3.5 py-2.5 text-xs text-positive"
                >
                  {info}
                </div>
              ) : null}

              {error ? (
                <div
                  role="alert"
                  className="space-y-1 rounded-xl border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-xs text-danger"
                >
                  <p className="font-semibold">{error}</p>
                  {isInvalidCreds ? (
                    <p className="text-ink-2">
                      Forgot it?{' '}
                      <button
                        type="button"
                        className="underline decoration-accent/60 underline-offset-2 hover:text-accent-text"
                        onClick={() => switchMode('forgot')}
                      >
                        Reset password
                      </button>{' '}
                      or{' '}
                      <button
                        type="button"
                        className="underline decoration-accent/60 underline-offset-2 hover:text-accent-text"
                        onClick={() => switchMode('signup')}
                      >
                        Create an account
                      </button>
                      .
                    </p>
                  ) : null}
                </div>
              ) : null}

              <HoverBorderGradient
                type="submit"
                disabled={submitting}
                className="w-full"
                innerClassName="flex w-full items-center justify-center gap-2 py-2.5 text-sm font-bold text-accent-ink"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      {mode === 'signin'
                        ? 'Signing in...'
                        : mode === 'signup'
                          ? 'Creating account...'
                          : mode === 'forgot'
                            ? 'Sending reset email...'
                            : 'Updating password...'}
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      {mode === 'signin'
                        ? 'Sign in'
                        : mode === 'signup'
                          ? 'Create account'
                          : mode === 'forgot'
                            ? 'Send reset link'
                            : 'Update password'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </HoverBorderGradient>

              {mode === 'forgot' ? (
                <button
                  type="button"
                  disabled={submitting}
                  className="btn btn-secondary w-full"
                  onClick={() => switchMode('reset')}
                >
                  I have a reset token
                </button>
              ) : null}

              <button
                type="button"
                disabled={submitting}
                className="btn btn-secondary w-full"
                onClick={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}
              >
                {mode === 'signin' ? 'Create an account' : 'Back to sign in'}
              </button>

              <div className="border-t border-line-subtle pt-3 text-center">
                <button
                  type="button"
                  disabled={submitting}
                  className="text-xs font-semibold text-accent-text transition-opacity hover:opacity-85"
                  onClick={() => void continueAsGuest()}
                >
                  Continue as guest · local data expires in 48 hours
                </button>
              </div>
            </form>
          </MovingBorderFrame>
        </section>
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
  const [txSubView, setTxSubView] = useState<ActivitySubView>('ledger');
  const [planSubView, setPlanSubView] = useState<PlanSubView>('budgets');
  const [insightsSubView, setInsightsSubView] = useState<InsightsSubView>('overview');
  const [settingsSubView, setSettingsSubView] = useState<SettingsSubView>('accounts');
  const [selectedTxIds, setSelectedTxIds] = useState<string[]>([]);
  const [bulkCategoryId, setBulkCategoryId] = useState('');
  const [customViewName, setCustomViewName] = useState('');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [splitModalOpen, setSplitModalOpen] = useState(false);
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
  const [syncTriggerTick, setSyncTriggerTick] = useState(0);

  useEffect(() => {
    const bump = () => setSyncTriggerTick((n) => n + 1);
    window.addEventListener('focus', bump);
    window.addEventListener('online', bump);
    return () => {
      window.removeEventListener('focus', bump);
      window.removeEventListener('online', bump);
    };
  }, []);

  useAutoSync({
    enabled: settingsQuery.data?.auto_sync_enabled !== 'false',
    signedIn: Boolean(authStateQuery.data?.signedIn),
    pendingCount: syncStatusQuery.data?.pendingCount ?? 0,
    syncStatus: syncStatusQuery.data,
    triggerTick: syncTriggerTick,
  });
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

  const currentPrimaryTab = toPrimaryTab(activeTab);

  function navigateToDestination(target: {
    tab: PrimaryTabId;
    activityView?: ActivitySubView;
    planView?: PlanSubView;
    insightsView?: InsightsSubView;
    settingsView?: SettingsSubView;
  }) {
    setActiveTab(target.tab);
    if (target.activityView) setTxSubView(target.activityView);
    if (target.planView) setPlanSubView(target.planView);
    if (target.insightsView) setInsightsSubView(target.insightsView);
    if (target.settingsView) setSettingsSubView(target.settingsView);
  }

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
  const [editingBudgetCategoryId, setEditingBudgetCategoryId] = useState<string | null>(null);
  const [editBudgetLimit, setEditBudgetLimit] = useState('');
  const [editBudgetRollover, setEditBudgetRollover] = useState(true);
  const [recMerchant, setRecMerchant] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recFreq, setRecFreq] = useState<RecurringFrequency>('monthly');
  const [recNextDueOn, setRecNextDueOn] = useState(() => getLocalToday());

  // Goal form state
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalDueOn, setGoalDueOn] = useState('');
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [editGoalName, setEditGoalName] = useState('');
  const [editGoalTarget, setEditGoalTarget] = useState('');
  const [editGoalSaved, setEditGoalSaved] = useState('');
  const [editGoalDueOn, setEditGoalDueOn] = useState('');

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
  const [categoryError, setCategoryError] = useState<string | null>(null);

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

  const [paletteLook, setPaletteLook] = useState<'obsidian' | 'mocha' | 'platinum'>(() => {
    try {
      const saved = window.localStorage.getItem('tallyo.palette.v1');
      return saved === 'mocha' || saved === 'platinum' ? saved : 'obsidian';
    } catch {
      return 'obsidian';
    }
  });

  const cyclePalette = () => {
    setPaletteLook((prev) => {
      const next = prev === 'obsidian' ? 'mocha' : prev === 'mocha' ? 'platinum' : 'obsidian';
      try {
        window.localStorage.setItem('tallyo.palette.v1', next);
      } catch {
        // ignore storage errors
      }
      setTheme(next === 'platinum' ? 'light' : 'dark');
      return next;
    });
  };

  const effectiveThemeName: ThemeName = paletteLook === 'platinum' ? 'latte' : 'mocha';
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('tallyo.sidebarCollapsed.v1') === '1';
    } catch {
      return false;
    }
  });
  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('tallyo.sidebarCollapsed.v1', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const fontScaleClass =
    fontScale === 1.3
      ? 'font-scale-extra-large'
      : fontScale === 1.15
        ? 'font-scale-large'
        : 'font-scale-default';

  useEffect(() => {
    document.documentElement.dataset.theme = paletteLook;
    document.documentElement.dataset.animations =
      settingsQuery.data?.animations_enabled === 'false' ? 'off' : 'on';
  }, [paletteLook, settingsQuery.data?.animations_enabled]);

  const suppressStatusToastRef = useRef(false);

  useEffect(() => {
    if (!statusBanner) return;
    if (suppressStatusToastRef.current) {
      suppressStatusToastRef.current = false;
      return;
    }
    toast(statusBanner);
  }, [statusBanner]);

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
  const dismissedAnomalyKeys = parseDismissedAnomaliesJson(
    settingsQuery.data?.dismissed_anomaly_keys,
  );
  const visibleAnomalies = dashboardQuery.data
    ? filterDismissedAnomalies(dashboardQuery.data.anomalies, dismissedAnomalyKeys)
    : null;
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
    unusualTransactions: visibleAnomalies?.unusualAmounts.map((item) => item.transaction),
  });

  async function dismissAnomalyAlerts(keys: readonly string[], label: string): Promise<void> {
    try {
      let next = [...dismissedAnomalyKeys];
      for (const k of keys) {
        next = addDismissedAnomalyKey(next, k);
      }
      await bridge.settings.set('dismissed_anomaly_keys', serializeDismissedAnomaliesJson(next));
      await qc.invalidateQueries({ queryKey: ['settings'] });
      setStatusBanner(label);
    } catch (err) {
      reportError(err);
    }
  }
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
  const validTxCategory = categories.find(
    (c) => c.id === txCategoryId && c.kind === effectiveModalKind,
  );
  const defaultCategoryId =
    validTxCategory?.id ||
    categories.find((c) => c.kind === effectiveModalKind && !c.parentId)?.id ||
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
    const msg = formatUiError(err, 'Operation failed.');
    suppressStatusToastRef.current = true;
    setStatusBanner(msg);
    toast.error(msg);
  }

  function openAddModal() {
    setEditingTx(null);
    setTxType('expense');
    setTxAmount('');
    setTxMerchant('');
    setNlPhrase('');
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
      label: `Cycle Palette (Obsidian / Mocha / Platinum)`,
      section: 'Quick Action',
      run: cyclePalette,
    },
    {
      id: 'cmd-trash',
      label: 'Open Trash & 30-Day Activity Log',
      section: 'Quick Action',
      run: () => navigateToDestination({ tab: 'transactions', activityView: 'trash' }),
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
    {
      id: 'cmd-nav-home',
      label: 'Go to Home',
      section: 'Navigation',
      run: () => navigateToDestination({ tab: 'dashboard' }),
    },
    {
      id: 'cmd-nav-ledger',
      label: 'Go to Activity: Ledger',
      section: 'Navigation',
      run: () => navigateToDestination({ tab: 'transactions', activityView: 'ledger' }),
    },
    {
      id: 'cmd-nav-inbox',
      label: 'Go to Activity: Inbox',
      section: 'Navigation',
      run: () => navigateToDestination({ tab: 'transactions', activityView: 'inbox' }),
    },
    {
      id: 'cmd-nav-breakdown',
      label: 'Go to Activity: Monthly Breakdown',
      section: 'Navigation',
      run: () => navigateToDestination({ tab: 'transactions', activityView: 'breakdown' }),
    },
    {
      id: 'cmd-nav-budgets',
      label: 'Go to Plan: Budgets & Recurring',
      section: 'Navigation',
      run: () => navigateToDestination({ tab: 'budgets', planView: 'budgets' }),
    },
    {
      id: 'cmd-nav-goals',
      label: 'Go to Plan: Goals & Net Worth',
      section: 'Navigation',
      run: () => navigateToDestination({ tab: 'budgets', planView: 'goals' }),
    },
    {
      id: 'cmd-nav-forecast',
      label: 'Go to Plan: Forecast & Cashflow',
      section: 'Navigation',
      run: () => navigateToDestination({ tab: 'budgets', planView: 'forecast' }),
    },
    {
      id: 'cmd-nav-calendar',
      label: 'Go to Plan: Financial Calendar',
      section: 'Navigation',
      run: () => navigateToDestination({ tab: 'budgets', planView: 'calendar' }),
    },
    {
      id: 'cmd-nav-housing',
      label: 'Go to Plan: Housing',
      section: 'Navigation',
      run: () => navigateToDestination({ tab: 'budgets', planView: 'housing' }),
    },
    {
      id: 'cmd-nav-insights',
      label: 'Go to Insights: Summary & Chat',
      section: 'Navigation',
      run: () => navigateToDestination({ tab: 'insights', insightsView: 'overview' }),
    },
    {
      id: 'cmd-nav-alerts',
      label: 'Go to Insights: Subscriptions & Alerts',
      section: 'Navigation',
      run: () => navigateToDestination({ tab: 'insights', insightsView: 'alerts' }),
    },
    {
      id: 'cmd-nav-accounts',
      label: 'Go to Settings: Accounts & Categories',
      section: 'Navigation',
      run: () => navigateToDestination({ tab: 'settings', settingsView: 'accounts' }),
    },
    {
      id: 'cmd-nav-sync',
      label: 'Go to Settings: Sync, Devices & Backup',
      section: 'Navigation',
      run: () => navigateToDestination({ tab: 'settings', settingsView: 'sync' }),
    },
    {
      id: 'cmd-nav-preferences',
      label: 'Go to Settings: Preferences',
      section: 'Navigation',
      run: () => navigateToDestination({ tab: 'settings', settingsView: 'preferences' }),
    },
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
          void qc.invalidateQueries();
        }}
      />
    );
  }

  return (
    <div className={fontScaleClass}>
      <div className="flex h-screen min-h-0 overflow-hidden bg-base text-ink">
        {/* Collapsible Sidebar */}
        <aside
          aria-label="Primary Navigation"
          aria-hidden={sidebarCollapsed}
          className={`tallyo-sidebar flex h-full shrink-0 flex-col overflow-hidden bg-surface transition-all duration-200 ${
            sidebarCollapsed
              ? 'pointer-events-none w-0 border-r-0 p-0 opacity-0'
              : 'w-64 border-r border-line-subtle p-5 opacity-100'
          }`}
        >
          <div className="mb-6 flex shrink-0 items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="font-display text-xl font-semibold text-accent-text">Tallyo</h1>
              <p className="text-xs text-ink-muted">Private Ledger</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <span
                data-testid="sync-status-badge"
                title={syncSnap?.lastError ?? undefined}
                className="pill pill-gold"
              >
                {syncBadgeLabel}
              </span>
              <button
                type="button"
                data-testid="sidebar-collapse-btn"
                onClick={toggleSidebar}
                aria-label="Minimize sidebar"
                title="Minimize sidebar"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-line-subtle bg-raised text-ink-2 transition-colors hover:border-accent/40 hover:text-accent-text"
              >
                <PanelLeftClose className="size-3.5" />
              </button>
            </div>
          </div>

          <HoverBorderGradient
            data-testid="quick-add-btn"
            onClick={openAddModal}
            className="mb-4 w-full shrink-0"
          >
            <Plus className="size-4" /> Add Transaction
          </HoverBorderGradient>

          <nav className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
            {PRIMARY_TABS.map((tab) => {
              const Icon =
                tab.id === 'dashboard'
                  ? Home
                  : tab.id === 'transactions'
                    ? Activity
                    : tab.id === 'budgets'
                      ? PieChart
                      : tab.id === 'insights'
                        ? Sparkles
                        : Settings;
              const active = currentPrimaryTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`nav-${tab.id}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => navigateToDestination({ tab: tab.id })}
                  className="nav-item relative w-full justify-between text-left text-sm font-medium"
                >
                  {active ? (
                    <TabGlowPill
                      layoutId="tallyo-sidebar-pill"
                      className="bg-accent/20 ring-1 ring-accent/30"
                    />
                  ) : null}
                  <span className="relative z-10 flex items-center gap-2.5">
                    <Icon className="size-4 shrink-0" />
                    <span>{tab.label}</span>
                  </span>
                  {tab.id === 'transactions' && inboxItems.length > 0 ? (
                    <span className="pill pill-gold relative z-10">{inboxItems.length}</span>
                  ) : null}
                </button>
              );
            })}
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
                className="btn btn-secondary flex-1 gap-1.5 text-xs"
              >
                {hideAmounts ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                {hideAmounts ? 'Show ₹' : 'Hide ₹'}
              </button>
              <button
                type="button"
                onClick={cyclePalette}
                title="Cycle theme: Obsidian / Mocha / Platinum"
                className="btn btn-secondary flex-1 gap-1.5 text-xs"
              >
                {paletteLook === 'platinum' ? (
                  <Sun className="size-3.5" />
                ) : paletteLook === 'mocha' ? (
                  <Palette className="size-3.5" />
                ) : (
                  <Moon className="size-3.5" />
                )}
                {paletteLook === 'obsidian'
                  ? 'Obsidian'
                  : paletteLook === 'mocha'
                    ? 'Mocha'
                    : 'Platinum'}
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                className="btn btn-secondary flex-1 gap-1.5 text-xs"
              >
                <Command className="size-3.5" /> Palette (Ctrl+K)
              </button>
              <button
                type="button"
                onClick={() => setCheatSheetOpen(true)}
                className="btn btn-secondary text-xs"
                title="Keyboard Shortcuts (?)"
              >
                <Keyboard className="size-3.5" />
              </button>
            </div>
            {authStateQuery.data?.signedIn ? (
              <div className="space-y-1">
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
                <div className="text-center text-[10px] text-ink-muted">
                  {settingsQuery.data?.auto_sync_enabled !== 'false'
                    ? 'Auto-syncs every 25s & on edits'
                    : 'Auto-sync paused'}
                </div>
              </div>
            ) : null}
          </div>
        </aside>

        {/* Main content with quiet champagne-gold ambient Spotlight + micro-dot grid */}
        <main className="tallyo-dot-grid relative min-w-0 flex-1 overflow-y-auto overflow-x-hidden pb-24">
          <SpotlightBeam />
          {sidebarCollapsed ? (
            <button
              type="button"
              data-testid="sidebar-expand-btn"
              onClick={toggleSidebar}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="fixed left-4 top-4 z-30 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface/85 text-ink-2 shadow-lg backdrop-blur-md transition-colors hover:border-accent/50 hover:text-accent-text"
            >
              <PanelLeftOpen className="size-4" />
            </button>
          ) : null}
          <motion.div
            key={currentPrimaryTab}
            initial={{ opacity: 0.7, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className={`relative z-10 mx-auto w-full max-w-[1440px] py-7 transition-[padding] duration-200 ${
              sidebarCollapsed ? 'pl-16 pr-8' : 'px-8'
            }`}
          >
            {statusBanner ? (
              <div
                role="status"
                className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-accent/40 bg-raised px-5 py-3 text-sm text-ink"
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

            {currentPrimaryTab === 'dashboard' && (
              <section
                className={`space-y-6 ${unlockAnimating ? 'gold-leaf-overview' : ''}`}
                aria-label="Dashboard"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold text-ink">Home · {selectedMonth}</h2>
                    <p className="text-xs text-ink-muted">
                      Your daily spending position, upcoming obligations, and recent trends.
                    </p>
                  </div>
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

                {/* Hero Bento Grid: MovingBorder Safe to Spend + SpeedCounter Income/Spend + Savings Ring */}
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-12">
                  <MovingBorderFrame className="min-w-0 md:col-span-2 xl:col-span-4 shadow-card">
                    <div className="flex h-full flex-col justify-between">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="kpi-label">Safe to Spend Today</div>
                          <div className="kpi-value mt-2 text-accent-text">
                            <NumberTicker
                              valueMinor={dashboardQuery.data?.forecast.safeToSpendTodayMinor ?? 0}
                              formatter={(m) => formatMoney(m)}
                              hideAmounts={hideAmounts}
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            navigateToDestination({ tab: 'budgets', planView: 'forecast' })
                          }
                          className="pill pill-gold shrink-0 cursor-pointer"
                        >
                          See Forecast
                        </button>
                      </div>
                      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
                        <span>
                          Projected month-end:{' '}
                          <strong
                            className={`num text-ink ${hideAmounts ? 'privacy-blur' : 'privacy-clear'}`}
                          >
                            {money(dashboardQuery.data?.forecast.projectedRangeMinor.low ?? 0)} –{' '}
                            {money(dashboardQuery.data?.forecast.projectedRangeMinor.high ?? 0)}
                          </strong>
                        </span>
                        <span className="text-ink-muted">
                          {dashboardQuery.data?.forecast.daysRemainingInMonth ?? 0} days left
                        </span>
                      </div>
                    </div>
                  </MovingBorderFrame>
                  <CardSpotlight
                    className="min-w-0 xl:col-span-4"
                    glowColor="color-mix(in srgb, var(--positive) 16%, transparent)"
                  >
                    <div className="kpi-label">Month Income</div>
                    <div className="kpi-value mt-2 text-positive">
                      <NumberTicker
                        valueMinor={dashboardQuery.data?.totals.incomeMinor ?? 0}
                        formatter={(m) => formatMoney(m)}
                        hideAmounts={hideAmounts}
                        prefix="+"
                      />
                    </div>
                    <div className="mt-3 text-xs text-ink-muted">Total inflows this month</div>
                  </CardSpotlight>
                  <CardSpotlight className="min-w-0 xl:col-span-4">
                    <div className="kpi-label">Month Spend</div>
                    <div className="kpi-value mt-2 text-ink">
                      <NumberTicker
                        valueMinor={dashboardQuery.data?.totals.expenseMinor ?? 0}
                        formatter={(m) => formatMoney(m)}
                        hideAmounts={hideAmounts}
                        prefix="−"
                      />
                    </div>
                    {(() => {
                      const inc = dashboardQuery.data?.totals.incomeMinor ?? 0;
                      const exp = dashboardQuery.data?.totals.expenseMinor ?? 0;
                      const rate = inc > 0 ? Math.max(0, Math.round(((inc - exp) / inc) * 100)) : 0;
                      return (
                        <div className="mt-3">
                          <ProgressRing
                            percent={rate}
                            size={56}
                            strokeWidth={6}
                            label="Savings Rate"
                            sublabel={inc > 0 ? `${rate}% retained` : 'Add income to track'}
                          />
                        </div>
                      );
                    })()}
                  </CardSpotlight>
                </div>

                {/* Actionable Needs Attention strip */}
                {inboxItems.length > 0 ||
                localAlerts.length > 0 ||
                (visibleAnomalies &&
                  (visibleAnomalies.duplicates.length > 0 ||
                    visibleAnomalies.unusualAmounts.length > 0)) ? (
                  <div className="card space-y-2 border-warn/40" aria-label="Needs Attention">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-warn-text">Needs Attention</h3>
                      <div className="flex flex-wrap gap-2">
                        {inboxItems.length > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              navigateToDestination({ tab: 'transactions', activityView: 'inbox' })
                            }
                            className="btn btn-secondary text-xs text-accent-text"
                          >
                            Review {inboxItems.length} Inbox Draft(s)
                          </button>
                        ) : null}
                        {visibleAnomalies &&
                        (visibleAnomalies.duplicates.length > 0 ||
                          visibleAnomalies.unusualAmounts.length > 0) ? (
                          <button
                            type="button"
                            onClick={() =>
                              navigateToDestination({ tab: 'insights', insightsView: 'alerts' })
                            }
                            className="btn btn-secondary text-xs text-warn-text"
                          >
                            Review{' '}
                            {visibleAnomalies.duplicates.length +
                              visibleAnomalies.unusualAmounts.length}{' '}
                            Flagged Item(s)
                          </button>
                        ) : null}
                      </div>
                    </div>
                    {localAlerts.slice(0, 3).map((al) => (
                      <div key={al.id} className="text-xs text-ink-2">
                        <strong>{al.title}:</strong> {al.detail}
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="grid gap-6 md:grid-cols-2">
                  <div className="card">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="font-semibold text-ink">Account Balances</h3>
                      <button
                        type="button"
                        onClick={() =>
                          navigateToDestination({ tab: 'settings', settingsView: 'accounts' })
                        }
                        className="text-xs font-medium text-accent-text hover:underline"
                      >
                        Manage
                      </button>
                    </div>
                    {accounts.length === 0 ? (
                      <p className="text-sm text-ink-muted">
                        No accounts yet. Open Manage to create your first bank, UPI, or cash
                        account.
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

                  <CardSpotlight>
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="font-semibold text-ink">Top Spending Categories</h3>
                      <button
                        type="button"
                        onClick={() =>
                          navigateToDestination({ tab: 'transactions', activityView: 'breakdown' })
                        }
                        className="text-xs font-medium text-accent-text hover:underline"
                      >
                        Breakdown
                      </button>
                    </div>
                    {(dashboardQuery.data?.breakdown ?? []).length === 0 ? (
                      <p className="text-sm text-ink-muted">No spending recorded this month yet.</p>
                    ) : (
                      (() => {
                        const topCats = (dashboardQuery.data?.breakdown ?? []).slice(0, 6);
                        const totalCatMinor = Math.max(
                          1,
                          (dashboardQuery.data?.breakdown ?? []).reduce(
                            (sum, c) => sum + c.totalMinor,
                            0,
                          ),
                        );
                        return (
                          <div className="grid items-center gap-4 sm:grid-cols-[180px_1fr]">
                            <CategoryDonutChart
                              data={topCats.map((c) => ({
                                name: c.categoryName,
                                valueMinor: c.totalMinor,
                              }))}
                              formatVal={(m) => formatMoney(m)}
                              hideAmounts={hideAmounts}
                            />
                            <ul className="space-y-2.5">
                              {topCats.map((item, idx) => {
                                const pct = Math.min(
                                  100,
                                  Math.round((item.totalMinor / totalCatMinor) * 100),
                                );
                                return (
                                  <li key={item.categoryName} className="space-y-1 text-xs">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="truncate text-ink-2">
                                        {item.categoryName}{' '}
                                        <span className="text-ink-muted">({pct}%)</span>
                                      </span>
                                      <span className="num font-semibold text-ink">
                                        {money(item.totalMinor)}
                                      </span>
                                    </div>
                                    <progress
                                      className="bar-progress"
                                      data-chart-index={idx % 8}
                                      value={pct}
                                      max={100}
                                      aria-label={`${item.categoryName} spending share`}
                                    />
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        );
                      })()
                    )}
                  </CardSpotlight>
                </div>

                <CardSpotlight>
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="font-semibold text-ink">6-Month Income vs Expense Trend</h3>
                    <span className="text-xs text-ink-muted">
                      Emerald: Income · Champagne Gold: Expense
                    </span>
                  </div>
                  <CashflowAreaChart
                    data={dashboardQuery.data?.trends ?? []}
                    formatVal={(m) => formatMoney(m)}
                    hideAmounts={hideAmounts}
                  />
                </CardSpotlight>
              </section>
            )}

            {currentPrimaryTab === 'transactions' && (
              <section className="space-y-6" aria-label="Transactions">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <h2 className="text-2xl font-bold">Activity</h2>
                    <div className="flex flex-wrap gap-1 rounded-xl border border-line-subtle bg-raised p-1 text-xs">
                      <button
                        type="button"
                        onClick={() => setTxSubView('ledger')}
                        className={`rounded-lg px-3.5 py-2 font-medium ${
                          txSubView === 'ledger'
                            ? 'bg-accent text-base font-semibold'
                            : 'text-ink-2 hover:text-ink'
                        }`}
                      >
                        Ledger
                      </button>
                      <button
                        type="button"
                        onClick={() => setTxSubView('inbox')}
                        className={`rounded-lg px-3.5 py-2 font-medium ${
                          txSubView === 'inbox'
                            ? 'bg-accent text-base font-semibold'
                            : 'text-ink-2 hover:text-ink'
                        }`}
                      >
                        Inbox{inboxItems.length > 0 ? ` (${inboxItems.length})` : ''}
                      </button>
                      <button
                        type="button"
                        onClick={() => setTxSubView('breakdown')}
                        className={`rounded-lg px-3.5 py-2 font-medium ${
                          txSubView === 'breakdown'
                            ? 'bg-accent text-base font-semibold'
                            : 'text-ink-2 hover:text-ink'
                        }`}
                      >
                        Monthly Breakdown
                      </button>
                      <button
                        type="button"
                        onClick={() => setTxSubView('trash')}
                        className={`rounded-lg px-3.5 py-2 font-medium ${
                          txSubView === 'trash'
                            ? 'bg-accent text-base font-semibold'
                            : 'text-ink-2 hover:text-ink'
                        }`}
                      >
                        Trash ({(trashQuery.data ?? []).length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setTxSubView('activity')}
                        className={`rounded-lg px-3.5 py-2 font-medium ${
                          txSubView === 'activity'
                            ? 'bg-accent text-base font-semibold'
                            : 'text-ink-2 hover:text-ink'
                        }`}
                      >
                        Activity (30d)
                      </button>
                    </div>
                  </div>
                  {txSubView === 'ledger' ? (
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
                  ) : null}
                </div>

                {txSubView === 'inbox' ? (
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
                ) : null}

                {txSubView === 'breakdown' ? (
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
                ) : null}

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
                            className="grid min-h-11 grid-cols-[minmax(0,1fr)_max-content] items-center gap-3 border-b border-line-subtle px-3 py-2.5"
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
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-ink-muted">Saved Views:</span>
                      <button
                        type="button"
                        onClick={() => applySavedFilterView(null)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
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
                              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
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

                    <div className="grid gap-2 md:grid-cols-2">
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
                    </div>
                    <CategoryPicker
                      compact
                      categories={categories}
                      value={searchCategoryId ?? ''}
                      emptyLabel="All Categories"
                      label="Filter by category"
                      searchLabel="Search filter category"
                      primaryLabel="Filter primary category"
                      subLabel="Filter sub-category"
                      onChange={(catId) => {
                        setSearchCategoryId(catId || null);
                        setPageOffset(0);
                      }}
                    />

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
                          <CategoryPicker
                            compact
                            categories={categories}
                            value={bulkCategoryId || categories[0]?.id || ''}
                            label="Bulk recategorize category"
                            searchLabel="Search bulk category"
                            primaryLabel="Bulk primary category"
                            subLabel="Bulk sub-category"
                            onChange={setBulkCategoryId}
                            className="min-w-[280px]"
                          />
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

            {currentPrimaryTab === 'budgets' && (
              <section className="space-y-6" aria-label="Plan">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
                  <h2 className="text-2xl font-bold text-ink">Plan</h2>
                  <div className="flex flex-wrap gap-1 rounded-xl border border-line-subtle bg-raised p-1 text-xs">
                    {(
                      [
                        ['budgets', 'Budgets & Recurring'],
                        ['goals', 'Goals & Net Worth'],
                        ['forecast', 'Forecast & Cashflow'],
                        ['calendar', 'Calendar'],
                        ['housing', 'Housing'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setPlanSubView(id)}
                        className={`rounded-lg px-3.5 py-2 font-medium ${
                          planSubView === id
                            ? 'bg-accent text-base font-semibold'
                            : 'text-ink-2 hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {planSubView === 'budgets' ? (
                  <div className="space-y-6" aria-label="Budgets and Recurring">
                    <div className="space-y-4">
                      <h2 className="text-2xl font-bold">Budgets ({selectedMonth})</h2>
                      {(() => {
                        const selectedBudgetCatId = budgetCatId || expenseCategories[0]?.id || '';
                        const existingBudget = (budgetsQuery.data ?? []).find(
                          (b) => b.categoryId === selectedBudgetCatId,
                        );
                        return (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (!selectedBudgetCatId) return;
                              try {
                                await bridge.budgets.upsert({
                                  categoryId: selectedBudgetCatId,
                                  month: selectedMonth,
                                  limitMinor: Math.abs(parseMoney(budgetLimit)),
                                  rollover: budgetRollover,
                                });
                                await Promise.all([
                                  qc.invalidateQueries({ queryKey: ['budgets'] }),
                                  qc.invalidateQueries({ queryKey: ['canvas'] }),
                                  qc.invalidateQueries({ queryKey: ['dashboard'] }),
                                ]);
                                setBudgetLimit('');
                                setStatusBanner(
                                  existingBudget ? 'Budget updated.' : 'Budget saved.',
                                );
                              } catch (err) {
                                reportError(err);
                              }
                            }}
                            className="space-y-3 card"
                          >
                            <CategoryPicker
                              compact
                              categories={categories}
                              value={selectedBudgetCatId}
                              kind="expense"
                              label="Budget category"
                              searchLabel="Search budget category"
                              primaryLabel="Budget primary category"
                              subLabel="Budget sub-category"
                              onChange={setBudgetCatId}
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                required
                                placeholder={
                                  existingBudget
                                    ? `New limit (current ₹${existingBudget.limitMinor / 100})`
                                    : 'Monthly limit (INR)'
                                }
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
                                {existingBudget ? 'Update Budget' : 'Save Budget'}
                              </button>
                            </div>
                          </form>
                        );
                      })()}

                      <div className="space-y-3">
                        {(budgetsQuery.data ?? []).map((b) => {
                          const catName = categoryNameById.get(b.categoryId) ?? b.categoryId;
                          const level = budgetLevel(b.spentMinor, b.effectiveLimitMinor);
                          const pct =
                            b.effectiveLimitMinor > 0
                              ? Math.min(
                                  100,
                                  Math.round((b.spentMinor / b.effectiveLimitMinor) * 100),
                                )
                              : 0;
                          const isEditingThis = editingBudgetCategoryId === b.categoryId;
                          return (
                            <div
                              key={b.budgetId}
                              className={`card ${level === 'over' ? 'border-danger' : ''}`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-ink">
                                <span>{catName}</span>
                                <div className="flex items-center gap-3">
                                  <span className="num">
                                    {money(b.spentMinor)} / {money(b.effectiveLimitMinor)}
                                    {b.isOverBudget ? ' (OVER BUDGET)' : ''}
                                  </span>
                                  {!isEditingThis ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingBudgetCategoryId(b.categoryId);
                                        setEditBudgetLimit(String(b.limitMinor / 100));
                                        setEditBudgetRollover(true);
                                      }}
                                      className="text-xs font-medium text-accent-text hover:underline"
                                    >
                                      Edit
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await bridge.budgets.softDelete(b.budgetId);
                                        if (editingBudgetCategoryId === b.categoryId) {
                                          setEditingBudgetCategoryId(null);
                                        }
                                        await Promise.all([
                                          qc.invalidateQueries({ queryKey: ['budgets'] }),
                                          qc.invalidateQueries({ queryKey: ['canvas'] }),
                                          qc.invalidateQueries({ queryKey: ['dashboard'] }),
                                        ]);
                                        setStatusBanner(`Deleted budget for "${catName}".`);
                                      } catch (err) {
                                        reportError(err);
                                      }
                                    }}
                                    className="text-xs font-medium text-danger hover:underline"
                                  >
                                    Delete
                                  </button>
                                </div>
                              </div>
                              <progress
                                className="bar-progress mt-2"
                                data-level={level}
                                value={pct}
                                max={100}
                                aria-label={`${catName} budget usage`}
                              />
                              {isEditingThis ? (
                                <form
                                  onSubmit={async (e) => {
                                    e.preventDefault();
                                    try {
                                      await bridge.budgets.upsert({
                                        categoryId: b.categoryId,
                                        month: selectedMonth,
                                        limitMinor: Math.abs(parseMoney(editBudgetLimit)),
                                        rollover: editBudgetRollover,
                                      });
                                      await Promise.all([
                                        qc.invalidateQueries({ queryKey: ['budgets'] }),
                                        qc.invalidateQueries({ queryKey: ['canvas'] }),
                                        qc.invalidateQueries({ queryKey: ['dashboard'] }),
                                      ]);
                                      setEditingBudgetCategoryId(null);
                                      setStatusBanner(`Updated budget for "${catName}".`);
                                    } catch (err) {
                                      reportError(err);
                                    }
                                  }}
                                  className="mt-3 flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3"
                                >
                                  <input
                                    type="text"
                                    required
                                    aria-label={`Edit ${catName} budget limit`}
                                    placeholder="New monthly limit (INR)"
                                    value={editBudgetLimit}
                                    onChange={(e) => setEditBudgetLimit(e.target.value)}
                                    className="input w-auto text-sm"
                                  />
                                  <label className="flex items-center gap-1 text-xs text-ink-2">
                                    <input
                                      type="checkbox"
                                      checked={editBudgetRollover}
                                      onChange={(e) => setEditBudgetRollover(e.target.checked)}
                                    />
                                    Rollover
                                  </label>
                                  <button type="submit" className="btn btn-primary text-xs">
                                    Save Changes
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingBudgetCategoryId(null)}
                                    className="btn btn-secondary text-xs"
                                  >
                                    Cancel
                                  </button>
                                </form>
                              ) : null}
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
                  </div>
                ) : null}

                {planSubView === 'goals' ? (
                  <div className="space-y-4" aria-label="Goals">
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
                      {(goalsQuery.data ?? []).map((g) => {
                        const isEditingGoal = editingGoalId === g.goalId;
                        return (
                          <div key={g.goalId} className="card space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="font-bold">{g.name}</div>
                                <div className="text-sm text-ink-muted">
                                  {formatMoney(g.savedMinor)} / {formatMoney(g.targetMinor)} (
                                  {g.percentComplete}
                                  %)
                                  {g.dueOn ? ` · Due ${formatDate(g.dueOn)}` : ''}
                                </div>
                                {g.requiredDailyMinor !== null ? (
                                  <div className="text-xs text-ink-muted">
                                    Save {formatMoney(g.requiredDailyMinor)} per day to meet the
                                    target date.
                                  </div>
                                ) : null}
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await bridge.goals.contribute(g.goalId, 100000);
                                      await qc.invalidateQueries({ queryKey: ['goals'] });
                                    } catch (err) {
                                      reportError(err);
                                    }
                                  }}
                                  className="btn btn-secondary text-xs text-accent-text"
                                >
                                  + ₹1,000
                                </button>
                                {!isEditingGoal ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingGoalId(g.goalId);
                                      setEditGoalName(g.name);
                                      setEditGoalTarget(String(g.targetMinor / 100));
                                      setEditGoalSaved(String(g.savedMinor / 100));
                                      setEditGoalDueOn(g.dueOn ?? '');
                                    }}
                                    className="text-xs font-medium text-accent-text hover:underline"
                                  >
                                    Edit
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await bridge.goals.softDelete(g.goalId);
                                      if (editingGoalId === g.goalId) setEditingGoalId(null);
                                      await Promise.all([
                                        qc.invalidateQueries({ queryKey: ['goals'] }),
                                        qc.invalidateQueries({ queryKey: ['dashboard'] }),
                                      ]);
                                      setStatusBanner(`Deleted goal "${g.name}".`);
                                    } catch (err) {
                                      reportError(err);
                                    }
                                  }}
                                  className="text-xs font-medium text-danger hover:underline"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                            {isEditingGoal ? (
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  try {
                                    await bridge.goals.update(g.goalId, {
                                      name: editGoalName.trim(),
                                      targetMinor: Math.abs(parseMoney(editGoalTarget)),
                                      savedMinor: Math.max(0, parseMoney(editGoalSaved || '0')),
                                      dueOn: editGoalDueOn || null,
                                    });
                                    await Promise.all([
                                      qc.invalidateQueries({ queryKey: ['goals'] }),
                                      qc.invalidateQueries({ queryKey: ['dashboard'] }),
                                    ]);
                                    setEditingGoalId(null);
                                    setStatusBanner(`Updated goal "${editGoalName.trim()}".`);
                                  } catch (err) {
                                    reportError(err);
                                  }
                                }}
                                className="flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3"
                              >
                                <input
                                  type="text"
                                  required
                                  aria-label={`Edit ${g.name} name`}
                                  placeholder="Goal name"
                                  value={editGoalName}
                                  onChange={(e) => setEditGoalName(e.target.value)}
                                  className="input w-auto text-sm"
                                />
                                <input
                                  type="text"
                                  required
                                  aria-label={`Edit ${g.name} target`}
                                  placeholder="Target amount (INR)"
                                  value={editGoalTarget}
                                  onChange={(e) => setEditGoalTarget(e.target.value)}
                                  className="input w-auto text-sm"
                                />
                                <input
                                  type="text"
                                  aria-label={`Edit ${g.name} saved`}
                                  placeholder="Saved amount (INR)"
                                  value={editGoalSaved}
                                  onChange={(e) => setEditGoalSaved(e.target.value)}
                                  className="input w-auto text-sm"
                                />
                                <input
                                  type="date"
                                  aria-label={`Edit ${g.name} target date`}
                                  value={editGoalDueOn}
                                  onChange={(e) => setEditGoalDueOn(e.target.value)}
                                  className="input w-auto text-sm"
                                />
                                <button type="submit" className="btn btn-primary text-xs">
                                  Save Goal
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingGoalId(null)}
                                  className="btn btn-secondary text-xs"
                                >
                                  Cancel
                                </button>
                              </form>
                            ) : null}
                          </div>
                        );
                      })}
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
                  </div>
                ) : null}

                {planSubView === 'forecast' ? (
                  <div className="space-y-6" aria-label="Forecast and Cashflow">
                    <div className="grid gap-4 md:grid-cols-3">
                      <div className="card">
                        <div className="kpi-label">Safe to spend today</div>
                        <div className="kpi-value mt-2 text-accent-text">
                          {money(dashboardQuery.data?.forecast.safeToSpendTodayMinor ?? 0)}
                        </div>
                        <p className="mt-2 text-xs text-ink-muted">
                          Daily variable-spend allowance
                        </p>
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
                              {money(
                                dashboardQuery.data?.forecast.averageDailyVariableSpendMinor ?? 0,
                              )}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                    <CashflowAnalysisPanel bridge={bridge} selectedMonth={selectedMonth} />
                  </div>
                ) : null}

                {planSubView === 'calendar' ? (
                  <FinancialCalendarPanel
                    bridge={bridge}
                    selectedMonth={selectedMonth}
                    onOpenHousing={() => setPlanSubView('housing')}
                  />
                ) : null}

                {planSubView === 'housing' ? (
                  <div className="space-y-4">
                    <div className="rounded-lg border border-line-subtle bg-raised px-3 py-2 text-xs text-ink-muted">
                      Housing agreements, meter readings, bills, and deposits are stored locally in
                      this device&apos;s encrypted vault and do not sync across devices.
                    </div>
                    <HousingManagerPanel bridge={bridge} />
                  </div>
                ) : null}
              </section>
            )}

            {currentPrimaryTab === 'insights' && (
              <section className="space-y-6" aria-label="Insights and Chat">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
                  <h2 className="text-2xl font-bold text-ink">Insights</h2>
                  <div className="flex flex-wrap gap-1 rounded-xl border border-line-subtle bg-raised p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setInsightsSubView('overview')}
                      className={`rounded-lg px-3.5 py-2 font-medium ${
                        insightsSubView === 'overview'
                          ? 'bg-accent text-base font-semibold'
                          : 'text-ink-2 hover:text-ink'
                      }`}
                    >
                      Summary &amp; Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => setInsightsSubView('alerts')}
                      className={`rounded-lg px-3.5 py-2 font-medium ${
                        insightsSubView === 'alerts'
                          ? 'bg-accent text-base font-semibold'
                          : 'text-ink-2 hover:text-ink'
                      }`}
                    >
                      Subscriptions &amp; Alerts
                    </button>
                  </div>
                </div>

                {insightsSubView === 'overview' ? (
                  <div className="space-y-6">
                    <div className="card">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xl font-bold">Monthly Summary ({selectedMonth})</h3>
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
                      <h3 className="mb-2 text-xl font-bold">Chat with Your Finances</h3>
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
                  </div>
                ) : (
                  <div className="space-y-6" aria-label="Subscriptions and Anomalies">
                    <div className="grid gap-4 md:grid-cols-3">
                      <div className="card">
                        <div className="kpi-label">Possible Duplicates</div>
                        <div className="kpi-value mt-2">
                          {visibleAnomalies?.duplicates.length ?? 0}
                        </div>
                      </div>
                      <div className="card">
                        <div className="kpi-label">Unusual Amounts</div>
                        <div className="kpi-value mt-2">
                          {visibleAnomalies?.unusualAmounts.length ?? 0}
                        </div>
                      </div>
                      <div className="card">
                        <div className="kpi-label">Detected Subscriptions</div>
                        <div className="kpi-value mt-2">
                          {visibleAnomalies?.subscriptions.length ?? 0}
                        </div>
                      </div>
                    </div>

                    {(visibleAnomalies?.duplicates ?? []).length > 0 ? (
                      <div className="card space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-semibold text-ink">Possible Duplicate Charges</h3>
                          {(visibleAnomalies?.duplicates ?? []).length > 1 ? (
                            <button
                              type="button"
                              onClick={() =>
                                void dismissAnomalyAlerts(
                                  (visibleAnomalies?.duplicates ?? []).map((d) =>
                                    buildDuplicateAlertKey(d.first.id, d.second.id),
                                  ),
                                  'Marked all duplicate alerts as valid.',
                                )
                              }
                              className="text-xs font-medium text-ink-2 hover:text-ink hover:underline"
                            >
                              Dismiss All
                            </button>
                          ) : null}
                        </div>
                        {(visibleAnomalies?.duplicates ?? []).map((dup) => (
                          <div
                            key={`${dup.first.id}-${dup.second.id}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-subtle bg-raised px-3 py-2 text-xs"
                          >
                            <span>
                              <strong className="text-ink">
                                {dup.first.merchant || dup.first.note || 'Transaction'}
                              </strong>{' '}
                              · {formatDate(dup.first.occurredOn)} &amp;{' '}
                              {formatDate(dup.second.occurredOn)} ·{' '}
                              <span className="num font-semibold">
                                {money(dup.first.amountMinor, dup.first.currency)}
                              </span>
                            </span>
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchQuery(dup.first.merchant ?? '');
                                  navigateToDestination({
                                    tab: 'transactions',
                                    activityView: 'ledger',
                                  });
                                }}
                                className="font-semibold text-accent-text hover:underline"
                              >
                                Inspect in Ledger
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void dismissAnomalyAlerts(
                                    [buildDuplicateAlertKey(dup.first.id, dup.second.id)],
                                    'Marked duplicate alert as valid.',
                                  )
                                }
                                className="font-medium text-ink-2 hover:text-ink hover:underline"
                              >
                                Dismiss (Correct)
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {(visibleAnomalies?.unusualAmounts ?? []).length > 0 ? (
                      <div className="card space-y-2">
                        <h3 className="font-semibold text-ink">Unusual Spend Alerts</h3>
                        {(visibleAnomalies?.unusualAmounts ?? []).map((item) => (
                          <div
                            key={item.transaction.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-subtle bg-raised px-3 py-2 text-xs"
                          >
                            <span>
                              <strong className="text-ink">
                                {item.transaction.merchant ||
                                  item.transaction.note ||
                                  'Transaction'}
                              </strong>{' '}
                              · {formatDate(item.transaction.occurredOn)} ·{' '}
                              <span className="num font-semibold text-warn-text">
                                {money(item.transaction.amountMinor, item.transaction.currency)}
                              </span>{' '}
                              <span className="text-ink-muted">
                                (typical {money(item.medianMinor)})
                              </span>
                            </span>
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchQuery(item.transaction.merchant ?? '');
                                  navigateToDestination({
                                    tab: 'transactions',
                                    activityView: 'ledger',
                                  });
                                }}
                                className="font-semibold text-accent-text hover:underline"
                              >
                                Inspect in Ledger
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void dismissAnomalyAlerts(
                                    [buildUnusualAlertKey(item.transaction.id)],
                                    'Dismissed unusual spend alert.',
                                  )
                                }
                                className="font-medium text-ink-2 hover:text-ink hover:underline"
                              >
                                Dismiss (Correct)
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    <SubscriptionManagerPanel
                      detections={visibleAnomalies?.subscriptions ?? []}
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
                  </div>
                )}
              </section>
            )}

            {currentPrimaryTab === 'settings' && (
              <section className="space-y-6" aria-label="Settings">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
                  <h2 className="text-2xl font-bold text-ink">Settings</h2>
                  <div className="flex flex-wrap gap-1 rounded-xl border border-line-subtle bg-raised p-1 text-xs">
                    {(
                      [
                        ['accounts', 'Accounts & Categories'],
                        ['sync', 'Sync, Devices & Backup'],
                        ['preferences', 'Preferences'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSettingsSubView(id)}
                        className={`rounded-lg px-3.5 py-2 font-medium ${
                          settingsSubView === id
                            ? 'bg-accent text-base font-semibold'
                            : 'text-ink-2 hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {settingsSubView === 'accounts' ? (
                  <div className="space-y-6">
                    <div className="space-y-4" aria-label="Accounts">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xl font-bold text-ink">Accounts</h3>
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
                            <h4 className="font-semibold text-ink">
                              Edit Account: {editingAccount.name}
                            </h4>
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
                                    await bridge.accounts.update(acc.id, {
                                      archived: !acc.archived,
                                    });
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
                    </div>

                    <div className="space-y-4" aria-label="Categories">
                      <h3 className="text-xl font-bold text-ink">
                        Categories &amp; Sub-categories
                      </h3>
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

                      <div className="mb-2 space-y-2">
                        <label className="text-xs text-ink-muted">
                          Reassign transactions to (when deleting a custom category):
                          <select
                            value={reassignTargetId}
                            onChange={(e) => setReassignTargetId(e.target.value)}
                            className="ml-2 input w-auto"
                          >
                            <option value="">Auto / Parent (for sub-categories)</option>
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.parentId ? `${categoryNameById.get(c.parentId) ?? ''} → ` : ''}
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        {categoryError ? (
                          <p role="alert" className="text-xs font-medium text-danger">
                            {categoryError}
                          </p>
                        ) : null}
                      </div>
                      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {categories
                          .filter((c) => !c.parentId)
                          .map((mainCat) => {
                            const subs = categories.filter((s) => s.parentId === mainCat.id);
                            return (
                              <div key={mainCat.id} className="card space-y-3 p-5">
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
                                    {mainCat.isSystem ? (
                                      <span className="pill">Built-in</span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          try {
                                            setCategoryError(null);
                                            await bridge.categories.softDelete(
                                              mainCat.id,
                                              reassignTargetId || undefined,
                                            );
                                            await Promise.all([
                                              qc.invalidateQueries({ queryKey: ['categories'] }),
                                              qc.invalidateQueries({ queryKey: ['transactions'] }),
                                              qc.invalidateQueries({ queryKey: ['dashboard'] }),
                                              qc.invalidateQueries({ queryKey: ['canvas'] }),
                                              qc.invalidateQueries({ queryKey: ['budgets'] }),
                                            ]);
                                            setStatusBanner(`Deleted category "${mainCat.name}".`);
                                          } catch (err) {
                                            const msg = formatUiError(
                                              err,
                                              'Unable to delete category.',
                                            );
                                            setCategoryError(msg);
                                            reportError(err);
                                          }
                                        }}
                                        className="text-danger hover:underline"
                                      >
                                        Delete
                                      </button>
                                    )}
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
                                        {sub.isSystem ? (
                                          <span className="text-[11px] text-ink-muted">
                                            Built-in
                                          </span>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={async () => {
                                              try {
                                                setCategoryError(null);
                                                const fallbackTarget =
                                                  reassignTargetId || sub.parentId || undefined;
                                                await bridge.categories.softDelete(
                                                  sub.id,
                                                  fallbackTarget,
                                                );
                                                await Promise.all([
                                                  qc.invalidateQueries({
                                                    queryKey: ['categories'],
                                                  }),
                                                  qc.invalidateQueries({
                                                    queryKey: ['transactions'],
                                                  }),
                                                  qc.invalidateQueries({
                                                    queryKey: ['dashboard'],
                                                  }),
                                                  qc.invalidateQueries({ queryKey: ['canvas'] }),
                                                  qc.invalidateQueries({ queryKey: ['budgets'] }),
                                                ]);
                                                setStatusBanner(
                                                  `Deleted sub-category "${sub.name}".`,
                                                );
                                              } catch (err) {
                                                const msg = formatUiError(
                                                  err,
                                                  'Unable to delete sub-category.',
                                                );
                                                setCategoryError(msg);
                                                reportError(err);
                                              }
                                            }}
                                            className="text-danger hover:underline"
                                          >
                                            Delete
                                          </button>
                                        )}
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
                    </div>
                  </div>
                ) : null}

                {settingsSubView === 'preferences' ? (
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
                ) : null}

                {settingsSubView === 'sync' ? (
                  <div className="space-y-4">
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
                                await qc.invalidateQueries();
                                setAccessRequired(true);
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
                                await bridge.auth.signIn(authEmail.trim(), authPassword);
                                await bridge.settings.set('access_mode', 'signed-in');
                                await qc.invalidateQueries();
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
                                await bridge.auth.signUp(authEmail.trim(), authPassword);
                                await bridge.settings.set('access_mode', 'signed-in');
                                await qc.invalidateQueries();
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
                      <h3 className="font-semibold">Encrypted Backup &amp; Restore</h3>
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
                              await bridge.settings.set(
                                'last_backup_exported_at',
                                String(Date.now()),
                              );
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
                        className="w-full rounded-lg border border-line bg-raised p-2 font-mono text-xs text-ink"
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

                    <DocumentVaultPanel bridge={bridge} />
                  </div>
                ) : null}
              </section>
            )}
          </motion.div>

          {/* Aceternity FloatingDock quick navigation bar */}
          <div
            className={`pointer-events-none fixed bottom-5 right-0 z-30 flex justify-center transition-all duration-200 ${
              sidebarCollapsed ? 'left-0' : 'left-64'
            }`}
          >
            <FloatingDock
              items={
                [
                  {
                    id: 'dock-sidebar',
                    title: sidebarCollapsed ? 'Expand Sidebar' : 'Minimize Sidebar',
                    icon: sidebarCollapsed ? (
                      <PanelLeftOpen className="size-4" />
                    ) : (
                      <PanelLeftClose className="size-4" />
                    ),
                    onClick: toggleSidebar,
                  },
                  {
                    id: 'dock-home',
                    title: 'Home',
                    icon: <Home className="size-4" />,
                    active: currentPrimaryTab === 'dashboard',
                    onClick: () => navigateToDestination({ tab: 'dashboard' }),
                  },
                  {
                    id: 'dock-activity',
                    title: 'Activity',
                    icon: <Activity className="size-4" />,
                    active: currentPrimaryTab === 'transactions',
                    onClick: () => navigateToDestination({ tab: 'transactions' }),
                  },
                  {
                    id: 'dock-add',
                    title: 'Quick Add (Ctrl+N)',
                    icon: <Plus className="size-5 text-accent-text" />,
                    onClick: openAddModal,
                  },
                  {
                    id: 'dock-plan',
                    title: 'Plan & Budgets',
                    icon: <PieChart className="size-4" />,
                    active: currentPrimaryTab === 'budgets',
                    onClick: () => navigateToDestination({ tab: 'budgets' }),
                  },
                  {
                    id: 'dock-insights',
                    title: 'Insights',
                    icon: <Sparkles className="size-4" />,
                    active: currentPrimaryTab === 'insights',
                    onClick: () => navigateToDestination({ tab: 'insights' }),
                  },
                  {
                    id: 'dock-settings',
                    title: 'Settings',
                    icon: <Settings className="size-4" />,
                    active: currentPrimaryTab === 'settings',
                    onClick: () => navigateToDestination({ tab: 'settings' }),
                  },
                  {
                    id: 'dock-privacy',
                    title: hideAmounts ? 'Show Amounts' : 'Privacy Blur',
                    icon: hideAmounts ? <Eye className="size-4" /> : <EyeOff className="size-4" />,
                    onClick: () => setHideAmounts((p) => !p),
                  },
                  {
                    id: 'dock-palette',
                    title: 'Command Palette (Ctrl+K)',
                    icon: <Command className="size-4" />,
                    onClick: () => setCommandPaletteOpen(true),
                  },
                ] satisfies DockItem[]
              }
            />
          </div>
        </main>
      </div>

      {/* Add / Edit Transaction Modal */}
      {quickAddOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingTx ? 'Edit Transaction' : 'Add Transaction'}
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4"
        >
          <form
            onSubmit={handleSaveTransaction}
            className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-2xl border border-line bg-surface p-6 text-ink shadow-pop sm:p-7"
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

            <div className={txType === 'transfer' ? 'grid grid-cols-2 gap-2' : ''}>
              <select
                aria-label={txType === 'transfer' ? 'From Account' : 'Account'}
                value={defaultAccountId}
                onChange={(e) => setTxAccountId(e.target.value)}
                className="input w-full"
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
              ) : null}
            </div>

            {txType !== 'transfer' ? (
              <CategoryPicker
                categories={categories}
                value={defaultCategoryId}
                kind={effectiveModalKind}
                label="Category"
                searchLabel="Search category"
                primaryLabel="Primary category"
                subLabel="Sub-category"
                onChange={(catId) => {
                  setTxCategoryId(catId);
                  setCategoryTouched(true);
                  setSuggestedCategoryHint(null);
                  const resolved = resolveCategorySelection(categories, catId, effectiveModalKind);
                  if (resolved.primaryId) {
                    setInlineSubCatParentId(resolved.primaryId);
                  }
                }}
              />
            ) : null}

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
                        resolveCategorySelection(categories, defaultCategoryId, effectiveModalKind)
                          .primaryId ||
                        modalParentCategories[0]?.id ||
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
