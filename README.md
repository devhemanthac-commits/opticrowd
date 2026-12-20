<div align="center">

<img src="./.github/assets/opticrowd-banner.svg" alt="OptiCrowd attendee platform banner: Join the show. Become a pixel." width="960" />

# 📱 OptiCrowd · Attendee

Join by QR code or event code, show your marker for spatial mapping, and play lighting cues in sync on the web or on Android.

[Web app](./design/) · [Android app](./OptiCrowdMobile/) · [Shared rendering engine](./Core/)

[![PR checks](https://github.com/devhemanthac-commits/opticrowd/actions/workflows/quality.yml/badge.svg?branch=user&event=push)](https://github.com/devhemanthac-commits/opticrowd/actions/workflows/quality.yml?query=branch%3Auser)

[![Team ACE](https://img.shields.io/badge/Team_ACE-EVNFTB-7C3AED?style=for-the-badge)](#%EF%B8%8F-team-ace-evnftb)
[![Android Compose](https://img.shields.io/badge/Android-Kotlin_%2B_Jetpack_Compose-10B981?style=for-the-badge&logo=android&logoColor=white)](./OptiCrowdMobile)

<a href="https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-User-release.apk">
  <img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F_Download_User_APK-OptiCrowd_App-2563EB?style=for-the-badge&logo=android&logoColor=white" alt="Download User APK" />
</a>

<br /><br />

[**🏠 Product Overview (`main`)**](https://github.com/devhemanthac-commits/opticrowd/tree/main) &nbsp;·&nbsp;
[**🎛️ Organiser & Cloud (`organiser`)**](https://github.com/devhemanthac-commits/opticrowd/tree/organiser) &nbsp;·&nbsp;
[**⬇️ Latest Releases**](https://github.com/devhemanthac-commits/opticrowd/releases/latest)

</div>

---

## 📂 Folder Structure

```text
opticrowd/ (user)
├── design/                         # Attendee Web App (React 19 + Vite + Tailwind v4)
│   ├── src/
│   │   ├── screens/
│   │   │   ├── AuthFlow.tsx                # Real Cognito Sign In, Sign Up, Email Verification & Password Recovery
│   │   │   ├── LiveAttendeeView.tsx        # Event Join, /me Sync, Live Step Tracking, ArUco Beacon & Show Canvas
│   │   │   ├── LightShowScreen.tsx         # Interactive Light Show Studio & Real-Time Effect Previews
│   │   │   └── ProfileScreen.tsx           # Cognito User Profile, Display Name Customization & Session Control
│   │   ├── core/
│   │   │   ├── userAuth.ts                 # Attendee Cognito Auth Wrapper (localStorage Session Persistence)
│   │   │   ├── liveSyncClient.ts           # Live Event Resolve, Join, /me, Snapshot, NTP Time & /pose Client
│   │   │   ├── movementTracker.ts          # On-Device Motion/Inertial Sensor Deltas for Real-Time Tracking
│   │   │   └── bridge.ts                   # Direct Integration Binding with Core Rendering Engine
│   │   ├── context/AppContext.tsx          # Authenticated Attendee State & Saved Events
│   │   └── components/ui/                  # Reusable Attendee UI Components & Primitives
│   └── package.json
│
├── OptiCrowdMobile/                # Native Android App (Kotlin + Jetpack Compose + Material 3)
│   ├── app/build.gradle.kts                # attendee Flavor -> applicationId com.opticrowd.mobile
│   └── app/src/
│       ├── main/java/com/opticrowd/mobile/
│       │   ├── MainActivity.kt             # Edge-to-Edge Compose Host & Theme Switching
│       │   ├── ui/screens/LiveAwsApp.kt    # Join / Show / Scanner / Settings Tabs, ArUco Grid & Show Canvas
│       │   ├── ui/components/CognitoAuthPanel.kt # Sign In / Sign Up / Verify / Forgot Password UI
│       │   ├── core/sync/AwsLiveClient.kt  # Cognito Auth & AWS Event, /me, /pose & Clock Sync Client
│       │   ├── core/sync/VenueConnection.kt # Offline Local Wi-Fi Venue QR TLS Pairing & Transport
│       │   ├── core/hardware/
│       │   │   ├── ImuMotionMonitor.kt     # On-Device Accelerometer/Step Tracker Updating Color & /pose Live
│       │   │   └── ArCoreTracker.kt        # Camera Permission & 6DoF ARCore Capability Detection
│       │   ├── core/renderer/PresetRenderer.kt # 60 fps Native 13-Preset Lighting Engine
│       │   ├── core/protocol/ClockSync.kt  # Asymmetric RTT Outlier-Filtered Time Sync
│       │   └── core/spatial/               # DICT_4X4_50 ArUco Grid & Coordinate Frame Guards
│       └── test/java/com/opticrowd/mobile/ # Unit Tests (Renderer Golden Vectors, Spatial Tracking, Protocol)
│
├── Core/                           # Shared Headless TypeScript Engine
│   ├── README.md
│   └── src/                                # Determinstic Shaders, Clock Sync, Spatial Math & Cognito Auth
│
└── assumed-sensor-fixtures.json            # Canonical 4-Phone Coordinate Geometry Test Vectors
```

---

## ⚙️ Attendee Architecture & Key Systems

### 1. Real Amazon Cognito Attendee Accounts (`AttendeeClient`)
- Powered directly by Amazon Cognito (`ap-southeast-2`, client `1t57ovim6vcc3rlnpmob588q16`) across both **`design/`** and **`OptiCrowdMobile/`**.
- **Account Capabilities:** Sign Up with verified email + Display Name + 6-digit email verification code (`participant` group), persistent Sign In + token auto-refresh, Display Name updates (`PUT /me`), Password Reset recovery, and **1-tap Saved Events Rejoin** (`GET /me`).
- **Walk-In Guest Entry:** Event QR scan and join-code entry work effortlessly both for walk-in guests and offline **Local Venue Wi-Fi TLS** shows.

### 2. Zero-GPS Optical Registration & Real-Time Step Tracking
1. **Event Join:** Scan any organizer event QR or type an event code to claim an atomic slot (`TL`, `TR`, `BL`, `BR`) with a unique `DICT_4X4_50` marker ID.
2. **Optical ArUco Beacon (`SHOW` Tab):** Renders a sharp black-and-white 6×6 ArUco grid while keeping the screen illuminated so organizer optical scanners register spatial coordinates in under a second.
3. **Live Movement & Color Adaptation:** `ImuMotionMonitor` (Android) / `movementTracker` (Web) detect steps locally, update `(u, v)` stage coordinates, refresh your phone's local zone preview color immediately, and stream `/pose` updates so the organizer mini-map tracks crowd motion in real time.

### 3. Synchronized 60 fps Playback & Hardware Safety
- **Deterministic Local Rendering:** Evaluates synchronized shaders locally from compact `< 2 KB` manifests via `PresetRenderer.kt` / `Core/src/renderer/presets.ts`.
- **Fail-Closed Cutoffs:** Always-visible **Exit Show** button, **≤ 2.5 Hz** maximum transition frequency (zero strobes), Reduced Motion mode, and automatic neutral standby (`#09132B`) on `STOP`, app pause, or lease timeout.

---

## 🛠️ Local Development, Tests & APK Build

Requires **Node >= 22.18 (Node 24 recommended)** and **Android SDK 36 + JDK 17** for mobile builds.

### Attendee Web App (`design/`)

```bash
cd design
npm ci
npm run dev -- --port 5174
# Production build:
npm run build
```

### Attendee Android App (`OptiCrowdMobile/`)

```bash
cd OptiCrowdMobile
# Configure local.properties: sdk.dir=C:\\Users\\...\\Android\\Sdk
./gradlew :app:testAttendeeDebugUnitTest :app:assembleAttendeeDebug :app:assembleAttendeeRelease
```

### Shared Core Engine (`Core/`)

```bash
cd Core && npm test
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

- **Need Organizer Console, Scanner & AWS Backend code?** Browse the [**`organiser` branch**](https://github.com/devhemanthac-commits/opticrowd/tree/organiser)
- **Explore overview & technical docs:** Browse the [**`main` branch**](https://github.com/devhemanthac-commits/opticrowd/tree/main)
- **Install Attendee App directly:** [**Download `OptiCrowd-User-release.apk`**](https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-User-release.apk)
