'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { formatMoney } from '@tallyo/core';

interface DashboardData {
  month: string;
  netWorthMinor: number;
  monthIncomeMinor: number;
  monthExpenseMinor: number;
  accounts: { id: string; name: string; type: string; currency: string; balanceMinor: number }[];
  topCategories: { categoryName: string; spentMinor: number }[];
}

/** Read-only PWA companion dashboard for Tallyo (T5.5). */
export default function CompanionDashboardPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
  }, []);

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

  async function handleSignIn(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch('/api/auth/sign-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      setError('Invalid credentials');
      return;
    }
    const body = (await res.json()) as { token: string };
    setToken(body.token);
    await loadDashboard(body.token);
  }

  return (
    <main style={{ maxWidth: 840, margin: '0 auto', padding: 24 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 28 }}>Tallyo Companion</h1>
          <p style={{ color: '#94A3B8', marginTop: 4 }}>Read-only synced overview</p>
        </div>
        {token ? (
          <button
            type="button"
            onClick={() => {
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
        ) : null}
      </header>

      {!token ? (
        <form
          onSubmit={handleSignIn}
          aria-label="Sign in to read-only companion"
          style={{
            marginTop: 24,
            background: '#111827',
            padding: 20,
            borderRadius: 12,
            border: '1px solid #1E293B',
            display: 'grid',
            gap: 12,
            maxWidth: 400,
          }}
        >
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
            Sign in
          </button>
        </form>
      ) : data ? (
        <section style={{ marginTop: 24, display: 'grid', gap: 16 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 12,
            }}
          >
            <div style={{ background: '#111827', padding: 16, borderRadius: 12 }}>
              <div style={{ color: '#94A3B8', fontSize: 13 }}>Net Worth</div>
              <div style={{ fontSize: 24, fontWeight: 700 }}>{formatMoney(data.netWorthMinor)}</div>
            </div>
            <div style={{ background: '#111827', padding: 16, borderRadius: 12 }}>
              <div style={{ color: '#94A3B8', fontSize: 13 }}>Month Income ({data.month})</div>
              <div style={{ fontSize: 24, fontWeight: 700, color: '#4ADE80' }}>
                {formatMoney(data.monthIncomeMinor)}
              </div>
            </div>
            <div style={{ background: '#111827', padding: 16, borderRadius: 12 }}>
              <div style={{ color: '#94A3B8', fontSize: 13 }}>Month Spend ({data.month})</div>
              <div style={{ fontSize: 24, fontWeight: 700, color: '#F87171' }}>
                {formatMoney(data.monthExpenseMinor)}
              </div>
            </div>
          </div>

          <div style={{ background: '#111827', padding: 16, borderRadius: 12 }}>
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

          <div style={{ background: '#111827', padding: 16, borderRadius: 12 }}>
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
      ) : (
        <p style={{ marginTop: 24 }}>Loading dashboard...</p>
      )}
    </main>
  );
}
