import { NextResponse } from 'next/server';
import { ValidationError } from '@tallyo/core';
import { PushRequestSchema, processPushBatch } from '@tallyo/sync';
import { requireAuthContext } from '../../../../lib/auth.js';
import { getServerDb } from '../../../../lib/db.js';
import { errorResponse } from '../../../../lib/http.js';
import { enforceRateLimit } from '../../../../lib/rate-limit.js';

/** POST /api/sync/push — validate and apply up to 500 client changes inside one Postgres transaction. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const auth = await requireAuthContext(request, { requireDeviceId: true });
    enforceRateLimit(`sync:${auth.userId}`, 60, 60_000);

    const body = await request.json();
    const parsed = PushRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.message);
    }

    const result = await processPushBatch({
      db: getServerDb(),
      userId: auth.userId,
      deviceId: auth.deviceId ?? '',
      changes: parsed.data.changes,
    });

    return NextResponse.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
