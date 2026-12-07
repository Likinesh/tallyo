import { RateLimitError } from '@tallyo/core';

interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();

/** Enforce an in-memory sliding-window rate limit, throwing RateLimitError with Retry-After seconds. */
export function enforceRateLimit(
  key: string,
  maxRequests: number,
  windowMs = 60_000,
  nowMs = Date.now(),
): void {
  const bucket = buckets.get(key) ?? { timestamps: [] };
  const cutoff = nowMs - windowMs;
  bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    buckets.set(key, bucket);
    throw new RateLimitError('Too many requests. Please slow down.', retryAfterSeconds);
  }

  bucket.timestamps.push(nowMs);
  buckets.set(key, bucket);
}

/** Clear in-memory rate-limit buckets (for isolated tests). */
export function resetRateLimitsForTests(): void {
  buckets.clear();
}
