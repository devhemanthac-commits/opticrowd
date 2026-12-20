import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MarkerPoolAllocator,
  OpticalStabilizer,
  ZoneHysteresisTracker,
  assertSameFrame,
  classifyImuMotion,
  computeCentroidNorm,
  computePolygonAreaNorm,
  computeRollDeg,
  convertARPointToOpenCv,
  convertOpenCvPointToAR,
  isUnitQuaternion,
  isValidConvexQuad,
  projectGlobalARToViewNormalized,
  quaternionAngleDeg,
  validateAndTransformPose,
  validateCameraObservationBatch,
  type ArUcoDetection,
  type CameraObservationBatch,
  type Native6DoFPoseUpdate,
  type ZoneDefinition,
} from '../src/index.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(
  readFileSync(resolve(__dirname, '../../assumed-sensor-fixtures.json'), 'utf-8'),
);

describe('Spatial Math & Frame Guards', () => {
  it('blocks mixing global-meters with view-normalized coordinates', () => {
    assert.doesNotThrow(() => assertSameFrame('view-normalized', 'view-normalized', 'test'));
    assert.throws(() => assertSameFrame('global-meters', 'view-normalized', 'test'), /Never mix units/);
  });

  it('converts OpenCV <-> ARCore/ARKit handedness explicitly via diag(1,-1,-1)', () => {
    const ar = { x: 0.6, y: 0.35, z: -2.5 };
    const cv = convertARPointToOpenCv(ar);
    assert.deepEqual(cv, { x: 0.6, y: -0.35, z: 2.5 });
    assert.deepEqual(convertOpenCvPointToAR(cv), ar);
  });

  it('projects ARCore/ARKit 3D point into 16:9 normalized view coordinates', () => {
    const { intrinsics, widthPx, heightPx } = fixtures.cameraCalibration;
    const centerUv = projectGlobalARToViewNormalized({ x: 0, y: 0, z: -2.5 }, intrinsics, widthPx, heightPx);
    assert.ok(centerUv);
    assert.ok(Math.abs(centerUv[0] - 0.5) < 1e-6);
    assert.ok(Math.abs(centerUv[1] - 0.5) < 1e-6);
    // Point behind camera (+Z in ARCore) must return null
    assert.equal(projectGlobalARToViewNormalized({ x: 0, y: 0, z: 2.5 }, intrinsics, widthPx, heightPx), null);
  });

  it('verifies exact geometry of assumed-sensor-fixtures.json ArUco markers', () => {
    const { widthPx, heightPx } = fixtures.cameraCalibration;
    for (const det of fixtures.opticalDetections_viewNormalized.clean4PhoneDetections) {
      assert.equal(isValidConvexQuad(det.corners), true);
      const [u, v] = computeCentroidNorm(det.corners);
      assert.ok(Math.abs(u - det.u) < 1e-4);
      assert.ok(Math.abs(v - det.v) < 1e-4);
      const area = computePolygonAreaNorm(det.corners);
      assert.ok(Math.abs(area - det.apparentAreaRatio) < 1e-4);
      const roll = computeRollDeg(det.corners, widthPx, heightPx);
      assert.ok(Math.abs(roll - det.rollDeg) < 0.1);
    }
  });

  it('validates unit quaternions and rejects degenerate ones', () => {
    for (const pose of fixtures.native6DoFPoses_globalMeters) {
      assert.equal(isUnitQuaternion(pose.orientationQuat), true);
    }
    assert.equal(isUnitQuaternion({ x: 1, y: 1, z: 1, w: 1 }), false);
    assert.equal(quaternionAngleDeg({ x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0, w: 1 }), 0);
  });
});

