// Constrained Bedrock AI Show Draft Validator.
// Security & safety guarantees:
// - Strictly whitelists top-level keys, step keys, effect types, and parameter keys.
// - Rejects prompt-injection fields (scripts, commands, roles, autoApprove, live sends).
// - Enforces duration bounds, step caps, hex color format, brightness & WCAG-safe Hz limits.
// - ALWAYS outputs status="DRAFT" with requiresHumanApproval=true.

import {
  EFFECT_TYPES,
  SCHEMA_VERSION,
  type AiShowDraftPlan,
  type AiValidationResult,
  type EffectParameters,
  type EffectType,
  type SafetyProfile,
  type ShowManifest,
  type ShowTimelineStep,
} from '../contracts/types.ts';
import { HARD_MAX_TRANSITION_HZ, isValidHexColor } from '../renderer/presets.ts';

export const AI_VALIDATOR_LIMITS = {
  maxSteps: 12,
  minStepDurationMs: 1_000,
  maxStepDurationMs: 180_000,
  minTotalDurationMs: 2_000,
  maxTotalDurationMs: 300_000,
  maxPaletteColors: 8,
  maxTextLength: 24,
  minBrightness: 0.1,
  maxBrightness: 1.0,
} as const;

const ALLOWED_EFFECTS = new Set<string>(EFFECT_TYPES);
const ALLOWED_TOP_KEYS = new Set([
  'title',
  'totalDurationMs',
  'timeline',
  'safetyProfile',
  'reducedMotionFallback',
]);
const ALLOWED_STEP_KEYS = new Set([
  'effect',
  'offsetMs',
  'durationMs',
  'transitionInMs',
  'palette',
  'parameters',
]);
const ALLOWED_PARAM_KEYS = new Set([
  'speedHz',
  'directionDeg',
  'originU',
  'originV',
  'seed',
  'text',
  'countdownFrom',
  'sponsoredLabel',
]);

export interface AiValidationContext {
  readonly eventId: string;
  readonly showVersion: number;
  readonly mapVersion: number;
  readonly mappedPhoneCount: number;
  readonly authorityEpoch: number;
}

