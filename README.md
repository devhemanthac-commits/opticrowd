<div align="center">

# 🎛️ OptiCrowd — Organiser, Optical Scanner & AWS Backend (`organiser` branch)

**Complete Organizer Web Console, Native Organizer Android App, ArUco Camera Scanner, AWS Serverless Infrastructure, and Local Venue Sync Server.**

<a href="https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-Organizer-release.apk">
  <img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F_Download_Organizer_APK-OptiCrowd_Organizer-EA580C?style=for-the-badge&logo=android&logoColor=white" alt="Download Organizer APK" />
</a>

<br /><br />

[**🏠 Project Overview (`main`)**](https://github.com/devhemanthac-commits/opticrowd/tree/main) &nbsp;·&nbsp;
[**📱 Attendee Code (`user`)**](https://github.com/devhemanthac-commits/opticrowd/tree/user) &nbsp;·&nbsp;
[**⬇️ Latest Releases**](https://github.com/devhemanthac-commits/opticrowd/releases/latest)

</div>

---

## 📂 Folder Structure

```text
opticrowd/ (organiser)
├── controller-web/                 # React 19 + Vite Organizer Web Console
│   ├── src/
│   │   ├── components/LivePanel.tsx        # Real-time Cognito Auth, Events, Live Moving Mini-Map & Controls
│   │   ├── components/Layout.tsx           # Console workspace shell & navigation
│   │   ├── config/cognitoAuth.ts           # Organizer Cognito client wrapper (localStorage + password reset)
│   │   ├── config/awsClient.ts             # AWS API Gateway & WebSocket configuration
│   │   ├── context/ControllerContext.tsx   # Studio state & 13-preset engine integration
│   │   └── views/                          # StageView, CrowdView, LooksView, EventView
│   └── package.json
│
├── OptiCrowdMobile/                # Native Android Kotlin + Jetpack Compose Project (Organizer & Scanner)
│   ├── app/build.gradle.kts                # Product flavors: organizer (com.opticrowd.organizer), scanner, attendee
│   └── app/src/main/java/com/opticrowd/mobile/
│       ├── ui/screens/OrganizerAwsApp.kt   # Mobile Organizer Console (Events, Stage Map, Manual Move, Show Playback)
│       ├── ui/screens/ScannerScreen.kt     # CameraX ArUco DICT_4X4_50 live detector & homography uploader
│       ├── ui/components/CognitoAuthPanel.kt # Sign In / Sign Up / Email Code Verify / Forgot Password UI
│       ├── core/sync/AwsLiveClient.kt      # Cognito Auth + AWS Event, Map, Camera Session & Show APIs
│       ├── core/spatial/                   # Native ArUcoDetector4x4_50, MarkerPoolAllocator, TrackingGuard
│       └── core/renderer/PresetRenderer.kt # Parity 13-preset lighting renderer
│
├── camera-web/                     # Web-Based Optical ArUco Crowd Scanner (Vite + React + WebWorker)
│   └── src/
│       ├── App.tsx                         # Camera capture / fallback clip upload & homography visualization
│       ├── workers/scanner.worker.ts       # Offscreen DICT_4X4_50 decoding & multi-frame stabilization
│       └── lib/                            # overlayTransform, scanClip, scannerApi
│
├── backend-handoff/                # AWS Serverless CloudFormation Stack & Lambda Functions (ap-southeast-2)
│   ├── infrastructure/template-awscli.yaml # Cognito UserPool, MobileClient, AttendeeClient, HTTP+WS API, DynamoDB
│   ├── deploy-awscli.ps1                   # Automated esbuild bundle + S3 deploy + CloudFormation deploy script
│   └── backend/
│       ├── src/http.ts                     # HTTP API handler (events, /me, join, /pose, observations, maps, control)
│       ├── src/postConfirm.ts              # Cognito PostConfirmation trigger (assigns organizer vs participant group)
│       ├── src/store.ts                    # DynamoDB single-table persistence + ownerSub multi-tenancy
│       ├── src/auth.ts                     # JWT claim verification & Cognito group authorization
│       ├── src/ws.ts                       # WebSocket ping/heartbeat Lambda
│       └── tests/                          # Vitest handler tests & AWS DynamoDB sync contract tests
│
├── sync-server/                    # Zero-Dependency Offline Local Wi-Fi Venue Server
│   ├── server.mjs                          # In-memory 4-slot HTTP contract server (events, join, /pose, control)
│   ├── venue.mjs                           # Automated 7-day self-signed LAN TLS certificate & QR host launcher
│   └── tests/                              # End-to-end 4-device & optical scanner tests
│
├── Core/                           # Shared Headless TypeScript Engine (Renderer, Auth, Protocol, Spatial Math)
│   ├── src/
│   │   ├── auth/cognitoClient.ts           # Cognito USER_PASSWORD_AUTH, SignUp, Confirm, ForgotPassword helper
│   │   ├── config/awsConfig.ts             # Deployed opticrowd-dev resource IDs & endpoints
│   │   ├── renderer/presets.ts             # 13 deterministic crowd lighting presets (<= 2.5Hz safety cap)
│   │   ├── protocol/sync.ts                # Asymmetric RTT outlier-filtered NTP clock sync & Epoch guard
│   │   ├── spatial/                        # ArUco dictionary, detector, homography & optical stabilizer
│   │   ├── ai/validator.ts                 # Safety-bounded AI show draft validation
│   │   └── engine/coreEngine.ts            # State machine coordinator
│   └── tests/                              # 30 Node unit tests across 9 suites
│
├── assumed-sensor-fixtures.json            # Canonical 4-phone 2x2 geometry & ArUco test fixtures
├── camera-observation-samples.json         # Sample optical observation batches
├── Start-OptiCrowd.cmd                     # One-click local Wi-Fi venue host launcher (Windows)
└── amplify.yml                             # AWS Amplify frontend build specification
```

---

## ⚙️ How the Organiser Systems Work

### 1. Real Cognito Organizer Auth & Multi-Tenant Event Control
- Organizers create real accounts directly from either **`controller-web/`** or **`OptiCrowd Organizer` Android APK** using email + display name + password + **6-digit email verification** (and self-service Forgot Password recovery).
- Cognito uses the `MobileClient` (`67gr8tlfq8cf2cc3et1ffkkvsj`). On confirmation, [`backend-handoff/backend/src/postConfirm.ts`](./backend-handoff/backend/src/postConfirm.ts) automatically assigns the user to the **`organizer`** Cognito group (distinct from attendee signups on `AttendeeClient`, which receive `participant` only).
- `GET /events` and all event mutation routes enforce `ownerSub` multi-tenancy so each organizer manages their own AWS events cleanly.

### 2. Live Interactive Stage Mini-Map (`controller-web/` & `OrganizerAwsApp.kt`)
- Displays every connected device across slots `TL`, `TR`, `BL`, `BR` using live normalized stage coordinates `(u, v) ∈ [0, 1]²`.
- **Real-Time Tracking & Color Updates:** As attendee phones step across the venue and stream `/pose`, mini-map nodes move smoothly in real time, show participant `displayName` + live preset color, and highlight stale movement badges (`positionStale`) automatically.
- **Instant Manual Calibration:** Tapping/clicking a node and touching any stage point calls `POST /events/{id}/maps/approve` to lock updated `(u, v)` positions immediately on AWS without interrupting show timing.

### 3. Optical ArUco Registration (`OptiCrowdMobile` Scanner & `camera-web/`)
- Generate a single-use pairing code in the Organizer UI (`POST /events/{id}/camera-sessions`).
- Scan it with either the built-in **CameraX Scanner** inside **OptiCrowd Organizer** or **`camera-web/`**.
- `DICT_4X4_50` corner markers + attendee screen markers are stabilized across frames via 4-anchor homography — zero video or images ever leave the camera device.

### 4. Authoritative Show Lifecycle (`Prepare → Start / Commit → Renew → Stop`)
1. Pick one of 13 deterministic shaders (e.g., `STAGE_ZONES`, `WAVE`, `AURORA_CURTAIN`, `WARM_TWINKLE`) and color palette.
2. **Prepare Show** (`POST /control/prepare`) bumps `showVersion` and delivers the compact manifest while holding screens safe.
3. **Start Show** (`POST /control/commit`) sets a monotonic `authorityEpoch`, `startAtMs` countdown target, and a max **30-second lease**.
4. Clients renew leases automatically until **Stop All** (`POST /control/stop`) or lease expiration drops all screens cleanly to `#09132B` standby.

---

## 🛠️ Local Development, Testing & Deployment

Requires **Node >= 22.18 (Node 24 recommended)**.

### Run Organizer Web Console & Camera Scanner

```bash
# 1. Start Organizer Console (http://localhost:5175)
cd controller-web
npm ci
npm run dev

# 2. (Optional) Start Web Optical Scanner (http://localhost:5176)
cd ../camera-web
npm ci
npm run dev
```

### Run Local Offline Wi-Fi Mode (No Cloud Needed)

```bash
# Serves organizer UI on https/http localhost and generates Phone LAN QR codes
node sync-server/venue.mjs
```

### Build Organizer & Scanner Android APKs

```bash
cd OptiCrowdMobile
# Create local.properties pointing to your Android SDK: sdk.dir=C:\\Users\\...\\Android\\Sdk
./gradlew :app:assembleOrganizerDebug :app:assembleOrganizerRelease :app:assembleScannerRelease
```

### Run All Tests (`Core`, `Backend`, `Sync Server`, `Web Builds`)

```bash
# Core engine (30 tests, 9 suites)
cd Core && npm test

# Local sync server (5 tests)
cd ../sync-server && node --test tests/sync.test.mjs

# AWS backend typecheck + Vitest (4) + DynamoDB integration contract (4)
cd ../backend-handoff/backend && npm ci && npm run typecheck && npm run test:all

# Web production builds
cd ../../controller-web && npm run build
cd ../camera-web && npm ci && npm run build
```

### Deploy AWS Stack (`opticrowd-dev`)

```powershell
# Bundled via esbuild + uploaded & deployed with AWS CLI + CloudFormation
cd backend-handoff
./deploy-awscli.ps1
```

---

## 🔗 Quick Navigation

- **Need attendee code?** Open the [**`user` branch**](https://github.com/devhemanthac-commits/opticrowd/tree/user)
- **Want overall architecture & specs?** Open the [**`main` branch**](https://github.com/devhemanthac-commits/opticrowd/tree/main)
- **Just want to test the Organizer phone app?** [**Download `OptiCrowd-Organizer-release.apk`**](https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-Organizer-release.apk)
