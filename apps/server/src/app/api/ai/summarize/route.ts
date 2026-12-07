import { NextResponse } from 'next/server';
import { RateLimitError, ValidationError } from '@tallyo/core';
import { MonthlySummaryAggregatesSchema } from '@tallyo/ai';
import { createPgServerRepo } from '@tallyo/db';
import { getServerAiProvider, hashAiCacheKey } from '../../../../lib/ai.js';
import { requireAuthContext } from '../../../../lib/auth.js';
import { getServerDb } from '../../../../lib/db.js';
import { errorResponse } from '../../../../lib/http.js';
import { enforceRateLimit } from '../../../../lib/rate-limit.js';

/** POST /api/ai/summarize — generate monthly spending summary strictly from aggregated numbers. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const auth = await requireAuthContext(request);
    enforceRateLimit(`ai:${auth.userId}`, 10, 60_000);

    const body = await request.json();
    const parsed = MonthlySummaryAggregatesSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.message);
    }

    const db = getServerDb();
    const repo = createPgServerRepo(db);
    const cacheKey = hashAiCacheKey('summarize', parsed.data);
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

    const text = await provider.summarize(parsed.data);
    const payload = { text };
    await repo.setAiCache(cacheKey, 'summarize', JSON.stringify(payload));
    return NextResponse.json(payload);
  } catch (err) {
    return errorResponse(err);
  }
}
