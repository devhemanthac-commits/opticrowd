# Run a live OptiCrowd show on Wi-Fi

Use a Windows computer and two phones on one trusted private Wi-Fi network. This setup works without AWS. The controller handles up to four attendee screens and a separate scanner phone. Keep the computer awake, the controller tab open, and the phones unlocked.

## Start the computer

1. Run `Start-OptiCrowd.cmd` in this folder. Leave the window open. The launcher builds the controller, attendee site and scanner with the installed dependencies.
2. Open [the organizer console](http://127.0.0.1:5180/) on this computer. Create an event with a name and venue. Save the generated event ID for **Load Event**.
3. Keep **Android app** selected for phones with the current APK. Choose **Phone browser** for the browser route. The selector changes the QR format. Pair a new scanner after switching formats.

## Connect the phones

Install [`OptiCrowd-Organizer-release.apk`](https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-Organizer-release.apk) on the organizer/scanner Android device and [`OptiCrowd-User-release.apk`](https://github.com/devhemanthac-commits/opticrowd/releases/latest/download/OptiCrowd-User-release.apk) on attendee devices (version 1.1.0). Only scan QR codes displayed by your own controller.

1. On phone 1 choose **Join → Scan Event / Scanner QR**. Scan the event QR. Keep the black-and-white square facing the scanner. Repeat for up to four attendees. The manual code field in the APK is for cloud events.
2. On the computer choose **Pair Scanner**. Keep this second QR private. On phone 2 choose **Scanner → Scan Controller Pairing QR** and scan it. Point the rear camera at the attendee screens. Hold steady until markers stabilize and select **Capture & Submit Map**.
3. Check the amber positions on the computer. Use **Approve Map** or discard the draft and rescan. The approved positions control the lighting effect. The scanner phone stays separate from the attendee screens.
4. Choose a lighting preset. Click **Prepare Show**, wait for connected phones to report ready, then **Start** within 25 seconds. Playback begins after a three-second countdown and lasts one minute. **Stop All** interrupts the show. To run another cue, prepare again.
5. Leave the event on the phones when finished. Press Ctrl+C in the launcher window to stop the local server.

## Browser option

With **Phone browser** selected, use the phones' regular camera apps to open the two QR links. If live camera streaming is unavailable, the scanner page accepts a steady 2–3 second video from the rear camera. Processing stays on the phone. Keep the original marker visible and the phones awake. Browser links use HTTP on the local network, so use this only on trusted Wi-Fi. The Android app instead uses HTTPS with the venue certificate from the QR.

## Troubleshooting

- If a phone cannot connect, confirm the computer and phones are on the same network with device-to-device traffic allowed. The computer uses TCP 5181 for browser access and 5182 for Android. The organizer page is computer-only. Guest Wi-Fi or a firewall may block device connections.
- If the wrong network adapter is selected, set `OPTICROWD_LAN_IP` to the computer's private Wi-Fi IPv4 address before starting the launcher.
- Reopen saved events with the event ID. Event name, status, venue, code and ID persist under the Windows user's local application data in `OptiCrowd/venue/events.json`. Participants, positions, show state and camera sessions are temporary. After restarting the computer host, leave the old event on each phone, scan fresh QRs and remap.
- Use **Release slot** if a disconnected attendee still occupies a position after 15 seconds. Use a new scanner pairing QR after each scan or expired session.
- The local host requires Node 24, npm dependencies in all three web projects, and OpenSSL for Android pairing. The launcher supports OpenSSL included with Git for Windows. It generates a new seven-day venue certificate at startup. Restart before the next event.
- The cloud deployment is separate. This launcher does not update AWS, change firewall rules, or configure an internet-facing service.
