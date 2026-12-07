import { NextResponse } from 'next/server';
import { z } from 'zod';
import { RateLimitError, ValidationError } from '@tallyo/core';
import { assertRedacted } from '@tallyo/ai';
import { createPgServerRepo } from '@tallyo/db';
import { getServerAiProvider, hashAiCacheKey } from '../../../../lib/ai.js';
import { requireAuthContext } from '../../../../lib/auth.js';
import { getServerDb } from '../../../../lib/db.js';
import { errorResponse } from '../../../../lib/http.js';
import { enforceRateLimit } from '../../../../lib/rate-limit.js';

const CategorizeRequestSchema = z.object({
  redactedMerchant: z.string().trim().min(1).max(200),
  amountBucket: z.string().trim().min(1).max(40),
  categories: z.array(z.string().trim().min(1)).min(1).max(100),
});

/** POST /api/ai/categorize — redacted cloud categorization fallback with rate limits and caching. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const auth = await requireAuthContext(request);
    enforceRateLimit(`ai:${auth.userId}`, 10, 60_000);

    const body = await request.json();
    const parsed = CategorizeRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.message);
    }

    assertRedacted(parsed.data.redactedMerchant);

    const db = getServerDb();
    const repo = createPgServerRepo(db);
    const cacheKey = hashAiCacheKey('categorize', parsed.data);
    const cached = await repo.getAiCache(cacheKey);
    if (cached) {
      return NextResponse.json(JSON.parse(cached) as unknown);
    }

    const today = new Date().toISOString().slice(0, 10);
    const allowed = await repo.consumeAiDailyQuota(auth.userId, today, 10);
    if (!allowed) {
      throw new RateLimitError(
        'Daily cloud AI quota (10 calls/day) exceeded. Try again tomorrow.',
        3600,
      );
    }

    const provider = getServerAiProvider();
    if (!provider) {
      throw new ValidationError('Cloud AI provider is not configured on the server.');
    }

    const result = await provider.categorize(parsed.data);
    await repo.setAiCache(cacheKey, 'categorize', JSON.stringify(result));
    return NextResponse.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
