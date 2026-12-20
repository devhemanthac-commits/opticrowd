// Unified OptiCrowdCoreEngine facade — connects spatial mapping, marker leases,
// ARCore/ARKit 6DoF pose validation, zone hysteresis, deterministic rendering,
// AI validation, and compact WebSocket control behind one clean headless API.
// Zero UI dependencies — ready to plug into Organizer Web UI & real AWS adapter later.

import {
  type ApprovedMapParticipant,
  type ApprovedMapVersion,
  type CameraObservationBatch,
  type CameraObservationResult,
  type CommitControlMsg,
  type EffectType,
  type EventRecord,
  type Native6DoFPoseUpdate,
  type ParticipantRecord,
  type PrepareControlMsg,
  type PreviewQualityReport,
  type RgbColor,
  type ShowManifest,
  type StopControlMsg,
  type ZoneDefinition,
} from '../contracts/types.ts';
import type { OptiCrowdBackendAdapter } from '../adapters/backend.ts';
import { computeContentHashHex } from '../image/pipeline.ts';
import { validateAiShowDraft } from '../ai/validator.ts';
import {
  PROTOCOL_LIMITS,
  canTransitionEvent,
  canTransitionShow,
} from '../protocol/sync.ts';
import {
  computePreviewQualityReport,
  evaluateShowManifestAtTime,
  type RenderOptions,
} from '../renderer/presets.ts';
import { MarkerPoolAllocator, validateCameraObservationBatch } from '../spatial/optical.ts';
import { ZoneHysteresisTracker, validateAndTransformPose } from '../spatial/tracking.ts';

export interface PreviewFramePixel {
  readonly participantId: string;
  readonly u: number;
  readonly v: number;
  readonly mappingSource: string;
  readonly trackingState: string;
  readonly color: RgbColor;
  readonly hex: string;
  readonly activeStepId: string | null;
  readonly reason: string;
}

export class OptiCrowdCoreEngine {
  private readonly backend: OptiCrowdBackendAdapter;
  private readonly markerPool: MarkerPoolAllocator;
  private readonly zones = new Map<string, ZoneDefinition>();
  private zoneTracker: ZoneHysteresisTracker | null = null;
  private readonly lastCamSeq = new Map<string, number>();
  private readonly processedKeys = new Set<string>();
  private readonly encoder = new TextEncoder();

  constructor(
    backend: OptiCrowdBackendAdapter,
    markerPool: MarkerPoolAllocator = new MarkerPoolAllocator('DICT_4X4_50'),
  ) {
    this.backend = backend;
    this.markerPool = markerPool;
  }

  registerZone(zone: ZoneDefinition): void {
    this.zones.set(zone.zoneId, zone);
    this.zoneTracker = new ZoneHysteresisTracker([...this.zones.values()]);
  }

  async createAndOpenEvent(
    eventId: string,
    name: string,
    venue: string,
    joinCode: string,
    nowMs: number,
    actor = 'organizer',
  ): Promise<EventRecord> {
    const draft: EventRecord = {
      eventId,
      name,
      venue,
      joinCode,
      status: 'DRAFT',
      authorityEpoch: 1,
      activeMapVersion: 0,
      activeShowVersion: 0,
      registrationEpoch: 1,
      createdAtMs: nowMs,
    };
    if (!canTransitionEvent(draft.status, 'OPEN')) {
      throw new Error('Cannot transition event DRAFT -> OPEN');
    }
    const open: EventRecord = { ...draft, status: 'OPEN' };
    await this.backend.saveEvent(open);
    await this.backend.appendAudit({
      eventId,
      timestampMs: nowMs,
      actor,
      action: 'EVENT_OPENED',
      detail: `Event ${name} opened with code ${joinCode}`,
    });
    return open;
  }

