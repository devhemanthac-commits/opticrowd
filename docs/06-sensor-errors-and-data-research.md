# OptiCrowd — Deep Research: Sensor Errors, Math Traps & Complete Mapping Data

> **Purpose:** Prevent silent engineering failures that would collapse OptiCrowd's spatial mapping, live tracking, or sync. Every quantitative figure below is sourced from published documentation/benchmarks or exact physics formulas—**not** measured yet on Team Ace's own phones.

---

## 1. The 6 Silent Project-Killers (Read First!)

| # | Silent Failure | Why It Collapses the Project | Exact Fix |
| :--- | :--- | :--- | :--- |
| **1** | **Mixing Coordinate Handedness** | **ARCore / ARKit** = right-handed (`+X` right, **`+Y` up, `-Z` forward**). **OpenCV `solvePnP`** = right-handed (`+X` right, **`+Y` down, `+Z` forward**). **Canvas `(u, v)`** = top-left `(0,0)`, `+v` down. Feeding OpenCV poses straight into ARCore/ARKit flips the entire crowd upside-down and backwards. | Apply explicit axis conversion matrix (`diag(1, -1, -1)`) inside one shared transform utility, and lock every packet with explicit `frame` string. |
| **2** | **Unknown Guest Phone Screen Width (`markerLength`)** | A `300 px` ArUco marker on a 6.1" phone vs. 6.8" phone has a **different physical width in meters**. OpenCV `solvePnP` scales depth (`Z`) linearly with `markerLength`—wrong width = completely wrong 3D position. | Use **fixed printed anchor markers** (measured to the mm, matte finish) for metric scale & camera pose (`T_global_zone`). Treat guest phone markers as **ID + 2D `(u, v)` screen center** (NOT raw single-marker depth), or pass verified physical marker size. |
| **3** | **ArUco Planar Pose Flipping (`IPPE_SQUARE`)** | Four coplanar square corners have **two mathematically valid poses** when viewed nearly head-on. Pixel jitter makes `solvePnP` randomly snap between true pose and phantom flipped pose. | Use `cv2.solvePnPGeneric` with `SOLVEPNP_IPPE_SQUARE`, enable `CORNER_REFINE_SUBPIX`, pick candidate closest to previous frame, and flag high uncertainty when error ratio `e1 / e0` approaches `1.0`. |
| **4** | **Camera Auto-Exposure Bloom & Autofocus Hunting** | Glowing phone screens in a dim room cause **blooming** (white bleeds into black ArUco bits) and **focus hunting** (shifts effective focal length `fx, fy`, breaking calibration). | Lock camera focus & lower exposure slightly while scanning; keep matte finish on printed stage anchors; enforce solid white quiet-zone border on guest marker screen. |
| **5** | **RAW IMU Double-Integration Explosion** | Integrating a tiny constant accelerometer bias of just `0.05 m/s²` twice over 60 s gives: `Δx = 0.5 × 0.05 × 60² =` **90 meters of error**. Gyro bias drifts heading similarly. | **Never** integrate accelerometer/gyro for XYZ position. Use OS-fused IMU **only** for qualitative motion state (`STATIONARY` / `ROTATING` / `TRANSLATING` / `SHAKE`). |
| **6** | **Trusting ARCore / ARKit While `PAUSED` or `.limited`** | Dark venues, moving crowds, blank walls, or fast panning break Visual-Inertial Odometry (VIO) instantly. Reading stale poses teleports phones across the map. | Gate **every** pose update on `ARCore == TRACKING` (`failureReason == NONE`) or `ARKit == .normal`. On anything else, freeze last trusted position or flag `RESYNC_REQUIRED`. |

---

## 2. Published Error Characteristics by Sensor / Method

### A. Smartphone MEMS IMU (Accelerometer & Gyroscope)
- **Key error terms:**
  - *Static bias:* non-zero offset even flat on a table (e.g. `~0.02–0.05 m/s²` accel, `~0.5°/s` gyro).
  - *Bias instability:* wanders over time with chip temperature and power fluctuations.
  - *Noise density:* broadband floor (`μg/√Hz` for accel, `mdps/√Hz` for gyro).
