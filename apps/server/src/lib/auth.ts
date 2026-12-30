import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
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
import { sendPasswordResetEmail } from './email.js';

/** Check whether an email is permitted to sign up when ALLOWED_SIGNUP_EMAILS is configured. */
export function isEmailAllowedForSignup(
  email: string,
  rawAllowlist = process.env.ALLOWED_SIGNUP_EMAILS,
): boolean {
  if (!rawAllowlist || !rawAllowlist.trim()) return true;
  const allowed = rawAllowlist
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.length === 0) return true;
  return allowed.includes(email.trim().toLowerCase());
}

/** Create a Better Auth instance bound to a Drizzle Postgres DB handle. */
export function createAuth(db: TallyoPgDb = getServerDb()) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('AUTH_SECRET must be configured with at least 32 characters.');
  }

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
      resetPasswordTokenExpiresIn: 900,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url, token }) => {
        await sendPasswordResetEmail({
          to: user.email,
          url,
          token,
          userName: user.name,
        });
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (!isEmailAllowedForSignup(user.email)) {
              throw new APIError('FORBIDDEN', {
                message: 'Sign-up is invite-only for authorized emails.',
              });
            }
          },
        },
      },
    },
    plugins: [bearer()],
  });
}

/** Extract Better Auth token either from Authorization Bearer header or HttpOnly cookie (SEC-5). */
function resolveRequestToken(request: Request): string | null {
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim() || null;
  }
  const cookieHeader = request.headers.get('cookie') ?? '';
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === 'tallyo_session') {
      const val = decodeURIComponent(part.slice(eqIdx + 1).trim());
      return val || null;
    }
  }
  return null;
}

/** Authenticate an incoming Request using Better Auth bearer session or HttpOnly cookie and optional X-Device-Id header. */
export async function requireAuthContext(
  request: Request,
  options?: { requireDeviceId?: boolean; db?: TallyoPgDb },
): Promise<{ userId: string; email: string; deviceId: string | null }> {
  const token = resolveRequestToken(request);
  if (!token) {
    throw new UnauthorizedError('Missing Bearer token');
  }

  const normalizedHeaders = new Headers(request.headers);
  if (!normalizedHeaders.has('authorization')) {
    normalizedHeaders.set('authorization', `Bearer ${token}`);
  }

  const auth = createAuth(options?.db ?? getServerDb());
  const session = await auth.api.getSession({ headers: normalizedHeaders });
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
