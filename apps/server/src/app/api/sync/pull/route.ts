import { NextResponse } from 'next/server';
import { ValidationError } from '@tallyo/core';
import { processPull } from '@tallyo/sync';
import { requireAuthContext } from '../../../../lib/auth.js';
import { getServerDb } from '../../../../lib/db.js';
import { errorResponse } from '../../../../lib/http.js';
import { enforceRateLimit } from '../../../../lib/rate-limit.js';

/** GET /api/sync/pull — fetch paged remote changes after cursor, excluding requesting device. */
export async function GET(request: Request): Promise<NextResponse> {
  try {
    const auth = await requireAuthContext(request, { requireDeviceId: true });
    enforceRateLimit(`sync:${auth.userId}`, 60, 60_000);

    const url = new URL(request.url);
    const cursor = Number.parseInt(url.searchParams.get('cursor') ?? '0', 10);
    const limit = Number.parseInt(url.searchParams.get('limit') ?? '500', 10);
    if (!Number.isInteger(cursor) || cursor < 0) {
      throw new ValidationError('Query parameter cursor must be a non-negative integer');
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
      throw new ValidationError('Query parameter limit must be between 1 and 500');
    }

    const result = await processPull({
      db: getServerDb(),
      userId: auth.userId,
      deviceId: auth.deviceId ?? '',
      cursor,
      limit,
    });

    return NextResponse.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
