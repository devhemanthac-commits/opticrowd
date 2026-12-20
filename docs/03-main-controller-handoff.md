# OPTICROWD — FINAL MAIN CONTROLLER ENGINEERING HANDOFF

**Team:** Team Ace | **Owner:** Prajwal Varma | **Component:** Organizer web console + display logic  
**Scope:** Working AWS Winter Hacks prototype, NOT a certified production system.  
**Budget:** $50 remaining AWS credits. Target development spend <= $10, not a guaranteed bill. Build the core first; defer enterprise features.  
*This document consolidates agreed decisions and loopholes found. All performance numbers below are proposed acceptance targets, not results.*

---

## 1. PRODUCT OBJECTIVE AND SYSTEM RESPONSIBILITIES
Turn a randomly arranged crowd's phone screens into one synchronized spatial canvas. The organizer chooses a preset, uploads an image, or asks AI for a show; the engine calculates a usable preview from actual mapped phones. Organizer approves a validated, timestamped show. Each phone renders its own color/effect locally. Guests may also access schedules, snacks pickup, tickets, merchandise and optional sponsored offers, with separate vendor workflows.

### Organizer website owns:
- Event creation, event QR/code, schedule and zones.
- Optical registration/manual mapping and common spatial reference.
- Preset gallery, image editor, animation timeline and mapped preview.
- AI show authoring, deterministic validation, human approval.
- Ready checks, scheduled start, pause/resume/stop, live monitoring/recovery.
- Visual quality: irregular arrangement, gaps, orientation, density and scale.

### AWS owns:
- Authorized event membership, authoritative map and show versions.
- Event and shot manifests, control messages, clock sync, connection state.
- Orders, ticket reservations, inventory, pickup tokens and sponsor coupons.
- Audit logs, throttles and cost monitoring.

### Each phone owns:
- Cached plan, local clock estimate, rendering, motion detection and optional native 6DoF tracking, battery/thermal/permission fallbacks, local exit.
- Do not stream camera footage, raw sensor readings, or per-frame colors.
- Attendee interface uses `Home | Explore | Light Show | Shop | Wallet`.
- No direct phone-to-phone networking or dependence on adjacent devices.

### Priority Checklist
- [ ] **P0** Event/session manager with scoped organizer and guest roles.
- [ ] **P0** Join event via QR/code; temporary event-specific participant UUID.
- [ ] **P0** Register four real phones; assign manual/optical mapped coordinates.
- [ ] **P0** Shared global coordinate frame; first zone and versioned map.
- [ ] **P0** Deterministic color assignment and timestamped phone playback.
- [ ] **P0** WS control, readiness ACK, clock sync, expiry, stop and reconnect.
- [ ] **P0** Actual mapped preview and truthful labels; local exit/neutral fallback.
- [ ] **P0** Basic AWS deployment, budget alerts, logging and auth checks.
- [ ] **P1** Preset effects, palette, direction, duration, preview and editor.
- [ ] **P1** Image upload, resize, crop/contain, sample per phone and preview.
- [ ] **P1** Constrained Bedrock AI show draft -> validation -> approval.
- [ ] **P1** One real schedule-aware snack reservation + one-time token if core passes.
- [ ] **P2** Multiple zones, native ARKit/ARCore position updates and remapping.
- [ ] **P2** Tickets, merchandise, sponsor rewards, announcements; demo checkout clearly labeled unless an actual transactional implementation exists.
- [ ] **Later:** multi-camera calibrated venue, large real crowd, production POS, payments, commercial sponsor reporting, region failover and audits.

> **Rule:** If optical or native tracking fails, use honest manual/static mapping; never sacrifice the functioning 4-phone demo to chase a new feature.

---

