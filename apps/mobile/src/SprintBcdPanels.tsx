import { useState } from 'react';
import * as Notifications from 'expo-notifications';
import * as ImagePicker from 'expo-image-picker';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  buildWeeklyDigest,
  buildSpendingTrends,
  enqueueInboxItems,
  evaluateMonthCloseChecklist,
  formatDate,
  formatMoney,
  formatRecoveryKeyFromHex,
  getBackupHealth,
  hashSecretWithSalt,
  isPassphraseValidFormat,
  normalizeRecoveryKeyInput,
  parseAppLockConfigJson,
  parseSubscriptionPlansJson,
  parseMoney,
  removeInboxItem,
  runAskTallyoQuery,
  serializeAppLockConfigJson,
  serializeLockedMonthsJson,
  serializeReviewInboxJson,
  suggestMonthlyBudgets,
  toggleLockedMonth,
  upsertSubscriptionPlan,
  verifySecretHash,
  type Account,
  type AppLockConfig,
  type Category,
  type RecurringRule,
  type ReviewInboxItem,
  type Transaction,
  type SubscriptionDetection,
} from '@tallyo/core';
import { useSyncStatus, useTallyoBridge } from '@tallyo/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';

interface MobilePalette {
  bg: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  income: string;
  expense: string;
  warning: string;
}

