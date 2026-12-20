# OptiCrowd — Positioning & Accuracy Stack

> **Purpose:** Quick, scannable reference of every technology and rule we use to get accurate phone locations—easy to review or benchmark later.  
> **GPS Status:** **NOT used for positioning** *(optional one-time venue check only, never indoor/crowd mapping).*

---

## 1. Tech Stack for Accurate Location

| Layer | Technology | What It Measures | Coordinate Frame | Role | Real-World Limit |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Fixed Reference Frame** | **Fixed infrastructure anchor markers** ("pole point" near stage + zone anchors) | Origin, axes, orientation, scale & camera-shift check | Shared reference for both frames | Anchor all zones to one common origin | Never place in walkways/exits; needs line of sight |
| **2. Optical Registration** | **Static 4×4 ArUco markers** (`DICT_4X4_50`/`100`, white border) + **Phone-as-Camera local CV** *(zero video uploaded)* | Marker ID, 4 corners, center `(u, v)`, apparent size, roll angle | `"view-normalized"` (`[0..1]`, top-left origin) | Fast initial mapping & re-calibration | Affected by glare, darkness, blur, occlusion |
| **3. Live 6DoF Tracking (Core)** | **Android ARCore** & **iOS ARKit** (Visual-Inertial Odometry: camera + IMU) | Relative 3D position `(x, y, z)` + orientation changes | `"global-meters"` via `T_global_zone * T_zone_local * p_local` | Tracks phones accurately as people move/shift | Needs AR-capable hardware, light, visual features; drifts/resets after pause |
| **4. Motion Guard** | **OS Fused Accelerometer + Gyroscope** *(linear accel & rotation vector)* | Stationary vs. tilt vs. real walking | Qualitative motion state *(no XYZ integration)* | Tells us when a phone moved vs. just rotated | Cannot integrate into XYZ long-term (drifts fast) |
| **5. Zone Ownership** | **Hierarchical Zones + Hysteresis / Dwell** | Single authoritative block (`A`, `B`, `C`...) per phone | Zone ID + transform `T_global_zone` | Prevents border flapping & duplicate pixels | Must update atomically at safe boundary |
| **6. Honest Fallback** | **Manual Grid / Static Placement** in Organizer Console | Organizer-assigned grid `(u, v)` + zone | `"view-normalized"` tagged `MANUAL_GRID` | Zero-fail backup when camera/AR fails | Only as accurate as manual placement |

---

## 2. Hard Accuracy Rules (Why Our Data Stays Clean)
1. **Never mix units:** Never add AR meter deltas (`"global-meters"`) to normalized camera pixels (`"view-normalized"` `[0..1]`). Project 3D → observer 2D first before sampling colors.
2. **Multi-frame median stabilization:** Aggregate **3–5+ frames** before accepting an ArUco detection to kill jitter and single-frame false positives.
3. **Reject bad data instead of guessing:** Drop `DUPLICATE_IN_FRAME` marker collisions, clipped edges, stale sequence numbers (`seq`), out-of-bounds values, and implausible teleport jumps.
4. **Never mutate a live show mid-effect:** All scans and pose updates stage into a **draft/candidate map** and apply at the next approved `mapVersion` boundary.
5. **Re-anchor after reset:** If ARCore/ARKit pauses, loses sight, or drifts (`limited`/`lost`), flag `RESYNC_REQUIRED` and re-align to a zone anchor—never assume old pose survived.

---

## 3. What to Measure Later (Accuracy Analysis Checklist)
- [ ] **ArUco detection rate:** Correct / missed / duplicate IDs across 20 attempts (normal light, glare, dim light, oblique angle).
- [ ] **ARCore / ARKit drift:** Compare reported `delta_global` vs. measured tape-measure distance over 1–3m walk and after a 30s stand.
- [ ] **Relocalization time:** Seconds from tracking loss / app switch → re-anchored `normal` state.
- [ ] **Zone boundary stability:** Confirm zero rapid flapping when standing on a zone edge.
- [ ] **Unsupported-device fallback:** Confirm non-AR / browser phones cleanly fall back to optical static or `MANUAL_GRID`.
- [ ] **Sync accuracy (paired check):** External camera/photodiode transition timing across 4 physical phones.

---

## 4. Explicitly NOT Using for Location
- Indoor GPS / continuous GPS tracking
- Raw accelerometer double-integration for XYZ
- IMEI, MAC address, or device fingerprinting
- Phone-to-phone / P2P ranging
- Uploading raw camera video/images to the cloud