## 2. SPATIAL MAPPING & REGISTRATION
- **Hierarchical zone mapping:** Use a stable global origin ("pole point") fixed near the main stage, out of high-traffic entry/exit flow.
- Keep markers attached to approved fixed infrastructure, not a moving phone.
- Never place hardware in a walkway, entrance, exit or emergency path.
- Establish axes, orientation and scale with multiple known reference markers. A single point gives only an origin. Use calibrated marker geometry.
- Divide crowd into logical blocks A, B, C, etc. Each block has a local origin, local anchors, known boundary, and local-to-global transform `T_global_zone`.
- Use small, camera-visible zones first. One organizer camera can map a small group; larger zones require rehearsals, line of sight and more anchors/cameras.
- Event-specific random UUID for each device; never IMEI, hardware MAC or a permanent device fingerprint. Connection IDs change on reconnect.
- Guest opens QR/event code -> obtains scoped session -> displays temporary static ArUco/visual registration marker -> organizer camera resolves marker to participant -> map stores position, confidence and timestamp.
- Keep video processing on organizer laptop (Python/OpenCV or compatible local CV); do not upload audience footage. Discard frames, retain minimal geometry.
- A static marker identifies a device; it does not itself determine precise physical 3D location. Find marker centroid/corners; reject duplicate IDs and uncertain detections; handle distance, glare, motion, occlusion and lighting.
- Manually place unmapped phones in a clearly marked grid/zone fallback.

---

## 3. COORDINATE SYSTEM (DO NOT MIX UNITS)
- **Simple MVP:** Map screen-centre observations into normalized image-space coordinates relative to intended observer/camera view: `u, v in [0, 1]`. Define top-left origin, screen-left to right, top to bottom. This is viewpoint-relative 2D, not venue meters. Perspective/homography is valid only when assumptions hold, e.g. calibrated approximately planar geometry.
- **Advanced metric pose mode:**
  - `p_global = T_global_zone * T_zone_local * p_local`
  - `delta_global = R_global_local * delta_local`
  - Align local axes, origin and metric scale through common calibrated anchors.
  - Project global 3D phone positions into chosen observer view before image sampling.
- Never add meter-valued AR displacement directly to normalized 2D camera points.
- If no calibrated transform exists, use IMU movement confidence to flag a re-registration request, not fabricated exact coordinates.

---

## 4. POSITION AND IDENTITY LOGIC
- [ ] Optional GPS one-time venue identification only; indoor accuracy unreliable.
- [ ] Advanced supported phones: native ARCore (Android)/ARKit (iPhone) VIO uses IMU + visual features to estimate six-degree position/orientation changes.
- [ ] Basic devices: accelerometer/gyroscope detect movement, tilt/shake/walking, but cannot reliably integrate acceleration to unrestricted XYZ long term.
- [ ] Stationary -> retain valid position; rotation alone is not translation.
- [ ] Major, credible movement -> emit timestamped pose update, quality and sequence; no raw motion stream to AWS.
- [ ] Lower confidence, hidden camera/occlusion, drift or tracking reset -> request anchor correction; use honest manual/static fallback if necessary.
- [ ] Use native VIO on demand where compatible; restart requires re-alignment or relocalization to common anchor. Do not assume pose continues after pause.
- [ ] Zone crossing: candidate zone + hysteresis/dwell to avoid border flapping; atomically update authoritative ownership; no duplicate pixels across zones.
- [ ] Keep immutable `mapVersion` for active effect. Apply queued map/zone changes at next approved animation boundary. Reserve safe local neutral state when the position becomes too uncertain for current pattern.
- [ ] If one zone loses calibration, isolate/recover it without stopping others unless overall show safety requires neutralizing all.

*No guarantee of indoor GPS accuracy, exact 6DoF coordinates, universal phones, or successful tracking through dense/low-light crowds. Verify in real tests.*

---

## 5. PRESET ENGINE & DETERMINISTIC RENDERING
Use presets as small structured deterministic definitions, not videos:
- `SOLID`: one color.
- `GRADIENT`: blend between palette stops according to `u/v`.
- `WAVE`: color varies smoothly with position and time; horizontal/vertical.
- `RIPPLE`: smooth radial progression from a selected origin.
- `RAINBOW`: slow hue gradient across canvas.
- `SNOWFALL`: deterministic seeded slow winter motif; no flashing.
- `COUNTDOWN`: static/gentle-fade raster/text masks appropriate to pixel count.
- `CHRISTMAS_TREE` / `SNOWFLAKE`: simple silhouette color masks.
- `TEXT_SCROLL`: short legible masks on sufficiently dense crowd layouts.
- `SPONSOR_LOGO`: approved coarse logo or sponsor palette, labelled sponsored.
- `GENTLE_DISCO`: smooth rhythm-based color transition, not strobe/rapid on-off.
- `IMAGE`: sampled uploaded image; optional gentle image fade.

