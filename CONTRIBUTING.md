# Contributing to OptiCrowd

Thank you for helping build **OptiCrowd**! This repository separates codebase concerns cleanly across three dedicated branches so attendees, organizers, and contributors can navigate without clutter:

| Branch | Scope | What Belongs Here |
|---|---|---|
| [`main`](https://github.com/devhemanthac-commits/opticrowd/tree/main) | **Project Hub & Specs** | Vision, architecture docs (`docs/`), community templates, CI workflows, release links |
| [`user`](https://github.com/devhemanthac-commits/opticrowd/tree/user) | **Attendee Apps** | Attendee Web (`design/`), Attendee Android (`OptiCrowdMobile/` `attendee` flavor), Shared `Core/` |
| [`organiser`](https://github.com/devhemanthac-commits/opticrowd/tree/organiser) | **Organizer, Scanner & Cloud** | Organizer Console (`controller-web/`), Web Scanner (`camera-web/`), Organizer & Scanner Android (`OptiCrowdMobile/`), AWS Backend (`backend-handoff/`), Local Sync (`sync-server/`), Shared `Core/` |

## Workflow

1. Fork this repository and clone the branch you want to work on:
   ```bash
   git clone -b user https://github.com/devhemanthac-commits/opticrowd.git
   # or
   git clone -b organiser https://github.com/devhemanthac-commits/opticrowd.git
   ```
2. Create a focused feature or bugfix branch from `user`, `organiser`, or `main`.
3. Verify your changes locally before opening a Pull Request:
   - `Core/`: `npm test` (30 tests)
   - `design/` or `controller-web/` or `camera-web/`: `npm run build`
   - `backend-handoff/backend/`: `npm run typecheck && npm run test:all`
   - `sync-server/`: `node --test tests/sync.test.mjs`
   - `OptiCrowdMobile/`: `./gradlew :app:testAttendeeDebugUnitTest :app:assembleAttendeeDebug :app:assembleOrganizerDebug`
4. Open a Pull Request targeting the matching branch (`user`, `organiser`, or `main`).

## Automated Contributors Wall

When your Pull Request is merged into `main`, `organiser`, or `user`, the [Update Contributors workflow](.github/workflows/update-contributors.yml) automatically generates a 1:1 circular avatar from your GitHub profile and adds it to the **Contributors** section of [`main/README.md`](README.md).

## Required Guardrails

- **Never commit secrets:** No `.keystore`, `.jks`, `.env`, private keys, or temporary credentials.
- **Keep safety invariants intact:** Transition frequency stays capped at **<= 2.5 Hz**, strobe effects are prohibited, and **Exit Show** must always immediately force neutral standby (`#09132B`).
- **Preserve privacy boundaries:** Zero GPS location tracking, zero hardware fingerprint collection (IMEI/MAC), and zero raw camera frame uploads.
