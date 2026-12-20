import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSyncServer, DEFAULT_WINTER_SWEEP_MANIFEST } from '../server.mjs';
import {
  PlaybackAuthorityGuard,
  evaluateShowManifestAtTime,
  buildNtpSample,
  computeClockSyncEstimate,
  estimateServerTimeMs,
} from '../../Core/src/index.ts';

it('creates an unseeded event, protects its organizer view and replaces old scanner pairings', async () => {
  await withServer(async ({ req, orgToken }) => {
    const create = { method: 'POST', token: orgToken,
      body: { eventId: 'evt_custom', joinCode: '458910', name: 'Live concert', venue: 'Stage' } };
    const path = '/events/evt_custom';
    assert.equal((await req('/events', create)).status, 201);
    const joined = await req(path + '/join', { method: 'POST', body: { code: '458910' } });
    assert.equal(joined.status, 201);
    assert.equal(joined.json.markerId, 4);
    assert.equal((await req('/events', create)).status, 409);
    const snapshot = path + '/organizer/snapshot';
    assert.equal((await req(snapshot, { token: joined.json.guestToken })).status, 403);
    const result = await req(snapshot, { token: orgToken });
    assert.equal(result.json.connectedCount, 1);
    assert.equal(result.json.draftMap, null);
    const pair = () => req(path + '/camera-sessions', {
      method: 'POST', token: orgToken, body: { replacePairing: true },
    });
    const original = (await pair()).json;
    const current = (await pair()).json;
    const exchange = camera => req(path + '/camera-sessions/' + camera.sessionId + '/pair', {
      method: 'POST', body: { pairingCode: camera.pairingCode },
    });
    assert.ok((await exchange(original)).status >= 400);
    assert.equal((await exchange(current)).status, 200);
  });
});