Each preset must have: effect type, palette, duration, transition duration, direction or origin, speed, seeded randomness, target zone(s), `mapVersion`, brightness/safety limits and optional asset reference. Use consistent units (seconds or milliseconds explicitly, radians/degrees explicitly).

**Conceptual Render Function:**
```text
color = evaluate(effect, u, v, elapsedTime, seed)
elapsedTime = estimatedServerTime - startAt
```
- For static effect update only when color changes; animate at a suitable low frame rate, adjust to device capability. Do not claim rendering FPS determines hardware refresh.
- Renderer is purely deterministic from approved manifest, map coordinates and time. Avoid arbitrary scripts or remote executable code.
- Test known deterministic fixtures shared between controller preview and app.
- Show preview uses actual positions, phone count, gaps, block membership, screen orientation and projected coverage, not an imagined perfect rectangle.
- If resolution is poor, warn organizer; select simpler high-contrast silhouette with larger regions. Do not tell guests to move unsafely just to fill gaps.
- Brightness/palette is a request, not a guarantee of uniform device luminance.

---

## 6. IMAGE UPLOAD & SAMPLING PIPELINE
1. Organizer uploads an image or simple logo (e.g. Christmas tree, snowflake).
2. Accept bounded PNG/JPEG/WebP image files. Check actual type, dimensions, file size; reject unsupported SVG/scripts, malformed files, huge images. Normalize EXIF orientation and strip location metadata; validate upload rights.
3. Decode and resize locally in organizer web browser when feasible; limit working image size, maintain aspect ratio. Offer contain/letterbox or crop with visible bounds. Black/neutral for empty or transparent regions.
4. Choose observer/camera viewpoint, obtain latest validated `mapVersion`.
5. Project each phone screen to canvas coordinates. If using MVP 2D map, use calibrated `u, v` directly. For 3D, project using observer transform.
6. Convert normalized mapped coordinate to image coordinate:
   - `ix = clamp(round(u * (imageWidth - 1)), 0, imageWidth - 1)`
   - `iy = clamp(round(v * (imageHeight - 1)), 0, imageHeight - 1)`
   - Ensure consistent orientation and aspect-fit/crop transform before sampling.
   - `Color = sampled RGB`, preferably average a small footprint to reduce noise.
   - Quantize/simplify colors cautiously for sparse maps and clamp safe intensity.
7. Build compact map/pixel assignment `{participantId, color/coord, zone, version}` or shared small image asset + normalized device coordinates. Prefer immutable cached assets in S3; don't deliver original large photo to every phone.
8. Render preview plotting actual phone dots/screen rectangles and holes. Include simple quality/coverage warning; optimizer cannot invent pixels.
9. Organizer views and approves. Bind asset hash, `mapVersion` and `showVersion` into immutable signed/scoped manifest; distribute `PREPARE`, then `COMMIT`.
10. Phones render the approved image color locally at scheduled timestamp.
11. If position updates accepted at next effect boundary, produce new map version or recompute using cached small asset and valid updated coordinates.

*Note: An uploaded image is not rendered as a full image on each individual phone. Each phone is a pixel/area sample of the aggregate display. Four phones can demonstrate a 2x2 color pattern or quadrant image; real detailed logos/text/photos need considerably more visible and accurately mapped phones.*

---

