/** Minimal email delivery helper for password reset links & tokens via Resend REST API. */

export interface PasswordResetEmailPayload {
  to: string;
  url: string;
  token: string;
  userName?: string | null;
}

type EmailSenderFn = (payload: PasswordResetEmailPayload) => Promise<void>;

let testEmailSender: EmailSenderFn | null = null;

/** Override email delivery in server tests without touching external networks. */
export function setPasswordResetEmailSenderForTests(sender: EmailSenderFn | null): void {
  testEmailSender = sender;
}

/** Return whether an email delivery provider is configured (or overridden in tests). */
export function isPasswordResetEmailConfigured(): boolean {
  return Boolean(testEmailSender || process.env.RESEND_API_KEY?.trim());
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Send a password reset email containing both the browser link and copyable desktop token. */
export async function sendPasswordResetEmail(payload: PasswordResetEmailPayload): Promise<void> {
  if (testEmailSender) {
    await testEmailSender(payload);
    return;
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    if (process.env.NODE_ENV !== 'production') {
      console.info(
        `[Tallyo dev password reset] to=${payload.to} token=${payload.token} url=${payload.url}`,
      );
      return;
    }
    throw new Error(
      'Password reset email is not configured on the server yet. Set RESEND_API_KEY and RESEND_FROM_EMAIL in Vercel.',
    );
  }

  const from = process.env.RESEND_FROM_EMAIL?.trim() || 'Tallyo <onboarding@resend.dev>';
  const safeName = escapeHtml(payload.userName?.trim() || 'there');
  const safeUrl = escapeHtml(payload.url);
  const safeToken = escapeHtml(payload.token);

  const html = `
<!doctype html>
<html>
  <body style="margin:0;padding:32px;background:#0a0d10;color:#f3f5f8;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;">
    <div style="max-width:520px;margin:0 auto;background:#11161c;border:1px solid #2a3545;border-radius:16px;padding:32px;">
      <h1 style="margin:0 0 8px;font-size:24px;color:#e5c07b;">Tallyo</h1>
      <h2 style="margin:0 0 16px;font-size:18px;font-weight:600;color:#f3f5f8;">Reset your password</h2>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#b9c2cf;">
        Hi ${safeName}, we received a request to reset your Tallyo account password.
        Click the button below to choose a new password. This link expires in 15 minutes.
      </p>
      <p style="margin:0 0 24px;">
        <a href="${safeUrl}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#e5c07b;color:#0a0d10;font-weight:600;font-size:14px;text-decoration:none;">
          Reset Password
        </a>
      </p>
      <p style="margin:0 0 8px;font-size:12px;color:#7f8b9c;">
        Using Tallyo Desktop? You can also paste this one-time reset token directly in the app:
      </p>
      <div style="padding:10px 14px;border-radius:8px;background:#171e27;border:1px solid #2a3545;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:13px;color:#ebd094;word-break:break-all;">
        ${safeToken}
      </div>
      <p style="margin:24px 0 0;font-size:12px;color:#7f8b9c;">
        If you didn't request this, you can safely ignore this email.
      </p>
    </div>
  </body>
</html>`.trim();

  const text = [
    `Hi ${payload.userName?.trim() || 'there'},`,
    '',
    'We received a request to reset your Tallyo account password.',
    `Open this link (expires in 15 minutes): ${payload.url}`,
    '',
    `Or paste this reset token in Tallyo Desktop: ${payload.token}`,
    '',
    "If you didn't request this, you can safely ignore this email.",
  ].join('\n');

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [payload.to],
      subject: 'Reset your Tallyo password',
      html,
      text,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Failed to send password reset email (${res.status})${errText ? `: ${errText.slice(0, 200)}` : ''}`);
  }
}
