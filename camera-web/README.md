# OptiCrowd Scanner (`camera-web/`)

Mobile-first spatial registration camera PWA that turns an organizer's smartphone into a genuine **`DICT_4X4_50` ArUco** positioning camera for OptiCrowd.

- **Real Computer Vision:** Uses our verified pure-TypeScript `ArucoDetector4x4_50` (running in a dedicated Web Worker with reusable buffers — zero 10 MB WASM download, zero simulated detections in Live mode).
- **Verified Official Dictionary:** All 50 canonical `DICT_4X4_50` bitmasks (`0–3` anchors, `4–49` attendees) were extracted directly from **OpenCV 5.1** and verified **200/200** round-trip decodes across `0° / 90° / 180° / 270°`.
- **Privacy First:** 100% local image processing. Raw frames, audience photos, and video recordings **never** leave the phone. Only compact `CameraObservationBatch` geometry JSON is transmitted.

## Quick Start (Local)

```powershell
# 1. Start local reference sync server (prints private organiser token)
node sync-server/server.mjs --port 8787

# 2. Install & start camera-web
cd camera-web
npm install
npm run dev -- --port 5176
```

- **Option A (recommended):** In `controller-web` (`Live` mode), click **Connect Scanner** and scan the single-use pairing QR code (no permanent credentials or AWS keys are embedded).
- **Option B (direct):** Open `http://localhost:5176`, enter the sync server URL, `evt_winter_hacks_2027`, and your private organiser token.

## HTTPS Physical-Phone Testing (iPhone Safari & Android Chrome)

Browsers require **HTTPS** for `getUserMedia` on non-localhost addresses:
- Start `node sync-server/server.mjs --host 0.0.0.0 --port 8787` on a trusted LAN.
- Serve `camera-web` and `design` behind an HTTPS tunnel (e.g. `mkcert` local TLS or `cloudflared tunnel` / Amplify Hosting).
- Open `design/` with `?mode=live&code=2027` on 4 phones and tap **Show Marker #ID for Scanner**.

## Calibration Modes

- **Quick Scan:** Uses camera observer-view coordinates directly (`view-normalized` `[0..1]`) — ideal for the 4-phone hackathon demo with zero physical anchor markers required.
- **Anchored Scan:** Place printed/fixed `DICT_4X4_50` markers `#0` (TL), `#1` (TR), `#2` (BR), `#3` (BL) around the display plane. Computes a projective 4-point homography and warns if camera shifts > `2.5%` of frame.

## Measured Synthetic OpenCV Benchmark (NOT physical camera proof)

Tested against 14 independent OpenCV 5.1-generated test scenes via `ArucoDetector4x4_50`:
- All 46 attendee IDs (`4..49`): **46/46** (`maxErrUV: 0.0007`)
- 4 irregular phones (`1280×720`): **4/4** (`maxErrUV: 0.0008`, optimal slot margin `0.422`)
- Perspective distortion (4 phones): **4/4** (`maxErrUV: 0.0010`)
- Gaussian blur (`7×7`, σ=1.8): **4/4** (`maxErrUV: 0.0012`, zero false positives)
- Rotations (`0°, 90°, 180°, 270°, 35°`): **5/5** (`maxErrUV: 0.0014–0.0022`)
- Low light: **1/1** · Very low contrast noise: **0/0 rejected** · Duplicate ID `9`: **2/2 detected for rejection**
- Small distant markers (`48px` in `720p`): **4/4** (`maxErrUV: 0.0008`)
- Processing latency: `~13–39 ms` (`512×512`–`640×480`), `~75–181 ms` (`1280×720`) in Node.

## Physical-Device Checklist (Pending Hardware Test)

- [ ] Rear camera autofocus/exposure stability on **iPhone Safari** & **Android Chrome**
- [ ] Real glare/reflection handling on bright OLED phone screens in a dark room
- [ ] Verify camera indicator turns off immediately after **Approve Map** / **Exit**
- [ ] Measure real end-to-end scan-to-light-show latency and FPS on mid-range Android phone
- [ ] Confirm Wake Lock works during marker display and releases on exit

## AWS Backend Integration Notes

Camera endpoints (`camera-sessions`, `pair`, `close`, `markers`, `maps/observations`, `maps/draft`, `maps/approve`, `maps/active`) are live in `sync-server/server.mjs` and ready to migrate onto DynamoDB (`PK: EVENT#<id>`, `SK: CAM_SESSION#<sid> | MARKER#<000> | MAP_DRAFT#<v> | MAP#<v>`) after finalizing scanner contracts with the AWS owner. **No AWS resources were deployed here.**
