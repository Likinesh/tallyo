import { RateLimitError, SyncError } from '@tallyo/core';
import type { SyncTransport } from './client-sync.js';

/** Summary latency statistics in milliseconds for Sync Lab benchmark runs. */
export interface LatencyPercentileSummary {
  count: number;
  minMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  meanMs: number;
}

/** Metrics and chaos injection hooks collected by createInstrumentedSyncTransport. */
export interface SyncLabMetrics {
  pushLatenciesMs: number[];
  pullLatenciesMs: number[];
  snapshotLatenciesMs: number[];
  bytesSent: number;
  bytesReceived: number;
  injectedFailures: number;
}

export interface InstrumentedSyncTransportOptions {
  /** Inject N transient SyncError failures on push before succeeding. */
  failNextPushCount?: number;
  /** Inject N transient SyncError failures on pull before succeeding. */
  failNextPullCount?: number;
  /** Throw RateLimitError(retryAfterSeconds) once on the next pull. */
  rateLimitNextCallSec?: number;
  /** Artificial network delay per RPC in milliseconds. */
  simulatedLatencyMs?: number;
}

function roundMs(value: number): number {
  return Number(value.toFixed(2));
}

function pickPercentile(sorted: readonly number[], pct: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((pct / 100) * sorted.length) - 1;
  const clamped = Math.max(0, Math.min(sorted.length - 1, rank));
  return sorted[clamped] ?? 0;
}

/** Compute deterministic min/p50/p95/p99/max/mean latency metrics from millisecond samples. */
export function computeLatencyPercentiles(samplesMs: readonly number[]): LatencyPercentileSummary {
  if (samplesMs.length === 0) {
    return { count: 0, minMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0, meanMs: 0 };
  }
  const sorted = [...samplesMs].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    minMs: roundMs(sorted[0] ?? 0),
    p50Ms: roundMs(pickPercentile(sorted, 50)),
    p95Ms: roundMs(pickPercentile(sorted, 95)),
    p99Ms: roundMs(pickPercentile(sorted, 99)),
    maxMs: roundMs(sorted[sorted.length - 1] ?? 0),
    meanMs: roundMs(sum / sorted.length),
  };
}

/** Wrap a SyncTransport with latency/byte instrumentation and optional chaos fault injection. */
export function createInstrumentedSyncTransport(
  inner: SyncTransport,
  options?: InstrumentedSyncTransportOptions,
): SyncTransport & { readonly metrics: SyncLabMetrics } {
  let remainingPushFails = options?.failNextPushCount ?? 0;
  let remainingPullFails = options?.failNextPullCount ?? 0;
  let remainingRateLimitSec = options?.rateLimitNextCallSec ?? 0;
  const delayMs = options?.simulatedLatencyMs ?? 0;

  const metrics: SyncLabMetrics = {
    pushLatenciesMs: [],
    pullLatenciesMs: [],
    snapshotLatenciesMs: [],
    bytesSent: 0,
    bytesReceived: 0,
    injectedFailures: 0,
  };

  const pauseIfNeeded = async () => {
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  };

  return {
    metrics,
    async push(changes) {
      await pauseIfNeeded();
      if (remainingPushFails > 0) {
        remainingPushFails--;
        metrics.injectedFailures++;
        throw new SyncError('Simulated transient push 503 failure');
      }
      const reqBytes = new TextEncoder().encode(JSON.stringify(changes)).byteLength;
      metrics.bytesSent += reqBytes;
      const t0 = performance.now();
      const res = await inner.push(changes);
      metrics.pushLatenciesMs.push(performance.now() - t0);
      metrics.bytesReceived += new TextEncoder().encode(JSON.stringify(res)).byteLength;
      return res;
    },
    async pull(cursor, limit) {
      await pauseIfNeeded();
      if (remainingRateLimitSec > 0) {
        const retryAfter = remainingRateLimitSec;
        remainingRateLimitSec = 0;
        metrics.injectedFailures++;
        throw new RateLimitError('Simulated 429 rate limit', retryAfter);
      }
      if (remainingPullFails > 0) {
        remainingPullFails--;
        metrics.injectedFailures++;
        throw new SyncError('Simulated transient pull timeout');
      }
      const t0 = performance.now();
      const res = await inner.pull(cursor, limit);
      metrics.pullLatenciesMs.push(performance.now() - t0);
      metrics.bytesReceived += new TextEncoder().encode(JSON.stringify(res)).byteLength;
      return res;
    },
    async snapshot() {
      await pauseIfNeeded();
      const t0 = performance.now();
      const res = await inner.snapshot();
      metrics.snapshotLatenciesMs.push(performance.now() - t0);
      metrics.bytesReceived += new TextEncoder().encode(JSON.stringify(res)).byteLength;
      return res;
    },
  };
}
