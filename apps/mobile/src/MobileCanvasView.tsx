import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  DEFAULT_HOUSING_CATEGORY_NAMES,
  formatDate,
  formatMoney,
  parseMoneyExpression,
  type Transaction,
} from '@tallyo/core';
import {
  budgetLevel,
  getChartColors,
  getPalette,
  useExpenseCanvas,
  type ThemeName,
} from '@tallyo/ui';

type CanvasSubTab = 'summary' | 'ledger' | 'budgets' | 'housing';

interface MobileCanvasViewProps {
  activeMonth: string;
  themeName: ThemeName;
  fontScale: number;
  hideAmounts: boolean;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (id: string) => void;
  onSaveBudgetTarget: (categoryId: string, month: string, limitMinor: number) => Promise<void>;
}

const SUB_TABS: readonly { id: CanvasSubTab; label: string }[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'ledger', label: 'Ledger' },
  { id: 'budgets', label: 'Budgets' },
  { id: 'housing', label: 'Housing' },
];

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatMonthPill(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const idx = Number(monthStr) - 1;
  const label = SHORT_MONTHS[idx] ?? monthStr;
  return `${label} '${(yearStr ?? '').slice(-2)}`;
}

const displayFontFamily = Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' });

/** Interactive Monthly Expense Tracker Canvas screen for Tallyo Mobile (Mocha & Latte theme). */
export function MobileCanvasView({
  activeMonth,
  themeName,
  fontScale,
  hideAmounts,
  onEditTransaction,
  onDeleteTransaction,
  onSaveBudgetTarget,
}: MobileCanvasViewProps) {
  const [scopeMonth, setScopeMonth] = useState<string>('ALL');
  const [subTab, setSubTab] = useState<CanvasSubTab>('summary');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerCategory, setLedgerCategory] = useState('');
  const [ledgerPage, setLedgerPage] = useState(0);
  const [budgetDrafts, setBudgetDrafts] = useState<Record<string, string>>({});
  const [savingCategoryId, setSavingCategoryId] = useState<string | null>(null);

  const canvasQuery = useExpenseCanvas(scopeMonth);
  const canvas = canvasQuery.data;
  const p = getPalette(themeName);
  const chartColors = getChartColors(themeName);

  const money = (minor: number, currency?: string) =>
    hideAmounts ? '••••••' : formatMoney(minor, currency ? { currency } : undefined);

  if (canvasQuery.isLoading && !canvas) {
    return (
      <View style={styles.centerBox}>
        <Text style={{ color: p.textMuted, fontSize: 13 * fontScale }}>
          Loading Expense Canvas...
        </Text>
      </View>
    );
  }

  if (!canvas) {
    return (
      <View style={styles.centerBox}>
        <Text style={{ color: p.danger, fontSize: 13 * fontScale }}>
          Unable to load Expense Canvas.
        </Text>
      </View>
    );
  }

  const { kpis } = canvas;
  const targetBudgetMonth =
    scopeMonth === 'ALL' ? (canvas.availableMonths.at(-1) ?? activeMonth) : scopeMonth;
  const maxMonthTotal = Math.max(
    1,
    ...canvas.monthlyComparison.map((card) => card.totalSpentMinor),
  );

  const categoryColorMap = new Map(
    canvas.categoryShares.map((c, idx) => [
      c.categoryName,
      chartColors[idx % chartColors.length] ?? c.color,
    ]),
  );

  const searchLower = ledgerSearch.trim().toLowerCase();
  const filteredLedger = canvas.ledgerRows.filter((row) => {
    if (ledgerCategory && row.categoryName !== ledgerCategory) return false;
    if (!searchLower) return true;
    const desc = `${row.transaction.merchant ?? ''} ${row.transaction.note ?? ''} ${row.categoryName}`;
    return desc.toLowerCase().includes(searchLower);
  });
  const ledgerPageSize = 15;
  const totalPages = Math.max(1, Math.ceil(filteredLedger.length / ledgerPageSize));
  const safePage = Math.min(ledgerPage, totalPages - 1);
  const pagedLedger = filteredLedger.slice(
    safePage * ledgerPageSize,
    (safePage + 1) * ledgerPageSize,
  );
  const ledgerCategories = Array.from(new Set(canvas.ledgerRows.map((r) => r.categoryName))).sort();

  return (
    <ScrollView showsVerticalScrollIndicator={false}>
      {/* Scope Header & Month Pills */}
      <Text style={{ color: p.text, fontSize: 17 * fontScale, fontWeight: '700' }}>
        Monthly Expense Tracker
      </Text>
      <Text style={{ color: p.textMuted, fontSize: 11 * fontScale, marginBottom: 8 }}>
        {kpis.transactionCount} expenses
        {kpis.startDate && kpis.endDate
          ? ` · ${formatDate(kpis.startDate)} – ${formatDate(kpis.endDate)}`
          : ''}
      </Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setScopeMonth('ALL');
            setLedgerPage(0);
          }}
          style={[
            styles.pill,
            {
              backgroundColor: scopeMonth === 'ALL' ? p.accent : p.bgRaised,
              borderColor: scopeMonth === 'ALL' ? p.accent : p.borderSubtle,
            },
          ]}
        >
          <Text
            style={{
              color: scopeMonth === 'ALL' ? p.accentContrast : p.text2,
              fontSize: 12 * fontScale,
              fontWeight: '600',
            }}
          >
            All Months
          </Text>
        </Pressable>
        {canvas.availableMonths.map((m) => (
          <Pressable
            key={m}
            accessibilityRole="button"
            onPress={() => {
              setScopeMonth(m);
              setLedgerPage(0);
            }}
            style={[
              styles.pill,
              {
                backgroundColor: scopeMonth === m ? p.accent : p.bgRaised,
                borderColor: scopeMonth === m ? p.accent : p.borderSubtle,
              },
            ]}
          >
            <Text
              style={{
                color: scopeMonth === m ? p.accentContrast : p.text2,
                fontSize: 12 * fontScale,
                fontWeight: '600',
              }}
            >
              {formatMonthPill(m)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* 4 Persistent KPI Cards */}
      <View style={styles.kpiGrid}>
        <View
          style={[styles.kpiCard, { backgroundColor: p.bgSurface, borderColor: p.borderSubtle }]}
        >
          <Text style={[styles.kpiLabel, { color: p.textMuted }]}>TOTAL SPENT</Text>
          <Text
            style={[
              styles.kpiValue,
              { color: p.text, fontFamily: displayFontFamily, fontSize: 22 * fontScale },
            ]}
          >
            {money(kpis.totalSpentMinor)}
          </Text>
          <Text style={{ color: p.text2, fontSize: 11 * fontScale, marginTop: 4 }}>
            Routine: {money(kpis.routineLivingSpentMinor)}
          </Text>
        </View>

        <View
          style={[styles.kpiCard, { backgroundColor: p.bgSurface, borderColor: p.borderSubtle }]}
        >
          <Text style={[styles.kpiLabel, { color: p.textMuted }]}>DAILY AVG (EXCL. RENT)</Text>
          <Text
            style={[
              styles.kpiValue,
              { color: p.accentText, fontFamily: displayFontFamily, fontSize: 22 * fontScale },
            ]}
          >
            {money(kpis.dailyAverageExclRentMinor)}
          </Text>
          <Text style={{ color: p.text2, fontSize: 11 * fontScale, marginTop: 4 }}>
            {kpis.calendarDays} days ({kpis.loggedDatesCount} logged)
          </Text>
        </View>

        <View
          style={[styles.kpiCard, { backgroundColor: p.bgSurface, borderColor: p.borderSubtle }]}
        >
          <Text style={[styles.kpiLabel, { color: p.textMuted }]}>HIGHEST CATEGORY</Text>
          <Text
            numberOfLines={1}
            style={[
              styles.kpiValue,
              { color: p.text, fontFamily: displayFontFamily, fontSize: 18 * fontScale },
            ]}
          >
            {kpis.highestCategory?.categoryName ?? '—'}
          </Text>
          <Text style={{ color: p.accentText, fontSize: 11 * fontScale, marginTop: 4 }}>
            {kpis.highestCategory
              ? `${kpis.highestCategory.sharePercent}% · ${money(kpis.highestCategory.spentMinor)}`
              : 'No spend'}
          </Text>
        </View>

        <View
          style={[styles.kpiCard, { backgroundColor: p.bgSurface, borderColor: p.borderSubtle }]}
        >
          <Text style={[styles.kpiLabel, { color: p.textMuted }]}>PEAK EXPENSE DAY</Text>
          <Text
            style={[
              styles.kpiValue,
              { color: p.warnText, fontFamily: displayFontFamily, fontSize: 22 * fontScale },
            ]}
          >
            {kpis.peakDay ? money(kpis.peakDay.spentMinor) : '—'}
          </Text>
          <Text style={{ color: p.text2, fontSize: 11 * fontScale, marginTop: 4 }}>
            {kpis.peakDay ? formatDate(kpis.peakDay.occurredOn) : 'No expenses'}
          </Text>
        </View>
      </View>

      {/* Sub-Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
        {SUB_TABS.map((t) => (
          <Pressable
            key={t.id}
            accessibilityRole="button"
            onPress={() => setSubTab(t.id)}
            style={[
              styles.subTabBtn,
              {
                backgroundColor: subTab === t.id ? p.bgRaised : 'transparent',
                borderColor: subTab === t.id ? p.accent : p.borderSubtle,
              },
            ]}
          >
            <Text
              style={{
                color: subTab === t.id ? p.accentText : p.text2,
                fontWeight: '600',
                fontSize: 12 * fontScale,
              }}
            >
              {t.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Sub-tab 1: Summary */}
      {subTab === 'summary' && (
        <View style={styles.sectionGap}>
          <Text style={{ color: p.text, fontWeight: '700', fontSize: 15 * fontScale }}>
            Monthly Comparison
          </Text>
          {canvas.monthlyComparison.map((card) => {
            const totalPct = Math.min(
              100,
              Math.round((card.totalSpentMinor / maxMonthTotal) * 100),
            );
            const routinePct = Math.min(
              100,
              Math.round((card.livingRoutineMinor / maxMonthTotal) * 100),
            );
            return (
              <View
                key={card.month}
                style={[
                  styles.card,
                  {
                    backgroundColor: p.bgSurface,
                    borderColor: scopeMonth === card.month ? p.accent : p.borderSubtle,
                  },
                ]}
              >
                <View style={styles.rowBetween}>
                  <Text style={{ color: p.text, fontWeight: '700', fontSize: 15 * fontScale }}>
                    {card.shortLabel}
                  </Text>
                  <Pressable
                    onPress={() => {
                      setScopeMonth(card.month);
                      setLedgerPage(0);
                    }}
                  >
                    <Text
                      style={{ color: p.accentText, fontSize: 12 * fontScale, fontWeight: '600' }}
                    >
                      Focus →
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.metricRow}>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: p.text2, fontSize: 12 * fontScale }}>Total Outflow</Text>
                    <Text style={{ color: p.text, fontWeight: '600', fontSize: 12 * fontScale }}>
                      {money(card.totalSpentMinor)}
                    </Text>
                  </View>
                  <View style={[styles.barTrack, { backgroundColor: p.bgRaised }]}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${totalPct}%` as `${number}%`, backgroundColor: p.accent },
                      ]}
                    />
                  </View>
                </View>

                <View style={styles.metricRow}>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: p.text2, fontSize: 12 * fontScale }}>Living Routine</Text>
                    <Text
                      style={{ color: p.positive, fontWeight: '600', fontSize: 12 * fontScale }}
                    >
                      {money(card.livingRoutineMinor)}
                    </Text>
                  </View>
                  <View style={[styles.barTrack, { backgroundColor: p.bgRaised }]}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${routinePct}%` as `${number}%`, backgroundColor: p.positive },
                      ]}
                    />
                  </View>
                </View>

                <View style={[styles.rowBetween, { marginTop: 8 }]}>
                  <Text style={{ color: p.textMuted, fontSize: 11 * fontScale }}>
                    Daily Avg: {money(card.dailyAvgExclRentMinor)} · {card.transactionCount} tx
                  </Text>
                  <Text
                    style={{ color: p.accentText, fontSize: 11 * fontScale, fontWeight: '600' }}
                  >
                    {card.highestCategoryName ?? '—'}
                  </Text>
                </View>
              </View>
            );
          })}

          <View
            style={[styles.card, { backgroundColor: p.bgSurface, borderColor: p.borderSubtle }]}
          >
            <Text
              style={{
                color: p.text,
                fontWeight: '700',
                fontSize: 15 * fontScale,
                marginBottom: 8,
              }}
            >
              Category Totals & Share
            </Text>
            {canvas.categoryShares.map((cat, idx) => {
              const barColor = chartColors[idx % chartColors.length] ?? cat.color;
              const pct = Math.min(100, cat.sharePercent);
              return (
                <View key={cat.categoryName} style={styles.metricRow}>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: p.text, fontSize: 13 * fontScale }}>
                      {cat.categoryName}
                      {DEFAULT_HOUSING_CATEGORY_NAMES.includes(cat.categoryName)
                        ? ' · Housing'
                        : ''}
                    </Text>
                    <Text style={{ color: p.text, fontWeight: '600', fontSize: 12 * fontScale }}>
                      {money(cat.spentMinor)} ({cat.sharePercent}%)
                    </Text>
                  </View>
                  <View style={[styles.barTrack, { backgroundColor: p.bgRaised }]}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${pct}%` as `${number}%`, backgroundColor: barColor },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </View>

          <View
            style={[styles.card, { backgroundColor: p.bgSurface, borderColor: p.borderSubtle }]}
          >
            <Text
              style={{
                color: p.text,
                fontWeight: '700',
                fontSize: 15 * fontScale,
                marginBottom: 8,
              }}
            >
              Top 5 Daily Spends
            </Text>
            {canvas.topDailySpends.slice(0, 5).map((day) => (
              <View
                key={day.occurredOn}
                style={[
                  styles.rowBetween,
                  { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: p.borderSubtle },
                ]}
              >
                <Text style={{ color: p.text2, fontSize: 13 * fontScale }}>
                  {formatDate(day.occurredOn)}
                </Text>
                <Text style={{ color: p.warnText, fontWeight: '700', fontSize: 13 * fontScale }}>
                  −{money(day.spentMinor)}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Sub-tab 2: Expense Ledger */}
      {subTab === 'ledger' && (
        <View style={styles.sectionGap}>
          <TextInput
            accessibilityLabel="Search expense ledger"
            placeholder="Search description or category..."
            placeholderTextColor={p.textMuted}
            value={ledgerSearch}
            onChangeText={(txt) => {
              setLedgerSearch(txt);
              setLedgerPage(0);
            }}
            style={[
              styles.input,
              { backgroundColor: p.bgRaised, borderColor: p.border, color: p.text },
            ]}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
            <Pressable
              onPress={() => {
                setLedgerCategory('');
                setLedgerPage(0);
              }}
              style={[
                styles.pill,
                {
                  backgroundColor: ledgerCategory === '' ? p.accent : p.bgRaised,
                  borderColor: ledgerCategory === '' ? p.accent : p.borderSubtle,
                },
              ]}
            >
              <Text
                style={{
                  color: ledgerCategory === '' ? p.accentContrast : p.text2,
                  fontSize: 11 * fontScale,
                  fontWeight: '600',
                }}
              >
                All ({filteredLedger.length})
              </Text>
            </Pressable>
            {ledgerCategories.map((cat) => (
              <Pressable
                key={cat}
                onPress={() => {
                  setLedgerCategory(cat);
                  setLedgerPage(0);
                }}
                style={[
                  styles.pill,
                  {
                    backgroundColor: ledgerCategory === cat ? p.accent : p.bgRaised,
                    borderColor: ledgerCategory === cat ? p.accent : p.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={{
                    color: ledgerCategory === cat ? p.accentContrast : p.text2,
                    fontSize: 11 * fontScale,
                    fontWeight: '600',
                  }}
                >
                  {cat}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          {pagedLedger.map((row) => (
            <View
              key={row.transaction.id}
              style={[styles.card, { backgroundColor: p.bgSurface, borderColor: p.borderSubtle }]}
            >
              <View style={styles.rowBetween}>
                <View style={styles.flex1}>
                  <Text style={{ color: p.text, fontWeight: '600', fontSize: 14 * fontScale }}>
                    {row.transaction.merchant || row.transaction.note || '—'}
                  </Text>
                  <Text style={{ color: p.textMuted, fontSize: 11 * fontScale }}>
                    {formatDate(row.occurredOn)} · {row.categoryName}
                    {row.isSameDayContinuation ? ' · same day' : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: p.text, fontWeight: '700', fontSize: 14 * fontScale }}>
                    −{money(row.amountSpentMinor, row.transaction.currency)}
                  </Text>
                  {row.dayTotalMinor !== null ? (
                    <Text style={{ color: p.accentText, fontSize: 11 * fontScale }}>
                      Day Total: {money(row.dayTotalMinor)}
                    </Text>
                  ) : null}
                </View>
              </View>
              <View style={[styles.rowBetween, { marginTop: 8 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 99,
                      backgroundColor: categoryColorMap.get(row.categoryName) ?? row.categoryColor,
                    }}
                  />
                  <Text style={{ color: p.text2, fontSize: 11 * fontScale }}>
                    {row.categoryName}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 14 }}>
                  <Pressable onPress={() => onEditTransaction(row.transaction)}>
                    <Text
                      style={{ color: p.accentText, fontSize: 12 * fontScale, fontWeight: '600' }}
                    >
                      Edit
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => onDeleteTransaction(row.transaction.id)}>
                    <Text style={{ color: p.danger, fontSize: 12 * fontScale, fontWeight: '600' }}>
                      Delete
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          ))}

          <View style={[styles.rowBetween, { marginBottom: 16 }]}>
            <Text style={{ color: p.textMuted, fontSize: 12 * fontScale }}>
              Page {safePage + 1} of {totalPages}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable
                disabled={safePage === 0}
                onPress={() => setLedgerPage((prev) => Math.max(0, prev - 1))}
                style={[styles.subTabBtn, { backgroundColor: p.bgRaised, borderColor: p.border }]}
              >
                <Text style={{ color: p.text, fontSize: 12 * fontScale }}>Previous</Text>
              </Pressable>
              <Pressable
                disabled={safePage + 1 >= totalPages}
                onPress={() => setLedgerPage((prev) => Math.min(totalPages - 1, prev + 1))}
                style={[styles.subTabBtn, { backgroundColor: p.bgRaised, borderColor: p.border }]}
              >
                <Text style={{ color: p.text, fontSize: 12 * fontScale }}>Next</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {/* Sub-tab 3: Budget vs Actuals */}
      {subTab === 'budgets' && (
        <View style={styles.sectionGap}>
          <Text style={{ color: p.textMuted, fontSize: 12 * fontScale }}>
            Editing monthly budget targets for {targetBudgetMonth}
          </Text>
          {canvas.budgetComparison.map((row) => {
            const draft =
              budgetDrafts[row.categoryId] ??
              (row.targetMinor > 0 ? String(row.targetMinor / 100) : '');
            const pct = Math.min(100, row.percentUsed ?? 0);
            const level = budgetLevel(row.actualSpentMinor, row.targetMinor);
            const barColor = level === 'over' ? p.danger : level === 'warn' ? p.warn : p.accent;
            const statusColor =
              level === 'over' ? p.danger : level === 'warn' ? p.warnText : p.accentText;
            return (
              <View
                key={row.categoryId}
                style={[styles.card, { backgroundColor: p.bgSurface, borderColor: p.borderSubtle }]}
              >
                <View style={styles.rowBetween}>
                  <Text style={{ color: p.text, fontWeight: '700', fontSize: 14 * fontScale }}>
                    {row.categoryName}
                  </Text>
                  <Text style={{ color: statusColor, fontWeight: '600', fontSize: 12 * fontScale }}>
                    {row.percentUsed !== null ? `${row.percentUsed}% used` : 'No target'}
                  </Text>
                </View>

                <View style={[styles.rowBetween, { marginTop: 6 }]}>
                  <Text style={{ color: p.text2, fontSize: 12 * fontScale }}>
                    Actual: {money(row.actualSpentMinor)}
                  </Text>
                  <Text
                    style={{
                      color: row.varianceMinor >= 0 ? p.positive : p.danger,
                      fontWeight: '600',
                      fontSize: 12 * fontScale,
                    }}
                  >
                    {row.varianceMinor >= 0 ? 'Surplus: ' : 'Deficit: '}
                    {money(Math.abs(row.varianceMinor))}
                  </Text>
                </View>

                <View style={[styles.barTrack, { backgroundColor: p.bgRaised }]}>
                  <View
                    style={[
                      styles.barFill,
                      { width: `${pct}%` as `${number}%`, backgroundColor: barColor },
                    ]}
                  />
                </View>

                <View style={[styles.rowBetween, { marginTop: 10, gap: 8 }]}>
                  <TextInput
                    placeholder="Target INR"
                    keyboardType="decimal-pad"
                    placeholderTextColor={p.textMuted}
                    value={draft}
                    onChangeText={(val) =>
                      setBudgetDrafts((prev) => ({ ...prev, [row.categoryId]: val }))
                    }
                    style={[
                      styles.input,
                      styles.flex1,
                      {
                        marginBottom: 0,
                        backgroundColor: p.bgRaised,
                        borderColor: p.border,
                        color: p.text,
                      },
                    ]}
                  />
                  <Pressable
                    disabled={savingCategoryId === row.categoryId}
                    onPress={async () => {
                      if (!draft.trim()) return;
                      setSavingCategoryId(row.categoryId);
                      try {
                        await onSaveBudgetTarget(
                          row.categoryId,
                          targetBudgetMonth,
                          Math.abs(parseMoneyExpression(draft)),
                        );
                      } finally {
                        setSavingCategoryId(null);
                      }
                    }}
                    style={[styles.saveBtn, { backgroundColor: p.accent }]}
                  >
                    <Text style={{ color: p.accentContrast, fontWeight: '700', fontSize: 12 }}>
                      {savingCategoryId === row.categoryId ? '...' : 'Save'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Sub-tab 4: Housing & Leases */}
      {subTab === 'housing' && (
        <View style={styles.sectionGap}>
          <View
            style={[styles.card, { backgroundColor: p.bgSurface, borderColor: p.borderSubtle }]}
          >
            <Text style={[styles.kpiLabel, { color: p.textMuted }]}>
              TOTAL SUBTRACTED HOUSING (1RK GGN & NOIDA PG)
            </Text>
            <Text
              style={[
                styles.kpiValue,
                { color: p.accentText, fontFamily: displayFontFamily, fontSize: 24 * fontScale },
              ]}
            >
              {money(canvas.totalHousingMinor)}
            </Text>
            <Text style={{ color: p.positive, fontSize: 12 * fontScale, marginTop: 6 }}>
              Net Routine Living Spend Remaining: {money(kpis.routineLivingSpentMinor)}
            </Text>
          </View>

          {canvas.housingPayments.map((hp) => (
            <View
              key={hp.transaction.id}
              style={[styles.card, { backgroundColor: p.bgSurface, borderColor: p.borderSubtle }]}
            >
              <View style={styles.rowBetween}>
                <View style={styles.flex1}>
                  <Text style={{ color: p.text, fontWeight: '700', fontSize: 14 * fontScale }}>
                    {hp.residenceName}
                  </Text>
                  <Text style={{ color: p.text2, fontSize: 12 * fontScale }}>
                    {formatDate(hp.occurredOn)} · {hp.description}
                  </Text>
                </View>
                <Text style={{ color: p.accentText, fontWeight: '700', fontSize: 14 * fontScale }}>
                  −{money(hp.amountSpentMinor)}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  chipRow: { flexDirection: 'row', marginVertical: 8 },
  pill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 8,
  },
  subTabBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginRight: 8,
  },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: 8 },
  kpiCard: { width: '48%', borderRadius: 12, borderWidth: 1, padding: 12 },
  kpiLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.7 },
  kpiValue: { marginTop: 4, fontWeight: '600' },
  sectionGap: { gap: 10, marginTop: 6, paddingBottom: 24 },
  card: { borderRadius: 12, borderWidth: 1, padding: 14 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metricRow: { marginTop: 8, gap: 4 },
  barTrack: { height: 8, borderRadius: 999, overflow: 'hidden', marginTop: 4 },
  barFill: { height: 8, borderRadius: 999 },
  input: { borderWidth: 1, borderRadius: 8, padding: 10, marginBottom: 8 },
  saveBtn: { borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10 },
});
