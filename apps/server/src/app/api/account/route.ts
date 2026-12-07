import { NextResponse } from 'next/server';
import { createPgServerRepo } from '@tallyo/db';
import { requireAuthContext } from '../../../lib/auth.js';
import { getServerDb } from '../../../lib/db.js';
import { errorResponse } from '../../../lib/http.js';

/** DELETE /api/account — permanently delete the authenticated user and all cascaded sync data. */
export async function DELETE(request: Request): Promise<NextResponse> {
  try {
    const auth = await requireAuthContext(request);
    const repo = createPgServerRepo(getServerDb());
    await repo.deleteUserAccount(auth.userId);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return errorResponse(err);
  }
}
