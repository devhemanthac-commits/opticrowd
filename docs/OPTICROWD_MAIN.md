# OPTICROWD — Master Blueprint & Engineering Index

> **Status:** Consolidated review draft — ready for approval before coding  
> **Team:** Team Ace | **Controller & Core Processing Owner:** Prajwal Varma (Organizer web console, display logic, local CV/camera observation, deterministic renderer, image sampling, preview)  
> **Backend & AWS Budget Owner:** Backend developer (AWS infra, API Gateway/Lambda/DynamoDB/Cognito, cost/budget alerts)  
> **Scope:** Working AWS Winter Hacks prototype (NOT a certified production system)  
> **Core Principle:** *The phone is the spatial pixel, the controller decides the show, AWS maintains the shared authoritative state, and each phone executes locally.*

---

## 1. Document Index

| File | Purpose | Status |
| :--- | :--- | :--- |
| [OPTICROWD_MAIN.md](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/OPTICROWD_MAIN.md) | **This file** — consolidated architecture, gap audit, build plan & decision checklist | Review Draft |
| [01-problem-statement.md](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/01-problem-statement.md) | Pitch problem statement & hackathon value proposition | Stored |
| [OptiCrowd_Mobile_UI_Requirements.txt](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/OptiCrowd_Mobile_UI_Requirements.txt) | Raw attendee mobile UI spec (moved from Downloads) | Stored |
| [02-mobile-ui-analysis.md](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/02-mobile-ui-analysis.md) | Structured analysis of attendee tabs, flows, states & design system | Stored |
| [03-main-controller-handoff.md](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/03-main-controller-handoff.md) | Full organizer console, sync protocol, rendering, AI & risk handoff | Stored |
| [04-camera-to-db-spec.md](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/04-camera-to-db-spec.md) | Interim Phone-as-Camera → API → DynamoDB specification | Stored (interim) |
| [05-positioning-accuracy-stack.md](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/05-positioning-accuracy-stack.md) | Concise reference of all location/accuracy tech, limits & test checklist | Stored |
| [06-sensor-errors-and-data-research.md](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/06-sensor-errors-and-data-research.md) | Deep research: sensor error physics, silent traps, published benchmarks & full data inventory | Stored |
| [07-mass-crowd-transport-and-failure-analysis.md](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/07-mass-crowd-transport-and-failure-analysis.md) | Mass-crowd transport, 2–5s setup latency budget, verified AWS limits & 14-point failure matrix | Stored |
| [assumed-sensor-fixtures.json](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/assumed-sensor-fixtures.json) | Mathematically verified, physically realistic assumed baseline dataset (all 7 data groups) | Stored (assumed) |
| [Core/README.md](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/Core/README.md) | Built & tested headless Core Processing Unit (`Core/`, zero runtime deps, 208 golden vectors, `opticrowd-dev` AWS adapter) | Built & Verified |
| [backend-handoff/API_HANDOFF.txt](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/backend-handoff/API_HANDOFF.txt) | Real deployed AWS `opticrowd-dev` endpoints, Cognito pool, DynamoDB (`expiresAt` TTL), S3 & remaining work | Integrated (Config + `/health`) |
| [camera-observation-samples.json](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/camera-observation-samples.json) | Concrete sample payloads & DynamoDB records for 4-phone scan | Stored (interim, `expiresAt` aligned) |
| `OptiCrowd_Independent_Design_Review.md` | Referenced in handoff doc | **Missing (not yet shared)** |
| Final team data structures | Shared DB schema & TypeScript contracts | **Pending** |

---

## 2. Executive Summary

OptiCrowd turns a randomly arranged crowd's phone screens into one synchronized 2D spatial light canvas—zero disposable LED wristbands, zero GPS, zero mandatory app installs, and zero phone-to-phone networking.