describe('Optical ArUco Pool, Stabilization & Validation', () => {
  it('allocates unique non-anchor marker IDs and recycles after release', () => {
    const pool = new MarkerPoolAllocator('DICT_4X4_50', [0, 1, 2, 3]);
    const a = pool.allocate('evt1', 'ZONE_A', 'p1', 1, 1000);
    const b = pool.allocate('evt1', 'ZONE_A', 'p2', 1, 1000);
    assert.ok(a && b);
    assert.equal(a.markerId, 4); // skips reserved anchors 0..3
    assert.equal(b.markerId, 5);
    assert.equal(pool.resolveParticipantId('evt1', 'ZONE_A', 4, 1001), 'p1');
    pool.releaseAfterMapped('evt1', 'p1');
    assert.equal(pool.resolveParticipantId('evt1', 'ZONE_A', 4, 1002), null);
    const c = pool.allocate('evt1', 'ZONE_A', 'p3', 2, 1003);
    assert.equal(c?.markerId, 4); // safely reused
  });

  it('stabilizes multi-frame median detections and rejects duplicates in frame', () => {
    const stab = new OpticalStabilizer({ minFrames: 3, windowSize: 5, deadbandNorm: 0.015 });
    const base = fixtures.opticalDetections_viewNormalized.clean4PhoneDetections[0] as ArUcoDetection;

    // Frame 1 & 2: below minFrames
    assert.equal(stab.ingestFrame([base]).stabilized.length, 0);
    assert.equal(stab.ingestFrame([{ ...base, u: base.u + 0.002 }]).stabilized.length, 0);
    // Frame 3: emits median (ignores outlier spike at +0.05)
    const f3 = stab.ingestFrame([{ ...base, u: base.u + 0.05 }]);
    assert.equal(f3.stabilized.length, 1);
    assert.ok(Math.abs(f3.stabilized[0]!.u - (base.u + 0.002)) < 1e-4);

    // Duplicate ID in same frame is flagged & dropped
    const dupRes = stab.ingestFrame([base, { ...base, u: 0.6 }]);
    assert.deepEqual(dupRes.duplicateMarkerIds, [base.markerId]);
    assert.equal(dupRes.stabilized.length, 0);
  });

  it('accepts clean 4 phones, rejects IPPE flip/glare/clipped/duplicates, and warns on front-cam mirror & anchor shift', () => {
    const clean = fixtures.opticalDetections_viewNormalized.clean4PhoneDetections as ArUcoDetection[];
    const bad = fixtures.opticalDetections_viewNormalized.edgeCaseRejectedDetections as ArUcoDetection[];
    const lookup = new Map<number, string>([
      [10, 'p_uuid_01a9f2'],
      [11, 'p_uuid_02b8e4'],
      [12, 'p_uuid_03c7d6'],
      [13, 'p_uuid_04d6c8'],
      [14, 'p_uuid_bad1'],
      [15, 'p_uuid_bad2'],
    ]);

    const batch: CameraObservationBatch = {
      schemaVersion: '1.1',
      idempotencyKey: 'idem-1',
      eventId: 'evt_winter_hacks_2027',
      zoneId: 'ZONE_A',
      cameraSessionId: 'cam_sess_baseline_01',
      seq: 1,
      capturedAtMs: 1797616800120,
      frame: 'view-normalized',
      captureMode: 'SNAPSHOT',
      cameraMeta: {
        widthPx: 1920,
        heightPx: 1080,
        facing: 'rear',
        deviceOrientationDeg: 0,
        focusLocked: true,
        exposureLocked: true,
        calibrationReprojErrPx: 0.28,
      },
      anchors: fixtures.zoneAndAnchors.anchors.map((a: { anchorId: string; baselineDetection: { u: number; v: number; corners: unknown } }) => ({
        anchorId: a.anchorId,
        u: a.baselineDetection.u,
        v: a.baselineDetection.v,
        corners: a.baselineDetection.corners,
        confidence: 'normal' as const,
      })),
      detections: [...clean, ...bad],
    };

    const res = validateCameraObservationBatch(batch, {
      activeMarkerToParticipant: lookup,
      baselineAnchors: fixtures.zoneAndAnchors.anchors,
    });
    assert.equal(res.accepted.length, 4);
    assert.equal(res.rejected.length, 2);
    assert.equal(res.cameraShiftedWarning, false);
    assert.equal(res.mirrorWarning, false);

    // Front camera auto-unmirror check
    const frontRes = validateCameraObservationBatch(
      { ...batch, idempotencyKey: 'idem-2', seq: 2, cameraMeta: { ...batch.cameraMeta, facing: 'front' } },
      { activeMarkerToParticipant: lookup, autoUnmirrorFrontCamera: true },
    );
    assert.equal(frontRes.mirrorWarning, true);
    assert.ok(Math.abs(frontRes.accepted[0]!.u - (1 - clean[0]!.u)) < 1e-6);

    // Replayed idempotencyKey must be skipped
    const replay = validateCameraObservationBatch(batch, {
      activeMarkerToParticipant: lookup,
      processedIdempotencyKeys: new Set(['idem-1']),
    });
    assert.equal(replay.skippedDuplicateBatch, true);

    // Anchor shifted > 2.5% triggers cameraShiftedWarning
    const shifted = validateCameraObservationBatch(
      {
        ...batch,
        idempotencyKey: 'idem-3',
        seq: 3,
        anchors: [{ ...batch.anchors[0]!, u: batch.anchors[0]!.u + 0.08 }],
      },
      { activeMarkerToParticipant: lookup, baselineAnchors: fixtures.zoneAndAnchors.anchors },
    );
    assert.equal(shifted.cameraShiftedWarning, true);
  });
});

