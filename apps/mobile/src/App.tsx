import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  Vibration,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import * as Updates from 'expo-updates';
import * as Notifications from 'expo-notifications';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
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
  enqueueInboxItems,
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
  parseSavedViewsJson,
  prependImportBatch,
  removeImportBatch,
  removeQuickTemplate,
  removeSavedView,
  serializeDismissedAnomaliesJson,
  serializeImportBatchesJson,
  serializeQuickTemplatesJson,
  serializeReviewInboxJson,
  serializeSavedViewsJson,
  shiftMonthKey,
  toLocalDateString,
  upsertQuickTemplate,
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
import { createSqliteConnection, type AccountWithBalance } from '@tallyo/db';
import {
  MobileCommandScreens,
  MobileHousingScreen,
  MobileLegacyMigrationCard,
  MobileSplitModal,
  MobileSyncConflictAndPairingCard,
} from './MobileV4Screens.js';
import {
  TALLYO_TOKENS,
  TallyoBridgeProvider,
  budgetLevel,
  sanitizeErrorForReporting,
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
  type FontScale,
  type TallyoClientBridge,
  type TallyoTab,
  type ThemeMode,
  type ThemeName,
} from '@tallyo/ui';
import { MerchantRulesSection } from './MerchantRulesSection.js';
import { MobileCanvasView } from './MobileCanvasView.js';
import { MobileCategoryPicker } from './MobileCategoryPicker.js';
import {
  MobileInboxTab,
  MobileLockOverlay,
  MobileSubscriptionManager,
  MobileTrustSettingsSection,
  MobileUnderstandActSection,
} from './SprintBcdPanels.js';
import { SwipeableTxRow } from './SwipeableTxRow.js';
import {
  createExpoSqliteExecutor,
  mobileSecureKeychain,
  resetMobileDatabase,
} from './db/expo-sqlite-executor.js';
import { createMobileBridge } from './services/mobile-bridge.js';

const queryClient = new QueryClient();

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const ACCOUNT_TYPES: readonly AccountType[] = [
  'bank',
  'cash',
  'card',
  'wallet',
  'loan',
  'investment',
];

function useSystemInsets() {
  const insets = useSafeAreaInsets();
  const top = Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight ?? 0) : 0);
  return { ...insets, top };
}

function formatMobileError(err: unknown, fallback = 'Unable to continue'): string {
  const raw = err instanceof Error ? err.message : fallback;
  if (/fetch failed|failed to fetch|network request failed|econnrefused|enotfound/i.test(raw)) {
    return 'Cannot reach the Tallyo server. Check your internet connection and try again.';
  }
  return raw.trim() || fallback;
}

function MobileAccessGate(props: { bridge: TallyoClientBridge; onComplete: () => void }) {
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

  const submit = async () => {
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
      } catch (err) {
        setError(formatMobileError(err, 'Could not request a password reset.'));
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
      } catch (err) {
        setError(formatMobileError(err, 'Invalid or expired reset token.'));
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
      if (mode === 'signup') {
        await props.bridge.auth.signUp(cleanEmail, password, name.trim() || undefined);
      } else {
        await props.bridge.auth.signIn(cleanEmail, password);
      }
      await props.bridge.settings.set('access_mode', 'signed-in');
      props.onComplete();
    } catch (err) {
      setError(formatMobileError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const guest = async () => {
    const startedAt = Date.now();
    await props.bridge.settings.set('guest_started_at', String(startedAt));
    await props.bridge.settings.set('guest_expires_at', String(guestSessionExpiresAt(startedAt)));
    await props.bridge.settings.set('access_mode', 'guest');
    props.onComplete();
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={{ flex: 1, backgroundColor: '#0a0d10', padding: 24, justifyContent: 'center' }}
    >
      <StatusBar barStyle="light-content" />
      <Text style={{ color: '#e5c07b', fontSize: 34, fontWeight: '800' }}>Tallyo</Text>
      <Text style={{ color: '#f3f5f8', fontSize: 22, fontWeight: '700', marginTop: 10 }}>
        A calmer way to master your money.
      </Text>
      <Text style={{ color: '#7f8b9c', fontSize: 13, marginTop: 6 }}>
        Private local-first vault · Sync only when you choose
      </Text>
      <View
        style={{
          backgroundColor: '#11161c',
          borderWidth: 1,
          borderColor: '#2a3545',
          borderRadius: 20,
          padding: 20,
          marginTop: 24,
          gap: 10,
        }}
      >
        <Text style={{ color: '#f3f5f8', fontSize: 18, fontWeight: '700', marginBottom: 2 }}>
          {mode === 'signin'
            ? 'Welcome back'
            : mode === 'signup'
              ? 'Create your account'
              : mode === 'forgot'
                ? 'Reset your password'
                : 'Set a new password'}
        </Text>

        {mode === 'signup' ? (
          <TextInput
            placeholder="Name"
            placeholderTextColor="#7f8b9c"
            value={name}
            onChangeText={setName}
            style={{
              borderWidth: 1,
              borderColor: '#2a3545',
              backgroundColor: '#171e27',
              borderRadius: 10,
              padding: 12,
              color: '#f3f5f8',
            }}
          />
        ) : null}

        {mode !== 'reset' ? (
          <TextInput
            placeholder="Email"
            placeholderTextColor="#7f8b9c"
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              if (error) setError(null);
            }}
            autoCapitalize="none"
            keyboardType="email-address"
            style={{
              borderWidth: 1,
              borderColor: '#2a3545',
              backgroundColor: '#171e27',
              borderRadius: 10,
              padding: 12,
              color: '#f3f5f8',
            }}
          />
        ) : (
          <TextInput
            placeholder="Paste reset token from email"
            placeholderTextColor="#7f8b9c"
            value={resetToken}
            onChangeText={(t) => {
              setResetToken(t);
              if (error) setError(null);
            }}
            autoCapitalize="none"
            style={{
              borderWidth: 1,
              borderColor: '#2a3545',
              backgroundColor: '#171e27',
              borderRadius: 10,
              padding: 12,
              color: '#ebd094',
            }}
          />
        )}

        {mode !== 'forgot' ? (
          <TextInput
            placeholder={
              mode === 'signin' ? 'Password' : 'Password (at least 8 characters)'
            }
            placeholderTextColor="#7f8b9c"
            value={password}
            onChangeText={(t) => {
              setPassword(t);
              if (error) setError(null);
            }}
            secureTextEntry
            style={{
              borderWidth: 1,
              borderColor: '#2a3545',
              backgroundColor: '#171e27',
              borderRadius: 10,
              padding: 12,
              color: '#f3f5f8',
            }}
          />
        ) : null}

        {mode === 'reset' ? (
          <TextInput
            placeholder="Confirm new password"
            placeholderTextColor="#7f8b9c"
            value={confirmPassword}
            onChangeText={(t) => {
              setConfirmPassword(t);
              if (error) setError(null);
            }}
            secureTextEntry
            style={{
              borderWidth: 1,
              borderColor: '#2a3545',
              backgroundColor: '#171e27',
              borderRadius: 10,
              padding: 12,
              color: '#f3f5f8',
            }}
          />
        ) : null}

        {mode === 'signin' ? (
          <Pressable onPress={() => switchMode('forgot')} style={{ alignSelf: 'flex-end' }}>
            <Text style={{ color: '#ebd094', fontSize: 12, fontWeight: '600' }}>
              Forgot password?
            </Text>
          </Pressable>
        ) : null}

        {info ? (
          <View
            style={{
              borderWidth: 1,
              borderColor: 'rgba(52,211,153,0.4)',
              backgroundColor: 'rgba(52,211,153,0.1)',
              borderRadius: 10,
              padding: 10,
            }}
          >
            <Text style={{ color: '#34d399', fontSize: 12 }}>{info}</Text>
          </View>
        ) : null}

        {error ? (
          <View
            style={{
              borderWidth: 1,
              borderColor: 'rgba(251,113,133,0.4)',
              backgroundColor: 'rgba(251,113,133,0.1)',
              borderRadius: 10,
              padding: 10,
            }}
          >
            <Text style={{ color: '#fb7185', fontSize: 12 }}>{error}</Text>
          </View>
        ) : null}

        <Pressable
          disabled={submitting}
          onPress={() => void submit()}
          style={{
            backgroundColor: '#e5c07b',
            padding: 14,
            borderRadius: 10,
            opacity: submitting ? 0.65 : 1,
          }}
        >
          <Text style={{ color: '#0a0d10', fontWeight: '800', textAlign: 'center' }}>
            {submitting
              ? mode === 'signin'
                ? 'Signing in...'
                : mode === 'signup'
                  ? 'Creating account...'
                  : mode === 'forgot'
                    ? 'Sending reset email...'
                    : 'Updating password...'
              : mode === 'signin'
                ? 'Sign in'
                : mode === 'signup'
                  ? 'Create account'
                  : mode === 'forgot'
                    ? 'Send reset link'
                    : 'Update password'}
          </Text>
        </Pressable>

        {mode === 'forgot' ? (
          <Pressable onPress={() => switchMode('reset')} style={{ paddingVertical: 4 }}>
            <Text style={{ color: '#b9c2cf', textAlign: 'center', fontWeight: '600' }}>
              I have a reset token
            </Text>
          </Pressable>
        ) : null}

        <Pressable
          onPress={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}
          style={{ paddingVertical: 4 }}
        >
          <Text style={{ color: '#ebd094', textAlign: 'center', fontWeight: '600' }}>
            {mode === 'signin' ? 'Create an account' : 'Back to sign in'}
          </Text>
        </Pressable>

        <Pressable onPress={() => void guest()} style={{ paddingTop: 6 }}>
          <Text style={{ color: '#34d399', textAlign: 'center', fontWeight: '700', fontSize: 12 }}>
            Continue as guest · expires in 48 hours
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}
const RECURRING_FREQUENCIES: readonly RecurringFrequency[] = [
  'daily',
  'weekly',
  'monthly',
  'yearly',
];
const CSV_PRESET_OPTIONS: readonly ('tallyo' | 'hdfc' | 'icici' | 'sbi' | 'upi' | 'custom')[] = [
  'tallyo',
  'hdfc',
  'icici',
  'sbi',
  'upi',
  'custom',
];
const DATE_FORMAT_OPTIONS: readonly CsvColumnMapping['dateFormat'][] = [
  'YYYY-MM-DD',
  'DD/MM/YYYY',
  'DD-MM-YYYY',
  'MM/DD/YYYY',
];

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

function parseOptionalMinor(val: string): number | undefined {
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  try {
    return parseMoney(trimmed);
  } catch {
    return undefined;
  }
}

type PrimaryTabId = 'dashboard' | 'transactions' | 'budgets' | 'insights' | 'settings';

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
    case 'anomalies':
    case 'subscriptions':
    case 'finance-chat':
      return 'insights';
    case 'settings':
    case 'accounts':
    case 'categories':
    case 'sync-backup':
    case 'import-export':
    case 'vault':
      return 'settings';
  }
}

type Palette = (typeof TALLYO_TOKENS)['light'] | (typeof TALLYO_TOKENS)['dark'];

