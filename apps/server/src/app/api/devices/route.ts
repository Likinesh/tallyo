import { NextResponse } from 'next/server';
import { ValidationError } from '@tallyo/core';
import { createPgServerRepo } from '@tallyo/db';
import { RegisterDeviceSchema } from '@tallyo/sync';
import { requireAuthContext } from '../../../lib/auth.js';
import { getServerDb } from '../../../lib/db.js';
import { errorResponse } from '../../../lib/http.js';

/** POST /api/devices — register or update a user's device record. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const auth = await requireAuthContext(request);
    const body = await request.json();
    const parsed = RegisterDeviceSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.message);
    }

    const repo = createPgServerRepo(getServerDb());
    const device = await repo.registerDevice({
      userId: auth.userId,
      deviceId: parsed.data.deviceId,
      name: parsed.data.name,
      platform: parsed.data.platform,
    });

    return NextResponse.json({ device });
  } catch (err) {
    return errorResponse(err);
  }
}

/** GET /api/devices — list active devices for the authenticated user. */
export async function GET(request: Request): Promise<NextResponse> {
  try {
    const auth = await requireAuthContext(request);
    const repo = createPgServerRepo(getServerDb());
    const devices = await repo.listDevices(auth.userId);
    return NextResponse.json({ devices });
  } catch (err) {
    return errorResponse(err);
  }
}