1. Organizer creates an event and displays an entry QR / event code.
2. Attendees join (guest mode allowed for light shows), receive a temporary UUID + ephemeral ArUco `markerId`, and hold up their screen.
3. Organizer scans the group using a **phone as the registration camera** (local CV only; **zero video/images uploaded**) to capture normalized `(u, v)` screen positions into a versioned **draft map**; manual grid placement is the built-in fallback.
4. Organizer approves the mapped layout (`mapVersion`), then selects a **preset effect**, uploads a **sampled image**, or generates a **constrained Bedrock AI draft** (human-validated & approved).
5. AWS distributes a small immutable **show manifest** via `PREPARE` → `READY_ACK` → `COMMIT` with a scheduled server timestamp (`startAtMs`) and bounded playback lease.
6. Every phone runs a pure **deterministic local renderer** using its cached manifest, `(u, v)` coordinate, and NTP-style estimated server clock—no per-frame cloud streaming.

---

## 3. Reconciled Decisions (Cross-Document Audit)

Several earlier notes contradicted newer engineering handoff decisions. These are now explicitly resolved:

| Topic | Earlier Mention (`01-problem-statement.md`) | Authoritative Decision (Use This) | Why |
| :--- | :--- | :--- | :--- |
| **Optical Tracking** | 1.2s black/white binary-blink tracking | **Static ephemeral 4×4 ArUco markers** (`DICT_4X4_50`/`100`) with white quiet border + multi-frame median stabilization | More robust against phone glare, blur, and manual re-scans; matches mobile UI spec & camera spec |
| **Camera Hardware** | Laptop webcam + OpenCV | **Phone-as-Camera** (in-browser local CV on organizer phone, OR local bridge to laptop OpenCV) emitting the identical JSON observation schema | Flexible placement anywhere in room; zero raw footage uploaded |
| **Real-Time Transport** | "IoT Core/WebSockets" | **API Gateway WebSocket API only** (no IoT Core, no AppSync) | Single transport reduces complexity, IAM surface, and AWS cost |
| **Identity & Privacy** | Unspecified | Temporary event-scoped random `participantId` UUID + ephemeral `markerId` lease; **no IMEI, MAC, or device fingerprinting** | Privacy compliance & clean reconnects |
| **Live Map Mutation** | Unspecified | Camera scans write to **Draft/Staging Map** only; active `PLAYING` shows use an immutable approved `mapVersion` | Prevents mid-effect jumps or broken pixel assignments |

---

## 4. Critical Gaps & Subtle Risks Caught in Review

Address these before freezing TypeScript contracts:

1. **`markerId` Pool & Lease Lifecycle (Must Define in Final Schema):**
   - `04-camera-to-db-spec.md` assumes the backend resolves `(eventId, markerId) -> participantId`, which requires `POST /events/{eventId}/join` to **atomically allocate an unused `markerId`** from a bounded pool (e.g., `0..49` for `DICT_4X4_50`).
   - Add a `markerStatus: "ACTIVE" | "MAPPED_RELEASED" | "EXPIRED"` state so IDs can be safely recycled across waves if a zone exceeds pool size (using `registrationEpoch`).
2. **Front vs. Rear Camera Mirroring Trap:**
   - Using a **rear camera** looking at outward-facing phones gives natural observer `(u, v)`. If a front/selfie camera is accidentally used, `u` mirrors (`1 - u`), reversing `"2027"` and directional waves. Lock scanner to `facingMode: "environment"` (rear) by default and record `cameraMeta.facing` explicitly.
3. **Observer View vs. Audience Facing View:**
   - Decide explicitly whether effects (`TEXT_SCROLL`, `IMAGE`, `CHRISTMAS_TREE`) are oriented for someone **standing behind the organizer camera looking at the crowd** (standard for stage/judge demo video). Document that clearly on the preview canvas.
4. **NTP Sync vs. Phone-Only Browser Clock Drift:**
   - Mobile browsers throttle background timers and can return noisy RTT spikes on venue Wi-Fi. Implement 5–8 ping-pong samples over WebSocket, keep the lowest-delay observations, compute offset against `performance.now()` (monotonic clock, NOT `Date.now()`), and surface explicit `uncertaintyMs` in `READY_ACK`.
