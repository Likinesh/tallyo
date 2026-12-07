import { toNextJsHandler } from 'better-auth/next-js';
import { createAuth } from '../../../../lib/auth.js';

/** Better Auth catch-all Next.js handler for standard auth flows. */
export async function GET(request: Request): Promise<Response> {
  const { GET: handler } = toNextJsHandler(createAuth());
  return handler(request);
}

/** Better Auth catch-all Next.js POST handler. */
export async function POST(request: Request): Promise<Response> {
  const { POST: handler } = toNextJsHandler(createAuth());
  return handler(request);
}
