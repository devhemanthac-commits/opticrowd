// Optical ArUco registration processing:
// - MarkerPoolAllocator: collision-free ephemeral markerId leasing & epoch recycling
// - OpticalStabilizer: multi-frame median consensus + deadband + duplicate detection
// - validateCameraObservationBatch: strict backend-grade validation & anchor drift check

import type {
  AcceptedOpticalObservation,
  ArUcoDetection,
  CameraObservationBatch,
  CameraObservationResult,
  MarkerDictionary,
  MarkerLease,
  MarkerQuad,
  ReferenceAnchor,
  RejectedObservationEntry,
  UVPoint,
} from '../contracts/types.ts';
import {
  computePolygonAreaNorm,
  distanceUV,
  isValidConvexQuad,
  median,
  mirrorNormalizedU,
  stdDev,
} from './math.ts';

export const OPTICAL_THRESHOLDS = {
  minAreaRatio: 0.0005, // rejects tiny noisy false positives
  minDwellFrames: 3, // multi-frame consensus before accepting
  maxReprojectionErrorPx: 0.5, // camera calibration gate
  maxDetectionReprojErrPx: 1.0, // per-marker reprojection error gate
  minIppeSeparationRatio: 0.75, // e1/e0 close to 1.0 means planar flip risk (flag when >= ratio)
  anchorDriftWarnNorm: 0.025, // warns if organizer camera shifted > 2.5% of frame
  deadbandNorm: 0.015, // ignore tiny hand micro-jitter in continuous scan mode
  defaultMarkerLeaseMs: 10 * 60 * 1000,
} as const;

const HARD_REJECT_FLAGS = new Set([
  'DUPLICATE_IN_FRAME',
  'EDGE_CLIPPED',
  'GLARE_BLOOM',
  'UNMATCHED_MARKER',
]);

// ---------------------------------------------------------------------------
// 1. Ephemeral ArUco Marker Pool Allocator (closes join-time collision gap)
// ---------------------------------------------------------------------------

export function getDictionaryCapacity(dict: MarkerDictionary): number {
  return dict === 'DICT_4X4_50' ? 50 : 100;
}

export class MarkerPoolAllocator {
  private readonly leases = new Map<string, MarkerLease>(); // key: `${eventId}#${zoneId}#${markerId}`
  private readonly byParticipant = new Map<string, MarkerLease>(); // key: `${eventId}#${participantId}`
  private readonly capacity: number;
  private readonly reservedIds: Set<number>;
  private readonly leaseDurationMs: number;

  constructor(
    dict: MarkerDictionary = 'DICT_4X4_50',
    reservedAnchorIds: readonly number[] = [0, 1, 2, 3],
    leaseDurationMs: number = OPTICAL_THRESHOLDS.defaultMarkerLeaseMs,
  ) {
    this.capacity = getDictionaryCapacity(dict);
    this.reservedIds = new Set(reservedAnchorIds);
    this.leaseDurationMs = leaseDurationMs;
  }

  private slotKey(eventId: string, zoneId: string, markerId: number): string {
    return `${eventId}#${zoneId}#${markerId}`;
  }

  private participantKey(eventId: string, participantId: string): string {
    return `${eventId}#${participantId}`;
  }

  /** Allocates a unique unused ephemeral markerId (skipping fixed anchor IDs). */
  allocate(
    eventId: string,
    zoneId: string,
    participantId: string,
    registrationEpoch: number,
    nowMs: number,
  ): MarkerLease | null {
    this.expireStale(nowMs);
    const existing = this.byParticipant.get(this.participantKey(eventId, participantId));
    if (existing && existing.status === 'ACTIVE' && existing.expiresAtMs > nowMs) {
      return existing;
    }

    for (let id = 0; id < this.capacity; id++) {
      if (this.reservedIds.has(id)) continue;
      const key = this.slotKey(eventId, zoneId, id);
      const current = this.leases.get(key);
      if (!current || current.status !== 'ACTIVE' || current.expiresAtMs <= nowMs) {
        const lease: MarkerLease = {
          eventId,
          zoneId,
          registrationEpoch,
          markerId: id,
          participantId,
          status: 'ACTIVE',
          leasedAtMs: nowMs,
          expiresAtMs: nowMs + this.leaseDurationMs,
        };
        this.leases.set(key, lease);
        this.byParticipant.set(this.participantKey(eventId, participantId), lease);
        return lease;
      }
    }
    return null; // pool exhausted — recycle mapped IDs or open a new zone
  }

