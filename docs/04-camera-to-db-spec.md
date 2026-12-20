# OptiCrowd — Phone-as-Camera to Database Specification

**Status:** Pre-schema interim design (to be aligned with final team data structures when shared)  
**Purpose:** Define *exactly* what a phone acting as the organizer's registration camera processes locally, sends to the backend, and stores in the database—without uploading raw video/images or violating coordinate-frame or privacy rules.

---

## 1. Core Architectural Rule: Process Locally, Send Only Geometry
Whether the phone runs in-browser CV (e.g., WebAssembly `opencv.js` / `js-aruco2`) or acts as a local camera feed to the organizer laptop:
1. **Frames never leave the local device.** Do NOT upload video streams, screenshots, or JPEG frames to API Gateway, Lambda, S3, or DynamoDB.
2. **Phone camera sends compact JSON geometry batches** over HTTPS (`POST /events/{eventId}/maps/observations`) only when detections stabilize or change meaningfully (not at 30 FPS!).
3. **Why this matters:**
   - **Privacy:** Zero audience faces or raw footage stored or transmitted.
   - **AWS Budget ($50 cap):** Keeps API Gateway / Lambda / DynamoDB writes to ~1–5 requests per scan session instead of continuous streaming.
   - **Venue Wi-Fi resilience:** Small (< 4 KB) idempotent JSON payloads survive spotty networks cleanly.

---

## 2. Deep Edge Cases Handled Before Sending (On the Phone Camera)

### A. Marker Choice & Screen Glare Mitigation
- Use **4x4 ArUco markers** (e.g., `DICT_4X4_50` or `DICT_4X4_100`) rather than dense `6x6` markers—low bit density survives phone screen pixel grids, reflection/glare, and camera focus blur at 2–5 meters.
- Require the attendee app (`Light Show -> Registration`) to render a **solid white quiet-zone margin** around the marker and temporarily avoid dark-mode inversion over the marker itself.

### B. Multi-Frame Temporal Filtering (Debouncing Noise)
Never send a single raw frame detection to the DB:
- Collect detections over a short window (e.g., **300–500 ms**, minimum **3–5 consistent frames**) on the phone.
- Compute the **median** `(u, v)` center and **median** 4 corners to reject jitter and outlier false positives.
- Only emit a batch when:
  - A new `markerId` stabilizes, OR
  - An existing marker moves beyond a deadband threshold (e.g., `> 0.015` normalized units), OR
  - The organizer taps **"Capture / Lock Scan"** (recommended for the 4-phone demo).

### C. Duplicate Marker Detection (Collision Protection)
- If the same `markerId` appears **twice in the same frame**, do **NOT** pick one arbitrarily.
- Flag both detections locally as `DUPLICATE_IN_FRAME`, drop them from valid coordinates, and alert the organizer UI (`"Duplicate marker ID #12 detected — reassign or separate"`).

### D. Coordinate Frame Purity (No Mixed Units)
- In MVP Phone-as-Camera mode, coordinates are strictly **2D viewpoint-normalized**:
  - `frame`: `"view-normalized"`
  - `u` in `[0.0, 1.0]` (left edge `0.0` → right edge `1.0`)
  - `v` in `[0.0, 1.0]` (top edge `0.0` → bottom edge `1.0`)
  - Origin `(0, 0)` is **top-left** of the camera's intended observer view.
- Never mix metric `(x, y, z)` AR values into `(u, v)` normalized observations.
- If physical fixed **anchor markers** (stage/pole markers) are visible in the frame, include them in `anchors[]` so the backend/controller can detect if the organizer shifted or tilted the phone camera between scans.

### E. Privacy & Identity Boundary
- The camera **only sees an ephemeral `markerId`** (e.g. `17`) — it does **not** read IMEI, MAC address, or personal user info.
- The backend resolves `(eventId, registrationEpoch, markerId) -> participantId` (the temporary event-scoped random UUID issued at `POST /events/{eventId}/join`).

---

## 3. Data Sent From Phone Camera to Backend (`POST /events/{eventId}/maps/observations`)

### Top-Level Request Payload
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `schemaVersion` | string | Yes | e.g., `"1.0"` |
| `idempotencyKey` | string (UUID) | Yes | Prevents duplicate writes on retry |
| `eventId` | string | Yes | Target event ID |
| `zoneId` | string | Yes | Logical crowd block (e.g., `"ZONE_A"`) |
| `cameraSessionId` | string (UUID) | Yes | Unique ID for this organizer camera scanning session |
| `seq` | integer | Yes | Strictly monotonic sequence number per `cameraSessionId` |
| `capturedAtMs` | integer (epoch ms) | Yes | Organizer device capture timestamp (UTC ms) |
| `frame` | enum | Yes | `"view-normalized"` (MVP) |
| `captureMode` | enum | Yes | `"SNAPSHOT"` (manual capture) \| `"CONTINUOUS_SCAN"` |
| `cameraMeta` | object | Yes | `{ widthPx, heightPx, facing: "rear"\|"front", deviceOrientationDeg }` — metadata only, no image bytes |
| `anchors` | array | Optional | Fixed reference markers seen in frame (`anchorId`, `u`, `v`, `corners`, `confidence`) |
| `detections` | array | Yes | Array of stabilized guest phone marker observations |
| `rejectedCount` | integer | Optional | Count of unstable/duplicate/glare detections filtered locally (for monitor diagnostics) |

