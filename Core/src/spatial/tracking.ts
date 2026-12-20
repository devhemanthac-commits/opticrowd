// Native ARCore/ARKit 6DoF pose gatekeeper, qualitative IMU motion guard,
// and hierarchical zone hysteresis/dwell tracker (single authoritative owner).

import type {
  ImuMotionGuardPacket,
  MotionState,
  Native6DoFPoseUpdate,
  Vec3,
  ZoneDefinition,
} from '../contracts/types.ts';
import {
  assertSameFrame,
  distanceVec3,
  isFiniteVec3,
  isJumpPlausible,
  isUnitQuaternion,
  transformPointMat4,
} from './math.ts';

export const TRACKING_THRESHOLDS = {
  maxWalkingSpeedMps: 2.5,
  jumpGraceMeters: 0.25,
  reanchorDistanceWarnMeters: 1.5, // prompt quick anchor glance after significant walk
  reanchorTimeWarnSec: 40,
  imuStationaryAccelMps2: 0.2,
  imuTranslatingAccelMps2: 0.65,
  imuShakeAccelMps2: 3.5,
  imuRotatingRadps: 0.35,
} as const;

export interface PoseValidationContext {
  readonly zone: ZoneDefinition;
  readonly lastSeq: number | null;
  readonly lastGlobalPos: Vec3 | null;
  readonly lastPoseAtMs: number | null;
  readonly expectedMapVersion?: number;
}

export interface PoseValidationResult {
  readonly accepted: boolean;
  readonly globalPos: Vec3 | null;
  readonly needsReanchor: boolean;
  readonly reasons: readonly string[];
}

/**
 * Strictly validates an ARCore/ARKit 6DoF pose update and transforms p_local -> p_global.
 * Enforces every safety rule from 06-sensor-errors-and-data-research.md:
 * - Frame must strictly be "global-meters"
 * - Platform health must be TRACKING/NONE (ARCore) or normal (ARKit)
 * - Unit quaternion validated
 * - Stale seq & implausible teleport jumps rejected
 * - Tracks anchor drift budget (distanceSinceAnchorM / timeSinceAnchorSec)
 */
