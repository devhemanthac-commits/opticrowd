<div align="center">

# ✨ OptiCrowd

**Turn any crowd's smartphones into a synchronized spatial light canvas — zero LED wristbands, zero GPS drift, zero hardware lock-in.**

[![License: MIT](https://img.shields.io/badge/License-MIT-0F172A?style=for-the-badge)](./LICENSE)
[![Latest Release](https://img.shields.io/github/v/release/devhemanthac-commits/opticrowd?style=for-the-badge&color=2563EB&label=Release)](https://github.com/devhemanthac-commits/opticrowd/releases/latest)
[![AWS Serverless](https://img.shields.io/badge/AWS-Cognito%20%7C%20Lambda%20%7C%20DynamoDB-FF9900?style=for-the-badge&logo=amazonaws&logoColor=white)](https://github.com/devhemanthac-commits/opticrowd/tree/organiser/backend-handoff)
[![Kotlin + React](https://img.shields.io/badge/Android%20%2B%20Web-Kotlin%20Compose%20%7C%20React%2019-10B981?style=for-the-badge)](https://github.com/devhemanthac-commits/opticrowd/tree/user)

<br />

<a href="https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-User-release.apk">
  <img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F_Download_User_APK-Android_Attendee-2563EB?style=for-the-badge&logo=android&logoColor=white" alt="Download User APK" />
</a>
&nbsp;&nbsp;
<a href="https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-Organizer-release.apk">
  <img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F_Download_Organizer_APK-Android_Controller_%26_Scanner-EA580C?style=for-the-badge&logo=android&logoColor=white" alt="Download Organizer APK" />
</a>

<br /><br />

[**User Branch (`user`)**](https://github.com/devhemanthac-commits/opticrowd/tree/user) &nbsp;·&nbsp;
[**Organiser Branch (`organiser`)**](https://github.com/devhemanthac-commits/opticrowd/tree/organiser) &nbsp;·&nbsp;
[**All Releases**](https://github.com/devhemanthac-commits/opticrowd/releases) &nbsp;·&nbsp;
[**Architecture Docs**](./docs/OPTICROWD_MAIN.md) &nbsp;·&nbsp;
[**Contributing**](./CONTRIBUTING.md)

</div>

---

## 💡 What Is OptiCrowd & Our Idea

Stadiums, concerts, and festivals spend **$100,000+** per event on single-use RF/IR LED wristbands that generate massive battery and plastic e-waste. Attempts to replace them with smartphones usually fail:

- **GPS fails indoors** and drifts **5–10 meters** outdoors — far too coarse to render crisp spatial waves or crowd animations.
- **Per-frame video streaming saturates venue Wi-Fi/cellular** the moment hundreds of devices connect simultaneously.

**OptiCrowd solves both cleanly with zero custom hardware:**

1. **Compact Show Manifests (< 2 KB) + Deterministic Rendering:** Instead of streaming pixels over the network, phones receive one tiny timeline manifest (`effect`, `palette`, `startAtMs`, `authorityEpoch`, `durationMs`) and compute exact colors locally at 60 fps as a pure function of calibrated `(u, v)` stage position and synchronized server time.
2. **Optical ArUco Spatial Registration:** Joined attendee devices render a unique high-contrast `DICT_4X4_50` marker. An organizer's phone (or web camera scanner) sweeps the crowd once, maps devices onto normalized `(u, v) ∈ [0, 1]²` space via 4-anchor homography, and locks an immutable `mapVersion`.
3. **Live IMU Step Tracking & Real-Time Organizer Mini-Map:** As attendees physically walk across a venue, on-device step/IMU detection updates their `(u, v)` coordinate and local zone color smoothly while streaming lightweight `/pose` telemetry so the organizer's live stage mini-map reflects every moving dot in real time.
4. **Millisecond Clock Sync & Fail-Closed Safety:** Asymmetric RTT outlier rejection calibrates clock offset accurately; monotonic `authorityEpoch` guarantees `STOP` always wins; **Exit Show** immediately drops the display to neutral standby (`#09132B`); and all effects cap transitions strictly at **≤ 2.5 Hz** (zero strobes).
5. **Production Real Accounts & Multi-Tenant Cloud:** Amazon Cognito powers real email sign-up, 6-digit email verification, sign-in, and password reset across separate **`AttendeeClient`** (`participant` group) and **`MobileClient`** (`organizer` group) boundaries on AWS (`ap-southeast-2`), plus zero-cloud **Local Wi-Fi TLS mode** when cell networks are unavailable.

---

## 📦 One-Click App Downloads (GitHub Releases)

Every release ships signed APKs ready for one-click direct download — no build tools required to test:

| App | Package ID | Who It Is For | Direct 1-Click Download |
|---|---|---|---|
| **OptiCrowd (User App)** | `com.opticrowd.mobile` | Concert / fest attendees — real Cognito sign-up/login, saved events, QR/code join, ArUco marker, live step tracking, 60fps light show | [⬇️ **Download OptiCrowd-User-release.apk**](https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-User-release.apk) |
| **OptiCrowd Organizer** | `com.opticrowd.organizer` | Event hosts & stage operators — Cognito organizer login, create/load AWS events, live moving mini-map, touch/tap manual position adjustments, built-in CameraX ArUco scanner, Prepare / Start / Stop show controls | [⬇️ **Download OptiCrowd-Organizer-release.apk**](https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-Organizer-release.apk) |

> Browse checksums and changelog on the [**GitHub Releases page**](https://github.com/devhemanthac-commits/opticrowd/releases/latest). *(If you previously installed an older APK built with another certificate, uninstall the older build first before installing the new release.)*

---

## 🌿 Repository Branches — Where Every Codebase Lives

This repository is cleanly split into **3 purpose-built branches** so contributors and builders can check out exactly what they need:

| Branch | Purpose | Contents & Key Systems | Open Branch |
|---|---|---|---|
| **`main`** *(this branch)* | **Project Hub, Architecture & Releases** | Project overview, problem/solution spec, full documentation (`docs/`), community health files, GitHub Releases download hub, automated Contributors workflow | [📂 Browse `main`](https://github.com/devhemanthac-commits/opticrowd/tree/main) |
| **`user`** | **Attendee / User Applications** | **`design/`** (React 19 + Vite Attendee Web App with real Cognito auth, `/me` profile sync & live light canvas), **`OptiCrowdMobile/`** (Android Kotlin/Compose `attendee` flavor), **`Core/`** (shared deterministic renderer, NTP sync, spatial math, Cognito client) | [📱 Go to `user` branch →](https://github.com/devhemanthac-commits/opticrowd/tree/user) |
| **`organiser`** | **Organizer Console, Scanner & Backend** | **`controller-web/`** (React 19 Organizer Console + live moving mini-map), **`camera-web/`** (WebWorker ArUco scanner), **`OptiCrowdMobile/`** (Android `organizer` & `scanner` flavors + CameraX ArUco), **`backend-handoff/`** (AWS SAM/CloudFormation + TypeScript Lambdas + DynamoDB + Cognito triggers), **`sync-server/`** (Local Wi-Fi TLS reference server), **`Core/`** | [🎛️ Go to `organiser` branch →](https://github.com/devhemanthac-commits/opticrowd/tree/organiser) |

### Clone a Specific Branch

```bash
# Work on Attendee Web + Android User App
git clone -b user https://github.com/devhemanthac-commits/opticrowd.git opticrowd-user

# Work on Organizer Console, Android Organizer App, Camera Scanner & AWS Backend
git clone -b organiser https://github.com/devhemanthac-commits/opticrowd.git opticrowd-organiser
```

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    subgraph Auth ["Amazon Cognito (ap-southeast-2)"]
        AC["AttendeeClient\n(participant group)"]
        OC["MobileClient\n(organizer group)"]
    end

    subgraph Attendee ["User Branch · user"]
        UA["Android User App\n(com.opticrowd.mobile)"]
        UW["Attendee Web App\n(design/)"]
    end

    subgraph Organiser ["Organiser Branch · organiser"]
        OA["Android Organizer App\n(com.opticrowd.organizer)"]
        OW["Organizer Web Console\n(controller-web/)"]
        CAM["Optical ArUco Scanner\n(CameraX & camera-web/)"]
        API["AWS HTTP API Gateway + Lambdas\n(backend-handoff/)"]
        DDB[("DynamoDB Single Table\n+ S3 Assets")]
        LAN["Local Wi-Fi Sync Server\n(sync-server/ Offline Mode)"]
    end

    UA & UW <--> AC
    OA & OW <--> OC
    UA & UW -- "Join / Sync / Pose (u,v)" --> API
    OA & OW -- "Events / Map Approve / Prepare / Commit / Stop" --> API
    CAM -- "ArUco Detections (4-Anchor Homography)" --> API
    API <--> DDB
    UA -. "Venue QR (Zero-Cloud TLS)" .-> LAN
    OW -. "Local Venue Show" .-> LAN
```

---

## 📂 Structure of `main`

```text
opticrowd/ (main)
├── README.md                              # Project vision, branch navigator, 1-click APK downloads & contributor wall
├── CONTRIBUTING.md                        # Branch rules, verification checks & contributor guide
├── SECURITY.md                            # Privacy guarantees, Cognito isolation & responsible disclosure
├── LICENSE                                # MIT License
├── docs/                                  # Complete engineering, hardware & protocol documentation
│   ├── 01-problem-statement.md            # Cost & accuracy motivation vs wristbands and GPS
│   ├── 02-mobile-ui-analysis.md           # Attendee mobile UX & accessibility requirements
│   ├── 03-main-controller-handoff.md      # Organizer console & Core show engine specification
│   ├── 04-camera-to-db-spec.md            # Optical ArUco registration & DynamoDB observation schema
│   ├── 05-positioning-accuracy-stack.md   # Multi-layer positioning accuracy stack (Optical + IMU + ARCore)
│   ├── 06-sensor-errors-and-data-research.md
│   ├── 07-mass-crowd-transport-and-failure-analysis.md
│   ├── AWS_BACKEND_HANDOFF.md             # AWS CloudFormation, Lambda, Cognito & DynamoDB blueprint
│   ├── OPTICROWD_MAIN.md                  # End-to-end architecture reference
│   └── SHOW-QUICKSTART.md                 # Step-by-step live show & local Wi-Fi runbook
└── .github/
    ├── workflows/update-contributors.yml  # Auto-updates 1x1 circular avatars on merged PRs across all branches
    ├── scripts/update_contributors.py     # Multi-branch contributor collector & circular avatar renderer
    ├── contributors/                      # Anti-aliased 1:1 circular PNG profile avatars
    ├── ISSUE_TEMPLATE/                    # Bug report & feature request templates
    └── PULL_REQUEST_TEMPLATE.md           # PR verification & safety checklist
```

---

## ⭐ Star History

<a href="https://star-history.com/#devhemanthac-commits/opticrowd&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=devhemanthac-commits/opticrowd&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=devhemanthac-commits/opticrowd&type=Date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=devhemanthac-commits/opticrowd&type=Date" />
  </picture>
</a>

---

## 🤝 Contributors

Contributors who merge Pull Requests into **`main`**, **`organiser`**, or **`user`** automatically appear below with their clickable **1×1 circular GitHub avatar**:

<!-- CONTRIBUTORS:START -->
<p align="left">
  <a href="https://github.com/devhemanthac-commits" title="@devhemanthac-commits"><img src=".github/contributors/devhemanthac-commits.png" width="56" height="56" alt="@devhemanthac-commits" /></a>
</p>
<!-- CONTRIBUTORS:END -->

---

<div align="center">
Built with precision by <strong>Hemanth Kumar M (<a href="https://github.com/devhemanthac-commits">@devhemanthac-commits</a>)</strong> · Released under the <a href="./LICENSE">MIT License</a>.
</div>