  /** Allocates temporary event-scoped participant + collision-free ephemeral ArUco markerId. */
  async joinParticipant(
    eventId: string,
    zoneId: string,
    participantId: string,
    nowMs: number,
    connectionId: string | null = null,
  ): Promise<{ readonly participant: ParticipantRecord; readonly markerId: number }> {
    const event = await this.backend.getEvent(eventId);
    if (!event || event.status !== 'OPEN') {
      throw new Error(`Event ${eventId} is not OPEN.`);
    }
    const lease = this.markerPool.allocate(eventId, zoneId, participantId, event.registrationEpoch, nowMs);
    if (!lease) {
      throw new Error(`ArUco marker pool exhausted in zone ${zoneId}. Release mapped markers or open a new zone.`);
    }

    const participant: ParticipantRecord = {
      eventId,
      participantId,
      zoneId,
      status: 'JOINED',
      markerId: lease.markerId,
      mappingSource: 'MANUAL_GRID',
      viewPos: null,
      globalPos: null,
      orientationQuat: null,
      trackingState: 'lost',
      uncertaintyNorm: null,
      uncertaintyMeters: null,
      lastSeq: 0,
      lastPoseAtMs: null,
      lastAnchorId: null,
      connected: connectionId !== null,
      connectionId,
      connectedAtMs: connectionId ? nowMs : null,
      lastSeenAtMs: nowMs,
      updatedAtMs: nowMs,
    };
    await this.backend.saveParticipant(participant);
    this.zoneTracker?.assignInitialZone(participantId, zoneId);
    return { participant, markerId: lease.markerId };
  }

  /** Stages validated optical camera detections into draft participant records (never mutates live map). */
  async ingestCameraObservationBatch(
    batch: CameraObservationBatch,
    nowMs: number,
    autoUnmirrorFrontCamera = false,
  ): Promise<CameraObservationResult> {
    const zone = this.zones.get(batch.zoneId);
    const lookup = this.markerPool.getActiveLookupMap(batch.eventId, batch.zoneId, nowMs);

    const result = validateCameraObservationBatch(batch, {
      activeMarkerToParticipant: lookup,
      ...(zone ? { baselineAnchors: zone.anchors } : {}),
      lastSeqByCameraSession: this.lastCamSeq,
      processedIdempotencyKeys: this.processedKeys,
      autoUnmirrorFrontCamera,
    });

    if (result.skippedDuplicateBatch) return result;

    this.processedKeys.add(batch.idempotencyKey);
    this.lastCamSeq.set(batch.cameraSessionId, batch.seq);

    const existingList = await this.backend.listParticipants(batch.eventId, batch.zoneId);
    const existingById = new Map(existingList.map((p) => [p.participantId, p]));

    for (const obs of result.accepted) {
      const current = existingById.get(obs.participantId);
      if (!current) continue;
      const updated: ParticipantRecord = {
        ...current,
        status: 'MAPPING',
        mappingSource: 'OPTICAL_PHONE_CAMERA',
        viewPos: [obs.u, obs.v],
        trackingState: obs.trackingState,
        uncertaintyNorm: obs.uncertainty,
        lastSeenAtMs: nowMs,
        updatedAtMs: nowMs,
      };
      await this.backend.saveParticipant(updated);
    }

    return result;
  }

  /** Manual grid safety-net placement when camera/AR fails on a phone. */
  async setManualParticipantPosition(
    eventId: string,
    participantId: string,
    u: number,
    v: number,
    nowMs: number,
  ): Promise<ParticipantRecord> {
    if (u < 0 || u > 1 || v < 0 || v > 1) {
      throw new Error('Manual position (u, v) must lie inside [0..1].');
    }
    const list = await this.backend.listParticipants(eventId);
    const current = list.find((p) => p.participantId === participantId);
    if (!current) throw new Error(`Participant ${participantId} not found.`);
    const updated: ParticipantRecord = {
      ...current,
      status: 'READY',
      mappingSource: 'MANUAL_GRID',
      viewPos: [u, v],
      trackingState: 'normal',
      uncertaintyNorm: 0.05,
      updatedAtMs: nowMs,
    };
    await this.backend.saveParticipant(updated);
    return updated;
  }