function Chip(props: {
  label: string;
  selected: boolean;
  onPress: () => void;
  palette: Palette;
  fontScale: number;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      accessibilityState={{ selected: props.selected }}
      onPress={props.onPress}
      style={[
        styles.chip,
        {
          backgroundColor: props.selected ? props.palette.primary : props.palette.surfaceMuted,
          borderColor: props.selected ? props.palette.primary : props.palette.border,
        },
      ]}
    >
      <Text
        style={{
          color: props.selected ? props.palette.primaryText : props.palette.text,
          fontSize: 12 * props.fontScale,
          fontWeight: props.selected ? '700' : '500',
        }}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}

function MonthSwitcher(props: {
  month: string;
  onChange: (nextMonth: string) => void;
  palette: Palette;
  fontScale: number;
}) {
  return (
    <View style={styles.monthBar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Previous month"
        onPress={() => props.onChange(shiftMonthKey(props.month, -1))}
        style={[
          styles.chip,
          { backgroundColor: props.palette.surfaceMuted, borderColor: props.palette.border },
        ]}
      >
        <Text style={{ color: props.palette.text, fontWeight: '700' }}>{'<'}</Text>
      </Pressable>
      <Text
        style={{
          color: props.palette.text,
          fontWeight: '700',
          fontSize: 14 * props.fontScale,
        }}
      >
        {props.month}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next month"
        onPress={() => props.onChange(shiftMonthKey(props.month, 1))}
        style={[
          styles.chip,
          { backgroundColor: props.palette.surfaceMuted, borderColor: props.palette.border },
        ]}
      >
        <Text style={{ color: props.palette.text, fontWeight: '700' }}>{'>'}</Text>
      </Pressable>
    </View>
  );
}

function MobileShell() {
  const insets = useSystemInsets();
  const bridge = useTallyoBridge();
  const qc = useQueryClient();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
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

  const systemScheme = useColorScheme();
  const effectiveThemeName: ThemeName =
    theme === 'light' || (theme === 'system' && systemScheme === 'light') ? 'latte' : 'mocha';
  const palette = effectiveThemeName === 'latte' ? TALLYO_TOKENS.light : TALLYO_TOKENS.dark;
  const [hideAmounts, setHideAmounts] = useState(false);
  const [voiceRecognizing, setVoiceRecognizing] = useState(false);

  useSpeechRecognitionEvent('start', () => setVoiceRecognizing(true));
  useSpeechRecognitionEvent('end', () => setVoiceRecognizing(false));
  useSpeechRecognitionEvent('result', (event) => {
    const transcript = event.results[0]?.transcript;
    if (transcript) {
      setNlPhrase(transcript);
    }
  });
  useSpeechRecognitionEvent('error', (event) => {
    setVoiceRecognizing(false);
    setStatusMessage(`Voice entry failed: ${event.error}.`);
  });

  const [showArchivedAccounts, setShowArchivedAccounts] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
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
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [csvPreview, setCsvPreview] = useState<CsvImportPreview | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [appLocked, setAppLocked] = useState(false);
  const [hasCheckedInitialLock, setHasCheckedInitialLock] = useState(false);
  const [pageOffset, setPageOffset] = useState(0);
  const pageSize = 50;

  const accountsQuery = useAccounts(showArchivedAccounts);
  const activeAccountsQuery = useAccounts(false);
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
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        setSyncTriggerTick((n) => n + 1);
      }
    });
    return () => sub.remove();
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
  const txQuery = useTransactionsSearch({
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
    } else {
      setAccessRequired(settingsQuery.data?.access_mode !== 'guest');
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

  const createTx = useCreateTransaction();
  const updateTx = useUpdateTransaction();
  const deleteTx = useDeleteTransaction();
  const createAccount = useCreateAccount();

  // Transaction modal state (add, edit, transfer, NL, receipt)
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editingReceiptBase64, setEditingReceiptBase64] = useState<string | null>(null);
  const [nlPhrase, setNlPhrase] = useState('');
  const [receiptInputOpen, setReceiptInputOpen] = useState(false);
  const [receiptText, setReceiptText] = useState('');
  const [txType, setTxType] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [merchantInput, setMerchantInput] = useState('');
  const [occurredOnInput, setOccurredOnInput] = useState(() => getLocalToday());
  const [txAccountId, setTxAccountId] = useState('');
  const [txToAccountId, setTxToAccountId] = useState('');
  const [txCategoryId, setTxCategoryId] = useState('');
  const [txNote, setTxNote] = useState('');
  const [inlineSubCatOpen, setInlineSubCatOpen] = useState(false);
  const [inlineSubCatParentId, setInlineSubCatParentId] = useState('');
  const [inlineSubCatName, setInlineSubCatName] = useState('');
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [suggestedCategoryHint, setSuggestedCategoryHint] = useState<string | null>(null);

  // Accounts form + edit state
  const [newAccountName, setNewAccountName] = useState('');
  const [newAccountType, setNewAccountType] = useState<AccountType>('bank');
  const [newAccountOpening, setNewAccountOpening] = useState('0');
  const [editingAccount, setEditingAccount] = useState<AccountWithBalance | null>(null);
  const [editAccountName, setEditAccountName] = useState('');
  const [editAccountType, setEditAccountType] = useState<AccountType>('bank');
  const [editAccountOpening, setEditAccountOpening] = useState('0');

  // Categories form + delete reassignment state
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryKind, setNewCategoryKind] = useState<'expense' | 'income'>('expense');
  const [newCategoryParentId, setNewCategoryParentId] = useState('');
  const [reassignTargetId, setReassignTargetId] = useState('');

  // Budgets & Recurring state
  const [budgetCatId, setBudgetCatId] = useState('');
  const [budgetLimit, setBudgetLimit] = useState('');
  const [budgetRollover, setBudgetRollover] = useState(true);
  const [recMerchant, setRecMerchant] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recType, setRecType] = useState<'expense' | 'income'>('expense');
  const [recAccountId, setRecAccountId] = useState('');
  const [recCategoryId, setRecCategoryId] = useState('');
  const [recFreq, setRecFreq] = useState<RecurringFrequency>('monthly');
  const [recNextDueOn, setRecNextDueOn] = useState(() => getLocalToday());

  // Goals state
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalDueOn, setGoalDueOn] = useState('');
  const [goalContributionInputs, setGoalContributionInputs] = useState<Record<string, string>>({});
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [editGoalName, setEditGoalName] = useState('');
  const [editGoalTarget, setEditGoalTarget] = useState('');
  const [editGoalDueOn, setEditGoalDueOn] = useState('');

  // CSV Import / Export state
  const [csvText, setCsvText] = useState('');
  const [csvPreset, setCsvPreset] = useState<
    'tallyo' | 'hdfc' | 'icici' | 'sbi' | 'upi' | 'custom'
  >('tallyo');
  const [csvAccountId, setCsvAccountId] = useState('');
  const [customDateCol, setCustomDateCol] = useState('Date');
  const [customDateFmt, setCustomDateFmt] = useState<CsvColumnMapping['dateFormat']>('YYYY-MM-DD');
  const [customAmountCol, setCustomAmountCol] = useState('Amount');
  const [customDebitCol, setCustomDebitCol] = useState('');
  const [customCreditCol, setCustomCreditCol] = useState('');
  const [customMerchantCol, setCustomMerchantCol] = useState('Merchant');

  // AI Insights / Chat state
  const [summaryText, setSummaryText] = useState('');
  const [chatQuestion, setChatQuestion] = useState('');
  const [chatAnswer, setChatAnswer] = useState('');

  // Settings / Sync / Backup / OTA state
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!statusMessage) return;
    const timeoutId = setTimeout(() => setStatusMessage(null), 7000);
    return () => clearTimeout(timeoutId);
  }, [statusMessage]);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupPayload, setBackupPayload] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [updateNote, setUpdateNote] = useState('');

  const allAccounts = accountsQuery.data ?? [];
  const accounts = activeAccountsQuery.data ?? [];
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
  const rawAnomalies = dashboardQuery.data?.anomalies ?? {
    duplicates: [],
    unusualAmounts: [],
    subscriptions: [],
  };
  const visibleAnomalies = filterDismissedAnomalies(rawAnomalies, dismissedAnomalyKeys);
  const activeAlertCount =
    visibleAnomalies.duplicates.length + visibleAnomalies.unusualAmounts.length;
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
    if (!hasShareIntent || !shareIntent || !settingsQuery.isSuccess) return;
    let cancelled = false;
    void (async () => {
      try {
        const incoming = shareIntent.files?.[0];
        if (incoming?.mimeType.startsWith('image/') && bridge.ai.ocrReceipt) {
          const response = await fetch(incoming.path);
          const imageBuffer = await response.arrayBuffer();
          const bytes = new Uint8Array(imageBuffer);
          let binary = '';
          for (const byte of bytes) binary += String.fromCharCode(byte);
          const imageBase64 = btoa(binary);
          const draft = await bridge.ai.ocrReceipt(imageBase64);
          if (!cancelled && draft.amountMinor) {
            const existing = parseReviewInboxJson(settingsQuery.data?.review_inbox_items);
            const next = enqueueInboxItems(existing, [
              {
                id: `share-receipt-${Date.now().toString(36)}`,
                source: 'receipt',
                createdAt: Date.now(),
                type: 'expense',
                amountMinor: Math.abs(draft.amountMinor),
                merchant: draft.merchant ?? incoming.fileName ?? 'Receipt',
                occurredOn: draft.occurredOn,
                accountId: rememberedAccountId || null,
                categoryId: null,
                accountHint: null,
                note: draft.rawText.slice(0, 500),
                confidence: 0.85,
                receiptImageBase64: imageBase64,
              },
            ]);
            await bridge.settings.set('review_inbox_items', serializeReviewInboxJson(next));
            await qc.invalidateQueries({ queryKey: ['settings'] });
            setActiveTab('inbox');
            setStatusMessage('Shared receipt added to Inbox for review.');
          }
        } else if (incoming?.mimeType === 'application/pdf') {
          if (!cancelled) {
            setStatusMessage(
              'PDF received. PDF text extraction is not available yet; use CSV or a receipt image.',
            );
          }
        } else if (shareIntent.text?.trim()) {
          const parsed = bridge.ai.parseSmsAlert
            ? await bridge.ai.parseSmsAlert(shareIntent.text)
            : null;
          if (!cancelled && parsed) {
            const existing = parseReviewInboxJson(settingsQuery.data?.review_inbox_items);
            const next = enqueueInboxItems(existing, [
              {
                id: `share-text-${Date.now().toString(36)}`,
                source: 'share',
                createdAt: Date.now(),
                type: parsed.type,
                amountMinor: parsed.amountMinor,
                merchant: parsed.merchant,
                occurredOn: parsed.occurredOn,
                accountId: rememberedAccountId || null,
                categoryId: null,
                accountHint: parsed.accountHint,
                note: null,
                confidence: parsed.confidence,
              },
            ]);
            await bridge.settings.set('review_inbox_items', serializeReviewInboxJson(next));
            await qc.invalidateQueries({ queryKey: ['settings'] });
            setActiveTab('inbox');
            setStatusMessage('Shared transaction text added to Inbox for review.');
          }
        }
      } catch (error) {
        reportError(error);
      } finally {
        if (!cancelled) resetShareIntent();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    hasShareIntent,
    shareIntent,
    resetShareIntent,
    settingsQuery.data,
    settingsQuery.isSuccess,
    bridge,
    qc,
  ]);

  useEffect(() => {
    const storedIds = settingsQuery.data?.local_notification_ids;
    if (!settingsQuery.data || settingsQuery.data.local_notifications_enabled !== 'true') return;
    for (const id of (storedIds ?? '').split(',')) {
      if (id) notifiedAlertIds.current.add(id);
    }
    void Notifications.getPermissionsAsync().then(async (permission) => {
      if (!permission.granted) return;
      const currentBillIds = new Set(
        (recurringQuery.data ?? [])
          .filter((rule) => !rule.deletedAt && rule.nextDueOn >= getLocalToday())
          .map((rule) => `alert-bill-${rule.id}-${rule.nextDueOn}`),
      );
      void Notifications.getAllScheduledNotificationsAsync().then(async (scheduled) => {
        for (const notification of scheduled) {
          if (
            notification.identifier.startsWith('tallyo-bill-') &&
            !currentBillIds.has(notification.identifier.slice('tallyo-bill-'.length))
          ) {
            await Notifications.cancelScheduledNotificationAsync(notification.identifier);
          }
        }
        for (const rule of recurringQuery.data ?? []) {
          if (rule.deletedAt || rule.nextDueOn < getLocalToday()) continue;
          const alertId = `alert-bill-${rule.id}-${rule.nextDueOn}`;
          const identifier = `tallyo-bill-${alertId}`;
          if (scheduled.some((notification) => notification.identifier === identifier)) continue;
          const dueAt = new Date(`${rule.nextDueOn}T09:00:00`);
          if (dueAt.getTime() <= Date.now()) continue;
          await Notifications.scheduleNotificationAsync({
            identifier,
            content: { title: 'Tallyo reminder', body: 'A recurring item is due today.' },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: dueAt },
          });
        }
      });
      const freshAlerts = localAlerts
        .filter((alert) => alert.kind !== 'upcoming_bill')
        .filter((alert) => !notifiedAlertIds.current.has(alert.id))
        .slice(0, 4);
      for (const alert of freshAlerts) {
        notifiedAlertIds.current.add(alert.id);
        const body =
          alert.kind === 'budget_warning'
            ? 'A budget is nearing its limit.'
            : alert.kind === 'stale_backup'
              ? 'Your encrypted backup needs attention.'
              : alert.kind === 'sync_stuck'
                ? 'Some changes are waiting to sync.'
                : 'Review recent activity in the app.';
        await Notifications.scheduleNotificationAsync({
          identifier: alert.id,
          content: { title: 'Tallyo reminder', body },
          trigger: null,
        });
      }
      if (freshAlerts.length > 0) {
        await bridge.settings.set(
          'local_notification_ids',
          [...notifiedAlertIds.current].slice(-200).join(','),
        );
      }
    });
  }, [bridge.settings, localAlerts, settingsQuery.data]);

  useEffect(() => {
    if (!hasCheckedInitialLock && settingsQuery.isSuccess) {
      setHasCheckedInitialLock(true);
      if (lockConfig.enabled) {
        setAppLocked(true);
      }
    }
  }, [hasCheckedInitialLock, settingsQuery.isSuccess, lockConfig.enabled]);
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
    !editingTx && txType !== 'transfer' && merchantInput.trim().length >= 1
      ? filterAutocompleteSuggestions(merchantAutocompleteIndex, merchantInput, 5)
      : [];
  const noteSuggestions =
    !editingTx && txNote.trim().length >= 1
      ? filterAutocompleteSuggestions(noteAutocompleteIndex, txNote, 4)
      : [];

  const defaultAccountId = txAccountId || rememberedAccountId || accounts[0]?.id || '';
  const defaultToAccountId =
    txToAccountId || accounts.find((a) => a.id !== defaultAccountId)?.id || '';
  const effectiveModalKind = txType === 'income' ? 'income' : 'expense';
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
  const modalCategories = [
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
  const defaultCategoryId = txCategoryId || modalCategories[0]?.id || categories[0]?.id || '';

  useEffect(() => {
    if (!quickAddOpen || editingTx || txType === 'transfer' || categoryTouched) {
      return;
    }
    const merchant = merchantInput.trim();
    if (merchant.length < 2) {
      setSuggestedCategoryHint(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      let signedMinor = txType === 'income' ? 10000 : -10000;
      if (amountInput.trim()) {
        try {
          const abs = Math.abs(parseMoneyExpression(amountInput));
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
    merchantInput,
    amountInput,
    categoryTouched,
    categories,
    effectiveModalKind,
    bridge.ai,
  ]);

  const effectiveBudgetCatId = budgetCatId || expenseCategories[0]?.id || '';
  const effectiveRecAccountId = recAccountId || accounts[0]?.id || '';
  const recCategories = categories.filter((c) => c.kind === recType);
  const effectiveRecCategoryId = recCategoryId || recCategories[0]?.id || '';
  const effectiveCsvAccountId = csvAccountId || accounts[0]?.id || '';

  function reportError(err: unknown) {
    const safeMsg = sanitizeErrorForReporting(err).message;
    if (safeMsg.startsWith('Failed query:')) {
      console.warn('Database operation failed:', safeMsg);
      setStatusMessage(
        'A local database write failed while saving a synced record. Please tap Sync Now or check Diagnostics.',
      );
      return;
    }
    setStatusMessage(safeMsg);
  }

  function openAddModal() {
    setEditingTx(null);
    setNlPhrase('');
    setReceiptText('');
    setReceiptInputOpen(false);
    setTxType('expense');
    setAmountInput('');
    setMerchantInput('');
    setOccurredOnInput(getLocalToday());
    setTxAccountId(rememberedAccountId);
    setTxToAccountId(accounts.find((a) => a.id !== rememberedAccountId)?.id ?? '');
    setTxCategoryId('');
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
    setNlPhrase('');
    setReceiptText('');
    setReceiptInputOpen(false);
    setTxType(tx.amountMinor < 0 ? 'expense' : 'income');
    setAmountInput(String(Math.abs(tx.amountMinor) / 100));
    setMerchantInput(tx.merchant ?? '');
    setOccurredOnInput(tx.occurredOn);
    setTxAccountId(tx.accountId);
    setTxToAccountId('');
    setTxCategoryId(tx.categoryId ?? '');
    setTxNote(tx.note ?? '');
    setCategoryTouched(true);
    setSuggestedCategoryHint(null);
    setInlineSubCatOpen(false);
    setInlineSubCatName('');
    setInlineSubCatParentId('');
    setQuickAddOpen(true);
  }

  async function handleQuickParse() {
    if (!nlPhrase.trim()) return;
    try {
      const draft = await bridge.ai.parseNaturalLanguage(nlPhrase);
      if (draft.type === 'transfer') {
        setTxType('transfer');
      } else if (draft.amountMinor !== null) {
        setTxType(draft.amountMinor < 0 ? 'expense' : 'income');
      }
      if (draft.amountMinor !== null) {
        setAmountInput(String(Math.abs(draft.amountMinor) / 100));
      }
      if (draft.occurredOn) {
        setOccurredOnInput(draft.occurredOn);
      }
      if (draft.merchant) {
        setMerchantInput(draft.merchant);
      }
      if (draft.categoryName) {
        const matched = categories.find(
          (c) => c.name.toLowerCase() === draft.categoryName?.toLowerCase(),
        );
        if (matched) {
          setTxCategoryId(matched.id);
          setCategoryTouched(true);
          setSuggestedCategoryHint(null);
        }
      }
    } catch (err) {
      reportError(err);
    }
  }

  async function handleParseReceipt() {
    if (!receiptText.trim() || !bridge.ai.parseReceiptText) return;
    try {
      const draft = await bridge.ai.parseReceiptText(receiptText);
      setTxType('expense');
      if (draft.amountMinor !== null) {
        setAmountInput(String(Math.abs(draft.amountMinor) / 100));
      }
      if (draft.occurredOn) {
        setOccurredOnInput(draft.occurredOn);
      }
      if (draft.merchant) {
        setMerchantInput(draft.merchant);
        const catRes = await bridge.ai.suggestCategory(draft.merchant, draft.amountMinor ?? -10000);
        if (catRes.categoryId) {
          setTxCategoryId(catRes.categoryId);
          setCategoryTouched(true);
          setSuggestedCategoryHint(null);
        }
      }
      setStatusMessage('Receipt text parsed into draft. Review and confirm.');
    } catch (err) {
      reportError(err);
    }
  }

  async function handleSuggestCategory() {
    if (!merchantInput.trim()) return;
    try {
      const absMinor = amountInput.trim() ? Math.abs(parseMoneyExpression(amountInput)) : 10000;
      const signedMinor = txType === 'income' ? absMinor : -absMinor;
      const res = await bridge.ai.suggestCategory(merchantInput, signedMinor);
      if (res.categoryId) {
        setTxCategoryId(res.categoryId);
        setCategoryTouched(true);
        setSuggestedCategoryHint(`Auto: ${res.categoryName} (${res.source})`);
        setStatusMessage(`Suggested category: ${res.categoryName} (${res.source})`);
      }
    } catch (err) {
      reportError(err);
    }
  }

  function applyQuickTemplate(tpl: QuickTemplate) {
    setTxType(tpl.type);
    setAmountInput(String(tpl.amountMinor / 100));
    setMerchantInput(tpl.merchant ?? '');
    setTxNote(tpl.note ?? '');
    setOccurredOnInput(getLocalToday());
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
    setMerchantInput(suggestion.value);
    setTxType(suggestion.lastType);
    if (!amountInput.trim()) {
      setAmountInput(String(suggestion.lastAmountMinor / 100));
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
      if (!merchantInput.trim() && suggestion.lastMerchant) {
        setMerchantInput(suggestion.lastMerchant);
      }
      if (!amountInput.trim()) {
        setAmountInput(String(suggestion.lastAmountMinor / 100));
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
        setStatusMessage('No recent non-transfer transaction to repeat.');
        return;
      }
      setTxType(draft.type);
      setAmountInput(String(draft.amountMinor / 100));
      setMerchantInput(draft.merchant);
      setTxNote(draft.note);
      setOccurredOnInput(getLocalToday());
      if (draft.accountId && accounts.some((a) => a.id === draft.accountId)) {
        setTxAccountId(draft.accountId);
      }
      if (draft.categoryId) {
        setTxCategoryId(draft.categoryId);
        setCategoryTouched(true);
      }
      setSuggestedCategoryHint(null);
      setStatusMessage('Filled from your latest transaction.');
    } catch (err) {
      reportError(err);
    }
  }

  async function handlePinTemplate() {
    if (txType === 'transfer' || !amountInput.trim()) return;
    try {
      const absMinor = Math.abs(parseMoneyExpression(amountInput));
      if (absMinor <= 0) {
        setStatusMessage('Enter a positive amount to pin a template.');
        return;
      }
      const cat = categories.find((c) => c.id === defaultCategoryId);
      const baseName =
        merchantInput.trim() || cat?.name || (txType === 'income' ? 'Income' : 'Spend');
      const priceTag = formatMoney(absMinor);
      const maxBaseLen = Math.max(1, 38 - priceTag.length);
      const label = `${baseName.slice(0, maxBaseLen)} ${priceTag}`.trim();
      const next = upsertQuickTemplate(quickTemplates, {
        id: `tpl-${Date.now().toString(36)}`,
        label,
        type: txType,
        amountMinor: absMinor,
        merchant: merchantInput.trim() || null,
        categoryName: cat?.name ?? null,
        categoryId: cat?.id ?? null,
        accountId: defaultAccountId || null,
        note: txNote.trim() || null,
      });
      await bridge.settings.set('quick_add_templates', serializeQuickTemplatesJson(next));
      await qc.invalidateQueries({ queryKey: ['settings'] });
      setStatusMessage(`Pinned template "${label}".`);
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

  function triggerHaptic() {
    if (Platform.OS !== 'web') {
      Vibration.vibrate(12);
    }
  }

  async function handlePullSync() {
    setIsRefreshing(true);
    triggerHaptic();
    try {
      if (authStateQuery.data?.signedIn) {
        const res = await bridge.sync.syncNow();
        setStatusMessage(`Synced: ${res.pushed} pushed, ${res.pulled} pulled.`);
      }
      await qc.invalidateQueries();
    } catch (err) {
      reportError(err);
    } finally {
      setIsRefreshing(false);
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
      setStatusMessage(`Saved view "${view.name}".`);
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
      triggerHaptic();
      await qc.invalidateQueries();
      setStatusMessage('Loaded synthetic demo data.');
    } catch (err) {
      reportError(err);
    }
  }

  async function handleQuickSave() {
    if (!amountInput.trim()) return;
    try {
      const absMinor = Math.abs(parseMoneyExpression(amountInput));
      if (absMinor <= 0) {
        setStatusMessage('Enter an amount greater than zero.');
        return;
      }

      if (txType === 'transfer' && !editingTx) {
        if (!defaultAccountId || !defaultToAccountId || defaultAccountId === defaultToAccountId) {
          setStatusMessage('Select two different accounts for a transfer.');
          return;
        }
        await bridge.transactions.createTransfer({
          fromAccountId: defaultAccountId,
          toAccountId: defaultToAccountId,
          amountMinor: absMinor,
          occurredOn: occurredOnInput || getLocalToday(),
          note: txNote.trim() || null,
        });
        await bridge.settings.set('last_used_account_id', defaultAccountId);
        await qc.invalidateQueries();
        setQuickAddOpen(false);
        setStatusMessage('Transfer saved offline.');
        return;
      }

      let accountId = defaultAccountId;
      if (!accountId) {
        const fallbackAcc = await createAccount.mutateAsync({
          name: 'Cash',
          type: 'cash',
          openingBalanceMinor: 0,
        });
        accountId = fallbackAcc.id;
      }

      const signedMinor = txType === 'expense' ? -absMinor : absMinor;

      const targetDate = occurredOnInput || getLocalToday();
      if (isDateInLockedMonth(targetDate, lockedMonths)) {
        setStatusMessage(`Month ${targetDate.slice(0, 7)} is locked in Month Close.`);
        return;
      }

      if (editingTx) {
        await updateTx.mutateAsync({
          id: editingTx.id,
          patch: {
            accountId,
            categoryId: defaultCategoryId || null,
            amountMinor: signedMinor,
            occurredOn: occurredOnInput || getLocalToday(),
            merchant: merchantInput.trim() || null,
            note: txNote.trim() || null,
          },
        });
        await bridge.settings.set('last_used_account_id', accountId);
        await qc.invalidateQueries({ queryKey: ['settings'] });
        setQuickAddOpen(false);
        setEditingTx(null);
        setStatusMessage('Transaction updated.');
        return;
      }

      let resolvedCatId: string | null = txCategoryId || null;
      if (!resolvedCatId) {
        const catRes =
          txType === 'expense' && merchantInput.trim()
            ? await bridge.ai.suggestCategory(merchantInput.trim(), signedMinor)
            : null;
        resolvedCatId =
          catRes?.categoryId ?? categories.find((c) => c.kind === effectiveModalKind)?.id ?? null;
      }

      await createTx.mutateAsync({
        accountId,
        categoryId: resolvedCatId,
        amountMinor: signedMinor,
        occurredOn: occurredOnInput || getLocalToday(),
        merchant: merchantInput.trim() || null,
        note: txNote.trim() || null,
      });
      await bridge.settings.set('last_used_account_id', accountId);
      await qc.invalidateQueries({ queryKey: ['settings'] });
      triggerHaptic();
      setNlPhrase('');
      setReceiptText('');
      setAmountInput('');
      setMerchantInput('');
      setTxNote('');
      setTxCategoryId('');
      setCategoryTouched(false);
      setSuggestedCategoryHint(null);
      setOccurredOnInput(getLocalToday());
      setQuickAddOpen(false);
      setStatusMessage('Transaction saved offline.');
    } catch (err) {
      reportError(err);
    }
  }

  async function handleExportCsv() {
    try {
      const csv = await bridge.transactions.exportCsv();
      setCsvText(csv);
      setStatusMessage('Exported CSV into import/export box.');
    } catch (err) {
      reportError(err);
    }
  }

  async function handleImportCsv() {
    if (!csvText.trim()) return;
    let targetAccountId = effectiveCsvAccountId;
    try {
      if (!targetAccountId) {
        const fallbackAcc = await createAccount.mutateAsync({
          name: 'Cash',
          type: 'cash',
          openingBalanceMinor: 0,
        });
        targetAccountId = fallbackAcc.id;
      }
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
              targetAccountId,
            )
          : await bridge.transactions.importCsv(csvText, csvPreset, targetAccountId);
      if (res.insertedIds.length > 0) {
        const nextBatches = prependImportBatch(importBatches, {
          batchId: `imp-${Date.now().toString(36)}`,
          presetName: csvPreset,
          accountName: accountNameById.get(targetAccountId) ?? targetAccountId,
          createdAt: Date.now(),
          insertedIds: res.insertedIds,
          duplicatesCount: res.duplicatesCount,
        });
        await bridge.settings.set('import_batches', serializeImportBatchesJson(nextBatches));
      }
      setCsvPreview(null);
      await qc.invalidateQueries();
      setStatusMessage(
        `Imported ${res.insertedCount} transactions (${res.duplicatesCount} duplicates skipped).`,
      );
    } catch (err) {
      reportError(err);
    }
  }

  async function handlePreviewCsv() {
    if (!csvText.trim()) return;
    const targetAccountId = effectiveCsvAccountId || accounts[0]?.id || 'preview';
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
              targetAccountId,
            )
          : await bridge.transactions.previewCsv(csvText, csvPreset, targetAccountId);
      setCsvPreview(preview);
    } catch (err) {
      reportError(err);
    }
  }

  function renderCsvCard() {
    return (
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border, marginTop: 8 },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={{ color: palette.text, fontWeight: '700', fontSize: 15 * fontScale }}>
            CSV Import & Export
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={handleExportCsv}
            style={[
              styles.chip,
              { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
            ]}
          >
            <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 * fontScale }}>
              Export CSV
            </Text>
          </Pressable>
        </View>
        <Text style={{ color: palette.textMuted, fontSize: 12 * fontScale, marginTop: 6 }}>
          Preset
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
          {CSV_PRESET_OPTIONS.map((preset) => (
            <Chip
              key={preset}
              label={preset.toUpperCase()}
              selected={csvPreset === preset}
              onPress={() => setCsvPreset(preset)}
              palette={palette}
              fontScale={fontScale}
              accessibilityLabel={`CSV preset ${preset}`}
            />
          ))}
        </ScrollView>
        {accounts.length > 0 ? (
          <>
            <Text style={{ color: palette.textMuted, fontSize: 12 * fontScale }}>
              Import Target Account
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
              {accounts.map((a) => (
                <Chip
                  key={a.id}
                  label={a.name}
                  selected={effectiveCsvAccountId === a.id}
                  onPress={() => setCsvAccountId(a.id)}
                  palette={palette}
                  fontScale={fontScale}
                />
              ))}
            </ScrollView>
          </>
        ) : null}
        {csvPreset === 'custom' ? (
          <View style={styles.sectionGap}>
            <TextInput
              placeholder="Date column (e.g. Date)"
              placeholderTextColor={palette.textMuted}
              value={customDateCol}
              onChangeText={setCustomDateCol}
              style={[styles.input, { borderColor: palette.border, color: palette.text }]}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
              {DATE_FORMAT_OPTIONS.map((fmt) => (
                <Chip
                  key={fmt}
                  label={fmt}
                  selected={customDateFmt === fmt}
                  onPress={() => setCustomDateFmt(fmt)}
                  palette={palette}
                  fontScale={fontScale}
                />
              ))}
            </ScrollView>
            <TextInput
              placeholder="Merchant column"
              placeholderTextColor={palette.textMuted}
              value={customMerchantCol}
              onChangeText={setCustomMerchantCol}
              style={[styles.input, { borderColor: palette.border, color: palette.text }]}
            />
            <TextInput
              placeholder="Amount column (or leave blank)"
              placeholderTextColor={palette.textMuted}
              value={customAmountCol}
              onChangeText={setCustomAmountCol}
              style={[styles.input, { borderColor: palette.border, color: palette.text }]}
            />
            <View style={styles.inlineRow}>
              <TextInput
                placeholder="Debit column"
                placeholderTextColor={palette.textMuted}
                value={customDebitCol}
                onChangeText={setCustomDebitCol}
                style={[
                  styles.input,
                  styles.flex1,
                  { borderColor: palette.border, color: palette.text },
                ]}
              />
              <TextInput
                placeholder="Credit column"
                placeholderTextColor={palette.textMuted}
                value={customCreditCol}
                onChangeText={setCustomCreditCol}
                style={[
                  styles.input,
                  styles.flex1,
                  { borderColor: palette.border, color: palette.text },
                ]}
              />
            </View>
          </View>
        ) : null}
        <TextInput
          multiline
          numberOfLines={4}
          accessibilityLabel="CSV content"
          placeholder="Paste CSV content here..."
          placeholderTextColor={palette.textMuted}
          value={csvText}
          onChangeText={setCsvText}
          style={[
            styles.input,
            styles.multilineInput,
            { borderColor: palette.border, color: palette.text },
          ]}
        />
        <View style={styles.inlineRow}>
          <Pressable
            accessibilityRole="button"
            onPress={handlePreviewCsv}
            style={[
              styles.tabPill,
              styles.flex1,
              {
                backgroundColor: palette.surfaceMuted,
                borderColor: palette.border,
                borderWidth: 1,
                marginRight: 0,
              },
            ]}
          >
            <Text style={{ color: palette.primary, textAlign: 'center', fontWeight: '700' }}>
              Preview Import
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={handleImportCsv}
            style={[styles.primaryBtn, styles.flex1, { backgroundColor: palette.primary }]}
          >
            <Text style={{ color: palette.primaryText, textAlign: 'center', fontWeight: '700' }}>
              Import CSV
            </Text>
          </Pressable>
        </View>

        {csvPreview ? (
          <View
            style={[
              styles.card,
              {
                padding: 10,
                backgroundColor: palette.surfaceMuted,
                borderColor: palette.border,
                marginTop: 4,
              },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={{ color: palette.text, fontWeight: '700', fontSize: 12 }}>
                Preview: {csvPreview.totalRows} rows · {csvPreview.newCount} new ·{' '}
                {csvPreview.duplicatesCount} dupes
              </Text>
              <Pressable accessibilityRole="button" onPress={() => setCsvPreview(null)}>
                <Text style={{ color: palette.textMuted, fontSize: 11 }}>Hide</Text>
              </Pressable>
            </View>
            {csvPreview.sampleRows.map((row, idx) => (
              <View key={idx} style={[styles.rowBetween, { marginTop: 4 }]}>
                <Text style={{ color: palette.textMuted, fontSize: 11 }}>
                  {row.occurredOn} · {row.merchant ?? '—'} {row.isDuplicate ? '(Dupe)' : '(New)'}
                </Text>
                <Text style={{ color: palette.text, fontSize: 11 }}>
                  {formatMoney(row.amountMinor)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {importBatches.length > 0 ? (
          <View style={{ marginTop: 8 }}>
            <Text style={{ color: palette.text, fontWeight: '700', fontSize: 12, marginBottom: 4 }}>
              Recent Import Batches
            </Text>
            {importBatches.map((batch) => (
              <View
                key={batch.batchId}
                style={[
                  styles.rowBetween,
                  {
                    paddingVertical: 6,
                    borderBottomWidth: 1,
                    borderBottomColor: palette.border,
                  },
                ]}
              >
                <Text style={{ color: palette.textMuted, fontSize: 11, flex: 1 }}>
                  {batch.presetName.toUpperCase()} ({batch.accountName}) ·{' '}
                  {batch.insertedIds.length} added
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    try {
                      const del = await bridge.transactions.bulkSoftDelete(batch.insertedIds);
                      const nextBatches = removeImportBatch(importBatches, batch.batchId);
                      await bridge.settings.set(
                        'import_batches',
                        serializeImportBatchesJson(nextBatches),
                      );
                      await qc.invalidateQueries();
                      setStatusMessage(`Undid import (${del.deletedCount} moved to Trash).`);
                    } catch (err) {
                      reportError(err);
                    }
                  }}
                >
                  <Text style={{ color: palette.expense, fontWeight: '700', fontSize: 12 }}>
                    Undo Import
                  </Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    );
  }

  const syncSnap = syncStatusQuery.data;
  const syncLabel = !syncSnap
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
      <SafeAreaView
        edges={['top', 'bottom', 'left', 'right']}
        style={[styles.container, { backgroundColor: palette.bg }]}
      >
        <StatusBar barStyle={effectiveThemeName === 'latte' ? 'dark-content' : 'light-content'} />
        <View style={styles.loading}>
          <Text style={{ color: palette.text }}>Loading Tallyo…</Text>
        </View>
      </SafeAreaView>
    );
  }
  if (accessRequired) {
    return (
      <MobileAccessGate
        bridge={bridge}
        onComplete={() => {
          setAccessRequired(false);
          void qc.invalidateQueries({ queryKey: ['settings'] });
          void qc.invalidateQueries({ queryKey: ['auth-state'] });
        }}
      />
    );
  }

  const primaryTab = toPrimaryTab(activeTab);
  const txItems = txQuery.data?.items ?? [];

  async function dismissAnomalyKeys(keys: readonly string[], label: string) {
    try {
      let next = dismissedAnomalyKeys;
      for (const k of keys) next = addDismissedAnomalyKey(next, k);
      await bridge.settings.set('dismissed_anomaly_keys', serializeDismissedAnomaliesJson(next));
      await qc.invalidateQueries({ queryKey: ['settings'] });
      setStatusMessage(label);
    } catch (err) {
      reportError(err);
    }
  }

  async function restoreDismissedAnomalies() {
    try {
      await bridge.settings.set('dismissed_anomaly_keys', '[]');
      await qc.invalidateQueries({ queryKey: ['settings'] });
      setStatusMessage('Restored all dismissed alerts.');
    } catch (err) {
      reportError(err);
    }
  }

  const nextFontScale = (): FontScale => (fontScale === 1 ? 1.15 : fontScale === 1.15 ? 1.3 : 1);

  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={[styles.container, { backgroundColor: palette.bg }]}
    >
      <StatusBar barStyle={effectiveThemeName === 'latte' ? 'dark-content' : 'light-content'} />
      <View
        style={[styles.header, { borderBottomColor: palette.border, paddingTop: insets.top + 10 }]}
      >
        <View style={styles.flex1}>
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: palette.primary, fontSize: 22 * fontScale }]}
          >
            Tallyo
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 12 * fontScale }}>{syncLabel}</Text>
        </View>
        <View style={styles.actionLinks}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quick actions and gestures"
            onPress={() => setHelpModalOpen(true)}
            style={[
              styles.headerBtn,
              { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
            ]}
          >
            <Text style={{ color: palette.text, fontSize: 13 * fontScale, fontWeight: '700' }}>
              ?
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hideAmounts ? 'Show amounts' : 'Hide amounts'}
            onPress={() => setHideAmounts((prev) => !prev)}
            style={[
              styles.headerBtn,
              { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
            ]}
          >
            <Text style={{ color: palette.text, fontSize: 12 * fontScale, fontWeight: '600' }}>
              {hideAmounts ? 'Show ₹' : 'Hide ₹'}
            </Text>
          </Pressable>
          <Pressable
            testID="mobile-quick-add-btn"
            accessibilityRole="button"
            accessibilityLabel="Add transaction"
            onPress={openAddModal}
            style={[styles.headerAddBtn, { backgroundColor: palette.primary }]}
          >
            <Text
              style={{ color: palette.primaryText, fontWeight: '700', fontSize: 13 * fontScale }}
            >
              + Add
            </Text>
          </Pressable>
        </View>
      </View>

      {primaryTab !== 'dashboard' ? (
        <View
          style={[
            styles.subNavBar,
            { backgroundColor: palette.surface, borderBottomColor: palette.border },
          ]}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {primaryTab === 'transactions' ? (
              <>
                <Chip
                  label="Ledger"
                  selected={activeTab === 'transactions' && txSubView === 'ledger'}
                  onPress={() => {
                    setActiveTab('transactions');
                    setTxSubView('ledger');
                  }}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label={inboxItems.length > 0 ? `Inbox (${inboxItems.length})` : 'Inbox'}
                  selected={activeTab === 'inbox'}
                  onPress={() => setActiveTab('inbox')}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label="Breakdown"
                  selected={activeTab === 'canvas'}
                  onPress={() => setActiveTab('canvas')}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label={`Trash (${(trashQuery.data ?? []).length})`}
                  selected={activeTab === 'transactions' && txSubView === 'trash'}
                  onPress={() => {
                    setActiveTab('transactions');
                    setTxSubView('trash');
                  }}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label="History"
                  selected={activeTab === 'transactions' && txSubView === 'activity'}
                  onPress={() => {
                    setActiveTab('transactions');
                    setTxSubView('activity');
                  }}
                  palette={palette}
                  fontScale={fontScale}
                />
              </>
            ) : null}
            {primaryTab === 'budgets' ? (
              <>
                <Chip
                  label="Budgets"
                  selected={activeTab === 'budgets'}
                  onPress={() => setActiveTab('budgets')}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label="Goals"
                  selected={activeTab === 'goals'}
                  onPress={() => setActiveTab('goals')}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label="Forecast & Cashflow"
                  selected={
                    activeTab === 'forecast' || activeTab === 'cashflow' || activeTab === 'reports'
                  }
                  onPress={() => setActiveTab('forecast')}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label="Calendar"
                  selected={activeTab === 'calendar'}
                  onPress={() => setActiveTab('calendar')}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label="Housing"
                  selected={activeTab === 'housing'}
                  onPress={() => setActiveTab('housing')}
                  palette={palette}
                  fontScale={fontScale}
                />
              </>
            ) : null}
            {primaryTab === 'insights' ? (
              <>
                <Chip
                  label="Overview"
                  selected={activeTab === 'insights'}
                  onPress={() => setActiveTab('insights')}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label={activeAlertCount > 0 ? `Alerts (${activeAlertCount})` : 'Alerts'}
                  selected={activeTab === 'anomalies'}
                  onPress={() => setActiveTab('anomalies')}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label="Subscriptions"
                  selected={activeTab === 'subscriptions'}
                  onPress={() => setActiveTab('subscriptions')}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label="Ask Tallyo"
                  selected={activeTab === 'finance-chat'}
                  onPress={() => setActiveTab('finance-chat')}
                  palette={palette}
                  fontScale={fontScale}
                />
              </>
            ) : null}
            {primaryTab === 'settings' ? (
              <>
                <Chip
                  label="Preferences"
                  selected={activeTab === 'settings'}
                  onPress={() => setActiveTab('settings')}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label="Accounts"
                  selected={activeTab === 'accounts'}
                  onPress={() => setActiveTab('accounts')}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label="Categories"
                  selected={activeTab === 'categories'}
                  onPress={() => setActiveTab('categories')}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label="Sync & Backup"
                  selected={activeTab === 'sync-backup' || activeTab === 'import-export'}
                  onPress={() => setActiveTab('sync-backup')}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label="Vault"
                  selected={activeTab === 'vault'}
                  onPress={() => setActiveTab('vault')}
                  palette={palette}
                  fontScale={fontScale}
                />
              </>
            ) : null}
          </ScrollView>
        </View>
      ) : null}

      {statusMessage ? (
        <View
          style={[
            styles.card,
            styles.rowBetween,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              marginHorizontal: 12,
              marginTop: 10,
              marginBottom: 4,
              maxHeight: 120,
              alignItems: 'flex-start',
            },
          ]}
        >
          <ScrollView style={styles.flex1} nestedScrollEnabled>
            <Text style={{ color: palette.text, fontSize: 13 * fontScale }}>{statusMessage}</Text>
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            onPress={() => setStatusMessage(null)}
            style={{ paddingVertical: 4, paddingLeft: 10 }}
          >
            <Text style={{ color: palette.primary, fontWeight: '600' }}>Dismiss</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.body}>
        {activeTab === 'dashboard' && (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={handlePullSync} />}
          >
            <MonthSwitcher
              month={selectedMonth}
              onChange={setSelectedMonth}
              palette={palette}
              fontScale={fontScale}
            />
            {!onboardingDismissed && !onboardingChecklist.allComplete ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.primary },
                ]}
              >
                <View style={[styles.rowBetween, { marginBottom: 6 }]}>
                  <Text style={{ color: palette.text, fontWeight: '700', fontSize: 13 }}>
                    Getting Started ({onboardingChecklist.completedCount}/
                    {onboardingChecklist.totalCount})
                  </Text>
                  <View style={styles.actionLinks}>
                    <Pressable accessibilityRole="button" onPress={handleLoadDemoData}>
                      <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '700' }}>
                        Load Demo
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={async () => {
                        await bridge.settings.set('dismiss_onboarding_checklist', 'true');
                        await qc.invalidateQueries({ queryKey: ['settings'] });
                      }}
                    >
                      <Text style={{ color: palette.textMuted, fontSize: 12 }}>Dismiss</Text>
                    </Pressable>
                  </View>
                </View>
                {onboardingChecklist.items.map((item) => (
                  <Text
                    key={item.id}
                    style={{
                      color: item.done ? palette.income : palette.textMuted,
                      fontSize: 12,
                      marginBottom: 2,
                    }}
                  >
                    {item.done ? '✓' : '○'} {item.label}
                  </Text>
                ))}
              </View>
            ) : null}
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={{ color: palette.textMuted, fontSize: 12 * fontScale }}>
                Safe to Spend Today
              </Text>
              <Text style={{ color: palette.primary, fontSize: 26 * fontScale, fontWeight: '700' }}>
                {formatMoney(dashboardQuery.data?.forecast.safeToSpendTodayMinor ?? 0)}
              </Text>
              <View style={[styles.rowBetween, { marginTop: 8 }]}>
                <Text style={{ color: palette.income, fontSize: 13 * fontScale }}>
                  Income: {formatMoney(dashboardQuery.data?.totals.incomeMinor ?? 0)}
                </Text>
                <Text style={{ color: palette.expense, fontSize: 13 * fontScale }}>
                  Spend: {formatMoney(dashboardQuery.data?.totals.expenseMinor ?? 0)}
                </Text>
              </View>
              <Text style={{ color: palette.textMuted, marginTop: 6, fontSize: 12 * fontScale }}>
                Projected Month-End:{' '}
                {formatMoney(dashboardQuery.data?.forecast.projectedRangeMinor.low ?? 0)} –{' '}
                {formatMoney(dashboardQuery.data?.forecast.projectedRangeMinor.high ?? 0)}
              </Text>
            </View>

            <Text
              style={{
                color: palette.text,
                fontWeight: '700',
                fontSize: 15 * fontScale,
                marginBottom: 8,
              }}
            >
              Accounts
            </Text>
            {accounts.length === 0 ? (
              <Text style={{ color: palette.textMuted, marginBottom: 12 }}>
                No accounts yet. Create one in Accounts or use + Add.
              </Text>
            ) : (
              accounts.map((a) => (
                <View
                  key={a.id}
                  style={[
                    styles.rowCard,
                    { backgroundColor: palette.surface, borderColor: palette.border },
                  ]}
                >
                  <View>
                    <Text style={{ color: palette.text, fontWeight: '600' }}>{a.name}</Text>
                    <Text style={{ color: palette.textMuted, fontSize: 11 }}>{a.type}</Text>
                  </View>
                  <Text style={{ color: palette.text, fontWeight: '700' }}>
                    {formatMoney(a.balanceMinor, { currency: a.currency })}
                  </Text>
                </View>
              ))
            )}

            {(dashboardQuery.data?.breakdown ?? []).length > 0 ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.border, marginTop: 8 },
                ]}
              >
                <Text
                  style={{
                    color: palette.text,
                    fontWeight: '700',
                    marginBottom: 8,
                    fontSize: 15 * fontScale,
                  }}
                >
                  Top Spending Categories
                </Text>
                {(dashboardQuery.data?.breakdown ?? []).slice(0, 6).map((item) => (
                  <View key={item.categoryName} style={[styles.rowBetween, { marginBottom: 4 }]}>
                    <Text style={{ color: palette.text }}>{item.categoryName}</Text>
                    <Text style={{ color: palette.text, fontWeight: '600' }}>
                      {formatMoney(item.totalMinor)}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {(dashboardQuery.data?.trends ?? []).length > 0 ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <Text
                  style={{
                    color: palette.text,
                    fontWeight: '700',
                    marginBottom: 8,
                    fontSize: 15 * fontScale,
                  }}
                >
                  6-Month Trend
                </Text>
                {(dashboardQuery.data?.trends ?? []).map((pt) => (
                  <View key={pt.month} style={[styles.rowBetween, { marginBottom: 4 }]}>
                    <Text style={{ color: palette.textMuted }}>{pt.month}</Text>
                    <Text style={{ color: palette.income, fontSize: 12 }}>
                      +{formatMoney(pt.incomeMinor)}
                    </Text>
                    <Text style={{ color: palette.expense, fontSize: 12 }}>
                      -{formatMoney(pt.expenseMinor)}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {localAlerts.length > 0 ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.warning },
                ]}
              >
                <Text style={{ color: palette.warning, fontWeight: '700', marginBottom: 4 }}>
                  Local Reminders ({localAlerts.length})
                </Text>
                {localAlerts.slice(0, 3).map((al) => (
                  <Text key={al.id} style={{ color: palette.text, fontSize: 12, marginBottom: 2 }}>
                    • {al.title}: {al.detail}
                  </Text>
                ))}
              </View>
            ) : null}

            {activeAlertCount > 0 || visibleAnomalies.subscriptions.length > 0 ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.warning },
                ]}
              >
                <View style={styles.rowBetween}>
                  <View style={styles.flex1}>
                    <Text style={{ color: palette.warning, fontWeight: '700', marginBottom: 4 }}>
                      Needs Attention &amp; Subscriptions
                    </Text>
                    <Text style={{ color: palette.text, fontSize: 13 * fontScale }}>
                      Duplicates: {visibleAnomalies.duplicates.length} · Unusual:{' '}
                      {visibleAnomalies.unusualAmounts.length} · Subscriptions:{' '}
                      {visibleAnomalies.subscriptions.length}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Review alerts"
                    onPress={() => setActiveTab('anomalies')}
                    style={[
                      styles.touchChipBtn,
                      { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                    ]}
                  >
                    <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>
                      Review
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </ScrollView>
        )}

        {activeTab === 'inbox' && (
          <MobileInboxTab
            today={getLocalToday()}
            items={inboxItems}
            categories={categories}
            lockedMonths={lockedMonths}
            defaultAccountId={defaultAccountId}
            recurringRules={recurringQuery.data ?? []}
            palette={palette}
            onStatus={setStatusMessage}
            onError={reportError}
          />
        )}

        {activeTab === 'canvas' && (
          <MobileCanvasView
            activeMonth={selectedMonth}
            themeName={effectiveThemeName}
            fontScale={fontScale}
            hideAmounts={hideAmounts}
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
                setStatusMessage('Budget target saved.');
              } catch (err) {
                reportError(err);
              }
            }}
          />
        )}

        {activeTab === 'transactions' && (
          <View style={styles.flex1}>
            {txSubView === 'trash' ? (
              <ScrollView contentContainerStyle={styles.scrollContent}>
                {(trashQuery.data ?? []).length === 0 ? (
                  <Text style={{ color: palette.textMuted, textAlign: 'center', marginTop: 20 }}>
                    Trash is empty.
                  </Text>
                ) : (
                  (trashQuery.data ?? []).map((tx) => (
                    <View
                      key={tx.id}
                      style={[
                        styles.rowCard,
                        { backgroundColor: palette.surface, borderColor: palette.border },
                      ]}
                    >
                      <View style={styles.flex1}>
                        <Text style={{ color: palette.text, fontWeight: '600' }}>
                          {tx.merchant || tx.note || 'Transaction'}
                        </Text>
                        <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                          {formatDate(tx.occurredOn)} · {formatMoney(tx.amountMinor)}
                        </Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        onPress={async () => {
                          try {
                            await bridge.transactions.restore(tx.id);
                            triggerHaptic();
                            await qc.invalidateQueries();
                            setStatusMessage('Transaction restored from Trash.');
                          } catch (err) {
                            reportError(err);
                          }
                        }}
                      >
                        <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>
                          Restore
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() =>
                          Alert.alert(
                            'Permanently delete?',
                            'This transaction cannot be recovered.',
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Delete permanently',
                                style: 'destructive',
                                onPress: () =>
                                  void bridge.transactions
                                    .permanentlyDelete(tx.id)
                                    .then(async () => {
                                      triggerHaptic();
                                      await qc.invalidateQueries();
                                      setStatusMessage('Transaction permanently deleted.');
                                    })
                                    .catch(reportError),
                              },
                            ],
                          )
                        }
                      >
                        <Text style={{ color: palette.expense, fontWeight: '700', fontSize: 12 }}>
                          Delete permanently
                        </Text>
                      </Pressable>
                    </View>
                  ))
                )}
              </ScrollView>
            ) : txSubView === 'activity' ? (
              <ScrollView contentContainerStyle={styles.scrollContent}>
                {(activityQuery.data ?? []).length === 0 ? (
                  <Text style={{ color: palette.textMuted, textAlign: 'center', marginTop: 20 }}>
                    No recorded local activity yet.
                  </Text>
                ) : (
                  (activityQuery.data ?? []).map((entry) => (
                    <View
                      key={entry.seq}
                      style={[
                        styles.rowCard,
                        { backgroundColor: palette.surface, borderColor: palette.border },
                      ]}
                    >
                      <View style={[styles.rowBetween, { alignItems: 'flex-start' }]}>
                        <Text
                          numberOfLines={1}
                          style={{
                            color: palette.primary,
                            fontWeight: '700',
                            fontSize: 12,
                            flex: 1,
                          }}
                        >
                          {entry.op.toUpperCase()} · {entry.tableName} · {entry.rowId.slice(0, 8)}…
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{ color: palette.textMuted, fontSize: 10, marginLeft: 8 }}
                        >
                          {new Date(entry.createdAt).toLocaleString()}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </ScrollView>
            ) : (
              <View style={styles.flex1}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={[styles.chipRow, { maxHeight: 40, marginBottom: 6 }]}
                >
                  <Chip
                    label="All"
                    selected={activeSavedViewId === 'all'}
                    onPress={() => applySavedFilterView(null)}
                    palette={palette}
                    fontScale={fontScale}
                  />
                  {allSavedViews.map((v) => {
                    const isCustom = !DEFAULT_SAVED_VIEWS.some((d) => d.id === v.id);
                    return (
                      <View
                        key={v.id}
                        style={{ flexDirection: 'row', alignItems: 'center', marginRight: 6 }}
                      >
                        <Chip
                          label={v.name}
                          selected={activeSavedViewId === v.id}
                          onPress={() => applySavedFilterView(v)}
                          palette={palette}
                          fontScale={fontScale}
                        />
                        {isCustom ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Remove saved view ${v.name}`}
                            onPress={async () => {
                              const next = removeSavedView(customSavedViews, v.id);
                              await bridge.settings.set(
                                'saved_filter_views',
                                serializeSavedViewsJson(next),
                              );
                              await qc.invalidateQueries({ queryKey: ['settings'] });
                              if (activeSavedViewId === v.id) applySavedFilterView(null);
                            }}
                          >
                            <Text style={{ color: palette.textMuted, fontSize: 13 }}>×</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    );
                  })}
                </ScrollView>

                <View style={styles.inlineRow}>
                  <TextInput
                    accessibilityLabel="Search transactions"
                    placeholder="Search merchant or note..."
                    placeholderTextColor={palette.textMuted}
                    value={searchQuery}
                    onChangeText={(text) => {
                      setSearchQuery(text);
                      setPageOffset(0);
                    }}
                    style={[
                      styles.input,
                      styles.flex1,
                      {
                        borderColor: palette.border,
                        color: palette.text,
                        backgroundColor: palette.surface,
                        marginBottom: 0,
                      },
                    ]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Split transaction"
                    onPress={() => setSplitModalOpen(true)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: palette.surfaceMuted,
                        borderColor: palette.border,
                        marginRight: 0,
                      },
                    ]}
                  >
                    <Text style={{ color: palette.text, fontWeight: '600' }}>Split</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setFiltersOpen((prev) => !prev)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: filtersOpen ? palette.primary : palette.surfaceMuted,
                        borderColor: palette.border,
                        marginRight: 0,
                      },
                    ]}
                  >
                    <Text style={{ color: filtersOpen ? palette.primaryText : palette.text }}>
                      Filters
                    </Text>
                  </Pressable>
                </View>

                {filtersOpen ? (
                  <View
                    style={[
                      styles.card,
                      { backgroundColor: palette.surface, borderColor: palette.border },
                    ]}
                  >
                    <Text style={{ color: palette.textMuted, fontSize: 12 }}>Account Filter</Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={styles.chipRow}
                    >
                      <Chip
                        label="All Accounts"
                        selected={!searchAccountId}
                        onPress={() => {
                          setSearchAccountId(null);
                          setPageOffset(0);
                        }}
                        palette={palette}
                        fontScale={fontScale}
                      />
                      {allAccounts.map((a) => (
                        <Chip
                          key={a.id}
                          label={a.name}
                          selected={searchAccountId === a.id}
                          onPress={() => {
                            setSearchAccountId(a.id);
                            setPageOffset(0);
                          }}
                          palette={palette}
                          fontScale={fontScale}
                        />
                      ))}
                    </ScrollView>
                    <MobileCategoryPicker
                      categories={categories}
                      value={searchCategoryId ?? ''}
                      onChange={(id) => {
                        setSearchCategoryId(id || null);
                        setPageOffset(0);
                      }}
                      palette={palette}
                      fontScale={fontScale}
                      allowEmpty
                      emptyLabel="All categories"
                      label="Category filter"
                      testIDPrefix="filter-cat"
                    />
                    <View style={styles.inlineRow}>
                      <TextInput
                        placeholder="From YYYY-MM-DD"
                        placeholderTextColor={palette.textMuted}
                        value={filterFromDate}
                        onChangeText={(v) => {
                          setFilterFromDate(v);
                          setPageOffset(0);
                        }}
                        style={[
                          styles.input,
                          styles.flex1,
                          { borderColor: palette.border, color: palette.text },
                        ]}
                      />
                      <TextInput
                        placeholder="To YYYY-MM-DD"
                        placeholderTextColor={palette.textMuted}
                        value={filterToDate}
                        onChangeText={(v) => {
                          setFilterToDate(v);
                          setPageOffset(0);
                        }}
                        style={[
                          styles.input,
                          styles.flex1,
                          { borderColor: palette.border, color: palette.text },
                        ]}
                      />
                    </View>
                    <View style={styles.inlineRow}>
                      <TextInput
                        placeholder="Min signed (e.g. -500)"
                        placeholderTextColor={palette.textMuted}
                        value={filterMinRupees}
                        onChangeText={(v) => {
                          setFilterMinRupees(v);
                          setPageOffset(0);
                        }}
                        style={[
                          styles.input,
                          styles.flex1,
                          { borderColor: palette.border, color: palette.text },
                        ]}
                      />
                      <TextInput
                        placeholder="Max signed (e.g. 5000)"
                        placeholderTextColor={palette.textMuted}
                        value={filterMaxRupees}
                        onChangeText={(v) => {
                          setFilterMaxRupees(v);
                          setPageOffset(0);
                        }}
                        style={[
                          styles.input,
                          styles.flex1,
                          { borderColor: palette.border, color: palette.text },
                        ]}
                      />
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setSearchQuery('');
                        setSearchAccountId(null);
                        setSearchCategoryId(null);
                        setFilterFromDate('');
                        setFilterToDate('');
                        setFilterMinRupees('');
                        setFilterMaxRupees('');
                        setFilterAbsMinRupees('');
                        setFilterUncategorizedOnly(false);
                        setActiveSavedViewId('all');
                        setPageOffset(0);
                      }}
                    >
                      <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '600' }}>
                        Clear Filters
                      </Text>
                    </Pressable>
                    <View style={[styles.inlineRow, { marginTop: 8, marginBottom: 0 }]}>
                      <TextInput
                        placeholder="Save filter view as..."
                        placeholderTextColor={palette.textMuted}
                        value={customViewName}
                        onChangeText={setCustomViewName}
                        style={[
                          styles.input,
                          styles.flex1,
                          { borderColor: palette.border, color: palette.text, marginBottom: 0 },
                        ]}
                      />
                      <Pressable
                        accessibilityRole="button"
                        onPress={handleSaveCustomView}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: palette.surfaceMuted,
                            borderColor: palette.primary,
                            marginRight: 0,
                          },
                        ]}
                      >
                        <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '700' }}>
                          Save View
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}

                {selectedTxIds.length > 0 ? (
                  <View
                    style={[
                      styles.card,
                      {
                        padding: 10,
                        backgroundColor: palette.surfaceMuted,
                        borderColor: palette.primary,
                        marginBottom: 8,
                      },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={{ color: palette.text, fontWeight: '700', fontSize: 12 }}>
                        {selectedTxIds.length} selected
                      </Text>
                      <View style={styles.actionLinks}>
                        <Pressable
                          accessibilityRole="button"
                          onPress={async () => {
                            const targetCat = bulkCategoryId || categories[0]?.id || null;
                            const res = await bridge.transactions.bulkUpdateCategory(
                              selectedTxIds,
                              targetCat,
                            );
                            setSelectedTxIds([]);
                            triggerHaptic();
                            await qc.invalidateQueries();
                            setStatusMessage(`Recategorized ${res.updatedCount} items.`);
                          }}
                        >
                          <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>
                            Apply Category
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          onPress={async () => {
                            const res = await bridge.transactions.bulkSoftDelete(selectedTxIds);
                            setSelectedTxIds([]);
                            triggerHaptic();
                            await qc.invalidateQueries();
                            setStatusMessage(`Moved ${res.deletedCount} items to Trash.`);
                          }}
                        >
                          <Text style={{ color: palette.expense, fontWeight: '700', fontSize: 12 }}>
                            Delete Selected
                          </Text>
                        </Pressable>
                        <Pressable accessibilityRole="button" onPress={() => setSelectedTxIds([])}>
                          <Text style={{ color: palette.textMuted, fontSize: 12 }}>Clear</Text>
                        </Pressable>
                      </View>
                    </View>
                    <View style={{ marginTop: 8 }}>
                      <MobileCategoryPicker
                        categories={categories}
                        value={bulkCategoryId || categories[0]?.id || ''}
                        onChange={setBulkCategoryId}
                        palette={palette}
                        fontScale={fontScale}
                        label="Bulk assign category"
                        testIDPrefix="bulk-cat"
                      />
                    </View>
                  </View>
                ) : null}

                <FlatList
                  data={txItems}
                  contentContainerStyle={styles.scrollContent}
                  keyExtractor={(item) => item.id}
                  refreshControl={
                    <RefreshControl refreshing={isRefreshing} onRefresh={handlePullSync} />
                  }
                  renderItem={({ item }) => {
                    const isSelected = selectedTxIds.includes(item.id);
                    return (
                      <SwipeableTxRow
                        canEdit={!item.transferGroupId}
                        onSwipeEdit={() => openEditModal(item)}
                        onSwipeDelete={() => deleteTx.mutate(item.id)}
                        onTriggerHaptic={triggerHaptic}
                      >
                        <View
                          style={[
                            styles.rowCard,
                            {
                              backgroundColor: palette.surface,
                              borderColor: isSelected ? palette.primary : palette.border,
                            },
                          ]}
                        >
                          <Pressable
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: isSelected }}
                            accessibilityLabel={`Select ${item.merchant ?? 'transaction'}`}
                            onPress={() =>
                              setSelectedTxIds((prev) =>
                                isSelected
                                  ? prev.filter((id) => id !== item.id)
                                  : [...prev, item.id],
                              )
                            }
                            style={{ paddingRight: 10, paddingVertical: 4 }}
                          >
                            <Text
                              style={{ color: palette.primary, fontWeight: '700', fontSize: 16 }}
                            >
                              {isSelected ? '☑' : '☐'}
                            </Text>
                          </Pressable>
                          <View style={styles.flex1}>
                            <Text style={{ color: palette.text, fontWeight: '600' }}>
                              {item.merchant || item.note || 'Transaction'}
                            </Text>
                            <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                              {formatDate(item.occurredOn)} ·{' '}
                              {accountNameById.get(item.accountId) ?? item.accountId} ·{' '}
                              {item.transferGroupId
                                ? 'Transfer'
                                : item.categoryId
                                  ? (categoryNameById.get(item.categoryId) ?? 'Uncategorized')
                                  : 'Uncategorized'}
                            </Text>
                          </View>
                          <View style={styles.rowRight}>
                            <Text
                              style={{
                                color: item.amountMinor < 0 ? palette.expense : palette.income,
                                fontWeight: '700',
                              }}
                            >
                              {hideAmounts
                                ? '••••••'
                                : formatMoney(item.amountMinor, { currency: item.currency })}
                            </Text>
                            <View style={styles.actionLinks}>
                              {!item.transferGroupId ? (
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={`Edit ${item.merchant ?? 'transaction'}`}
                                  onPress={() => openEditModal(item)}
                                >
                                  <Text
                                    style={{
                                      color: palette.primary,
                                      fontSize: 12,
                                      fontWeight: '600',
                                    }}
                                  >
                                    Edit
                                  </Text>
                                </Pressable>
                              ) : null}
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`Delete ${item.merchant ?? 'transaction'}`}
                                onPress={() => {
                                  triggerHaptic();
                                  deleteTx.mutate(item.id);
                                }}
                              >
                                <Text style={{ color: palette.expense, fontSize: 12 }}>Delete</Text>
                              </Pressable>
                            </View>
                          </View>
                        </View>
                      </SwipeableTxRow>
                    );
                  }}
                  ListEmptyComponent={
                    <Text
                      style={{ color: palette.textMuted, textAlign: 'center', marginVertical: 16 }}
                    >
                      No matching transactions.
                    </Text>
                  }
                  ListFooterComponent={
                    <View>
                      <View style={[styles.rowBetween, { marginVertical: 8 }]}>
                        <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                          Total matching: {txQuery.data?.totalCount ?? 0}
                        </Text>
                        <View style={styles.actionLinks}>
                          <Pressable
                            accessibilityRole="button"
                            disabled={pageOffset === 0}
                            onPress={() => setPageOffset((p) => Math.max(0, p - pageSize))}
                            style={[
                              styles.chip,
                              {
                                backgroundColor: palette.surfaceMuted,
                                borderColor: palette.border,
                                opacity: pageOffset === 0 ? 0.4 : 1,
                              },
                            ]}
                          >
                            <Text style={{ color: palette.text, fontSize: 12 }}>Previous</Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            disabled={!txQuery.data?.hasMore}
                            onPress={() => setPageOffset((p) => p + pageSize)}
                            style={[
                              styles.chip,
                              {
                                backgroundColor: palette.surfaceMuted,
                                borderColor: palette.border,
                                opacity: txQuery.data?.hasMore ? 1 : 0.4,
                              },
                            ]}
                          >
                            <Text style={{ color: palette.text, fontSize: 12 }}>Next</Text>
                          </Pressable>
                        </View>
                      </View>
                      {renderCsvCard()}
                    </View>
                  }
                />
              </View>
            )}
          </View>
        )}

        {activeTab === 'accounts' && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 8 }}>
                Create Account
              </Text>
              <TextInput
                placeholder="Account name (e.g. HDFC Savings)"
                placeholderTextColor={palette.textMuted}
                value={newAccountName}
                onChangeText={setNewAccountName}
                style={[styles.input, { borderColor: palette.border, color: palette.text }]}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
                {ACCOUNT_TYPES.map((t) => (
                  <Chip
                    key={t}
                    label={t.toUpperCase()}
                    selected={newAccountType === t}
                    onPress={() => setNewAccountType(t)}
                    palette={palette}
                    fontScale={fontScale}
                  />
                ))}
              </ScrollView>
              <TextInput
                placeholder="Opening balance (INR)"
                keyboardType="decimal-pad"
                placeholderTextColor={palette.textMuted}
                value={newAccountOpening}
                onChangeText={setNewAccountOpening}
                style={[styles.input, { borderColor: palette.border, color: palette.text }]}
              />
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  if (!newAccountName.trim()) return;
                  try {
                    await createAccount.mutateAsync({
                      name: newAccountName.trim(),
                      type: newAccountType,
                      openingBalanceMinor: parseMoney(newAccountOpening || '0'),
                    });
                    setNewAccountName('');
                    setNewAccountOpening('0');
                    setStatusMessage('Account created.');
                  } catch (err) {
                    reportError(err);
                  }
                }}
                style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
              >
                <Text
                  style={{ color: palette.primaryText, textAlign: 'center', fontWeight: '700' }}
                >
                  Create Account
                </Text>
              </Pressable>
            </View>

            {editingAccount ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.primary },
                ]}
              >
                <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 8 }}>
                  Edit Account: {editingAccount.name}
                </Text>
                <TextInput
                  placeholder="Account name"
                  placeholderTextColor={palette.textMuted}
                  value={editAccountName}
                  onChangeText={setEditAccountName}
                  style={[styles.input, { borderColor: palette.border, color: palette.text }]}
                />
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.chipRow}
                >
                  {ACCOUNT_TYPES.map((t) => (
                    <Chip
                      key={t}
                      label={t.toUpperCase()}
                      selected={editAccountType === t}
                      onPress={() => setEditAccountType(t)}
                      palette={palette}
                      fontScale={fontScale}
                    />
                  ))}
                </ScrollView>
                <TextInput
                  placeholder="Opening balance (INR)"
                  keyboardType="decimal-pad"
                  placeholderTextColor={palette.textMuted}
                  value={editAccountOpening}
                  onChangeText={setEditAccountOpening}
                  style={[styles.input, { borderColor: palette.border, color: palette.text }]}
                />
                <View style={styles.inlineRow}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setEditingAccount(null)}
                    style={[styles.tabPill, { backgroundColor: palette.surfaceMuted }]}
                  >
                    <Text style={{ color: palette.text }}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={async () => {
                      if (!editAccountName.trim()) return;
                      try {
                        await bridge.accounts.update(editingAccount.id, {
                          name: editAccountName.trim(),
                          type: editAccountType,
                          openingBalanceMinor: parseMoney(editAccountOpening || '0'),
                        });
                        await qc.invalidateQueries({ queryKey: ['accounts'] });
                        await qc.invalidateQueries({ queryKey: ['dashboard'] });
                        setEditingAccount(null);
                        setStatusMessage('Account updated.');
                      } catch (err) {
                        reportError(err);
                      }
                    }}
                    style={[styles.primaryBtn, styles.flex1, { backgroundColor: palette.primary }]}
                  >
                    <Text
                      style={{ color: palette.primaryText, textAlign: 'center', fontWeight: '700' }}
                    >
                      Save Account
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            <View style={[styles.rowBetween, { marginBottom: 8 }]}>
              <Text style={{ color: palette.text, fontWeight: '600' }}>Show Archived Accounts</Text>
              <Switch
                accessibilityLabel="Show archived accounts"
                value={showArchivedAccounts}
                onValueChange={setShowArchivedAccounts}
              />
            </View>

            {allAccounts.map((a) => (
              <View
                key={a.id}
                style={[
                  styles.rowCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <View style={styles.flex1}>
                  <Text style={{ color: palette.text, fontWeight: '600' }}>
                    {a.name} {a.archived ? '(Archived)' : ''}
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>{a.type}</Text>
                </View>
                <View style={styles.rowRight}>
                  <Text style={{ color: palette.primary, fontWeight: '700' }}>
                    {formatMoney(a.balanceMinor, { currency: a.currency })}
                  </Text>
                  <View style={styles.actionLinks}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setEditingAccount(a);
                        setEditAccountName(a.name);
                        setEditAccountType(a.type);
                        setEditAccountOpening(String(a.openingBalanceMinor / 100));
                      }}
                    >
                      <Text style={{ color: palette.primary, fontSize: 12 }}>Edit</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={async () => {
                        try {
                          await bridge.accounts.update(a.id, { archived: !a.archived });
                          await qc.invalidateQueries({ queryKey: ['accounts'] });
                          await qc.invalidateQueries({ queryKey: ['dashboard'] });
                        } catch (err) {
                          reportError(err);
                        }
                      }}
                    >
                      <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                        {a.archived ? 'Unarchive' : 'Archive'}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={async () => {
                        try {
                          await bridge.accounts.softDelete(a.id);
                          await qc.invalidateQueries({ queryKey: ['accounts'] });
                          await qc.invalidateQueries({ queryKey: ['dashboard'] });
                        } catch (err) {
                          reportError(err);
                        }
                      }}
                    >
                      <Text style={{ color: palette.expense, fontSize: 12 }}>Delete</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            ))}
          </ScrollView>
        )}

        {activeTab === 'budgets' && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <MonthSwitcher
              month={selectedMonth}
              onChange={setSelectedMonth}
              palette={palette}
              fontScale={fontScale}
            />
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 8 }}>
                Set Monthly Budget ({selectedMonth})
              </Text>
              <MobileCategoryPicker
                categories={categories}
                kind="expense"
                value={effectiveBudgetCatId}
                onChange={setBudgetCatId}
                palette={palette}
                fontScale={fontScale}
                label="Budget category"
                testIDPrefix="budget-cat"
              />
              <TextInput
                placeholder="Monthly limit (INR)"
                keyboardType="decimal-pad"
                placeholderTextColor={palette.textMuted}
                value={budgetLimit}
                onChangeText={setBudgetLimit}
                style={[styles.input, { borderColor: palette.border, color: palette.text }]}
              />
              <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                <Text style={{ color: palette.text }}>Rollover unused budget</Text>
                <Switch
                  accessibilityLabel="Rollover unused budget"
                  value={budgetRollover}
                  onValueChange={setBudgetRollover}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  if (!effectiveBudgetCatId || !budgetLimit.trim()) return;
                  try {
                    await bridge.budgets.upsert({
                      categoryId: effectiveBudgetCatId,
                      month: selectedMonth,
                      limitMinor: Math.abs(parseMoney(budgetLimit)),
                      rollover: budgetRollover,
                    });
                    await qc.invalidateQueries({ queryKey: ['budgets'] });
                    setBudgetLimit('');
                    setStatusMessage('Budget saved.');
                  } catch (err) {
                    reportError(err);
                  }
                }}
                style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
              >
                <Text
                  style={{ color: palette.primaryText, textAlign: 'center', fontWeight: '700' }}
                >
                  Save Budget
                </Text>
              </Pressable>
            </View>

            {(budgetsQuery.data ?? []).map((b) => {
              const level = budgetLevel(b.spentMinor, b.effectiveLimitMinor);
              const pct =
                b.effectiveLimitMinor > 0
                  ? Math.min(100, Math.round((b.spentMinor / b.effectiveLimitMinor) * 100))
                  : 0;
              const barColor =
                level === 'over'
                  ? palette.expense
                  : level === 'warn'
                    ? palette.warning
                    : palette.primary;
              return (
                <View
                  key={b.budgetId}
                  style={[
                    styles.card,
                    {
                      backgroundColor: palette.surface,
                      borderColor: level === 'over' ? palette.expense : palette.border,
                    },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <View style={styles.flex1}>
                      <Text style={{ color: palette.text, fontWeight: '600' }}>
                        {categoryNameById.get(b.categoryId) ?? b.categoryId}
                      </Text>
                      <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                        {b.rolloverMinor !== 0
                          ? `Rollover: ${formatMoney(b.rolloverMinor)}`
                          : 'Monthly budget'}
                        {b.isOverBudget ? ' · OVER BUDGET' : ''}
                      </Text>
                    </View>
                    <View style={styles.rowRight}>
                      <Text
                        style={{
                          color: b.isOverBudget ? palette.expense : palette.text,
                          fontWeight: '700',
                        }}
                      >
                        {formatMoney(b.spentMinor)} / {formatMoney(b.effectiveLimitMinor)}
                      </Text>
                      <View style={[styles.inlineRow, { marginTop: 4, marginBottom: 0 }]}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Edit budget for ${categoryNameById.get(b.categoryId) ?? b.categoryId}`}
                          onPress={() => {
                            setBudgetCatId(b.categoryId);
                            setBudgetLimit(String(b.limitMinor / 100));
                            setBudgetRollover(b.rolloverMinor !== 0);
                          }}
                          style={[
                            styles.touchChipBtn,
                            { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                          ]}
                        >
                          <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '600' }}>
                            Edit
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Delete budget for ${categoryNameById.get(b.categoryId) ?? b.categoryId}`}
                          onPress={async () => {
                            try {
                              await bridge.budgets.softDelete(b.budgetId);
                              await qc.invalidateQueries({ queryKey: ['budgets'] });
                              setStatusMessage('Budget deleted.');
                            } catch (err) {
                              reportError(err);
                            }
                          }}
                          style={[
                            styles.touchChipBtn,
                            { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                          ]}
                        >
                          <Text style={{ color: palette.expense, fontSize: 12, fontWeight: '600' }}>
                            Delete
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                  <View style={[styles.progressTrack, { backgroundColor: palette.surfaceMuted }]}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${pct}%` as `${number}%`, backgroundColor: barColor },
                      ]}
                    />
                  </View>
                </View>
              );
            })}

            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border, marginTop: 12 },
              ]}
            >
              <View style={[styles.rowBetween, { marginBottom: 8 }]}>
                <Text style={{ color: palette.text, fontWeight: '700' }}>Recurring Rules</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    try {
                      const generated = await bridge.recurring.generateDue(getLocalToday());
                      await qc.invalidateQueries();
                      setStatusMessage(
                        `Generated ${generated.length} due recurring transaction(s).`,
                      );
                    } catch (err) {
                      reportError(err);
                    }
                  }}
                  style={[
                    styles.chip,
                    { backgroundColor: palette.surfaceMuted, borderColor: palette.primary },
                  ]}
                >
                  <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '700' }}>
                    Generate Due Today
                  </Text>
                </Pressable>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
                {(['expense', 'income'] as const).map((k) => (
                  <Chip
                    key={k}
                    label={k === 'expense' ? 'Expense' : 'Income'}
                    selected={recType === k}
                    onPress={() => {
                      setRecType(k);
                      setRecCategoryId('');
                    }}
                    palette={palette}
                    fontScale={fontScale}
                  />
                ))}
              </ScrollView>
              <TextInput
                placeholder="Merchant / label (e.g. Rent)"
                placeholderTextColor={palette.textMuted}
                value={recMerchant}
                onChangeText={setRecMerchant}
                style={[styles.input, { borderColor: palette.border, color: palette.text }]}
              />
              <View style={styles.inlineRow}>
                <TextInput
                  placeholder="Amount (INR)"
                  keyboardType="decimal-pad"
                  placeholderTextColor={palette.textMuted}
                  value={recAmount}
                  onChangeText={setRecAmount}
                  style={[
                    styles.input,
                    styles.flex1,
                    { borderColor: palette.border, color: palette.text },
                  ]}
                />
                <TextInput
                  placeholder="Next due YYYY-MM-DD"
                  placeholderTextColor={palette.textMuted}
                  value={recNextDueOn}
                  onChangeText={setRecNextDueOn}
                  style={[
                    styles.input,
                    styles.flex1,
                    { borderColor: palette.border, color: palette.text },
                  ]}
                />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
                {RECURRING_FREQUENCIES.map((f) => (
                  <Chip
                    key={f}
                    label={f}
                    selected={recFreq === f}
                    onPress={() => setRecFreq(f)}
                    palette={palette}
                    fontScale={fontScale}
                  />
                ))}
              </ScrollView>
              {accounts.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.chipRow}
                >
                  {accounts.map((a) => (
                    <Chip
                      key={a.id}
                      label={a.name}
                      selected={effectiveRecAccountId === a.id}
                      onPress={() => setRecAccountId(a.id)}
                      palette={palette}
                      fontScale={fontScale}
                    />
                  ))}
                </ScrollView>
              ) : null}
              <MobileCategoryPicker
                categories={categories}
                kind={recType}
                value={effectiveRecCategoryId}
                onChange={setRecCategoryId}
                palette={palette}
                fontScale={fontScale}
                label="Recurring category"
                testIDPrefix="rec-cat"
              />
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  if (!recMerchant.trim() || !recAmount.trim()) return;
                  if (!effectiveRecAccountId) {
                    setStatusMessage('Create an account first.');
                    return;
                  }
                  try {
                    const absMinor = Math.abs(parseMoney(recAmount));
                    await bridge.recurring.create({
                      template: {
                        accountId: effectiveRecAccountId,
                        categoryId: effectiveRecCategoryId || null,
                        amountMinor: recType === 'expense' ? -absMinor : absMinor,
                        currency: 'INR',
                        merchant: recMerchant.trim(),
                      },
                      frequency: recFreq,
                      intervalN: 1,
                      nextDueOn: recNextDueOn || getLocalToday(),
                    });
                    await qc.invalidateQueries({ queryKey: ['recurring'] });
                    setRecMerchant('');
                    setRecAmount('');
                    setStatusMessage('Recurring rule saved.');
                  } catch (err) {
                    reportError(err);
                  }
                }}
                style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
              >
                <Text
                  style={{ color: palette.primaryText, textAlign: 'center', fontWeight: '700' }}
                >
                  Add Recurring Rule
                </Text>
              </Pressable>
            </View>

            {(recurringQuery.data ?? []).map((rule) => (
              <View
                key={rule.id}
                style={[
                  styles.rowCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <View style={styles.flex1}>
                  <Text style={{ color: palette.text, fontWeight: '600' }}>
                    {rule.template.merchant ?? 'Recurring'} ({rule.frequency})
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                    Next: {rule.nextDueOn}
                  </Text>
                </View>
                <View style={styles.rowRight}>
                  <Text style={{ color: palette.text, fontWeight: '700' }}>
                    {formatMoney(rule.template.amountMinor)}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={async () => {
                      try {
                        await bridge.recurring.softDelete(rule.id);
                        await qc.invalidateQueries({ queryKey: ['recurring'] });
                      } catch (err) {
                        reportError(err);
                      }
                    }}
                  >
                    <Text style={{ color: palette.expense, fontSize: 12 }}>Delete</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </ScrollView>
        )}

        {activeTab === 'categories' && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 8 }}>
                Add Category
              </Text>
              <TextInput
                placeholder="Category name"
                placeholderTextColor={palette.textMuted}
                value={newCategoryName}
                onChangeText={setNewCategoryName}
                style={[styles.input, { borderColor: palette.border, color: palette.text }]}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
                {(['expense', 'income'] as const).map((k) => (
                  <Chip
                    key={k}
                    label={k === 'expense' ? 'Expense' : 'Income'}
                    selected={newCategoryKind === k}
                    onPress={() => {
                      setNewCategoryKind(k);
                      setNewCategoryParentId('');
                    }}
                    palette={palette}
                    fontScale={fontScale}
                  />
                ))}
              </ScrollView>
              <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                Optional Parent Category (1-level nesting)
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
                <Chip
                  label="None (Top-level)"
                  selected={!newCategoryParentId}
                  onPress={() => setNewCategoryParentId('')}
                  palette={palette}
                  fontScale={fontScale}
                />
                {categories
                  .filter((c) => c.kind === newCategoryKind && !c.parentId)
                  .map((c) => (
                    <Chip
                      key={c.id}
                      label={c.name}
                      selected={newCategoryParentId === c.id}
                      onPress={() => setNewCategoryParentId(c.id)}
                      palette={palette}
                      fontScale={fontScale}
                    />
                  ))}
              </ScrollView>
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  if (!newCategoryName.trim()) return;
                  try {
                    await bridge.categories.create({
                      name: newCategoryName.trim(),
                      kind: newCategoryKind,
                      parentId: newCategoryParentId || null,
                    });
                    await qc.invalidateQueries({ queryKey: ['categories'] });
                    setNewCategoryName('');
                    setNewCategoryParentId('');
                    setStatusMessage('Category created.');
                  } catch (err) {
                    reportError(err);
                  }
                }}
                style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
              >
                <Text
                  style={{ color: palette.primaryText, textAlign: 'center', fontWeight: '700' }}
                >
                  Add Category
                </Text>
              </Pressable>
            </View>

            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                Reassign transactions to (when deleting a category):
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
                <Chip
                  label="None"
                  selected={!reassignTargetId}
                  onPress={() => setReassignTargetId('')}
                  palette={palette}
                  fontScale={fontScale}
                />
                {categories.map((c) => (
                  <Chip
                    key={c.id}
                    label={c.name}
                    selected={reassignTargetId === c.id}
                    onPress={() => setReassignTargetId(c.id)}
                    palette={palette}
                    fontScale={fontScale}
                  />
                ))}
              </ScrollView>
            </View>

            {categories.map((cat) => (
              <View
                key={cat.id}
                style={[
                  styles.rowCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <View style={styles.flex1}>
                  <Text style={{ color: palette.text, fontWeight: '600' }}>
                    {cat.parentId ? `↳ ${cat.name}` : cat.name}{' '}
                    <Text style={{ color: palette.textMuted, fontSize: 12 }}>({cat.kind})</Text>
                  </Text>
                  {cat.parentId ? (
                    <Text style={{ color: palette.textMuted, fontSize: 11 }}>
                      Main: {categoryNameById.get(cat.parentId) ?? cat.parentId}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.actionLinks}>
                  {!cat.parentId ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Add sub-category under ${cat.name}`}
                      onPress={() => {
                        setNewCategoryKind(cat.kind);
                        setNewCategoryParentId(cat.id);
                      }}
                      style={[
                        styles.touchChipBtn,
                        { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                      ]}
                    >
                      <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '600' }}>
                        + Sub
                      </Text>
                    </Pressable>
                  ) : null}
                  {cat.isSystem ? (
                    <View
                      style={[
                        styles.touchChipBtn,
                        { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                      ]}
                    >
                      <Text style={{ color: palette.textMuted, fontSize: 11, fontWeight: '600' }}>
                        Built-in
                      </Text>
                    </View>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Delete category ${cat.name}`}
                      onPress={async () => {
                        try {
                          await bridge.categories.softDelete(
                            cat.id,
                            reassignTargetId || cat.parentId || undefined,
                          );
                          await qc.invalidateQueries({ queryKey: ['categories'] });
                          await qc.invalidateQueries({ queryKey: ['transactions'] });
                          await qc.invalidateQueries({ queryKey: ['budgets'] });
                          setStatusMessage(`Deleted "${cat.name}".`);
                        } catch (err) {
                          reportError(err);
                        }
                      }}
                      style={[
                        styles.touchChipBtn,
                        { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                      ]}
                    >
                      <Text style={{ color: palette.expense, fontSize: 12, fontWeight: '600' }}>
                        Delete
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            ))}

            <MerchantRulesSection
              categories={categories}
              palette={palette}
              onStatus={setStatusMessage}
              onError={reportError}
            />
            <MobileLegacyMigrationCard
              bridge={bridge}
              palette={palette}
              onStatus={setStatusMessage}
              onError={reportError}
            />
          </ScrollView>
        )}

        {activeTab === 'goals' && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 8 }}>
                Create Savings Goal
              </Text>
              <TextInput
                placeholder="Goal name (e.g. Emergency Fund)"
                placeholderTextColor={palette.textMuted}
                value={goalName}
                onChangeText={setGoalName}
                style={[styles.input, { borderColor: palette.border, color: palette.text }]}
              />
              <View style={styles.inlineRow}>
                <TextInput
                  placeholder="Target amount (INR)"
                  keyboardType="decimal-pad"
                  placeholderTextColor={palette.textMuted}
                  value={goalTarget}
                  onChangeText={setGoalTarget}
                  style={[
                    styles.input,
                    styles.flex1,
                    { borderColor: palette.border, color: palette.text },
                  ]}
                />
                <TextInput
                  placeholder="Due YYYY-MM-DD (opt)"
                  placeholderTextColor={palette.textMuted}
                  value={goalDueOn}
                  onChangeText={setGoalDueOn}
                  style={[
                    styles.input,
                    styles.flex1,
                    { borderColor: palette.border, color: palette.text },
                  ]}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  if (!goalName.trim() || !goalTarget.trim()) return;
                  try {
                    await bridge.goals.create({
                      name: goalName.trim(),
                      targetMinor: Math.abs(parseMoney(goalTarget)),
                      dueOn: goalDueOn.trim() || null,
                    });
                    await qc.invalidateQueries({ queryKey: ['goals'] });
                    setGoalName('');
                    setGoalTarget('');
                    setGoalDueOn('');
                    setStatusMessage('Goal created.');
                  } catch (err) {
                    reportError(err);
                  }
                }}
                style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
              >
                <Text
                  style={{ color: palette.primaryText, textAlign: 'center', fontWeight: '700' }}
                >
                  Add Goal
                </Text>
              </Pressable>
            </View>

            {(goalsQuery.data ?? []).map((g) => (
              <View
                key={g.goalId}
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <View style={styles.rowBetween}>
                  <Text style={[styles.flex1, { color: palette.text, fontWeight: '700' }]}>
                    {g.name}
                  </Text>
                  <View style={styles.actionLinks}>
                    <Text style={{ color: palette.primary, fontWeight: '700' }}>
                      {g.percentComplete}%
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Edit goal ${g.name}`}
                      onPress={() => {
                        if (editingGoalId === g.goalId) {
                          setEditingGoalId(null);
                        } else {
                          setEditingGoalId(g.goalId);
                          setEditGoalName(g.name);
                          setEditGoalTarget(String(g.targetMinor / 100));
                          setEditGoalDueOn(g.dueOn ?? '');
                        }
                      }}
                      style={[
                        styles.touchChipBtn,
                        { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                      ]}
                    >
                      <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '600' }}>
                        {editingGoalId === g.goalId ? 'Cancel' : 'Edit'}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Delete goal ${g.name}`}
                      onPress={async () => {
                        try {
                          await bridge.goals.softDelete(g.goalId);
                          await qc.invalidateQueries({ queryKey: ['goals'] });
                          if (editingGoalId === g.goalId) setEditingGoalId(null);
                          setStatusMessage(`Deleted goal "${g.name}".`);
                        } catch (err) {
                          reportError(err);
                        }
                      }}
                      style={[
                        styles.touchChipBtn,
                        { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                      ]}
                    >
                      <Text style={{ color: palette.expense, fontSize: 12, fontWeight: '600' }}>
                        Delete
                      </Text>
                    </Pressable>
                  </View>
                </View>
                {editingGoalId === g.goalId ? (
                  <View style={{ marginTop: 10, gap: 6 }}>
                    <TextInput
                      accessibilityLabel="Edit goal name"
                      placeholder="Goal name"
                      placeholderTextColor={palette.textMuted}
                      value={editGoalName}
                      onChangeText={setEditGoalName}
                      style={[styles.input, { borderColor: palette.border, color: palette.text }]}
                    />
                    <View style={styles.inlineRow}>
                      <TextInput
                        accessibilityLabel="Edit goal target amount"
                        placeholder="Target (INR)"
                        keyboardType="decimal-pad"
                        placeholderTextColor={palette.textMuted}
                        value={editGoalTarget}
                        onChangeText={setEditGoalTarget}
                        style={[
                          styles.input,
                          styles.flex1,
                          { borderColor: palette.border, color: palette.text, marginBottom: 0 },
                        ]}
                      />
                      <TextInput
                        accessibilityLabel="Edit goal due date"
                        placeholder="Due YYYY-MM-DD"
                        placeholderTextColor={palette.textMuted}
                        value={editGoalDueOn}
                        onChangeText={setEditGoalDueOn}
                        style={[
                          styles.input,
                          styles.flex1,
                          { borderColor: palette.border, color: palette.text, marginBottom: 0 },
                        ]}
                      />
                      <Pressable
                        accessibilityRole="button"
                        onPress={async () => {
                          if (!editGoalName.trim() || !editGoalTarget.trim()) return;
                          try {
                            await bridge.goals.update(g.goalId, {
                              name: editGoalName.trim(),
                              targetMinor: Math.abs(parseMoney(editGoalTarget)),
                              dueOn: editGoalDueOn.trim() || null,
                            });
                            setEditingGoalId(null);
                            await qc.invalidateQueries({ queryKey: ['goals'] });
                            setStatusMessage('Goal updated.');
                          } catch (err) {
                            reportError(err);
                          }
                        }}
                        style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
                      >
                        <Text
                          style={{ color: palette.primaryText, fontWeight: '700', fontSize: 12 }}
                        >
                          Save
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}
                <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 4 }}>
                  {formatMoney(g.savedMinor)} / {formatMoney(g.targetMinor)}
                  {g.requiredMonthlyMinor !== null
                    ? ` · Need ${formatMoney(g.requiredMonthlyMinor)}/mo`
                    : ''}
                  {g.requiredDailyMinor !== null
                    ? ` · ${formatMoney(g.requiredDailyMinor)}/day to meet target`
                    : ''}
                </Text>
                <View style={[styles.progressTrack, { backgroundColor: palette.surfaceMuted }]}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        backgroundColor: palette.primary,
                        width: `${Math.min(100, Math.max(0, g.percentComplete))}%`,
                      },
                    ]}
                  />
                </View>
                <View style={[styles.inlineRow, { marginTop: 10, marginBottom: 0 }]}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={async () => {
                      try {
                        await bridge.goals.contribute(g.goalId, 50000);
                        await qc.invalidateQueries({ queryKey: ['goals'] });
                      } catch (err) {
                        reportError(err);
                      }
                    }}
                    style={[
                      styles.chip,
                      { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                    ]}
                  >
                    <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>
                      + ₹500
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={async () => {
                      try {
                        await bridge.goals.contribute(g.goalId, 100000);
                        await qc.invalidateQueries({ queryKey: ['goals'] });
                      } catch (err) {
                        reportError(err);
                      }
                    }}
                    style={[
                      styles.chip,
                      { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                    ]}
                  >
                    <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>
                      + ₹1,000
                    </Text>
                  </Pressable>
                  <TextInput
                    placeholder="Custom INR"
                    keyboardType="decimal-pad"
                    placeholderTextColor={palette.textMuted}
                    value={goalContributionInputs[g.goalId] ?? ''}
                    onChangeText={(val) =>
                      setGoalContributionInputs((prev) => ({ ...prev, [g.goalId]: val }))
                    }
                    style={[
                      styles.input,
                      styles.flex1,
                      { borderColor: palette.border, color: palette.text, marginBottom: 0 },
                    ]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    onPress={async () => {
                      const raw = goalContributionInputs[g.goalId] ?? '';
                      if (!raw.trim()) return;
                      try {
                        await bridge.goals.contribute(g.goalId, Math.abs(parseMoney(raw)));
                        await qc.invalidateQueries({ queryKey: ['goals'] });
                        setGoalContributionInputs((prev) => ({ ...prev, [g.goalId]: '' }));
                      } catch (err) {
                        reportError(err);
                      }
                    }}
                    style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
                  >
                    <Text style={{ color: palette.primaryText, fontWeight: '700', fontSize: 12 }}>
                      Contribute
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))}

            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 8 }}>
                Net Worth Timeline (6 Months)
              </Text>
              {(dashboardQuery.data?.netWorthTimeline ?? []).map((pt) => (
                <View key={pt.month} style={[styles.rowBetween, { marginBottom: 4 }]}>
                  <Text style={{ color: palette.textMuted }}>{pt.month}</Text>
                  <Text style={{ color: palette.primary, fontWeight: '700' }}>
                    {formatMoney(pt.netWorthMinor)}
                  </Text>
                </View>
              ))}
            </View>
          </ScrollView>
        )}

        {activeTab === 'housing' && (
          <MobileHousingScreen
            bridge={bridge}
            palette={palette}
            fontScale={fontScale}
            onStatus={setStatusMessage}
            onError={reportError}
          />
        )}

        {(activeTab === 'calendar' || activeTab === 'cashflow' || activeTab === 'vault') && (
          <MobileCommandScreens
            tab={activeTab}
            selectedMonth={selectedMonth}
            bridge={bridge}
            palette={palette}
            fontScale={fontScale}
            onStatus={setStatusMessage}
            onError={reportError}
            onOpenHousing={() => setActiveTab('housing')}
          />
        )}

        {(activeTab === 'reports' || activeTab === 'forecast') && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={{ color: palette.text, fontWeight: '700', fontSize: 18 * fontScale }}>
                {activeTab === 'reports' ? 'Reports & Trends' : 'Forecast & Safe-to-spend'}
              </Text>
              <Text style={{ color: palette.textMuted, marginTop: 8 }}>
                Projected month-end:{' '}
                {formatMoney(dashboardQuery.data?.forecast.projectedRangeMinor.high ?? 0)}
              </Text>
              <Text style={{ color: palette.primary, marginTop: 6 }}>
                Safe to spend today:{' '}
                {formatMoney(dashboardQuery.data?.forecast.safeToSpendTodayMinor ?? 0)}
              </Text>
            </View>
            {(dashboardQuery.data?.trends ?? []).map((pt) => (
              <View
                key={pt.month}
                style={[
                  styles.rowCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <Text style={{ color: palette.text }}>{pt.month}</Text>
                <Text style={{ color: palette.textMuted }}>
                  +{formatMoney(pt.incomeMinor)} / −{formatMoney(pt.expenseMinor)}
                </Text>
              </View>
            ))}
          </ScrollView>
        )}

        {activeTab === 'anomalies' && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <View style={[styles.rowBetween, { marginBottom: 6 }]}>
                <View style={styles.flex1}>
                  <Text
                    style={{ color: palette.text, fontWeight: '700', fontSize: 18 * fontScale }}
                  >
                    Alerts &amp; Duplicates
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 12 * fontScale }}>
                    Review flagged items. Dismiss entries that you already checked.
                  </Text>
                </View>
              </View>

              <View style={[styles.rowBetween, { marginTop: 8, marginBottom: 6 }]}>
                <Text style={{ color: palette.text, fontWeight: '700', fontSize: 14 * fontScale }}>
                  Possible Duplicate Charges ({visibleAnomalies.duplicates.length})
                </Text>
                {visibleAnomalies.duplicates.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      void dismissAnomalyKeys(
                        visibleAnomalies.duplicates.map((d) =>
                          buildDuplicateAlertKey(d.first.id, d.second.id),
                        ),
                        'All duplicate alerts dismissed.',
                      )
                    }
                    style={[
                      styles.touchChipBtn,
                      { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                    ]}
                  >
                    <Text style={{ color: palette.text, fontSize: 12, fontWeight: '600' }}>
                      Dismiss All
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              {visibleAnomalies.duplicates.length === 0 ? (
                <Text style={{ color: palette.textMuted, fontSize: 12 * fontScale }}>
                  No active duplicate charge alerts.
                </Text>
              ) : (
                visibleAnomalies.duplicates.map((dup) => {
                  const key = buildDuplicateAlertKey(dup.first.id, dup.second.id);
                  const merchantLabel = dup.first.merchant || dup.second.merchant || 'Charge';
                  return (
                    <View
                      key={key}
                      style={[
                        styles.subCard,
                        { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                      ]}
                    >
                      <Text
                        style={{ color: palette.text, fontWeight: '700', fontSize: 13 * fontScale }}
                      >
                        {merchantLabel} · {formatMoney(dup.first.amountMinor)}
                      </Text>
                      <Text
                        style={{ color: palette.textMuted, fontSize: 12 * fontScale, marginTop: 2 }}
                      >
                        {formatDate(dup.first.occurredOn)} &amp; {formatDate(dup.second.occurredOn)}
                      </Text>
                      <View style={[styles.inlineRow, { marginTop: 8, marginBottom: 0 }]}>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            setSearchQuery(merchantLabel);
                            setTxSubView('ledger');
                            setActiveTab('transactions');
                          }}
                          style={[
                            styles.touchChipBtn,
                            { backgroundColor: palette.surface, borderColor: palette.border },
                          ]}
                        >
                          <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '600' }}>
                            Inspect in Ledger
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Dismiss duplicate alert for ${merchantLabel}`}
                          onPress={() =>
                            void dismissAnomalyKeys([key], `Marked "${merchantLabel}" as valid.`)
                          }
                          style={[
                            styles.touchChipBtn,
                            { backgroundColor: palette.surface, borderColor: palette.border },
                          ]}
                        >
                          <Text style={{ color: palette.income, fontSize: 12, fontWeight: '700' }}>
                            Dismiss (Correct)
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}

              <View style={[styles.rowBetween, { marginTop: 14, marginBottom: 6 }]}>
                <Text style={{ color: palette.text, fontWeight: '700', fontSize: 14 * fontScale }}>
                  Unusual Spend Amounts ({visibleAnomalies.unusualAmounts.length})
                </Text>
                {visibleAnomalies.unusualAmounts.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      void dismissAnomalyKeys(
                        visibleAnomalies.unusualAmounts.map((u) =>
                          buildUnusualAlertKey(u.transaction.id),
                        ),
                        'All unusual amount alerts dismissed.',
                      )
                    }
                    style={[
                      styles.touchChipBtn,
                      { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                    ]}
                  >
                    <Text style={{ color: palette.text, fontSize: 12, fontWeight: '600' }}>
                      Dismiss All
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              {visibleAnomalies.unusualAmounts.length === 0 ? (
                <Text style={{ color: palette.textMuted, fontSize: 12 * fontScale }}>
                  No unusual amount alerts.
                </Text>
              ) : (
                visibleAnomalies.unusualAmounts.map((u) => {
                  const key = buildUnusualAlertKey(u.transaction.id);
                  const label = u.transaction.merchant || u.transaction.note || 'Expense';
                  return (
                    <View
                      key={key}
                      style={[
                        styles.subCard,
                        { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                      ]}
                    >
                      <Text
                        style={{ color: palette.text, fontWeight: '700', fontSize: 13 * fontScale }}
                      >
                        {label} · {formatMoney(u.transaction.amountMinor)}
                      </Text>
                      <Text
                        style={{ color: palette.textMuted, fontSize: 12 * fontScale, marginTop: 2 }}
                      >
                        {formatDate(u.transaction.occurredOn)} · Typical ~
                        {formatMoney(u.medianMinor)}
                      </Text>
                      <View style={[styles.inlineRow, { marginTop: 8, marginBottom: 0 }]}>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            setSearchQuery(label);
                            setTxSubView('ledger');
                            setActiveTab('transactions');
                          }}
                          style={[
                            styles.touchChipBtn,
                            { backgroundColor: palette.surface, borderColor: palette.border },
                          ]}
                        >
                          <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '600' }}>
                            Inspect in Ledger
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Dismiss unusual alert for ${label}`}
                          onPress={() =>
                            void dismissAnomalyKeys([key], `Dismissed alert for "${label}".`)
                          }
                          style={[
                            styles.touchChipBtn,
                            { backgroundColor: palette.surface, borderColor: palette.border },
                          ]}
                        >
                          <Text style={{ color: palette.income, fontSize: 12, fontWeight: '700' }}>
                            Dismiss (Correct)
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </ScrollView>
        )}

        {activeTab === 'subscriptions' && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <MobileSubscriptionManager
              detections={dashboardQuery.data?.anomalies.subscriptions ?? []}
              settings={settingsQuery.data ?? {}}
              palette={palette}
              onSaved={() => void qc.invalidateQueries({ queryKey: ['settings'] })}
              onError={reportError}
            />
          </ScrollView>
        )}

        {(activeTab === 'import-export' || activeTab === 'sync-backup') && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 8 }}>
                Cloud Sync
              </Text>
              {authStateQuery.data?.signedIn ? (
                <View>
                  <Text style={{ color: palette.textMuted, marginBottom: 8 }}>
                    Signed in as {authStateQuery.data.email ?? 'User'}
                  </Text>
                  <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                    <View style={styles.flex1}>
                      <Text style={{ color: palette.text, fontWeight: '600' }}>
                        Auto-sync in background
                      </Text>
                      <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                        Syncs automatically on launch, foreground, edits, and every 25s
                      </Text>
                    </View>
                    <Switch
                      accessibilityLabel="Auto-sync in background"
                      value={settingsQuery.data?.auto_sync_enabled !== 'false'}
                      onValueChange={async (nextVal) => {
                        try {
                          await bridge.settings.set(
                            'auto_sync_enabled',
                            nextVal ? 'true' : 'false',
                          );
                          await qc.invalidateQueries({ queryKey: ['settings'] });
                          setStatusMessage(
                            nextVal
                              ? 'Automatic background sync enabled.'
                              : 'Automatic background sync paused.',
                          );
                        } catch (err) {
                          reportError(err);
                        }
                      }}
                    />
                  </View>
                  <View style={styles.inlineRow}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={async () => {
                        try {
                          const res = await bridge.sync.syncNow();
                          await qc.invalidateQueries();
                          setStatusMessage(`Synced: ${res.pushed} pushed, ${res.pulled} pulled.`);
                        } catch (err) {
                          reportError(err);
                        }
                      }}
                      style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
                    >
                      <Text style={{ color: palette.primaryText, fontWeight: '700' }}>
                        Sync Now
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={async () => {
                        try {
                          await bridge.auth.signOut();
                          await qc.invalidateQueries({ queryKey: ['auth-state'] });
                          setStatusMessage('Signed out.');
                        } catch (err) {
                          reportError(err);
                        }
                      }}
                      style={[styles.tabPill, { backgroundColor: palette.surfaceMuted }]}
                    >
                      <Text style={{ color: palette.text }}>Sign Out</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View>
                  <TextInput
                    placeholder="Email"
                    placeholderTextColor={palette.textMuted}
                    value={authEmail}
                    onChangeText={setAuthEmail}
                    style={[styles.input, { borderColor: palette.border, color: palette.text }]}
                  />
                  <TextInput
                    placeholder="Password (min 8 chars)"
                    secureTextEntry
                    placeholderTextColor={palette.textMuted}
                    value={authPassword}
                    onChangeText={setAuthPassword}
                    style={[styles.input, { borderColor: palette.border, color: palette.text }]}
                  />
                  <View style={styles.inlineRow}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={async () => {
                        try {
                          await bridge.auth.signIn(authEmail, authPassword);
                          await qc.invalidateQueries({ queryKey: ['auth-state'] });
                          setStatusMessage('Signed in.');
                        } catch (err) {
                          reportError(err);
                        }
                      }}
                      style={[
                        styles.primaryBtn,
                        styles.flex1,
                        { backgroundColor: palette.primary },
                      ]}
                    >
                      <Text
                        style={{
                          color: palette.primaryText,
                          textAlign: 'center',
                          fontWeight: '700',
                        }}
                      >
                        Sign In
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={async () => {
                        try {
                          await bridge.auth.signUp(authEmail, authPassword);
                          await qc.invalidateQueries({ queryKey: ['auth-state'] });
                          setStatusMessage('Account created & signed in.');
                        } catch (err) {
                          reportError(err);
                        }
                      }}
                      style={[
                        styles.tabPill,
                        styles.flex1,
                        { backgroundColor: palette.surfaceMuted },
                      ]}
                    >
                      <Text style={{ color: palette.text, textAlign: 'center', fontWeight: '600' }}>
                        Sign Up
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>

            {renderCsvCard()}

            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 8 }}>
                Encrypted Backup &amp; Restore
              </Text>
              <TextInput
                placeholder="Passphrase (min 6 chars)"
                secureTextEntry
                placeholderTextColor={palette.textMuted}
                value={backupPassphrase}
                onChangeText={setBackupPassphrase}
                style={[styles.input, { borderColor: palette.border, color: palette.text }]}
              />
              <TextInput
                placeholder="Backup base64 payload"
                placeholderTextColor={palette.textMuted}
                value={backupPayload}
                onChangeText={setBackupPayload}
                style={[styles.input, { borderColor: palette.border, color: palette.text }]}
              />
              <View style={styles.inlineRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    try {
                      const b64 = await bridge.backup.exportBase64(backupPassphrase);
                      setBackupPayload(b64);
                      await bridge.settings.set('last_backup_exported_at', String(Date.now()));
                      await qc.invalidateQueries({ queryKey: ['settings'] });
                      setStatusMessage('Encrypted backup exported.');
                    } catch (err) {
                      reportError(err);
                    }
                  }}
                  style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
                >
                  <Text style={{ color: palette.primaryText, fontWeight: '700' }}>Export</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    try {
                      const res = await bridge.backup.restoreBase64(
                        backupPayload,
                        backupPassphrase,
                      );
                      await qc.invalidateQueries();
                      setStatusMessage(`Restored ${res.transactions} transactions.`);
                    } catch (err) {
                      reportError(err);
                    }
                  }}
                  style={[styles.tabPill, { backgroundColor: palette.surfaceMuted }]}
                >
                  <Text style={{ color: palette.text, fontWeight: '600' }}>Restore</Text>
                </Pressable>
              </View>
            </View>

            <MobileSyncConflictAndPairingCard
              bridge={bridge}
              palette={palette}
              conflictWarnings={syncSnap?.conflictWarnings ?? []}
              onStatus={setStatusMessage}
              onError={reportError}
            />
          </ScrollView>
        )}

        {activeTab === 'finance-chat' && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={{ color: palette.text, fontWeight: '700', fontSize: 18 * fontScale }}>
                Finance Chat
              </Text>
              <View style={styles.inlineRow}>
                <TextInput
                  value={chatQuestion}
                  onChangeText={setChatQuestion}
                  placeholder="Ask about your finances"
                  placeholderTextColor={palette.textMuted}
                  style={[
                    styles.input,
                    styles.flex1,
                    { borderColor: palette.border, color: palette.text },
                  ]}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    if (!chatQuestion.trim()) return;
                    const res = await bridge.ai.askChat(chatQuestion);
                    setChatAnswer(res.answer);
                  }}
                  style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
                >
                  <Text style={{ color: palette.primaryText, fontWeight: '700' }}>Ask</Text>
                </Pressable>
              </View>
              {chatAnswer ? (
                <Text style={{ color: palette.text, marginTop: 8 }}>{chatAnswer}</Text>
              ) : null}
            </View>
          </ScrollView>
        )}

        {activeTab === 'insights' && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <MonthSwitcher
              month={selectedMonth}
              onChange={setSelectedMonth}
              palette={palette}
              fontScale={fontScale}
            />
            <MobileSubscriptionManager
              detections={dashboardQuery.data?.anomalies.subscriptions ?? []}
              settings={settingsQuery.data ?? {}}
              palette={palette}
              onSaved={() => void qc.invalidateQueries({ queryKey: ['settings'] })}
              onError={reportError}
            />
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <View style={[styles.rowBetween, { marginBottom: 8 }]}>
                <Text style={{ color: palette.text, fontWeight: '700', fontSize: 15 * fontScale }}>
                  Monthly Summary ({selectedMonth})
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    try {
                      const res = await bridge.ai.generateMonthlySummary(selectedMonth);
                      setSummaryText(res.text);
                      if (!summaryReviewedMonths.includes(selectedMonth)) {
                        await bridge.settings.set(
                          'summary_reviewed_months',
                          [...summaryReviewedMonths, selectedMonth].join(','),
                        );
                        await qc.invalidateQueries({ queryKey: ['settings'] });
                      }
                    } catch (err) {
                      reportError(err);
                    }
                  }}
                  style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
                >
                  <Text style={{ color: palette.primaryText, fontWeight: '700', fontSize: 12 }}>
                    Generate Summary
                  </Text>
                </Pressable>
              </View>
              {summaryText ? (
                <Text style={{ color: palette.text, lineHeight: 20, fontSize: 13 * fontScale }}>
                  {summaryText}
                </Text>
              ) : (
                <Text style={{ color: palette.textMuted, fontSize: 12 * fontScale }}>
                  Tap Generate Summary to build an offline-first narrative from aggregated monthly
                  totals.
                </Text>
              )}
            </View>

            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text
                style={{
                  color: palette.text,
                  fontWeight: '700',
                  marginBottom: 8,
                  fontSize: 15 * fontScale,
                }}
              >
                Chat with Your Finances
              </Text>
              <View style={styles.inlineRow}>
                <TextInput
                  placeholder="Ask e.g. What are my balances or top merchants?"
                  placeholderTextColor={palette.textMuted}
                  value={chatQuestion}
                  onChangeText={setChatQuestion}
                  style={[
                    styles.input,
                    styles.flex1,
                    { borderColor: palette.border, color: palette.text, marginBottom: 0 },
                  ]}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => {
                    if (!chatQuestion.trim()) return;
                    try {
                      const res = await bridge.ai.askChat(chatQuestion);
                      setChatAnswer(res.answer);
                    } catch (err) {
                      reportError(err);
                    }
                  }}
                  style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
                >
                  <Text style={{ color: palette.primaryText, fontWeight: '700' }}>Ask</Text>
                </Pressable>
              </View>
              {chatAnswer ? (
                <Text
                  style={{
                    color: palette.text,
                    marginTop: 8,
                    lineHeight: 20,
                    fontSize: 13 * fontScale,
                  }}
                >
                  {chatAnswer}
                </Text>
              ) : null}
            </View>

            <MobileUnderstandActSection
              month={selectedMonth}
              today={getLocalToday()}
              transactions={recentHistoryItems}
              categories={categories}
              accounts={allAccounts}
              recurringRules={recurringQuery.data ?? []}
              lockedMonths={lockedMonths}
              summaryReviewedMonths={summaryReviewedMonths}
              palette={palette}
              onStatus={setStatusMessage}
              onError={reportError}
            />
          </ScrollView>
        )}

        {activeTab === 'settings' && (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={{ color: palette.text, fontWeight: '700', marginBottom: 8 }}>
                Appearance & Accessibility
              </Text>
              <Text style={{ color: palette.textMuted, fontSize: 12 }}>Theme</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
                {(['light', 'dark', 'system'] as ThemeMode[]).map((m) => (
                  <Chip
                    key={m}
                    label={m === 'light' ? 'LATTE' : m === 'dark' ? 'MOCHA' : 'SYSTEM'}
                    selected={theme === m}
                    onPress={() => setTheme(m)}
                    palette={palette}
                    fontScale={fontScale}
                  />
                ))}
              </ScrollView>
              <Text style={{ color: palette.textMuted, fontSize: 12 }}>Text Size</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
                {([1, 1.15, 1.3] as FontScale[]).map((s) => (
                  <Chip
                    key={s}
                    label={`${Math.round(s * 100)}%`}
                    selected={fontScale === s}
                    onPress={() => setFontScale(s)}
                    palette={palette}
                    fontScale={fontScale}
                  />
                ))}
              </ScrollView>
              <View style={[styles.rowBetween, { marginTop: 4 }]}>
                <Text style={{ color: palette.text }}>Cloud AI Suggestions (Opt-in)</Text>
                <Switch
                  accessibilityLabel="Enable Cloud AI"
                  value={settingsQuery.data?.ai_cloud_enabled === 'true'}
                  onValueChange={async (checked) => {
                    try {
                      await bridge.settings.set('ai_cloud_enabled', checked ? 'true' : 'false');
                      await qc.invalidateQueries({ queryKey: ['settings'] });
                    } catch (err) {
                      reportError(err);
                    }
                  }}
                />
              </View>
            </View>

            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <View style={styles.rowBetween}>
                <View style={styles.flex1}>
                  <Text style={{ color: palette.text, fontWeight: '700' }}>
                    Cloud Sync, CSV &amp; Backups
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                    {authStateQuery.data?.signedIn
                      ? `Signed in as ${authStateQuery.data.email ?? 'User'}`
                      : 'Sign in, import CSV, or export encrypted backups'}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setActiveTab('sync-backup')}
                  style={[
                    styles.touchChipBtn,
                    { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                  ]}
                >
                  <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>
                    Open
                  </Text>
                </Pressable>
              </View>
            </View>

            <MobileTrustSettingsSection
              settings={settingsQuery.data ?? {}}
              signedIn={Boolean(authStateQuery.data?.signedIn)}
              currentDeviceId={authStateQuery.data?.deviceId ?? ''}
              onRefreshSignIn={() => setAccessRequired(true)}
              backupPayload={backupPayload}
              backupPassphrase={backupPassphrase}
              palette={palette}
              onLockNow={() => setAppLocked(true)}
              onStatus={setStatusMessage}
              onError={reportError}
            />

            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                try {
                  const res = await Updates.checkForUpdateAsync();
                  setUpdateNote(res.isAvailable ? 'Update available!' : 'App is up to date.');
                } catch (err) {
                  setUpdateNote(sanitizeErrorForReporting(err).message);
                }
              }}
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={{ color: palette.text }}>Check for OTA Updates</Text>
              {updateNote ? <Text style={{ color: palette.textMuted }}>{updateNote}</Text> : null}
            </Pressable>
          </ScrollView>
        )}
      </View>

      <View
        accessibilityRole="tablist"
        accessibilityLabel="Primary navigation"
        style={[
          styles.bottomNav,
          {
            backgroundColor: palette.surface,
            borderTopColor: palette.border,
            paddingBottom: Math.max(insets.bottom, 8) + 6,
          },
        ]}
      >
        {PRIMARY_TABS.map((tab) => {
          const active = primaryTab === tab.id;
          const badge =
            tab.id === 'transactions' && inboxItems.length > 0
              ? inboxItems.length
              : tab.id === 'insights' && activeAlertCount > 0
                ? activeAlertCount
                : 0;
          return (
            <Pressable
              key={tab.id}
              testID={`bottom-tab-${tab.id}`}
              accessibilityRole="tab"
              accessibilityLabel={badge > 0 ? `${tab.label}, ${badge} pending` : tab.label}
              accessibilityState={{ selected: active }}
              onPress={() => {
                triggerHaptic();
                setActiveTab(tab.id);
              }}
              style={[
                styles.bottomTabBtn,
                active
                  ? { backgroundColor: palette.surfaceMuted, borderColor: palette.primary }
                  : { borderColor: 'transparent' },
              ]}
            >
              <Text
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={{
                  color: active ? palette.primary : palette.textMuted,
                  fontWeight: active ? '800' : '600',
                  fontSize: 11 * Math.min(fontScale, 1.15),
                }}
                numberOfLines={1}
              >
                {tab.label}
                {badge > 0 ? ` (${badge})` : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Fast Add / Edit / Transfer Transaction Bottom Sheet */}
      <Modal visible={quickAddOpen} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: palette.surface,
                paddingBottom: Math.max(insets.bottom, 16) + 12,
              },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: palette.text }]}>
                {editingTx ? 'Edit Transaction' : 'Fast Add Transaction'}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setQuickAddOpen(false);
                  setEditingTx(null);
                }}
              >
                <Text style={{ color: palette.textMuted }}>Close</Text>
              </Pressable>
            </View>
            <ScrollView
              style={styles.sheetScroll}
              contentContainerStyle={styles.sheetScrollContent}
              keyboardShouldPersistTaps="handled"
            >
              {editingTx && editingReceiptBase64 ? (
                <View style={{ marginBottom: 8 }}>
                  <Image
                    source={{ uri: `data:image/jpeg;base64,${editingReceiptBase64}` }}
                    accessibilityLabel="Attached receipt"
                    resizeMode="contain"
                    style={{ width: '100%', height: 180 }}
                  />
                  <Pressable
                    accessibilityRole="button"
                    onPress={async () => {
                      await bridge.receipts.removeByTransactionId(editingTx.id);
                      setEditingReceiptBase64(null);
                    }}
                  >
                    <Text style={{ color: palette.expense, fontSize: 12 }}>Remove receipt</Text>
                  </Pressable>
                </View>
              ) : null}

              {!editingTx ? (
                <View>
                  <View style={styles.inlineRow}>
                    <TextInput
                      testID="mobile-nl-input"
                      placeholder='e.g. "spent 450 on Swiggy today"'
                      placeholderTextColor={palette.textMuted}
                      value={nlPhrase}
                      onChangeText={setNlPhrase}
                      style={[
                        styles.input,
                        styles.flex1,
                        { borderColor: palette.border, color: palette.text, marginBottom: 0 },
                      ]}
                    />
                    <Pressable
                      accessibilityRole="button"
                      onPress={handleQuickParse}
                      style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
                    >
                      <Text style={{ color: palette.primaryText }}>Parse</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        voiceRecognizing ? 'Stop voice entry' : 'Start voice entry'
                      }
                      onPress={async () => {
                        try {
                          if (voiceRecognizing) {
                            ExpoSpeechRecognitionModule.stop();
                            return;
                          }
                          const permission =
                            await ExpoSpeechRecognitionModule.requestPermissionsAsync();
                          if (!permission.granted) {
                            setStatusMessage('Microphone and speech permission are required.');
                            return;
                          }
                          if (!ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()) {
                            setStatusMessage(
                              'On-device speech recognition is unavailable on this device.',
                            );
                            return;
                          }
                          ExpoSpeechRecognitionModule.start({
                            lang: 'en-IN',
                            interimResults: true,
                            continuous: false,
                            requiresOnDeviceRecognition: true,
                          });
                        } catch (error) {
                          reportError(error);
                        }
                      }}
                      style={[styles.chip, { borderColor: palette.border }]}
                    >
                      <Text style={{ color: palette.primary, fontWeight: '700' }}>
                        {voiceRecognizing ? 'Stop' : 'Voice'}
                      </Text>
                    </Pressable>
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setReceiptInputOpen((prev) => !prev)}
                    style={{ marginBottom: 8 }}
                  >
                    <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '600' }}>
                      {receiptInputOpen
                        ? 'Hide Receipt Text Extractor'
                        : '+ Extract from Receipt Text'}
                    </Text>
                  </Pressable>

                  {receiptInputOpen ? (
                    <View style={{ marginBottom: 8 }}>
                      <TextInput
                        multiline
                        numberOfLines={3}
                        accessibilityLabel="Receipt text"
                        placeholder="Paste receipt text (merchant, date, total)..."
                        placeholderTextColor={palette.textMuted}
                        value={receiptText}
                        onChangeText={setReceiptText}
                        style={[
                          styles.input,
                          styles.multilineInput,
                          { borderColor: palette.border, color: palette.text },
                        ]}
                      />
                      <Pressable
                        accessibilityRole="button"
                        onPress={handleParseReceipt}
                        style={[
                          styles.chip,
                          { backgroundColor: palette.surfaceMuted, borderColor: palette.primary },
                        ]}
                      >
                        <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>
                          Extract Receipt Draft
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={[styles.chipRow, { marginBottom: 8 }]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      onPress={handleRepeatLast}
                      style={[
                        styles.chip,
                        { backgroundColor: palette.surfaceMuted, borderColor: palette.primary },
                      ]}
                    >
                      <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>
                        Repeat Last
                      </Text>
                    </Pressable>
                    {quickTemplates.map((tpl) => (
                      <View
                        key={tpl.id}
                        style={[
                          styles.chip,
                          {
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 6,
                            backgroundColor: palette.surfaceMuted,
                            borderColor: palette.border,
                          },
                        ]}
                      >
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => applyQuickTemplate(tpl)}
                        >
                          <Text style={{ color: palette.text, fontSize: 12 }}>{tpl.label}</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove template ${tpl.label}`}
                          onPress={() => handleRemoveTemplate(tpl.id)}
                        >
                          <Text style={{ color: palette.textMuted, fontSize: 12 }}>×</Text>
                        </Pressable>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              ) : null}

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
                <Chip
                  label="Expense"
                  selected={txType === 'expense'}
                  onPress={() => {
                    setTxType('expense');
                    setTxCategoryId('');
                  }}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label="Income"
                  selected={txType === 'income'}
                  onPress={() => {
                    setTxType('income');
                    setTxCategoryId('');
                  }}
                  palette={palette}
                  fontScale={fontScale}
                />
                {!editingTx ? (
                  <Chip
                    label="Transfer"
                    selected={txType === 'transfer'}
                    onPress={() => setTxType('transfer')}
                    palette={palette}
                    fontScale={fontScale}
                  />
                ) : null}
              </ScrollView>

              <TextInput
                placeholder="Amount (INR, e.g. 450 or 450+120)"
                placeholderTextColor={palette.textMuted}
                keyboardType="numbers-and-punctuation"
                value={amountInput}
                onChangeText={setAmountInput}
                style={[styles.input, { borderColor: palette.border, color: palette.text }]}
              />
              {getCalculatorPreview(amountInput) ? (
                <Text
                  style={{
                    color: palette.primary,
                    fontSize: 12,
                    fontWeight: '600',
                    marginBottom: 6,
                  }}
                >
                  = {getCalculatorPreview(amountInput)}
                </Text>
              ) : null}

              {txType !== 'transfer' ? (
                <>
                  <View style={styles.inlineRow}>
                    <TextInput
                      placeholder="Merchant"
                      placeholderTextColor={palette.textMuted}
                      value={merchantInput}
                      onChangeText={setMerchantInput}
                      style={[
                        styles.input,
                        styles.flex1,
                        { borderColor: palette.border, color: palette.text, marginBottom: 0 },
                      ]}
                    />
                    <Pressable
                      accessibilityRole="button"
                      onPress={handleSuggestCategory}
                      style={[
                        styles.chip,
                        { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                      ]}
                    >
                      <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '600' }}>
                        Suggest
                      </Text>
                    </Pressable>
                  </View>
                  {merchantSuggestions.length > 0 ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={[styles.chipRow, { marginBottom: 6 }]}
                    >
                      {merchantSuggestions.map((s) => {
                        const catLabel = s.lastCategoryId
                          ? categoryNameById.get(s.lastCategoryId)
                          : null;
                        return (
                          <Pressable
                            key={s.value}
                            accessibilityRole="button"
                            onPress={() => applyMerchantSuggestion(s)}
                            style={[
                              styles.chip,
                              {
                                backgroundColor: palette.surfaceMuted,
                                borderColor: palette.border,
                              },
                            ]}
                          >
                            <Text style={{ color: palette.text, fontSize: 11 }}>
                              {s.value} · {formatMoney(s.lastAmountMinor)}
                              {catLabel ? ` · ${catLabel}` : ''}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  ) : null}
                </>
              ) : null}

              {accounts.length > 0 ? (
                <>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                    {txType === 'transfer' ? 'From Account' : 'Account'}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.chipRow}
                  >
                    {accounts.map((a) => (
                      <Chip
                        key={a.id}
                        label={a.name}
                        selected={defaultAccountId === a.id}
                        onPress={() => setTxAccountId(a.id)}
                        palette={palette}
                        fontScale={fontScale}
                      />
                    ))}
                  </ScrollView>
                </>
              ) : null}

              {txType === 'transfer' && !editingTx ? (
                <>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>To Account</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.chipRow}
                  >
                    {accounts.map((a) => (
                      <Chip
                        key={a.id}
                        label={a.name}
                        selected={defaultToAccountId === a.id}
                        onPress={() => setTxToAccountId(a.id)}
                        palette={palette}
                        fontScale={fontScale}
                      />
                    ))}
                  </ScrollView>
                </>
              ) : (
                <>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: palette.textMuted, fontSize: 12 * fontScale }}>
                      Step 1 Primary → Step 2 Sub-category
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setInlineSubCatOpen((prev) => !prev);
                        if (!inlineSubCatParentId) {
                          setInlineSubCatParentId(modalParentCategories[0]?.id ?? '');
                        }
                      }}
                    >
                      <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '600' }}>
                        {inlineSubCatOpen ? 'Cancel Sub-category' : '+ New Sub-category'}
                      </Text>
                    </Pressable>
                  </View>
                  <MobileCategoryPicker
                    categories={categories}
                    kind={effectiveModalKind}
                    value={defaultCategoryId}
                    onChange={(id) => {
                      setTxCategoryId(id);
                      setCategoryTouched(true);
                      setSuggestedCategoryHint(null);
                    }}
                    palette={palette}
                    fontScale={fontScale}
                    label="Category"
                    testIDPrefix="fast-add-cat"
                  />

                  {suggestedCategoryHint ? (
                    <Text style={{ color: palette.primary, fontSize: 11, marginBottom: 6 }}>
                      {suggestedCategoryHint}
                    </Text>
                  ) : null}

                  {inlineSubCatOpen ? (
                    <View
                      style={[
                        styles.card,
                        {
                          padding: 10,
                          marginBottom: 8,
                          backgroundColor: palette.surfaceMuted,
                          borderColor: palette.border,
                        },
                      ]}
                    >
                      <Text style={{ color: palette.textMuted, fontSize: 11, marginBottom: 4 }}>
                        Select Main Category
                      </Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        style={styles.chipRow}
                      >
                        {modalParentCategories.map((p) => (
                          <Chip
                            key={p.id}
                            label={p.name}
                            selected={
                              (inlineSubCatParentId || modalParentCategories[0]?.id || '') === p.id
                            }
                            onPress={() => setInlineSubCatParentId(p.id)}
                            palette={palette}
                            fontScale={fontScale}
                          />
                        ))}
                      </ScrollView>
                      <View style={[styles.inlineRow, { marginBottom: 0, marginTop: 4 }]}>
                        <TextInput
                          placeholder="Sub-category name"
                          placeholderTextColor={palette.textMuted}
                          value={inlineSubCatName}
                          onChangeText={setInlineSubCatName}
                          style={[
                            styles.input,
                            styles.flex1,
                            { borderColor: palette.border, color: palette.text, marginBottom: 0 },
                          ]}
                        />
                        <Pressable
                          accessibilityRole="button"
                          onPress={async () => {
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
                              setStatusMessage(`Created sub-category "${created.name}".`);
                            } catch (err) {
                              reportError(err);
                            }
                          }}
                          style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
                        >
                          <Text
                            style={{ color: palette.primaryText, fontWeight: '700', fontSize: 12 }}
                          >
                            Add
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : null}
                </>
              )}

              <View style={[styles.chipRow, { flexDirection: 'row', gap: 8, marginBottom: 6 }]}>
                <Chip
                  label="Today"
                  selected={occurredOnInput === getLocalToday()}
                  onPress={() => setOccurredOnInput(getLocalToday())}
                  palette={palette}
                  fontScale={fontScale}
                />
                <Chip
                  label="Yesterday"
                  selected={occurredOnInput === getLocalYesterday()}
                  onPress={() => setOccurredOnInput(getLocalYesterday())}
                  palette={palette}
                  fontScale={fontScale}
                />
              </View>

              <View style={styles.inlineRow}>
                <TextInput
                  placeholder="Date YYYY-MM-DD"
                  placeholderTextColor={palette.textMuted}
                  value={occurredOnInput}
                  onChangeText={setOccurredOnInput}
                  style={[
                    styles.input,
                    styles.flex1,
                    { borderColor: palette.border, color: palette.text },
                  ]}
                />
                <TextInput
                  placeholder="Note (optional)"
                  placeholderTextColor={palette.textMuted}
                  value={txNote}
                  onChangeText={setTxNote}
                  style={[
                    styles.input,
                    styles.flex1,
                    { borderColor: palette.border, color: palette.text },
                  ]}
                />
              </View>
              {noteSuggestions.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={[styles.chipRow, { marginBottom: 8 }]}
                >
                  {noteSuggestions.map((s) => (
                    <Pressable
                      key={s.value}
                      accessibilityRole="button"
                      onPress={() => applyNoteSuggestion(s)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: palette.surfaceMuted,
                          borderColor: palette.border,
                        },
                      ]}
                    >
                      <Text style={{ color: palette.text, fontSize: 11 }}>
                        {s.value} · {formatMoney(s.lastAmountMinor)}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
            </ScrollView>

            <View style={[styles.inlineRow, { marginBottom: 0, paddingTop: 6 }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setQuickAddOpen(false);
                  setEditingTx(null);
                }}
                style={[styles.tabPill, { backgroundColor: palette.surfaceMuted }]}
              >
                <Text style={{ color: palette.text }}>Cancel</Text>
              </Pressable>
              <Pressable
                testID="mobile-save-tx-btn"
                accessibilityRole="button"
                onPress={handleQuickSave}
                style={[styles.primaryBtn, styles.flex1, { backgroundColor: palette.primary }]}
              >
                <Text
                  style={{ color: palette.primaryText, textAlign: 'center', fontWeight: '700' }}
                >
                  {editingTx ? 'Update Transaction' : 'Save Transaction'}
                </Text>
              </Pressable>
              {!editingTx && txType !== 'transfer' ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={handlePinTemplate}
                  style={[
                    styles.tabPill,
                    {
                      backgroundColor: palette.surfaceMuted,
                      borderColor: palette.border,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <Text style={{ color: palette.primary, fontWeight: '600', fontSize: 12 }}>
                    Pin
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>

      {/* Mobile Quick Actions & Shortcuts Cheat Sheet Modal (E-10) */}
      <Modal visible={helpModalOpen} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: palette.surface,
                paddingBottom: Math.max(insets.bottom, 20) + 14,
              },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: palette.text }]}>Quick Actions & Gestures</Text>
              <Pressable accessibilityRole="button" onPress={() => setHelpModalOpen(false)}>
                <Text style={{ color: palette.textMuted }}>Close</Text>
              </Pressable>
            </View>
            <Text style={{ color: palette.textMuted, fontSize: 13 }}>
              • Swipe Right on a transaction row → Edit
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 13 }}>
              • Swipe Left on a transaction row → Delete (recoverable in Trash)
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 13 }}>
              • Pull Down on Home or Transactions → Sync Now
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 13 }}>
              • Top-right + Add button → Quick Add
            </Text>
            <View style={[styles.inlineRow, { marginTop: 10, flexWrap: 'wrap' }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setFontScale(nextFontScale())}
                style={[
                  styles.chip,
                  { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                ]}
              >
                <Text style={{ color: palette.text, fontWeight: '700', fontSize: 12 }}>
                  Text Size: {Math.round(fontScale * 100)}%
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setHelpModalOpen(false);
                  setActiveTab('transactions');
                  setTxSubView('trash');
                }}
                style={[
                  styles.chip,
                  { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                ]}
              >
                <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>
                  Open Trash
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setHelpModalOpen(false);
                  void handleLoadDemoData();
                }}
                style={[
                  styles.chip,
                  { backgroundColor: palette.surfaceMuted, borderColor: palette.border },
                ]}
              >
                <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>
                  Load Demo Data
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      {/* App Lock full-screen overlay (F-19, SEC-4) */}
      <MobileLockOverlay
        visible={appLocked}
        config={lockConfig}
        palette={palette}
        onUnlocked={() => setAppLocked(false)}
      />
      <MobileSplitModal
        visible={splitModalOpen}
        bridge={bridge}
        accounts={accounts}
        categories={categories}
        palette={palette}
        onClose={() => setSplitModalOpen(false)}
        onStatus={setStatusMessage}
        onError={reportError}
      />
    </SafeAreaView>
  );
}

/** Root Expo React Native application component. */
function MobileAppInner() {
  const [bridge, setBridge] = useState<TallyoClientBridge | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [initStage, setInitStage] = useState('Opening local storage');
  const [initAttempt, setInitAttempt] = useState(0);
  const [resettingDb, setResettingDb] = useState(false);

  useEffect(() => {
    let active = true;
    let currentStage = 'Opening local storage';
    setInitError(null);
    setInitStage(currentStage);

    (async () => {
      const executor = await createExpoSqliteExecutor('tallyo.db');
      if (!active) {
        await executor.close().catch(() => undefined);
        return;
      }
      currentStage = 'Applying database updates';
      if (active) setInitStage(currentStage);
      const connection = createSqliteConnection(executor);

      currentStage = 'Starting local ledger';
      if (active) setInitStage(currentStage);
      const b = await createMobileBridge({
        connection,
        apiBaseUrl: process.env.EXPO_PUBLIC_API_URL ?? 'https://tallyo-livid.vercel.app',
        keyStorage: mobileSecureKeychain,
      });
      if (active) {
        setBridge(b);
      } else {
        await connection.close().catch(() => undefined);
      }
    })().catch((err) => {
      const safe = sanitizeErrorForReporting(err);
      console.error('Mobile init failed:', safe);
      if (active) {
        setInitError(`${currentStage}: ${safe.message || 'Unexpected startup failure.'}`);
      }
    });
    return () => {
      active = false;
    };
  }, [initAttempt]);

  if (initError) {
    return (
      <SafeAreaView
        edges={['top', 'bottom', 'left', 'right']}
        style={[styles.loading, { backgroundColor: '#1a120e', paddingHorizontal: 24 }]}
      >
        <StatusBar barStyle="light-content" />
        <View
          style={{
            width: '100%',
            maxWidth: 420,
            backgroundColor: '#241812',
            borderColor: '#4a362a',
            borderWidth: 1,
            borderRadius: 16,
            padding: 20,
            gap: 12,
          }}
        >
          <Text style={{ color: '#e4c98a', fontSize: 20, fontWeight: '700' }}>
            Could not start Tallyo
          </Text>
          <Text style={{ color: '#f4eadb', fontSize: 14, lineHeight: 20 }}>{initError}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry initialization"
            onPress={() => setInitAttempt((n) => n + 1)}
            style={{
              minHeight: 48,
              borderRadius: 10,
              backgroundColor: '#d4af6a',
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 16,
            }}
          >
            <Text style={{ color: '#1a120e', fontWeight: '700', fontSize: 15 }}>Retry</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reset local database and re-sync"
            disabled={resettingDb}
            onPress={() => {
              Alert.alert(
                'Reset local database?',
                'This clears un-synced local data on this device so Tallyo can re-initialize cleanly and re-sync from your account.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Reset & Retry',
                    style: 'destructive',
                    onPress: () => {
                      setResettingDb(true);
                      void resetMobileDatabase('tallyo.db').finally(() => {
                        setResettingDb(false);
                        setInitAttempt((n) => n + 1);
                      });
                    },
                  },
                ],
              );
            }}
            style={{
              minHeight: 48,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: '#d0584b',
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 16,
            }}
          >
            <Text style={{ color: '#d0584b', fontWeight: '700', fontSize: 14 }}>
              {resettingDb ? 'Resetting…' : 'Reset Local Database'}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (!bridge) {
    return (
      <SafeAreaView
        edges={['top', 'bottom', 'left', 'right']}
        style={[styles.loading, { backgroundColor: '#1a120e', paddingHorizontal: 24 }]}
      >
        <StatusBar barStyle="light-content" />
        <Text style={{ color: '#f4eadb', fontSize: 16, fontWeight: '600' }}>
          Initializing Tallyo...
        </Text>
        <Text style={{ color: '#9c8872', fontSize: 13, marginTop: 6 }}>{initStage}</Text>
      </SafeAreaView>
    );
  }

  return (
    <ShareIntentProvider>
      <QueryClientProvider client={queryClient}>
        <TallyoBridgeProvider bridge={bridge}>
          <MobileShell />
        </TallyoBridgeProvider>
      </QueryClientProvider>
    </ShareIntentProvider>
  );
}

/** Root Expo React Native application component. */
export function MobileApp() {
  return (
    <SafeAreaProvider>
      <MobileAppInner />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex1: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerBtn: {
    minWidth: 44,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAddBtn: {
    minWidth: 68,
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subNavBar: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  bottomNav: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 6,
  },
  bottomTabBtn: {
    flex: 1,
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  touchChipBtn: {
    minHeight: 44,
    minWidth: 52,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subCard: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 8,
  },
  title: { fontSize: 20, fontWeight: '700' },
  tabBar: { maxHeight: 52, paddingHorizontal: 12, paddingVertical: 8 },
  tabPill: {
    minHeight: 44,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginRight: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 0 },
  scrollContent: { paddingBottom: 32 },
  card: { padding: 16, borderRadius: 14, borderWidth: 1, marginBottom: 14 },
  rowCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
    gap: 10,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowRight: { alignItems: 'flex-end', gap: 6 },
  actionLinks: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 10,
  },
  multilineInput: { minHeight: 88, textAlignVertical: 'top' },
  inlineRow: { flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 12 },
  chipRow: { flexDirection: 'row', marginVertical: 6 },
  chip: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginRight: 8,
    alignSelf: 'flex-start',
    justifyContent: 'center',
  },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sectionGap: { marginTop: 6 },
  progressTrack: { height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 10 },
  progressFill: { height: 8, borderRadius: 4 },
  primaryBtn: {
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '90%',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 24,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    gap: 10,
  },
  sheetScroll: { flexShrink: 1 },
  sheetScrollContent: { gap: 10, paddingBottom: 8 },
});