## 7. ORGANIZER CONSOLE UI SCREENS
- [ ] **Overview:** event, active show, joined/ready/mapped/offline counts, controls.
- [ ] **Event setup:** name/date/time/timezone/venue, entry QR/code, schedule.
- [ ] **Crowd map:** global origin, zones, participant dots, quality states, manual mapping, recalibration, missing/duplicate IDs, version and update time.
- [ ] **Preset library:** preview cards with named effects and safe defaults.
- [ ] **Image studio:** local upload, crop/contain, canvas, actual device preview, quality warning, compile/approve. Use safe image format/size limits.
- [ ] **Show editor:** select presets/images, palette/duration/speed, reorder timeline, target zone(s), start time, validation status and reduced-motion variant.
- [ ] **AI director:** prompt input, structured plan, validate/reject, editable results.
- [ ] **Preview & approve:** clear map/show versions, ready count, warnings, distinct approval vs live start; no implicit execution from upload/AI.
- [ ] **Live control:** active version, timing, status, zone readiness, start, pause/resume if safely implemented, `STOP` always visible. Stop must have priority over play. Prefer bounded stop + new epoch over complex pause in a rushed prototype. Demo mode separate from real commands.
- [ ] **Monitor:** join successes, ready ACKs, sync uncertainty, mapping confidence, dropped sends, stale devices, rejoin attempts and AWS metrics.
- [ ] **Event operations:** announcements, vendor/schedule/reservations if needed.
- [ ] **Activity/history:** approved show versions, publish/start/stop audit entries.

**Design System:** Consistent original design system: arctic `#F4F6FB`, ink `#121C32`, primary `#4540C7`, operational surface white; live preview dark. Clear live/preview separation, good contrast, responsive layout, keyboard/focus, labels for icons, error/empty/loading states and intentional destructive controls.

---

## 8. STATE MACHINES & SYNC PROTOCOL

### State Machines
- **Event:** `DRAFT` -> `OPEN` -> `CLOSED`
- **Participant:** `JOINED` -> `MAPPING` -> `READY` -> `PLAYING` -> `RESYNC_REQUIRED` / `LEFT`
- **Show:** `DRAFT` -> `VALIDATED` -> `APPROVED` -> `PREPARED` -> `COMMITTED/SCHEDULED` -> `PLAYING` -> `STOPPED/COMPLETED/EXPIRED`
- Use conditional transitions; fail closed; program restart/reconnect reads authoritative current state. Do not auto-start from a draft.

### Protocol Steps
- **JOIN:** HTTP join validates event/code, allocates temporary UUID and scoped session/reconnect token, returns role, zone and active versions. Guest join no mandatory signup; staff/commerce authenticated. WS connect binds this participant and authorized event; store current connection ID separate from UUID.
- **SYNC:** 5-8 timestamped server round-trips on join/prep/resume, reject excessive RTT. Using `t1`=client send, `t2`=server receive, `t3`=server send, `t4`=client receive:
  - `estimated offset = ((t2-t1)+(t3-t4))/2`
  - `network delay = (t4-t1)-(t3-t2)`
  - Map server time onto local monotonic clock; don't trust raw wall clocks, timezone or network-delay symmetry. Use minimum/low-delay observations and estimate uncertainty. Resync periodically/when hidden or clock changes.
- **PREPARE:** Send immutable manifest reference/hash, `eventId`, `showVersion`, `mapVersion`, `authorityEpoch`, `commandId`, `sequence`, committed `startAt` proposal, `duration` and `lease`. Device caches/verifies supported schema + asset/hash, validates map/permission/capabilities and returns `READY ACK` with uncertainty.
- **COMMIT:** After authorized approval/ready gate, publish actual `startAt` with sufficient lead (e.g. 3-5 seconds starting target); no start on receipt. Every client computes elapsed time from estimated server clock locally. Late joiner gets current snapshot and joins at next safe effect boundary.
- **STOP:** Authorized immediate high-priority command for connected clients; neutral display, invalidate previous epoch, reject old commands. Local exit instant. Disconnected clients cannot receive remote stop: only play while validated time/map confidence and bounded renewable playback lease are valid (e.g. max 30s, tune lower if practical); after expiry transition neutral/black safely. Clearly explain reconnect guidance; provide local exit independent of network.
- **RECOVER:** Reconnect with scoped token, use backoff + jitter and bounded retries, refresh snapshot/clock, ignore stale/duplicate commands, check lease/versions, return at safe boundary. If app hidden/locked/interrupted, suspend rendering, recheck authority on resume. Prevent duplicate connections from owning device.
- **CLOSE:** End show, clear assignments/session leases, release mobile resources, retain only needed records; event cleanup.