function randomHex16(): string {
  const arr = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i++) arr[i] = (Date.now() + i * 37) & 0xff;
  }
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Mobile full-screen App Lock modal with passphrase + Recovery Key unlock (F-19, SEC-4). */
export function MobileLockOverlay(props: {
  visible: boolean;
  config: AppLockConfig;
  palette: MobilePalette;
  onUnlocked: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [passphrase, setPassphrase] = useState('');
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!props.visible) return null;

  async function handleUnlock() {
    setError(null);
    const ok = recoveryMode
      ? await verifySecretHash(
          normalizeRecoveryKeyInput(recoveryInput),
          props.config.recoveryKeySalt,
          props.config.recoveryKeyHash,
        )
      : await verifySecretHash(
          passphrase,
          props.config.passphraseSalt,
          props.config.passphraseHash,
        );
    if (!ok) {
      setError(recoveryMode ? 'Invalid recovery key.' : 'Incorrect passphrase.');
      return;
    }
    setPassphrase('');
    setRecoveryInput('');
    props.onUnlocked();
  }

  return (
    <Modal visible={props.visible} animationType="fade" transparent={false}>
      <View
        style={[
          styles.lockScreen,
          {
            backgroundColor: props.palette.bg,
            paddingTop: Math.max(insets.top, 20),
            paddingBottom: Math.max(insets.bottom, 20),
          },
        ]}
      >
        <View
          style={[
            styles.card,
            {
              backgroundColor: props.palette.surface,
              borderColor: props.palette.border,
              width: '100%',
            },
          ]}
        >
          <Text style={{ color: props.palette.primary, fontSize: 22, fontWeight: '700' }}>
            Tallyo Locked
          </Text>
          <Text style={{ color: props.palette.textMuted, fontSize: 12, marginVertical: 8 }}>
            Enter your {recoveryMode ? 'one-time recovery key' : 'passphrase'} to unlock.
          </Text>
          <TextInput
            secureTextEntry={!recoveryMode}
            placeholder={recoveryMode ? 'XXXX-XXXX-...' : 'Passphrase'}
            placeholderTextColor={props.palette.textMuted}
            value={recoveryMode ? recoveryInput : passphrase}
            onChangeText={recoveryMode ? setRecoveryInput : setPassphrase}
            style={[styles.input, { borderColor: props.palette.border, color: props.palette.text }]}
          />
          {error ? (
            <Text style={{ color: props.palette.expense, fontSize: 12 }}>{error}</Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => void handleUnlock()}
            style={[styles.primaryBtn, { backgroundColor: props.palette.primary, marginTop: 8 }]}
          >
            <Text
              style={{ color: props.palette.primaryText, textAlign: 'center', fontWeight: '700' }}
            >
              Unlock
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setRecoveryMode((p) => !p);
              setError(null);
            }}
            style={{ marginTop: 12 }}
          >
            <Text style={{ color: props.palette.primary, textAlign: 'center', fontSize: 12 }}>
              {recoveryMode ? 'Use Passphrase Instead' : 'Forgot Passphrase? Use Recovery Key'}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** Mobile Review Inbox + On-device SMS/UPI & Share parser tab (F-01, F-02, F-03). */
export function MobileInboxTab(props: {
  items: readonly ReviewInboxItem[];
  categories: readonly Category[];
  lockedMonths: readonly string[];
  defaultAccountId: string;
  recurringRules: readonly RecurringRule[];
  palette: MobilePalette;
  onStatus: (msg: string) => void;
  onError: (err: unknown) => void;
  today: string;
}) {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();
  const [alertInput, setAlertInput] = useState('');
  const [editingItem, setEditingItem] = useState<ReviewInboxItem | null>(null);
  const catNameById = new Map(props.categories.map((c) => [c.id, c.name]));

  async function saveQueue(next: ReviewInboxItem[]) {
    await bridge.settings.set('review_inbox_items', serializeReviewInboxJson(next));
    await qc.invalidateQueries({ queryKey: ['settings'] });
  }

  async function queueDueRecurring() {
    const due = props.recurringRules.filter(
      (rule) => !rule.deletedAt && rule.nextDueOn <= props.today,
    );
    const drafts: ReviewInboxItem[] = due.map((rule) => ({
      id: `inb-rec-${rule.id}-${rule.nextDueOn}`,
      source: 'recurring',
      createdAt: Date.now(),
      type: rule.template.amountMinor < 0 ? 'expense' : 'income',
      amountMinor: Math.abs(rule.template.amountMinor),
      merchant: rule.template.merchant ?? rule.template.note ?? 'Recurring item',
      occurredOn: rule.nextDueOn,
      accountId: rule.template.accountId,
      categoryId: rule.template.categoryId,
      accountHint: null,
      note: rule.template.note,
      confidence: 1,
    }));
    await saveQueue(enqueueInboxItems(props.items, drafts));
    props.onStatus(`Queued ${drafts.length} due recurring draft(s) for review.`);
  }

  async function approveItem(item: ReviewInboxItem) {
    const month = item.occurredOn.slice(0, 7);
    if (props.lockedMonths.includes(month)) {
      props.onStatus(`Month ${month} is locked. Unlock in Month Close before approving.`);
      return;
    }
    if (!props.defaultAccountId && !item.accountId) {
      props.onStatus('Create an account before approving Inbox items.');
      return;
    }
    try {
      const signedMinor =
        item.type === 'expense' ? -Math.abs(item.amountMinor) : Math.abs(item.amountMinor);
      let catId = item.categoryId;
      if (!catId && item.merchant) {
        catId = (await bridge.ai.suggestCategory(item.merchant, signedMinor)).categoryId;
      }
      const created = await bridge.transactions.create({
        accountId: item.accountId ?? props.defaultAccountId,
        categoryId: catId ?? null,
        amountMinor: signedMinor,
        occurredOn: item.occurredOn,
        merchant: item.merchant,
        note: item.note ?? `Source: ${item.source}`,
        source: item.source === 'receipt' ? 'receipt' : 'import',
      });
      if (item.receiptImageBase64 && bridge.receipts) {
        await bridge.receipts.attach({
          transactionId: created.id,
          imageBytesBase64: item.receiptImageBase64,
          extractedText: item.note,
        });
      }
      await saveQueue(removeInboxItem(props.items, item.id));
      await qc.invalidateQueries();
      props.onStatus(`Approved "${item.merchant}".`);
    } catch (err) {
      props.onError(err);
    }
  }

  async function saveEditedItem() {
    if (!editingItem) return;
    await saveQueue(props.items.map((item) => (item.id === editingItem.id ? editingItem : item)));
    setEditingItem(null);
    props.onStatus('Updated Inbox draft.');
  }

  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <View
        style={[
          styles.card,
          { backgroundColor: props.palette.surface, borderColor: props.palette.border },
        ]}
      >
        <Text style={{ color: props.palette.text, fontWeight: '700', marginBottom: 4 }}>
          SMS / UPI / Share Capture
        </Text>
        <Text style={{ color: props.palette.textMuted, fontSize: 11, marginBottom: 8 }}>
          Parses locally on device. Raw message text is never stored.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={async () => {
            try {
              const picked = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                base64: true,
                quality: 0.8,
                allowsEditing: false,
              });
              if (picked.canceled) return;
              const asset = picked.assets[0];
              if (!asset?.base64 || !bridge.ai.ocrReceipt) return;
              const draft = await bridge.ai.ocrReceipt(asset.base64);
              if (!draft.amountMinor) {
                props.onStatus('Could not read an amount from that receipt image.');
                return;
              }
              await saveQueue(
                enqueueInboxItems(props.items, [
                  {
                    id: `inb-recpt-${Date.now().toString(36)}`,
                    source: 'receipt',
                    createdAt: Date.now(),
                    type: 'expense',
                    amountMinor: Math.abs(draft.amountMinor),
                    merchant: draft.merchant ?? 'Receipt',
                    occurredOn: draft.occurredOn,
                    accountId: props.defaultAccountId || null,
                    categoryId: null,
                    accountHint: null,
                    note: draft.rawText.slice(0, 500),
                    confidence: 0.85,
                    receiptImageBase64: asset.base64,
                  },
                ]),
              );
              props.onStatus('Receipt draft added to Inbox for review.');
            } catch (err) {
              props.onError(err);
            }
          }}
          style={{ marginBottom: 8 }}
        >
          <Text style={{ color: props.palette.primary, fontWeight: '700', fontSize: 12 }}>
            Select Receipt Image
          </Text>
        </Pressable>
        <TextInput
          multiline
          placeholder="Paste bank SMS, UPI alert, or shared text..."
          placeholderTextColor={props.palette.textMuted}
          value={alertInput}
          onChangeText={setAlertInput}
          style={[
            styles.input,
            { borderColor: props.palette.border, color: props.palette.text, minHeight: 68 },
          ]}
        />
        <Pressable
          accessibilityRole="button"
          onPress={async () => {
            if (!alertInput.trim() || !bridge.ai.parseSmsAlert) return;
            const parsed = await bridge.ai.parseSmsAlert(alertInput);
            if (!parsed) {
              props.onStatus('No bank/UPI transaction found (OTPs & promos ignored).');
              return;
            }
            await saveQueue(
              enqueueInboxItems(props.items, [
                {
                  id: `inb-${Date.now().toString(36)}`,
                  source: 'sms',
                  createdAt: Date.now(),
                  type: parsed.type,
                  amountMinor: parsed.amountMinor,
                  merchant: parsed.merchant,
                  occurredOn: parsed.occurredOn,
                  accountId: props.defaultAccountId || null,
                  categoryId: null,
                  accountHint: parsed.accountHint,
                  note: null,
                  confidence: parsed.confidence,
                },
              ]),
            );
            setAlertInput('');
            props.onStatus('Queued extracted draft into Review Inbox.');
          }}
          style={[styles.primaryBtn, { backgroundColor: props.palette.primary }]}
        >
          <Text
            style={{ color: props.palette.primaryText, textAlign: 'center', fontWeight: '700' }}
          >
            Extract Draft to Inbox
          </Text>
        </Pressable>
      </View>

      <View style={styles.rowBetween}>
        <Text style={{ color: props.palette.text, fontWeight: '700', marginBottom: 8 }}>
          Review Queue ({props.items.length})
        </Text>
        {props.items.length > 0 ? (
          <View style={styles.inlineRow}>
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                for (const item of props.items) await approveItem(item);
              }}
            >
              <Text style={{ color: props.palette.primary, fontWeight: '700', fontSize: 12 }}>
                Approve All
              </Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => void saveQueue([])}>
              <Text style={{ color: props.palette.expense, fontWeight: '700', fontSize: 12 }}>
                Reject All
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
      <Pressable accessibilityRole="button" onPress={() => void queueDueRecurring()}>
        <Text style={{ color: props.palette.primary, fontWeight: '700', fontSize: 12 }}>
          Review Due Recurring (
          {
            props.recurringRules.filter((rule) => !rule.deletedAt && rule.nextDueOn <= props.today)
              .length
          }
          )
        </Text>
      </Pressable>

      {props.items.map((item) => (
        <View
          key={item.id}
          style={[
            styles.card,
            { backgroundColor: props.palette.surface, borderColor: props.palette.border },
          ]}
        >
          {editingItem?.id === item.id ? (
            <View style={{ gap: 8 }}>
              <TextInput
                accessibilityLabel="Draft merchant"
                value={editingItem.merchant}
                onChangeText={(merchant) => setEditingItem({ ...editingItem, merchant })}
                style={[
                  styles.input,
                  { borderColor: props.palette.border, color: props.palette.text },
                ]}
              />
              <TextInput
                accessibilityLabel="Draft amount in rupees"
                keyboardType="decimal-pad"
                value={String(editingItem.amountMinor / 100)}
                onChangeText={(value) => {
                  try {
                    setEditingItem({ ...editingItem, amountMinor: Math.abs(parseMoney(value)) });
                  } catch {
                    return;
                  }
                }}
                style={[
                  styles.input,
                  { borderColor: props.palette.border, color: props.palette.text },
                ]}
              />
              <TextInput
                accessibilityLabel="Draft date"
                placeholder="YYYY-MM-DD"
                value={editingItem.occurredOn}
                onChangeText={(occurredOn) => setEditingItem({ ...editingItem, occurredOn })}
                style={[
                  styles.input,
                  { borderColor: props.palette.border, color: props.palette.text },
                ]}
              />
              <View style={styles.inlineRow}>
                <Pressable accessibilityRole="button" onPress={() => void saveEditedItem()}>
                  <Text style={{ color: props.palette.primary, fontWeight: '700' }}>Save</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => setEditingItem(null)}>
                  <Text style={{ color: props.palette.textMuted }}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              <View style={styles.rowBetween}>
                <Text style={{ color: props.palette.text, fontWeight: '600' }}>
                  [{item.source.toUpperCase()}] {item.merchant}
                </Text>
                <Text
                  style={{
                    color: item.type === 'expense' ? props.palette.expense : props.palette.income,
                    fontWeight: '700',
                  }}
                >
                  {formatMoney(item.type === 'expense' ? -item.amountMinor : item.amountMinor)}
                </Text>
              </View>
              <Text style={{ color: props.palette.textMuted, fontSize: 11, marginVertical: 4 }}>
                {formatDate(item.occurredOn)} ·{' '}
                {item.categoryId ? (catNameById.get(item.categoryId) ?? 'Auto') : 'Auto-categorize'}
              </Text>
              <View style={styles.inlineRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setEditingItem(item)}
                  style={[styles.primaryBtn, { backgroundColor: props.palette.surfaceMuted }]}
                >
                  <Text style={{ color: props.palette.primary, fontSize: 12, fontWeight: '700' }}>
                    Edit
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void approveItem(item)}
                  style={[styles.primaryBtn, { backgroundColor: props.palette.primary }]}
                >
                  <Text
                    style={{ color: props.palette.primaryText, fontSize: 12, fontWeight: '700' }}
                  >
                    Approve
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void saveQueue(removeInboxItem(props.items, item.id))}
                >
                  <Text style={{ color: props.palette.expense, fontSize: 12 }}>Reject</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

/** Local renewal-date and notes manager for detected subscriptions (F-16). */
export function MobileSubscriptionManager(props: {
  detections: readonly SubscriptionDetection[];
  settings: Readonly<Record<string, string>>;
  palette: MobilePalette;
  onSaved: () => void;
  onError: (err: unknown) => void;
}) {
  const bridge = useTallyoBridge();
  const [drafts, setDrafts] = useState<Record<string, { renewalOn: string; note: string }>>({});
  const plans = parseSubscriptionPlansJson(props.settings.subscription_plans);
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: props.palette.surface, borderColor: props.palette.border },
      ]}
    >
      <Text style={{ color: props.palette.text, fontWeight: '700', marginBottom: 8 }}>
        Subscription Manager
      </Text>
      {props.detections.length === 0 ? (
        <Text style={{ color: props.palette.textMuted, fontSize: 12 }}>
          No recurring subscriptions detected yet.
        </Text>
      ) : (
        props.detections.map((detection) => {
          const key = detection.merchant.toLowerCase();
          const saved = plans.find((plan) => plan.merchant.toLowerCase() === key);
          const draft = drafts[key] ?? {
            renewalOn: saved?.renewalOn ?? detection.nextExpectedOn,
            note: saved?.note ?? '',
          };
          return (
            <View
              key={key}
              style={{
                borderTopWidth: 1,
                borderTopColor: props.palette.border,
                paddingTop: 8,
                marginTop: 4,
              }}
            >
              <Text style={{ color: props.palette.text, fontWeight: '600' }}>
                {detection.merchant}
              </Text>
              <TextInput
                accessibilityLabel={`${detection.merchant} renewal date`}
                placeholder="Renewal date YYYY-MM-DD"
                value={draft.renewalOn}
                onChangeText={(renewalOn) =>
                  setDrafts((value) => ({ ...value, [key]: { ...draft, renewalOn } }))
                }
                style={[
                  styles.input,
                  { borderColor: props.palette.border, color: props.palette.text },
                ]}
              />
              <TextInput
                accessibilityLabel={`${detection.merchant} subscription note`}
                placeholder="Notes"
                maxLength={500}
                value={draft.note}
                onChangeText={(note) =>
                  setDrafts((value) => ({ ...value, [key]: { ...draft, note } }))
                }
                style={[
                  styles.input,
                  { borderColor: props.palette.border, color: props.palette.text },
                ]}
              />
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  try {
                    await bridge.settings.set(
                      'subscription_plans',
                      JSON.stringify(
                        upsertSubscriptionPlan(plans, { merchant: detection.merchant, ...draft }),
                      ),
                    );
                    props.onSaved();
                  } catch (err) {
                    props.onError(err);
                  }
                }}
              >
                <Text style={{ color: props.palette.primary, fontWeight: '700', fontSize: 12 }}>
                  Save Details
                </Text>
              </Pressable>
            </View>
          );
        })
      )}
    </View>
  );
}

