<div align="center">

# 📱 OptiCrowd — Attendee Web & Android User App (`user` branch)

**Participant-side applications: Native Android Kotlin/Compose App, Attendee React Web App, Live Step & ArUco Positioning, and Shared Lighting Core.**

<a href="https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-User-release.apk">
  <img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F_Download_User_APK-OptiCrowd_App-2563EB?style=for-the-badge&logo=android&logoColor=white" alt="Download User APK" />
</a>

<br /><br />

[**🏠 Project Overview (`main`)**](https://github.com/devhemanthac-commits/opticrowd/tree/main) &nbsp;·&nbsp;
[**🎛️ Organiser & Backend Code (`organiser`)**](https://github.com/devhemanthac-commits/opticrowd/tree/organiser) &nbsp;·&nbsp;
[**⬇️ Latest Releases**](https://github.com/devhemanthac-commits/opticrowd/releases/latest)

</div>

---

## 📂 Folder Structure

```text
opticrowd/ (user)
├── design/                         # Attendee Web App (React 19 + Vite + Tailwind v4)
│   ├── src/
│   │   ├── screens/
│   │   │   ├── AuthFlow.tsx                # Real Cognito Sign In, Sign Up, Email Code Verify & Forgot Password
│   │   │   ├── LiveAttendeeView.tsx        # Live 4-slot join, /me sync, step tracking, ArUco beacon & show playback
│   │   │   ├── LightShowScreen.tsx         # Interactive companion Light Show studio & previews
│   │   │   └── ProfileScreen.tsx           # Cognito user profile, display name edit & sign out
│   │   ├── core/
│   │   │   ├── userAuth.ts                 # Attendee Cognito client instance (localStorage persisted)
│   │   │   ├── liveSyncClient.ts           # Live event resolve, join, /me, snapshot, /time & /pose API client
│   │   │   ├── movementTracker.ts          # Browser accelerometer/motion listener for real-time position deltas
│   │   │   └── bridge.ts                   # Direct adapter binding to Core engine
│   │   ├── context/AppContext.tsx          # Authenticated session, saved events & app state
│   │   └── components/ui/                  # Reusable attendee UI components
│   └── package.json
│
├── OptiCrowdMobile/                # Native Android App (Kotlin + Jetpack Compose + Material 3)
│   ├── app/build.gradle.kts                # attendee flavor -> applicationId com.opticrowd.mobile
│   └── app/src/
│       ├── main/java/com/opticrowd/mobile/
│       │   ├── MainActivity.kt             # Edge-to-edge Compose host & theme state
│       │   ├── ui/screens/LiveAwsApp.kt    # Join / Show / Scanner / Settings tabs, ArUco canvas & fullscreen light show
│       │   ├── ui/components/CognitoAuthPanel.kt # Reusable Cognito Sign In / Sign Up / Verify / Reset UI
│       │   ├── core/sync/AwsLiveClient.kt  # Cognito auth + AWS HTTP API client (/me, join, /pose, clock sync)
│       │   ├── core/sync/VenueConnection.kt # Offline Local Wi-Fi Venue QR TLS trust & HTTP client
│       │   ├── core/hardware/
│       │   │   ├── ImuMotionMonitor.kt     # Accelerometer/step detector updating local zone color & /pose live
│       │   │   └── ArCoreTracker.kt        # Honest 6DoF ARCore capability & camera permission gate
│       │   ├── core/renderer/PresetRenderer.kt # 60fps native 13-preset lighting shader engine
│       │   ├── core/protocol/ClockSync.kt  # Asymmetric RTT-filtered server time offset estimation
│       │   └── core/spatial/               # DICT_4X4_50 ArUco rendering & coordinate frame guards
│       └── test/java/com/opticrowd/mobile/ # 34 JUnit tests (Renderer golden vectors, Spatial tracking, Protocol)
│
├── Core/                           # Shared Headless TypeScript Engine
│   ├── src/
│   │   ├── auth/cognitoClient.ts           # Lightweight Cognito Auth client (JWT decode + session refresh)
│   │   ├── config/awsConfig.ts             # Public AWS endpoints & AttendeeClient ID
│   │   ├── renderer/presets.ts             # Deterministic 13-preset lighting evaluations
│   │   ├── protocol/sync.ts                # Clock sync, authority epoch guard & wire codec
│   │   └── spatial/                        # Handedness transforms, ArUco bitmasks & hysteresis
│   └── tests/                              # 30 Node unit tests
│
└── assumed-sensor-fixtures.json            # Canonical 4-phone test coordinates for Core tests
```

---

## ⚙️ How the Attendee Systems Work

### 1. Real Cognito Attendee Accounts (`AttendeeClient`)
- Both **`design/`** (`userCognitoAuth`) and **`OptiCrowdMobile/`** (`AwsConfig.ATTENDEE_CLIENT_ID = 1t57ovim6vcc3rlnpmob588q16`) connect directly to Amazon Cognito (`ap-southeast-2`).
- Attendees can:
  - **Create an account** (`Sign Up`) with display name, email, and strong password
  - **Verify email** with a real 6-digit Cognito verification code (auto-assigned to the `participant` group)
  - **Sign in**, stay signed in via token refresh, **edit Display Name** (`PUT /me`), and **view/rejoin Saved Events** (`GET /me`)
  - **Reset forgotten passwords** via email recovery code
- **Quick Guest Join Remains Supported:** Scanning an organizer's QR code or entering an event join code without an account works seamlessly for walk-in stadium/concert guests (and Venue Wi-Fi offline shows).

### 2. Zero-GPS Optical + Step Positioning
1. **Event Join (`JOIN` tab / Live Web View):** Scans an event QR (AWS or LAN TLS) or joins by short event code. Claims a slot (`TL`, `TR`, `BL`, `BR`) with unique `DICT_4X4_50` marker ID.
2. **ArUco Registration Beacon (`SHOW` tab):** Displays a crisp black-and-white 6×6 `DICT_4X4_50` grid and keeps the screen awake (`FLAG_KEEP_SCREEN_ON`) until optically scanned by the organizer.
3. **Real-Time Movement & Color Adaptation:** Once joined, `ImuMotionMonitor` (Android) / `movementTracker` (Web) tracks physical steps using on-device inertial sensors. Every step updates `(u, v)`, refreshes the local zone color preview instantaneously, and posts throttled monotonic updates to `POST /events/{id}/pose` so the organizer's live mini-map mirrors the attendee's movement and color continuously.

### 3. Synchronized Rendering & Safety Guarantees
- **Manifest-Driven 60 fps Canvas:** Once prepared and committed, phones evaluate `PresetRenderer.kt` / `Core/src/renderer/presets.ts` using synchronized server time (`ClockSync`).
- **Always-On Exit & Safety Cutoffs:** Pressing **Exit Show** (`STOP`, lease expiration, or backgrounding the app) immediately clears playback and holds neutral dark slate (`#09132B`). No strobing is permitted; max transition rate is capped at **≤ 2.5 Hz**.

---

## 🛠️ Local Development, Testing & APK Build

Requires **Node >= 22.18 (Node 24 recommended)** and **Android SDK 36 + JDK 17** for mobile builds.

### Run Attendee Web App (`design/`)

```bash
cd design
npm ci
npm run dev -- --port 5174
# Production build:
npm run build
```

> Open `http://localhost:5174` (or jump straight to a live show with `http://localhost:5174/?mode=live&code=YOUR_CODE`).

### Build Attendee Android App (`OptiCrowdMobile/`)

```bash
cd OptiCrowdMobile
# Point local.properties to your Android SDK (e.g., sdk.dir=C:\\Users\\...\\Android\\Sdk)
./gradlew :app:testAttendeeDebugUnitTest :app:assembleAttendeeDebug :app:assembleAttendeeRelease
```

Signed release APK output (`OptiCrowd-User-release.apk`) is published directly on [GitHub Releases](https://github.com/devhemanthac-commits/opticrowd/releases/latest).

### Run Shared Core Engine Tests

```bash
cd Core
npm test
```

---

## 🔗 Quick Navigation

- **Want Organizer Console, Camera Scanner & AWS Backend code?** Open the [**`organiser` branch**](https://github.com/devhemanthac-commits/opticrowd/tree/organiser)
- **Want overall architecture & specs?** Open the [**`main` branch**](https://github.com/devhemanthac-commits/opticrowd/tree/main)
- **Just want to install on Android?** [**Download `OptiCrowd-User-release.apk`**](https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-User-release.apk)
