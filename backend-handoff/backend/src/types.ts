export type SlotId = 'TL' | 'TR' | 'BL' | 'BR';
export type EventStatus = 'DRAFT' | 'OPEN' | 'CLOSED';
export type ShowStatus =
  | 'IDLE'
  | 'PREPARED'
  | 'COMMITTED'
  | 'PLAYING'
  | 'STOPPED'
  | 'EXPIRED'
  | 'COMPLETED';

export interface SlotDefinition {
  readonly slot: SlotId;
  readonly label: string;
  readonly u: number;
  readonly v: number;
  readonly zoneId: string;
}

export const SLOT_DEFS: readonly SlotDefinition[] = Object.freeze([
  { slot: 'TL', label: 'Phone 1', u: 0, v: 0, zoneId: 'ZONE_A' },
  { slot: 'TR', label: 'Phone 2', u: 0, v: 0, zoneId: 'ZONE_A' },
  { slot: 'BL', label: 'Phone 3', u: 0, v: 0, zoneId: 'ZONE_A' },
  { slot: 'BR', label: 'Phone 4', u: 0, v: 0, zoneId: 'ZONE_A' },
]);

export const MAX_LEASE_MS = 30_000;
export const DEFAULT_PREPARE_WINDOW_MS = 120_000;
export const PARTICIPANT_STALE_MS = 15_000;
export const CAMERA_SESSION_TTL_MS = 15 * 60 * 1000;
export const DEFAULT_TTL_SECONDS = 24 * 60 * 60; // 24h cleanup (never used for immediate expiry)
export const RESERVED_ANCHOR_IDS: readonly number[] = Object.freeze([0, 1, 2, 3]);
export const MIN_ATTENDEE_MARKER_ID = 4;
export const MAX_ATTENDEE_MARKER_ID = 49;

export interface ShowTimelineStep {
  readonly id: string;
  readonly effect: string;
  readonly offsetMs: number;
  readonly durationMs: number;
  readonly transitionInMs: number;
  readonly palette: readonly string[];
  readonly parameters: Readonly<Record<string, unknown>>;
}

export interface ShowManifest {
  readonly schemaVersion: '1.1';
  readonly eventId: string;
  readonly showVersion: number;
  readonly mapVersion: number;
  readonly title: string;
  readonly status: ShowStatus;
  readonly authorityEpoch: number;
  readonly startAtMs: number;
  readonly durationMs: number;
  readonly leaseUntilMs: number;
  readonly assetHashes: Readonly<Record<string, string>>;
  readonly timeline: readonly ShowTimelineStep[];
  readonly safetyProfile: {
    readonly maxBrightness: number;
    readonly maxTransitionHz: number;
    readonly reducedMotion: boolean;
  };
  readonly reducedMotionFallback: {
    readonly effect: string;
    readonly palette: readonly string[];
  };
  readonly requiresHumanApproval: boolean;
}

export interface EventMetaItem {
  PK: string;
  SK: 'META';
  entityType: 'EVENT';
  eventId: string;
  joinCode: string;
  name: string;
  venue: string;
  ownerSub: string;
  status: EventStatus;
  zoneId: string;
  mapVersion: number;
  registrationEpoch?: number;
  authorityEpoch: number;
  showVersion: number;
  showStatus: ShowStatus;
  preparedExpiresAtMs: number | null;
  preparedEpoch: number | null;
  preparedShowVersion: number | null;
  preparedMapVersion: number | null;
  manifest: ShowManifest | null;
  startAtMs: number | null;
  durationMs: number;
  leaseUntilMs: number | null;
  createdAtMs: number;
  updatedAtMs: number;
  expiresAt: number;
}

export interface CodeIndexItem {
  PK: string;
  SK: 'EVENT';
  entityType: 'CODE_INDEX';
  joinCode: string;
  eventId: string;
  expiresAt: number;
}

export interface ApprovedParticipantPosition {
  readonly participantId: string;
  readonly markerId: number | null;
  readonly u: number;
  readonly v: number;
  readonly mappingSource: string;
  readonly uncertainty: number;
  readonly approvedAtMs: number;
}

export interface MapVersionItem {
  PK: string;
  SK: string; // MAP#0002
  entityType: 'MAP_VERSION';
  eventId: string;
  mapVersion: number;
  zoneId: string;
  frame: 'view-normalized';
  approvedAtMs: number;
  approvedBySub: string;
  participants: Record<string, ApprovedParticipantPosition>;
  expiresAt: number;
}

