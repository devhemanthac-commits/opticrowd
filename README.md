<div align="center">

<img src="./.github/assets/opticrowd-banner.svg" alt="OptiCrowd show control banner: Map the crowd. Cue the show." width="960" />

# 🎛️ OptiCrowd · Organiser

Map the crowd with the optical scanner, cue the show from the controller, and run it with either the AWS backend or a local venue server.

[Controller](./controller-web/) · [Optical scanner](./camera-web/) · [AWS backend](./backend-handoff/) · [Local venue server](./sync-server/)

[![PR checks](https://github.com/devhemanthac-commits/opticrowd/actions/workflows/quality.yml/badge.svg?branch=organiser&event=push)](https://github.com/devhemanthac-commits/opticrowd/actions/workflows/quality.yml?query=branch%3Aorganiser)

[![Team ACE](https://img.shields.io/badge/Team_ACE-EVNFTB-7C3AED?style=for-the-badge)](#%EF%B8%8F-team-ace-evnftb)
[![AWS Serverless](https://img.shields.io/badge/AWS-Cognito%20%7C%20Lambda%20%7C%20DynamoDB-FF9900?style=for-the-badge&logo=amazonaws&logoColor=white)](./backend-handoff/README.md)

<a href="https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-Organizer-release.apk">
  <img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F_Download_Organizer_APK-OptiCrowd_Organizer-EA580C?style=for-the-badge&logo=android&logoColor=white" alt="Download Organizer APK" />
</a>

<br /><br />

[**🏠 Product Overview (`main`)**](https://github.com/devhemanthac-commits/opticrowd/tree/main) &nbsp;·&nbsp;
[**📱 Attendee Platforms (`user`)**](https://github.com/devhemanthac-commits/opticrowd/tree/user) &nbsp;·&nbsp;
[**⬇️ Latest Releases**](https://github.com/devhemanthac-commits/opticrowd/releases/latest)

</div>

---

## 📂 Folder Structure

```text
opticrowd/ (organiser)
├── controller-web/                 # React 19 + Vite Organizer Web Console
│   ├── src/
│   │   ├── components/LivePanel.tsx        # Cognito Organizer Auth, Multi-Event Hub, Live Mini-Map & Controls
│   │   ├── components/Layout.tsx           # Console workspace layout
│   │   ├── config/cognitoAuth.ts           # Persistent Cognito organizer session + forgot-password flow
│   │   ├── config/awsClient.ts             # AWS HTTP Gateway & WebSocket configuration
│   │   ├── context/ControllerContext.tsx   # Studio state & Core 13-preset engine binding
│   │   └── views/                          # StageView, CrowdView, LooksView, EventView
│   └── package.json
│
├── OptiCrowdMobile/                # Native Android Kotlin + Jetpack Compose Project (Organizer & Scanner)
│   ├── app/build.gradle.kts                # organizer (com.opticrowd.organizer), scanner, attendee flavors
│   └── app/src/main/java/com/opticrowd/mobile/
│       ├── ui/screens/OrganizerAwsApp.kt   # Mobile Organizer Console (Events, Mini-Map, Manual Move, Playback)
│       ├── ui/screens/ScannerScreen.kt     # CameraX ArUco DICT_4X4_50 live detector & homography uploader
│       ├── ui/components/CognitoAuthPanel.kt # Sign In / Sign Up / Email Verification / Password Reset UI
│       ├── core/sync/AwsLiveClient.kt      # Cognito Auth + Event, Map, Camera Session & Show Control APIs
│       ├── core/spatial/                   # Native ArucoDetector4x4_50, MarkerPoolAllocator, TrackingGuard
│       └── core/renderer/PresetRenderer.kt # Native 13-preset lighting renderer
│
├── camera-web/                     # Web Optical ArUco Crowd Scanner (Vite + React + WebWorker)
│   ├── README.md
│   └── src/
│       ├── App.tsx                         # Live camera stream / video clip analysis & homography overlay
│       ├── workers/scanner.worker.ts       # Offscreen DICT_4X4_50 decoding & multi-frame stabilization
│       └── lib/                            # overlayTransform, scanClip, scannerApi
│
├── backend-handoff/                # AWS Serverless CloudFormation Stack & Lambda Handlers (ap-southeast-2)
│   ├── README.md
│   ├── backend/deploy-awscli.ps1           # Automated esbuild bundler + S3 upload + CloudFormation deploy
│   └── backend/
│       ├── infrastructure/template-awscli.yaml # Cognito Pool, MobileClient, AttendeeClient, HTTP+WS API, DynamoDB
│       └── src/                            # http.ts, postConfirm.ts, store.ts, auth.ts, socket.ts
│
├── sync-server/                    # Zero-Dependency Offline Local Wi-Fi Venue Server
│   ├── server.mjs                          # 4-slot HTTP contract server (events, join, /pose, show control)
│   ├── venue.mjs                           # Automated 7-day LAN self-signed TLS host & QR generator
│   └── tests/                              # Multi-device sync & camera integration suites
│
├── Core/                           # Shared Headless TypeScript Engine
│   ├── README.md
│   └── src/                                # renderer, protocol, spatial math, AI draft validator, Cognito auth
│
├── assumed-sensor-fixtures.json            # Canonical 4-phone 2x2 geometry & ArUco test vectors
├── camera-observation-samples.json         # Reference camera observation batch payloads
├── Start-OptiCrowd.cmd                     # Windows one-click Local Venue Server launcher
└── amplify.yml                             # AWS Amplify frontend CI specification
```

---

## ⚙️ Organiser Systems Deep Dive

### 1. Real Cognito Organizer Auth & Multi-Tenant Events
- Organizers register, verify their email via 6-digit code, sign in, or recover passwords seamlessly across **`controller-web/`** and **`OptiCrowd Organizer`** (`com.opticrowd.organizer`).
- Cognito **`MobileClient`** (`67gr8tlfq8cf2cc3et1ffkkvsj`) triggers `CognitoPostConfirmFunction`, automatically assigning confirmed organizer accounts to the **`organizer`** Cognito group (isolated from attendee signups on `AttendeeClient`, which receive `participant`).
- `GET /events`, `POST /events`, and `PATCH /events/{id}` scope ownership by `ownerSub` so organizers manage multiple shows cleanly.

### 2. Live Interactive Stage Mini-Map (`controller-web/` & `OrganizerAwsApp.kt`)
- Visualizes every joined attendee slot (`TL`, `TR`, `BL`, `BR`) in real time using normalized stage coordinates `(u, v) ∈ [0, 1]²`.
- **Synchronized Movement & Colors:** As audience devices stream `/pose` updates while stepping across the floor, each mini-map dot tracks smoothly, updates its live zone color to match the attendee's rendered color, displays account `displayName`, and highlights movement status badges.
- **Instant Manual Calibration:** Click or tap any participant dot and touch anywhere on the stage map (`POST /events/{id}/maps/approve`) to commit exact `(u, v)` coordinates instantaneously.

### 3. Optical `DICT_4X4_50` Scanner (`OptiCrowd Organizer` CameraX & `camera-web/`)
- Generate a single-use pairing code in the console (`POST /events/{id}/camera-sessions`) and pair either the native Android CameraX scanner inside **OptiCrowd Organizer** or **`camera-web/`**.
- All marker decoding and 4-anchor projective homography run 100% locally on the scanner device—never uploading video frames or audience imagery.

### 4. Authoritative Show Lifecycle (`Prepare → Start / Commit → Renew → Stop`)
1. Choose one of 13 deterministic shaders (e.g., `STAGE_ZONES`, `WAVE`, `AURORA_CURTAIN`, `WARM_TWINKLE`) and color palette.
2. **Prepare Show** (`POST /control/prepare`) distributes a compact `< 2 KB` manifest while holding devices safe.
3. **Start Show** (`POST /control/commit`) locks a monotonic `authorityEpoch`, synchronized start countdown (`startAtMs`), and bounded **30-second lease**.
4. **Stop All** (`POST /control/stop`) or lease expiration drops all screens immediately to neutral standby (`#09132B`).

---

## 🛠️ Setup, Build & Deployment

Requires **Node >= 22.18 (Node 24 recommended)** and **Android SDK 36 + JDK 17** for APK builds.

```bash
# 1. Run Organizer Web Console (http://localhost:5175)
cd controller-web && npm ci && npm run dev

# 2. Run Web Optical Camera Scanner (http://localhost:5176)
cd ../camera-web && npm ci && npm run dev

# 3. Run Local Offline Wi-Fi Venue Server (zero cloud required)
cd .. && node sync-server/venue.mjs
```

### Verification & Builds

```bash
cd Core && npm test
cd ../sync-server && node --test tests/sync.test.mjs
cd ../backend-handoff/backend && npm ci && npm run typecheck && npm run test:all
cd ../../controller-web && npm run build
cd ../camera-web && npm run build

cd ../OptiCrowdMobile
./gradlew :app:assembleOrganizerDebug :app:assembleOrganizerRelease :app:assembleScannerRelease
```

### Deploy AWS Serverless Stack (`opticrowd-dev`)

```powershell
cd backend-handoff/backend
./deploy-awscli.ps1
```

---

## 🔍 Pull request checks

Target the branch you changed. GitHub Actions runs branch-specific checks on the proposed merge, including PRs from forks. GitHub may ask a maintainer to approve the first workflow run from a new contributor. The upstream [CodeRabbit app](https://github.com/apps/coderabbitai) is configured to review ready PRs and follow-up commits when the repository is eligible. If CodeRabbit skips an automatic review, follow the bot’s **Trigger review** prompt or use the [manual review command](https://docs.coderabbit.ai/guides/commands#manually-request-code-reviews). Its feedback is advisory. A maintainer still decides when to merge.


## 🛡️ Team ACE (`EVNFTB`)

**Team:** **Team ACE** &nbsp;|&nbsp; **Team Code:** **`EVNFTB`**

- **Hemanth Kumar M** (`@jain_billu` · [`@devhemanthac-commits`](https://github.com/devhemanthac-commits)) — Team Leader
- **Moksh R Jain** (`@thebigguy`)
- **Prajwal Varma** (`@prajwalvarma`)
- **Mir Baquri** (`@mirtaheralibaquri`)

---

## 🔗 Quick Navigation

- **Need Attendee Web & User App code?** Browse the [**`user` branch**](https://github.com/devhemanthac-commits/opticrowd/tree/user)
- **Explore overview & technical docs:** Browse the [**`main` branch**](https://github.com/devhemanthac-commits/opticrowd/tree/main)
- **Download Organizer APK:** [**`OptiCrowd-Organizer-release.apk`**](https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-Organizer-release.apk)