5. **Show Lease & Remote Stop Limits:**
   - A disconnected phone cannot receive `STOP`. Enforce a **bounded renewable playback lease** (e.g., max 30s, tunable shorter for demo) plus an always-visible **local Exit button** on every active show screen.
6. **iOS / Safari Quirks for Active Show Mode:**
   - Browser cannot programmatically force max hardware brightness.
   - Screen Wake Lock (`navigator.wakeLock`) may fail silently in low-power mode or older WebViews—feature-detect and show a short hint (`"Keep screen on"`).
   - Audio/visibility changes (`visibilitychange`) must immediately neutralize/pause rendering and trigger resync on resume.
7. **Missing Design Review Doc & Pending Data Structures:**
   - `OptiCrowd_Independent_Design_Review.md` is referenced in the handoff but not stored locally yet.
   - Final team database schema & shared TypeScript contracts are pending—`04-camera-to-db-spec.md` and `camera-observation-samples.json` serve as the interim contract until aligned.

---

## 5. System Architecture

```mermaid
flowchart LR
    subgraph Crowd["Attendee Devices (Android / iOS / PWA)"]
        P1["Phone 1..N (Pixel Renderer)"]
    end

    subgraph Org["Organizer Surface"]
        CAM["Phone-as-Camera Scanner (Local CV Only)"]
        WEB["Organizer Web Console (Amplify)"]
    end

    subgraph AWS["AWS Serverless Backend ($50 Credit Cap)"]
        COG["Cognito (Host / Vendor Auth)"]
        HTTP["API Gateway HTTP"]
        WS["API Gateway WebSocket"]
        LMB["Lambda (TS / Node)"]
        DDB["DynamoDB On-Demand"]
        S3["S3 (Manifests / Compact Assets)"]
        BED["Bedrock (Optional AI Drafts)"]
        CW["CloudWatch (Redacted Logs)"]
    end

    CAM -->|"JSON geometry only (no video)"| HTTP
    WEB -->|"Auth"| COG
    WEB -->|"Events / Maps / Shows / Approve"| HTTP
    WEB -->|"AI Draft Request"| BED
    WEB <-->|"Live Status / Control"| WS
    P1 -->|"Join / Manifest / Schedule"| HTTP
    P1 <-->|"Sync / Prepare / Ready / Commit / Stop"| WS
    HTTP --> LMB
    WS --> LMB
    LMB --> DDB
    LMB --> S3
    LMB --> CW
    P1 -.->|"Cached Asset Fetch"| S3
```

### Surface Boundaries
- **Organizer Web Console:** Event setup, QR/code, Phone-as-Camera scanner route, crowd map + manual grid fallback, preset library, image studio, show editor, AI director, preview/approve, live control (`STOP` always visible), monitor, audit history.
- **Attendee App (Primary — Native Android Studio App, + iOS):** Full 5-tab app (`Home | Explore | Light Show | Shop | Wallet`), bottom nav hidden during active light show & checkout. **QR is used only to quickly join/start the event** (deep-link into event code); preset math, UI, ARCore/ARKit, Wake Lock, brightness & local cache live natively in the app. *(Browser guest fallback stays secondary only.)*
- **Vendor Portal (P1/P2, separate auth scope):** Verifies short-lived one-time snack pickup QR/tokens and updates order lifecycle.
- **AWS Backend:** Authoritative membership, `markerId` leases, staged/immutable maps, show manifests, clock sync, WebSocket control fan-out, Bedrock draft validation, and transactional commerce (if enabled).

---

## 6. Core Data Flows & State Machines

### A. Show Lifecycle & Sync Protocol