export interface MapDraftItem {
  PK: string;
  SK: 'MAP#DRAFT';
  entityType: 'MAP_DRAFT';
  eventId: string;
  draftVersion: number;
  zoneId: string;
  cameraSessionId: string;
  frame: 'view-normalized';
  capturedAtMs: number;
  receivedAtMs: number;
  facing: string;
  expectedCount: number;
  acceptedCount: number;
  rejectedCount: number;
  missingParticipantIds: string[];
  unmatchedMarkerIds: number[];
  duplicateMarkerIds: number[];
  processedIdempotencyKeys: string[];
  warnings: string[];
  anchorDriftDetected?: boolean;
  participants: Record<string, {
    participantId: string;
    markerId: number | null;
    u: number;
    v: number;
    apparentAreaRatio: number;
    uncertainty: number;
    trackingState: string;
    mappingSource: string;
    observedAtMs: number;
  }>;
  expiresAt: number;
}

export interface CameraSessionItem {
  PK: string;
  SK: string; // CAMSESS#<sessionId>
  entityType: 'CAMERA_SESSION';
  eventId: string;
  sessionId: string;
  zoneId: string;
  registrationEpoch: number;
  pairingCodeHash: string;
  pairingUsed: boolean;
  cameraTokenHash: string;
  status: 'OPEN' | 'CLOSED';
  createdAtMs: number;
  expiresAtMs: number;
  lastScanAtMs: number | null;
  lastSeq: number;
  baselineAnchors?: { anchorId: number; u: number; v: number }[] | null;
  expiresAt: number;
}

export interface SlotClaimItem {
  PK: string;
  SK: `SLOT#${SlotId}`;
  entityType: 'SLOT';
  eventId: string;
  slot: SlotId;
  u: number;
  v: number;
  zoneId: string;
  status: 'ACTIVE' | 'LEFT';
  participantId: string;
  userSub?: string | null;
  displayName?: string | null;
  markerId?: number | null;
  registrationEpoch?: number;
  approvedPos?: ApprovedParticipantPosition | null;
  positionStale?: boolean;
  motionState?: 'STATIONARY' | 'ROTATING' | 'TRANSLATING' | 'SHAKE';
  trackingState?: 'normal' | 'limited' | 'lost';
  arCapability?: string | null;
  lastPoseSeq?: number | null;
  lastPoseAtMs?: number | null;
  guestTokenHash: string;
  joinedAtMs: number;
  lastSeenAtMs: number;
  readyEpoch: number | null;
  readyShowVersion: number | null;
  readyMapVersion: number | null;
  syncUncertaintyMs: number | null;
  expiresAt: number;
}

