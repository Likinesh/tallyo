import { RateLimitError, SyncError } from '@tallyo/core';
import {
  applyRemoteChanges,
  createChangeLogRepo,
  createSyncStateRepo,
  type TallyoPgDb,
  type TallyoSqliteDb,
} from '@tallyo/db';
import {
  PullResponseSchema,
  PushResponseSchema,
  SnapshotResponseSchema,
  type ChangeRecord,
  type PullResponse,
  type PushResponse,
  type SnapshotResponse,
  type SyncConflictWarning,
  type SyncedTable,
} from './schemas.js';
import { processPull, processPushBatch, processSnapshot } from './server-engine.js';

const MAX_SYNC_RESPONSE_BYTES = 16 * 1024 * 1024;

/** Transport abstraction separating sync protocol logic from HTTP/fetch or in-process mocks. */
export interface SyncTransport {
  /** Push up to 500 change records to the server. */
  push(changes: readonly ChangeRecord[]): Promise<PushResponse>;
  /** Pull remote changes after cursor up to limit. */
  pull(cursor: number, limit?: number): Promise<PullResponse>;
  /** Fetch a full snapshot for bootstrapping a clean device. */
  snapshot(): Promise<SnapshotResponse>;
}

/** Sync client status reported to Desktop and Mobile UIs. */
export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'rate_limited' | 'error';

/** Observable sync state snapshot. */
export interface SyncStatusSnapshot {
  status: SyncStatus;
  lastSyncAt: number | null;
  pendingCount: number;
  conflictsResolved: number;
  consecutiveFailures: number;
  nextRetryAt: number | null;
  lastError: string | null;
  conflictWarnings?: SyncConflictWarning[];
}

/** Compute exponential backoff delay (2s, 4s, 8s, ... up to 5 minutes). */
export function getBackoffDelayMs(attempt: number): number {
  const clamped = Math.max(0, Math.min(attempt, 10));
  return Math.min(300_000, 2000 * 2 ** clamped);
}

/** Return true when a background auto-sync loop should defer due to active sync or backoff window. */
export function shouldSkipAutoSync(
  snapshot: Pick<SyncStatusSnapshot, 'status' | 'nextRetryAt'> | null | undefined,
  nowMs: number,
): boolean {
  if (!snapshot) return false;
  if (snapshot.status === 'syncing') return true;
  return snapshot.nextRetryAt !== null && snapshot.nextRetryAt > nowMs;
}