/** Mobile Understand & Act card bundle (F-09 Month Close, F-10 Digest, F-11 Ask Search, F-12 Budget Suggestions). */
export function MobileUnderstandActSection(props: {
  month: string;
  today: string;
  transactions: readonly Transaction[];
  categories: readonly Category[];
  accounts: readonly Account[];
  recurringRules: readonly RecurringRule[];
  lockedMonths: readonly string[];
  summaryReviewedMonths: readonly string[];
  palette: MobilePalette;
  onStatus: (msg: string) => void;
  onError: (err: unknown) => void;
}) {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();
  const [askQuery, setAskQuery] = useState('');
  const [askResult, setAskResult] = useState<ReturnType<typeof runAskTallyoQuery> | null>(null);

  const digest = buildWeeklyDigest({
    today: props.today,
    transactions: props.transactions,
    categories: props.categories,
  });
  const trends = buildSpendingTrends({
    today: props.today,
    transactions: props.transactions,
    categories: props.categories,
  });
  const suggestions = suggestMonthlyBudgets({
    targetMonth: props.month,
    transactions: props.transactions,
    categories: props.categories,
  });
  const closeStatus = evaluateMonthCloseChecklist({
    month: props.month,
    transactions: props.transactions,
    recurringRules: props.recurringRules,
    accounts: props.accounts,
    summaryReviewedMonths: props.summaryReviewedMonths,
    lockedMonths: props.lockedMonths,
    today: props.today,
  });

  return (
    <>
      <View
        style={[
          styles.card,
          { backgroundColor: props.palette.surface, borderColor: props.palette.border },
        ]}
      >
        <View style={[styles.rowBetween, { marginBottom: 10 }]}>
          <Text style={{ color: props.palette.text, fontWeight: '700', fontSize: 15 }}>
            Spending Trends
          </Text>
          <View
            style={{
              paddingHorizontal: 10,
              paddingVertical: 4,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: props.palette.primary,
              backgroundColor: props.palette.surfaceMuted,
            }}
          >
            <Text style={{ color: props.palette.primary, fontSize: 11, fontWeight: '700' }}>
              No-spend streak: {trends.noSpendStreakDays}{' '}
              {trends.noSpendStreakDays === 1 ? 'day' : 'days'}
            </Text>
          </View>
        </View>

        <Text
          style={{
            color: props.palette.textMuted,
            fontSize: 11,
            fontWeight: '700',
            textTransform: 'uppercase',
            marginBottom: 6,
          }}
        >
          Spend by weekday
        </Text>
        {(() => {
          const maxDay = Math.max(1, ...trends.weekdayPattern.map((d) => d.spentMinor));
          return (
            <View style={{ gap: 6, marginBottom: 14 }}>
              {trends.weekdayPattern.map((item) => {
                const pct = Math.max(
                  item.spentMinor > 0 ? 4 : 0,
                  Math.round((item.spentMinor / maxDay) * 100),
                );
                const isPeak = item.spentMinor > 0 && item.spentMinor === maxDay;
                return (
                  <View key={item.day} style={{ gap: 3 }}>
                    <View style={styles.rowBetween}>
                      <Text
                        style={{
                          color: isPeak ? props.palette.primary : props.palette.text,
                          fontSize: 12,
                          fontWeight: isPeak ? '700' : '500',
                        }}
                      >
                        {item.day}
                      </Text>
                      <Text
                        style={{
                          color: isPeak ? props.palette.primary : props.palette.textMuted,
                          fontSize: 12,
                          fontWeight: isPeak ? '700' : '500',
                        }}
                      >
                        {formatMoney(item.spentMinor)}
                      </Text>
                    </View>
                    <View
                      style={{
                        height: 6,
                        borderRadius: 999,
                        backgroundColor: props.palette.surfaceMuted,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          height: '100%',
                          width: `${pct}%`,
                          borderRadius: 999,
                          backgroundColor: props.palette.primary,
                          opacity: isPeak ? 1 : 0.45,
                        }}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          );
        })()}

        <Text
          style={{
            color: props.palette.textMuted,
            fontSize: 11,
            fontWeight: '700',
            textTransform: 'uppercase',
            marginBottom: 6,
          }}
        >
          Category Breakdown (6 Months)
        </Text>
        {(() => {
          const rows = [...trends.categorySeries]
            .map((item) => ({
              ...item,
              totalMinor: item.monthlyMinor.reduce((acc, v) => acc + v, 0),
              latestMinor: item.monthlyMinor[item.monthlyMinor.length - 1] ?? 0,
            }))
            .sort((a, b) => b.totalMinor - a.totalMinor)
            .slice(0, 6);
          const maxTotal = Math.max(1, ...rows.map((r) => r.totalMinor));
          return (
            <View style={{ gap: 8 }}>
              {rows.map((item) => {
                const sharePct = Math.round((item.totalMinor / maxTotal) * 100);
                return (
                  <View
                    key={item.categoryId}
                    style={{
                      paddingVertical: 6,
                      paddingHorizontal: 10,
                      borderRadius: 10,
                      backgroundColor: props.palette.surfaceMuted,
                      gap: 4,
                    }}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={{ color: props.palette.text, fontSize: 12, fontWeight: '600' }}>
                        {item.categoryName}
                      </Text>
                      <Text
                        style={{
                          color: item.totalMinor > 0 ? props.palette.primary : props.palette.textMuted,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {item.totalMinor > 0 ? formatMoney(item.totalMinor) : '—'}
                      </Text>
                    </View>
                    {item.totalMinor > 0 ? (
                      <>
                        <View
                          style={{
                            height: 4,
                            borderRadius: 999,
                            backgroundColor: props.palette.border,
                            overflow: 'hidden',
                          }}
                        >
                          <View
                            style={{
                              height: '100%',
                              width: `${Math.max(4, sharePct)}%`,
                              borderRadius: 999,
                              backgroundColor: props.palette.income,
                            }}
                          />
                        </View>
                        <Text style={{ color: props.palette.textMuted, fontSize: 11 }}>
                          This month: {formatMoney(item.latestMinor)}
                        </Text>
                      </>
                    ) : null}
                  </View>
                );
              })}
            </View>
          );
        })()}
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: props.palette.surface, borderColor: props.palette.border },
        ]}
      >
        <Text style={{ color: props.palette.text, fontWeight: '700', marginBottom: 4 }}>
          Weekly Digest
        </Text>
        <Text style={{ color: props.palette.text, fontSize: 13 }}>
          Last 7d: {formatMoney(digest.thisWeekSpentMinor)} · Prior 7d:{' '}
          {formatMoney(digest.previousWeekSpentMinor)}
        </Text>
        <Text style={{ color: props.palette.primary, fontSize: 12, marginTop: 4 }}>
          {digest.suggestion}
        </Text>
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: props.palette.surface, borderColor: props.palette.border },
        ]}
      >
        <View style={[styles.rowBetween, { marginBottom: 6 }]}>
          <Text style={{ color: props.palette.text, fontWeight: '700' }}>
            Month Close ({props.month})
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={async () => {
              if (!closeStatus.locked && !closeStatus.readyToLock) {
                props.onStatus('Complete the Month Close checklist before locking this month.');
                return;
              }
              const next = toggleLockedMonth(props.lockedMonths, props.month);
              await bridge.settings.set('locked_months', serializeLockedMonthsJson(next));
              await qc.invalidateQueries({ queryKey: ['settings'] });
              props.onStatus(
                next.includes(props.month) ? `Locked ${props.month}.` : `Unlocked ${props.month}.`,
              );
            }}
            disabled={!closeStatus.locked && !closeStatus.readyToLock}
          >
            <Text style={{ color: props.palette.primary, fontWeight: '700', fontSize: 12 }}>
              {closeStatus.locked ? 'Unlock Month' : 'Lock Month'}
            </Text>
          </Pressable>
        </View>
        <Text style={{ color: props.palette.textMuted, fontSize: 12 }}>
          Uncategorized: {closeStatus.uncategorizedCount} · Pending bills:{' '}
          {closeStatus.pendingRecurringCount}
        </Text>
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: props.palette.surface, borderColor: props.palette.border },
        ]}
      >
        <Text style={{ color: props.palette.text, fontWeight: '700', marginBottom: 6 }}>
          Ask Tallyo Search
        </Text>
        <View style={styles.inlineRow}>
          <TextInput
            placeholder='e.g. "food spend last 30 days"'
            placeholderTextColor={props.palette.textMuted}
            value={askQuery}
            onChangeText={setAskQuery}
            style={[
              styles.input,
              {
                flex: 1,
                borderColor: props.palette.border,
                color: props.palette.text,
                marginBottom: 0,
              },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (!askQuery.trim()) return;
              setAskResult(
                runAskTallyoQuery({
                  question: askQuery,
                  today: props.today,
                  transactions: props.transactions,
                  categories: props.categories,
                  accounts: props.accounts,
                }),
              );
            }}
            style={[styles.primaryBtn, { backgroundColor: props.palette.primary }]}
          >
            <Text style={{ color: props.palette.primaryText, fontWeight: '700', fontSize: 12 }}>
              Run
            </Text>
          </Pressable>
        </View>
        {askResult ? (
          <View style={{ marginTop: 8 }}>
            <Text style={{ color: props.palette.primary, fontSize: 11 }}>
              Tool: {askResult.toolDescription}
            </Text>
            <Text style={{ color: props.palette.text, fontSize: 12, marginTop: 2 }}>
              {askResult.answer}
            </Text>
          </View>
        ) : null}
      </View>

      {suggestions.length > 0 ? (
        <View
          style={[
            styles.card,
            { backgroundColor: props.palette.surface, borderColor: props.palette.border },
          ]}
        >
          <Text style={{ color: props.palette.text, fontWeight: '700', marginBottom: 6 }}>
            Budget Suggestions (3m Median)
          </Text>
          {suggestions.slice(0, 3).map((s) => (
            <View key={s.categoryId} style={[styles.rowBetween, { marginBottom: 6 }]}>
              <Text style={{ color: props.palette.text, fontSize: 12 }}>
                {s.categoryName}: {formatMoney(s.suggestedLimitMinor)}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  try {
                    await bridge.budgets.upsert({
                      categoryId: s.categoryId,
                      month: props.month,
                      limitMinor: s.suggestedLimitMinor,
                      rollover: true,
                    });
                    await qc.invalidateQueries({ queryKey: ['budgets'] });
                    props.onStatus(`Applied budget for ${s.categoryName}.`);
                  } catch (err) {
                    props.onError(err);
                  }
                }}
              >
                <Text style={{ color: props.palette.primary, fontWeight: '700', fontSize: 12 }}>
                  Apply
                </Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
    </>
  );
}

/** Mobile Trust Settings section (F-18 Backup Health + Test Restore, F-19 App Lock, F-20 Devices, F-21 Sync Health). */
export function MobileTrustSettingsSection(props: {
  settings: Readonly<Record<string, string>>;
  signedIn: boolean;
  currentDeviceId: string;
  backupPayload: string;
  backupPassphrase: string;
  palette: MobilePalette;
  onLockNow: () => void;
  onRefreshSignIn: () => void;
  onStatus: (msg: string) => void;
  onError: (err: unknown) => void;
}) {
  const bridge = useTallyoBridge();
  const qc = useQueryClient();
  const syncStatus = useSyncStatus();
  const [lockPassInput, setLockPassInput] = useState('');
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);

  const devicesQuery = useQuery({
    queryKey: ['devices', props.signedIn],
    queryFn: () => bridge.auth.listDevices(),
    enabled: props.signedIn,
  });

  const lockConfig = parseAppLockConfigJson(props.settings.app_lock_config);
  const health = getBackupHealth(props.settings.last_backup_exported_at, Date.now());
  const animationsOn = props.settings.animations_enabled !== 'false';

  return (
    <>
      <View
        style={[
          styles.card,
          { backgroundColor: props.palette.surface, borderColor: props.palette.border },
        ]}
      >
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ color: props.palette.text, fontWeight: '700' }}>
              Local Notifications
            </Text>
            <Text style={{ color: props.palette.textMuted, fontSize: 11 }}>
              Generic reminders only; no amounts or merchants.
            </Text>
          </View>
          <Switch
            accessibilityLabel="Enable local notifications"
            value={props.settings.local_notifications_enabled === 'true'}
            onValueChange={async (enabled) => {
              try {
                if (!enabled) {
                  await bridge.settings.set('local_notifications_enabled', 'false');
                  await qc.invalidateQueries({ queryKey: ['settings'] });
                  return;
                }
                if (Platform.OS === 'android') {
                  await Notifications.setNotificationChannelAsync('tallyo-reminders', {
                    name: 'Tallyo reminders',
                    importance: Notifications.AndroidImportance.DEFAULT,
                  });
                }
                const permission = await Notifications.requestPermissionsAsync();
                if (!permission.granted) {
                  props.onStatus('Notification permission was not granted.');
                  return;
                }
                await bridge.settings.set('local_notifications_enabled', 'true');
                await qc.invalidateQueries({ queryKey: ['settings'] });
              } catch (err) {
                props.onError(err);
              }
            }}
          />
        </View>
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: props.palette.surface, borderColor: props.palette.border },
        ]}
      >
        <Text style={{ color: props.palette.text, fontWeight: '700' }}>
          Backup Health &amp; Test Restore
        </Text>
        <Text
          style={{
            color: health.status === 'good' ? props.palette.income : props.palette.warning,
            fontSize: 12,
            marginVertical: 6,
          }}
        >
          {health.label}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={async () => {
            if (!props.backupPayload.trim() || !props.backupPassphrase) {
              props.onStatus('Export or paste backup payload and passphrase first.');
              return;
            }
            try {
              const res = await bridge.backup.verifyBase64(
                props.backupPayload,
                props.backupPassphrase,
              );
              props.onStatus(`Verified backup: ${res.accounts} accounts, ${res.transactions} txs.`);
            } catch (err) {
              props.onError(err);
            }
          }}
          style={[styles.primaryBtn, { backgroundColor: props.palette.surfaceMuted }]}
        >
          <Text style={{ color: props.palette.primary, textAlign: 'center', fontWeight: '700' }}>
            Test Restore (Verify Only)
          </Text>
        </Pressable>
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: props.palette.surface, borderColor: props.palette.border },
        ]}
      >
        <View style={[styles.rowBetween, { marginBottom: 8 }]}>
          <Text style={{ color: props.palette.text, fontWeight: '700' }}>
            App Lock &amp; Motion
          </Text>
          <Switch
            accessibilityLabel="Enable UI animations"
            value={animationsOn}
            onValueChange={async (v) => {
              await bridge.settings.set('animations_enabled', v ? 'true' : 'false');
              await qc.invalidateQueries({ queryKey: ['settings'] });
            }}
          />
        </View>
        <TextInput
          secureTextEntry
          placeholder="Lock passphrase (min 6 chars)"
          placeholderTextColor={props.palette.textMuted}
          value={lockPassInput}
          onChangeText={setLockPassInput}
          style={[styles.input, { borderColor: props.palette.border, color: props.palette.text }]}
        />
        <View style={styles.inlineRow}>
          <Pressable
            accessibilityRole="button"
            onPress={async () => {
              if (!isPassphraseValidFormat(lockPassInput)) {
                props.onStatus('Passphrase must be at least 6 characters.');
                return;
              }
              const passSalt = randomHex16();
              const recSalt = randomHex16();
              const rawRec = randomHex16();
              const next: AppLockConfig = {
                enabled: true,
                passphraseSalt: passSalt,
                passphraseHash: await hashSecretWithSalt(lockPassInput, passSalt),
                recoveryKeySalt: recSalt,
                recoveryKeyHash: await hashSecretWithSalt(rawRec.toUpperCase(), recSalt),
                idleTimeoutMinutes: 5,
              };
              await bridge.settings.set('app_lock_config', serializeAppLockConfigJson(next));
              await qc.invalidateQueries({ queryKey: ['settings'] });
              setLockPassInput('');
              setRecoveryKey(formatRecoveryKeyFromHex(rawRec));
              props.onStatus('App Lock enabled. Save your Recovery Key.');
            }}
            style={[styles.primaryBtn, { backgroundColor: props.palette.primary }]}
          >
            <Text style={{ color: props.palette.primaryText, fontWeight: '700', fontSize: 12 }}>
              {lockConfig.enabled ? 'Update Lock' : 'Enable Lock'}
            </Text>
          </Pressable>
          {lockConfig.enabled ? (
            <Pressable
              accessibilityRole="button"
              onPress={props.onLockNow}
              style={[styles.primaryBtn, { backgroundColor: props.palette.surfaceMuted }]}
            >
              <Text style={{ color: props.palette.primary, fontWeight: '700', fontSize: 12 }}>
                Lock Now
              </Text>
            </Pressable>
          ) : null}
        </View>
        {recoveryKey ? (
          <Text style={{ color: props.palette.warning, fontSize: 11, marginTop: 6 }}>
            Recovery Key (save offline): {recoveryKey}
          </Text>
        ) : null}
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: props.palette.surface, borderColor: props.palette.border },
        ]}
      >
        <Text style={{ color: props.palette.text, fontWeight: '700', marginBottom: 4 }}>
          Devices &amp; Sync Health
        </Text>
        <Text style={{ color: props.palette.textMuted, fontSize: 12, marginBottom: 6 }}>
          Status: {syncStatus.data?.status ?? 'offline'} · Pending:{' '}
          {syncStatus.data?.pendingCount ?? 0} · Conflicts resolved:{' '}
          {syncStatus.data?.conflictsResolved ?? 0}
        </Text>
        {(devicesQuery.data ?? []).map((d) => (
          <View key={d.id} style={[styles.rowBetween, { marginBottom: 4 }]}>
            <Text style={{ color: props.palette.text, fontSize: 12 }}>
              {d.name} ({d.platform})
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                try {
                  await bridge.auth.revokeDevice(d.id);
                  await qc.invalidateQueries({ queryKey: ['devices'] });
                  props.onStatus('Device revoked.');
                } catch (err) {
                  props.onError(err);
                }
              }}
            >
              <Text style={{ color: props.palette.expense, fontSize: 12 }}>Revoke</Text>
            </Pressable>
          </View>
        ))}
        {props.signedIn ? (
          <Pressable
            accessibilityRole="button"
            onPress={async () => {
              await bridge.auth.signOutEverywhere();
              await qc.invalidateQueries();
              props.onStatus('Signed out everywhere.');
            }}
            style={{ marginTop: 6 }}
          >
            <Text style={{ color: props.palette.expense, fontWeight: '700', fontSize: 12 }}>
              Sign Out Everywhere
            </Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={props.onRefreshSignIn}
            style={{ marginTop: 8 }}
          >
            <Text style={{ color: props.palette.primary, fontWeight: '700', fontSize: 12 }}>
              Refresh Sign In
            </Text>
          </Pressable>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingBottom: 96 },
  card: { padding: 16, borderRadius: 14, borderWidth: 1, marginBottom: 14 },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 10,
  },
  inlineRow: { flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  primaryBtn: {
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockScreen: { flex: 1, justifyContent: 'center', padding: 20 },
});
