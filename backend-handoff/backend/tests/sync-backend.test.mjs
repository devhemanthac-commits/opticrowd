import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHttpHandler, computeEffectiveShowState } from '../src/http.ts';
import { handler as postConfirmHandler } from '../src/postConfirm.ts';
import { ConditionalCheckFailedError } from '../src/store.ts';
import { DEFAULT_WINTER_SWEEP_MANIFEST, Keys } from '../src/types.ts';
import {
  buildNtpSample,
  computeClockSyncEstimate,
  estimateServerTimeMs,
  evaluateShowManifestAtTime,
} from '../../../Core/src/index.ts';

/**
 * Strict in-memory DynamoDB emulator enforcing conditional writes,
 * transactions, and zero shared state across Lambda handler instances.
 */
function createInMemoryDynamoStore() {
  const table = new Map();
  const keyStr = (pk, sk) => `${pk}\u0000${sk}`;
  const clone = (v) => (v === undefined || v === null ? v : structuredClone(v));

  return {
    table,
    async getCodeIndex(code) {
      const k = Keys.codeIndex(code);
      return clone(table.get(keyStr(k.PK, k.SK)) ?? null);
    },
    async getEventMeta(eventId) {
      const k = Keys.eventMeta(eventId);
      return clone(table.get(keyStr(k.PK, k.SK)) ?? null);
    },
    async getSlots(eventId) {
      const prefix = `EVENT#${eventId}\u0000SLOT#`;
      const out = [];
      for (const [k, v] of table.entries()) {
        if (k.startsWith(prefix)) out.push(clone(v));
      }
      return out;
    },
    async getSlot(eventId, slot) {
      const k = Keys.slot(eventId, slot);
      return clone(table.get(keyStr(k.PK, k.SK)) ?? null);
    },
    async createEventTransactional(meta, codeItem) {
      const mk = keyStr(meta.PK, meta.SK);
      const ck = keyStr(codeItem.PK, codeItem.SK);
      if (table.has(mk) || table.has(ck)) {
        throw new ConditionalCheckFailedError('EVENT_OR_CODE_EXISTS');
      }
      table.set(mk, clone(meta));
      table.set(ck, clone(codeItem));
    },
    async updateEventTransactional(nextMeta, oldCode, newCodeItem) {
      const mk = keyStr(nextMeta.PK, nextMeta.SK);
      const existing = table.get(mk);
      if (!existing || existing.ownerSub !== nextMeta.ownerSub) {
        throw new ConditionalCheckFailedError('OWNER_MISMATCH');
      }
      if (newCodeItem && oldCode && oldCode !== newCodeItem.joinCode) {
        const nk = keyStr(newCodeItem.PK, newCodeItem.SK);
        if (table.has(nk)) throw new ConditionalCheckFailedError('CODE_IN_USE');
        const ok = Keys.codeIndex(oldCode);
        table.delete(keyStr(ok.PK, ok.SK));
        table.set(nk, clone(newCodeItem));
      }
      table.set(mk, clone(nextMeta));
    },
    async putEventMetaIfEpochMatches(item, expectedEpoch, expectedShowStatus) {
      const mk = keyStr(item.PK, item.SK);
      const existing = table.get(mk);
      if (!existing || existing.authorityEpoch !== expectedEpoch) {
        throw new ConditionalCheckFailedError('EPOCH_CONFLICT');
      }
      if (expectedShowStatus && existing.showStatus !== expectedShowStatus) {
        throw new ConditionalCheckFailedError('STATUS_CONFLICT');
      }
      table.set(mk, clone(item));
    },
    async claimSlotConditional(item, expectedPrevParticipantId) {
      const sk = keyStr(item.PK, item.SK);
      const existing = table.get(sk);
      if (expectedPrevParticipantId) {
        if (!existing || existing.participantId !== expectedPrevParticipantId) {
          throw new ConditionalCheckFailedError('SLOT_CHANGED');
        }
      } else if (existing && existing.status !== 'LEFT') {
        throw new ConditionalCheckFailedError('SLOT_ALREADY_CLAIMED');
      }
      table.set(sk, clone(item));
    },
    async updateSlotConditional(item, expectedParticipantId) {
      const sk = keyStr(item.PK, item.SK);
      const existing = table.get(sk);
      if (!existing || existing.participantId !== expectedParticipantId || existing.status !== 'ACTIVE') {
        throw new ConditionalCheckFailedError('SLOT_SESSION_REVOKED');
      }
      table.set(sk, clone(item));
    },
    async releaseSlotConditional(eventId, slot, expectedParticipantId, nowMs, expiresAt) {
      const k = Keys.slot(eventId, slot);
      const sk = keyStr(k.PK, k.SK);
      const existing = table.get(sk);
      if (!existing || existing.participantId !== expectedParticipantId) {
        throw new ConditionalCheckFailedError('SLOT_RELEASE_CONFLICT');
      }
      table.set(sk, { ...existing, status: 'LEFT', guestTokenHash: '', markerId: null, approvedPos: null, userSub: null, displayName: null, lastSeenAtMs: nowMs, expiresAt });
    },
    async putCameraSession(item) {
      const sk = keyStr(item.PK, item.SK);
      if (table.has(sk)) throw new ConditionalCheckFailedError('SESSION_EXISTS');
      table.set(sk, clone(item));
    },
    async getCameraSession(eventId, sessionId) {
      const k = Keys.cameraSession(eventId, sessionId);
      return clone(table.get(keyStr(k.PK, k.SK)) ?? null);
    },
    async getCameraSessions(eventId) {
      const prefix = `EVENT#${eventId}\u0000CAMSESS#`;
      const out = [];
      for (const [k, v] of table.entries()) {
        if (k.startsWith(prefix)) out.push(clone(v));
      }
      return out;
    },
    async pairCameraSessionConditional(eventId, sessionId, pairingCodeHash, cameraTokenHash, nowMs) {
      const k = Keys.cameraSession(eventId, sessionId);
      const sk = keyStr(k.PK, k.SK);
      const existing = table.get(sk);
      if (!existing || existing.status !== 'OPEN' || existing.pairingUsed || existing.pairingCodeHash !== pairingCodeHash || existing.expiresAtMs <= nowMs) {
        throw new ConditionalCheckFailedError('PAIRING_CONFLICT');
      }
      table.set(sk, { ...existing, pairingUsed: true, cameraTokenHash });
    },
    async closeCameraSession(eventId, sessionId) {
      const k = Keys.cameraSession(eventId, sessionId);
      const sk = keyStr(k.PK, k.SK);
      const existing = table.get(sk);
      if (existing) table.set(sk, { ...existing, status: 'CLOSED', cameraTokenHash: '' });
    },
    async updateCameraSessionSeqConditional(eventId, sessionId, nextSeq, scanAtMs, baselineAnchors) {
      const k = Keys.cameraSession(eventId, sessionId);
      const sk = keyStr(k.PK, k.SK);
      const existing = table.get(sk);
      if (!existing || existing.status !== 'OPEN' || existing.lastSeq >= nextSeq) {
        throw new ConditionalCheckFailedError('STALE_CAMERA_SEQ');
      }
      table.set(sk, {
        ...existing,
        lastSeq: nextSeq,
        lastScanAtMs: scanAtMs,
        ...(baselineAnchors !== undefined ? { baselineAnchors: clone(baselineAnchors) } : {}),
      });
    },
    async getMapDraft(eventId) {
      const k = Keys.mapDraft(eventId);
      return clone(table.get(keyStr(k.PK, k.SK)) ?? null);
    },
    async putMapDraft(item) {
      table.set(keyStr(item.PK, item.SK), clone(item));
    },
    async getMapVersion(eventId, version) {
      const k = Keys.mapVersion(eventId, version);
      return clone(table.get(keyStr(k.PK, k.SK)) ?? null);
    },
    async approveMapTransactional(nextMeta, expectedEpoch, expectedMapVersion, mapVersionItem, updatedSlots) {
      const mk = keyStr(nextMeta.PK, nextMeta.SK);
      const curMeta = table.get(mk);
      if (!curMeta || curMeta.authorityEpoch !== expectedEpoch || curMeta.mapVersion !== expectedMapVersion) {
        throw new ConditionalCheckFailedError('MAP_APPROVE_CONFLICT');
      }
      const vk = keyStr(mapVersionItem.PK, mapVersionItem.SK);
      if (table.has(vk)) throw new ConditionalCheckFailedError('MAP_VERSION_EXISTS');
      for (const s of updatedSlots) {
        const sk = keyStr(s.PK, s.SK);
        const curSlot = table.get(sk);
        if (!curSlot || curSlot.participantId !== s.participantId || curSlot.status !== 'ACTIVE') {
          throw new ConditionalCheckFailedError('SLOT_CHANGED');
        }
      }
      table.set(mk, clone(nextMeta));
      table.set(vk, clone(mapVersionItem));
      const dk = Keys.mapDraft(nextMeta.eventId);
      table.delete(keyStr(dk.PK, dk.SK));
      for (const s of updatedSlots) table.set(keyStr(s.PK, s.SK), clone(s));
    },
    async getUserProfile(sub) {
      const k = Keys.userProfile(sub);
      return clone(table.get(keyStr(k.PK, k.SK)) ?? null);
    },
    async putUserProfile(item) {
      table.set(keyStr(item.PK, item.SK), clone(item));
    },
    async listOrgEvents(ownerSub) {
      const prefix = `USER#${ownerSub}\u0000ORG_EVENT#`;
      const out = [];
      for (const [k, v] of table.entries()) {
        if (k.startsWith(prefix)) out.push(clone(v));
      }
      return out.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    },
    async putOrgEventSummary(_ownerSub, item) {
      table.set(keyStr(item.PK, item.SK), clone(item));
    },
    async scanOwnerEventsFallback(ownerSub) {
      const out = [];
      for (const [k, v] of table.entries()) {
        if (k.endsWith('\u0000META') && v?.ownerSub === ownerSub) out.push(clone(v));
      }
      return out.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    },
    async listUserJoinedEvents(sub) {
      const prefix = `USER#${sub}\u0000JOINED#`;
      const out = [];
      for (const [k, v] of table.entries()) {
        if (k.startsWith(prefix)) out.push(clone(v));
      }
      return out.sort((a, b) => b.joinedAtMs - a.joinedAtMs);
    },
    async putUserJoinedEvent(item) {
      table.set(keyStr(item.PK, item.SK), clone(item));
    },
    async deleteUserJoinedEvent(sub, eventId) {
      const k = Keys.userJoinedEvent(sub, eventId);
      table.delete(keyStr(k.PK, k.SK));
    },
  };
}