```mermaid
sequenceDiagram
    participant O as Organizer Console
    participant B as AWS (API GW + Lambda + DDB)
    participant P as Attendee Phones (1..N)

    P->>B: POST /events/{id}/join
    B-->>P: participantId, sessionToken, markerId, zoneId
    P->>B: WS $connect (token bound)
    loop 5-8 low-delay samples
        P->>B: WS time_sync (t1)
        B-->>P: WS time_sync (t1, t2, t3)
    end
    Note over P: offset = ((t2-t1)+(t3-t4))/2 on monotonic clock
    O->>B: POST /shows/{v}/approve -> prepare
    B->>P: WS prepare (manifestRef, hash, mapVersion, epoch, leaseUntilMs)
    Note over P: Cache manifest, verify hash & capabilities
    P-->>B: WS ready_ack (participantId, uncertaintyMs, status)
    O->>B: POST /shows/{v}/commit (startAtMs = now + 3..5s)
    B->>P: WS commit (epoch, startAtMs, leaseUntilMs)
    Note over P: Render locally: evaluate(effect, u, v, serverTime - startAtMs, seed)
    O->>B: POST /shows/{v}/stop (high priority)
    B->>P: WS stop (new epoch -> invalidate old commands)
    Note over P: Immediate neutral/black fallback
```

### B. State Machines
- **Event:** `DRAFT` → `OPEN` → `CLOSED`
- **Participant:** `JOINED` → `MAPPING` → `READY` → `PLAYING` → `RESYNC_REQUIRED` / `LEFT`
- **Show:** `DRAFT` → `VALIDATED` → `APPROVED` → `PREPARED` → `COMMITTED/SCHEDULED` → `PLAYING` → `STOPPED` / `COMPLETED` / `EXPIRED`
- **Order (P1/P2 optional):** `RESERVED` → `ACCEPTED/PREPARING` → `READY` → `COLLECTED` *(canceled/expired restores stock atomically once)*

### C. Coordinate & Rendering Contract
- **Core Frames (Strictly Separated — Never Mixed):**
  - `"global-meters"` *(Active Primary Tracking Mode)*: Native **ARCore (Android) / ARKit (iOS)** 6DoF VIO relative to aligned zone anchors via `p_global = T_global_zone * T_zone_local * p_local` and `delta_global = R_global_local * delta_local`, then projected into the observer viewpoint for image/effect sampling.
  - `"view-normalized"` *(Optical Camera / Fallback Mode)*: `u, v in [0, 1]`, origin `(0, 0)` top-left, left→right (`u`), top→bottom (`v`). Used for initial optical registration and unsupported/browser fallback phones.
  - **Hard Rule:** Never add meter-valued AR displacement directly to normalized 2D `[0..1]` coordinates.
- **Deterministic Renderer:** `color = evaluate(effect, u, v, elapsedMs, seed)`
  - Core P1 presets: `SOLID`, `GRADIENT`, `WAVE`, `RIPPLE`, `RAINBOW`, `SNOWFALL`, `COUNTDOWN`, `CHRISTMAS_TREE`, `SNOWFLAKE`, `TEXT_SCROLL`, `SPONSOR_LOGO`, `GENTLE_DISCO`, `IMAGE`.
  - Safety rules: **no strobes or rapid flashes**, bounded brightness/transitions, reduced-motion variant, pure math (no remote scripts or `eval`).
- **Image Sampling:** Organizer browser decodes bounded PNG/JPEG/WebP (reject SVG/scripts, strip EXIF), resize/crop/contain, sample `(ix, iy)` per phone `(u, v)`, render actual dot/gap preview with sparsity warning, store compact asset in S3.

### D. Interim Phone-as-Camera → DB Summary
- **Endpoint:** `POST /events/{eventId}/maps/observations` (Organizer Cognito JWT required)
- **Local filtering before send:** `DICT_4X4_50`/`100`, 3–5 frame median consensus, `DUPLICATE_IN_FRAME` rejection, deadband threshold (`> 0.015`).
- **Payload highlights:** `schemaVersion`, `idempotencyKey`, `eventId`, `zoneId`, `cameraSessionId`, `seq`, `frame: "view-normalized"`, `cameraMeta`, `anchors[]`, `detections[]` (`markerId`, `u`, `v`, `corners`, `apparentAreaRatio`, `dwellFrames`, `trackingState`, `uncertainty`, `qualityFlags`).
- **DynamoDB partitioning:** `PK = EVENT#<eventId>#ZONE#<zoneId>` for staging drafts & camera session cursors; `PK = EVENT#<eventId>`, `SK = MAP#<version>` for immutable approved map snapshots.
- Full field spec: [04-camera-to-db-spec.md](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/04-camera-to-db-spec.md) | Sample JSON: [camera-observation-samples.json](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/camera-observation-samples.json)