  /** Validates and applies native ARCore/ARKit 6DoF pose updates with zone hysteresis. */
  async ingestNativePoseUpdate(
    eventId: string,
    update: Native6DoFPoseUpdate,
    nowMs: number,
  ): Promise<{ readonly accepted: boolean; readonly zoneSwitched: boolean; readonly needsReanchor: boolean; readonly reasons: readonly string[] }> {
    const zone = this.zones.get(update.zoneId);
    if (!zone) {
      return { accepted: false, zoneSwitched: false, needsReanchor: true, reasons: ['UNKNOWN_ZONE'] };
    }
    const list = await this.backend.listParticipants(eventId);
    const current = list.find((p) => p.participantId === update.participantId);
    if (!current) {
      return { accepted: false, zoneSwitched: false, needsReanchor: true, reasons: ['UNKNOWN_PARTICIPANT'] };
    }

    const res = validateAndTransformPose(update, {
      zone,
      lastSeq: current.lastSeq || null,
      lastGlobalPos: current.globalPos,
      lastPoseAtMs: current.lastPoseAtMs,
    });

    if (!res.accepted || !res.globalPos) {
      const flagged: ParticipantRecord = {
        ...current,
        status: res.needsReanchor ? 'RESYNC_REQUIRED' : current.status,
        trackingState: update.trackingState,
        updatedAtMs: nowMs,
      };
      await this.backend.saveParticipant(flagged);
      return { accepted: false, zoneSwitched: false, needsReanchor: res.needsReanchor, reasons: res.reasons };
    }

    let finalZoneId = current.zoneId;
    let zoneSwitched = false;
    if (this.zoneTracker) {
      const zRes = this.zoneTracker.updatePosition(current.participantId, res.globalPos, update.observedAtMs);
      finalZoneId = zRes.zoneId;
      zoneSwitched = zRes.switched;
    }

    const updated: ParticipantRecord = {
      ...current,
      zoneId: finalZoneId,
      mappingSource: update.platform === 'IOS_ARKIT' ? 'NATIVE_ARKIT' : 'NATIVE_ARCORE',
      globalPos: res.globalPos,
      orientationQuat: update.orientationQuat,
      trackingState: 'normal',
      uncertaintyMeters: update.estimatedUncertaintyM,
      lastSeq: update.seq,
      lastPoseAtMs: update.observedAtMs,
      lastAnchorId: update.lastAnchorId,
      lastSeenAtMs: nowMs,
      updatedAtMs: nowMs,
    };
    await this.backend.saveParticipant(updated);
    return { accepted: true, zoneSwitched, needsReanchor: res.needsReanchor, reasons: res.reasons };
  }

  /** Freezes all currently mapped participants into an immutable ApprovedMapVersion. */
  async approveMapVersion(
    eventId: string,
    zoneId: string,
    approvedBy: string,
    nowMs: number,
  ): Promise<ApprovedMapVersion> {
    const event = await this.backend.getEvent(eventId);
    if (!event) throw new Error(`Event ${eventId} not found.`);

    const participants = await this.backend.listParticipants(eventId, zoneId);
    const mapParticipants: Record<string, ApprovedMapParticipant> = {};
    for (const p of participants) {
      if (!p.viewPos) continue;
      mapParticipants[p.participantId] = {
        u: p.viewPos[0],
        v: p.viewPos[1],
        mappingSource: p.mappingSource,
        trackingState: p.trackingState,
        uncertainty: p.uncertaintyNorm ?? 0.05,
        ...(p.globalPos ? { globalPos: p.globalPos } : {}),
      };
    }

    const nextMapVersion = event.activeMapVersion + 1;
    const hash = computeContentHashHex(this.encoder.encode(JSON.stringify(mapParticipants)));
    const approved: ApprovedMapVersion = {
      eventId,
      zoneId,
      mapVersion: nextMapVersion,
      frame: 'view-normalized',
      status: 'APPROVED',
      participantCount: Object.keys(mapParticipants).length,
      participants: mapParticipants,
      approvedBy,
      approvedAtMs: nowMs,
      mapHash: hash,
    };

    await this.backend.saveApprovedMap(approved);
    await this.backend.saveEvent({ ...event, activeMapVersion: nextMapVersion });
    await this.backend.appendAudit({
      eventId,
      timestampMs: nowMs,
      actor: approvedBy,
      action: 'MAP_APPROVED',
      detail: `Approved mapVersion=${nextMapVersion} (${approved.participantCount} phones, hash=${hash})`,
    });
    return approved;
  }

