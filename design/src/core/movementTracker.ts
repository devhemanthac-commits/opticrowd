// Pure spatial math & browser movement utilities for live attendee tracking.
// Converts relative GPS displacement and IMU step + compass heading into
// normalized [0..1] stage coordinates without storing raw GPS locations.

export interface NormalizedUv {
  readonly u: number;
  readonly v: number;
}

export function clampStageCoord(val: number): number {
  return Math.round(Math.min(0.98, Math.max(0.02, val)) * 1000) / 1000;
}

/**
 * Resolves the starting anchor for relative movement.
 * Newly joined QR attendees start unmapped at (0, 0) ("ORIGIN_0_0"), so first movement
 * anchors around center (0.5, 0.5) so walking in any direction stays visible on stage.
 */
export function resolveRelativeAnchor(
  u: number,
  v: number,
  mappingSource?: string,
): NormalizedUv {
  if (mappingSource === 'ORIGIN_0_0' || (u <= 0.015 && v <= 0.015)) {
    return { u: 0.5, v: 0.5 };
  }
  return { u: clampStageCoord(u), v: clampStageCoord(v) };
}

/** Converts relative lat/lon deltas (degrees) into normalized stage (du, dv) deltas. */
export function geoDeltaToUvDelta(
  lat0: number,
  lon0: number,
  lat1: number,
  lon1: number,
  stageSpanMeters = 10,
): NormalizedUv {
  const span = Math.max(2, stageSpanMeters);
  const cosLat = Math.cos((lat0 * Math.PI) / 180);
  const dEastM = (lon1 - lon0) * 111_320 * cosLat;
  const dNorthM = (lat1 - lat0) * 110_540;
  return {
    u: dEastM / span,
    v: -dNorthM / span,
  };
}

/** Converts one walking step at relative heading (deg, 0 = toward stage top) into (du, dv). */
export function stepHeadingToUvDelta(
  relativeHeadingDeg: number,
  stepStrideNorm = 0.06,
): NormalizedUv {
  const rad = (relativeHeadingDeg * Math.PI) / 180;
  return {
    u: Math.sin(rad) * stepStrideNorm,
    v: -Math.cos(rad) * stepStrideNorm,
  };
}

/** Extracts compass heading in degrees [0..360) from a DeviceOrientationEvent. */
export function extractCompassHeadingDeg(ev: DeviceOrientationEvent): number | null {
  const withWebkit = ev as DeviceOrientationEvent & { webkitCompassHeading?: number };
  if (typeof withWebkit.webkitCompassHeading === 'number' && Number.isFinite(withWebkit.webkitCompassHeading)) {
    return ((withWebkit.webkitCompassHeading % 360) + 360) % 360;
  }
  if (typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
    return (((360 - ev.alpha) % 360) + 360) % 360;
  }
  return null;
}

export interface StepDetectorState {
  lastStepAtMs: number;
  filteredMag: number;
  wasAbove: boolean;
}

export function createStepDetectorState(): StepDetectorState {
  return { lastStepAtMs: 0, filteredMag: 0, wasAbove: false };
}

/**
 * Detects a single walking stride from DeviceMotion acceleration samples
 * while rejecting violent shakes (>= 14 m/s^2) and rapid double-counts (< 380ms).
 */
export function processMotionSampleForStep(
  state: StepDetectorState,
  ev: DeviceMotionEvent,
  nowMs: number,
): { stepDetected: boolean; accelDelta: number } {
  const lin = ev.acceleration;
  let mag = 0;
  if (lin && typeof lin.x === 'number' && typeof lin.y === 'number' && typeof lin.z === 'number') {
    mag = Math.hypot(lin.x, lin.y, lin.z);
  } else {
    const g = ev.accelerationIncludingGravity;
    if (!g || typeof g.x !== 'number' || typeof g.y !== 'number' || typeof g.z !== 'number') {
      return { stepDetected: false, accelDelta: 0 };
    }
    mag = Math.abs(Math.hypot(g.x, g.y, g.z) - 9.81);
  }

  state.filteredMag = state.filteredMag * 0.65 + mag * 0.35;
  const threshold = 1.45;
  const isShake = state.filteredMag >= 14;
  const above = !isShake && state.filteredMag >= threshold;

  let stepDetected = false;
  if (above && !state.wasAbove && nowMs - state.lastStepAtMs >= 380) {
    state.lastStepAtMs = nowMs;
    stepDetected = true;
  }
  state.wasAbove = above;
  return { stepDetected, accelDelta: state.filteredMag };
}

export async function requestMotionSensorsPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (typeof window === 'undefined') return 'unsupported';
  let motionOk = true;
  let orientOk = true;
  const dm = window.DeviceMotionEvent as (typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> }) | undefined;
  const doEv = window.DeviceOrientationEvent as (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> }) | undefined;
  try {
    if (dm && typeof dm.requestPermission === 'function') {
      motionOk = (await dm.requestPermission()) === 'granted';
    }
    if (doEv && typeof doEv.requestPermission === 'function') {
      orientOk = (await doEv.requestPermission()) === 'granted';
    }
  } catch {
    return 'denied';
  }
  return motionOk && orientOk ? 'granted' : 'denied';
}