- **Double-integration error growth:** Quadratic in time (`½ · bias · t²`).
  - `0.05 m/s²` bias → `3 m/s` velocity error after 60 s → **90 m position error** after 60 s.
- **Correct use in OptiCrowd:** Qualitative motion detection only (`5–10 Hz` stationary, `25–50 Hz` when moving) + triggering AR relocalization or re-mapping when a person walks.

### B. Native 6DoF VIO (Android ARCore & iOS ARKit)
Published indoor benchmark ranges (optimal lighting & rich static features):
- **Flagship devices (iPhone Pro / Pixel Pro):** ~**1%–2% of distance traveled** (~2–4 cm drift on a 60 s indoor walk); academic benchmark (Kim et al., *Sensors*) reports ARKit drift around **~0.02 m/s (2 cm/s)** under standard motion profiles.
- **Mid-range / Budget Android (ARCore):** ~**3%–5%+ drift** (10–25 cm over short paths) due to hardware fragmentation, noisier IMUs, and monocular-only pipelines (no LiDAR).
- **Exact platform health enums we MUST map & store:**
  - **ARCore `TrackingState`:** `TRACKING` | `PAUSED` | `STOPPED`
  - **ARCore `TrackingFailureReason`:** `NONE` | `BAD_STATE` | `INSUFFICIENT_LIGHT` | `INSUFFICIENT_FEATURES` | `EXCESSIVE_MOTION` | `CAMERA_UNAVAILABLE`
  - **ARKit `ARCamera.TrackingState`:** `.normal` | `.limited` | `.notAvailable`
  - **ARKit `TrackingStateReason`:** `.initializing` | `.excessiveMotion` | `.insufficientFeatures` | `.relocalizing`
- **Concert / Crowd risk:** People walking in front of the lens generate **false moving "features"**, dim lighting starves corner extraction, and stage strobes blind auto-exposure. **Always require fixed static zone anchors to relocalize.**
- **Note on restarts:** When an app pauses, locks, or gets a phone call, do **not** assume prior pose continues—ARKit requires `sessionShouldAttemptRelocalization` / world-map match (or explicit reset + re-anchor).

### C. OpenCV ArUco Optical Detection & Pose
- **Calibration target (Reprojection Error):** Good camera calibration (`fx, fy, cx, cy, k1..k3`) targets **< 0.5 px** reprojection error (ideally `0.1–0.2 px`). Always calibrate at the **exact resolution & locked focus** used during scanning.
- **Distance sweet spot:** Marker should occupy roughly **10%–30%** of frame dimension for pose estimation; too close amplifies lens distortion/defocus, too far makes 1 px jitter become large depth (`Z`) error.
- **Viewing angle limit:** Keep marker normal within **±45° to ±60°** of camera optical axis. Steeper oblique angles cause perspective foreshortening, sub-pixel degradation, and noisy yaw/pitch/depth.
- **Lighting & glare:** Adaptive thresholding breaks on uneven shadows and glossy reflections (use **matte** printed stage anchors; avoid glossy lamination).
- **OpenCV settings to enable:**
  - `CORNER_REFINE_SUBPIX` (cuts corner jitter drastically)
  - `cv2.solvePnPGeneric(..., flags=cv2.SOLVEPNP_IPPE_SQUARE)` (handle both planar solutions)
  - Exact winding order: TL `[-s/2, s/2, 0]`, TR `[s/2, s/2, 0]`, BR `[s/2, -s/2, 0]`, BL `[-s/2, -s/2, 0]`
  - Temporal smoothing (median across 3–5 frames, or Kalman / One-Euro filter inflating measurement covariance when IPPE solutions are close)

### D. GPS (Excluded from Positioning)
- Indoor drift **5–10 m+**, often unavailable indoors. Strictly excluded from pixel/zone coordinate mapping (optional one-time venue check only).

