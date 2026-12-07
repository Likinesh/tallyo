import { createHash } from 'node:crypto';
import { createCloudAiProvider, type CloudAiProvider } from '@tallyo/ai';

let overrideAiProvider: CloudAiProvider | null = null;

/** Inject a deterministic mock CloudAiProvider for server integration tests. */
export function setAiProviderForTests(provider: CloudAiProvider | null): void {
  overrideAiProvider = provider;
}

/** Resolve the active CloudAiProvider from override or server environment variables. */
export function getServerAiProvider(): CloudAiProvider | null {
  if (overrideAiProvider) return overrideAiProvider;
  return createCloudAiProvider({
    AI_PROVIDER: process.env.AI_PROVIDER,
    AI_API_KEY: process.env.AI_API_KEY,
    AI_BASE_URL: process.env.AI_BASE_URL,
    AI_MODEL: process.env.AI_MODEL,
  });
}

/** Compute a stable SHA-256 cache key for redacted AI proxy requests. */
export function hashAiCacheKey(endpoint: string, payload: unknown): string {
  return createHash('sha256')
    .update(`${endpoint}:${JSON.stringify(payload)}`)
    .digest('hex');
}
