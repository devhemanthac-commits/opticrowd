// Bridge connecting the React UI prototype (design/) directly to the real
// headless OptiCrowd Core Processing Unit (../Core/src/).
// Zero duplicated math — every color, safety clamp, marker lease, and
// authority epoch check executes the exact same Core code.

import {
  DEFAULT_SAFETY_PROFILE,
  MarkerPoolAllocator,
  NEUTRAL_HEX,
  PROTOCOL_LIMITS,
  PlaybackAuthorityGuard,
  SCHEMA_VERSION,
  evaluateShowManifestAtTime,
  getAruco4x4Grid,
  type CommitControlMsg,
  type EffectType,
  type PrepareControlMsg,
  type ShowManifest,
  type StopControlMsg,
} from '../../../Core/src/index.ts';

export {
  DEFAULT_SAFETY_PROFILE,
  NEUTRAL_HEX,
  PROTOCOL_LIMITS,
  PlaybackAuthorityGuard,
  evaluateShowManifestAtTime,
  type CommitControlMsg,
  type EffectType,
  type PrepareControlMsg,
  type ShowManifest,
  type StopControlMsg,
};

export interface DemoPhoneSlot {
  readonly id: string;
  readonly label: string;
  readonly u: number;
  readonly v: number;
}

/** Realistic 4-phone 2x2 observer coordinates from Core's assumed-sensor-fixtures. */
export const DEMO_PHONE_SLOTS: readonly DemoPhoneSlot[] = [
  { id: 'p_uuid_01a9f2', label: 'P1 · TL', u: 0.285, v: 0.34 },
  { id: 'p_uuid_02b8e4', label: 'P2 · TR', u: 0.71, v: 0.348 },
  { id: 'p_uuid_03c7d6', label: 'P3 · BL', u: 0.292, v: 0.725 },
  { id: 'p_uuid_04d6c8', label: 'P4 · BR', u: 0.704, v: 0.718 },
];

export const SELECTABLE_DEMO_EFFECTS: readonly { readonly id: EffectType; readonly label: string }[] = [
  { id: 'WAVE', label: 'Sunset Wave' },
  { id: 'RIPPLE', label: 'Stage Ripple' },
  { id: 'SNOWFALL', label: 'Snowfall' },
  { id: 'RAINBOW', label: 'Rainbow' },
  { id: 'GENTLE_DISCO', label: 'Gentle Disco' },
  { id: 'SNOWFLAKE', label: 'Snowflake' },
  { id: 'CHRISTMAS_TREE', label: 'Tree Mask' },
  { id: 'COUNTDOWN', label: 'Countdown' },
  { id: 'TEXT_SCROLL', label: '2027 Scroll' },
  { id: 'GRADIENT', label: 'Gradient' },
];

/** Builds a valid, safety-clamped Sunset Coral & Amber ShowManifest for demo playback. */
export function buildDemoShowManifest(
  eventId: string,
  effect: EffectType,
  showVersion: number,
  authorityEpoch: number,
  startAtMs: number,
): ShowManifest {
  const durationMs = 60_000;
  return {
    schemaVersion: SCHEMA_VERSION,
    eventId,
    showVersion,
    mapVersion: 1,
    title: `OptiCrowd Live · ${effect}`,
    status: 'COMMITTED',
    authorityEpoch,
    startAtMs,
    durationMs,
    leaseUntilMs: startAtMs + PROTOCOL_LIMITS.maxLeaseDurationMs,
    assetHashes: {},
    timeline: [
      {
        id: `demo_${effect.toLowerCase()}`,
        effect,
        offsetMs: 0,
        durationMs,
        transitionInMs: 600,
        palette: ['#1A1014', '#D93B25', '#FF6B52', '#FBBF49'],
        parameters: {
          speedHz: 0.45,
          directionDeg: 0,
          originU: 0.5,
          originV: 0.5,
          seed: 2027,
          text: '2027',
          countdownFrom: 5,
        },
      },
    ],
    safetyProfile: {
      ...DEFAULT_SAFETY_PROFILE,
      maxBrightness: 0.92,
      maxTransitionHz: 2.0,
    },
    reducedMotionFallback: {
      effect: 'SOLID',
      palette: ['#D93B25'],
    },
    requiresHumanApproval: false,
  };
}

/** Allocates a deterministic non-anchor ephemeral 4x4 marker ID (4..49) via Core's allocator. */
const demoPool = new MarkerPoolAllocator('DICT_4X4_50', [0, 1, 2, 3]);
export function leaseDemoMarkerId(eventId: string, participantId = 'local-attendee'): number {
  const lease = demoPool.allocate(eventId, 'ZONE_A', participantId, 1, Date.now());
  return lease?.markerId ?? 10;
}

/**
 * Returns the official OpenCV 5.1 DICT_4X4_50 canonical 4x4 bit matrix
 * (verified 50/50 x 4 rotations). 1 = BLACK, 0 = WHITE.
 * Anchors: 0=TL, 1=TR, 2=BR, 3=BL. Attendee pool: 4..49.
 */
export function buildMarker4x4Grid(markerId: number): readonly (readonly number[])[] {
  const safeId = Number.isInteger(markerId) && markerId >= 0 && markerId <= 49 ? markerId : 4;
  return getAruco4x4Grid(safeId);
}