### Each Item in `detections[]`
| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `markerId` | integer | Yes | Ephemeral ArUco/visual ID rendered on guest screen |
| `u` | number `[0..1]` | Yes | Normalized horizontal screen-center coordinate |
| `v` | number `[0..1]` | Yes | Normalized vertical screen-center coordinate |
| `corners` | `[[u,v] x 4]` | Yes | 4 normalized marker corners (TL, TR, BR, BL) — validates quad geometry & screen angle |
| `apparentAreaRatio` | number `(0..1]` | Yes | Marker polygon area / total frame area (helps warn if phones are too far/small) |
| `rollDeg` | number `[-180..180]` | Optional | In-plane rotation of the phone marker |
| `dwellFrames` | integer | Yes | Number of consistent frames aggregated into this detection |
| `trackingState` | enum | Yes | `"normal" \| "limited" \| "lost"` |
| `uncertainty` | number `[0..1]` | Yes | Estimated normalized positional uncertainty (e.g., std-dev of center across `dwellFrames`) |
| `qualityFlags` | string[] | Yes | Empty `[]` if clean; else e.g. `["LOW_CONTRAST", "MOTION_BLUR", "EDGE_CLIPPED", "OBLIQUE_ANGLE"]` |

---

## 4. Backend Validation Pipeline (Before Writing to Database)
When Lambda receives the camera observation payload:
1. **Auth & Scope Check:** Verify Cognito organizer JWT + verify organizer owns `eventId` and `event.status != "CLOSED"`.
2. **Idempotency & Sequence Check:** Reject/ignore if `idempotencyKey` already processed, or if `seq <= lastSeq` for `cameraSessionId`.
3. **Bounds & Sanity Validation:**
   - Verify `0 <= u <= 1`, `0 <= v <= 1`, and `corners` form a valid non-degenerate quadrilateral inside `[0, 1]`.
   - Reject any `markerId` that appears more than once in `detections[]`.
   - Verify `apparentAreaRatio >= MIN_AREA_THRESHOLD` (e.g. `0.0005`) so random background noise isn't accepted.
4. **Marker → Participant Resolution:**
   - Look up active marker lease `(eventId, markerId)` -> `participantId`.
   - If `markerId` is unleased/expired, record it in `unmatchedMarkers` for organizer warning instead of creating a phantom pixel.
5. **Camera Drift / Anchor Check (if `anchors[]` present):**
   - Compare anchor positions against baseline anchor positions for `zoneId`. If anchors shifted significantly (`> threshold`), warn organizer (`"Camera moved — recalibrate or update anchors"`).
6. **Staged Map Update (Never Mutate Live Active Map Mid-Show):**
   - Write validated coordinates to the **Draft/Staging Map** for `(eventId, zoneId)`.
   - Only promote to an **immutable `mapVersion`** (e.g. `map_v3`) when the organizer clicks **Approve Map** (or at an approved animation boundary).

---

## 5. What Gets Stored in the Database (DynamoDB + Optional S3 Snapshot)

Following Section 11 of the handoff (**partition hot data by `eventId + zoneId`**):

### Table Pattern 1: Staging / Live Participant Coordinates (DynamoDB)
- **PK:** `EVENT#<eventId>#ZONE#<zoneId>`
- **SK:** `PARTICIPANT#<participantId>`
- **Stored Attributes:**
  - `participantId` (UUID)
  - `markerId` (ephemeral integer)
  - `mappingSource`: `"OPTICAL_PHONE_CAMERA"` *(vs `"MANUAL_GRID"` or `"NATIVE_VIO"`)*
  - `frame`: `"view-normalized"`
  - `u`, `v` (numbers in `[0, 1]`)
  - `corners` (4-point normalized quad)
  - `apparentAreaRatio` (number)
  - `uncertainty` (number)
  - `trackingState`: `"normal" | "limited" | "lost"`
  - `qualityFlags`: `string[]`
  - `cameraSessionId`: string
  - `lastSeq`: integer
  - `observedAtMs`: integer
  - `updatedAtMs`: integer
  - `draftMapRevision`: integer (monotonic counter for staging edits)

### Table Pattern 2: Camera Scan Session Audit / Cursor (DynamoDB)
- **PK:** `EVENT#<eventId>#ZONE#<zoneId>`
- **SK:** `CAM_SESSION#<cameraSessionId>`
- **Stored Attributes:**
  - `organizerUserId` (from Cognito `sub`)
  - `lastSeq`: integer (conditional update: `attribute_not_exists(lastSeq) OR lastSeq < :newSeq`)
  - `baselineAnchors`: array (anchor `(u, v)` reference for this scan session)
  - `lastObservationAtMs`: integer
  - `expiresAt`: numeric Unix epoch seconds (aligned with deployed DynamoDB TTL attribute on `opticrowd-dev-DataTable-7PI838HLG8NH`; deletion is asynchronous)

### Table Pattern 3: Immutable Approved Map Version (DynamoDB metadata + S3/DynamoDB payload)
Once the organizer locks/approves the mapped crowd:
- **PK:** `EVENT#<eventId>`
- **SK:** `MAP#<mapVersion>` (e.g., `MAP#0003`)
- **Stored Attributes:**
  - `mapVersion`: integer
  - `zoneId`: string
  - `frame`: `"view-normalized"`
  - `status`: `"APPROVED" | "SUPERSEDED"`
  - `participantCount`: integer
  - `participants`: `{ [participantId]: { u, v, mappingSource, uncertainty } }` *(for small/medium prototypes; move to immutable S3 JSON + `manifestHash` if scaling beyond a few hundred phones)*
  - `approvedBy`: Cognito `sub`
  - `approvedAtMs`: integer