### E. Clock Sync / Network Timing Errors
- Mobile Wi-Fi suffers asymmetric uplink/downlink spikes, packet loss, and browser timer throttling.
- **Trap:** Using `Date.now()` mixes NTP adjustments/timezone jumps mid-show.
- **Fix:** Anchor offset to **monotonic clock** (`performance.now()` on web; `SystemClock.elapsedRealtimeNanos()` on Android; `CACurrentMediaTime()` / `ProcessInfo.processInfo.systemUptime` on iOS). Collect **5–8 round-trips**, discard high-RTT outliers, and gate `READY_ACK` on measured `uncertaintyMs`.

---

## 3. Complete Data Inventory (Everything We Must Track for Accurate Readings)

When your backend shares the final schema later, make sure our adapters preserve **every** group below:

### Group 1 — Camera Calibration & Optics *(Organizer Scanner Phone)*
- `cameraId` / `cameraSessionId`, `facing` (`"rear"` required; mirror warning if `"front"`)
- `widthPx`, `heightPx`, `aspectRatio`
- `intrinsics`: `fx`, `fy`, `cx`, `cy` (pixels), `distortionCoeffs` (`k1, k2, p1, p2, k3`)
- `calibrationReprojErrPx` (float — reject/warn if `> 0.5 px` for metric pose)
- `focusLocked` (bool), `exposureLocked` (bool), `deviceOrientationDeg`

### Group 2 — Fixed Stage / Zone Reference Anchors *(Physical Infrastructure)*
- `anchorId` (e.g., `"ANCHOR_STAGE_ORIGIN"`)
- `zoneId`, `markerDict` (e.g., `"DICT_4X4_50"`), `markerId`
- `physicalSizeMeters` (measured to nearest **1 mm**, matte non-glare print)
- `T_global_zone` (4×4 rigid transform matrix: rotation + translation in **meters**)
- `baselineCornersNormalized` (detects if organizer camera physically shifted between scans)
- `isFixedInfrastructure` (`true` — never mount on moving people/phones)

### Group 3 — Guest Phone Optical Detection *(ArUco Observation)*
- `markerId` (ephemeral pool ID leased at join)
- `u`, `v` in `[0, 1]` (`frame: "view-normalized"`, top-left origin)
- `corners` (`[[u,v] × 4]`, strict TL → TR → BR → BL winding)
- `apparentAreaRatio` (flags too-far/too-small markers)
- `estimatedAngleDeg` / `rollDeg` (flags oblique `> ±45°–60°` risk)
- `dwellFrames` (count of consistent frames aggregated via median)
- `positionStdDev` / `uncertainty` (actual spread across `dwellFrames`, NOT fake %)
- `reprojectionErrorPx` & `ippeErrorRatio` (`e1 / e0`, only when computing 3D pose)
- `qualityFlags[]`: `LOW_CONTRAST`, `GLARE_BLOOM`, `MOTION_BLUR`, `EDGE_CLIPPED`, `OBLIQUE_ANGLE`, `DUPLICATE_IN_FRAME`, `UNMATCHED_MARKER`

