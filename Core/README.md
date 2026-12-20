# OptiCrowd — Shared Core Engine (`Core/`)

Headless, zero-dependency, strict TypeScript engine powering deterministic crowd light rendering, spatial coordinate calibration, NTP clock synchronization, safety validation, and Cognito authentication across web and backend services.

## Commands (Node.js 22.18+ / 24+)

```powershell
npm test               # Runs full 30-test suite across 9 modules
npm run export:vectors # Generates fixtures/golden-render-vectors.json for Android Kotlin parity
npm run verify         # Runs unit suite + golden vector export
```

## Module Architecture

- `src/contracts/types.ts` — Shared immutable interfaces strictly separating `"view-normalized"` and `"global-meters"` coordinate frames.
- `src/auth/cognitoClient.ts` — Lightweight Cognito authentication client (`signIn`, `signUp`, `confirmSignUp`, `forgotPassword`, `confirmForgotPassword`, `refreshSession`) with persistent session storage.
- `src/config/awsConfig.ts` — Deployed `opticrowd-dev` API Gateway, WebSocket, Cognito Pool, DynamoDB, and S3 resource configuration.
- `src/spatial/math.ts` — Homogeneous transforms (`T_global_zone`), explicit OpenCV ↔ ARCore/ARKit handedness conversion (`diag(1, -1, -1)`), pinhole projection, quaternion guards, and `assertSameFrame`.
- `src/spatial/optical.ts` — `MarkerPoolAllocator`, `OpticalStabilizer`, and `validateCameraObservationBatch` with idempotency, drift checks, and duplicate rejection.
- `src/spatial/tracking.ts` — Qualitative IMU motion classification guard, ARCore/ARKit readiness gate, and `ZoneHysteresisTracker`.
- `src/renderer/presets.ts` — Pure deterministic `evaluateEffectColor` for all **13 lighting presets** with `<= 2.5 Hz` safety clamping, reduced-motion fallback, and `#09132B` standby cutoff.
- `src/image/pipeline.ts` — Magic-byte PNG/JPEG/WebP validator, `contain`/`crop` spatial sampling, and transparency handling.
- `src/protocol/sync.ts` — Asymmetric-spike-filtered NTP clock sync, compact WebSocket codec, and `PlaybackAuthorityGuard` enforcing monotonic `authorityEpoch` (`STOP` always wins).
- `src/ai/validator.ts` — Constrained Bedrock AI show validator enforcing strict parameter schemas and human approval before live dispatch.
- `src/adapters/awsAdapter.ts` & `src/adapters/backend.ts` — Live AWS HTTP adapter and local reference contract interface.
- `src/engine/coreEngine.ts` — Unified orchestrator facade across join, mapping, prepare, commit, preview, and stop workflows.

## Cross-Platform Parity

`fixtures/golden-render-vectors.json` validates bit-identical RGB output between Node/React web clients and `PresetRenderer.kt` on Android across all 208 test vectors.
