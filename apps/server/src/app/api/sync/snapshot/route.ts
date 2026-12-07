import { NextResponse } from 'next/server';
import { processSnapshot } from '@tallyo/sync';
import { requireAuthContext } from '../../../../lib/auth.js';
import { getServerDb } from '../../../../lib/db.js';
import { errorResponse } from '../../../../lib/http.js';
import { enforceRateLimit } from '../../../../lib/rate-limit.js';

/** GET /api/sync/snapshot — return complete user-scoped snapshot for bootstrapping a new device. */
export async function GET(request: Request): Promise<NextResponse> {
  try {
    const auth = await requireAuthContext(request, { requireDeviceId: true });
    enforceRateLimit(`sync:${auth.userId}`, 60, 60_000);

    const snapshot = await processSnapshot({
      db: getServerDb(),
      userId: auth.userId,
    });

    return NextResponse.json(snapshot);
  } catch (err) {
    return errorResponse(err);
  }
}