export interface UserProfileItem {
  PK: string;
  SK: 'PROFILE';
  entityType: 'USER_PROFILE';
  sub: string;
  email: string;
  displayName: string;
  role: 'organizer' | 'participant';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OrgEventSummaryItem {
  PK: string;
  SK: string; // ORG_EVENT#<eventId>
  entityType: 'ORG_EVENT';
  eventId: string;
  joinCode: string;
  name: string;
  venue: string;
  status: EventStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UserJoinedEventItem {
  PK: string;
  SK: string; // JOINED#<eventId>
  entityType: 'USER_JOINED_EVENT';
  eventId: string;
  joinCode: string;
  eventName: string;
  venue: string;
  participantId: string;
  guestToken: string;
  slot: SlotId;
  markerId: number | null;
  joinedAtMs: number;
  expiresAt: number;
}

export const DEFAULT_WINTER_SWEEP_MANIFEST = Object.freeze({
  title: 'Winter Four-Corner Sweep',
  durationMs: 60_000,
  timeline: [
    {
      id: 'winter_sweep',
      effect: 'WAVE',
      offsetMs: 0,
      durationMs: 60_000,
      transitionInMs: 800,
      palette: ['#0E2447', '#3B82F6', '#7DD3FC', '#FBBF49'],
      parameters: {
        speedHz: 0.22,
        directionDeg: 35,
        seed: 2027,
      },
    },
  ],
  safetyProfile: {
    maxBrightness: 0.9,
    maxTransitionHz: 1.5,
    reducedMotion: false,
  },
  reducedMotionFallback: {
    effect: 'SOLID',
    palette: ['#3B82F6'],
  },
});

export const Keys = {
  eventMeta: (eventId: string) => ({ PK: `EVENT#${eventId}`, SK: 'META' as const }),
  codeIndex: (code: string) => ({ PK: `CODE#${code.toUpperCase()}`, SK: 'EVENT' as const }),
  slot: (eventId: string, slot: SlotId) => ({ PK: `EVENT#${eventId}`, SK: `SLOT#${slot}` as const }),
  cameraSession: (eventId: string, sessionId: string) => ({
    PK: `EVENT#${eventId}`,
    SK: `CAMSESS#${sessionId}` as const,
  }),
  mapDraft: (eventId: string) => ({ PK: `EVENT#${eventId}`, SK: 'MAP#DRAFT' as const }),
  mapVersion: (eventId: string, version: number) => ({
    PK: `EVENT#${eventId}`,
    SK: `MAP#${String(version).padStart(4, '0')}` as const,
  }),
  userProfile: (sub: string) => ({ PK: `USER#${sub}`, SK: 'PROFILE' as const }),
  orgEventSummary: (sub: string, eventId: string) => ({
    PK: `USER#${sub}`,
    SK: `ORG_EVENT#${eventId}` as const,
  }),
  userJoinedEvent: (sub: string, eventId: string) => ({
    PK: `USER#${sub}`,
    SK: `JOINED#${eventId}` as const,
  }),
  toExpiresAt: (nowMs: number, ttlSeconds: number = DEFAULT_TTL_SECONDS) =>
    Math.floor(nowMs / 1000) + Math.max(60, Math.floor(ttlSeconds)),
};

export function normalizeCode(raw: unknown): string {
  return String(raw ?? '').trim().toUpperCase();
}

export function isValidJoinCode(code: string): boolean {
  return /^[A-Z0-9_-]{3,24}$/.test(code);
}

export function isValidEventId(id: string): boolean {
  return /^[A-Za-z0-9_-]{3,64}$/.test(id);
}

export function buildValidatedManifest(
  raw: unknown,
  meta: EventMetaItem,
  epoch: number,
  showVersion: number,
  status: ShowStatus,
  startAtMs: number,
  leaseUntilMs: number,
): ShowManifest {
  const src = (raw && typeof raw === 'object' ? raw : DEFAULT_WINTER_SWEEP_MANIFEST) as Record<string, unknown>;
  const durationMs = Math.max(5_000, Math.min(300_000, Number(src['durationMs']) || 60_000));
  const rawTimeline = Array.isArray(src['timeline']) ? src['timeline'] : [];
  const timeline: ShowTimelineStep[] = rawTimeline.length > 0
    ? rawTimeline.map((item, i) => {
        const step = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        const palette = Array.isArray(step['palette']) && step['palette'].length > 0
          ? step['palette'].map(String)
          : ['#0E2447', '#3B82F6', '#7DD3FC', '#FBBF49'];
        const params = (step['parameters'] && typeof step['parameters'] === 'object'
          ? step['parameters']
          : {}) as Record<string, unknown>;
        return {
          id: String(step['id'] || `step_${i + 1}`).slice(0, 64),
          effect: String(step['effect'] || 'WAVE').slice(0, 32),
          offsetMs: Math.max(0, Number(step['offsetMs']) || 0),
          durationMs: Math.max(1_000, Number(step['durationMs']) || durationMs),
          transitionInMs: Math.max(0, Number(step['transitionInMs']) || 0),
          palette,
          parameters: {
            ...params,
            speedHz: Math.min(2.0, Math.max(0.05, Number(params['speedHz']) || 0.22)),
          },
        };
      })
    : DEFAULT_WINTER_SWEEP_MANIFEST.timeline.map((s) => ({ ...s }));

  const sp = (src['safetyProfile'] && typeof src['safetyProfile'] === 'object'
    ? src['safetyProfile']
    : {}) as Record<string, unknown>;
  const rm = (src['reducedMotionFallback'] && typeof src['reducedMotionFallback'] === 'object'
    ? src['reducedMotionFallback']
    : {}) as Record<string, unknown>;

  return {
    schemaVersion: '1.1',
    eventId: meta.eventId,
    showVersion,
    mapVersion: meta.mapVersion,
    title: String(src['title'] || 'Winter Four-Corner Sweep').slice(0, 80),
    status,
    authorityEpoch: epoch,
    startAtMs,
    durationMs,
    leaseUntilMs,
    assetHashes: {},
    timeline,
    safetyProfile: {
      maxBrightness: Math.min(1.0, Math.max(0.1, Number(sp['maxBrightness'] ?? 0.9))),
      maxTransitionHz: Math.min(2.5, Math.max(0.1, Number(sp['maxTransitionHz'] ?? 1.5))),
      reducedMotion: Boolean(sp['reducedMotion']),
    },
    reducedMotionFallback: {
      effect: String(rm['effect'] || 'SOLID').slice(0, 32),
      palette: Array.isArray(rm['palette']) && rm['palette'].length > 0
        ? rm['palette'].map(String)
        : ['#3B82F6'],
    },
    requiresHumanApproval: false,
  };
}