### Connectivity Decision
- **Healthy:** render normally.
- **Weak/intermittent:** cached approved plan, valid clock and lease continue briefly.
- **Lost authoritative sync / expired lease:** safe neutral/black, explicit reconnect.
- **Reconnected:** obtain new snapshot and clock; do not jump mid-effect.
- No adjacent phone relay/P2P; no unsafe networking shortcut.
- Commands MUST be scoped, authenticated, deduplicated and time/version bounded. Deliver controls as small HTTPS/WS payloads. Do not assume WebSocket messages survive reconnection, arrive in order globally or are delivered exactly once. Connection TTL is cleanup only; check expiry in application logic, not TTL timing.

---

## 9. CONSTRAINED BEDROCK AI DIRECTOR
- Bedrock small text model available in deployment region (e.g. Nova Micro/Lite) only for organizer authoring. Prompt example: *"45-second winter celebration with warm gold, gentle snow effect and a calm final countdown."*
- AI outputs strict JSON using whitelisted effect types and validated values.
- Engine validates version, duration, palette, transition speeds, bounds, seed, map/asset references, max steps, device compatibility, brightness/reduced-motion and safe behavior. Reject unsupported or unsafe requests; preview valid plan.
- No arbitrary code execution; never allow LLM to send live device commands, call admin operations, create permissions or override safety validation.
- Organizer explicitly reviews/approves; publish/start requires separate action.
- Presets always work even if Bedrock unavailable; timeouts and bounded retries, rate/token/call limits and cache identical requests when appropriate.
- AI benefit target: >=40% less approved show-authoring time vs same manual editor, paired comparable briefs, quality unchanged. Not an achieved claim.
- AI is not needed for movement detection, color assignment, clock sync, stock/capacity constraints or every guest.

---

## 10. API & DATA CONTRACTS

### REST Examples
- `POST /events` (staff), `GET /events/{id}/schedule`
- `POST /events/{id}/join`, `GET /events/{id}/snapshot`
- `POST /events/{id}/maps` (organizer), `GET /events/{id}/maps/{version}`
- `POST /events/{id}/shows/draft`, `POST /events/{id}/shows/{version}/validate`
- `POST /events/{id}/shows/{version}/approve`, `GET /shows/{version}/manifest`
- `POST /events/{id}/shows/{version}/prepare`, `/commit`, `/stop`
- `POST /events/{id}/ai/show-draft` (optional)
- `GET /events/{id}/catalog`, `POST /orders`, `GET /orders/{id}`
- `POST /orders/{id}/ready`, `POST /pickup/redeem` (authorized vendor)

### WebSocket Routes
- `$connect` / `$disconnect`, `time_sync`, `presence`, `pose_update`, `map_update` / `registration status`, `prepare`, `ready_ack`, `commit`, `stop`, `snapshot`.
*(Actual routing may differ; agree same contracts and version with both clients.)*

### Example Spatial Update
```json
{
  "eventId": "...",
  "participantId": "...",
  "zoneId": "...",
  "mapVersion": "...",
  "seq": 1,
  "observedAt": 0,
  "frame": "global-meters OR view-normalized",
  "position": { "x": 0, "y": 0, "z": 0 },
  "trackingState": "normal|limited|lost",
  "uncertainty": 0,
  "motionState": "..."
}
```
Do not accept client UUID/zone/role on trust. Derive authorized participant from token. Reject stale `seq`, invalid frame/zone, bounds, duplicates, inconsistent version and implausible jumps; request correction rather than automatically trust. Treat confidence as tracking state/uncertainty, not a calibrated percentage unless measured; append minimal audit if needed.

### Show Manifest (Illustrative Contract)
```json
{
  "schemaVersion": "...",
  "eventId": "...",
  "showVersion": "...",
  "mapVersion": "...",
  "assetHashes": {},
  "authorityEpoch": 1,
  "startAtMs": 0,
  "durationMs": 0,
  "leaseUntilMs": 0,
  "timeline": [
    { "effect": "...", "offsetMs": 0, "durationMs": 0, "palette": [], "parameters": {} }
  ],
  "safetyProfile": {},
  "reducedMotionFallback": {}
}
```
Server stamps approval and version; immutable validated plans. Separate dynamic renewal message from immutable manifest, authenticated and time-bounded.

