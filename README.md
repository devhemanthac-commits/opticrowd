<div align="center">

# ✨ OptiCrowd

### Synchronized Spatial Crowd Lighting Platform

Turn thousands of audience smartphones into one unified, high-precision spatial canvas — powered by optical ArUco mapping, real-time inertial step tracking, deterministic 60 fps shaders, and AWS serverless infrastructure.

[![License: MIT](https://img.shields.io/badge/License-MIT-0F172A?style=for-the-badge)](./LICENSE)
[![Release v1.1.0](https://img.shields.io/github/v/release/devhemanthac-commits/opticrowd?style=for-the-badge&color=2563EB&label=Release)](https://github.com/devhemanthac-commits/opticrowd/releases/latest)
[![Team ACE](https://img.shields.io/badge/Team_ACE-EVNFTB-7C3AED?style=for-the-badge)](#%EF%B8%8F-built-by-team-ace-evnftb)
[![AWS Serverless](https://img.shields.io/badge/AWS-Cognito%20%7C%20Lambda%20%7C%20DynamoDB-FF9900?style=for-the-badge&logo=amazonaws&logoColor=white)](https://github.com/devhemanthac-commits/opticrowd/tree/organiser/backend-handoff)

<br />

<a href="https://www.producthunt.com/products/opticrowd?embed=true&amp;utm_source=badge-featured&amp;utm_medium=badge&amp;utm_campaign=badge-opticrowd" target="_blank" rel="noopener noreferrer"><img alt="OptiCrowd - Turn every smartphone into a synchronized crowd pixel. | Product Hunt" width="250" height="54" src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1373804&amp;theme=light&amp;t=1797819901998"></a>

<br />

<a href="https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-User-release.apk">
  <img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F_Download_User_APK-Android_Attendee-2563EB?style=for-the-badge&logo=android&logoColor=white" alt="Download User APK" />
</a>
&nbsp;&nbsp;
<a href="https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-Organizer-release.apk">
  <img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F_Download_Organizer_APK-Android_Controller_%26_Scanner-EA580C?style=for-the-badge&logo=android&logoColor=white" alt="Download Organizer APK" />
</a>

<br /><br />

[**📱 Attendee Code (`user`)**](https://github.com/devhemanthac-commits/opticrowd/tree/user) &nbsp;·&nbsp;
[**🎛️ Organiser & Cloud (`organiser`)**](https://github.com/devhemanthac-commits/opticrowd/tree/organiser) &nbsp;·&nbsp;
[**⬇️ Latest Releases**](https://github.com/devhemanthac-commits/opticrowd/releases/latest) &nbsp;·&nbsp;
[**📘 Technical Docs**](./docs/OPTICROWD_MAIN.md) &nbsp;·&nbsp;
[**🤝 Contributing**](./CONTRIBUTING.md)


</div>

---
Youtube video: https://youtu.be/4yxk3jGGZOI?si=kNQrZxbj7gtnau8p

## 💡 The Idea & Product Overview

Concerts, stadium openers, sports halftime shows, and large festivals spend **$100,000+ per event** on single-use RF/IR LED wristbands that drive heavy plastic and battery waste. Conventional smartphone light apps break down in real venues because GPS fails indoors and drifts **5–10 meters** outdoors, while streaming live video frames saturates cellular and Wi-Fi capacity.

**OptiCrowd** transforms every smartphone screen in a crowd into a calibrated spatial pixel — with zero external hardware:

- **Ultra-Compact Deterministic Manifests (`< 2 KB`):** Show cues dispatch compact timeline manifests once (`effect`, `palette`, `startAtMs`, `authorityEpoch`, `durationMs`). Every connected phone evaluates its exact 60 fps RGB color locally from synchronized time and spatial position.
- **Optical `DICT_4X4_50` Spatial Mapping:** Connected attendee displays render unique high-contrast ArUco markers. An organizer camera scanner sweeps the venue once, computes 4-anchor projective homography into normalized `[0..1]²` stage space, and locks a versioned `mapVersion`.
- **Live Movement Tracking & Real-Time Stage Mini-Map:** As attendees walk across the floor, on-device inertial sensors stream lightweight `/pose` coordinate updates (`u, v`), updating both their screen color zone and the organizer's live color-synced stage mini-map simultaneously.
- **Production Identity & Role Separation:** Real email-verified **Amazon Cognito** accounts cleanly separate **Attendees** (`AttendeeClient` → `participant` group with `/me` saved events & profile sync) from **Organizers** (`MobileClient` → `organizer` group with multi-tenant `ownerSub` event management and show authority).
- **Cloud-Native or Zero-Cloud Local Venue Mode:** Connects out of the box to AWS (`API Gateway` + `Lambda` + `DynamoDB` + `Cognito` in `ap-southeast-2`), or runs completely offline over trusted local Wi-Fi TLS via QR pairing.

---

## 📦 One-Click App Downloads (GitHub Releases)

Install signed release APKs on Android with a single click:

| Application | Package ID | Capabilities | Direct Download |
|---|---|---|---|
| **OptiCrowd (User App)** | `com.opticrowd.mobile` | Real Cognito account registration & sign-in, email verification, `/me` saved events, QR & join-code entry, ArUco display beacon, live step tracking, 60 fps synchronized show playback | [⬇️ **Download OptiCrowd-User-release.apk**](https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-User-release.apk) |
| **OptiCrowd Organizer** | `com.opticrowd.organizer` | Cognito organizer account login, AWS event creation & management, live interactive stage mini-map with moving attendee nodes, tap-to-reposition controls, built-in CameraX ArUco scanner, Prepare / Start / Stop show orchestration | [⬇️ **Download OptiCrowd-Organizer-release.apk**](https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-Organizer-release.apk) |

> Full release assets and SHA-256 checksums are available on the [**Releases Page**](https://github.com/devhemanthac-commits/opticrowd/releases/latest).

---

## 🌿 Repository Branches & Architecture

OptiCrowd separates **product documentation**, **attendee software**, and **organizer/cloud software** cleanly across three dedicated branches:

| Branch | Purpose | Key Codebases | Explore |
|---|---|---|---|
| **`main`** *(this branch)* | **Product Hub & Architecture Docs** | Executive overview, 1-click APK release links, system architecture specs (`docs/`), community guidelines, automated Contributors workflow | [`main`](https://github.com/devhemanthac-commits/opticrowd/tree/main) |
| **`user`** | **Attendee Platforms** | `design/` (React 19 + Vite Attendee Web App), `OptiCrowdMobile/` (`attendee` Kotlin/Compose flavor), `Core/` (renderer, NTP sync, spatial tracking, Cognito client) | [Browse `user` →](https://github.com/devhemanthac-commits/opticrowd/tree/user) |
| **`organiser`** | **Organizer, Scanner & Cloud Backend** | `controller-web/` (React 19 Organizer Console), `camera-web/` (WebWorker ArUco scanner), `OptiCrowdMobile/` (`organizer` & `scanner` flavors), `backend-handoff/` (AWS SAM/CloudFormation + Lambdas + DynamoDB), `sync-server/` (Local Wi-Fi TLS server), `Core/` | [Browse `organiser` →](https://github.com/devhemanthac-commits/opticrowd/tree/organiser) |

```bash
# Check out Attendee apps (Web + Android User App + Core)
git clone -b user https://github.com/devhemanthac-commits/opticrowd.git opticrowd-user

# Check out Organizer apps, Scanner, AWS Backend & Local Venue Server
git clone -b organiser https://github.com/devhemanthac-commits/opticrowd.git opticrowd-organiser
```

### System Flow

```mermaid
flowchart LR
    subgraph Identity ["Amazon Cognito"]
        AC["AttendeeClient\n(participant)"]
        OC["MobileClient\n(organizer)"]
    end

    subgraph Attendee ["user branch"]
        UA["OptiCrowd Android\n(com.opticrowd.mobile)"]
        UW["Attendee Web\n(design/)"]
    end

    subgraph Organiser ["organiser branch"]
        OA["OptiCrowd Organizer Android\n(com.opticrowd.organizer)"]
        OW["Organizer Web Console\n(controller-web/)"]
        CAM["Optical ArUco Scanner\n(CameraX & camera-web/)"]
        API["AWS HTTP API + Lambdas\n(backend-handoff/)"]
        DDB[("DynamoDB Single Table\n+ S3 Assets")]
        LAN["Local Venue TLS Host\n(sync-server/)"]
    end

    UA & UW <--> AC
    OA & OW <--> OC
    UA & UW -- "Join / Sync / Pose (u, v)" --> API
    OA & OW -- "Events / Map Approve / Prepare / Start / Stop" --> API
    CAM -- "DICT_4X4_50 Detections & Homography" --> API
    API <--> DDB
    UA -. "Venue QR (Zero-Cloud)" .-> LAN
    OW -. "Local Venue Mode" .-> LAN
```

---

## 📂 Structure of `main`

```text
opticrowd/ (main)
├── README.md                              # Product showcase, 1-click APK downloads & branch guide
├── CONTRIBUTING.md                        # Branch guide, verification commands & PR checklist
├── SECURITY.md                            # Privacy guarantees & Cognito isolation model
├── LICENSE                                # MIT License
├── docs/
│   ├── OPTICROWD_MAIN.md                  # Master system architecture & design tokens
│   ├── 01-problem-statement.md            # Problem space & product differentiation
│   ├── 02-mobile-ui-analysis.md           # Attendee mobile UX & accessibility specification
│   ├── 03-main-controller-handoff.md      # Organizer console, sync protocol & rendering engine spec
│   ├── 04-camera-to-db-spec.md            # Optical ArUco pipeline & DynamoDB schema
│   ├── 05-positioning-accuracy-stack.md   # Multi-layer positioning stack (Optical + IMU + ARCore)
│   ├── 06-sensor-errors-and-data-research.md
│   ├── 07-mass-crowd-transport-and-failure-analysis.md
│   ├── AWS_BACKEND_HANDOFF.md             # AWS API Gateway, Lambda, Cognito & DynamoDB blueprint
│   └── SHOW-QUICKSTART.md                 # End-to-end live show & local Wi-Fi guide
└── .github/
    ├── workflows/update-contributors.yml  # Auto-updates 1x1 circular avatars on merged PRs
    ├── scripts/update_contributors.py     # Multi-branch contributor avatar processor
    ├── contributors/                      # Anti-aliased 1:1 circular PNG contributor badges
    ├── ISSUE_TEMPLATE/
    └── PULL_REQUEST_TEMPLATE.md
```

---

## 🛡️ Built by Team ACE (`EVNFTB`)

**Team Name:** **Team ACE** &nbsp;|&nbsp; **Team Code:** **`EVNFTB`**

| Member | Handle | Role |
|---|---|---|
| **Hemanth Kumar M** | `@jain_billu` · [`@devhemanthac-commits`](https://github.com/devhemanthac-commits) | **Team Leader** |
| **Moksh R Jain** | `@thebigguy` | Core Engineering |
| **Prajwal Varma** | `@prajwalvarma` | Core Engineering |
| **Mir Baquri** | `@mirtaheralibaquri` | Core Engineering |

---

## ⭐ Star History

<a href="https://www.star-history.com/?type=date&repos=devhemanthac-commits%2Fopticrowd">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=devhemanthac-commits/opticrowd&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=devhemanthac-commits/opticrowd&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=devhemanthac-commits/opticrowd&type=date&legend=top-left" />
 </picture>
</a>

---

## 🤝 Contributors



<!-- CONTRIBUTORS:START -->
<p align="left">
  <a href="https://github.com/devhemanthac-commits" title="@devhemanthac-commits"><img src=".github/contributors/devhemanthac-commits.png" width="56" height="56" alt="@devhemanthac-commits" /></a>
  <a href="https://github.com/prajwalvarma14" title="@prajwalvarma14"><img src=".github/contributors/prajwalvarma14.png" width="56" height="56" alt="@prajwalvarma14" /></a>
</p>
<!-- CONTRIBUTORS:END -->

---

<div align="center">
    <br />
  Core contributors: <a href="https://github.com/devhemanthac-commits">@devhemanthac-commits</a> · <a href="https://github.com/prajwalvarma14">@prajwalvarma14</a>

Engineered by <strong>Team ACE (<code>EVNFTB</code>)</strong> · Released under the <a href="./LICENSE">MIT License</a>.
</div>