export function validateAndTransformPose(
  update: Native6DoFPoseUpdate,
  ctx: PoseValidationContext,
): PoseValidationResult {
  assertSameFrame('global-meters', update.frame, 'validateAndTransformPose');
  const reasons: string[] = [];

  if (ctx.expectedMapVersion !== undefined && update.mapVersion !== ctx.expectedMapVersion) {
    reasons.push(`STALE_MAP_VERSION:${update.mapVersion}!=${ctx.expectedMapVersion}`);
  }

  if (ctx.lastSeq !== null && update.seq <= ctx.lastSeq) {
    reasons.push(`STALE_SEQ:${update.seq}<=${ctx.lastSeq}`);
  }

  if (!isFiniteVec3(update.p_local)) {
    reasons.push('INVALID_P_LOCAL');
  }

  if (!isUnitQuaternion(update.orientationQuat)) {
    reasons.push('INVALID_QUATERNION');
  }

  // Strict platform tracking state gate
  if (update.trackingState !== 'normal') {
    reasons.push(`TRACKING_STATE_${update.trackingState.toUpperCase()}`);
  }
  if (update.platform === 'ANDROID_ARCORE') {
    if (update.rawPlatformState && update.rawPlatformState !== 'TRACKING') {
      reasons.push(`ARCORE_STATE_${update.rawPlatformState}`);
    }
    if (update.rawPlatformReason !== 'NONE' && update.rawPlatformReason !== '') {
      reasons.push(`ARCORE_REASON_${update.rawPlatformReason}`);
    }
  } else if (update.platform === 'IOS_ARKIT') {
    if (update.rawPlatformState && update.rawPlatformState !== 'normal') {
      reasons.push(`ARKIT_STATE_${update.rawPlatformState}`);
    }
    if (update.rawPlatformReason !== 'NONE' && update.rawPlatformReason !== '') {
      reasons.push(`ARKIT_REASON_${update.rawPlatformReason}`);
    }
  }

  if (!update.lastAnchorId) {
    reasons.push('NO_ANCHOR_ALIGNMENT');
  }

  if (reasons.length > 0) {
    const needsReanchor =
      update.trackingState !== 'normal' ||
      !update.lastAnchorId ||
      (update.distanceSinceAnchorM ?? 0) >= TRACKING_THRESHOLDS.reanchorDistanceWarnMeters ||
      (update.timeSinceAnchorSec ?? 0) >= TRACKING_THRESHOLDS.reanchorTimeWarnSec;
    return { accepted: false, globalPos: null, needsReanchor, reasons };
  }

  // Transform local zone coordinates into global venue meters
  const computedGlobal = transformPointMat4(ctx.zone.T_global_zone, update.p_local);

  // Sanity check if sender already attached precomputed global position
  if (update.position && distanceVec3(update.position, computedGlobal) > 0.05) {
    return {
      accepted: false,
      globalPos: null,
      needsReanchor: true,
      reasons: ['GLOBAL_TRANSFORM_MISMATCH'],
    };
  }

  // Teleport / implausible jump guard
  if (ctx.lastGlobalPos !== null && ctx.lastPoseAtMs !== null) {
    const dtMs = update.observedAtMs - ctx.lastPoseAtMs;
    if (
      !isJumpPlausible(
        ctx.lastGlobalPos,
        computedGlobal,
        dtMs,
        TRACKING_THRESHOLDS.maxWalkingSpeedMps,
        TRACKING_THRESHOLDS.jumpGraceMeters,
      )
    ) {
      return {
        accepted: false,
        globalPos: null,
        needsReanchor: true,
        reasons: ['IMPLAUSIBLE_POSITION_JUMP'],
      };
    }
  }

  const needsReanchor =
    (update.distanceSinceAnchorM ?? 0) >= TRACKING_THRESHOLDS.reanchorDistanceWarnMeters ||
    (update.timeSinceAnchorSec ?? 0) >= TRACKING_THRESHOLDS.reanchorTimeWarnSec;

  return {
    accepted: true,
    globalPos: computedGlobal,
    needsReanchor,
    reasons: needsReanchor ? ['DRIFT_BUDGET_REANCHOR_RECOMMENDED'] : [],
  };
}

/**
 * Qualitative IMU motion classifier.
 * NEVER integrates acceleration into XYZ position (0.05 m/s^2 bias = 90m error in 60s!).
 */
export function classifyImuMotion(packet: ImuMotionGuardPacket): MotionState {
  const a = Math.max(0, packet.linearAccelMagMps2);
  const w = Math.max(0, packet.angularVelMagRadps);

  if (a >= TRACKING_THRESHOLDS.imuShakeAccelMps2) return 'SHAKE';
  if (a >= TRACKING_THRESHOLDS.imuTranslatingAccelMps2) return 'TRANSLATING';
  if (w >= TRACKING_THRESHOLDS.imuRotatingRadps) return 'ROTATING';
  if (a <= TRACKING_THRESHOLDS.imuStationaryAccelMps2) return 'STATIONARY';
  // Mild hand movement band -> treat conservatively as stationary to avoid noise flapping
  return 'STATIONARY';
}

// ---------------------------------------------------------------------------
// Hierarchical Zone Hysteresis & Single-Owner Transfer Tracker
// ---------------------------------------------------------------------------

interface PendingZoneSwitch {
  readonly candidateZoneId: string;
  readonly firstSeenAtMs: number;
}

export class ZoneHysteresisTracker {
  private readonly zones = new Map<string, ZoneDefinition>();
  private readonly ownerByParticipant = new Map<string, string>();
  private readonly pendingByParticipant = new Map<string, PendingZoneSwitch>();

  constructor(zones: readonly ZoneDefinition[]) {
    for (const z of zones) {
      this.zones.set(z.zoneId, z);
    }
  }

