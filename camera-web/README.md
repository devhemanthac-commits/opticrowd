# OptiCrowd Optical Scanner (`camera-web/`)

High-speed optical `DICT_4X4_50` ArUco crowd registration scanner for web browsers and tablets.

## Key Capabilities

- **On-Device WebWorker Vision:** Executes pure TypeScript `ArucoDetector4x4_50` inside an isolated Web Worker (`src/workers/scanner.worker.ts`) with zero video upload—only stabilized compact coordinate geometry leaves the scanner.
- **Canonical OpenCV Bitmasks:** All 50 `DICT_4X4_50` markers (`0–3` anchors, `4–49` attendees) decode cleanly across `0° / 90° / 180° / 270°` rotations, perspective warp, and Gaussian blur.
- **Dual Calibration Modes:** Supports **Quick Scan** (direct normalized camera-plane mapping) and **Anchored Scan** (4-anchor projective homography using markers `#0..#3` with frame-shift drift alerts).
- **Zero-Trust Single-Use Pairing:** Pairs via organizer single-use QR codes against either live AWS (`opticrowd-dev`) or Local Venue TLS (`sync-server/venue.mjs`).

## Quick Start

```bash
# Development server (http://localhost:5176)
npm ci
npm run dev

# Production build
npm run build
```

Connect from the Organizer Console (`controller-web`) using **Pair Camera Scanner** to scan the single-use pairing QR cleanly from mobile Safari/Chrome over HTTPS or localhost.