async function withServer(run) {
  let clock = 1_800_000_000_000;
  const { server, organizerToken } = createSyncServer({
    nowFn: () => clock,
    organizerToken: 'test-org-secret-token',
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const req = async (path, { method = 'GET', token = null, body = undefined } = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, json };
  };
  try {
    await run({
      baseUrl,
      req,
      orgToken: organizerToken,
      now: () => clock,
      advance: (ms) => { clock += ms; },
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

describe('Local Reference Sync Server + Core State Machine (4 isolated devices)', () => {
  it('assigns unique TL/TR/BL/BR slots atomically, rejects 5th, preserves slot on repeat join, and rejects invalid/closed codes', async () => {
    await withServer(async ({ req, orgToken }) => {
      // Strict resolve — rejects unknown code, never substitutes another event
      const bad = await req('/events/resolve', { method: 'POST', body: { code: 'SOL-2026' } });
      assert.equal(bad.status, 404);
      assert.equal(bad.json.error, 'EVENT_NOT_FOUND');

      // Substring trick must also fail
      const sub = await req('/events/resolve', { method: 'POST', body: { code: 'X2027Y' } });
      assert.equal(sub.status, 404);

      const resolved = await req('/events/resolve', { method: 'POST', body: { code: '2027' } });
      assert.equal(resolved.status, 200);
      assert.equal(resolved.json.eventId, 'evt_winter_hacks_2027');

      // Join 4 isolated clients concurrently
      const joins = await Promise.all(
        [0, 1, 2, 3].map(() => req('/events/evt_winter_hacks_2027/join', { method: 'POST', body: { code: '2027' } })),
      );
      for (const j of joins) assert.equal(j.status, 201);
      const slots = joins.map((j) => j.json.slot).sort();
      assert.deepEqual(slots, ['BL', 'BR', 'TL', 'TR']);
      assert.equal(new Set(joins.map((j) => j.json.participantId)).size, 4);

      // 5th client -> 409 EVENT_FULL
      const fifth = await req('/events/evt_winter_hacks_2027/join', { method: 'POST', body: { code: '2027' } });
      assert.equal(fifth.status, 409);
      assert.equal(fifth.json.error, 'EVENT_FULL');

      // Repeat join preserves exact slot
      const first = joins[0].json;
      const repeat = await req('/events/evt_winter_hacks_2027/join', {
        method: 'POST',
        body: { code: '2027', participantId: first.participantId, guestToken: first.guestToken },
      });
      assert.equal(repeat.status, 200);
      assert.equal(repeat.json.rejoined, true);
      assert.equal(repeat.json.slot, first.slot);

      // Guest cannot call organizer control endpoints
      const forbidden = await req('/events/evt_winter_hacks_2027/control/stop', {
        method: 'POST',
        token: first.guestToken,
      });
      assert.equal(forbidden.status, 403);

      // Closed event rejects join
      const closed = await req('/events/evt_winter_hacks_2027', {
        method: 'PATCH',
        token: orgToken,
        body: { status: 'CLOSED' },
      });
      assert.equal(closed.status, 200);
      const afterClose = await req('/events/evt_winter_hacks_2027/join', { method: 'POST', body: { code: '2027' } });
      assert.equal(afterClose.status, 403);
      assert.equal(afterClose.json.error, 'EVENT_CLOSED');
    });
  });

  it('runs full 4-slot 60s winter sweep: clock sync, unique corner colors, duplicate PREPARE, healthy @31s, completed @60s, STOP during countdown, leave & rejoin', async () => {
    await withServer(async ({ req, orgToken, now, advance }) => {
      // Join 4 isolated clients
      const guests = [];
      for (let i = 0; i < 4; i++) {
        const j = await req('/events/evt_winter_hacks_2027/join', { method: 'POST', body: { code: '2027' } });
        assert.equal(j.status, 201);
        guests.push({ ...j.json, guard: new PlaybackAuthorityGuard() });
      }

      // Clock sync via /time using simulated client monotonic clock (+4000ms offset)
      const clientMonoOffset = -4000;
      const samples = [];
      for (let i = 0; i < 5; i++) {
        const t1 = now() + clientMonoOffset;
        const timeRes = await req('/time');
        assert.equal(timeRes.status, 200);
        advance(16);
        const t4 = now() + clientMonoOffset;
        samples.push(buildNtpSample(t1, timeRes.json.serverRecvMs, timeRes.json.serverSendMs, t4));
      }
      const sync = computeClockSyncEstimate(samples);
      assert.equal(sync.valid, true);

      // Organizer PREPARE
      const prep = await req('/events/evt_winter_hacks_2027/control/prepare', {
        method: 'POST',
        token: orgToken,
        body: { manifest: DEFAULT_WINTER_SWEEP_MANIFEST },
      });
      assert.equal(prep.status, 200);
      const { epoch, showVersion } = prep.json;

      // All 4 guests READY ACK exact prepared version
      for (const g of guests) {
        const ack = await req('/events/evt_winter_hacks_2027/ready', {
          method: 'POST',
          token: g.guestToken,
          body: { epoch, showVersion, mapVersion: 1, uncertaintyMs: sync.uncertaintyMs },
        });
        assert.equal(ack.status, 200);
      }

      // Organizer COMMIT with +3s lead time
      const commit = await req('/events/evt_winter_hacks_2027/control/commit', {
        method: 'POST',
        token: orgToken,
        body: { epoch, showVersion, mapVersion: 1, leadTimeMs: 3000, leaseMs: 30000 },
      });
      assert.equal(commit.status, 200);
      const snapCommitted = commit.json.snapshot;
      assert.equal(snapCommitted.readyCount, 4);
      assert.equal(snapCommitted.connectedCount, 4);

      // Duplicate PREPARE MUST NOT cancel active COMMIT
      const dupPrep = await req('/events/evt_winter_hacks_2027/control/prepare', {
        method: 'POST',
        token: orgToken,
        body: { manifest: DEFAULT_WINTER_SWEEP_MANIFEST },
      });
      assert.equal(dupPrep.status, 200);
      assert.equal(dupPrep.json.ignored, true);
      assert.equal(dupPrep.json.reason, 'DUPLICATE_PREPARE_ACTIVE_COMMIT');

      // Advance past start (5s into show) -> verify different colors across TL vs BR corners!
      advance(8000);
      const playSnap = (await req('/events/evt_winter_hacks_2027/snapshot', { token: guests[0].guestToken })).json;
      const evals = guests.map((g) => ({
        slot: g.slot,
        res: evaluateShowManifestAtTime(playSnap.manifest, g.u, g.v, estimateServerTimeMs(sync, now() + clientMonoOffset)),
      }));
      assert.ok(evals.every((e) => e.res.reason === 'PLAYING'));
      const hexSet = new Set(evals.map((e) => e.res.hex));
      assert.ok(hexSet.size >= 2, `Expected visibly different corner colors, got ${[...hexSet]}`);

      // Renew cleanly at 20s, 30s, 40s, 50s -> verify HEALTHY AT 31s and COMPLETED AT 60s
      advance(12_000); // t=20s since commit (17s into show)
      let r = await req('/events/evt_winter_hacks_2027/control/renew', {
        method: 'POST', token: orgToken, body: { epoch, showVersion, leaseMs: 30_000 },
      });
      assert.equal(r.status, 200);

      advance(14_000); // t=34s since commit (31s into show!)
      const snap31 = (await req('/events/evt_winter_hacks_2027/snapshot', { token: guests[0].guestToken })).json;
      assert.equal(snap31.showStatus, 'PLAYING');
      const frame31 = evaluateShowManifestAtTime(snap31.manifest, guests[0].u, guests[0].v, snap31.serverNowMs);
      assert.equal(frame31.reason, 'PLAYING');

      // Keep renewing until end
      r = await req('/events/evt_winter_hacks_2027/control/renew', {
        method: 'POST', token: orgToken, body: { epoch, showVersion, leaseMs: 30_000 },
      });
      assert.equal(r.status, 200);
      advance(20_000); // 51s into show
      r = await req('/events/evt_winter_hacks_2027/control/renew', {
        method: 'POST', token: orgToken, body: { epoch, showVersion, leaseMs: 30_000 },
      });
      assert.equal(r.status, 200);
      advance(10_000); // 61s into show -> COMPLETED!
      const snapEnd = (await req('/events/evt_winter_hacks_2027/snapshot', { token: guests[0].guestToken })).json;
      assert.equal(snapEnd.showStatus, 'COMPLETED');

      // STOP during countdown cancels start cleanly
      const prep2 = await req('/events/evt_winter_hacks_2027/control/prepare', {
        method: 'POST', token: orgToken, body: { manifest: DEFAULT_WINTER_SWEEP_MANIFEST },
      });
      const e2 = prep2.json.epoch;
      const s2 = prep2.json.showVersion;
      const c2 = await req('/events/evt_winter_hacks_2027/control/commit', {
        method: 'POST', token: orgToken, body: { epoch: e2, showVersion: s2, mapVersion: 1, leadTimeMs: 4000, leaseMs: 30000 },
      });
      assert.equal(c2.status, 200);
      const stopRes = await req('/events/evt_winter_hacks_2027/control/stop', { method: 'POST', token: orgToken });
      assert.equal(stopRes.status, 200);
      assert.equal(stopRes.json.snapshot.showStatus, 'STOPPED');
      assert.ok(stopRes.json.epoch > e2);

      // Delayed RENEW after STOP must fail
      const staleRenew = await req('/events/evt_winter_hacks_2027/control/renew', {
        method: 'POST', token: orgToken, body: { epoch: e2, showVersion: s2, leaseMs: 30000 },
      });
      assert.equal(staleRenew.status, 409);

      // Deliberate guest exit frees slot; old token cannot poll snapshot anymore (host update cannot undo exit!)
      const leaving = guests[1];
      const leaveRes = await req('/events/evt_winter_hacks_2027/leave', {
        method: 'POST', token: leaving.guestToken,
      });
      assert.equal(leaveRes.status, 200);
      assert.equal(leaveRes.json.releasedSlot, leaving.slot);
      const revoked = await req('/events/evt_winter_hacks_2027/snapshot', { token: leaving.guestToken });
      assert.equal(revoked.status, 403);

      // New guest can now claim the released slot
      const newcomer = await req('/events/evt_winter_hacks_2027/join', { method: 'POST', body: { code: '2027' } });
      assert.equal(newcomer.status, 201);
      assert.equal(newcomer.json.slot, leaving.slot);
    });
  });

  it('expires lease without renewal and refuses delayed renew to revive', async () => {
    await withServer(async ({ req, orgToken, advance }) => {
      const prep = await req('/events/evt_winter_hacks_2027/control/prepare', {
        method: 'POST', token: orgToken, body: { manifest: DEFAULT_WINTER_SWEEP_MANIFEST },
      });
      const { epoch, showVersion } = prep.json;
      await req('/events/evt_winter_hacks_2027/control/commit', {
        method: 'POST', token: orgToken, body: { epoch, showVersion, mapVersion: 1, leadTimeMs: 1000, leaseMs: 10000 },
      });
      advance(15_000); // Past 10s lease
      const lateRenew = await req('/events/evt_winter_hacks_2027/control/renew', {
        method: 'POST', token: orgToken, body: { epoch, showVersion, leaseMs: 30000 },
      });
      assert.equal(lateRenew.status, 409);
      assert.equal(lateRenew.json.snapshot.showStatus, 'EXPIRED');
    });
  });

  it('updates live participant position and organizer snapshot via /pose in local mode', async () => {
    await withServer(async ({ req, orgToken }) => {
      const joined = await req('/events/evt_winter_hacks_2027/join', {
        method: 'POST',
        body: { code: '2027' },
      });
      assert.equal(joined.status, 201);
      const guest = joined.json;

      const poseRes = await req('/events/evt_winter_hacks_2027/pose', {
        method: 'POST',
        token: guest.guestToken,
        body: {
          seq: 1,
          motionState: 'TRANSLATING',
          trackingState: 'normal',
          positionStale: false,
          u: 0.78,
          v: 0.81,
          mappingSource: 'STEP_IMU_TRACKED',
        },
      });
      assert.equal(poseRes.status, 200);
      assert.equal(poseRes.json.u, 0.78);
      assert.equal(poseRes.json.v, 0.81);
      assert.equal(poseRes.json.mappingSource, 'STEP_IMU_TRACKED');

      const orgSnap = await req('/events/evt_winter_hacks_2027/organizer/snapshot', { token: orgToken });
      assert.equal(orgSnap.status, 200);
      const slot = orgSnap.json.slots.find((s) => s.participantId === guest.participantId);
      assert.equal(slot.u, 0.78);
      assert.equal(slot.v, 0.81);
      assert.equal(slot.mappingSource, 'STEP_IMU_TRACKED');
      assert.ok(slot.positionUpdatedAtMs > 0);
    });
  });
});