  /** Marks a marker mapped & releases it back to the pool for future waves. */
  releaseAfterMapped(eventId: string, participantId: string): MarkerLease | null {
    const pKey = this.participantKey(eventId, participantId);
    const existing = this.byParticipant.get(pKey);
    if (!existing) return null;
    const released: MarkerLease = { ...existing, status: 'MAPPED_RELEASED' };
    this.leases.set(this.slotKey(existing.eventId, existing.zoneId, existing.markerId), released);
    this.byParticipant.set(pKey, released);
    return released;
  }

  /** Resolves an active markerId back to its event-scoped participant UUID. */
  resolveParticipantId(eventId: string, zoneId: string, markerId: number, nowMs: number): string | null {
    const lease = this.leases.get(this.slotKey(eventId, zoneId, markerId));
    if (!lease || lease.status !== 'ACTIVE' || lease.expiresAtMs <= nowMs) return null;
    return lease.participantId;
  }

  /** Returns active lookup map (markerId -> participantId) for batch validation. */
  getActiveLookupMap(eventId: string, zoneId: string, nowMs: number): Map<number, string> {
    this.expireStale(nowMs);
    const map = new Map<number, string>();
    const prefix = `${eventId}#${zoneId}#`;
    for (const [k, lease] of this.leases.entries()) {
      if (k.startsWith(prefix) && lease.status === 'ACTIVE' && lease.expiresAtMs > nowMs) {
        map.set(lease.markerId, lease.participantId);
      }
    }
    return map;
  }