  getOwnerZone(participantId: string): string | null {
    return this.ownerByParticipant.get(participantId) ?? null;
  }

  assignInitialZone(participantId: string, zoneId: string): void {
    if (!this.zones.has(zoneId)) throw new Error(`Unknown zoneId: ${zoneId}`);
    this.ownerByParticipant.set(participantId, zoneId);
    this.pendingByParticipant.delete(participantId);
  }

  /**
   * Evaluates a participant's global 3D position against zone boundaries using
   * buffer hysteresis + dwell timer so standing on a border never causes flapping
   * or duplicate pixel ownership across zones.
   */
  updatePosition(
    participantId: string,
    globalPosMeters: Vec3,
    observedAtMs: number,
  ): { readonly zoneId: string; readonly switched: boolean; readonly pendingZoneId: string | null } {
    const currentZoneId = this.ownerByParticipant.get(participantId);
    const matchingZone = this.findStrictInsideZone(globalPosMeters);

    if (!currentZoneId) {
      const assigned = matchingZone?.zoneId ?? [...this.zones.keys()][0] ?? '';
      if (assigned) this.ownerByParticipant.set(participantId, assigned);
      return { zoneId: assigned, switched: Boolean(assigned), pendingZoneId: null };
    }

    const currentZone = this.zones.get(currentZoneId);
    if (!currentZone) {
      this.ownerByParticipant.delete(participantId);
      return { zoneId: currentZoneId, switched: false, pendingZoneId: null };
    }

    // Still inside current zone (including hysteresis buffer)? Stay put and cancel pending switch.
    if (this.isInsideWithBuffer(currentZone, globalPosMeters, currentZone.hysteresis.borderBufferMeters)) {
      this.pendingByParticipant.delete(participantId);
      return { zoneId: currentZoneId, switched: false, pendingZoneId: null };
    }

    // Must be cleanly inside candidate zone (shrunk by buffer) for minDwellMs before atomic transfer.
    if (!matchingZone || matchingZone.zoneId === currentZoneId) {
      this.pendingByParticipant.delete(participantId);
      return { zoneId: currentZoneId, switched: false, pendingZoneId: null };
    }

    const requiredDwellMs = Math.max(currentZone.hysteresis.minDwellMs, matchingZone.hysteresis.minDwellMs);
    const pending = this.pendingByParticipant.get(participantId);
    if (!pending || pending.candidateZoneId !== matchingZone.zoneId) {
      this.pendingByParticipant.set(participantId, {
        candidateZoneId: matchingZone.zoneId,
        firstSeenAtMs: observedAtMs,
      });
      return { zoneId: currentZoneId, switched: false, pendingZoneId: matchingZone.zoneId };
    }

    if (observedAtMs - pending.firstSeenAtMs >= requiredDwellMs) {
      this.ownerByParticipant.set(participantId, matchingZone.zoneId);
      this.pendingByParticipant.delete(participantId);
      return { zoneId: matchingZone.zoneId, switched: true, pendingZoneId: null };
    }

    return { zoneId: currentZoneId, switched: false, pendingZoneId: matchingZone.zoneId };
  }

  private findStrictInsideZone(p: Vec3): ZoneDefinition | null {
    for (const zone of this.zones.values()) {
      if (this.isInsideWithBuffer(zone, p, -zone.hysteresis.borderBufferMeters * 0.5)) {
        return zone;
      }
    }
    return null;
  }

  private isInsideWithBuffer(zone: ZoneDefinition, p: Vec3, bufferMeters: number): boolean {
    const b = zone.boundsMeters;
    if (!b) return false;
    return (
      p.x >= b.minX - bufferMeters &&
      p.x <= b.maxX + bufferMeters &&
      p.y >= b.minY - bufferMeters &&
      p.y <= b.maxY + bufferMeters &&
      p.z >= b.minZ - bufferMeters &&
      p.z <= b.maxZ + bufferMeters
    );
  }
}
