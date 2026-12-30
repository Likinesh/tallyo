import { NextResponse } from 'next/server';
import { ValidationError } from '@tallyo/core';
import { AuthResetPasswordSchema } from '@tallyo/sync';
import { createAuth } from '../../../../lib/auth.js';
import { errorResponse } from '../../../../lib/http.js';
import { enforceRateLimit } from '../../../../lib/rate-limit.js';

/** POST /api/auth/reset-password — exchange a valid one-time reset token for a new password. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = await request.json();
    const parsed = AuthResetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.message);
    }

    enforceRateLimit(`reset-password:${parsed.data.token.slice(0, 16)}`, 10, 15 * 60_000);

    const auth = createAuth();
    const res = await auth.api.resetPassword({
      body: {
        token: parsed.data.token,
        newPassword: parsed.data.newPassword,
      },
      asResponse: true,
    });

    if (!res.ok) {
      const errJson = (await res.json().catch(() => ({}))) as { message?: string };
      return NextResponse.json(
        {
          error: {
            code: 'INVALID_RESET_TOKEN',
            message: errJson.message ?? 'Invalid or expired reset token. Please request a new one.',
          },
        },
        { status: 400 },
      );
    }

    return NextResponse.json({
      ok: true,
      message: 'Password updated. You can now sign in with your new password.',
    });
  } catch (err) {
    return errorResponse(err);
  }
}