---

## 7. Design System Alignment (UI Team Final: "Sunset Coral & Amber")

> *Updated from the extracted UI prototype ([design/](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/design/)) — supersedes the earlier Arctic Winter placeholder palette.*

| Token | Daylight Mode | Night Mode | Usage |
| :--- | :--- | :--- | :--- |
| Background | `#FAF6F2` | `#100B11` | Warm ivory daylight / plum-black night canvas |
| Surface | `#FFFFFF` | `#1B131D` | Cards, panels, bento tiles |
| Primary | `#D93B25` | `#FF6B52` | Bold Sunset Coral CTAs & highlights |
| Accent | `#C77E06` | `#FBBF49` | Warm / Molten Amber Gold |
| CTA Button | `#1D1412` (white text) | `#FCF6F2` (dark text) | High-contrast signature action buttons |
| Ink / Text | `#1D1412` | `#FCF6F2` | Primary headings & body (`Space Grotesk` + `Inter`) |
| Secondary | `#53443F` | `#C8BAC0` | Subtitles, metadata |
| Success | `#147D61` | `#3CDCA8` | Connected, Ready, Healthy |
| Caution | `#B46304` | `#FBBF49` | Weak sync, low confidence, warnings |
| Error | `#BE253D` | `#FF6A7D` | Stop, failed validation, error |
| Neutral Show Standby | `#09132B` | `#09132B` | Safe Core cutoff on stop/lease expiry |

- **Typography:** Inter / system sans (`28px` title, `19px` section, `16px` body, `13–14px` secondary).
- **Hit targets:** Min `44×44dp` (`48dp` preferred), main CTA `52dp`.
- **Mandatory UI states:** loading, empty, success, error, disabled, permission-denied, offline; prevent duplicate submissions; label every simulated/demo feature truthfully.

---

## 8. Prioritized Scope & Build Order

### Priority Tiers
- **P0 (Core Demo — Must Pass First):** Event/session roles, QR/code join + UUID + `markerId` allocation, 4 real phones mapped (optical + manual fallback), **common global coordinate frame (`T_global_zone`)**, versioned `mapVersion`, deterministic renderer, WS sync/PREPARE/READY_ACK/COMMIT/STOP/lease/reconnect, actual mapped preview, local exit, basic auth/logs.
- **P1 (Core Accuracy & Differentiators):** **Native ARCore (Android) / ARKit (iOS) 6DoF VIO pose updates + hierarchical zone hysteresis/dwell** *(mandatory in architecture; unsupported/browser devices fall back honestly to static/optical mapping)*, preset gallery & timeline editor, image upload + sampling + preview, constrained Bedrock AI show draft → deterministic validation → human approval, optionally 1 real schedule-aware snack reservation + one-time pickup token.
- **P2 (After Core & Tracking Are Rock-Solid):** Tickets/merch/rewards/announcements (clearly marked simulated if not transactional).
- **Out of Scope (Later):** Multi-camera venue calibration, 100k crowds, production payments/POS, EKS/RDS/EC2/GPU, commercial sponsor reporting, region failover.

### Recommended Execution Order
1. **Freeze TypeScript contracts** (shared between Organizer Console, Mobile App, Backend, and Camera Scanner).
2. **Build local deterministic renderer + manual 2×2 grid** with shared test fixtures (no cloud needed yet).
3. **Wire minimal AWS stack** (HTTP join, DynamoDB, WS sync, `PREPARE`/`READY_ACK`/`COMMIT`/`STOP`) and prove **4-phone synchronized wave**.
4. **Add Phone-as-Camera ArUco scanner** (local JS/WASM CV posting `04-camera-to-db-spec.md` payload) + keep manual grid fallback intact.
5. **Add presets, image studio, and actual mapped preview** with safe `STOP` and lease expiry.
6. **Add constrained Bedrock AI Director** (strict JSON whitelist + deterministic validator + human approval; presets always work if Bedrock is unavailable).
7. **Integrate native ARCore / ARKit 6DoF VIO + hierarchical zone transforms (`T_global_zone`)** with anchor relocalization, hysteresis/dwell, and automatic fallback to static/optical mapping on limited tracking or unsupported phones.
8. **Run failure, reconnect, replay, tracking-reset & timing tests** and capture real measured numbers for README & <3-min demo video.
9. **Optional commerce/sponsor flows** after core + tracking integration passes.