function makeEvent({ method = 'GET', path = '/health', body = undefined, token = null, jwtClaims = null, origin = 'http://localhost:5174' } = {}) {
  return {
    rawPath: path,
    headers: {
      origin,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    isBase64Encoded: false,
    requestContext: {
      http: { method, path },
      ...(jwtClaims ? { authorizer: { jwt: { claims: jwtClaims } } } : {}),
    },
  };
}

const ORG_OWNER = { sub: 'org-sub-1', 'cognito:groups': ['organizer'] };
const ORG_OTHER = { sub: 'org-sub-2', 'cognito:groups': ['organizer'] };
const PARTICIPANT_JWT = { sub: 'guest-sub-9', 'cognito:groups': ['participant'] };

describe('AWS DynamoDB-Backed HTTP Lambda Handler (all 15 scenarios)', () => {
  it('enforces Cognito organizer auth, event ownership, atomic 4-slot claims, full 60s lifecycle, STOP priority, expiry, and permanent exit', async () => {
    let clock = 1_800_000_000_000;
    const store = createInMemoryDynamoStore();
    const invoke = async (opts) => {
      // Simulate fresh stateless Lambda instance per call (zero process memory!)
      const h = createHttpHandler({
        store,
        nowFn: () => clock,
        allowedOrigins: ['http://localhost:5174', 'http://localhost:5175'],
      });
      const res = await h(makeEvent(opts));
      return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : {}, headers: res.headers };
    };

    // 0. Health & CORS
    const health = await invoke({ method: 'GET', path: '/health' });
    assert.equal(health.status, 200);
    assert.deepEqual(health.json, { status: 'healthy' });
    assert.equal(health.headers['access-control-allow-origin'], 'http://localhost:5174');

    // Unauthorized event creation blocked
    assert.equal((await invoke({ method: 'POST', path: '/events', body: { joinCode: '2027' } })).status, 403);
    assert.equal((await invoke({ method: 'POST', path: '/events', body: { joinCode: '2027' }, jwtClaims: PARTICIPANT_JWT })).status, 403);

    // Owner creates event 2027
    const created = await invoke({
      method: 'POST',
      path: '/events',
      jwtClaims: ORG_OWNER,
      body: { eventId: 'evt_winter_hacks_2027', joinCode: '2027', name: 'Winter Hacks 2027', venue: 'Main Hall' },
    });
    assert.equal(created.status, 201);

    // Resolve strict exact match
    assert.equal((await invoke({ method: 'POST', path: '/events/resolve', body: { code: 'SOL-2026' } })).status, 404);
    assert.equal((await invoke({ method: 'POST', path: '/events/resolve', body: { code: 'X2027Y' } })).status, 404);
    const resolved = await invoke({ method: 'POST', path: '/events/resolve', body: { code: '2027' } });
    assert.equal(resolved.status, 200);
    assert.equal(resolved.json.eventId, 'evt_winter_hacks_2027');

    // 1. Four simultaneous participant joins -> unique slots, initially unmapped at origin (0, 0)
    const joins = await Promise.all(
      [0, 1, 2, 3].map(() => invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/join', body: { code: '2027' } })),
    );
    for (const j of joins) assert.equal(j.status, 201);
    const slots = joins.map((j) => j.json.slot).sort();
    assert.deepEqual(slots, ['BL', 'BR', 'TL', 'TR']);
    assert.ok(joins.every((j) => j.json.u === 0 && j.json.v === 0));

    // Verify guest token is stored ONLY as SHA-256 hash in DynamoDB (never plaintext!)
    const rawSlot = await store.getSlot('evt_winter_hacks_2027', joins[0].json.slot);
    assert.notEqual(rawSlot.guestTokenHash, joins[0].json.guestToken);
    assert.equal(rawSlot.guestTokenHash.length, 64);

    // 2. Fifth participant rejection
    const fifth = await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/join', body: { code: '2027' } });
    assert.equal(fifth.status, 409);
    assert.equal(fifth.json.error, 'EVENT_FULL');

    // 3. Duplicate/repeat join preserves exact slot
    const g0 = joins[0].json;
    const dup = await invoke({
      method: 'POST',
      path: '/events/evt_winter_hacks_2027/join',
      body: { code: '2027', participantId: g0.participantId, guestToken: g0.guestToken },
    });
    assert.equal(dup.status, 200);
    assert.equal(dup.json.rejoined, true);
    assert.equal(dup.json.slot, g0.slot);

    // 4. Unauthorized control rejections (guest, participant JWT, non-owner organizer)
    assert.equal((await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/control/stop', token: g0.guestToken })).status, 403);
    assert.equal((await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/control/stop', jwtClaims: PARTICIPANT_JWT })).status, 403);
    assert.equal((await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/control/stop', jwtClaims: ORG_OTHER })).status, 403);

    // 5. NTP Clock Sync via GET /time
    const samples = [];
    for (let i = 0; i < 5; i++) {
      const t1 = clock - 2500;
      const tRes = await invoke({ method: 'GET', path: '/time' });
      clock += 18;
      const t4 = clock - 2500;
      samples.push(buildNtpSample(t1, tRes.json.serverRecvMs, tRes.json.serverSendMs, t4));
    }
    const sync = computeClockSyncEstimate(samples);
    assert.equal(sync.valid, true);

    // Controller assigns 4 distinct physical positions from initial (0, 0) -> Map v2
    const mapAssign = await invoke({
      method: 'POST',
      path: '/events/evt_winter_hacks_2027/maps/approve',
      jwtClaims: ORG_OWNER,
      body: {
        participants: Object.fromEntries(
          joins.map((j, idx) => [
            j.json.participantId,
            {
              participantId: j.json.participantId,
              u: idx % 2 === 0 ? 0.25 : 0.75,
              v: idx < 2 ? 0.25 : 0.75,
              mappingSource: 'MANUAL_GRID',
            },
          ]),
        ),
      },
    });
    assert.equal(mapAssign.status, 200);
    assert.equal(mapAssign.json.mapVersion, 2);

    // 6. Prepare -> Ready x4 -> Commit -> Simultaneous start
    const prep = await invoke({
      method: 'POST',
      path: '/events/evt_winter_hacks_2027/control/prepare',
      jwtClaims: ORG_OWNER,
      body: { manifest: DEFAULT_WINTER_SWEEP_MANIFEST },
    });
    assert.equal(prep.status, 200);
    const { epoch, showVersion } = prep.json;
    for (const j of joins) {
      const ack = await invoke({
        method: 'POST',
        path: '/events/evt_winter_hacks_2027/ready',
        token: j.json.guestToken,
        body: { epoch, showVersion, mapVersion: 2, uncertaintyMs: sync.uncertaintyMs },
      });
      assert.equal(ack.status, 200);
    }
    const commit = await invoke({
      method: 'POST',
      path: '/events/evt_winter_hacks_2027/control/commit',
      jwtClaims: ORG_OWNER,
      body: { epoch, showVersion, mapVersion: 2, leadTimeMs: 3000, leaseMs: 30000 },
    });
    assert.equal(commit.status, 200);
    assert.equal(commit.json.snapshot.readyCount, 4);

    // Duplicate PREPARE ignored during active COMMIT
    const dupPrep = await invoke({
      method: 'POST',
      path: '/events/evt_winter_hacks_2027/control/prepare',
      jwtClaims: ORG_OWNER,
      body: { manifest: DEFAULT_WINTER_SWEEP_MANIFEST },
    });
    assert.equal(dupPrep.json.ignored, true);

    // Distinct corner colors during active playback (5s after start)
    clock += 8000;
    const playSnap = (await invoke({ method: 'GET', path: '/events/evt_winter_hacks_2027/snapshot', token: g0.guestToken })).json;
    assert.equal(playSnap.showStatus, 'PLAYING');
    const hexes = new Set(
      playSnap.slots.map((s) => evaluateShowManifestAtTime(playSnap.manifest, s.u, s.v, estimateServerTimeMs(sync, clock - 2500)).hex),
    );
    assert.ok(hexes.size >= 2);

    // 7. Healthy playback beyond 30s (at 31s) with organizer renewal
    clock += 12_000;
    assert.equal((await invoke({
      method: 'POST',
      path: '/events/evt_winter_hacks_2027/control/renew',
      jwtClaims: ORG_OWNER,
      body: { epoch, showVersion, leaseMs: 30_000 },
    })).status, 200);

    clock += 14_000; // 31s into show!
    const snap31 = (await invoke({ method: 'GET', path: '/events/evt_winter_hacks_2027/snapshot', token: g0.guestToken })).json;
    assert.equal(snap31.showStatus, 'PLAYING');

    // 8. Completion at 60s
    await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/control/renew', jwtClaims: ORG_OWNER, body: { epoch, showVersion, leaseMs: 30_000 } });
    clock += 20_000;
    await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/control/renew', jwtClaims: ORG_OWNER, body: { epoch, showVersion, leaseMs: 30_000 } });
    clock += 10_000;
    const snapEnd = (await invoke({ method: 'GET', path: '/events/evt_winter_hacks_2027/snapshot', token: g0.guestToken })).json;
    assert.equal(snapEnd.showStatus, 'COMPLETED');

    // 9. STOP during countdown + delayed renew rejected
    const p2 = await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/control/prepare', jwtClaims: ORG_OWNER, body: { manifest: DEFAULT_WINTER_SWEEP_MANIFEST } });
    const c2 = await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/control/commit', jwtClaims: ORG_OWNER, body: { epoch: p2.json.epoch, showVersion: p2.json.showVersion, mapVersion: 2, leadTimeMs: 4000 } });
    assert.equal(c2.status, 200);
    const stopped = await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/control/stop', jwtClaims: ORG_OWNER });
    assert.equal(stopped.json.snapshot.showStatus, 'STOPPED');
    assert.equal((await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/control/renew', jwtClaims: ORG_OWNER, body: { epoch: p2.json.epoch, showVersion: p2.json.showVersion } })).status, 409);

    // 10. Expired lease enforced immediately (even before DynamoDB TTL deletion)
    const p3 = await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/control/prepare', jwtClaims: ORG_OWNER, body: { manifest: DEFAULT_WINTER_SWEEP_MANIFEST } });
    await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/control/commit', jwtClaims: ORG_OWNER, body: { epoch: p3.json.epoch, showVersion: p3.json.showVersion, mapVersion: 2, leadTimeMs: 1000, leaseMs: 10000 } });
    clock += 15_000;
    const lateRenew = await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/control/renew', jwtClaims: ORG_OWNER, body: { epoch: p3.json.epoch, showVersion: p3.json.showVersion } });
    assert.equal(lateRenew.status, 409);
    assert.equal(lateRenew.json.error, 'LEASE_ALREADY_EXPIRED');

    // Pure computeEffectiveShowState check
    const rawMeta = await store.getEventMeta('evt_winter_hacks_2027');
    assert.equal(computeEffectiveShowState(rawMeta, clock).showStatus, 'EXPIRED');

    // 11. Permanent local exit revokes guest token immediately & frees slot for explicit rejoin
    const exitRes = await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/leave', token: g0.guestToken });
    assert.equal(exitRes.status, 200);
    assert.equal(exitRes.json.releasedSlot, g0.slot);
    assert.equal((await invoke({ method: 'GET', path: '/events/evt_winter_hacks_2027/snapshot', token: g0.guestToken })).status, 403);

    const rejoinedNew = await invoke({ method: 'POST', path: '/events/evt_winter_hacks_2027/join', body: { code: '2027' } });
    assert.equal(rejoinedNew.status, 201);
    assert.equal(rejoinedNew.json.slot, g0.slot);
  });

  it('migrates camera sessions, unique marker allocation, observation validation, and immutable map approval to DynamoDB', async () => {
    const clock = 1_800_000_000_000;
    const store = createInMemoryDynamoStore();
    const invoke = async (opts) => {
      const h = createHttpHandler({
        store,
        nowFn: () => clock,
        allowedOrigins: ['https://main.example.amplifyapp.com'],
      });
      const res = await h(makeEvent({ origin: 'https://main.example.amplifyapp.com', ...opts }));
      return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : {}, headers: res.headers };
    };

    const ev = await invoke({
      method: 'POST',
      path: '/events',
      jwtClaims: ORG_OWNER,
      body: { eventId: 'evt_cam_aws', joinCode: 'CAM27', name: 'AWS Cam Test' },
    });
    assert.equal(ev.status, 201);

    // 4 phones join and receive unique central ArUco marker IDs 4..7
    const joins = [];
    for (let i = 0; i < 4; i++) {
      const j = await invoke({ method: 'POST', path: '/events/evt_cam_aws/join', body: { code: 'CAM27' } });
      assert.equal(j.status, 201);
      joins.push(j.json);
    }
    assert.deepEqual(joins.map((j) => j.markerId).sort((a, b) => a - b), [4, 5, 6, 7]);

    // Organizer opens camera session (JWT required)
    assert.equal((await invoke({ method: 'POST', path: '/events/evt_cam_aws/camera-sessions', body: {} })).status, 403);
    const camOpen = await invoke({
      method: 'POST',
      path: '/events/evt_cam_aws/camera-sessions',
      jwtClaims: ORG_OWNER,
      body: { zoneId: 'ZONE_A' },
    });
    assert.equal(camOpen.status, 201);
    const { sessionId, pairingCode } = camOpen.json;

    // Single-use pairing code succeeds once, rejects replay
    const pair1 = await invoke({
      method: 'POST',
      path: `/events/evt_cam_aws/camera-sessions/${sessionId}/pair`,
      body: { pairingCode },
    });
    assert.equal(pair1.status, 200);
    const camToken = pair1.json.cameraToken;
    const pairReplay = await invoke({
      method: 'POST',
      path: `/events/evt_cam_aws/camera-sessions/${sessionId}/pair`,
      body: { pairingCode },
    });
    assert.equal(pairReplay.status, 409);

    // Camera token fetches allocated markers
    const markers = await invoke({ method: 'GET', path: '/events/evt_cam_aws/markers', token: camToken });
    assert.equal(markers.status, 200);
    assert.equal(markers.json.markers.length, 4);

    // Observation batch rejects unknown & out-of-bounds, accepts valid 4 detections
    const obs = await invoke({
      method: 'POST',
      path: '/events/evt_cam_aws/maps/observations',
      token: camToken,
      body: {
        cameraSessionId: sessionId,
        idempotencyKey: 'batch-1',
        seq: 1,
        capturedAtMs: clock,
        cameraMeta: { facing: 'rear' },
        detections: [
          { markerId: 4, u: 0.18, v: 0.24, dwellFrames: 5, apparentAreaRatio: 0.01, uncertainty: 0.004 },
          { markerId: 5, u: 0.81, v: 0.22, dwellFrames: 5, apparentAreaRatio: 0.01, uncertainty: 0.004 },
          { markerId: 6, u: 0.21, v: 0.77, dwellFrames: 5, apparentAreaRatio: 0.01, uncertainty: 0.004 },
          { markerId: 7, u: 0.79, v: 0.74, dwellFrames: 5, apparentAreaRatio: 0.01, uncertainty: 0.004 },
          { markerId: 49, u: 0.5, v: 0.5, dwellFrames: 5 },
          { markerId: 8, u: 1.5, v: 0.5, dwellFrames: 5 },
        ],
      },
    });
    assert.equal(obs.status, 200);
    assert.equal(obs.json.draftMap.acceptedCount, 4);
    assert.equal(obs.json.draftMap.rejectedCount, 2);

    // Duplicate idempotencyKey skipped cleanly; stale seq rejected
    const dupBatch = await invoke({
      method: 'POST',
      path: '/events/evt_cam_aws/maps/observations',
      token: camToken,
      body: { cameraSessionId: sessionId, idempotencyKey: 'batch-1', seq: 1, detections: [] },
    });
    assert.equal(dupBatch.status, 200);
    assert.equal(dupBatch.json.skippedDuplicateBatch, true);

    const staleSeq = await invoke({
      method: 'POST',
      path: '/events/evt_cam_aws/maps/observations',
      token: camToken,
      body: { cameraSessionId: sessionId, idempotencyKey: 'batch-2', seq: 1, detections: [] },
    });
    assert.equal(staleSeq.status, 409);

    // Organizer snapshot (JWT) sees draft map
    const orgSnap = await invoke({ method: 'GET', path: '/events/evt_cam_aws/organizer/snapshot', jwtClaims: ORG_OWNER });
    assert.equal(orgSnap.status, 200);
    assert.equal(orgSnap.json.hasDraftMap, true);
    assert.equal(orgSnap.json.cameraSessionsCount, 1);

    // Approve immutable map v2 & verify draft clears and guest sees approved (u, v)
    const approved = await invoke({
      method: 'POST',
      path: '/events/evt_cam_aws/maps/approve',
      jwtClaims: ORG_OWNER,
      body: {},
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.json.mapVersion, 2);

    const orgSnapAfterApprove = await invoke({ method: 'GET', path: '/events/evt_cam_aws/organizer/snapshot', jwtClaims: ORG_OWNER });
    assert.equal(orgSnapAfterApprove.status, 200);
    assert.equal(orgSnapAfterApprove.json.hasDraftMap, false);
    assert.equal(orgSnapAfterApprove.json.draftMap, null);

    // Phone motion telemetry (/pose) marks moved slot stale and alerts organizer
    const poseMove = await invoke({
      method: 'POST',
      path: '/events/evt_cam_aws/pose',
      token: joins[0].guestToken,
      body: { motionState: 'TRANSLATING', trackingState: 'limited', positionStale: true, seq: 1 },
    });
    assert.equal(poseMove.status, 200);
    assert.equal(poseMove.json.positionStale, true);

    // Controller manual drag update of 1 moved phone preserves all other phones and clears stale flag -> v3
    const manualApprove = await invoke({
      method: 'POST',
      path: '/events/evt_cam_aws/maps/approve',
      jwtClaims: ORG_OWNER,
      body: {
        participants: {
          [joins[0].participantId]: {
            participantId: joins[0].participantId,
            u: 0.37,
            v: 0.41,
            mappingSource: 'MANUAL_GRID',
            uncertainty: 0.01,
          },
        },
      },
    });
    assert.equal(manualApprove.status, 200);
    assert.equal(manualApprove.json.mapVersion, 3);
    assert.equal(manualApprove.json.activeMap.participants[joins[0].participantId].u, 0.37);
    assert.equal(manualApprove.json.activeMap.participants[joins[1].participantId].u, 0.81);

    const guestSnap = await invoke({
      method: 'GET',
      path: '/events/evt_cam_aws/snapshot',
      token: joins[0].guestToken,
    });
    assert.equal(guestSnap.status, 200);
    assert.equal(guestSnap.json.mapVersion, 3);
    const slot0 = guestSnap.json.slots.find((s) => s.participantId === joins[0].participantId);
    assert.equal(slot0.u, 0.37);
    assert.equal(slot0.v, 0.41);
    assert.equal(slot0.positionStale, false);
    assert.equal(slot0.mappingSource, 'MANUAL_GRID');

    // Step-tracked forward movement updates approvedPos live without resetting show state
    const stepPose = await invoke({
      method: 'POST',
      path: '/events/evt_cam_aws/pose',
      token: joins[0].guestToken,
      body: {
        seq: 2,
        motionState: 'TRANSLATING',
        trackingState: 'normal',
        positionStale: false,
        arCapability: 'OPTICAL_IMU_FALLBACK',
        u: 0.37,
        v: 0.73,
        mappingSource: 'STEP_IMU_TRACKED',
      },
    });
    assert.equal(stepPose.status, 200);
    assert.equal(stepPose.json.u, 0.37);
    assert.equal(stepPose.json.v, 0.73);
    assert.equal(stepPose.json.positionStale, false);
    const movedSlot0 = stepPose.json.snapshot.slots.find((s) => s.participantId === joins[0].participantId);
    assert.equal(movedSlot0.u, 0.37);
    assert.equal(movedSlot0.v, 0.73);
    assert.equal(movedSlot0.mappingSource, 'STEP_IMU_TRACKED');

    // Anchor drift warning check (>0.025 normalized delta)
    await invoke({
      method: 'POST',
      path: '/events/evt_cam_aws/maps/observations',
      token: camToken,
      body: {
        schemaVersion: '1.0',
        eventId: 'evt_cam_aws',
        zoneId: 'ZONE_A',
        cameraSessionId: sessionId,
        idempotencyKey: 'anc-1',
        seq: 2,
        frame: 'view-normalized',
        anchors: [{ anchorId: 0, u: 0.1, v: 0.1 }],
        detections: [{ markerId: markers.json.markers[0].markerId, u: 0.37, v: 0.41, dwellFrames: 3 }],
      },
    });
    const driftObs = await invoke({
      method: 'POST',
      path: '/events/evt_cam_aws/maps/observations',
      token: camToken,
      body: {
        schemaVersion: '1.0',
        eventId: 'evt_cam_aws',
        zoneId: 'ZONE_A',
        cameraSessionId: sessionId,
        idempotencyKey: 'anc-2',
        seq: 3,
        frame: 'view-normalized',
        anchors: [{ anchorId: 0, u: 0.18, v: 0.1 }],
        detections: [{ markerId: markers.json.markers[0].markerId, u: 0.37, v: 0.41, dwellFrames: 3 }],
      },
    });
    assert.equal(driftObs.status, 200);
    assert.equal(driftObs.json.draftMap.anchorDriftDetected, true);
    await invoke({ method: 'POST', path: '/events/evt_cam_aws/maps/approve', jwtClaims: ORG_OWNER, body: {} });

    // Active map endpoint works for guest and rejects unauth
    assert.equal((await invoke({ method: 'GET', path: '/events/evt_cam_aws/maps/active' })).status, 403);
    assert.equal((await invoke({ method: 'GET', path: '/events/evt_cam_aws/maps/active', token: joins[0].guestToken })).status, 200);

    // Mid-show map overwrite blocked with 409 SHOW_ACTIVE_WAIT_BOUNDARY
    const prep = await invoke({ method: 'POST', path: '/events/evt_cam_aws/control/prepare', jwtClaims: ORG_OWNER, body: {} });
    assert.equal(prep.status, 200);
    const commit = await invoke({
      method: 'POST',
      path: '/events/evt_cam_aws/control/commit',
      jwtClaims: ORG_OWNER,
      body: { epoch: prep.json.epoch, showVersion: prep.json.showVersion, mapVersion: 4 },
    });
    assert.equal(commit.status, 200);
    const blockedApprove = await invoke({
      method: 'POST',
      path: '/events/evt_cam_aws/maps/approve',
      jwtClaims: ORG_OWNER,
      body: {},
    });
    assert.equal(blockedApprove.status, 409);
    assert.equal(blockedApprove.json.error, 'SHOW_ACTIVE_WAIT_BOUNDARY');

    // Close camera session & verify camera token revoked
    assert.equal((await invoke({ method: 'POST', path: `/events/evt_cam_aws/camera-sessions/${sessionId}/close`, token: camToken })).status, 200);
    assert.equal((await invoke({ method: 'GET', path: '/events/evt_cam_aws/markers', token: camToken })).status, 403);
  });

  it('updates newly joined QR participant positions and colors live on /pose without requiring prior manual mapping', async () => {
    let clock = 1_800_000_000_000;
    const store = createInMemoryDynamoStore();
    const invoke = async (opts) => {
      const h = createHttpHandler({
        store,
        nowFn: () => clock,
        allowedOrigins: ['*'],
      });
      const res = await h(makeEvent({ origin: 'http://192.168.1.50:5174', ...opts }));
      return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : {}, headers: res.headers };
    };

    await invoke({
      method: 'POST',
      path: '/events',
      jwtClaims: ORG_OWNER,
      body: { eventId: 'evt_live_move', joinCode: 'MOVE27', name: 'Live Move Show' },
    });

    const joined = await invoke({
      method: 'POST',
      path: '/events/evt_live_move/join',
      body: { code: 'MOVE27' },
    });
    assert.equal(joined.status, 201);
    assert.equal(joined.json.u, 0);
    assert.equal(joined.json.v, 0);
    assert.equal(joined.headers['access-control-allow-origin'], '*');

    // Relative move straight after QR join (previously blocked at (0,0)!)
    const relMove = await invoke({
      method: 'POST',
      path: '/events/evt_live_move/pose',
      token: joined.json.guestToken,
      body: { seq: 1, deltaU: 0.2, deltaV: -0.2, motionState: 'TRANSLATING', mappingSource: 'WEB_SENSOR_TRACKED' },
    });
    assert.equal(relMove.status, 200);
    assert.equal(relMove.json.u, 0.7);
    assert.equal(relMove.json.v, 0.3);
    assert.equal(relMove.json.mappingSource, 'WEB_SENSOR_TRACKED');
    assert.equal(relMove.json.positionStale, false);

    // Start spatial STAGE_ZONES show and verify movement updates organizer snapshot + evaluated color live
    const prep = await invoke({
      method: 'POST',
      path: '/events/evt_live_move/control/prepare',
      jwtClaims: ORG_OWNER,
      body: {
        manifest: {
          title: 'Zones',
          durationMs: 60_000,
          timeline: [{ id: 'z1', effect: 'STAGE_ZONES', offsetMs: 0, durationMs: 60_000, palette: ['#0E2447', '#3B82F6', '#FF6848'] }],
        },
      },
    });
    await invoke({
      method: 'POST',
      path: '/events/evt_live_move/ready',
      token: joined.json.guestToken,
      body: { epoch: prep.json.epoch, showVersion: prep.json.showVersion, mapVersion: 1, uncertaintyMs: 5 },
    });
    await invoke({
      method: 'POST',
      path: '/events/evt_live_move/control/commit',
      jwtClaims: ORG_OWNER,
      body: { epoch: prep.json.epoch, showVersion: prep.json.showVersion, mapVersion: 1, leadTimeMs: 500, leaseMs: 30_000 },
    });
    clock += 1_000;

    const snapBefore = (await invoke({ method: 'GET', path: '/events/evt_live_move/organizer/snapshot', jwtClaims: ORG_OWNER })).json;
    const slotBefore = snapBefore.slots.find((s) => s.participantId === joined.json.participantId);
    const colorBefore = evaluateShowManifestAtTime(snapBefore.manifest, slotBefore.u, slotBefore.v, clock).hex;

    // Move across the entire stage (>0.45 distance) to bottom-left zone
    const crossMove = await invoke({
      method: 'POST',
      path: '/events/evt_live_move/pose',
      token: joined.json.guestToken,
      body: { seq: 2, u: 0.15, v: 0.85, motionState: 'TRANSLATING', mappingSource: 'GEO_RELATIVE' },
    });
    assert.equal(crossMove.status, 200);
    assert.equal(crossMove.json.u, 0.15);
    assert.equal(crossMove.json.v, 0.85);
    assert.equal(crossMove.json.mappingSource, 'GEO_RELATIVE');

    const snapAfter = (await invoke({ method: 'GET', path: '/events/evt_live_move/organizer/snapshot', jwtClaims: ORG_OWNER })).json;
    const slotAfter = snapAfter.slots.find((s) => s.participantId === joined.json.participantId);
    assert.equal(slotAfter.u, 0.15);
    assert.equal(slotAfter.v, 0.85);
    assert.equal(snapAfter.showStatus, 'PLAYING');
    const colorAfter = evaluateShowManifestAtTime(snapAfter.manifest, slotAfter.u, slotAfter.v, clock).hex;
    assert.notEqual(colorBefore, colorAfter);
  });

  it('supports real user & organizer profiles (/me, /events, /me/events/join) with multi-tenant owner isolation', async () => {
    let clock = 1_800_000_000_000;
    const store = createInMemoryDynamoStore();
    const invoke = async (opts) => {
      const h = createHttpHandler({
        store,
        nowFn: () => clock,
        allowedOrigins: ['http://localhost:5174', 'http://localhost:5175'],
      });
      const res = await h(makeEvent(opts));
      return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : {} };
    };

    const orgAClaims = { sub: 'org-alice', email: 'alice@example.com', name: 'Alice Org', 'cognito:groups': ['organizer'] };
    const orgBClaims = { sub: 'org-bob', email: 'bob@example.com', name: 'Bob Org', 'cognito:groups': ['organizer'] };
    const userClaims = { sub: 'user-maya', email: 'maya@example.com', name: 'Maya Attendee', 'cognito:groups': ['participant'] };

    // Unauthenticated /me blocked; participant GET /events blocked
    assert.equal((await invoke({ path: '/me' })).status, 403);
    assert.equal((await invoke({ path: '/events', jwtClaims: userClaims })).status, 403);

    // Organizer Alice creates an event
    const created = await invoke({
      method: 'POST',
      path: '/events',
      jwtClaims: orgAClaims,
      body: { eventId: 'evt_alice_1', joinCode: 'ALICE99', name: 'Alice Light Show', venue: 'Main Plaza' },
    });
    assert.equal(created.status, 201);

    // Organizer Bob sees ONLY his own events (0), NEVER Alice's event
    const bobEvents = await invoke({ path: '/events', jwtClaims: orgBClaims });
    assert.equal(bobEvents.status, 200);
    assert.equal(bobEvents.json.events.length, 0);
    assert.equal((await invoke({ path: '/events/evt_alice_1/organizer/snapshot', jwtClaims: orgBClaims })).status, 403);

    // Alice sees her event in GET /events and GET /me
    const aliceEvents = await invoke({ path: '/events', jwtClaims: orgAClaims });
    assert.equal(aliceEvents.status, 200);
    assert.equal(aliceEvents.json.events.length, 1);
    assert.equal(aliceEvents.json.events[0].eventId, 'evt_alice_1');

    // Attendee Maya signs in, updates her display name, and joins via /me/events/{id}/join
    const putMe = await invoke({
      method: 'PUT',
      path: '/me',
      jwtClaims: userClaims,
      body: { displayName: 'Maya P.' },
    });
    assert.equal(putMe.status, 200);
    assert.equal(putMe.json.profile.displayName, 'Maya P.');

    const joinedMe = await invoke({
      method: 'POST',
      path: '/me/events/evt_alice_1/join',
      jwtClaims: userClaims,
      body: { code: 'ALICE99' },
    });
    assert.equal(joinedMe.status, 201);
    assert.equal(joinedMe.json.displayName, 'Maya P.');

    // /me remembers Maya's active event
    const meSnap = await invoke({ path: '/me', jwtClaims: userClaims });
    assert.equal(meSnap.status, 200);
    assert.equal(meSnap.json.joinedEvents.length, 1);
    assert.equal(meSnap.json.joinedEvents[0].eventId, 'evt_alice_1');

    // Organizer snapshot displays Maya's real displayName without exposing email/sub
    const orgView = await invoke({ path: '/events/evt_alice_1/organizer/snapshot', jwtClaims: orgAClaims });
    assert.equal(orgView.status, 200);
    const mayaSlot = orgView.json.slots.find((s) => s.participantId === joinedMe.json.participantId);
    assert.equal(mayaSlot.displayName, 'Maya P.');
    assert.equal(mayaSlot.email, undefined);

    // Re-joining from another device resumes the same slot instead of taking a 2nd slot
    const resumeRes = await invoke({
      method: 'POST',
      path: '/me/events/evt_alice_1/join',
      jwtClaims: userClaims,
      body: { code: 'ALICE99' },
    });
    assert.equal(resumeRes.status, 200);
    assert.equal(resumeRes.json.slot, joinedMe.json.slot);
    assert.equal(resumeRes.json.rejoined, true);

    // Non-ConfirmSignUp triggers are no-ops in postConfirmHandler
    const untouched = await postConfirmHandler({
      triggerSource: 'PostConfirmation_ConfirmForgotPassword',
      userPoolId: 'p',
      userName: 'u',
    });
    assert.equal(untouched.triggerSource, 'PostConfirmation_ConfirmForgotPassword');
  });
});
