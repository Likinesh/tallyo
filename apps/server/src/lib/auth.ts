import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { bearer } from 'better-auth/plugins/bearer';
import { UnauthorizedError, UuidSchema } from '@tallyo/core';
import {
  pgAuthAccountsTable,
  pgSessionsTable,
  pgUsersTable,
  pgVerificationsTable,
  type TallyoPgDb,
} from '@tallyo/db';
import { getServerDb } from './db.js';

/** Create a Better Auth instance bound to a Drizzle Postgres DB handle. */
export function createAuth(db: TallyoPgDb = getServerDb()) {
  const secret = process.env.AUTH_SECRET ?? 'tallyo-dev-only-secret-change-in-production-32bytes';

  const resolvedBaseUrl =
    process.env.BETTER_AUTH_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');

  return betterAuth({
    secret,
    baseURL: resolvedBaseUrl,
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: pgUsersTable,
        session: pgSessionsTable,
        account: pgAuthAccountsTable,
        verification: pgVerificationsTable,
      },
    }),
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
    },
    plugins: [bearer()],
  });
}

/** Authenticate an incoming Request using Better Auth bearer session and optional X-Device-Id header. */
export async function requireAuthContext(
  request: Request,
  options?: { requireDeviceId?: boolean; db?: TallyoPgDb },
): Promise<{ userId: string; email: string; deviceId: string | null }> {
  const authHeader = request.headers.get('authorization');
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    throw new UnauthorizedError('Missing Bearer token');
  }

  const auth = createAuth(options?.db ?? getServerDb());
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user?.id || !session?.session) {
    throw new UnauthorizedError('Invalid or expired session token');
  }
  const expiresAt = new Date(session.session.expiresAt).getTime();
  if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) {
    throw new UnauthorizedError('Session expired');
  }

  const rawDeviceId = request.headers.get('x-device-id');
  if (options?.requireDeviceId) {
    const parsed = UuidSchema.safeParse(rawDeviceId ?? '');
    if (!parsed.success) {
      throw new UnauthorizedError('Missing or invalid X-Device-Id UUID header');
    }
    return {
      userId: session.user.id,
      email: session.user.email,
      deviceId: parsed.data,
    };
  }

  return {
    userId: session.user.id,
    email: session.user.email,
    deviceId: rawDeviceId,
  };
}
