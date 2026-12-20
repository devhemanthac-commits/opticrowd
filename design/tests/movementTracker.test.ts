import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampStageCoord,
  createStepDetectorState,
  geoDeltaToUvDelta,
  processMotionSampleForStep,
  resolveRelativeAnchor,
  stepHeadingToUvDelta,
} from '../src/core/movementTracker.ts';

describe('Attendee live movement tracker math', () => {
  it('anchors newly joined ORIGIN_0_0 attendees at (0.5, 0.5) so walking in any direction stays on stage', () => {
    assert.deepEqual(resolveRelativeAnchor(0, 0, 'ORIGIN_0_0'), { u: 0.5, v: 0.5 });
    assert.deepEqual(resolveRelativeAnchor(0.25, 0.75, 'MANUAL_GRID'), { u: 0.25, v: 0.75 });
  });

  it('maps relative GPS north/east displacement onto normalized stage coordinates', () => {
    // ~1.105m North at equator (~1e-5 deg lat) over 10m span -> dv ~= -0.1105
    const deltaNorth = geoDeltaToUvDelta(0, 0, 0.00001, 0, 10);
    assert.ok(Math.abs(deltaNorth.u) < 1e-6);
    assert.ok(deltaNorth.v < -0.1 && deltaNorth.v > -0.12);

    // ~1.113m East -> du ~= +0.1113
    const deltaEast = geoDeltaToUvDelta(0, 0, 0, 0.00001, 10);
    assert.ok(deltaEast.u > 0.1 && deltaEast.u < 0.12);
    assert.ok(Math.abs(deltaEast.v) < 1e-6);
  });

  it('maps step heading angles cleanly and debounces walking strides while rejecting shakes', () => {
    const fwd = stepHeadingToUvDelta(0, 0.06);
    assert.ok(Math.abs(fwd.u) < 1e-6);
    assert.ok(Math.abs(fwd.v + 0.06) < 1e-6);

    const right = stepHeadingToUvDelta(90, 0.06);
    assert.ok(Math.abs(right.u - 0.06) < 1e-6);
    assert.ok(Math.abs(right.v) < 1e-6);

    const det = createStepDetectorState();
    const mkMotion = (mag: number) =>
      ({ acceleration: { x: mag, y: 0, z: 0 } }) as unknown as DeviceMotionEvent;

    // First impulse ramps EMA above threshold and triggers 1 step
    processMotionSampleForStep(det, mkMotion(3.0), 1000);
    const s1 = processMotionSampleForStep(det, mkMotion(4.0), 1100);
    assert.equal(s1.stepDetected, true);

    // Cooldown (< 380ms) rejects rapid double count; violent shake (>= 14 m/s^2) also rejected
    det.wasAbove = false;
    const tooSoon = processMotionSampleForStep(det, mkMotion(4.0), 1250);
    assert.equal(tooSoon.stepDetected, false);
    const shake = processMotionSampleForStep(det, mkMotion(30.0), 2000);
    assert.equal(shake.stepDetected, false);
    assert.equal(clampStageCoord(1.2), 0.98);
    assert.equal(clampStageCoord(-0.5), 0.02);
  });
});
