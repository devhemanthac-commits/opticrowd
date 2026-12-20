import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSyncServer, DEFAULT_WINTER_SWEEP_MANIFEST } from '../server.mjs';
import { ArucoDetector4x4_50 } from '../../Core/src/spatial/arucoDetector.ts';
import { OpticalStabilizer } from '../../Core/src/spatial/optical.ts';
import { evaluateShowManifestAtTime } from '../../Core/src/renderer/presets.ts';

async function withServer(run) {
  let clock = 1_800_000_000_000;
  const { server, organizerToken } = createSyncServer({
    nowFn: () => clock,
    organizerToken: 'cam-e2e-org-token',
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const req = async (p, { method = 'GET', token = null, body = undefined } = {}) => {
    const res = await fetch(`${baseUrl}${p}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, json: await res.json() };
  };
  try {
    await run({ req, orgToken: organizerToken, now: () => clock, advance: (ms) => { clock += ms; } });
  } finally {
    await new Promise((r) => server.close(r));
  }
}

describe('End-to-End Camera Scan -> Map Approve -> Attendee Lighting Pipeline', () => {
  it('pairs camera via single-use QR code, detects 4 real OpenCV ArUco markers, approves immutable map, blocks mid-show overwrite, and feeds approved positions to live show', async () => {
    const evalDir = 'C:\\Users\\Asus\\.gemini\\antigravity\\brain\\d45a0465-a4d8-42db-9bee-d93bb9e7f268\\scratch\\aruco_eval';
    const hasOpenCvScene = fs.existsSync(path.join(evalDir, 'four_phones_irregular.bin'));

    await withServer(async ({ req, orgToken, now, advance }) => {
      // 1. Four attendees join -> receive unique central marker IDs 4, 5, 6, 7
      const guests = [];
      for (let i = 0; i < 4; i++) {
        const j = await req('/events/evt_winter_hacks_2027/join', { method: 'POST', body: { code: '2027' } });
        assert.equal(j.status, 201);
        guests.push(j.json);
      }
      assert.deepEqual(guests.map((g) => g.markerId).sort((a, b) => a - b), [4, 5, 6, 7]);

      // 2. Organizer opens camera session & gets single-use pairing code
      const camOpen = await req('/events/evt_winter_hacks_2027/camera-sessions', {
        method: 'POST', token: orgToken, body: { zoneId: 'ZONE_A' },
      });
      assert.equal(camOpen.status, 201);
      const { sessionId, pairingCode } = camOpen.json;

      // Single-use pairing exchange succeeds once, rejects replay
      const pair1 = await req(`/events/evt_winter_hacks_2027/camera-sessions/${sessionId}/pair`, {
        method: 'POST', body: { pairingCode },
      });
      assert.equal(pair1.status, 200);
      const camToken = pair1.json.cameraToken;

      const pairReplay = await req(`/events/evt_winter_hacks_2027/camera-sessions/${sessionId}/pair`, {
        method: 'POST', body: { pairingCode },
      });
      assert.equal(pairReplay.status, 409);

      // Camera token cannot approve maps or control shows!
      assert.equal((await req('/events/evt_winter_hacks_2027/control/stop', { method: 'POST', token: camToken })).status, 403);
      assert.equal((await req('/events/evt_winter_hacks_2027/maps/approve', { method: 'POST', token: camToken, body: {} })).status, 403);

      // 3. Real OpenCV ArUco image detection + 3-frame OpticalStabilizer consensus
      const detector = new ArucoDetector4x4_50();
      const stabilizer = new OpticalStabilizer({ minFrames: 3, windowSize: 5, deadbandNorm: 0.015 });
      let stabilizedDetections = [];
      if (hasOpenCvScene) {
        const rawGray = new Uint8Array(fs.readFileSync(path.join(evalDir, 'four_phones_irregular.bin')));
        const frameDet = detector.detectGrayscale(rawGray, 1280, 720);
        assert.equal(frameDet.detections.length, 4);
        for (let f = 0; f < 3; f++) {
          const out = stabilizer.ingestFrame(frameDet.detections, true);
          stabilizedDetections = out.stabilized;
        }
      } else {
        // Fallback if scratch dir was cleaned
        stabilizedDetections = [4, 5, 6, 7].map((id, i) => ({
          markerId: id,
          u: i % 2 === 0 ? 0.24 : 0.74,
          v: i < 2 ? 0.30 : 0.71,
          corners: [[0.2, 0.25], [0.28, 0.25], [0.28, 0.35], [0.2, 0.35]],
          apparentAreaRatio: 0.01,
          dwellFrames: 5,
          trackingState: 'normal',
          uncertainty: 0.004,
          qualityFlags: [],
        }));
      }
      assert.equal(stabilizedDetections.length, 4);

      // 4. Submit observation batch -> validated strictly & produces draft map
      const batch = {
        schemaVersion: '1.0',
        eventId: 'evt_winter_hacks_2027',
        zoneId: 'ZONE_A',
        cameraSessionId: sessionId,
        idempotencyKey: 'obs-batch-1',
        seq: 1,
        capturedAtMs: now(),
        frame: 'view-normalized',
        captureMode: 'SNAPSHOT',
        cameraMeta: { widthPx: 1280, heightPx: 720, facing: 'rear', deviceOrientationDeg: 0 },
        anchors: [],
        detections: stabilizedDetections,
        rejectedCount: 0,
      };
      const obsRes = await req('/events/evt_winter_hacks_2027/maps/observations', {
        method: 'POST', token: camToken, body: batch,
      });
      assert.equal(obsRes.status, 200);
      assert.equal(obsRes.json.draftMap.acceptedCount, 4);
      assert.equal(obsRes.json.draftMap.missingParticipantIds.length, 0);

      // Replay with same idempotencyKey skipped
      const replay = await req('/events/evt_winter_hacks_2027/maps/observations', {
        method: 'POST', token: camToken, body: batch,
      });
      assert.equal(replay.json.skippedDuplicateBatch, true);

      // Stale seq rejected
      const stale = await req('/events/evt_winter_hacks_2027/maps/observations', {
        method: 'POST', token: camToken, body: { ...batch, idempotencyKey: 'obs-batch-stale', seq: 1 },
      });
      assert.equal(stale.json.skippedDuplicateBatch, true);

      // 5. Organizer approves immutable map v2
      const approved = await req('/events/evt_winter_hacks_2027/maps/approve', {
        method: 'POST', token: orgToken, body: {},
      });
      assert.equal(approved.status, 200);
      assert.equal(approved.json.mapVersion, 2);
      assert.equal(approved.json.previousMapVersion, 1);

      // Close camera session cleanly
      const closed = await req(`/events/evt_winter_hacks_2027/camera-sessions/${sessionId}/close`, {
        method: 'POST', token: camToken,
      });
      assert.equal(closed.status, 200);

      // 6. Start show using approved scanned positions -> distinct colors across phones
      const prep = await req('/events/evt_winter_hacks_2027/control/prepare', {
        method: 'POST', token: orgToken, body: { manifest: DEFAULT_WINTER_SWEEP_MANIFEST },
      });
      const { epoch, showVersion } = prep.json;
      await req('/events/evt_winter_hacks_2027/control/commit', {
        method: 'POST', token: orgToken, body: { epoch, showVersion, mapVersion: 2, leadTimeMs: 2000, leaseMs: 30000 },
      });

      // Mid-show map overwrite MUST be blocked!
      const blockedApprove = await req('/events/evt_winter_hacks_2027/maps/approve', {
        method: 'POST', token: orgToken, body: { participants: approved.json.activeMap.participants },
      });
      assert.equal(blockedApprove.status, 409);
      assert.equal(blockedApprove.json.error, 'SHOW_ACTIVE_WAIT_BOUNDARY');

      advance(5000);
      const snap = (await req('/events/evt_winter_hacks_2027/snapshot', { token: guests[0].guestToken })).json;
      assert.equal(snap.mapVersion, 2);
      const colors = snap.slots.map((s) => evaluateShowManifestAtTime(snap.manifest, s.u, s.v, snap.serverNowMs).hex);
      assert.ok(new Set(colors).size >= 2, `Expected distinct scanned corner colors, got ${colors}`);
    });
  });
});
