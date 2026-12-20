## What Does This PR Do?

## Target Branch
- [ ] `main` (documentation / project hub)
- [ ] `organiser` (organizer console, Android organizer/scanner apps, camera-web, AWS backend, sync-server)
- [ ] `user` (attendee web app, Android user app, shared Core)

## Checklist
- [ ] Zero secrets, `.keystore` files, `.env`, or personal data committed
- [ ] Relevant tests/builds pass (`Core`, `design`, `controller-web`, `backend`, or `:app:testAttendeeDebugUnitTest`)
- [ ] Safety invariants respected (<= 2.5 Hz max transition, instant `#09132B` standby on STOP/Exit)

> Note: When your PR is merged into `main`, `organiser`, or `user`, GitHub Actions automatically adds your circular profile badge to the Contributors section in `main/README.md`!
