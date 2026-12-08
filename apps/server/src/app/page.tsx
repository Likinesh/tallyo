'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  DEFAULT_HOUSING_CATEGORY_NAMES,
  buildExpenseCanvasAnalytics,
  formatDate,
  formatMoney,
  parseMoney,
  type Budget,
  type Category,
  type Transaction,
} from '@tallyo/core';
import { budgetLevel, getChartColors, getPalette, radius, type ThemeName } from '@tallyo/ui/tokens';

interface DashboardData {
  month: string;
  netWorthMinor: number;
  monthIncomeMinor: number;
  monthExpenseMinor: number;
  accounts: { id: string; name: string; type: string; currency: string; balanceMinor: number }[];
  topCategories: { categoryName: string; spentMinor: number }[];
  canvas?: {
    transactions: Transaction[];
    categories: Category[];
    budgets: Budget[];
  };
}

type MainView = 'canvas' | 'overview';
type CanvasSubTab = 'summary' | 'ledger' | 'budgets' | 'housing';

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

/** Read-only PWA companion dashboard & Expense Canvas for Tallyo (Mocha & Latte theme). */
export default function CompanionDashboardPage() {
  const [themeName, setThemeName] = useState<ThemeName>('mocha');
  const [hideAmounts, setHideAmounts] = useState(false);
  const [authMode, setAuthMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mainView, setMainView] = useState<MainView>('canvas');

  // Canvas state
  const [scopeMonth, setScopeMonth] = useState<string>('ALL');
  const [subTab, setSubTab] = useState<CanvasSubTab>('summary');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerCategory, setLedgerCategory] = useState('');
  const [ledgerPage, setLedgerPage] = useState(0);
  const [budgetTargetDrafts, setBudgetTargetDrafts] = useState<Record<string, string>>({});
  const [budgetOverridesMinor, setBudgetOverridesMinor] = useState<Record<string, number>>({});

  const p = getPalette(themeName);
  const chartColors = getChartColors(themeName);
  const money = (minor: number, currency?: string) =>
    hideAmounts ? '••••••' : formatMoney(minor, currency ? { currency } : undefined);

  const cardStyle = {
    background: p.bgSurface,
    border: `1px solid ${p.borderSubtle}`,
    borderRadius: radius.card,
    padding: 18,
  } as const;

  const inputStyle = {
    padding: '8px 12px',
    borderRadius: radius.control,
    border: `1px solid ${p.border}`,
    background: p.bgRaised,
    color: p.text,
    fontSize: 13,
  } as const;

  const kpiLabelStyle = {
    color: p.textMuted,
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: '0.06em',
    textTransform: 'uppercase' as const,
  };

  const kpiValueStyle = {
    fontFamily: 'Georgia, serif',
    fontVariantNumeric: 'tabular-nums' as const,
    fontSize: 28,
    fontWeight: 600,
    lineHeight: 1.15,
    marginTop: 6,
  };

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.body.style.backgroundColor = p.bgBase;
      document.body.style.color = p.text;
    }
  }, [p.bgBase, p.text]);

  async function loadDashboard(bearer: string) {
    const res = await fetch('/api/dashboard', {
      headers: { Authorization: `Bearer ${bearer}` },
    });
    if (!res.ok) {
      setError('Could not load dashboard snapshot.');
      return;
    }
    setData((await res.json()) as DashboardData);
  }

  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
    if (typeof window !== 'undefined') {
      const saved = window.sessionStorage.getItem('tallyo_companion_token');
      if (saved) {
        setToken(saved);
        void loadDashboard(saved);
      }
    }
  }, []);

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const endpoint = authMode === 'sign-up' ? '/api/auth/sign-up' : '/api/auth/sign-in';
    const payload =
      authMode === 'sign-up' ? { email, password, name: name || undefined } : { email, password };
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      setError(authMode === 'sign-up' ? 'Could not create account' : 'Invalid credentials');
      return;
    }
    const body = (await res.json()) as { token: string };
    setToken(body.token);
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem('tallyo_companion_token', body.token);
    }
    await loadDashboard(body.token);
  }

  const canvasAnalytics = useMemo(() => {
    if (!data?.canvas) return null;
    const baseBudgets = data.canvas.budgets;
    const overrideEntries = Object.entries(budgetOverridesMinor);
    let mergedBudgets = baseBudgets;
    if (overrideEntries.length > 0) {
      const targetMonth = scopeMonth === 'ALL' ? data.month : scopeMonth;
      mergedBudgets = [...baseBudgets];
      for (const [categoryId, limitMinor] of overrideEntries) {
        const idx = mergedBudgets.findIndex(
          (b) => b.categoryId === categoryId && b.month === targetMonth,
        );
        if (idx >= 0) {
          const existing = mergedBudgets[idx];
          if (existing) {
            mergedBudgets[idx] = { ...existing, limitMinor };
          }
        } else {
          mergedBudgets.push({
            id: `sim-${categoryId}-${targetMonth}`,
            categoryId,
            month: targetMonth,
            limitMinor,
            rollover: false,
            updatedAt: Date.now(),
            deletedAt: null,
            deviceId: 'web-pwa',
            version: 1,
          });
        }
      }
    }
    return buildExpenseCanvasAnalytics({
      transactions: data.canvas.transactions,
      categories: data.canvas.categories,
      budgets: mergedBudgets,
      scopeMonth,
    });
  }, [data, scopeMonth, budgetOverridesMinor]);

  const maxMonthTotal = canvasAnalytics
    ? Math.max(1, ...canvasAnalytics.monthlyComparison.map((c) => c.totalSpentMinor))
    : 1;

  const categoryColorMap = useMemo(() => {
    if (!canvasAnalytics) return new Map<string, string>();
    return new Map(
      canvasAnalytics.categoryShares.map((c, idx) => [
        c.categoryName,
        chartColors[idx % chartColors.length] ?? c.color,
      ]),
    );
  }, [canvasAnalytics, chartColors]);

  const searchLower = ledgerSearch.trim().toLowerCase();
  const filteredLedger = canvasAnalytics
    ? canvasAnalytics.ledgerRows.filter((row) => {
        if (ledgerCategory && row.categoryName !== ledgerCategory) return false;
        if (!searchLower) return true;
        const text = `${row.transaction.merchant ?? ''} ${row.transaction.note ?? ''} ${row.categoryName}`;
        return text.toLowerCase().includes(searchLower);
      })
    : [];
  const ledgerPageSize = 15;
  const totalPages = Math.max(1, Math.ceil(filteredLedger.length / ledgerPageSize));
  const safePage = Math.min(ledgerPage, totalPages - 1);
  const pagedLedger = filteredLedger.slice(
    safePage * ledgerPageSize,
    (safePage + 1) * ledgerPageSize,
  );
  const ledgerCategories = canvasAnalytics
    ? Array.from(new Set(canvasAnalytics.ledgerRows.map((r) => r.categoryName))).sort()
    : [];

  return (
    <main style={{ maxWidth: 1160, margin: '0 auto', padding: 24, color: p.text }}>
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          paddingBottom: 16,
          borderBottom: `1px solid ${p.borderSubtle}`,
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: 28,
              fontFamily: 'Georgia, serif',
              color: p.accentText,
            }}
          >
            Tallyo Companion
          </h1>
          <p style={{ color: p.textMuted, marginTop: 4, marginBottom: 0, fontSize: 13 }}>
            Monthly Expense Tracker Canvas & Private Ledger Overview
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setHideAmounts((prev) => !prev)}
            style={{
              padding: '7px 12px',
              borderRadius: radius.control,
              border: `1px solid ${p.border}`,
              background: p.bgRaised,
              color: p.text2,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {hideAmounts ? 'Show ₹' : 'Hide ₹'}
          </button>
          <button
            type="button"
            onClick={() => setThemeName((prev) => (prev === 'mocha' ? 'latte' : 'mocha'))}
            style={{
              padding: '7px 12px',
              borderRadius: radius.control,
              border: `1px solid ${p.border}`,
              background: p.bgRaised,
              color: p.accentText,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {themeName === 'mocha' ? 'Latte' : 'Mocha'}
          </button>

          {token ? (
            <>
              {data?.canvas ? (
                <div
                  style={{
                    display: 'flex',
                    background: p.bgSurface,
                    border: `1px solid ${p.borderSubtle}`,
                    borderRadius: radius.control,
                    padding: 3,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setMainView('canvas')}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 6,
                      border: 'none',
                      background: mainView === 'canvas' ? p.accent : 'transparent',
                      color: mainView === 'canvas' ? p.accentContrast : p.text2,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Expense Canvas
                  </button>
                  <button
                    type="button"
                    onClick={() => setMainView('overview')}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 6,
                      border: 'none',
                      background: mainView === 'overview' ? p.accent : 'transparent',
                      color: mainView === 'overview' ? p.accentContrast : p.text2,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Overview
                  </button>
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    window.sessionStorage.removeItem('tallyo_companion_token');
                  }
                  setToken(null);
                  setData(null);
                }}
                style={{
                  padding: '8px 14px',
                  borderRadius: radius.control,
                  border: `1px solid ${p.border}`,
                  background: p.bgRaised,
                  color: p.text,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Sign out
              </button>
            </>
          ) : null}
        </div>
      </header>

      {!token ? (
        <form
          onSubmit={handleAuthSubmit}
          aria-label="Sign in to read-only companion"
          style={{
            ...cardStyle,
            marginTop: 28,
            padding: 22,
            display: 'grid',
            gap: 12,
            maxWidth: 420,
          }}
        >
          <div style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
            <button
              type="button"
              onClick={() => {
                setAuthMode('sign-in');
                setError(null);
              }}
              style={{
                flex: 1,
                padding: '8px 12px',
                borderRadius: radius.control,
                border: `1px solid ${authMode === 'sign-in' ? p.accent : p.border}`,
                background: authMode === 'sign-in' ? p.bgRaised : 'transparent',
                color: authMode === 'sign-in' ? p.accentText : p.text2,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('sign-up');
                setError(null);
              }}
              style={{
                flex: 1,
                padding: '8px 12px',
                borderRadius: radius.control,
                border: `1px solid ${authMode === 'sign-up' ? p.accent : p.border}`,
                background: authMode === 'sign-up' ? p.bgRaised : 'transparent',
                color: authMode === 'sign-up' ? p.accentText : p.text2,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Create Account
            </button>
          </div>

          {authMode === 'sign-up' ? (
            <label style={{ display: 'grid', gap: 4, fontSize: 13, color: p.text2 }}>
              <span>Name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                style={inputStyle}
              />
            </label>
          ) : null}

          <label style={{ display: 'grid', gap: 4, fontSize: 13, color: p.text2 }}>
            <span>Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={inputStyle}
            />
          </label>
          <label style={{ display: 'grid', gap: 4, fontSize: 13, color: p.text2 }}>
            <span>Password</span>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={inputStyle}
            />
          </label>
          {error ? (
            <p role="alert" style={{ color: p.danger, margin: 0, fontSize: 13 }}>
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            style={{
              padding: 12,
              borderRadius: radius.control,
              border: 'none',
              background: p.accent,
              color: p.accentContrast,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {authMode === 'sign-up' ? 'Create Account' : 'Sign in'}
          </button>
        </form>
      ) : data ? (
        mainView === 'canvas' && canvasAnalytics ? (
          <section style={{ marginTop: 24, display: 'grid', gap: 20 }}>
            {/* Scope Header & Month Pills */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => {
                  setScopeMonth('ALL');
                  setLedgerPage(0);
                }}
                style={{
                  padding: '6px 14px',
                  borderRadius: radius.pill,
                  border: `1px solid ${scopeMonth === 'ALL' ? p.accent : p.borderSubtle}`,
                  background: scopeMonth === 'ALL' ? p.accent : p.bgRaised,
                  color: scopeMonth === 'ALL' ? p.accentContrast : p.text2,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                All Months
              </button>
              {canvasAnalytics.availableMonths.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setScopeMonth(m);
                    setLedgerPage(0);
                  }}
                  style={{
                    padding: '6px 14px',
                    borderRadius: radius.pill,
                    border: `1px solid ${scopeMonth === m ? p.accent : p.borderSubtle}`,
                    background: scopeMonth === m ? p.accent : p.bgRaised,
                    color: scopeMonth === m ? p.accentContrast : p.text2,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {formatMonthPill(m)}
                </button>
              ))}
              <span style={{ marginLeft: 'auto', fontSize: 12, color: p.textMuted }}>
                {canvasAnalytics.kpis.transactionCount} entries
                {canvasAnalytics.kpis.startDate && canvasAnalytics.kpis.endDate
                  ? ` · ${formatDate(canvasAnalytics.kpis.startDate)} – ${formatDate(canvasAnalytics.kpis.endDate)}`
                  : ''}
              </span>
            </div>

            {/* 4 Persistent KPI Cards */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 12,
              }}
            >
              <div style={cardStyle}>
                <div style={kpiLabelStyle}>Total Spent</div>
                <div style={kpiValueStyle}>{money(canvasAnalytics.kpis.totalSpentMinor)}</div>
                <div style={{ color: p.text2, fontSize: 12, marginTop: 6 }}>
                  Net Routine (Excl. Rent): {money(canvasAnalytics.kpis.routineLivingSpentMinor)}
                </div>
              </div>

              <div style={cardStyle}>
                <div style={kpiLabelStyle}>Daily Average (Excl. Rent)</div>
                <div style={{ ...kpiValueStyle, color: p.accentText }}>
                  {money(canvasAnalytics.kpis.dailyAverageExclRentMinor)}
                </div>
                <div style={{ color: p.text2, fontSize: 12, marginTop: 6 }}>
                  {canvasAnalytics.kpis.calendarDays} calendar days (
                  {canvasAnalytics.kpis.loggedDatesCount} logged)
                </div>
              </div>

              <div style={cardStyle}>
                <div style={kpiLabelStyle}>Highest Spend Category</div>
                <div style={{ ...kpiValueStyle, fontSize: 24 }}>
                  {canvasAnalytics.kpis.highestCategory?.categoryName ?? '—'}
                </div>
                <div style={{ color: p.accentText, fontSize: 12, marginTop: 6 }}>
                  {canvasAnalytics.kpis.highestCategory
                    ? `${canvasAnalytics.kpis.highestCategory.sharePercent}% share · ${money(canvasAnalytics.kpis.highestCategory.spentMinor)}`
                    : 'No category spend'}
                </div>
              </div>

              <div style={cardStyle}>
                <div style={kpiLabelStyle}>Peak Expense Day</div>
                <div style={{ ...kpiValueStyle, color: p.warnText }}>
                  {canvasAnalytics.kpis.peakDay
                    ? money(canvasAnalytics.kpis.peakDay.spentMinor)
                    : '—'}
                </div>
                <div style={{ color: p.text2, fontSize: 12, marginTop: 6 }}>
                  {canvasAnalytics.kpis.peakDay
                    ? formatDate(canvasAnalytics.kpis.peakDay.occurredOn)
                    : 'No expenses'}
                </div>
              </div>
            </div>

            {/* 4 Sub-Tabs */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                borderBottom: `1px solid ${p.borderSubtle}`,
                paddingBottom: 10,
              }}
            >
              {(
                [
                  { id: 'summary', label: 'Summary Canvas & Comparison' },
                  { id: 'ledger', label: 'Expense Ledger' },
                  { id: 'budgets', label: 'Budget vs Actuals' },
                  { id: 'housing', label: 'Housing & Leases' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  style={{
                    padding: '7px 14px',
                    borderRadius: radius.control,
                    border: `1px solid ${subTab === tab.id ? p.accent : 'transparent'}`,
                    background: subTab === tab.id ? p.bgRaised : 'transparent',
                    color: subTab === tab.id ? p.accentText : p.text2,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Sub-tab 1: Summary */}
            {subTab === 'summary' && (
              <div style={{ display: 'grid', gap: 20 }}>
                <div>
                  <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Monthly Expense Comparison</h2>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                      gap: 12,
                    }}
                  >
                    {canvasAnalytics.monthlyComparison.map((card) => {
                      const totalPct = Math.round((card.totalSpentMinor / maxMonthTotal) * 100);
                      const routinePct = Math.round(
                        (card.livingRoutineMinor / maxMonthTotal) * 100,
                      );
                      return (
                        <div
                          key={card.month}
                          style={{
                            ...cardStyle,
                            borderColor: scopeMonth === card.month ? p.accent : p.borderSubtle,
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                            }}
                          >
                            <strong>{card.shortLabel}</strong>
                            <button
                              type="button"
                              onClick={() => {
                                setScopeMonth(card.month);
                                setLedgerPage(0);
                              }}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: p.accentText,
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              Focus Month →
                            </button>
                          </div>

                          <div style={{ marginTop: 12, fontSize: 12, display: 'grid', gap: 8 }}>
                            <div>
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ color: p.text2 }}>Total Outflow</span>
                                <strong>{money(card.totalSpentMinor)}</strong>
                              </div>
                              <div
                                style={{
                                  height: 8,
                                  background: p.bgRaised,
                                  borderRadius: radius.pill,
                                  marginTop: 4,
                                  overflow: 'hidden',
                                }}
                              >
                                <div
                                  style={{
                                    height: 8,
                                    width: `${Math.min(100, totalPct)}%`,
                                    background: p.accent,
                                    borderRadius: radius.pill,
                                  }}
                                />
                              </div>
                            </div>

                            <div>
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ color: p.text2 }}>Living Routine</span>
                                <strong style={{ color: p.positive }}>
                                  {money(card.livingRoutineMinor)}
                                </strong>
                              </div>
                              <div
                                style={{
                                  height: 8,
                                  background: p.bgRaised,
                                  borderRadius: radius.pill,
                                  marginTop: 4,
                                  overflow: 'hidden',
                                }}
                              >
                                <div
                                  style={{
                                    height: 8,
                                    width: `${Math.min(100, routinePct)}%`,
                                    background: p.positive,
                                    borderRadius: radius.pill,
                                  }}
                                />
                              </div>
                            </div>
                          </div>

                          <div
                            style={{
                              marginTop: 12,
                              paddingTop: 10,
                              borderTop: `1px solid ${p.borderSubtle}`,
                              display: 'grid',
                              gridTemplateColumns: '1fr 1fr',
                              gap: 8,
                              fontSize: 12,
                            }}
                          >
                            <div>
                              <div style={{ color: p.textMuted }}>Daily Avg (Excl. Rent)</div>
                              <strong>{money(card.dailyAvgExclRentMinor)}</strong>
                            </div>
                            <div>
                              <div style={{ color: p.textMuted }}>Rent Subtracted</div>
                              <strong>{money(card.housingSpentMinor)}</strong>
                            </div>
                            <div>
                              <div style={{ color: p.textMuted }}>Transactions</div>
                              <strong>{card.transactionCount}</strong>
                            </div>
                            <div>
                              <div style={{ color: p.textMuted }}>Highest Category</div>
                              <strong style={{ color: p.accentText }}>
                                {card.highestCategoryName ?? '—'}
                              </strong>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                    gap: 16,
                  }}
                >
                  <div style={cardStyle}>
                    <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Category Totals & Share</h3>
                    <div style={{ display: 'grid', gap: 10 }}>
                      {canvasAnalytics.categoryShares.map((cat, idx) => {
                        const barColor = chartColors[idx % chartColors.length] ?? cat.color;
                        return (
                          <div key={cat.categoryName} style={{ fontSize: 13 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span>
                                {cat.categoryName}
                                {DEFAULT_HOUSING_CATEGORY_NAMES.includes(cat.categoryName)
                                  ? ' · Housing'
                                  : ''}
                              </span>
                              <strong>
                                {money(cat.spentMinor)} ({cat.sharePercent}%)
                              </strong>
                            </div>
                            <div
                              style={{
                                height: 8,
                                background: p.bgRaised,
                                borderRadius: radius.pill,
                                marginTop: 4,
                                overflow: 'hidden',
                              }}
                            >
                              <div
                                style={{
                                  height: 8,
                                  width: `${Math.min(100, cat.sharePercent)}%`,
                                  background: barColor,
                                  borderRadius: radius.pill,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div style={cardStyle}>
                    <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Daily Spending & Burn Rate</h3>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        gap: 8,
                        background: p.bgRaised,
                        padding: 12,
                        borderRadius: radius.control,
                        fontSize: 12,
                      }}
                    >
                      <div>
                        <div style={{ color: p.textMuted }}>Total Days</div>
                        <strong style={{ fontSize: 16 }}>
                          {canvasAnalytics.kpis.calendarDays}
                        </strong>
                      </div>
                      <div>
                        <div style={{ color: p.textMuted }}>Rent Subtracted</div>
                        <strong style={{ fontSize: 14 }}>
                          {money(canvasAnalytics.kpis.housingSpentMinor)}
                        </strong>
                      </div>
                      <div>
                        <div style={{ color: p.textMuted }}>Routine Remaining</div>
                        <strong style={{ fontSize: 14, color: p.positive }}>
                          {money(canvasAnalytics.kpis.routineLivingSpentMinor)}
                        </strong>
                      </div>
                    </div>

                    <div style={{ ...kpiLabelStyle, marginTop: 14 }}>Top 5 Daily Spends</div>
                    <div style={{ marginTop: 8, display: 'grid', gap: 8, fontSize: 13 }}>
                      {canvasAnalytics.topDailySpends.slice(0, 5).map((d) => (
                        <div
                          key={d.occurredOn}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            borderBottom: `1px solid ${p.borderSubtle}`,
                            paddingBottom: 6,
                          }}
                        >
                          <span style={{ color: p.text2 }}>{formatDate(d.occurredOn)}</span>
                          <strong style={{ color: p.warnText }}>−{money(d.spentMinor)}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Sub-tab 2: Expense Ledger */}
            {subTab === 'ledger' && (
              <div style={{ display: 'grid', gap: 12 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <input
                    type="search"
                    aria-label="Search expense ledger"
                    placeholder="Search description or category..."
                    value={ledgerSearch}
                    onChange={(e) => {
                      setLedgerSearch(e.target.value);
                      setLedgerPage(0);
                    }}
                    style={{ ...inputStyle, flex: 1, minWidth: 220 }}
                  />
                  <select
                    aria-label="Filter ledger by category"
                    value={ledgerCategory}
                    onChange={(e) => {
                      setLedgerCategory(e.target.value);
                      setLedgerPage(0);
                    }}
                    style={inputStyle}
                  >
                    <option value="">All Categories</option>
                    {ledgerCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <span style={{ fontSize: 12, color: p.textMuted }}>
                    {filteredLedger.length} entries
                  </span>
                </div>

                <div style={{ ...cardStyle, padding: 0, overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ background: p.bgRaised, color: p.textMuted, textAlign: 'left' }}>
                        <th style={{ padding: '10px 14px' }}>Date</th>
                        <th style={{ padding: '10px 14px' }}>Category</th>
                        <th style={{ padding: '10px 14px' }}>Description</th>
                        <th style={{ padding: '10px 14px', textAlign: 'right' }}>Expense</th>
                        <th style={{ padding: '10px 14px', textAlign: 'right' }}>Day Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedLedger.map((row) => (
                        <tr
                          key={row.transaction.id}
                          style={{ borderTop: `1px solid ${p.borderSubtle}` }}
                        >
                          <td
                            style={{ padding: '10px 14px', whiteSpace: 'nowrap', color: p.text2 }}
                          >
                            {formatDate(row.occurredOn)}
                            {row.isSameDayContinuation ? (
                              <span
                                style={{
                                  marginLeft: 8,
                                  fontSize: 10,
                                  padding: '2px 6px',
                                  borderRadius: radius.pill,
                                  background: p.bgRaised,
                                  color: p.text2,
                                  border: `1px solid ${p.borderSubtle}`,
                                }}
                              >
                                same day
                              </span>
                            ) : null}
                          </td>
                          <td style={{ padding: '10px 14px' }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                border: `1px solid ${p.borderSubtle}`,
                                background: p.bgRaised,
                                borderRadius: radius.pill,
                                padding: '2px 8px',
                                fontSize: 12,
                              }}
                            >
                              <span
                                style={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: radius.pill,
                                  background:
                                    categoryColorMap.get(row.categoryName) ?? row.categoryColor,
                                }}
                              />
                              {row.categoryName}
                            </span>
                          </td>
                          <td style={{ padding: '10px 14px' }}>
                            {row.transaction.merchant || row.transaction.note || '—'}
                          </td>
                          <td
                            style={{
                              padding: '10px 14px',
                              textAlign: 'right',
                              color: p.text,
                              fontWeight: 600,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            −{money(row.amountSpentMinor, row.transaction.currency)}
                          </td>
                          <td
                            style={{
                              padding: '10px 14px',
                              textAlign: 'right',
                              color: p.accentText,
                              fontWeight: 600,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {row.dayTotalMinor !== null ? money(row.dayTotalMinor) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: 12,
                    color: p.textMuted,
                  }}
                >
                  <span>
                    Page {safePage + 1} of {totalPages}
                  </span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      disabled={safePage === 0}
                      onClick={() => setLedgerPage((prev) => Math.max(0, prev - 1))}
                      style={{
                        padding: '6px 12px',
                        borderRadius: radius.control,
                        border: `1px solid ${p.border}`,
                        background: p.bgRaised,
                        color: p.text,
                        cursor: safePage === 0 ? 'not-allowed' : 'pointer',
                      }}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={safePage + 1 >= totalPages}
                      onClick={() => setLedgerPage((prev) => Math.min(totalPages - 1, prev + 1))}
                      style={{
                        padding: '6px 12px',
                        borderRadius: radius.control,
                        border: `1px solid ${p.border}`,
                        background: p.bgRaised,
                        color: p.text,
                        cursor: safePage + 1 >= totalPages ? 'not-allowed' : 'pointer',
                      }}
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Sub-tab 3: Budget vs Actuals */}
            {subTab === 'budgets' && (
              <div style={{ display: 'grid', gap: 12 }}>
                <div style={{ fontSize: 12, color: p.textMuted }}>
                  Simulate monthly targets interactively below (synced budget edits save from
                  Desktop & Mobile).
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                    gap: 12,
                  }}
                >
                  {canvasAnalytics.budgetComparison.map((row) => {
                    const draft =
                      budgetTargetDrafts[row.categoryId] ??
                      (row.targetMinor > 0 ? String(row.targetMinor / 100) : '');
                    const level = budgetLevel(row.actualSpentMinor, row.targetMinor);
                    const levelColor =
                      level === 'over' ? p.danger : level === 'warn' ? p.warn : p.accent;
                    const levelTextColor =
                      level === 'over' ? p.danger : level === 'warn' ? p.warnText : p.accentText;
                    return (
                      <div key={row.categoryId} style={cardStyle}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <strong>{row.categoryName}</strong>
                          <span style={{ fontSize: 12, color: levelTextColor, fontWeight: 600 }}>
                            {row.percentUsed !== null ? `${row.percentUsed}% used` : 'No target'}
                          </span>
                        </div>
                        <div
                          style={{
                            marginTop: 10,
                            display: 'grid',
                            gridTemplateColumns: 'repeat(3, 1fr)',
                            gap: 8,
                            fontSize: 12,
                          }}
                        >
                          <div>
                            <div style={{ color: p.textMuted }}>Actual</div>
                            <strong>{money(row.actualSpentMinor)}</strong>
                          </div>
                          <div>
                            <div style={{ color: p.textMuted }}>Target</div>
                            <strong>
                              {row.targetMinor > 0 ? money(row.targetMinor) : 'Not set'}
                            </strong>
                          </div>
                          <div>
                            <div style={{ color: p.textMuted }}>
                              {row.varianceMinor >= 0 ? 'Surplus' : 'Deficit'}
                            </div>
                            <strong
                              style={{ color: row.varianceMinor >= 0 ? p.positive : p.danger }}
                            >
                              {money(Math.abs(row.varianceMinor))}
                            </strong>
                          </div>
                        </div>

                        <div
                          style={{
                            height: 8,
                            background: p.bgRaised,
                            borderRadius: radius.pill,
                            marginTop: 10,
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              height: 8,
                              width: `${Math.min(100, row.percentUsed ?? 0)}%`,
                              background: levelColor,
                              borderRadius: radius.pill,
                            }}
                          />
                        </div>

                        <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
                          <input
                            type="text"
                            aria-label={`Target INR for ${row.categoryName}`}
                            placeholder="Set target INR"
                            value={draft}
                            onChange={(e) => {
                              const val = e.target.value;
                              setBudgetTargetDrafts((prev) => ({ ...prev, [row.categoryId]: val }));
                              try {
                                const minor = val.trim() ? Math.abs(parseMoney(val)) : 0;
                                setBudgetOverridesMinor((prev) => ({
                                  ...prev,
                                  [row.categoryId]: minor,
                                }));
                              } catch {
                                // Ignore partial typing until valid numeric amount
                              }
                            }}
                            style={{ ...inputStyle, flex: 1, fontSize: 12 }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Sub-tab 4: Housing & Leases */}
            {subTab === 'housing' && (
              <div style={{ display: 'grid', gap: 12 }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                    gap: 12,
                  }}
                >
                  <div style={cardStyle}>
                    <div style={kpiLabelStyle}>Total Subtracted (1RK GGN & Noida PG)</div>
                    <div style={{ ...kpiValueStyle, color: p.accentText }}>
                      {money(canvasAnalytics.totalHousingMinor)}
                    </div>
                  </div>
                  <div style={cardStyle}>
                    <div style={kpiLabelStyle}>Net Routine Living Spend Remaining</div>
                    <div style={{ ...kpiValueStyle, color: p.positive }}>
                      {money(canvasAnalytics.kpis.routineLivingSpentMinor)}
                    </div>
                  </div>
                </div>

                <div style={{ ...cardStyle, padding: 0, overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ background: p.bgRaised, color: p.textMuted, textAlign: 'left' }}>
                        <th style={{ padding: '10px 14px' }}>Date</th>
                        <th style={{ padding: '10px 14px' }}>Lease / Category</th>
                        <th style={{ padding: '10px 14px' }}>Description</th>
                        <th style={{ padding: '10px 14px', textAlign: 'right' }}>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {canvasAnalytics.housingPayments.map((hp) => (
                        <tr
                          key={hp.transaction.id}
                          style={{ borderTop: `1px solid ${p.borderSubtle}` }}
                        >
                          <td style={{ padding: '10px 14px', color: p.text2 }}>
                            {formatDate(hp.occurredOn)}
                          </td>
                          <td style={{ padding: '10px 14px' }}>{hp.residenceName}</td>
                          <td style={{ padding: '10px 14px', color: p.text2 }}>{hp.description}</td>
                          <td
                            style={{
                              padding: '10px 14px',
                              textAlign: 'right',
                              color: p.accentText,
                              fontWeight: 600,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            −{money(hp.amountSpentMinor)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        ) : (
          <section style={{ marginTop: 24, display: 'grid', gap: 16 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: 12,
              }}
            >
              <div style={cardStyle}>
                <div style={kpiLabelStyle}>Net Worth</div>
                <div style={kpiValueStyle}>{money(data.netWorthMinor)}</div>
              </div>
              <div style={cardStyle}>
                <div style={kpiLabelStyle}>Month Income ({data.month})</div>
                <div style={{ ...kpiValueStyle, color: p.positive }}>
                  +{money(data.monthIncomeMinor)}
                </div>
              </div>
              <div style={cardStyle}>
                <div style={kpiLabelStyle}>Month Spend ({data.month})</div>
                <div style={kpiValueStyle}>−{money(data.monthExpenseMinor)}</div>
              </div>
            </div>

            <div style={cardStyle}>
              <h2 style={{ marginTop: 0, fontSize: 18 }}>Accounts</h2>
              {data.accounts.map((acc) => (
                <div
                  key={acc.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '8px 0',
                    borderBottom: `1px solid ${p.borderSubtle}`,
                  }}
                >
                  <span>
                    {acc.name} <span style={{ color: p.textMuted }}>({acc.type})</span>
                  </span>
                  <strong>{money(acc.balanceMinor, acc.currency)}</strong>
                </div>
              ))}
            </div>

            <div style={cardStyle}>
              <h2 style={{ marginTop: 0, fontSize: 18 }}>Top Categories</h2>
              {data.topCategories.map((cat) => (
                <div
                  key={cat.categoryName}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '8px 0',
                    borderBottom: `1px solid ${p.borderSubtle}`,
                  }}
                >
                  <span style={{ color: p.text2 }}>{cat.categoryName}</span>
                  <strong>{money(cat.spentMinor)}</strong>
                </div>
              ))}
            </div>
          </section>
        )
      ) : (
        <p style={{ marginTop: 24, color: p.textMuted }}>Loading dashboard...</p>
      )}
    </main>
  );
}
