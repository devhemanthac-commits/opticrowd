import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  InMemoryMockBackend,
  OptiCrowdCoreEngine,
  PROTOCOL_LIMITS,
  PlaybackAuthorityGuard,
  canTransitionEvent,
  canTransitionShow,
  computeClockSyncEstimate,
  computeFullJitterBackoffMs,
  decodeCompactCommand,
  encodeCompactCommand,
  estimateServerTimeMs,
  evaluateShowManifestAtTime,
  planZoneBatches,
  previewShowManifestAtTime,
  shouldProactivelyRotateWebSocket,
  shouldSendIdleHeartbeat,
  validateAiShowDraft,
  type ArUcoDetection,
  type CameraObservationBatch,
  type CommitControlMsg,
  type PrepareControlMsg,
  type ShowManifest,
  type StopControlMsg,
} from '../src/index.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(
  readFileSync(resolve(__dirname, '../../assumed-sensor-fixtures.json'), 'utf-8'),
);

describe('NTP Clock Sync, Wire Codec & Resilience', () => {
  it('rejects 92ms asymmetric spike and matches true simulated offset within 1ms', () => {
    const sync = computeClockSyncEstimate(fixtures.clockSyncDiagnostics.samples);
    assert.equal(sync.valid, true);
    assert.equal(sync.bestRttMs, 26);
    assert.equal(sync.uncertaintyMs, 13);
    assert.ok(sync.rejectedSamples >= 1);
    const err = Math.abs(sync.clockOffsetMs - fixtures.clockSyncDiagnostics.trueSimulatedServerMinusClientMs);
    assert.ok(err <= 1.0, `Expected <=1ms error, got ${err}ms`);
    assert.equal(estimateServerTimeMs(sync, 1000), 1000 + sync.clockOffsetMs);
  });

  it('encodes compact WS control messages well below bandwidth budget', () => {
    const prep: PrepareControlMsg = {
      t: 'PREPARE', v: 1, e: 2, s: 1, m: 1, u: 'shows/e1/1.json', h: 'a1b2c3d4', l: 1797616830000,
    };
    const commit: CommitControlMsg = {
      t: 'COMMIT', v: 1, e: 2, s: 1, ts: 1797616805000, l: 1797616830000,
    };
    const stop: StopControlMsg = { t: 'STOP', v: 1, e: 3, x: 1 };

    const prepRaw = encodeCompactCommand(prep);
    const commitRaw = encodeCompactCommand(commit);
    const stopRaw = encodeCompactCommand(stop);

    assert.ok(prepRaw.length <= 160);
    assert.ok(commitRaw.length <= 100);
    assert.ok(stopRaw.length <= 60);
    assert.deepEqual(decodeCompactCommand(stopRaw), stop);
    assert.equal(decodeCompactCommand('{"t":"BOGUS","v":1,"e":1}'), null);
  });

  it('guarantees STOP kills delayed stale COMMIT, supports late fast-forward & local Exit', () => {
    const guard = new PlaybackAuthorityGuard();
    const now = 100_000;

    assert.equal(
      guard.applyCommand({ t: 'PREPARE', v: 1, e: 1, s: 1, m: 1, u: 'm', h: 'h', l: now + 20_000 }, now).accepted,
      true,
    );
    // Late COMMIT (arrives 800ms after startAtMs) -> accepted with fast-forward
    const late = guard.applyCommand({ t: 'COMMIT', v: 1, e: 1, s: 1, ts: now - 800, l: now + 20_000 }, now);
    assert.equal(late.accepted, true);
    assert.ok(late.reason.includes('LATE_JOIN_FAST_FORWARD:800ms'));
    assert.equal(guard.isLeaseActive(now + 10_000), true);
    assert.equal(guard.isLeaseActive(now + 25_000), false); // lease expired!

    // High-priority STOP bumps epoch to 2
    assert.equal(guard.applyCommand({ t: 'STOP', v: 1, e: 2, x: 1 }, now + 1000).action, 'STOPPED');
    // Delayed COMMIT from old epoch 1 MUST be rejected
    const stale = guard.applyCommand({ t: 'COMMIT', v: 1, e: 1, s: 1, ts: now + 2000, l: now + 25_000 }, now + 1100);
    assert.equal(stale.accepted, false);
    assert.equal(stale.reason, 'STALE_AUTHORITY_EPOCH');

    // Local exit overrides even higher epoch STOP/PREPARE
    guard.triggerLocalExit();
    assert.equal(
      guard.applyCommand({ t: 'PREPARE', v: 1, e: 9, s: 2, m: 1, u: 'm', h: 'h', l: now + 30_000 }, now + 1200).accepted,
      false,
    );
  });

  it('enforces 2h WS rotation, 10m heartbeat, jitter backoff, state machines & zone batching', () => {
    assert.equal(shouldProactivelyRotateWebSocket(0, PROTOCOL_LIMITS.wsProactiveReconnectMs), true);
    assert.equal(shouldSendIdleHeartbeat(0, PROTOCOL_LIMITS.wsIdleHeartbeatMs), true);
    assert.equal(computeFullJitterBackoffMs(2, 250, 15_000, () => 0.5), 500);
    assert.equal(canTransitionEvent('CLOSED', 'OPEN'), false);
    assert.equal(canTransitionShow('DRAFT', 'PLAYING'), false);

    const batches = planZoneBatches(
      [
        { zoneId: 'A', connectionId: 'c1' },
        { zoneId: 'A', connectionId: 'c2' },
        { zoneId: 'A', connectionId: 'c3' },
        { zoneId: 'B', connectionId: 'c4' },
      ],
      2,
    );
    assert.equal(batches.get('A')?.length, 2);
    assert.equal(batches.get('B')?.length, 1);
  });

  it('rejects duplicate PREPARE during COMMIT, unprepared epoch COMMIT, expired PREPARE, delayed RENEW & DRAFT rendering', () => {
    const guard = new PlaybackAuthorityGuard();
    const now = 500_000;

    // Prepare epoch 1 with 10s prepare window
    assert.equal(
      guard.applyCommand({ t: 'PREPARE', v: 1, e: 1, s: 1, m: 1, u: 'u', h: 'h', l: now + 10_000 }, now).action,
      'PREPARED',
    );
    // Unprepared higher-epoch COMMIT must be rejected
    const badEpoch = guard.applyCommand({ t: 'COMMIT', v: 1, e: 2, s: 1, ts: now + 1000, l: now + 20_000 }, now);
    assert.equal(badEpoch.accepted, false);
    assert.equal(badEpoch.reason, 'COMMIT_EPOCH_NOT_PREPARED');

    // Valid COMMIT matching prepared epoch 1
    assert.equal(
      guard.applyCommand({ t: 'COMMIT', v: 1, e: 1, s: 1, ts: now + 1000, l: now + 20_000 }, now).action,
      'COMMITTED',
    );
    // Duplicate PREPARE during active COMMIT MUST NOT cancel playback
    const dupPrep = guard.applyCommand({ t: 'PREPARE', v: 1, e: 1, s: 1, m: 1, u: 'u', h: 'h', l: now + 25_000 }, now + 500);
    assert.equal(dupPrep.accepted, false);
    assert.equal(dupPrep.reason, 'DUPLICATE_PREPARE_ACTIVE_COMMIT');
    assert.equal(guard.isLeaseActive(now + 1000), true);

    // Delayed RENEW after expiry MUST NOT revive lease
    const expiredRenew = guard.applyCommand({ t: 'RENEW', v: 1, e: 1, s: 1, l: now + 45_000 }, now + 25_000);
    assert.equal(expiredRenew.accepted, false);
    assert.equal(expiredRenew.reason, 'LEASE_ALREADY_EXPIRED');
    assert.equal(guard.isLeaseActive(now + 25_000), false);

    // COMMIT after expired PREPARE window must be rejected
    const g2 = new PlaybackAuthorityGuard();
    g2.applyCommand({ t: 'PREPARE', v: 1, e: 1, s: 1, m: 1, u: 'u', h: 'h', l: now + 5_000 }, now);
    const expiredCommit = g2.applyCommand({ t: 'COMMIT', v: 1, e: 1, s: 1, ts: now + 6_000, l: now + 25_000 }, now + 6_000);
    assert.equal(expiredCommit.accepted, false);
    assert.equal(expiredCommit.reason, 'PREPARE_WINDOW_EXPIRED');

    // Renderer rejects DRAFT/PREPARED live playback, allows preview helper, and respects lower maxBrightness override
    const draftManifest: ShowManifest = {
      schemaVersion: '1.1',
      eventId: 'e1',
      showVersion: 1,
      mapVersion: 1,
      title: 'Draft Sweep',
      status: 'DRAFT',
      authorityEpoch: 1,
      startAtMs: now,
      durationMs: 60_000,
      leaseUntilMs: now + 30_000,
      assetHashes: {},
      timeline: [{ id: 's1', effect: 'SOLID', offsetMs: 0, durationMs: 60_000, palette: ['#FFFFFF'] }],
      safetyProfile: { maxBrightness: 0.9, maxTransitionHz: 2.0, reducedMotion: false },
      reducedMotionFallback: { effect: 'SOLID', palette: ['#D93B25'] },
      requiresHumanApproval: false,
    };
    assert.equal(evaluateShowManifestAtTime(draftManifest, 0.5, 0.5, now + 1000).reason, 'SHOW_DRAFT');
    assert.equal(
      evaluateShowManifestAtTime({ ...draftManifest, status: 'PREPARED' }, 0.5, 0.5, now + 1000).reason,
      'SHOW_PREPARED',
    );
    assert.equal(previewShowManifestAtTime(draftManifest, 0.5, 0.5, now + 1000).reason, 'PLAYING');

    const liveFull = evaluateShowManifestAtTime(
      { ...draftManifest, status: 'COMMITTED' },
      0.5, 0.5, now + 1000,
    );
    const liveDim = evaluateShowManifestAtTime(
      { ...draftManifest, status: 'COMMITTED' },
      0.5, 0.5, now + 1000,
      { safetyProfile: { maxBrightness: 0.35, maxTransitionHz: 2.0, reducedMotion: false } },
    );
    assert.ok(liveDim.color.r < liveFull.color.r, 'Device low-power limit must tighten manifest brightness');
  });
});

