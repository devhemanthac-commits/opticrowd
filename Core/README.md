# OptiCrowd — Core Processing Unit (`Core/`)

Headless, zero-dependency, strict TypeScript brain for **OptiCrowd**—ready before UI themes, API keys, or final DB schemas arrive.

## Quick Commands (Node.js 24+)
```powershell
npm test              # Runs full automated test suite against ../assumed-sensor-fixtures.json
npm run export:vectors # Exports fixtures/golden-render-vectors.json for Android Kotlin parity
npm run verify        # Runs tests + exports golden vectors
```

## Module Layout
- `src/contracts/types.ts` — Frozen interim contracts (strictly separates `"view-normalized"` vs. `"global-meters"`, zero PII/IMEI/MAC, erasable TS syntax).
- `src/spatial/math.ts` — `T_global_zone` 4×4 transforms, explicit OpenCV ↔ ARCore/ARKit flip `diag(1,-1,-1)`, pinhole 3D→2D projection, quaternion validation, quad convexity/area/roll, jump rejection, `assertSameFrame`.
- `src/spatial/optical.ts` — `MarkerPoolAllocator`, `OpticalStabilizer` (multi-frame median + `DUPLICATE_IN_FRAME` filter), and `validateCameraObservationBatch` (idempotency, monotonic `seq`, front-camera mirror check, anchor drift, `IPPE_FLIP_RISK`, calibration gates).
- `src/spatial/tracking.ts` — ARCore/ARKit `TRACKING`/`.normal` gatekeeper, qualitative IMU motion guard (never integrates XYZ!), and `ZoneHysteresisTracker` (single authoritative owner).
- `src/renderer/presets.ts` — Pure deterministic `evaluateEffectColor` for all **13 presets**, WCAG-safe `<= 2.5 Hz` clamping, reduced-motion fallback, lease/stop neutral `#09132B`, and honest sparse-crowd preview warnings.
- `src/image/pipeline.ts` — Magic-byte PNG/JPEG/WebP validator (rejects SVG/HTML/scripts), `contain`/`crop` UV mapping, footprint RGB box-averaging, transparency → neutral, and portable content hashing.
- `src/protocol/sync.ts` — Exact NTP `t1..t4` outlier filter anchored to monotonic clock, fail-closed state machines, compact WS codec (`PREPARE`/`READY_ACK`/`COMMIT`/`STOP`/`RENEW`), `PlaybackAuthorityGuard` (monotonic `authorityEpoch`, `STOP` beats stale `COMMIT`, local Exit, bounded lease), 2h WS rotation, 10m idle heartbeat, full-jitter backoff, and zone batching.
- `src/ai/validator.ts` — Strict whitelist validator for Bedrock AI show drafts (rejects unknown keys/scripts/strobes; forces `DRAFT` + `requiresHumanApproval: true`).
- `src/adapters/backend.ts` — Swappable `OptiCrowdBackendAdapter` interface + `InMemoryMockBackend` (implement `awsAdapter.ts` later when backend hands over endpoints/keys).
- `src/engine/coreEngine.ts` — Unified `OptiCrowdCoreEngine` facade tying everything together cleanly.

## Android Studio Parity
Load `fixtures/golden-render-vectors.json` inside your Kotlin unit tests under `OptiCrowdMobile/` to confirm every preset returns identical RGB values across laptop preview and physical phones.