---

## 9. AWS Stack & Budget Guardrails (\$50 Credit Cap)

| Service | Role | Cost/Safety Rule |
| :--- | :--- | :--- |
| Cognito | Host / vendor auth | Only for staff/commerce; guests use scoped event tokens |
| API Gateway HTTP | Join, snapshot, maps, shows, commerce | Throttle endpoints; idempotency keys |
| API Gateway WebSocket | Single real-time control plane | Cap demo connections; close outside shows; batch by zone |
| Lambda (TS/Node) | Validators, state transitions, fan-out | Short timeouts; least-privilege IAM |
| DynamoDB (On-Demand) | Partitioned state (`event+zone`), immutable maps, orders | No global hot-counter per tick; transactional only where needed |
| S3 | Immutable manifests & compact image assets | Content hashes; no raw audience photos/video |
| Amplify Hosting | Organizer console + PWA guest fallback | First-load guest bundle target <=300 KB (measure!) |
| Bedrock | Optional Nova Micro/Lite organizer drafts | Strict JSON output, rate/token limits, cached identical prompts |
| CloudWatch | Metrics & redacted operational logs | Short retention; never log tokens/PII |
| AWS Budgets | Spend alerts at **\$2 / \$5 / \$10** | Alerts are NOT hard limits—check billing console regularly |

**Strictly Forbidden:** EC2/GPU, EKS, RDS, SageMaker, always-on servers, per-frame cloud rendering, raw video uploads, or secrets in client code.

---

## 10. Verification Targets & Truthfulness Policy

*All numbers below are **proposed acceptance targets**, NOT measured results:*
- 4 physical phones (mix of Android + iPhone preferred) mapped with visible manual fallback.
- Registration trial: target `>= 95%` correct over 20 near-camera attempts (log actual misses/time).
- Physical camera/photodiode sync check: target `p95 <= 100 ms` pairwise transition error (measure externally, not just timers).
- Reconnect after disconnect: target `<= 5 s` rejoin at safe boundary; valid lease continues briefly, expiry goes neutral, local exit is instant.
- Security tests: replay old `COMMIT` after `STOP` → rejected; wrong-role/wrong-event → rejected; invalid image / malformed AI JSON → rejected.
- Guest PWA first-load compressed payload: target `<= 300 KB` (measure actual build).
- **Truthfulness:** Explicitly label simulated checkout/tickets/demo mode; never fabricate measurements, AI speedup (`>= 40%` target), crowd scale, or safety certifications.

---

## 11. Decisions Needed Before Starting Core Processing

Please review and confirm these quick choices so we can start **Step 1 (Freeze Core Contracts & Engine)** — AWS infra and budget stay with the backend developer:

1. **Phone-as-Camera implementation:** Start with **(A) In-browser PWA scanner on the organizer phone** (`js-aruco2`/`opencv.js` WASM — zero laptop cabling), or **(B) Python/OpenCV on laptop** pulling a phone camera feed?
2. **Attendee test client:** Should we include a **lightweight browser pixel test page** in this repo (so we can test 4 phones/tabs against our renderer immediately before the mobile app connects)?
3. **Final data structure timing:** Should we scaffold `packages/contracts/` using the interim `04-camera-to-db-spec.md` schema now (easy to swap once backend shares final schema), or wait?
4. **ArUco dictionary size:** Start with `DICT_4X4_50` (easiest detection on phone screens, up to 50 concurrent unmapped phones per zone) or `DICT_4X4_100`?
