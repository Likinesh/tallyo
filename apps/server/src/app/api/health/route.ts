import { sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getServerDb } from '../../../lib/db.js';

export const dynamic = 'force-dynamic';

/** GET /api/health — stateless liveness and Postgres connectivity check. */
export async function GET(): Promise<NextResponse> {
  try {
    const db = getServerDb();
    await db.execute(sql`SELECT 1`);
    return NextResponse.json({ ok: true, status: 'healthy', db: 'connected' });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        status: 'degraded',
        error: err instanceof Error ? err.message : 'db_error',
        vercelEnv: process.env.VERCEL_ENV ?? 'local',
        nodeVersion: process.version,
        hasDatabaseUrl: Boolean(process.env.DATABASE_URL),
        hasAuthSecret: Boolean(process.env.AUTH_SECRET),
        hasAiProvider: Boolean(process.env.AI_PROVIDER),
      },
      { status: 503 },
    );
  }
}
