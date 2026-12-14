import { NextResponse } from 'next/server';
import { UnauthorizedError, ValidationError } from '@tallyo/core';
import { AuthSignUpSchema } from '@tallyo/sync';
import { createAuth, isEmailAllowedForSignup } from '../../../../lib/auth.js';
import { errorResponse } from '../../../../lib/http.js';

/** POST /api/auth/sign-up — register a user via Better Auth and return bearer token + user. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = await request.json();
    const parsed = AuthSignUpSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.message);
    }

    if (!isEmailAllowedForSignup(parsed.data.email)) {
      return NextResponse.json(
        {
          error: {
            code: 'SIGNUP_RESTRICTED',
            message: 'Sign-up is invite-only for authorized emails.',
          },
        },
        { status: 403 },
      );
    }

    const auth = createAuth();
    const res = await auth.api.signUpEmail({
      body: {
        email: parsed.data.email,
        password: parsed.data.password,
        name: parsed.data.name ?? parsed.data.email.split('@')[0] ?? 'User',
      },
      asResponse: true,
    });

    if (!res.ok) {
      const errJson = (await res.json().catch(() => ({}))) as { message?: string };
      throw new ValidationError(errJson.message ?? 'Could not create account');
    }

    const token = res.headers.get('set-auth-token') ?? '';
    const data = (await res.json()) as {
      token?: string | null;
      user?: { id: string; email: string; name?: string };
    };
    const sessionToken = data.token ?? token;
    if (!sessionToken || !data.user) {
      throw new UnauthorizedError('Sign-up did not issue a session token');
    }

    const response = NextResponse.json(
      {
        token: sessionToken,
        user: {
          id: data.user.id,
          email: data.user.email,
          name: data.user.name ?? '',
        },
      },
      { status: 201 },
    );
    response.cookies.set('tallyo_session', sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  } catch (err) {
    return errorResponse(err);
  }
}