export function validateAiShowDraft(rawInput: unknown, ctx: AiValidationContext): AiValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return { valid: false, errors: ['AI draft must be a JSON object.'], warnings, sanitizedManifestDraft: null };
  }

  const plan = rawInput as AiShowDraftPlan;

  // Reject unexpected/injected top-level keys (blocks autoApprove, sendLive, role, script, etc.)
  for (const key of Object.keys(plan)) {
    if (!ALLOWED_TOP_KEYS.has(key)) {
      errors.push(`Forbidden or unknown top-level key "${key}".`);
    }
  }

  if (typeof plan.title !== 'string' || plan.title.trim().length === 0 || plan.title.length > 80) {
    errors.push('Invalid title (must be non-empty string <= 80 chars).');
  }

  if (
    typeof plan.totalDurationMs !== 'number' ||
    !Number.isFinite(plan.totalDurationMs) ||
    plan.totalDurationMs < AI_VALIDATOR_LIMITS.minTotalDurationMs ||
    plan.totalDurationMs > AI_VALIDATOR_LIMITS.maxTotalDurationMs
  ) {
    errors.push(
      `totalDurationMs must be between ${AI_VALIDATOR_LIMITS.minTotalDurationMs} and ${AI_VALIDATOR_LIMITS.maxTotalDurationMs}.`,
    );
  }

  if (!Array.isArray(plan.timeline) || plan.timeline.length === 0) {
    errors.push('timeline must be a non-empty array.');
  } else if (plan.timeline.length > AI_VALIDATOR_LIMITS.maxSteps) {
    errors.push(`timeline exceeds max ${AI_VALIDATOR_LIMITS.maxSteps} steps.`);
  }

  // Validate safety profile
  const rawSafety = plan.safetyProfile;
  const maxBrightness = rawSafety?.maxBrightness ?? 0.9;
  const maxTransitionHz = rawSafety?.maxTransitionHz ?? 1.8;
  const reducedMotion = rawSafety?.reducedMotion ?? false;

  if (
    typeof maxBrightness !== 'number' ||
    !Number.isFinite(maxBrightness) ||
    maxBrightness < AI_VALIDATOR_LIMITS.minBrightness ||
    maxBrightness > AI_VALIDATOR_LIMITS.maxBrightness
  ) {
    errors.push(`safetyProfile.maxBrightness must be in [${AI_VALIDATOR_LIMITS.minBrightness}, ${AI_VALIDATOR_LIMITS.maxBrightness}].`);
  }
  if (
    typeof maxTransitionHz !== 'number' ||
    !Number.isFinite(maxTransitionHz) ||
    maxTransitionHz <= 0 ||
    maxTransitionHz > HARD_MAX_TRANSITION_HZ
  ) {
    errors.push(`safetyProfile.maxTransitionHz must be > 0 and <= ${HARD_MAX_TRANSITION_HZ} Hz (strobe protection).`);
  }
  if (typeof reducedMotion !== 'boolean') {
    errors.push('safetyProfile.reducedMotion must be boolean.');
  }

  // Validate reduced motion fallback
  let rmEffect: 'SOLID' | 'GRADIENT' = 'SOLID';
  let rmPalette: string[] = ['#4540C7'];
  if (plan.reducedMotionFallback) {
    if (plan.reducedMotionFallback.effect !== 'SOLID' && plan.reducedMotionFallback.effect !== 'GRADIENT') {
      errors.push('reducedMotionFallback.effect must be "SOLID" or "GRADIENT".');
    } else {
      rmEffect = plan.reducedMotionFallback.effect;
    }
    if (
      !Array.isArray(plan.reducedMotionFallback.palette) ||
      plan.reducedMotionFallback.palette.length === 0 ||
      !plan.reducedMotionFallback.palette.every((c) => typeof c === 'string' && isValidHexColor(c))
    ) {
      errors.push('reducedMotionFallback.palette must contain valid #RRGGBB hex strings.');
    } else {
      rmPalette = plan.reducedMotionFallback.palette.slice(0, AI_VALIDATOR_LIMITS.maxPaletteColors);
    }
  } else {
    warnings.push('No reducedMotionFallback provided; defaulted to calm SOLID #4540C7.');
  }

  // Validate timeline steps
  const sanitizedSteps: ShowTimelineStep[] = [];
  if (Array.isArray(plan.timeline)) {
    plan.timeline.forEach((rawStep, idx) => {
      if (!rawStep || typeof rawStep !== 'object' || Array.isArray(rawStep)) {
        errors.push(`Step ${idx} must be an object.`);
        return;
      }
      for (const k of Object.keys(rawStep)) {
        if (!ALLOWED_STEP_KEYS.has(k)) {
          errors.push(`Step ${idx}: forbidden or unknown key "${k}".`);
        }
      }

      if (typeof rawStep.effect !== 'string' || !ALLOWED_EFFECTS.has(rawStep.effect)) {
        errors.push(`Step ${idx}: effect "${String(rawStep.effect)}" is not in whitelist.`);
        return;
      }
      const effect = rawStep.effect as EffectType;

      if (typeof rawStep.offsetMs !== 'number' || !Number.isFinite(rawStep.offsetMs) || rawStep.offsetMs < 0) {
        errors.push(`Step ${idx}: offsetMs must be a finite number >= 0.`);
      }
      if (
        typeof rawStep.durationMs !== 'number' ||
        !Number.isFinite(rawStep.durationMs) ||
        rawStep.durationMs < AI_VALIDATOR_LIMITS.minStepDurationMs ||
        rawStep.durationMs > AI_VALIDATOR_LIMITS.maxStepDurationMs
      ) {
        errors.push(`Step ${idx}: durationMs out of safe range.`);
      }
      if (
        typeof rawStep.offsetMs === 'number' &&
        typeof rawStep.durationMs === 'number' &&
        Number.isFinite(rawStep.offsetMs) &&
        Number.isFinite(rawStep.durationMs) &&
        rawStep.offsetMs + rawStep.durationMs > plan.totalDurationMs + 1
      ) {
        errors.push(`Step ${idx}: exceeds totalDurationMs (${plan.totalDurationMs}ms).`);
      }

      if (
        rawStep.transitionInMs !== undefined &&
        (typeof rawStep.transitionInMs !== 'number' ||
          !Number.isFinite(rawStep.transitionInMs) ||
          rawStep.transitionInMs < 0 ||
          rawStep.transitionInMs > rawStep.durationMs)
      ) {
        errors.push(`Step ${idx}: invalid transitionInMs.`);
      }

      if (
        !Array.isArray(rawStep.palette) ||
        rawStep.palette.length === 0 ||
        rawStep.palette.length > AI_VALIDATOR_LIMITS.maxPaletteColors ||
        !rawStep.palette.every((c: unknown) => typeof c === 'string' && isValidHexColor(c))
      ) {
        errors.push(`Step ${idx}: palette must contain 1..${AI_VALIDATOR_LIMITS.maxPaletteColors} valid #RRGGBB colors.`);
      }

      let cleanParams: EffectParameters | undefined;
      if (rawStep.parameters !== undefined) {
        if (!rawStep.parameters || typeof rawStep.parameters !== 'object' || Array.isArray(rawStep.parameters)) {
          errors.push(`Step ${idx}: parameters must be an object.`);
        } else {
          for (const pk of Object.keys(rawStep.parameters)) {
            if (!ALLOWED_PARAM_KEYS.has(pk)) {
              errors.push(`Step ${idx}: forbidden or unknown parameter "${pk}".`);
            }
          }
          const p = rawStep.parameters;
          const speedHz = p['speedHz'];
          if (
            speedHz !== undefined &&
            (typeof speedHz !== 'number' ||
              !Number.isFinite(speedHz) ||
              speedHz <= 0 ||
              speedHz > Math.min(maxTransitionHz, HARD_MAX_TRANSITION_HZ))
          ) {
            errors.push(`Step ${idx}: speedHz exceeds safe max (${Math.min(maxTransitionHz, HARD_MAX_TRANSITION_HZ)} Hz).`);
          }
          const text = p['text'];
          if (text !== undefined && (typeof text !== 'string' || text.length > AI_VALIDATOR_LIMITS.maxTextLength || !/^[A-Za-z0-9 ]+$/.test(text))) {
            errors.push(`Step ${idx}: text must be alphanumeric/spaces <= ${AI_VALIDATOR_LIMITS.maxTextLength} chars.`);
          }
          cleanParams = {
            ...(typeof p['speedHz'] === 'number' ? { speedHz: p['speedHz'] } : {}),
            ...(typeof p['directionDeg'] === 'number' ? { directionDeg: p['directionDeg'] } : {}),
            ...(typeof p['originU'] === 'number' ? { originU: p['originU'] } : {}),
            ...(typeof p['originV'] === 'number' ? { originV: p['originV'] } : {}),
            ...(typeof p['seed'] === 'number' ? { seed: Math.floor(p['seed']) } : {}),
            ...(typeof p['text'] === 'string' ? { text: p['text'].toUpperCase() } : {}),
            ...(typeof p['countdownFrom'] === 'number' ? { countdownFrom: Math.floor(p['countdownFrom']) } : {}),
            ...(typeof p['sponsoredLabel'] === 'string' ? { sponsoredLabel: p['sponsoredLabel'] } : {}),
          };
        }
      }

      if (ctx.mappedPhoneCount < 9 && (effect === 'TEXT_SCROLL' || effect === 'SPONSOR_LOGO' || effect === 'IMAGE')) {
        warnings.push(`Step ${idx} ("${effect}") may look coarse on only ${ctx.mappedPhoneCount} phone(s).`);
      }

      sanitizedSteps.push({
        id: `ai_step_${idx + 1}`,
        effect,
        offsetMs: rawStep.offsetMs,
        durationMs: rawStep.durationMs,
        ...(rawStep.transitionInMs !== undefined ? { transitionInMs: rawStep.transitionInMs } : {}),
        palette: Array.isArray(rawStep.palette)
          ? rawStep.palette.filter((c: unknown): c is string => typeof c === 'string').map((c: string) => c.toUpperCase())
          : [],
        ...(cleanParams ? { parameters: cleanParams } : {}),
      });
    });
  }

  if (errors.length > 0) {
    return { valid: false, errors, warnings, sanitizedManifestDraft: null };
  }

  const safetyProfile: SafetyProfile = {
    maxBrightness,
    maxTransitionHz,
    reducedMotion,
  };

  // ALWAYS DRAFT + requiresHumanApproval = true — AI can never approve or execute live
  const sanitizedManifestDraft: ShowManifest = {
    schemaVersion: SCHEMA_VERSION,
    eventId: ctx.eventId,
    showVersion: ctx.showVersion,
    mapVersion: ctx.mapVersion,
    title: plan.title.trim(),
    status: 'DRAFT',
    authorityEpoch: ctx.authorityEpoch,
    startAtMs: 0,
    durationMs: plan.totalDurationMs,
    leaseUntilMs: 0,
    assetHashes: {},
    timeline: sanitizedSteps,
    safetyProfile,
    reducedMotionFallback: {
      effect: rmEffect,
      palette: rmPalette,
    },
    requiresHumanApproval: true,
  };

  return { valid: true, errors: [], warnings, sanitizedManifestDraft };
}
