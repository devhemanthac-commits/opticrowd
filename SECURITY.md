# Security & Privacy Policy

## Privacy-By-Design Guarantees

OptiCrowd turns physical smartphones into spatial pixels **without** invasive telemetry:

- **Zero GPS / Location Tracking:** Crowd spatial placement uses normalized `(u, v)` coordinates `[0..1]` registered optically from on-screen `DICT_4X4_50` ArUco markers and qualitative step deltas — never latitude/longitude.
- **On-Device Optical Processing:** Neither `camera-web` nor Android CameraX (`ScannerScreen.kt`) uploads video streams or audience photos. Only stabilized marker IDs and normalized coordinates leave the scanner.
- **No Hardware Fingerprints:** Participant slots never read IMEI, MAC addresses, or persistent advertising IDs.
- **Fail-Closed Role Isolation:**
  - Organizer Cognito client (`MobileClient`) signs users into the `organizer` Cognito group (`PostConfirmation` trigger), enabling event creation, camera sessions, map approval, and show playback controls (`ownerSub`-scoped multi-tenancy).
  - Attendee Cognito client (`AttendeeClient`) signs users into the `participant` group, scoped strictly to `/me`, display name customization, and `/me/events/{eventId}/join`.
  - Public event join codes cannot trigger show playback, control other participants, or inspect unrelated events.

## Reporting a Vulnerability

Please open a private security advisory on GitHub or report issues without attaching live credentials, tokens, or stack secrets.
