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

const cardStyle = {
  background: '#111827',
  border: '1px solid #1E293B',
  borderRadius: 12,
  padding: 16,
} as const;

/** Read-only PWA companion dashboard & Expense Canvas for Tallyo. */
export default function CompanionDashboardPage() {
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
    <main style={{ maxWidth: 1120, margin: '0 auto', padding: 24 }}>
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 28 }}>Tallyo Companion</h1>
          <p style={{ color: '#94A3B8', marginTop: 4 }}>
            Monthly Expense Tracker Canvas & Synced Overview
          </p>
        </div>
        {token ? (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {data?.canvas ? (
              <div
                style={{
                  display: 'flex',
                  background: '#111827',
                  border: '1px solid #1E293B',
                  borderRadius: 8,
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
                    background: mainView === 'canvas' ? '#4F46E5' : 'transparent',
                    color: '#F8FAFC',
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
                    background: mainView === 'overview' ? '#4F46E5' : 'transparent',
                    color: '#F8FAFC',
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
                borderRadius: 8,
                border: '1px solid #334155',
                background: '#1E293B',
                color: '#F8FAFC',
                cursor: 'pointer',
              }}
            >
              Sign out
            </button>
          </div>
        ) : null}
      </header>

      {!token ? (
        <form
          onSubmit={handleAuthSubmit}
          aria-label="Sign in to read-only companion"
          style={{
            ...cardStyle,
            marginTop: 24,
            padding: 20,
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
                borderRadius: 8,
                border: '1px solid #334155',
                background: authMode === 'sign-in' ? '#1E293B' : 'transparent',
                color: '#F8FAFC',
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
                borderRadius: 8,
                border: '1px solid #334155',
                background: authMode === 'sign-up' ? '#1E293B' : 'transparent',
                color: '#F8FAFC',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Create Account
            </button>
          </div>

          {authMode === 'sign-up' ? (
            <label style={{ display: 'grid', gap: 4 }}>
              <span>Name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                style={{
                  padding: 10,
                  borderRadius: 8,
                  border: '1px solid #334155',
                  background: '#0B1120',
                  color: '#F8FAFC',
                }}
              />
            </label>
          ) : null}

          <label style={{ display: 'grid', gap: 4 }}>
            <span>Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{
                padding: 10,
                borderRadius: 8,
                border: '1px solid #334155',
                background: '#0B1120',
                color: '#F8FAFC',
              }}
            />
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            <span>Password</span>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{
                padding: 10,
                borderRadius: 8,
                border: '1px solid #334155',
                background: '#0B1120',
                color: '#F8FAFC',
              }}
            />
          </label>
          {error ? (
            <p role="alert" style={{ color: '#F87171', margin: 0 }}>
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            style={{
              padding: 12,
              borderRadius: 8,
              border: 'none',
              background: '#14B8A6',
              color: '#042F2E',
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
                  borderRadius: 999,
                  border: '1px solid #334155',
                  background: scopeMonth === 'ALL' ? '#4F46E5' : '#111827',
                  color: '#F8FAFC',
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
                    borderRadius: 999,
                    border: '1px solid #334155',
                    background: scopeMonth === m ? '#4F46E5' : '#111827',
                    color: '#F8FAFC',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {formatMonthPill(m)}
                </button>
              ))}
              <span style={{ marginLeft: 'auto', fontSize: 12, color: '#94A3B8' }}>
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
                <div style={{ color: '#94A3B8', fontSize: 12 }}>Total Spent</div>
                <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>
                  {formatMoney(canvasAnalytics.kpis.totalSpentMinor)}
                </div>
                <div style={{ color: '#94A3B8', fontSize: 12, marginTop: 4 }}>
                  Net Routine (Excl. Rent):{' '}
                  {formatMoney(canvasAnalytics.kpis.routineLivingSpentMinor)}
                </div>
              </div>

              <div style={cardStyle}>
                <div style={{ color: '#94A3B8', fontSize: 12 }}>
                  Daily Average (Excl. 1RK & PG Rent)
                </div>
                <div style={{ fontSize: 24, fontWeight: 700, color: '#818CF8', marginTop: 4 }}>
                  {formatMoney(canvasAnalytics.kpis.dailyAverageExclRentMinor)}
                </div>
                <div style={{ color: '#94A3B8', fontSize: 12, marginTop: 4 }}>
                  {canvasAnalytics.kpis.calendarDays} calendar days (
                  {canvasAnalytics.kpis.loggedDatesCount} logged)
                </div>
              </div>

              <div style={cardStyle}>
                <div style={{ color: '#94A3B8', fontSize: 12 }}>Highest Spend Category</div>
                <div style={{ fontSize: 24, fontWeight: 700, color: '#FBBF24', marginTop: 4 }}>
                  {canvasAnalytics.kpis.highestCategory?.categoryName ?? '—'}
                </div>
                <div style={{ color: '#94A3B8', fontSize: 12, marginTop: 4 }}>
                  {canvasAnalytics.kpis.highestCategory
                    ? `${canvasAnalytics.kpis.highestCategory.sharePercent}% share · ${formatMoney(canvasAnalytics.kpis.highestCategory.spentMinor)}`
                    : 'No category spend'}
                </div>
              </div>

              <div style={cardStyle}>
                <div style={{ color: '#94A3B8', fontSize: 12 }}>Peak Expense Day</div>
                <div style={{ fontSize: 24, fontWeight: 700, color: '#F87171', marginTop: 4 }}>
                  {canvasAnalytics.kpis.peakDay
                    ? formatMoney(canvasAnalytics.kpis.peakDay.spentMinor)
                    : '—'}
                </div>
                <div style={{ color: '#94A3B8', fontSize: 12, marginTop: 4 }}>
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
                borderBottom: '1px solid #1E293B',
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
                    borderRadius: 8,
                    border: 'none',
                    background: subTab === tab.id ? '#F8FAFC' : '#111827',
                    color: subTab === tab.id ? '#0F172A' : '#CBD5E1',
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
                            borderColor: scopeMonth === card.month ? '#6366F1' : '#1E293B',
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
                                color: '#818CF8',
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              Focus Month →
                            </button>
                          </div>

                          <div style={{ marginTop: 10, fontSize: 12, display: 'grid', gap: 8 }}>
                            <div>
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ color: '#94A3B8' }}>Total Outflow</span>
                                <strong>{formatMoney(card.totalSpentMinor)}</strong>
                              </div>
                              <div
                                style={{
                                  height: 6,
                                  background: '#1E293B',
                                  borderRadius: 999,
                                  marginTop: 4,
                                }}
                              >
                                <div
                                  style={{
                                    height: 6,
                                    width: `${Math.min(100, totalPct)}%`,
                                    background: '#6366F1',
                                    borderRadius: 999,
                                  }}
                                />
                              </div>
                            </div>

                            <div>
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ color: '#94A3B8' }}>Living Routine</span>
                                <strong>{formatMoney(card.livingRoutineMinor)}</strong>
                              </div>
                              <div
                                style={{
                                  height: 6,
                                  background: '#1E293B',
                                  borderRadius: 999,
                                  marginTop: 4,
                                }}
                              >
                                <div
                                  style={{
                                    height: 6,
                                    width: `${Math.min(100, routinePct)}%`,
                                    background: '#10B981',
                                    borderRadius: 999,
                                  }}
                                />
                              </div>
                            </div>
                          </div>

                          <div
                            style={{
                              marginTop: 12,
                              paddingTop: 10,
                              borderTop: '1px solid #1E293B',
                              display: 'grid',
                              gridTemplateColumns: '1fr 1fr',
                              gap: 8,
                              fontSize: 12,
                            }}
                          >
                            <div>
                              <div style={{ color: '#94A3B8' }}>Daily Avg (Excl. Rent)</div>
                              <strong>{formatMoney(card.dailyAvgExclRentMinor)}</strong>
                            </div>
                            <div>
                              <div style={{ color: '#94A3B8' }}>Rent Subtracted</div>
                              <strong>{formatMoney(card.housingSpentMinor)}</strong>
                            </div>
                            <div>
                              <div style={{ color: '#94A3B8' }}>Transactions</div>
                              <strong>{card.transactionCount}</strong>
                            </div>
                            <div>
                              <div style={{ color: '#94A3B8' }}>Highest Category</div>
                              <strong>{card.highestCategoryName ?? '—'}</strong>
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
                      {canvasAnalytics.categoryShares.map((cat) => (
                        <div key={cat.categoryName} style={{ fontSize: 13 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>
                              {cat.categoryName}
                              {DEFAULT_HOUSING_CATEGORY_NAMES.includes(cat.categoryName)
                                ? ' · Housing'
                                : ''}
                            </span>
                            <strong>
                              {formatMoney(cat.spentMinor)} ({cat.sharePercent}%)
                            </strong>
                          </div>
                          <div
                            style={{
                              height: 6,
                              background: '#1E293B',
                              borderRadius: 999,
                              marginTop: 4,
                            }}
                          >
                            <div
                              style={{
                                height: 6,
                                width: `${Math.min(100, cat.sharePercent)}%`,
                                background: cat.color,
                                borderRadius: 999,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div style={cardStyle}>
                    <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Daily Spending & Burn Rate</h3>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        gap: 8,
                        background: '#0B1120',
                        padding: 12,
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    >
                      <div>
                        <div style={{ color: '#94A3B8' }}>Total Days</div>
                        <strong style={{ fontSize: 16 }}>
                          {canvasAnalytics.kpis.calendarDays}
                        </strong>
                      </div>
                      <div>
                        <div style={{ color: '#94A3B8' }}>Rent Subtracted</div>
                        <strong style={{ fontSize: 14 }}>
                          {formatMoney(canvasAnalytics.kpis.housingSpentMinor)}
                        </strong>
                      </div>
                      <div>
                        <div style={{ color: '#94A3B8' }}>Routine Remaining</div>
                        <strong style={{ fontSize: 14, color: '#4ADE80' }}>
                          {formatMoney(canvasAnalytics.kpis.routineLivingSpentMinor)}
                        </strong>
                      </div>
                    </div>

                    <div
                      style={{
                        marginTop: 14,
                        fontSize: 11,
                        textTransform: 'uppercase',
                        color: '#94A3B8',
                      }}
                    >
                      Top 5 Daily Spends
                    </div>
                    <div style={{ marginTop: 8, display: 'grid', gap: 8, fontSize: 13 }}>
                      {canvasAnalytics.topDailySpends.slice(0, 5).map((d) => (
                        <div
                          key={d.occurredOn}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            borderBottom: '1px solid #1E293B',
                            paddingBottom: 6,
                          }}
                        >
                          <span>{formatDate(d.occurredOn)}</span>
                          <strong style={{ color: '#F87171' }}>{formatMoney(d.spentMinor)}</strong>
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
                    style={{
                      flex: 1,
                      minWidth: 220,
                      padding: 9,
                      borderRadius: 8,
                      border: '1px solid #334155',
                      background: '#111827',
                      color: '#F8FAFC',
                    }}
                  />
                  <select
                    aria-label="Filter ledger by category"
                    value={ledgerCategory}
                    onChange={(e) => {
                      setLedgerCategory(e.target.value);
                      setLedgerPage(0);
                    }}
                    style={{
                      padding: 9,
                      borderRadius: 8,
                      border: '1px solid #334155',
                      background: '#111827',
                      color: '#F8FAFC',
                    }}
                  >
                    <option value="">All Categories</option>
                    {ledgerCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <span style={{ fontSize: 12, color: '#94A3B8' }}>
                    {filteredLedger.length} entries
                  </span>
                </div>

                <div style={{ ...cardStyle, padding: 0, overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ background: '#0F172A', color: '#94A3B8', textAlign: 'left' }}>
                        <th style={{ padding: '10px 14px' }}>Date</th>
                        <th style={{ padding: '10px 14px' }}>Category</th>
                        <th style={{ padding: '10px 14px' }}>Description</th>
                        <th style={{ padding: '10px 14px', textAlign: 'right' }}>Expense</th>
                        <th style={{ padding: '10px 14px', textAlign: 'right' }}>Day Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedLedger.map((row) => (
                        <tr key={row.transaction.id} style={{ borderTop: '1px solid #1E293B' }}>
                          <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                            {formatDate(row.occurredOn)}
                            {row.isSameDayContinuation ? (
                              <span
                                style={{
                                  marginLeft: 8,
                                  fontSize: 10,
                                  padding: '2px 6px',
                                  borderRadius: 999,
                                  background: '#1E293B',
                                  color: '#CBD5E1',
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
                                border: '1px solid #334155',
                                borderRadius: 999,
                                padding: '2px 8px',
                                fontSize: 12,
                              }}
                            >
                              <span
                                style={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: 999,
                                  background: row.categoryColor,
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
                              color: '#F87171',
                              fontWeight: 600,
                            }}
                          >
                            {formatMoney(row.amountSpentMinor, {
                              currency: row.transaction.currency,
                            })}
                          </td>
                          <td
                            style={{
                              padding: '10px 14px',
                              textAlign: 'right',
                              color: '#CBD5E1',
                              fontWeight: 600,
                            }}
                          >
                            {row.dayTotalMinor !== null ? formatMoney(row.dayTotalMinor) : '—'}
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
                    color: '#94A3B8',
                  }}
                >
                  <span>
                    Page {safePage + 1} of {totalPages}
                  </span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      disabled={safePage === 0}
                      onClick={() => setLedgerPage((p) => Math.max(0, p - 1))}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 6,
                        border: '1px solid #334155',
                        background: '#111827',
                        color: '#F8FAFC',
                        cursor: safePage === 0 ? 'not-allowed' : 'pointer',
                      }}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={safePage + 1 >= totalPages}
                      onClick={() => setLedgerPage((p) => Math.min(totalPages - 1, p + 1))}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 6,
                        border: '1px solid #334155',
                        background: '#111827',
                        color: '#F8FAFC',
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
                <div style={{ fontSize: 12, color: '#94A3B8' }}>
                  Simulate monthly targets interactively below (synced budget edits happen in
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
                    const isOver = row.targetMinor > 0 && row.actualSpentMinor > row.targetMinor;
                    return (
                      <div key={row.categoryId} style={cardStyle}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <strong>{row.categoryName}</strong>
                          <span
                            style={{
                              fontSize: 12,
                              color: isOver ? '#F87171' : '#4ADE80',
                              fontWeight: 600,
                            }}
                          >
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
                            <div style={{ color: '#94A3B8' }}>Actual</div>
                            <strong>{formatMoney(row.actualSpentMinor)}</strong>
                          </div>
                          <div>
                            <div style={{ color: '#94A3B8' }}>Target</div>
                            <strong>
                              {row.targetMinor > 0 ? formatMoney(row.targetMinor) : 'Not set'}
                            </strong>
                          </div>
                          <div>
                            <div style={{ color: '#94A3B8' }}>
                              {row.varianceMinor >= 0 ? 'Surplus' : 'Deficit'}
                            </div>
                            <strong
                              style={{ color: row.varianceMinor >= 0 ? '#4ADE80' : '#F87171' }}
                            >
                              {formatMoney(Math.abs(row.varianceMinor))}
                            </strong>
                          </div>
                        </div>

                        <div
                          style={{
                            height: 6,
                            background: '#1E293B',
                            borderRadius: 999,
                            marginTop: 10,
                          }}
                        >
                          <div
                            style={{
                              height: 6,
                              width: `${Math.min(100, row.percentUsed ?? 0)}%`,
                              background: isOver ? '#EF4444' : '#6366F1',
                              borderRadius: 999,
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
                            style={{
                              flex: 1,
                              padding: '6px 10px',
                              borderRadius: 6,
                              border: '1px solid #334155',
                              background: '#0B1120',
                              color: '#F8FAFC',
                              fontSize: 12,
                            }}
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
                    <div style={{ color: '#94A3B8', fontSize: 12 }}>
                      Total Subtracted (1RK GGN & Noida PG)
                    </div>
                    <div style={{ fontSize: 24, fontWeight: 700, color: '#818CF8', marginTop: 4 }}>
                      {formatMoney(canvasAnalytics.totalHousingMinor)}
                    </div>
                  </div>
                  <div style={cardStyle}>
                    <div style={{ color: '#94A3B8', fontSize: 12 }}>
                      Net Routine Living Spend Remaining
                    </div>
                    <div style={{ fontSize: 24, fontWeight: 700, color: '#4ADE80', marginTop: 4 }}>
                      {formatMoney(canvasAnalytics.kpis.routineLivingSpentMinor)}
                    </div>
                  </div>
                </div>

                <div style={{ ...cardStyle, padding: 0, overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ background: '#0F172A', color: '#94A3B8', textAlign: 'left' }}>
                        <th style={{ padding: '10px 14px' }}>Date</th>
                        <th style={{ padding: '10px 14px' }}>Lease / Category</th>
                        <th style={{ padding: '10px 14px' }}>Description</th>
                        <th style={{ padding: '10px 14px', textAlign: 'right' }}>Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {canvasAnalytics.housingPayments.map((hp) => (
                        <tr key={hp.transaction.id} style={{ borderTop: '1px solid #1E293B' }}>
                          <td style={{ padding: '10px 14px' }}>{formatDate(hp.occurredOn)}</td>
                          <td style={{ padding: '10px 14px' }}>{hp.residenceName}</td>
                          <td style={{ padding: '10px 14px' }}>{hp.description}</td>
                          <td
                            style={{
                              padding: '10px 14px',
                              textAlign: 'right',
                              color: '#818CF8',
                              fontWeight: 600,
                            }}
                          >
                            {formatMoney(hp.amountSpentMinor)}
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
                <div style={{ color: '#94A3B8', fontSize: 13 }}>Net Worth</div>
                <div style={{ fontSize: 24, fontWeight: 700 }}>
                  {formatMoney(data.netWorthMinor)}
                </div>
              </div>
              <div style={cardStyle}>
                <div style={{ color: '#94A3B8', fontSize: 13 }}>Month Income ({data.month})</div>
                <div style={{ fontSize: 24, fontWeight: 700, color: '#4ADE80' }}>
                  {formatMoney(data.monthIncomeMinor)}
                </div>
              </div>
              <div style={cardStyle}>
                <div style={{ color: '#94A3B8', fontSize: 13 }}>Month Spend ({data.month})</div>
                <div style={{ fontSize: 24, fontWeight: 700, color: '#F87171' }}>
                  {formatMoney(data.monthExpenseMinor)}
                </div>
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
                    borderBottom: '1px solid #1E293B',
                  }}
                >
                  <span>
                    {acc.name} ({acc.type})
                  </span>
                  <strong>{formatMoney(acc.balanceMinor, { currency: acc.currency })}</strong>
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
                    borderBottom: '1px solid #1E293B',
                  }}
                >
                  <span>{cat.categoryName}</span>
                  <strong>{formatMoney(cat.spentMinor)}</strong>
                </div>
              ))}
            </div>
          </section>
        )
      ) : (
        <p style={{ marginTop: 24 }}>Loading dashboard...</p>
      )}
    </main>
  );
}