describe('AI Show Draft Validator', () => {
  it('accepts valid safe draft and keeps requiresHumanApproval=true', () => {
    const res = validateAiShowDraft(
      {
        title: 'Winter Celebration',
        totalDurationMs: 45_000,
        timeline: [
          {
            effect: 'SNOWFALL',
            offsetMs: 0,
            durationMs: 30_000,
            palette: ['#09132B', '#FFFFFF'],
            parameters: { speedHz: 0.4, seed: 7 },
          },
          {
            effect: 'COUNTDOWN',
            offsetMs: 30_000,
            durationMs: 15_000,
            palette: ['#09132B', '#FFD60A'],
            parameters: { countdownFrom: 5 },
          },
        ],
        safetyProfile: { maxBrightness: 0.85, maxTransitionHz: 1.5, reducedMotion: false },
        reducedMotionFallback: { effect: 'SOLID', palette: ['#4540C7'] },
      },
      { eventId: 'evt1', showVersion: 1, mapVersion: 1, mappedPhoneCount: 4, authorityEpoch: 1 },
    );
    assert.equal(res.valid, true);
    assert.equal(res.sanitizedManifestDraft?.status, 'DRAFT');
    assert.equal(res.sanitizedManifestDraft?.requiresHumanApproval, true);
  });

  it('rejects prompt-injected commands, strobes > 2.5Hz, and unknown effects', () => {
    const res = validateAiShowDraft(
      {
        title: 'Unsafe',
        totalDurationMs: 10_000,
        autoApprove: true,
        sendLiveCommand: 'NOW',
        timeline: [
          {
            effect: 'LASER_STROBE',
            offsetMs: 0,
            durationMs: 10_000,
            palette: ['#FFFFFF'],
            parameters: { speedHz: 12 },
          },
        ],
        safetyProfile: { maxTransitionHz: 12 },
      },
      { eventId: 'evt1', showVersion: 1, mapVersion: 1, mappedPhoneCount: 4, authorityEpoch: 1 },
    );
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('autoApprove')));
    assert.ok(res.errors.some((e) => e.includes('maxTransitionHz')));
    assert.ok(res.errors.some((e) => e.includes('LASER_STROBE')));
  });
});

