import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ValidationError } from '@tallyo/core';
import { createPgServerRepo } from '@tallyo/db';
import { RegisterDeviceSchema } from '@tallyo/sync';
import { requireAuthContext } from '../../../lib/auth.js';
import { getServerDb } from '../../../lib/db.js';
import { errorResponse } from '../../../lib/http.js';

const RenameDeviceSchema = z.object({
  deviceId: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
});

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

/** PATCH /api/devices — rename an active device owned by the authenticated user (F-20). */
export async function PATCH(request: Request): Promise<NextResponse> {
  try {
    const auth = await requireAuthContext(request);
    const body = await request.json();
    const parsed = RenameDeviceSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.message);
    }
    const repo = createPgServerRepo(getServerDb());
    const device = await repo.renameDevice({
      userId: auth.userId,
      deviceId: parsed.data.deviceId,
      name: parsed.data.name,
    });
    return NextResponse.json({ device });
  } catch (err) {
    return errorResponse(err);
  }
}

/** DELETE /api/devices — revoke a device or sign out everywhere (`?all=true`) (F-20 / SEC-5). */
export async function DELETE(request: Request): Promise<NextResponse> {
  try {
    const auth = await requireAuthContext(request);
    const url = new URL(request.url);
    const all = url.searchParams.get('all') === 'true';
    const deviceId = url.searchParams.get('deviceId');
    const repo = createPgServerRepo(getServerDb());

    if (all) {
      await repo.revokeAllSessionsAndDevices(auth.userId);
      return NextResponse.json({ ok: true, revokedAll: true });
    }
    if (!deviceId) {
      throw new ValidationError('Provide deviceId or all=true');
    }
    await repo.revokeDevice({ userId: auth.userId, deviceId });
    return NextResponse.json({ ok: true, revokedDeviceId: deviceId });
  } catch (err) {
    return errorResponse(err);
  }
}
