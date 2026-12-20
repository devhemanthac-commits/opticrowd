// OptiCrowd Core Processing Unit — Frozen Interim Contracts (v1.1)
//
// Design rules enforced in these types:
// 1. Strict separation of coordinate frames: "view-normalized" [0..1] vs "global-meters" (ARCore/ARKit RH +Y up, -Z forward).
// 2. Zero PII / hardware IDs (no IMEI, MAC, permanent fingerprint, or continuous GPS).
// 3. Erasable TypeScript syntax only (no TS enums) so Node 24 executes natively and Kotlin porting stays 1:1.

export const SCHEMA_VERSION = '1.1' as const;
export const NEUTRAL_HEX = '#09132B' as const;
export const NEUTRAL_RGB: RgbColor = { r: 9, g: 19, b: 43 };

export type CoordinateFrame = 'view-normalized' | 'global-meters';

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Quat {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

/** Row-major 4x4 homogeneous transform matrix. */
export type Mat4 = readonly [
  readonly [number, number, number, number],
  readonly [number, number, number, number],
  readonly [number, number, number, number],
  readonly [number, number, number, number],
];

export interface RgbColor {
  readonly r: number; // 0..255 integer
  readonly g: number; // 0..255 integer
  readonly b: number; // 0..255 integer
}

export type UVPoint = readonly [number, number];
export type MarkerQuad = readonly [UVPoint, UVPoint, UVPoint, UVPoint]; // TL, TR, BR, BL

// ---------------------------------------------------------------------------
// State Machines
// ---------------------------------------------------------------------------

export type EventStatus = 'DRAFT' | 'OPEN' | 'CLOSED';

export type ParticipantStatus =
  | 'JOINED'
  | 'MAPPING'
  | 'READY'
  | 'PLAYING'
  | 'RESYNC_REQUIRED'
  | 'LEFT';

export type ShowStatus =
  | 'DRAFT'
  | 'VALIDATED'
  | 'APPROVED'
  | 'PREPARED'
  | 'COMMITTED'
  | 'SCHEDULED'
  | 'PLAYING'
  | 'STOPPED'
  | 'COMPLETED'
  | 'EXPIRED';

export type OrderStatus =
  | 'RESERVED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'READY'
  | 'COLLECTED'
  | 'CANCELED'
  | 'EXPIRED';

// ---------------------------------------------------------------------------
// Tracking, Mapping & Device Context
// ---------------------------------------------------------------------------

export type MappingSource =
  | 'OPTICAL_PHONE_CAMERA'
  | 'NATIVE_ARCORE'
  | 'NATIVE_ARKIT'
  | 'MANUAL_GRID';

export type TrackingState = 'normal' | 'limited' | 'lost';

export type MotionState = 'STATIONARY' | 'ROTATING' | 'TRANSLATING' | 'SHAKE';

export type ThermalState = 'nominal' | 'fair' | 'serious' | 'critical';

export type VisibilityState = 'FOREGROUND' | 'BACKGROUND' | 'LOCKED';

export type ArPlatform = 'ANDROID_ARCORE' | 'IOS_ARKIT';

export type ArCoreTrackingState = 'TRACKING' | 'PAUSED' | 'STOPPED';
export type ArCoreFailureReason =
  | 'NONE'
  | 'BAD_STATE'
  | 'INSUFFICIENT_LIGHT'
  | 'INSUFFICIENT_FEATURES'
  | 'EXCESSIVE_MOTION'
  | 'CAMERA_UNAVAILABLE';

export type ArKitTrackingState = 'normal' | 'limited' | 'notAvailable';
export type ArKitTrackingReason =
  | 'NONE'
  | 'initializing'
  | 'excessiveMotion'
  | 'insufficientFeatures'
  | 'relocalizing';

export type QualityFlag =
  | 'LOW_CONTRAST'
  | 'GLARE_BLOOM'
  | 'MOTION_BLUR'
  | 'EDGE_CLIPPED'
  | 'OBLIQUE_ANGLE'
  | 'DUPLICATE_IN_FRAME'
  | 'UNMATCHED_MARKER'
  | 'IPPE_FLIP_RISK'
  | 'LOW_AREA';

export type MarkerDictionary = 'DICT_4X4_50' | 'DICT_4X4_100';

export type MarkerLeaseStatus = 'ACTIVE' | 'MAPPED_RELEASED' | 'EXPIRED';

export interface MarkerLease {
  readonly eventId: string;
  readonly zoneId: string;
  readonly registrationEpoch: number;
  readonly markerId: number;
  readonly participantId: string;
  readonly status: MarkerLeaseStatus;
  readonly leasedAtMs: number;
  readonly expiresAtMs: number;
}

export interface CameraIntrinsics {
  readonly fx: number;
  readonly fy: number;
  readonly cx: number;
  readonly cy: number;
}

export interface CameraDistortionCoeffs {
  readonly k1: number;
  readonly k2: number;
  readonly p1: number;
  readonly p2: number;
  readonly k3: number;
}

export interface CameraCalibration {
  readonly cameraSessionId: string;
  readonly facing: 'rear' | 'front';
  readonly deviceOrientationDeg: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly aspectRatio: string;
  readonly intrinsics: CameraIntrinsics;
  readonly distortionCoeffs: CameraDistortionCoeffs;
  readonly calibrationReprojErrPx: number;
  readonly focusLocked: boolean;
  readonly exposureLocked: boolean;
}

export interface ZoneBoundsMeters {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface ZoneHysteresisConfig {
  readonly minDwellMs: number;
  readonly borderBufferMeters: number;
}

export interface ReferenceAnchor {
  readonly anchorId: string;
  readonly markerId: number;
  readonly isFixedInfrastructure: true;
  readonly finish: 'matte_non_glare' | 'other';
  readonly physicalSizeMeters: number;
  readonly globalPoseMeters: Vec3;
  readonly baselineDetection?: {
    readonly u: number;
    readonly v: number;
    readonly corners: MarkerQuad;
  };
}

export interface ZoneDefinition {
  readonly eventId: string;
  readonly zoneId: string;
  readonly markerDictionary: MarkerDictionary;
  readonly T_global_zone: Mat4;
  readonly boundsMeters?: ZoneBoundsMeters;
  readonly hysteresis: ZoneHysteresisConfig;
  readonly anchors: readonly ReferenceAnchor[];
}

export interface ArUcoDetection {
  readonly markerId: number;
  readonly u: number;
  readonly v: number;
  readonly corners: MarkerQuad;
  readonly cornersPx?: MarkerQuad;
  readonly sideLengthPx?: number;
  readonly apparentAreaRatio: number;
  readonly rollDeg?: number;
  readonly dwellFrames: number;
  readonly trackingState: TrackingState;
  readonly uncertainty: number;
  readonly reprojectionErrorPx?: number;
  readonly ippeErrorRatio?: number;
  readonly qualityFlags: readonly QualityFlag[];
  readonly estimatedPhysicalMarkerWidthM?: number | null;
}

export interface AnchorObservation {
  readonly anchorId: string;
  readonly u: number;
  readonly v: number;
  readonly corners: MarkerQuad;
  readonly confidence: TrackingState;
}

export interface CameraObservationBatch {
  readonly schemaVersion: string;
  readonly idempotencyKey: string;
  readonly eventId: string;
  readonly zoneId: string;
  readonly cameraSessionId: string;
  readonly seq: number;
  readonly capturedAtMs: number;
  readonly frame: 'view-normalized';
  readonly captureMode: 'SNAPSHOT' | 'CONTINUOUS_SCAN';
  readonly cameraMeta: {
    readonly widthPx: number;
    readonly heightPx: number;
    readonly facing: 'rear' | 'front';
    readonly deviceOrientationDeg: number;
    readonly focusLocked?: boolean;
    readonly exposureLocked?: boolean;
    readonly calibrationReprojErrPx?: number;
  };
  readonly anchors: readonly AnchorObservation[];
  readonly detections: readonly ArUcoDetection[];
  readonly rejectedCount?: number;
}

export interface AcceptedOpticalObservation {
  readonly markerId: number;
  readonly participantId: string;
  readonly u: number;
  readonly v: number;
  readonly corners: MarkerQuad;
  readonly apparentAreaRatio: number;
  readonly uncertainty: number;
  readonly trackingState: TrackingState;
  readonly mappingSource: 'OPTICAL_PHONE_CAMERA';
  readonly observedAtMs: number;
}

export interface RejectedObservationEntry {
  readonly markerId: number;
  readonly reasons: readonly string[];
}

export interface CameraObservationResult {
  readonly accepted: readonly AcceptedOpticalObservation[];
  readonly rejected: readonly RejectedObservationEntry[];
  readonly unmatchedMarkerIds: readonly number[];
  readonly duplicateMarkerIds: readonly number[];
  readonly cameraShiftedWarning: boolean;
  readonly mirrorWarning: boolean;
  readonly calibrationWarning: string | null;
  readonly warnings: readonly string[];
  readonly skippedDuplicateBatch: boolean;
}

export interface Native6DoFPoseUpdate {
  readonly participantId: string;
  readonly zoneId: string;
  readonly mapVersion: number;
  readonly seq: number;
  readonly observedAtMs: number;
  readonly frame: 'global-meters';
  readonly platform: ArPlatform;
  readonly p_local: Vec3;
  readonly position?: Vec3; // global meters once transformed by T_global_zone
  readonly orientationQuat: Quat;
  readonly trackingState: TrackingState;
  readonly rawPlatformState?: ArCoreTrackingState | ArKitTrackingState;
  readonly rawPlatformReason: ArCoreFailureReason | ArKitTrackingReason | string;
  readonly lastAnchorId: string | null;
  readonly timeSinceAnchorSec: number | null;
  readonly distanceSinceAnchorM: number | null;
  readonly estimatedUncertaintyM: number | null;
}

export interface ImuMotionGuardPacket {
  readonly participantId: string;
  readonly isFusedSensor: boolean;
  readonly samplingHz: number;
  readonly linearAccelMagMps2: number;
  readonly angularVelMagRadps: number;
  readonly motionState?: MotionState;
}

export interface DeviceCapabilitiesContext {
  readonly participantId: string;
  readonly arSupported: boolean;
  readonly hasDepthOrLiDAR: boolean;
  readonly mappingSource: MappingSource;
  readonly visibilityState: VisibilityState;
  readonly batteryPct: number;
  readonly thermalState: ThermalState;
  readonly reducedMotionEnabled: boolean;
}

export interface ParticipantRecord {
  readonly eventId: string;
  readonly participantId: string;
  readonly zoneId: string;
  readonly status: ParticipantStatus;
  readonly markerId: number | null;
  readonly mappingSource: MappingSource;
  readonly viewPos: UVPoint | null; // "view-normalized" [0..1]
  readonly globalPos: Vec3 | null; // "global-meters" (ARCore/ARKit RH)
  readonly orientationQuat: Quat | null;
  readonly trackingState: TrackingState;
  readonly uncertaintyNorm: number | null;
  readonly uncertaintyMeters: number | null;
  readonly lastSeq: number;
  readonly lastPoseAtMs: number | null;
  readonly lastAnchorId: string | null;
  readonly connected: boolean;
  readonly connectionId: string | null;
  readonly connectedAtMs: number | null;
  readonly lastSeenAtMs: number | null;
  readonly updatedAtMs: number;
}

export interface ApprovedMapParticipant {
  readonly u: number;
  readonly v: number;
  readonly mappingSource: MappingSource;
  readonly trackingState: TrackingState;
  readonly uncertainty: number;
  readonly globalPos?: Vec3;
}

export interface ApprovedMapVersion {
  readonly eventId: string;
  readonly zoneId: string;
  readonly mapVersion: number;
  readonly frame: 'view-normalized';
  readonly status: 'APPROVED' | 'SUPERSEDED';
  readonly participantCount: number;
  readonly participants: Readonly<Record<string, ApprovedMapParticipant>>;
  readonly approvedBy: string;
  readonly approvedAtMs: number;
  readonly mapHash: string;
}

// ---------------------------------------------------------------------------
// Effects, Presets, Image Sampling & Show Manifest
// ---------------------------------------------------------------------------

export const EFFECT_TYPES = [
  'SOLID',
  'GRADIENT',
  'STAGE_ZONES',
  'SPLIT_LR',
  'RADIAL_SPOTLIGHT',
  'LR_LIGHT_TO_DARK',
  'TB_LIGHT_TO_DARK',
  'CORNER_SPECTRUM',
  'WAVE',
  'RIPPLE',
  'RAINBOW',
  'SNOWFALL',
  'COUNTDOWN',
  'CHRISTMAS_TREE',
  'SNOWFLAKE',
  'TEXT_SCROLL',
  'SPONSOR_LOGO',
  'GENTLE_DISCO',
  'IMAGE',
] as const;

export type EffectType = (typeof EFFECT_TYPES)[number];

export interface SafetyProfile {
  /** Max allowed luminance brightness scale (0.1 .. 1.0). */
  readonly maxBrightness: number;
  /** Max allowed flash/oscillation frequency in Hz (strictly <= 2.5 Hz per WCAG three-flashes margin). */
  readonly maxTransitionHz: number;
  /** Force gentler transitions for reduced-motion accessibility. */
  readonly reducedMotion: boolean;
}

export interface EffectParameters {
  /** Speed multiplier / cycles per second (clamped to safetyProfile.maxTransitionHz). */
  readonly speedHz?: number;
  /** Angle in degrees for directional effects (0 = left-to-right, 90 = top-to-bottom). */
  readonly directionDeg?: number;
  /** Normalized origin point for RIPPLE or focal masks. */
  readonly originU?: number;
  readonly originV?: number;
  /** Deterministic seed integer. */
  readonly seed?: number;
  /** Optional text string for TEXT_SCROLL (short uppercase legible text). */
  readonly text?: string;
  /** Countdown start number (e.g. 5, 4, 3, 2, 1). */
  readonly countdownFrom?: number;
  /** Optional compact image asset key/hash for IMAGE or SPONSOR_LOGO. */
  readonly assetRef?: string;
  /** Optional label for SPONSOR_LOGO. */
  readonly sponsoredLabel?: string;
  /** Pre-sampled image colors keyed by participantId (or small inline grid). */
  readonly inlineSampleGrid?: {
    readonly width: number;
    readonly height: number;
    readonly hexPixels: readonly string[];
  };
}

export interface ShowTimelineStep {
  readonly id: string;
  readonly effect: EffectType;
  readonly offsetMs: number;
  readonly durationMs: number;
  readonly transitionInMs?: number;
  readonly palette: readonly string[]; // #RRGGBB hex codes
  readonly parameters?: EffectParameters;
  readonly targetZones?: readonly string[];
}

export interface ShowManifest {
  readonly schemaVersion: string;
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
  readonly safetyProfile: SafetyProfile;
  readonly reducedMotionFallback: {
    readonly effect: 'SOLID' | 'GRADIENT';
    readonly palette: readonly string[];
  };
  readonly requiresHumanApproval: boolean;
  readonly approvedBy?: string;
  readonly approvedAtMs?: number;
  readonly manifestHash?: string;
}

export interface PreviewQualityReport {
  readonly participantCount: number;
  readonly opticalCount: number;
  readonly nativeArCount: number;
  readonly manualCount: number;
  readonly coverageScore: number; // heuristic 0..1 coverage indicator (NOT calibrated %)
  readonly minSpacingNorm: number;
  readonly warnings: readonly string[];
  readonly recommendedSimpleFallback: boolean;
}

// ---------------------------------------------------------------------------
// Image Sampling Pipeline
// ---------------------------------------------------------------------------

export type CropMode = 'contain' | 'crop';
export type AllowedImageFormat = 'png' | 'jpeg' | 'webp';

export interface ImageValidationResult {
  readonly valid: boolean;
  readonly detectedFormat: AllowedImageFormat | null;
  readonly width: number;
  readonly height: number;
  readonly byteLength: number;
  readonly errors: readonly string[];
}

export interface ImageSamplingConfig {
  readonly cropMode: CropMode;
  readonly footprintRadiusPx: number; // >= 0 box-averaging radius
  readonly maxBrightness: number; // 0.1..1.0
  readonly neutralHex?: string;
}

export interface PixelAssignment {
  readonly participantId: string;
  readonly u: number;
  readonly v: number;
  readonly ix: number | null;
  readonly iy: number | null;
  readonly color: RgbColor;
  readonly hex: string;
  readonly outOfBounds: boolean;
}

export interface SampledImageResult {
  readonly assignments: readonly PixelAssignment[];
  readonly inBoundsCount: number;
  readonly outOfBoundsCount: number;
  readonly warnings: readonly string[];
  readonly assetHash: string;
}

// ---------------------------------------------------------------------------
// Clock Sync & Compact WebSocket Control Protocol
// ---------------------------------------------------------------------------

export interface NtpSample {
  readonly t1MonotonicMs: number;
  readonly t2ServerRecvMs: number;
  readonly t3ServerSendMs: number;
  readonly t4MonotonicMs: number;
  readonly rttMs: number;
  readonly clockOffsetMs: number;
  readonly uncertaintyMs: number;
}

export interface ClockSyncEstimate {
  readonly valid: boolean;
  readonly clockOffsetMs: number;
  readonly bestRttMs: number;
  readonly uncertaintyMs: number;
  readonly acceptedSamples: number;
  readonly rejectedSamples: number;
  readonly syncedAtMonotonicMs: number;
  readonly reason?: string;
}

export interface PrepareControlMsg {
  readonly t: 'PREPARE';
  readonly v: number; // schema short version (1)
  readonly e: number; // authorityEpoch
  readonly s: number; // showVersion
  readonly m: number; // mapVersion
  readonly u: string; // manifestUrl or ID
  readonly h: string; // short manifest hash
  readonly l: number; // leaseUntilMs
}

export interface ReadyAckControlMsg {
  readonly t: 'READY_ACK';
  readonly v: number;
  readonly e: number;
  readonly s: number;
  readonly m: number;
  readonly p: string; // participantId
  readonly um: number; // uncertaintyMs
  readonly ok: 0 | 1;
  readonly r?: string; // optional short rejection reason
}

export interface CommitControlMsg {
  readonly t: 'COMMIT';
  readonly v: number;
  readonly e: number; // authorityEpoch
  readonly s: number; // showVersion
  readonly ts: number; // startAtMs (server UTC ms)
  readonly l: number; // leaseUntilMs
}

export interface StopControlMsg {
  readonly t: 'STOP';
  readonly v: number;
  readonly e: number; // new higher authorityEpoch
  readonly x: 1;
}

export interface RenewLeaseControlMsg {
  readonly t: 'RENEW';
  readonly v: number;
  readonly e: number;
  readonly s: number;
  readonly l: number; // new leaseUntilMs
}

export type CompactControlMessage =
  | PrepareControlMsg
  | ReadyAckControlMsg
  | CommitControlMsg
  | StopControlMsg
  | RenewLeaseControlMsg;

export interface ControlDecision {
  readonly accepted: boolean;
  readonly action: 'PREPARED' | 'COMMITTED' | 'STOPPED' | 'RENEWED' | 'IGNORED' | 'EXPIRED';
  readonly reason: string;
}

// ---------------------------------------------------------------------------
// AI Show Draft Authoring & Validation
// ---------------------------------------------------------------------------

export interface AiShowDraftRequest {
  readonly eventId: string;
  readonly prompt: string;
  readonly targetDurationMs: number;
  readonly mappedPhoneCount: number;
  readonly reducedMotionPreferred?: boolean;
}

export interface AiShowDraftTimelineItem {
  readonly effect: string;
  readonly offsetMs: number;
  readonly durationMs: number;
  readonly transitionInMs?: number;
  readonly palette: readonly string[];
  readonly parameters?: Record<string, unknown>;
}

export interface AiShowDraftPlan {
  readonly title: string;
  readonly totalDurationMs: number;
  readonly timeline: readonly AiShowDraftTimelineItem[];
  readonly safetyProfile?: {
    readonly maxBrightness?: number;
    readonly maxTransitionHz?: number;
    readonly reducedMotion?: boolean;
  };
  readonly reducedMotionFallback?: {
    readonly effect: string;
    readonly palette: readonly string[];
  };
  readonly [extraKey: string]: unknown;
}

export interface AiValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
  readonly sanitizedManifestDraft: ShowManifest | null;
}

// ---------------------------------------------------------------------------
// Event & Commerce Support (Basic Interim)
// ---------------------------------------------------------------------------

export interface EventRecord {
  readonly eventId: string;
  readonly name: string;
  readonly venue: string;
  readonly joinCode: string;
  readonly status: EventStatus;
  readonly authorityEpoch: number;
  readonly activeMapVersion: number;
  readonly activeShowVersion: number;
  readonly registrationEpoch: number;
  readonly createdAtMs: number;
}
