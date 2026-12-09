import { NextResponse } from 'next/server';
import { UnauthorizedError, ValidationError } from '@tallyo/core';
import { AuthSignInSchema } from '@tallyo/sync';
import { createAuth } from '../../../../lib/auth.js';
import { errorResponse } from '../../../../lib/http.js';

/** POST /api/auth/sign-in — verify credentials via Better Auth and return bearer session token. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = await request.json();
    const parsed = AuthSignInSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.message);
    }

    const auth = createAuth();
    const res = await auth.api.signInEmail({
      body: {
        email: parsed.data.email,
        password: parsed.data.password,
      },
      asResponse: true,
    });

    if (!res.ok) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const headerToken = res.headers.get('set-auth-token') ?? '';
    const data = (await res.json()) as {
      token?: string | null;
      user?: { id: string; email: string; name?: string };
    };
    const sessionToken = data.token ?? headerToken;
    if (!sessionToken || !data.user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const response = NextResponse.json({
      token: sessionToken,
      user: {
        id: data.user.id,
        email: data.user.email,
        name: data.user.name ?? '',
      },
    });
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