  /** Validates an AI show draft, leaving it strictly DRAFT pending explicit human approval. */
  async stageValidatedAiDraft(
    eventId: string,
    rawAiPlan: unknown,
  ): Promise<ReturnType<typeof validateAiShowDraft>> {
    const event = await this.backend.getEvent(eventId);
    if (!event) throw new Error(`Event ${eventId} not found.`);
    const activeMap = event.activeMapVersion > 0
      ? await this.backend.getApprovedMap(eventId, event.activeMapVersion)
      : null;

    const validation = validateAiShowDraft(rawAiPlan, {
      eventId,
      showVersion: event.activeShowVersion + 1,
      mapVersion: event.activeMapVersion,
      mappedPhoneCount: activeMap?.participantCount ?? 0,
      authorityEpoch: event.authorityEpoch,
    });

    if (validation.valid && validation.sanitizedManifestDraft) {
      await this.backend.saveShowManifest(validation.sanitizedManifestDraft);
    }
    return validation;
  }

  /** Explicit human approval — distinct from draft creation and distinct from live COMMIT. */
  async approveShowManifest(
    eventId: string,
    showVersion: number,
    approvedBy: string,
    nowMs: number,
  ): Promise<ShowManifest> {
    const manifest = await this.backend.getShowManifest(eventId, showVersion);
    if (!manifest) throw new Error(`Show v${showVersion} not found.`);
    if (manifest.status !== 'DRAFT' && manifest.status !== 'VALIDATED') {
      throw new Error(`Show v${showVersion} cannot be approved from state "${manifest.status}".`);
    }

    const hash = computeContentHashHex(this.encoder.encode(JSON.stringify(manifest.timeline)));
    const approved: ShowManifest = {
      ...manifest,
      status: 'APPROVED',
      requiresHumanApproval: false,
      approvedBy,
      approvedAtMs: nowMs,
      manifestHash: hash,
    };
    await this.backend.saveShowManifest(approved);
    await this.backend.appendAudit({
      eventId,
      timestampMs: nowMs,
      actor: approvedBy,
      action: 'SHOW_APPROVED',
      detail: `Approved showVersion=${showVersion} (hash=${hash})`,
    });
    return approved;
  }

  async prepareShow(eventId: string, showVersion: number, nowMs: number, leaseMs: number = PROTOCOL_LIMITS.maxLeaseDurationMs): Promise<PrepareControlMsg> {
    const event = await this.backend.getEvent(eventId);
    const manifest = await this.backend.getShowManifest(eventId, showVersion);
    if (!event || !manifest) throw new Error('Event or show manifest missing.');
    if (!canTransitionShow(manifest.status, 'PREPARED')) {
      throw new Error(`Cannot PREPARE show from status "${manifest.status}".`);
    }

    const boundedLease = Math.min(leaseMs, PROTOCOL_LIMITS.maxLeaseDurationMs);
    const updatedManifest: ShowManifest = {
      ...manifest,
      status: 'PREPARED',
      authorityEpoch: event.authorityEpoch,
      leaseUntilMs: nowMs + boundedLease,
    };
    await this.backend.saveShowManifest(updatedManifest);
    const msg: PrepareControlMsg = {
      t: 'PREPARE',
      v: 1,
      e: event.authorityEpoch,
      s: showVersion,
      m: manifest.mapVersion,
      u: `shows/${eventId}/${showVersion}/manifest.json`,
      h: manifest.manifestHash ?? '',
      l: updatedManifest.leaseUntilMs,
    };
    await this.backend.broadcastControl(eventId, null, msg);
    return msg;
  }