### Group 4 — Native ARCore / ARKit 6DoF Pose Packet *(Guest Phone)*
- `frame`: `"global-meters"` (never mixed with `"view-normalized"`)
- `position`: `{ x, y, z }` (meters, transformed via `T_global_zone * T_zone_local * p_local`)
- `orientationQuat`: `{ x, y, z, w }` (quaternion — avoids gimbal lock!)
- `platform`: `"ANDROID_ARCORE" | "IOS_ARKIT"`
- `trackingState`: normalized `"normal" | "limited" | "lost"` + `rawPlatformReason` (e.g. `INSUFFICIENT_LIGHT`, `.relocalizing`)
- `lastAnchorId` (which fixed anchor established this session's local origin)
- `timeSinceAnchorSec` & `distanceSinceAnchorM` (tracks cumulative drift budget — e.g. prompt re-anchor after long walk!)
- `estimatedUncertaintyM` (derived from device tier + distance/time since anchor — **explicitly labeled as heuristic estimate unless calibrated**)
- `seq` (strictly monotonic), `observedAtMonotonicMs`

### Group 5 — IMU Motion Guard Packet *(All Phones — Qualitative Only)*
- `linearAccelMagMps2` (gravity removed via OS sensor fusion)
- `angularVelMagRadps`
- `motionState`: `"STATIONARY" | "ROTATING" | "TRANSLATING" | "SHAKE"`
- `samplingHz`, `isFusedSensor` (bool)

### Group 6 — Clock Sync Diagnostics *(All Phones)*
- `t1`, `t2`, `t3`, `t4` (ms), `rttMs`, `clockOffsetMs`
- `uncertaintyMs` (half-RTT of best low-delay sample + drift margin)
- `monotonicClockType` (`performance.now` / `elapsedRealtimeNanos` / `systemUptime`)
- `lastSyncAgeSec`

### Group 7 — Device Capabilities & Safety Context *(No PII / No Hardware IDs)*
- `arSupported` (bool), `hasDepthOrLiDAR` (bool)
- `mappingSource`: `"OPTICAL_PHONE_CAMERA" | "NATIVE_ARCORE" | "NATIVE_ARKIT" | "MANUAL_GRID"`
- `visibilityState`: `"FOREGROUND" | "BACKGROUND" | "LOCKED"`
- `batteryPct`, `thermalState` (`"nominal" | "fair" | "serious" | "critical"`)
- `reducedMotionEnabled` (bool)
- `estimatedPhysicalMarkerWidthM` (optional, only if calibrated — otherwise `null`)

---

## 4. Real-World Error Acceptance Thresholds (Starting Proposal — Validate on Hardware!)

| Metric | Proposed Starting Gate | Action if Violated |
| :--- | :--- | :--- |
| Camera calibration reprojection err | `<= 0.5 px` | Warn organizer; recalibrate before metric mode |
| ArUco dwell stability | `>= 3–5` consistent frames | Hold detection locally; do not emit |
| ArUco viewing angle | `<= ±45°` (hard limit `±60°`) | Flag `OBLIQUE_ANGLE`; prompt better angle |
| ArUco duplicate in frame | `0` duplicates allowed | Reject both; alert organizer to separate/reassign |
| ARCore/ARKit tracking gate | `TRACKING`/`NONE` or `.normal` | Freeze last good pose or flag `RESYNC_REQUIRED` |
| Max jump between consecutive poses | Reject implausible teleport (e.g. `> 2.5 m/s` walking speed jump) | Drop outlier; trigger relocalization check |
| Zone transition dwell (hysteresis) | Stay in new zone briefly before switch | Prevent border flapping & duplicate pixels |
| Re-anchor reminder budget | Distance/time limit since last fixed anchor | Prompt quick glance at zone anchor |
| Clock sync RTT gate | Discard outlier RTT spikes (keep lowest-delay subset) | Mark `RESYNC_REQUIRED` if `uncertaintyMs` too high |

---

## 5. Sources Referenced
- Google ARCore docs — `TrackingState`, `TrackingFailureReason`, `CameraIntrinsics`: https://developers.google.com/ar/develop/fundamentals
- Apple ARKit docs — `ARCamera.TrackingState`, `TrackingStateReason`, relocalization: https://developer.apple.com/documentation/arkit/managing-session-life-cycle-and-tracking-quality
- OpenCV ArUco & `solvePnPGeneric` (`SOLVEPNP_IPPE_SQUARE`, `CORNER_REFINE_SUBPIX`): https://docs.opencv.org/4.x/d5/dae/tutorial_aruco_detection.html
- Kim et al., *Sensors* (PMC) — indoor ARKit/ARCore VIO drift benchmark (~0.02 m/s / 1–2% flagship vs higher mid-range Android drift)
- Smartphone MEMS IMU noise density, bias instability & quadratic double-integration drift (`½ · bias · t²`)
