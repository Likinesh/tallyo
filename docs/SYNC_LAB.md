# Tallyo Sync Lab

Reproducible backend reliability, chaos fault-injection, and throughput benchmark suite for `@tallyo/sync`, `@tallyo/db`, and the Postgres/SQLite sync protocol.

## Purpose & Architecture Scope

- **Code:** [packages/sync/src/sync-lab.ts](../packages/sync/src/sync-lab.ts) (`computeLatencyPercentiles`, `createInstrumentedSyncTransport`)
- **Experiments & Invariants:** [packages/sync/src/__tests__/sync-lab.test.ts](../packages/sync/src/__tests__/sync-lab.test.ts)
- **Run command:**
  ```powershell
  $env:TALLYO_SYNC_LAB_REPORT='1'; pnpm sync:lab
  ```

## Experiments Verified

1. **3-Device Skewed-Clock Chaos & Fault Injection:**
   - Runs three isolated local SQLite vaults (`Desktop`, `Mobile`, `Tablet`) with `-15s` and `+25s` device clock skew against a shared Postgres database (`PGlite`).
   - Injects transient `push` (`503`) and `pull` failures (`SyncError`), overlapping updates, creates, soft-deletes, and budgets, then syncs round-robin.
   - Verifies exact transaction convergence, exact minor-unit balance parity (`₹4,275.00` / `427,500` paise), and zero unpushed `change_log` entries.
2. **2,501-Change Batch Load & Cold Snapshot Benchmark:**
   - Pushes `2,501` changes (1 account + 2,500 transactions) in 500-record batches, pulls cursor-paged deltas into a second device, and bootstraps a cold third device from `snapshot`.
3. **12-Way Stampede Coalescing & `429` Rate-Limit Recovery:**
   - Launches 12 simultaneous `syncNow()` callers over a 35ms-delayed transport and verifies single-flight coalescing (`1` pull RPC).
   - Injects a `RateLimitError(12)`, verifies `shouldSkipAutoSync()` honors `nextRetryAt`, and verifies clean recovery after backoff expiry.

## Observed Benchmark Numbers (Windows, Node v24 + PGlite + SQLite)

Measured directly via `$env:TALLYO_SYNC_LAB_REPORT='1'; pnpm sync:lab` on `2,501` changes:

| Operation | Total Time | Batches / Pages | Latency (`p50` / `p95` / `max`) | Payload Bytes |
| --- | ---: | ---: | ---: | ---: |
| **Batch Push** (SQLite outbox -> Postgres `server_changes`) | `9,250.1 ms` | `6` batches | `1,586.64 ms` / `2,516.06 ms` / `2,516.06 ms` | `1,629,360 B` (~1.55 MB) |
| **Paged Pull** (Postgres -> clean SQLite) | `1,514.0 ms` | `6` pages | `16.26 ms` / `18.84 ms` / `18.84 ms` | `1,286,993 B` (~1.23 MB) |
| **Cold Snapshot Bootstrap** (`snapshot` -> clean SQLite) | `1,446.0 ms` | `1` snapshot | `1,446.0 ms` / `1,446.0 ms` / `1,446.0 ms` | `1,269,931 B` (~1.21 MB) |