  async commitShow(
    eventId: string,
    showVersion: number,
    nowMs: number,
    leadTimeMs: number = PROTOCOL_LIMITS.defaultLeadTimeSmallMs,
    leaseMs: number = PROTOCOL_LIMITS.maxLeaseDurationMs,
  ): Promise<CommitControlMsg> {
    const event = await this.backend.getEvent(eventId);
    const manifest = await this.backend.getShowManifest(eventId, showVersion);
    if (!event || !manifest) throw new Error('Event or show manifest missing.');
    if (!canTransitionShow(manifest.status, 'COMMITTED')) {
      throw new Error(`Cannot COMMIT show from status "${manifest.status}".`);
    }

    const boundedLease = Math.min(leaseMs, PROTOCOL_LIMITS.maxLeaseDurationMs);
    const startAtMs = nowMs + Math.max(0, leadTimeMs);
    const leaseUntilMs = startAtMs + boundedLease;
    const updatedManifest: ShowManifest = {
      ...manifest,
      status: 'COMMITTED',
      authorityEpoch: event.authorityEpoch,
      startAtMs,
      leaseUntilMs,
    };
    await this.backend.saveShowManifest(updatedManifest);
    await this.backend.saveEvent({ ...event, activeShowVersion: showVersion });

    const msg: CommitControlMsg = {
      t: 'COMMIT',
      v: 1,
      e: event.authorityEpoch,
      s: showVersion,
      ts: startAtMs,
      l: leaseUntilMs,
    };
    await this.backend.broadcastControl(eventId, null, msg);
    await this.backend.appendAudit({
      eventId,
      timestampMs: nowMs,
      actor: 'organizer',
      action: 'SHOW_COMMITTED',
      detail: `Committed showVersion=${showVersion} epoch=${event.authorityEpoch} startAtMs=${startAtMs}`,
    });
    return msg;
  }

  /** High-priority STOP: bumps authorityEpoch so any delayed old COMMIT is automatically rejected. */
  async stopShow(eventId: string, nowMs: number, actor = 'organizer'): Promise<StopControlMsg> {
    const event = await this.backend.getEvent(eventId);
    if (!event) throw new Error(`Event ${eventId} not found.`);
    const nextEpoch = event.authorityEpoch + 1;
    await this.backend.saveEvent({ ...event, authorityEpoch: nextEpoch });

    if (event.activeShowVersion > 0) {
      const manifest = await this.backend.getShowManifest(eventId, event.activeShowVersion);
      if (manifest) {
        await this.backend.saveShowManifest({ ...manifest, status: 'STOPPED', authorityEpoch: nextEpoch });
      }
    }

    const msg: StopControlMsg = { t: 'STOP', v: 1, e: nextEpoch, x: 1 };
    await this.backend.broadcastControl(eventId, null, msg);
    await this.backend.appendAudit({
      eventId,
      timestampMs: nowMs,
      actor,
      action: 'SHOW_STOPPED',
      detail: `STOP broadcast with new epoch=${nextEpoch}`,
    });
    return msg;
  }

  /** Evaluates actual mapped crowd preview at any timestamp using real phone positions. */
  evaluatePreviewFrame(
    map: ApprovedMapVersion,
    manifest: ShowManifest,
    estimatedServerNowMs: number,
    options: RenderOptions = {},
  ): readonly PreviewFramePixel[] {
    const pixels: PreviewFramePixel[] = [];
    for (const [participantId, p] of Object.entries(map.participants)) {
      const res = evaluateShowManifestAtTime(manifest, p.u, p.v, estimatedServerNowMs, {
        ...options,
        participantId,
      });
      pixels.push({
        participantId,
        u: p.u,
        v: p.v,
        mappingSource: p.mappingSource,
        trackingState: p.trackingState,
        color: res.color,
        hex: res.hex,
        activeStepId: res.activeStepId,
        reason: res.reason,
      });
    }
    return pixels;
  }

  analyzePreviewQuality(map: ApprovedMapVersion, primaryEffect: EffectType): PreviewQualityReport {
    return computePreviewQualityReport(map.participants, primaryEffect);
  }
}