  private expireStale(nowMs: number): void {
    for (const [key, lease] of this.leases.entries()) {
      if (lease.status === 'ACTIVE' && lease.expiresAtMs <= nowMs) {
        const expired: MarkerLease = { ...lease, status: 'EXPIRED' };
        this.leases.set(key, expired);
        this.byParticipant.set(this.participantKey(lease.eventId, lease.participantId), expired);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 2. Multi-Frame Temporal Stabilizer (debounces jitter & single-frame noise)
// ---------------------------------------------------------------------------

export interface StabilizerConfig {
  readonly minFrames: number;
  readonly windowSize: number;
  readonly deadbandNorm: number;
}

export class OpticalStabilizer {
  private readonly cfg: StabilizerConfig;
  private readonly history = new Map<number, ArUcoDetection[]>();
  private readonly lastEmitted = new Map<number, UVPoint>();

  constructor(cfg: Partial<StabilizerConfig> = {}) {
    this.cfg = {
      minFrames: cfg.minFrames ?? OPTICAL_THRESHOLDS.minDwellFrames,
      windowSize: cfg.windowSize ?? 5,
      deadbandNorm: cfg.deadbandNorm ?? OPTICAL_THRESHOLDS.deadbandNorm,
    };
  }

  /**
   * Feeds a raw single-frame list of ArUco detections.
   * Flags any markerId appearing >1 time in the same frame as DUPLICATE_IN_FRAME
   * and returns only stabilized median detections that passed dwell & deadband gates.
   */
  ingestFrame(rawDetections: readonly ArUcoDetection[], forceEmitSnapshot = false): {
    readonly stabilized: readonly ArUcoDetection[];
    readonly duplicateMarkerIds: readonly number[];
  } {
    const counts = new Map<number, number>();
    for (const d of rawDetections) {
      counts.set(d.markerId, (counts.get(d.markerId) ?? 0) + 1);
    }

    const duplicateMarkerIds: number[] = [];
    for (const [id, count] of counts.entries()) {
      if (count > 1) duplicateMarkerIds.push(id);
    }
    const dupSet = new Set(duplicateMarkerIds);

    const seenInFrame = new Set<number>();
    const stabilized: ArUcoDetection[] = [];

    for (const det of rawDetections) {
      if (dupSet.has(det.markerId)) continue; // never guess between duplicate markers
      if (seenInFrame.has(det.markerId)) continue;
      seenInFrame.add(det.markerId);

      const list = this.history.get(det.markerId) ?? [];
      list.push(det);
      if (list.length > this.cfg.windowSize) list.shift();
      this.history.set(det.markerId, list);

      if (list.length < this.cfg.minFrames) continue;

      const medU = median(list.map((item) => item.u));
      const medV = median(list.map((item) => item.v));
      const prev = this.lastEmitted.get(det.markerId);
      if (!forceEmitSnapshot && prev && distanceUV(prev, [medU, medV]) < this.cfg.deadbandNorm) {
        continue;
      }

      const medCorners: MarkerQuad = [
        [median(list.map((i) => i.corners[0][0])), median(list.map((i) => i.corners[0][1]))],
        [median(list.map((i) => i.corners[1][0])), median(list.map((i) => i.corners[1][1]))],
        [median(list.map((i) => i.corners[2][0])), median(list.map((i) => i.corners[2][1]))],
        [median(list.map((i) => i.corners[3][0])), median(list.map((i) => i.corners[3][1]))],
      ];

      const spreadU = stdDev(list.map((i) => i.u));
      const spreadV = stdDev(list.map((i) => i.v));
      const observedSpread = Math.sqrt(spreadU * spreadU + spreadV * spreadV);

      this.lastEmitted.set(det.markerId, [medU, medV]);
      stabilized.push({
        ...det,
        u: medU,
        v: medV,
        corners: medCorners,
        apparentAreaRatio: median(list.map((i) => i.apparentAreaRatio)),
        dwellFrames: list.length,
        uncertainty: Math.max(det.uncertainty, observedSpread),
      });
    }

    return { stabilized, duplicateMarkerIds };
  }

  reset(): void {
    this.history.clear();
    this.lastEmitted.clear();
  }
}

// ---------------------------------------------------------------------------
// 3. Backend-Grade Camera Observation Batch Validator
// ---------------------------------------------------------------------------

export interface CameraBatchValidationContext {
  readonly activeMarkerToParticipant: ReadonlyMap<number, string>;
  readonly baselineAnchors?: readonly ReferenceAnchor[];
  readonly lastSeqByCameraSession?: ReadonlyMap<string, number>;
  readonly processedIdempotencyKeys?: ReadonlySet<string>;
  readonly autoUnmirrorFrontCamera?: boolean;
  readonly minDwellFrames?: number;
  readonly minAreaRatio?: number;
}

export function validateCameraObservationBatch(
  batch: CameraObservationBatch,
  ctx: CameraBatchValidationContext,
): CameraObservationResult {
  const warnings: string[] = [];

  if (batch.frame !== 'view-normalized') {
    throw new Error(`Invalid camera batch frame "${String(batch.frame)}": expected "view-normalized".`);
  }

  // Idempotency replay protection
  if (ctx.processedIdempotencyKeys?.has(batch.idempotencyKey)) {
    return {
      accepted: [],
      rejected: [],
      unmatchedMarkerIds: [],
      duplicateMarkerIds: [],
      cameraShiftedWarning: false,
      mirrorWarning: false,
      calibrationWarning: null,
      warnings: ['Duplicate idempotencyKey skipped.'],
      skippedDuplicateBatch: true,
    };
  }

  // Monotonic sequence protection
  const prevSeq = ctx.lastSeqByCameraSession?.get(batch.cameraSessionId);
  if (prevSeq !== undefined && batch.seq <= prevSeq) {
    return {
      accepted: [],
      rejected: [],
      unmatchedMarkerIds: [],
      duplicateMarkerIds: [],
      cameraShiftedWarning: false,
      mirrorWarning: false,
      calibrationWarning: null,
      warnings: [`Stale camera batch seq ${batch.seq} <= lastSeq ${prevSeq}.`],
      skippedDuplicateBatch: true,
    };
  }

  // Camera calibration & optics checks
  let calibrationWarning: string | null = null;
  if (
    batch.cameraMeta.calibrationReprojErrPx !== undefined &&
    batch.cameraMeta.calibrationReprojErrPx > OPTICAL_THRESHOLDS.maxReprojectionErrorPx
  ) {
    calibrationWarning = `Camera calibration reprojection error ${batch.cameraMeta.calibrationReprojErrPx.toFixed(2)}px exceeds ${OPTICAL_THRESHOLDS.maxReprojectionErrorPx}px gate.`;
    warnings.push(calibrationWarning);
  }
  if (batch.cameraMeta.focusLocked === false) {
    warnings.push('Camera autofocus is NOT locked; effective focal length may drift.');
  }
  if (batch.cameraMeta.exposureLocked === false) {
    warnings.push('Camera auto-exposure is NOT locked; bright phone screens may bloom.');
  }

  // Front-camera mirror trap check
  const mirrorWarning = batch.cameraMeta.facing === 'front';
  if (mirrorWarning) {
    warnings.push(
      ctx.autoUnmirrorFrontCamera
        ? 'Front camera detected; horizontal u coordinate automatically un-mirrored (1 - u).'
        : 'Front camera detected; horizontal u coordinates are mirrored relative to observer view!',
    );
  }

  // Fixed anchor drift check (detects organizer phone shifting between scans)
  let cameraShiftedWarning = false;
  if (ctx.baselineAnchors && ctx.baselineAnchors.length > 0 && batch.anchors.length > 0) {
    const baselineById = new Map(ctx.baselineAnchors.map((a) => [a.anchorId, a]));
    for (const obs of batch.anchors) {
      const base = baselineById.get(obs.anchorId);
      if (!base?.baselineDetection) continue;
      const obsU = mirrorWarning && ctx.autoUnmirrorFrontCamera ? mirrorNormalizedU(obs.u) : obs.u;
      const shift = distanceUV([base.baselineDetection.u, base.baselineDetection.v], [obsU, obs.v]);
      if (shift > OPTICAL_THRESHOLDS.anchorDriftWarnNorm) {
        cameraShiftedWarning = true;
        warnings.push(
          `Anchor ${obs.anchorId} shifted by ${(shift * 100).toFixed(1)}% of frame — camera moved; recalibrate.`,
        );
      }
    }
  }

  // Detect duplicate markerIds within the same batch
  const idCounts = new Map<number, number>();
  for (const det of batch.detections) {
    idCounts.set(det.markerId, (idCounts.get(det.markerId) ?? 0) + 1);
  }
  const duplicateMarkerIds = [...idCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([id]) => id);
  const dupSet = new Set(duplicateMarkerIds);

  const minDwell = ctx.minDwellFrames ?? OPTICAL_THRESHOLDS.minDwellFrames;
  const minArea = ctx.minAreaRatio ?? OPTICAL_THRESHOLDS.minAreaRatio;

  const accepted: AcceptedOpticalObservation[] = [];
  const rejected: RejectedObservationEntry[] = [];
  const unmatchedMarkerIds: number[] = [];

  for (const det of batch.detections) {
    const reasons: string[] = [];

    if (dupSet.has(det.markerId)) reasons.push('DUPLICATE_IN_FRAME');
    if (det.trackingState !== 'normal') reasons.push(`TRACKING_STATE_${det.trackingState.toUpperCase()}`);
    if (det.u < 0 || det.u > 1 || det.v < 0 || det.v > 1 || !Number.isFinite(det.u) || !Number.isFinite(det.v)) {
      reasons.push('OUT_OF_BOUNDS_UV');
    }
    if (!isValidConvexQuad(det.corners)) reasons.push('INVALID_QUAD');
    const quadArea = computePolygonAreaNorm(det.corners);
    if (Math.min(det.apparentAreaRatio, quadArea) < minArea) reasons.push('LOW_AREA');
    if (det.dwellFrames < minDwell) reasons.push('INSUFFICIENT_DWELL_FRAMES');
    if (det.reprojectionErrorPx !== undefined && det.reprojectionErrorPx > OPTICAL_THRESHOLDS.maxDetectionReprojErrPx) {
      reasons.push('HIGH_REPROJECTION_ERROR');
    }
    if (det.ippeErrorRatio !== undefined && det.ippeErrorRatio >= OPTICAL_THRESHOLDS.minIppeSeparationRatio) {
      reasons.push('IPPE_FLIP_RISK');
    }
    for (const flag of det.qualityFlags) {
      if (HARD_REJECT_FLAGS.has(flag) && !reasons.includes(flag)) reasons.push(flag);
      else if (flag === 'OBLIQUE_ANGLE' || flag === 'IPPE_FLIP_RISK') reasons.push(flag);
    }

    if (reasons.length > 0) {
      rejected.push({ markerId: det.markerId, reasons });
      continue;
    }

    const participantId = ctx.activeMarkerToParticipant.get(det.markerId);
    if (!participantId) {
      unmatchedMarkerIds.push(det.markerId);
      rejected.push({ markerId: det.markerId, reasons: ['UNMATCHED_MARKER'] });
      continue;
    }

    const finalU = mirrorWarning && ctx.autoUnmirrorFrontCamera ? mirrorNormalizedU(det.u) : det.u;
    const finalCorners: MarkerQuad =
      mirrorWarning && ctx.autoUnmirrorFrontCamera
        ? [
            [mirrorNormalizedU(det.corners[1][0]), det.corners[1][1]],
            [mirrorNormalizedU(det.corners[0][0]), det.corners[0][1]],
            [mirrorNormalizedU(det.corners[3][0]), det.corners[3][1]],
            [mirrorNormalizedU(det.corners[2][0]), det.corners[2][1]],
          ]
        : det.corners;

    accepted.push({
      markerId: det.markerId,
      participantId,
      u: finalU,
      v: det.v,
      corners: finalCorners,
      apparentAreaRatio: det.apparentAreaRatio,
      uncertainty: det.uncertainty,
      trackingState: det.trackingState,
      mappingSource: 'OPTICAL_PHONE_CAMERA',
      observedAtMs: batch.capturedAtMs,
    });
  }

  return {
    accepted,
    rejected,
    unmatchedMarkerIds,
    duplicateMarkerIds,
    cameraShiftedWarning,
    mirrorWarning,
    calibrationWarning,
    warnings,
    skippedDuplicateBatch: false,
  };
}
