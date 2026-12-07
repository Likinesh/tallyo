import { NextResponse } from 'next/server';
import { createAuth, requireAuthContext } from '../../../../lib/auth.js';
import { errorResponse } from '../../../../lib/http.js';

/** POST /api/auth/sign-out — revoke the current Better Auth bearer session. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    await requireAuthContext(request);
    const auth = createAuth();
    await auth.api.signOut({ headers: request.headers });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