describe('End-to-End 4-Phone Core Engine Flow', () => {
  it('runs create -> join -> optical scan -> approve map -> AI draft -> approve -> prepare -> commit -> preview -> stop', async () => {
    const backend = new InMemoryMockBackend();
    const engine = new OptiCrowdCoreEngine(backend);
    engine.registerZone({
      ...fixtures.zoneAndAnchors,
      boundsMeters: { minX: -2, maxX: 2, minY: -1, maxY: 2, minZ: -4, maxZ: -1 },
    });

    const t0 = 1797616800000;
    await engine.createAndOpenEvent('evt_winter_hacks_2027', 'Winter Hacks', 'Main Hall', '2027', t0);

    // Join 4 real phones -> allocated markerIds 4, 5, 6, 7
    const ids = ['p1', 'p2', 'p3', 'p4'];
    const markerMap = new Map<number, string>();
    for (let i = 0; i < ids.length; i++) {
      const joined = await engine.joinParticipant('evt_winter_hacks_2027', 'ZONE_A', ids[i]!, t0, `conn_${i}`);
      markerMap.set(joined.markerId, ids[i]!);
    }

    // Remap assumed clean 4-phone detections to the leased markerIds 4..7
    const clean = fixtures.opticalDetections_viewNormalized.clean4PhoneDetections as ArUcoDetection[];
    const mappedDetections: ArUcoDetection[] = clean.map((d, idx) => ({ ...d, markerId: 4 + idx }));

    const batch: CameraObservationBatch = {
      schemaVersion: '1.1',
      idempotencyKey: 'e2e-batch-1',
      eventId: 'evt_winter_hacks_2027',
      zoneId: 'ZONE_A',
      cameraSessionId: 'cam_e2e',
      seq: 1,
      capturedAtMs: t0 + 100,
      frame: 'view-normalized',
      captureMode: 'SNAPSHOT',
      cameraMeta: { widthPx: 1920, heightPx: 1080, facing: 'rear', deviceOrientationDeg: 0 },
      anchors: [],
      detections: mappedDetections,
    };

    const scan = await engine.ingestCameraObservationBatch(batch, t0 + 150);
    assert.equal(scan.accepted.length, 4);

    // Approve immutable mapVersion 1
    const map = await engine.approveMapVersion('evt_winter_hacks_2027', 'ZONE_A', 'prajwal', t0 + 300);
    assert.equal(map.mapVersion, 1);
    assert.equal(map.participantCount, 4);

    // Validate AI wave draft -> strictly DRAFT
    const ai = await engine.stageValidatedAiDraft('evt_winter_hacks_2027', {
      title: 'Opening Wave',
      totalDurationMs: 15_000,
      timeline: [
        { effect: 'WAVE', offsetMs: 0, durationMs: 15_000, palette: ['#09132B', '#4540C7', '#FFFFFF'], parameters: { speedHz: 0.5 } },
      ],
    });
    assert.equal(ai.valid, true);
    assert.equal(ai.sanitizedManifestDraft?.status, 'DRAFT');

    // Explicit human approval -> prepare -> commit (+2s lead)
    const approved = await engine.approveShowManifest('evt_winter_hacks_2027', 1, 'prajwal', t0 + 500);
    assert.equal(approved.status, 'APPROVED');

    await engine.prepareShow('evt_winter_hacks_2027', 1, t0 + 600);
    const commit = await engine.commitShow('evt_winter_hacks_2027', 1, t0 + 900, 2_000);
    const committedManifest = await backend.getShowManifest('evt_winter_hacks_2027', 1);
    assert.ok(committedManifest);

    // Evaluate actual mapped preview during live wave
    const frame = engine.evaluatePreviewFrame(map, committedManifest, commit.ts + 500);
    assert.equal(frame.length, 4);
    assert.ok(frame.every((px) => px.reason === 'PLAYING'));

    // Emergency STOP bumps epoch to 2
    const stop = await engine.stopShow('evt_winter_hacks_2027', commit.ts + 1000);
    assert.equal(stop.e, 2);
    assert.ok(backend.getSentMessages().length >= 3);
  });
});