---

## 11. AWS STORAGE & FAN-OUT ARCHITECTURE
- **DynamoDB:** event metadata/schedule, participant & connection by `event+zone` (and shard if needed), immutable map versions, show metadata/version/approval, order, stock/slot counters, tickets/coupons and audit.
- **S3:** immutable show manifests, approved compact image assets, content hash/version, scoped access.
- Partition hot data by `event+zone` instead of one global event record per tick.
- Use per-participant conditional sequence updates; eventual state for presence and analytics, strong/transactional guarantees for orders & privileged state.
- Zone transfer must have one authoritative ownership record. Avoid an unbounded broadcast loop: fan-out by zone with batches, cap concurrency/backpressure and cleanup stale connection IDs. Aggregate UI counts, don't write one global counter for every heartbeat; use bounded retries with jitter.

---

## 12. MOBILE CLIENT CONSTRAINTS & POWER/PAYLOAD
- Guest receives one validated show manifest and caches locally (IndexedDB or native storage); uses phone CPU/GPU for simple color playback.
- Starting reference: stationary movement detection 5-10 Hz, higher 25-50 Hz only as needed, benchmark accuracy/power. Advanced native tracking may have independent framework rates; never artificially pause VIO then assume pose continuity. No mandatory AR, GPS, local AI/ML or continuous sensors.
- Use OS fused rotation/linear acceleration when available, compute magnitude/motion locally. Minor hand movement ignored; confidence-based major changes.
- Camera off after QR/registration/correction; AR on demand with re-anchor.
- Disable sensors, wake lock and animations outside active visible session.
- Foreground show only, respect phone lock/calls/notifications/app switching; neutral/pause and resync when resumed. No guaranteed background display.
- Keep practical brightness (user/native control with permission; browser cannot directly control system brightness). OLED dark can save power but LCD black pixels are not the same as dimming backlight. Offer quiet colors.
- Low battery/thermal/missing sensors/power-saver -> static mapping and lower rendering work or opt out; required display safety remains.
- Feature-detect runtime permissions and availability. Android/iPhone AR mode is optional native integration; PWA is broad guest fallback, no installs required to participate. Permission denied -> manual/assisted positions.
- Handle orientation, aspect, screen sizes, device-specific refresh rates; no pixel-perfect colors/brightness promises.
- Always local Exit, visible instructions, accessible reduced motion.
- Compressed first-load guest target <=300 KB (measure); no ML/vision bundle in guest app; lazy load nonshow screens/language packs. No unnecessary polling.

---

## 13. COMMERCE, TICKETS, REWARDS & VENUE OPS
- Same versioned event schedule powers Explore and smart snack pickup.
- Food/merch/tickets show server-authoritative price, stock, slot/seat capacity, local currency and expiry; do not invent live availability.
- Save performances locally/with user consent; pickup algorithm removes slots overlapping saved performance + reasonable travel buffer, rechecks if schedule changes. Offer alternative available slots; no ML necessary.
- Transactions: check current price, available stock/ticket/slot quantity, increment reservation, decrement stock, create idempotent order atomically.
- `POST` idempotency key prevents repeat order on retry/duplicate click.
- Offline reservation is pending, not confirmed; send only with live authority.
- Order state: `RESERVED` -> `ACCEPTED/PREPARING` -> `READY` -> `COLLECTED`. Canceled/expired must restore stock/capacity once. Expiry reconciliation needs a job/check, not just deleting record by DynamoDB TTL.
- Vendor verifies opaque short-lived pickup QR/token; conditional transaction checks vendor/event/order/status/unused, records one-time redemption.
- Coupon: labelled sponsor offer, opt-in, eligibility/expiry/single-use check; never auto-redeem or sell sensitive data. No ads during active show.
- Tickets: account when needed; transparent confirmation; simulated payments and checkout labelled; no real banking/card secrets.
- Notifications opt-in, limited, versioned announcement; real push optional.
- Help/venue: clear verified directions, accessibility and lost-and-found; not a certified emergency system. Localization: Unicode/RTL/timezone/currency ready, only claim actual translated/tested languages.
- *Reserve this subsystem until show core passes. Organizer/vendor portal separate from attendee app and access checks every request.*

