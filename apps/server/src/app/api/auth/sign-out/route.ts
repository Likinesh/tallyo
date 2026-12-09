import { NextResponse } from 'next/server';
import { createAuth, requireAuthContext } from '../../../../lib/auth.js';
import { errorResponse } from '../../../../lib/http.js';

/** POST /api/auth/sign-out — revoke the current Better Auth bearer/cookie session. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    await requireAuthContext(request);
    const auth = createAuth();
    await auth.api.signOut({ headers: request.headers });
    const response = NextResponse.json({ ok: true });
    response.cookies.set('tallyo_session', '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 0,
    });
    return response;
  } catch (err) {
    return errorResponse(err);
  }
}
