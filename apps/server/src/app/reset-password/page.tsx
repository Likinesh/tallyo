'use client';

import { useEffect, useState, type FormEvent } from 'react';

export default function ResetPasswordPage() {
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('token');
    if (urlToken) setToken(urlToken);
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!token.trim()) {
      setError('Please enter your password reset token.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: token.trim(), newPassword }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        setError(json.error?.message ?? 'Invalid or expired reset token.');
        return;
      }
      setSuccess(json.message ?? 'Password updated. You can now sign in with your new password.');
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      setError('Could not reach the server. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyToken = async () => {
    if (!token.trim()) return;
    try {
      await navigator.clipboard.writeText(token.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure in restricted browsers.
    }
  };

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: 24,
        background:
          'radial-gradient(circle at 20% 0%, rgba(229,192,123,0.12), transparent 45%), #0a0d10',
        color: '#f3f5f8',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 440,
          background: '#11161c',
          border: '1px solid #2a3545',
          borderRadius: 18,
          padding: 32,
          boxShadow: '0 20px 60px rgba(0,0,0,0.65)',
        }}
      >
        <div style={{ color: '#e5c07b', fontWeight: 700, fontSize: 13, letterSpacing: '0.06em' }}>
          TALLYO VAULT
        </div>
        <h1 style={{ margin: '8px 0 6px', fontSize: 26, fontWeight: 700 }}>Reset your password</h1>
        <p style={{ margin: '0 0 22px', fontSize: 13, color: '#94a3b8', lineHeight: 1.5 }}>
          Choose a new password (at least 8 characters) for your Tallyo account. All existing
          sessions will be signed out for security.
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'grid', gap: 14 }}>
          <label style={{ display: 'grid', gap: 6, fontSize: 12, color: '#b9c2cf' }}>
            <span>Reset token</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste reset token from email"
                style={{
                  flex: 1,
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid #2a3545',
                  background: '#171e27',
                  color: '#f3f5f8',
                  fontSize: 13,
                  fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
                }}
              />
              {token.trim() ? (
                <button
                  type="button"
                  onClick={() => void copyToken()}
                  style={{
                    padding: '0 12px',
                    borderRadius: 10,
                    border: '1px solid #2a3545',
                    background: '#171e27',
                    color: '#e5c07b',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {copied ? 'Copied' : 'Copy'}
                </button>
              ) : null}
            </div>
          </label>

          <label style={{ display: 'grid', gap: 6, fontSize: 12, color: '#b9c2cf' }}>
            <span>New password</span>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 8 characters"
              autoComplete="new-password"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #2a3545',
                background: '#171e27',
                color: '#f3f5f8',
                fontSize: 13,
              }}
            />
          </label>

          <label style={{ display: 'grid', gap: 6, fontSize: 12, color: '#b9c2cf' }}>
            <span>Confirm new password</span>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your new password"
              autoComplete="new-password"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #2a3545',
                background: '#171e27',
                color: '#f3f5f8',
                fontSize: 13,
              }}
            />
          </label>

          {error ? (
            <div
              role="alert"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid rgba(251,113,133,0.4)',
                background: 'rgba(251,113,133,0.1)',
                color: '#fb7185',
                fontSize: 12,
              }}
            >
              {error}
            </div>
          ) : null}

          {success ? (
            <div
              role="status"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid rgba(52,211,153,0.4)',
                background: 'rgba(52,211,153,0.1)',
                color: '#34d399',
                fontSize: 12,
              }}
            >
              {success}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            style={{
              marginTop: 4,
              padding: '11px 16px',
              borderRadius: 10,
              border: 'none',
              background: '#e5c07b',
              color: '#0a0d10',
              fontSize: 14,
              fontWeight: 700,
              cursor: submitting ? 'wait' : 'pointer',
              opacity: submitting ? 0.7 : 1,
            }}
          >
            {submitting ? 'Updating password...' : 'Update password'}
          </button>

          <a
            href="/"
            style={{
              marginTop: 4,
              textAlign: 'center',
              fontSize: 12,
              color: '#e5c07b',
              textDecoration: 'none',
            }}
          >
            Back to Tallyo sign in
          </a>
        </form>
      </div>
    </main>
  );
}