/** Create an HTTP SyncTransport communicating with the Next.js API over HTTPS. */
export function createHttpSyncTransport(options: {
  baseUrl: string;
  deviceId: string;
  getAuthToken: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
}): SyncTransport {
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const cleanBase = options.baseUrl.replace(/\/+$/, '');

  async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
    const token = await options.getAuthToken();
    if (!token) {
      throw new SyncError('Not signed in; sync paused');
    }

    const res = await fetchFn(`${cleanBase}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'X-Device-Id': options.deviceId,
        ...(init?.headers ?? {}),
      },
    });

    if (res.status === 429) {
      const retryHeader = res.headers.get('Retry-After');
      const retrySeconds = retryHeader ? Number.parseInt(retryHeader, 10) || 60 : 60;
      throw new RateLimitError('Sync rate limit reached; try again shortly', retrySeconds);
    }

    if (!res.ok) {
      throw new SyncError(`Sync request failed (${res.status}).`);
    }

    const contentLength = res.headers.get('Content-Length');
    const declaredLength = contentLength ? Number.parseInt(contentLength, 10) : null;
    if (
      declaredLength !== null &&
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_SYNC_RESPONSE_BYTES
    ) {
      throw new SyncError('Sync response exceeded the permitted size.');
    }

    const responseText = await res.text();
    const responseBytes = new TextEncoder().encode(responseText).byteLength;
    if (responseBytes > MAX_SYNC_RESPONSE_BYTES) {
      throw new SyncError('Sync response exceeded the permitted size.');
    }

    try {
      return JSON.parse(responseText) as unknown;
    } catch (error) {
      throw new SyncError('Sync response was invalid JSON.', undefined, error);
    }
  }

  return {
    async push(changes) {
      const json = await requestJson('/api/sync/push', {
        method: 'POST',
        body: JSON.stringify({ changes }),
      });
      return PushResponseSchema.parse(json);
    },
    async pull(cursor, limit = 500) {
      const json = await requestJson(`/api/sync/pull?cursor=${cursor}&limit=${limit}`, {
        method: 'GET',
      });
      return PullResponseSchema.parse(json);
    },
    async snapshot() {
      const json = await requestJson('/api/sync/snapshot', { method: 'GET' });
      return SnapshotResponseSchema.parse(json);
    },
  };
}

/** Create an in-process SyncTransport backed directly by a Drizzle Postgres handle (ideal for two-device tests). */
export function createInProcessSyncTransport(params: {
  db: TallyoPgDb;
  userId: string;
  deviceId: string;
}): SyncTransport {
  return {
    push: (changes) =>
      processPushBatch({
        db: params.db,
        userId: params.userId,
        deviceId: params.deviceId,
        changes,
      }),
    pull: (cursor, limit) =>
      processPull({
        db: params.db,
        userId: params.userId,
        deviceId: params.deviceId,
        cursor,
        limit,
      }),
    snapshot: () => processSnapshot({ db: params.db, userId: params.userId }),
  };
}

/** Offline-first sync client implementing push-then-pull with cursor persistence and backoff. */
export class SyncClient {
  private readonly db: TallyoSqliteDb;
  private readonly deviceId: string;
  private readonly transport: SyncTransport;
  private readonly nowFn: () => number;
  private state: SyncStatusSnapshot = {
    status: 'idle',
    lastSyncAt: null,
    pendingCount: 0,
    conflictsResolved: 0,
    consecutiveFailures: 0,
    nextRetryAt: null,
    lastError: null,
  };
  private listeners = new Set<(snapshot: SyncStatusSnapshot) => void>();
  private inFlightSync: Promise<{ pushed: number; pulled: number }> | null = null;

  /** Construct a SyncClient bound to a local SQLite database and SyncTransport. */
  constructor(options: {
    db: TallyoSqliteDb;
    deviceId: string;
    transport: SyncTransport;
    now?: () => number;
  }) {
    this.db = options.db;
    this.deviceId = options.deviceId;
    this.transport = options.transport;
    this.nowFn = options.now ?? (() => Date.now());
  }

  /** Subscribe to sync status updates; returns an unsubscribe function. */
  subscribe(listener: (snapshot: SyncStatusSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Return the current sync status snapshot. */
  getStatus(): SyncStatusSnapshot {
    return this.state;
  }

  /** Clear acknowledged conflict warnings from the client status banner. */
  dismissConflictWarnings(): void {
    this.emit({ conflictWarnings: [] });
  }

  private emit(partial: Partial<SyncStatusSnapshot>): void {
    this.state = { ...this.state, ...partial };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  /** Bootstrap a clean local database from a full server snapshot without writing change_log. */
  async bootstrapFromSnapshot(): Promise<{ applied: number; snapshotSeq: number }> {
    const syncStateRepo = createSyncStateRepo(this.db);
    this.emit({ status: 'syncing', lastError: null });
    try {
      const snap = await this.transport.snapshot();
      const appliedRes =
        snap.changes.length > 0
          ? await applyRemoteChanges(this.db, snap.changes)
          : { applied: 0, skipped: 0 };
      await syncStateRepo.set('pull_cursor', String(snap.snapshotSeq));
      const now = this.nowFn();
      await syncStateRepo.set('last_sync_at', String(now));
      this.emit({
        status: 'synced',
        lastSyncAt: now,
        consecutiveFailures: 0,
        nextRetryAt: null,
        lastError: null,
      });
      return { applied: appliedRes.applied, snapshotSeq: snap.snapshotSeq };
    } catch (err) {
      this.emit({
        status: 'error',
        lastError: err instanceof Error ? err.message : 'Snapshot bootstrap failed',
      });
      throw err;
    }
  }

  /** Execute one complete push-then-pull sync cycle (coalesces concurrent callers). */
  syncNow(): Promise<{ pushed: number; pulled: number }> {
    if (this.inFlightSync) {
      return this.inFlightSync;
    }
    const run = this.executeSyncCycle().finally(() => {
      if (this.inFlightSync === run) {
        this.inFlightSync = null;
      }
    });
    this.inFlightSync = run;
    return run;
  }

  private async executeSyncCycle(): Promise<{ pushed: number; pulled: number }> {
    const changeLogRepo = createChangeLogRepo(this.db);
    const syncStateRepo = createSyncStateRepo(this.db);
    const storedConflicts = Number.parseInt(
      (await syncStateRepo.get('conflicts_resolved')) ?? '0',
      10,
    );
    let conflictsResolved = Number.isSafeInteger(storedConflicts) ? storedConflicts : 0;
    const pendingBefore = await changeLogRepo.countUnpushed();
    this.emit({
      status: 'syncing',
      pendingCount: pendingBefore,
      conflictsResolved,
      lastError: null,
    });

    let pushedTotal = 0;
    let pulledTotal = 0;
    const conflictWarnings: SyncConflictWarning[] = [];

    try {
      // 1. Push unpushed change_log rows in batches of 500
      while (true) {
        const batch = await changeLogRepo.listUnpushed(500);
        if (batch.length === 0) break;

        const records: ChangeRecord[] = batch.map((row) => {
          const payload = JSON.parse(row.payloadJson) as Record<string, unknown>;
          const updatedAt = Number(payload.updatedAt ?? row.createdAt);
          const version = Number(payload.version ?? 1);
          const deviceId = String(payload.deviceId ?? this.deviceId);
          return {
            table: row.tableName as SyncedTable,
            rowId: row.rowId,
            op: row.op,
            version,
            updatedAt,
            deviceId,
            data: row.op === 'upsert' ? payload : undefined,
          };
        });

        const pushRes = await this.transport.push(records);
        conflictsResolved += pushRes.conflictsResolved;
        if (pushRes.conflictWarnings?.length) {
          conflictWarnings.push(...pushRes.conflictWarnings);
        }
        await syncStateRepo.set('conflicts_resolved', String(conflictsResolved));
        const acceptedSet = new Set(pushRes.accepted);
        const ackSeqs = batch.filter((b) => acceptedSet.has(b.rowId)).map((b) => b.seq);
        await changeLogRepo.markPushed(ackSeqs);
        pushedTotal += ackSeqs.length;

        if (batch.length < 500) break;
      }

      // 2. Pull remote changes from saved cursor until hasMore is false
      const rawCursor = await syncStateRepo.get('pull_cursor');
      let cursor = rawCursor ? Number.parseInt(rawCursor, 10) || 0 : 0;

      while (true) {
        const pullRes = await this.transport.pull(cursor, 500);
        if (pullRes.changes.length > 0) {
          await applyRemoteChanges(this.db, pullRes.changes);
          pulledTotal += pullRes.changes.length;
        }
        cursor = pullRes.nextCursor;
        await syncStateRepo.set('pull_cursor', String(cursor));
        if (!pullRes.hasMore) break;
      }

      const now = this.nowFn();
      await syncStateRepo.set('last_sync_at', String(now));
      const pendingAfter = await changeLogRepo.countUnpushed();

      this.emit({
        status: 'synced',
        lastSyncAt: now,
        pendingCount: pendingAfter,
        conflictsResolved,
        consecutiveFailures: 0,
        nextRetryAt: null,
        lastError: null,
        conflictWarnings:
          conflictWarnings.length > 0 ? conflictWarnings : this.state.conflictWarnings,
      });

      return { pushed: pushedTotal, pulled: pulledTotal };
    } catch (err) {
      const failures = this.state.consecutiveFailures + 1;
      const delayMs =
        err instanceof RateLimitError
          ? err.retryAfterSeconds * 1000
          : getBackoffDelayMs(failures - 1);
      const pendingAfter = await changeLogRepo.countUnpushed();

      this.emit({
        status: err instanceof RateLimitError ? 'rate_limited' : 'error',
        pendingCount: pendingAfter,
        conflictsResolved,
        consecutiveFailures: failures,
        nextRetryAt: this.nowFn() + delayMs,
        lastError: err instanceof Error ? err.message : 'Sync failed',
      });
      throw err;
    }
  }
}
