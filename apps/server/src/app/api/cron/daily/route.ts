import { createHash, timingSafeEqual } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { UnauthorizedError } from '@tallyo/core';
import { getServerDb } from '../../../../lib/db.js';
import { errorResponse } from '../../../../lib/http.js';

const NEON_FREE_STORAGE_CAP_BYTES = 512 * 1024 * 1024;

function matchesCronSecret(authHeader: string, expectedSecret: string): boolean {
  if (!expectedSecret) return false;
  const expectedHeader = `Bearer ${expectedSecret}`;
  const a = createHash('sha256').update(authHeader).digest();
  const b = createHash('sha256').update(expectedHeader).digest();
  return timingSafeEqual(a, b);
}

/** GET /api/cron/daily — scheduled maintenance checking Neon free-tier storage threshold (>70%). */
export async function GET(request: Request): Promise<NextResponse> {
  try {
    const cronSecret = process.env.CRON_SECRET ?? '';
    const authHeader = request.headers.get('authorization') ?? '';
    if (!matchesCronSecret(authHeader, cronSecret)) {
      throw new UnauthorizedError('Invalid CRON_SECRET');
    }

    const db = getServerDb();
    const sizeRes = await db.execute(
      sql`SELECT pg_database_size(current_database())::bigint AS size_bytes`,
    );
    const row = (sizeRes as { rows?: { size_bytes?: string | number }[] }).rows?.[0];
    const sizeBytes = Number(row?.size_bytes ?? 0);
    const usageRatio = sizeBytes / NEON_FREE_STORAGE_CAP_BYTES;

    return NextResponse.json({
      ok: true,
      storageBytes: sizeBytes,
      usagePercent: Number((usageRatio * 100).toFixed(2)),
      warning: usageRatio >= 0.7 ? 'Database storage exceeds 70% of Neon Free cap' : null,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