describe('ARCore/ARKit 6DoF Pose Gate, IMU Guard & Zone Hysteresis', () => {
  const zoneA: ZoneDefinition = {
    ...fixtures.zoneAndAnchors,
    boundsMeters: { minX: -2, maxX: 0, minY: -1, maxY: 2, minZ: -4, maxZ: -1 },
  };
  const zoneB: ZoneDefinition = {
    ...fixtures.zoneAndAnchors,
    zoneId: 'ZONE_B',
    boundsMeters: { minX: 0, maxX: 2, minY: -1, maxY: 2, minZ: -4, maxZ: -1 },
  };

  it('accepts flagship TRACKING/normal poses and rejects INSUFFICIENT_LIGHT & CAMERA_UNAVAILABLE', () => {
    const poses = fixtures.native6DoFPoses_globalMeters as Native6DoFPoseUpdate[];

    const r1 = validateAndTransformPose(poses[0]!, {
      zone: zoneA,
      lastSeq: null,
      lastGlobalPos: null,
      lastPoseAtMs: null,
    });
    assert.equal(r1.accepted, true);
    assert.deepEqual(r1.globalPos, poses[0]!.position);

    const r2 = validateAndTransformPose(poses[1]!, {
      zone: zoneA,
      lastSeq: null,
      lastGlobalPos: null,
      lastPoseAtMs: null,
    });
    assert.equal(r2.accepted, true);

    // Mid-range low-light INSUFFICIENT_LIGHT -> rejected + reanchor flagged
    const r3 = validateAndTransformPose(poses[2]!, {
      zone: zoneA,
      lastSeq: null,
      lastGlobalPos: null,
      lastPoseAtMs: null,
    });
    assert.equal(r3.accepted, false);
    assert.equal(r3.needsReanchor, true);

    // Lost CAMERA_UNAVAILABLE -> rejected
    const r4 = validateAndTransformPose(poses[3]!, {
      zone: zoneA,
      lastSeq: null,
      lastGlobalPos: null,
      lastPoseAtMs: null,
    });
    assert.equal(r4.accepted, false);
  });

  it('rejects implausible teleport jumps', () => {
    const pose = fixtures.native6DoFPoses_globalMeters[0] as Native6DoFPoseUpdate;
    const { position: _previousPosition, ...localPose } = pose;
    const teleport = validateAndTransformPose(
      { ...localPose, seq: 20, observedAtMs: 5000, p_local: { x: 8, y: 0, z: 0 } },
      { zone: zoneA, lastSeq: 14, lastGlobalPos: { x: -0.6, y: 0.35, z: -2.5 }, lastPoseAtMs: 4000 },
    );
    assert.equal(teleport.accepted, false);
    assert.ok(teleport.reasons.includes('IMPLAUSIBLE_POSITION_JUMP'));
  });

  it('classifies qualitative IMU states without integrating XYZ', () => {
    for (const sample of fixtures.imuMotionGuardExamples) {
      assert.equal(classifyImuMotion(sample), sample.motionState);
    }
  });

  it('prevents zone border flapping using hysteresis buffer + dwell time', () => {
    const tracker = new ZoneHysteresisTracker([zoneA, zoneB]);
    tracker.assignInitialZone('p1', 'ZONE_A');

    // Right across x=0 inside 0.25m buffer -> stays in ZONE_A
    const edge = tracker.updatePosition('p1', { x: 0.1, y: 0.5, z: -2.5 }, 1000);
    assert.equal(edge.zoneId, 'ZONE_A');
    assert.equal(edge.switched, false);

    // Clearly inside ZONE_B at t=2000 -> starts dwell timer, does not switch immediately
    const enter = tracker.updatePosition('p1', { x: 0.8, y: 0.5, z: -2.5 }, 2000);
    assert.equal(enter.zoneId, 'ZONE_A');
    assert.equal(enter.pendingZoneId, 'ZONE_B');

    // Still inside ZONE_B after 1600ms (> 1500ms minDwellMs) -> atomic transfer!
    const done = tracker.updatePosition('p1', { x: 0.8, y: 0.5, z: -2.5 }, 3600);
    assert.equal(done.zoneId, 'ZONE_B');
    assert.equal(done.switched, true);
  });
});