---

## 14. RISK & SECURITY CHECKLIST
- [ ] Occlusion, overlap, glare, darkness, movement -> map confidence/reject, manual map or local-zone correction; never guess exact location.
- [ ] Invalid common coordinate frame -> anchor alignment and explicit frame type.
- [ ] Border crossing repeatedly -> hysteresis/dwell, single zone owner.
- [ ] Device reinstall/reconnect -> temporary session UUID plus scoped recovery.
- [ ] Clock drift/latency spikes -> sync uncertainty gate, scheduled start.
- [ ] Wrong sequence/version/replay -> conditional monotonic seq, epoch, expiry.
- [ ] Participant switches app/locks phone -> stop/neutral, verify new snapshot.
- [ ] Weak venue Wi-Fi/disconnect -> bounded cached playback + lease, retry jitter.
- [ ] Broadcast flood and mass reconnect -> zone batches; throttle/admission.
- [ ] Cloud failure -> neutral at lease expiry; cached schedule; no fake order.
- [ ] Local camera consent/privacy -> minimal map data, discard frames, no IMEI, MAC, device fingerprint, continuous GPS or silent background tracking.
- [ ] Unauthorized host/other tenant -> Cognito role/token + per-message event membership checks, never client-declared role; least privilege IAM.
- [ ] Invalid image, prompt injection, malicious script -> file bounds/type validation, schema whitelist, no arbitrary code, preserve separate approval.
- [ ] Unsafe visuals -> no strobes/rapid flashes, gentle transitions, bounded palette/brightness, reduced motion, local exit; no safety certification.
- [ ] Oversell/duplicate order/coupon/pickup -> atomic conditions/idempotency.
- [ ] Rollback/regression -> feature flags, versioned manifests/API, staging smoke test, no unbounded retries or last-minute forced code rewrite.
- [ ] Logs/private keys -> secrets never in mobile or public Git, redact PII and tokens, correlation IDs, short retention, authenticated S3 access.
- [ ] Cost spikes -> per-event device caps, endpoint throttles, max bounded calls, model budget, bounded fan-out/logs; actual AWS Budgets alerts.
- [ ] Unverified features -> show "simulated" explicitly; no claims of actual physical tracking, payments, capacity, universal compatibility or accuracy.

---

## 15. AWS STACK & BUDGET ($50 CREDITS)
- [ ] **Cognito** - host/vendor authentication and account flows.
- [ ] **API Gateway HTTP** - join/snapshot, app/commerce/authoring endpoints.
- [ ] **API Gateway WebSocket** - real-time sync, readiness, map/commands; one service for live transport. No extra IoT Core/AppSync unless justified.
- [ ] **Lambda** - TypeScript/Node backend validators, transactions and coordination.
- [ ] **DynamoDB on-demand** - authoritative spatial and transactional state.
- [ ] **S3** - versioned compact approved images/manifests and restricted assets.
- [ ] **Amplify Hosting** - organizer website and browser guest app, if used.
- [ ] **Bedrock** - only bounded organizer AI show drafts, optional preset fallback.
- [ ] **CloudWatch** - operational metrics and redacted short-retention logs.
- [ ] **IAM** - least-privilege roles; no cloud secrets on guest devices.
- [ ] **AWS Budgets** - actual spend alerts at $2/$5/$10; alerts are NOT hard limits.

**Budget Allocations (not verified charges):** Target $10 development/operating spend, $10 testing allowance, $30 reserve. Verify region/credit eligibility and console usage. Throttle endpoints, cap demo devices, close connections outside shows, batch messages, cleanup unused infrastructure. No EC2/GPU, EKS, RDS, SageMaker, dedicated always-on server, heavy on-device LLM or per-frame cloud rendering. SQS/EventBridge only when justified.

