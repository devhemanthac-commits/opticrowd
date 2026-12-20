# AWS Serverless Architecture — `opticrowd-dev` (`ap-southeast-2`)

**Team:** Team ACE (`EVNFTB`)

OptiCrowd runs on a deployed multi-tenant serverless stack (`opticrowd-dev`) using Amazon Cognito, API Gateway HTTP + WebSocket APIs, AWS Lambda (TypeScript bundled with esbuild), DynamoDB Single-Table storage, and private S3 asset hosting.

## Deployed AWS Resources (`ap-southeast-2`)

- **HTTP API (`$default`):** `https://x11ohgyrkd.execute-api.ap-southeast-2.amazonaws.com`
- **WebSocket API (`dev`):** `wss://wibyq9zgf3.execute-api.ap-southeast-2.amazonaws.com/dev`
- **Cognito User Pool:** `ap-southeast-2_mPltWx5Ji`
  - **`MobileClient` (`67gr8tlfq8cf2cc3et1ffkkvsj`):** Organizer Console, Organizer Android App, Camera Scanner. Automatically assigned to Cognito group `organizer` via `CognitoPostConfirmFunction`.
  - **`AttendeeClient` (`1t57ovim6vcc3rlnpmob588q16`):** Attendee Web & User Android App. Automatically assigned to Cognito group `participant` via `CognitoPostConfirmFunction`.
- **DynamoDB Table:** `opticrowd-dev-DataTable-7PI838HLG8NH` (`PK` String, `SK` String, on-demand billing, numeric epoch seconds `expiresAt` TTL)
- **S3 Assets Bucket:** `opticrowd-dev-assetsbucket-vah9nzwosdw9` (AES256 encrypted, private ACL)

## Deployed HTTP API Routes

| Method & Path | Auth | Purpose |
|---|---|---|
| `GET /health` | Public | Stack health check |
| `GET /time` | Public | Return `{ serverRecvMs, serverSendMs }` for asymmetric-filtered NTP clock sync |
| `POST /events/resolve` | Public | Lookup active event metadata via `CODE#<JOIN_CODE>` |
| `POST /events/{eventId}/join` | Public (code check) | Atomic slot allocation (`TL`, `TR`, `BL`, `BR`) + temporary guest token |
| `POST /events/{eventId}/leave` | Guest token | Release slot and revoke guest session immediately |
| `POST /events/{eventId}/pose` | Guest token | Stream normalized `(u, v)`, `motionState`, and IMU step telemetry |
| `GET /events/{eventId}/snapshot` | Guest or Organizer JWT | Versioned show manifest, `authorityEpoch`, `mapVersion`, `showVersion`, and live slot coordinates |
| `POST /events/{eventId}/ready` | Guest token | Record device `READY_ACK` for `{ epoch, showVersion, mapVersion }` |
| `GET /me`, `PUT /me` | **Cognito JWT** | Read user profile + saved events; update account `displayName` |
| `POST /me/events/{eventId}/join` | **Cognito JWT** | Authenticated join linking participant slot, `displayName`, and user saved events list |
| `GET /events`, `POST /events`, `PATCH /events/{id}` | **Cognito JWT (`organizer` group)** | Multi-tenant (`ownerSub`) event creation, listing, and configuration |
| `POST /events/{id}/camera-sessions`, `POST /events/{id}/maps/*` | **Cognito JWT (`organizer` group) / Camera Token** | Optical ArUco camera pairing, observation validation, and immutable map approval |
| `POST /events/{id}/control/*` | **Cognito JWT (`organizer` group)** | Authoritative `prepare`, `commit` (<= 30s lease), `renew`, and `stop` lifecycle |

## DynamoDB Single-Table Key Design

| Entity | `PK` | `SK` | Notes |
|---|---|---|---|
| Account Profile | `USER#<sub>` | `PROFILE` | Cognito `sub`, email, `displayName`, role |
| User Saved Event | `USER#<sub>` | `JOINED#<eventId>` | Quick rejoin card state |
| Event Owner Index | `OWNER#<sub>` | `EVENT#<eventId>` | Fast organizer `GET /events` lookup |
| Event Meta & Show State | `EVENT#<eventId>` | `META` | `ownerSub`, `status`, `joinCode`, `authorityEpoch`, `showVersion`, `mapVersion`, `showStatus`, `startAtMs`, `leaseUntilMs` |
| Join Code Index | `CODE#<UPPERCASE_CODE>` | `EVENT` | Direct code resolution pointer |
| Slot Claim (`TL`/`TR`/`BL`/`BR`) | `EVENT#<eventId>` | `SLOT#<TL\|TR\|BL\|BR>` | Conditional write preventing race conditions + `displayName`, `u`, `v`, `positionUpdatedAtMs` |
| Approved Map / Show Manifest | `EVENT#<eventId>` | `MAP#<0001>` / `SHOW#<0001>` | Versioned immutable show state |

> Infrastructure source and deployment automation (`deploy-awscli.ps1`) live on the [`organiser` branch](https://github.com/devhemanthac-commits/opticrowd/tree/organiser/backend-handoff).
