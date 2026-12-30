import { NextResponse } from 'next/server';
import { ValidationError } from '@tallyo/core';
import { AuthForgotPasswordSchema } from '@tallyo/sync';
import { createAuth } from '../../../../lib/auth.js';
import { isPasswordResetEmailConfigured } from '../../../../lib/email.js';
import { errorResponse } from '../../../../lib/http.js';
import { enforceRateLimit } from '../../../../lib/rate-limit.js';

/** POST /api/auth/forgot-password — send a one-time reset link & token via Better Auth. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = await request.json();
    const parsed = AuthForgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.message);
    }

    const email = parsed.data.email.toLowerCase();
    enforceRateLimit(`forgot-password:${email}`, 5, 15 * 60_000);

    if (process.env.NODE_ENV === 'production' && !isPasswordResetEmailConfigured()) {
      return NextResponse.json(
        {
          error: {
            code: 'EMAIL_NOT_CONFIGURED',
            message:
              'Password reset email is not configured on the server yet. Set RESEND_API_KEY and RESEND_FROM_EMAIL in Vercel.',
          },
        },
        { status: 503 },
      );
    }

    const baseUrl =
      process.env.BETTER_AUTH_URL ??
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');
    const redirectTo = `${baseUrl.replace(/\/+$/, '')}/reset-password`;

    const auth = createAuth();
    await auth.api.requestPasswordReset({
      body: {
        email,
        redirectTo,
      },
      asResponse: true,
    });

    // Always return a uniform response to avoid leaking whether an email exists.
    return NextResponse.json({
      ok: true,
      message: 'If an account exists for that email, a password reset link and token have been sent.',
    });
  } catch (err) {
    return errorResponse(err);
  }
}