---

## 16. VERIFICATION & DEMO ACCEPTANCE CHECKLIST
- [ ] Four physical phones with distinct IDs and visible mapping; prefer Android + iPhone; state exactly which tested. Test manual fallback openly.
- [ ] Registration trial with known IDs; count misses/incorrect matches and time. Proposed target >=95% correct across 20 near-camera attempts; not measured.
- [ ] Same show rendered from cached plan+map by controller preview and phones.
- [ ] Physical external camera/photodiode timing measurement: propose p95 pairwise transition error <=100ms. Log actual result, not merely timer estimates.
- [ ] Preset wave and uploaded simple quadrant image appear in spatial order.
- [ ] Rotate/walk/move/overlap, zone transfer, darkness/glare test; log accuracy/uncertainty. Native VIO claimed only if integrated and physically tested.
- [ ] Disconnect test: valid lease briefly continues, expiry neutral; local exit immediate; reconnect safe boundary target <=5s after network restoration.
- [ ] Replay old COMMIT after STOP -> reject; wrong-role/wrong-event -> reject.
- [ ] Hidden app, call/rotation/screen lock/resume/missing permissions -> safe pause/fallback and fresh sync; no invisible battery drain.
- [ ] Invalid AI JSON/unsafe input/image -> reject; deterministic preset works without AI service. Compare manual vs AI with same quality and briefs.
- [ ] If commerce implemented: concurrent sell-last-item attempts, repeat order, double QR redemption, cancellation and expired slots -> no double booking.
- [ ] Power/size: same brightness/content/time baseline vs new mode; actual Android and iPhone device observations, first-load payload and metrics.
- [ ] Basic load test with capped virtual connections only after real demo works; synthetic load is not venue Wi-Fi proof. Inspect AWS metrics & cost.
- [ ] README: copyright/license/attribution, architecture, setup, test results, limitations, AI coding tools, demo video evidence of meaningful AWS use.
- [ ] New original code within the event window; public repository + writeup + under-three-minute demo per official event rules; verify actual deadline.

*Do not fabricate 40% improvement, 100k device support, production readiness, paid bookings, universal accuracy, safety certification or measured savings.*

---

## 17. FINAL BUILD ORDER FOR PRAJWAL
1. Freeze TypeScript contracts with mobile/backend members.
2. Implement local deterministic renderer, manual 2x2 mapped device grid, fixed timestamp behavior and known fixtures.
3. Connect actual AWS join/state/WS and 4 phones; prove synchronized wave.
4. Add optical marker registration or explicitly assisted mapping; test.
5. Add presets, image sampling and actual mapped preview; stable safe stop.
6. Integrate constrained Bedrock draft and fallback; approve, prepare, commit.
7. Optional zone/native movement only when P0/P1 reliable; preserve static mode.
8. Run reconnect/failure tests, document actual evidence, freeze for video.
9. Optional commerce/sponsor flows after successful core integration.

> **CORE PRINCIPLE:** The phone is the spatial pixel, the controller decides the show, AWS maintains the shared authoritative state, and the phone executes locally. Build a real small-scale prototype that fails safely. Expand only after evidence.

---

## 18. REFERENCE DOCUMENTS & LINKS
- `OptiCrowd_Independent_Design_Review.md`
- [OptiCrowd_Mobile_UI_Requirements.txt](file:///c:/Users/Asus/Desktop/AWS/OptiCrowd/OptiCrowd_Mobile_UI_Requirements.txt)
- Tour rules: https://www.wemakedevs.org/aws/rules
- AWS WS docs: https://docs.aws.amazon.com/apigateway/latest/developerguide/apigateway-websocket-api.html
- DynamoDB transactions: https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transactions.html
- OpenCV ArUco: https://docs.opencv.org/4.x/d5/dae/tutorial_aruco_detection.html
- Android ARCore: https://developers.google.com/ar/develop/fundamentals
- Apple ARKit: https://developer.apple.com/documentation/arkit/managing-session-life-cycle-and-tracking-quality
- Accessibility flash guidance: https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html
