# AWS Backend Handoff — `opticrowd-dev` (`ap-southeast-2`)

This document specifies the **exact HTTP routes and DynamoDB patterns** required to move the working 4-slot live path from [`sync-server/server.mjs`](./sync-server/server.mjs) onto the existing `opticrowd-dev` AWS stack **without changing or replacing existing resources**.

> **No AWS deployment was executed in this task.** Existing URLs, Cognito pool, DynamoDB table, S3 bucket, and alarms remain untouched.

## Existing Deployed Resources (Verified from `backend-handoff/API_HANDOFF.txt`)

- **Region:** `ap-southeast-2` | **Stack:** `opticrowd-dev`
- **HTTP API (`$default`):** `https://x11ohgyrkd.execute-api.ap-southeast-2.amazonaws.com`
  - Currently live: `GET /health` → `200 {"status":"healthy"}`
  - JWT authorizer `pgck8e` exists but is **unattached**.
- **WebSocket API (`dev`):** `wss://wibyq9zgf3.execute-api.ap-southeast-2.amazonaws.com/dev`
  - `$connect` requires IAM SigV4 (`execute-api:Invoke`); supports `ping` → `pong`.
- **Cognito User Pool:** `ap-southeast-2_mPltWx5Ji` (public client `67gr8tlfq8cf2cc3et1ffkkvsj`, groups: `organizer`, `participant`, admin-created users only).
- **DynamoDB Table:** `opticrowd-dev-DataTable-7PI838HLG8NH` (`PK` String, `SK` String, on-demand, TTL attribute `expiresAt` numeric Unix epoch seconds).
- **S3 Bucket:** `opticrowd-dev-assetsbucket-vah9nzwosdw9` (private AES256; unattached `FutureUploadPolicy` allows `PutObject` on `uploads/*` only).
- **Budget:** `opticrowd-dev-development-cost` ($2 / $5 / $10 actual monthly alerts via SNS — **no email subscriber confirmed yet**, and budgets do **not** hard-cap spend).

## Routes to Add to `backend/src/http.ts` + `template.yaml`

Mirror `sync-server/server.mjs` exactly (same JSON request/response shapes so `design/` and `controller-web/` switch with only `VITE_OPTICROWD_SYNC_URL`):

| Method & Path | Auth | Purpose |
|---|---|---|
| `GET /health` | Public | Already deployed |
| `GET /time` | Public | Return `{ serverRecvMs, serverSendMs }` (monotonic UTC ms) for NTP multi-round-trip sync |
| `POST /events/resolve` | Public | Exact uppercase code lookup via `CODE#<code>` pointer item; fail `404` if missing, `403` if not `OPEN` |
| `POST /events/{eventId}/join` | Public (code check) | Atomic first-free claim among `TL`, `TR`, `BL`, `BR` with DynamoDB `ConditionExpression`; preserve slot on valid repeat `{ participantId, guestToken }`; return `409 EVENT_FULL` if all 4 taken |
| `POST /events/{eventId}/leave` | Guest token | Release slot & revoke token immediately |
| `GET /events/{eventId}/snapshot` | Guest or Organizer JWT | Return versioned event state, `authorityEpoch`, `showVersion`, `mapVersion`, `showStatus`, immutable `manifest`, `startAtMs`, `durationMs`, `leaseUntilMs`, 4 slot states, `connectedCount`, `readyCount` |
| `POST /events/{eventId}/ready` | Guest token | Record `READY_ACK` for exact `{ epoch, showVersion, mapVersion, uncertaintyMs }` |
| `POST /events` / `PATCH /events/{eventId}` | **Cognito JWT (`organizer` group)** | Create/save event metadata, `joinCode`, `status` |
| `POST /events/{eventId}/control/prepare` | **Cognito JWT (`organizer` group)** | Stage immutable show manifest + bump `authorityEpoch` & `showVersion` (ignore duplicate `PREPARE` while active `COMMIT`) |
| `POST /events/{eventId}/control/commit` | **Cognito JWT (`organizer` group)** | Check exact `{ epoch, showVersion, mapVersion }` + unexpired prepare window; set future `startAtMs` and bounded `leaseUntilMs` (≤ 30s) |
| `POST /events/{eventId}/control/renew` | **Cognito JWT (`organizer` group)** | Extend active unexpired lease only (`now <= leaseUntilMs`) |
| `POST /events/{eventId}/control/stop` | **Cognito JWT (`organizer` group)** | Bump `authorityEpoch`, set `showStatus = STOPPED`, clear `startAtMs`/`leaseUntilMs` |

## DynamoDB Single-Table Key Design (Matches `Core` & `DynamoKeys.kt`)

| Entity | `PK` | `SK` | Notes |
|---|---|---|---|
| Event Meta / Control State | `EVENT#<eventId>` | `META` | Contains `status`, `joinCode`, `authorityEpoch`, `showVersion`, `mapVersion`, `showStatus`, `startAtMs`, `durationMs`, `leaseUntilMs` |
| Join Code Index | `CODE#<UPPERCASE_CODE>` | `EVENT` | Strict exact lookup → `{ eventId }` |
| Slot Claim (`TL`/`TR`/`BL`/`BR`) | `EVENT#<eventId>` | `SLOT#<TL\|TR\|BL\|BR>` | Conditional write prevents double claims; store hashed `guestTokenHash` + `expiresAt` |
| Approved Map | `EVENT#<eventId>` | `MAP#<0001>` | Immutable versioned map |
| Show Manifest | `EVENT#<eventId>` | `SHOW#<0001>` | Immutable preset payload |

## Required AWS Owner Follow-Ups Before Live Event

1. Attach CORS configuration (`AllowOrigins` for deployed Amplify/localhost origins, `AllowHeaders: Authorization, Content-Type, Cache-Control`, `AllowMethods: GET, POST, PATCH, OPTIONS`) on `HttpApi`.
2. Attach JWT authorizer `pgck8e` to all organizer routes and verify Cognito group `organizer` inside Lambda (join codes grant zero control rights).
3. Subscribe a real email address to `opticrowd-dev-BudgetAlertsTopic-tY5SrSv0f5RT` and confirm the SNS subscription, plus add alarm notification actions.
4. Keep WebSocket `dev` route optional until temporary mobile STS credential issuance is designed; foreground HTTP polling (4 phones × 2 req/s × 3 min ≈ 1,440 reads) is well within free-tier/low-cost prototype budgets.
5. Never attach `FutureUploadPolicy` publicly or issue unvalidated S3 presigned URLs.
