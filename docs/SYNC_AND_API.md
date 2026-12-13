# Tallyo Sync and API

Clients push local changes and pull remote changes over HTTPS. The server is stateless: every request carries a bearer token and runs inside one Postgres transaction.

## Conventions

- Base path `/api`, JSON bodies, UTF-8, ISO dates, amounts as integer minor units.
- **Privacy boundary:** HTTPS protects sync data in transit, but sync changes are ordinary JSON and the server stores readable payloads. The encrypted local SQLite vault and encrypted backups do not make cloud sync end-to-end encrypted. Tallyo does not currently implement end-to-end encryption for sync.
- Housing agreements, bills, payments, and deposit/prepaid-rent records are currently local-vault only; they are not present in the client sync allowlist or sync snapshot workflow.
- All bodies validated with Zod schemas exported from `packages/sync` and shared by client and server.
- Errors use `{ "error": { "code": "string", "message": "string" } }` with the right HTTP status.
- Every request after sign-in sends `Authorization: Bearer <token>` and `X-Device-Id: <uuid>`.

## Endpoints

| Method | Path | Purpose | Notes |
|---|---|---|---|
| POST | `/api/auth/sign-up` | Create account | Email and password, or provider |
| POST | `/api/auth/sign-in` | Sign in | Returns session token |
| POST | `/api/auth/sign-out` | Revoke session | |
| POST | `/api/devices` | Register this device | Returns device record |
| POST | `/api/sync/push` | Send local changes | Up to 500 changes per request |
| GET | `/api/sync/pull` | Fetch remote changes | Query: `cursor`, `limit` (default 500) |
| GET | `/api/sync/snapshot` | Full data for a new device | Paged by table |
| POST | `/api/ai/categorize` | Cloud categorization fallback | Redacted input only; rate limited |
| POST | `/api/ai/summarize` | Monthly summary | Aggregated numbers only |
| GET | `/api/health` | Liveness check | No auth |
| GET | `/api/cron/daily` | Scheduled maintenance | Protected by `CRON_SECRET` |

## Change record

```json
{
  "table": "transactions",
  "rowId": "0192f0c4-7b1e-7c3a-9d52-0a1b2c3d4e5f",
  "op": "upsert",
  "version": 3,
  "updatedAt": 1765100000000,
  "deviceId": "0192f0c4-0000-7000-8000-000000000001",
  "data": { "amountMinor": -45000, "currency": "INR", "occurredOn": "2026-12-06", "merchant": "Swiggy", "categoryId": "...", "accountId": "..." }
}
```

For `op: "delete"`, `data` is omitted and the server sets `deleted_at`.

## Push

Request: `{ "changes": [Change, ...] }`. Response: `{ "accepted": [rowId, ...], "rejected": [{ "rowId": "...", "reason": "..." }], "serverSeq": 1234 }`.

Server steps, inside one transaction:

1. Validate each change against its table's Zod schema and confirm the row belongs to the user (new rows get the token's `user_id`).
2. Compare with the stored row. Apply the change only if its `updatedAt` is newer than the stored `updated_at` (ties broken by higher `deviceId` string). This is last-write-wins per row.
3. Insert an entry in `server_changes` for every applied change, which assigns `server_seq`.
4. Return accepted and rejected ids. A change is idempotent: resending an accepted change is a no-op.

## Pull

Request: `GET /api/sync/pull?cursor=<server_seq>&limit=500`. Response: `{ "changes": [Change, ...], "nextCursor": 1300, "hasMore": false }`. The server returns changes with `server_seq > cursor` for this user, excluding the requesting device's own changes.

## Client sync algorithm

1. Triggers: app start, return to foreground, after a local write (debounced 2s), pull-to-refresh, and a push notification.
2. Push all `change_log` rows where `pushed = 0`, in `seq` order, in batches of 500. Mark rows `pushed = 1` only after the response.
3. Pull from `pull_cursor` until `hasMore` is false. Apply each change in one local transaction, skipping any whose `updatedAt` is older than the local row.
4. Save `nextCursor`. Applying remote changes must not write to `change_log`.
5. On network failure, retry with exponential backoff (2s, 4s, 8s, up to 5 minutes) and surface a sync status indicator.

## Conflict rules

- Same row edited on two devices: the newer `updatedAt` wins; the loser's change is dropped silently in v1.
- Edit versus delete: delete wins if its `updatedAt` is newer, otherwise the edit restores the row.
- Transfers: both rows share `transfer_group_id`; editing one amount updates the pair in one change batch.
- Duplicate imports: de-duplicate on `(account_id, occurred_on, amount_minor, merchant)` before inserting.

## Auth and security

- Passwords hashed by the auth library; never log tokens or request bodies.
- Rate limit: 60 requests per minute per user for sync, 10 per minute for `/api/ai/*`.
- Every query includes `WHERE user_id = $1`. Add a test that fails if a repository function omits it.
- CORS is closed; native apps do not need it. Allow only the PWA origin if one exists.

## Limits on free hosting

- Keep each function short: one transaction, no loops over large tables.
- Prefer one push and one pull per sync round trip.
- Return `429` with `Retry-After` instead of queueing work.
