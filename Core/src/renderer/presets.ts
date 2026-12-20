// Pure deterministic pixel renderer for ALL 13 OptiCrowd presets.
// Identical pure math so Android (Kotlin), iOS (Swift), and Organizer Web Preview
// evaluate the exact same RGB value for (step, u, v, elapsedMs, seed).
//
// Safety guarantees:
// - Strictly NO strobes or rapid flashes (transition speed clamped <= 2.5 Hz).
// - Neutral dark fallback (#09132B) outside active timeline, before startAtMs, or after leaseUntilMs.
// - Reduced-motion mode forces calm SOLID/GRADIENT fallback.

import {
  NEUTRAL_RGB,
  type ApprovedMapParticipant,
  type EffectType,
  type PreviewQualityReport,
  type RgbColor,
  type SafetyProfile,
  type ShowManifest,
  type ShowTimelineStep,
} from '../contracts/types.ts';
import { clamp } from '../spatial/math.ts';

export const DEFAULT_SAFETY_PROFILE: SafetyProfile = {
  maxBrightness: 0.9,
  maxTransitionHz: 2.0, // strictly below WCAG 3 flashes/sec threshold
  reducedMotion: false,
};

export const HARD_MAX_TRANSITION_HZ = 2.5 as const;

export function parseHexColor(hex: string): RgbColor {
  const cleaned = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return NEUTRAL_RGB;
  return {
    r: parseInt(cleaned.slice(0, 2), 16),
    g: parseInt(cleaned.slice(2, 4), 16),
    b: parseInt(cleaned.slice(4, 6), 16),
  };
}

export function rgbToHex(c: RgbColor): string {
  const to2 = (n: number): string => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${to2(c.r)}${to2(c.g)}${to2(c.b)}`.toUpperCase();
}

export function isValidHexColor(hex: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(hex.trim());
}

export function lerpColor(a: RgbColor, b: RgbColor, t: number): RgbColor {
  const k = clamp(t, 0, 1);
  return {
    r: Math.round(a.r + (b.r - a.r) * k),
    g: Math.round(a.g + (b.g - a.g) * k),
    b: Math.round(a.b + (b.b - a.b) * k),
  };
}

export function scaleBrightness(c: RgbColor, factor: number): RgbColor {
  const f = clamp(factor, 0, 1);
  return {
    r: Math.round(c.r * f),
    g: Math.round(c.g * f),
    b: Math.round(c.b * f),
  };
}

function samplePalette(palette: readonly RgbColor[], t: number): RgbColor {
  if (palette.length === 0) return NEUTRAL_RGB;
  if (palette.length === 1) return palette[0]!;
  const k = clamp(t, 0, 1) * (palette.length - 1);
  const idx = Math.floor(k);
  const frac = k - idx;
  const a = palette[idx]!;
  const b = palette[Math.min(idx + 1, palette.length - 1)]!;
  return lerpColor(a, b, frac);
}

function hsvToRgb(hDeg: number, s: number, v: number): RgbColor {
  const h = ((hDeg % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (h < 60) [rp, gp, bp] = [c, x, 0];
  else if (h < 120) [rp, gp, bp] = [x, c, 0];
  else if (h < 180) [rp, gp, bp] = [0, c, x];
  else if (h < 240) [rp, gp, bp] = [0, x, c];
  else if (h < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

/** Deterministic integer hash [0..1) suitable for exact cross-platform parity. */
export function deterministicHash01(x: number, y: number, seed: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

// Compact 5x7 uppercase bitmap glyphs for coarse crowd TEXT_SCROLL / COUNTDOWN masks
const GLYPHS_5X7: Readonly<Record<string, readonly string[]>> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '11100'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function sampleGlyphPixel(ch: string, gx: number, gy: number): boolean {
  const rows = GLYPHS_5X7[ch.toUpperCase()] ?? GLYPHS_5X7[' '];
  if (!rows || gy < 0 || gy >= 7 || gx < 0 || gx >= 5) return false;
  return rows[gy]?.[gx] === '1';
}

function rgbLuminance(c: RgbColor): number {
  return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
}

/** Smoothly maps t in [0..1] from lightest palette shade (t=0) to darkest (t=1). */
function evaluateLightToDarkStop(palette: readonly RgbColor[], t: number): RgbColor {
  const sorted = [...palette].sort((a, b) => rgbLuminance(b) - rgbLuminance(a));
  const brightest = sorted[0] ?? NEUTRAL_RGB;
  const darkest = sorted[sorted.length - 1] ?? NEUTRAL_RGB;
  const lightStop = rgbLuminance(brightest) < 210 ? lerpColor(brightest, { r: 255, g: 255, b: 255 }, 0.38) : brightest;
  const darkStop = rgbLuminance(darkest) > 65 ? scaleBrightness(darkest, 0.22) : darkest;
  const midStop = sorted.length >= 3 ? sorted[1]! : lerpColor(lightStop, darkStop, 0.5);
  return samplePalette([lightStop, midStop, darkStop], clamp(t, 0, 1));
}

function projectAxis(u: number, v: number, directionDeg: number): number {
  const rad = (directionDeg * Math.PI) / 180;
  const cx = u - 0.5;
  const cy = v - 0.5;
  return cx * Math.cos(rad) + cy * Math.sin(rad) + 0.5;
}

export interface RenderOptions {
  readonly safetyProfile?: SafetyProfile;
  readonly reducedMotion?: boolean;
  readonly participantId?: string;
  readonly preSampledImageColors?: Readonly<Record<string, RgbColor>>;
}

/**
 * Pure deterministic effect evaluator:
 * color = evaluate(effect, u, v, elapsedMs, seed)
 * Returns clamped 8-bit RGB respecting safetyProfile brightness & transition Hz limits.
 */
export function evaluateEffectColor(
  step: ShowTimelineStep,
  rawU: number,
  rawV: number,
  elapsedMs: number,
  options: RenderOptions = {},
): RgbColor {
  const safety = options.safetyProfile ?? DEFAULT_SAFETY_PROFILE;
  const u = clamp(rawU, 0, 1);
  const v = clamp(rawV, 0, 1);
  const tSec = Math.max(0, elapsedMs) / 1000;
  const maxHz = Math.min(HARD_MAX_TRANSITION_HZ, Math.max(0.05, safety.maxTransitionHz));
  const rawSpeed = step.parameters?.speedHz ?? 0.5;
  const speedHz = clamp(rawSpeed, 0.05, maxHz);
  const dirDeg = step.parameters?.directionDeg ?? 0;
  const seed = step.parameters?.seed ?? 2027;
  const palette = step.palette.length > 0 ? step.palette.map(parseHexColor) : [parseHexColor('#4540C7')];
  const bg = palette.length >= 2 ? palette[0]! : NEUTRAL_RGB;
  const fg = palette.length >= 2 ? palette[palette.length - 1]! : palette[0]!;

  // Reduced motion safety override: calm static/gentle blend, zero movement/pulsing
  if (options.reducedMotion || safety.reducedMotion) {
    if (step.effect === 'LR_LIGHT_TO_DARK') return scaleBrightness(evaluateLightToDarkStop(palette, u), safety.maxBrightness);
    if (step.effect === 'TB_LIGHT_TO_DARK') return scaleBrightness(evaluateLightToDarkStop(palette, v), safety.maxBrightness);
    if (step.effect === 'CORNER_SPECTRUM') return scaleBrightness(hsvToRgb((u * 180 + v * 90) % 360, 0.9, 0.95), safety.maxBrightness);
    const blend = step.effect === 'SOLID' ? bg : samplePalette(palette, clamp(u, 0, 1));
    return scaleBrightness(blend, safety.maxBrightness);
  }

  let out: RgbColor = NEUTRAL_RGB;

  switch (step.effect) {
    case 'SOLID': {
      out = palette[0]!;
      break;
    }

    case 'GRADIENT': {
      const axis = projectAxis(u, v, dirDeg);
      out = samplePalette(palette, axis);
      break;
    }

    case 'STAGE_ZONES': {
      // Constant per spatial stage quadrant; changes cleanly from one solid color to another when position changes
      const mid = palette.length >= 2 ? palette[1]! : palette[0]!;
      const atOrigin = u <= 0.03 && v <= 0.03;
      if (atOrigin) out = bg;
      else if (u < 0.5 && v < 0.5) out = lerpColor(bg, mid, 0.55);
      else if (u >= 0.5 && v < 0.5) out = mid;
      else if (u < 0.5 && v >= 0.5) out = fg;
      else out = lerpColor(mid, fg, 0.55);
      break;
    }

    case 'SPLIT_LR': {
      // Constant per stage half: Origin (0,0) = Color A, Left = Color B, Right = Color C
      const mid = palette.length >= 2 ? palette[1]! : palette[0]!;
      if (u <= 0.03 && v <= 0.03) out = bg;
      else if (u < 0.5) out = mid;
      else out = fg;
      break;
    }

    case 'RADIAL_SPOTLIGHT': {
      // Constant by distance from spotlight origin: outer = Color A, mid ring = Color B, core = Color C
      const mid = palette.length >= 2 ? palette[1]! : palette[0]!;
      const ou = clamp(step.parameters?.originU ?? 0.5, 0, 1);
      const ov = clamp(step.parameters?.originV ?? 0.5, 0, 1);
      const dist = Math.sqrt((u - ou) * (u - ou) + (v - ov) * (v - ov));
      if (u <= 0.03 && v <= 0.03) out = bg;
      else if (dist < 0.24) out = fg;
      else if (dist < 0.45) out = mid;
      else out = bg;
      break;
    }

    case 'LR_LIGHT_TO_DARK': {
      out = evaluateLightToDarkStop(palette, u);
      break;
    }

    case 'TB_LIGHT_TO_DARK': {
      out = evaluateLightToDarkStop(palette, v);
      break;
    }

    case 'CORNER_SPECTRUM': {
      out = hsvToRgb((u * 180 + v * 90) % 360, 0.9, 0.95);
      break;
    }

    case 'WAVE': {
      const axis = projectAxis(u, v, dirDeg);
      const phase = 0.5 + 0.5 * Math.sin(2 * Math.PI * (axis * 1.25 - tSec * speedHz));
      out = samplePalette(palette, phase);
      break;
    }

    case 'RIPPLE': {
      const ou = clamp(step.parameters?.originU ?? 0.5, 0, 1);
      const ov = clamp(step.parameters?.originV ?? 0.5, 0, 1);
      const dist = Math.sqrt((u - ou) * (u - ou) + (v - ov) * (v - ov));
      const phase = 0.5 + 0.5 * Math.sin(2 * Math.PI * (dist * 2.2 - tSec * speedHz));
      out = samplePalette(palette, phase);
      break;
    }

    case 'RAINBOW': {
      const axis = projectAxis(u, v, dirDeg);
      const hue = (axis * 360 + tSec * speedHz * 180) % 360;
      out = hsvToRgb(hue, 0.85, 0.95);
      break;
    }

    case 'SNOWFALL': {
      // Deterministic seeded slow winter flakes over night sky (no flashing)
      const cols = 10;
      const col = Math.floor(u * cols);
      const fallOffset = (deterministicHash01(col, 1, seed) + tSec * Math.min(speedHz, 0.45)) % 1;
      const distToFlake = Math.abs(v - fallOffset);
      const sparkle = deterministicHash01(col, Math.floor(tSec * 0.5), seed);
      const intensity = distToFlake < 0.14 ? (1 - distToFlake / 0.14) * (0.65 + 0.35 * sparkle) : 0;
      out = lerpColor(bg, fg, intensity);
      break;
    }

    case 'COUNTDOWN': {
      const from = Math.max(1, Math.min(9, Math.floor(step.parameters?.countdownFrom ?? 5)));
      const secIndex = Math.floor(tSec);
      const digit = Math.max(0, from - (secIndex % (from + 1)));
      const frac = tSec - secIndex;
      const fade = frac < 0.2 ? frac / 0.2 : frac > 0.8 ? (1 - frac) / 0.2 : 1;
      const gx = Math.floor(u * 5);
      const gy = Math.floor(v * 7);
      const lit = sampleGlyphPixel(String(digit), gx, gy);
      out = lit ? lerpColor(bg, fg, 0.35 + 0.65 * fade) : bg;
      break;
    }

    case 'CHRISTMAS_TREE': {
      // Simple high-contrast tree silhouette readable even on coarse layouts
      const dy = v;
      const dx = Math.abs(u - 0.5);
      const isTrunk = dy > 0.78 && dy <= 0.95 && dx < 0.1;
      const isStar = dy >= 0.04 && dy <= 0.18 && dx < 0.12;
      const halfWidthAtY = 0.06 + (dy - 0.16) * 0.68;
      const isCanopy = dy >= 0.16 && dy <= 0.8 && dx <= halfWidthAtY;
      if (isStar) out = { r: 255, g: 215, b: 80 };
      else if (isCanopy) out = fg;
      else if (isTrunk) out = { r: 120, g: 72, b: 36 };
      else out = bg;
      break;
    }

    case 'SNOWFLAKE': {
      const dx = u - 0.5;
      const dy = v - 0.5;
      const r = Math.sqrt(dx * dx + dy * dy);
      const theta = Math.atan2(dy, dx) + tSec * Math.min(speedHz, 0.25) * 0.6;
      const spoke = Math.abs(Math.cos(3 * theta));
      const ring = r < 0.42 && r > 0.05;
      const mask = ring && spoke > 0.82 ? 1 : r <= 0.12 ? 1 : 0;
      out = mask > 0 ? fg : bg;
      break;
    }

    case 'TEXT_SCROLL': {
      const rawText = (step.parameters?.text ?? '2027').trim().toUpperCase();
      const text = rawText.length > 0 ? `${rawText} ` : '2027 ';
      const totalCols = Math.max(6, text.length * 6);
      const visibleCols = Math.min(26, totalCols);
      const scrollCols = tSec * Math.min(speedHz, 1.5) * 4;
      const virtualX = Math.floor((u * visibleCols + scrollCols) % totalCols);
      const charIdx = Math.floor(virtualX / 6);
      const localX = virtualX % 6;
      const gy = Math.floor(clamp(v * 7, 0, 6.9999));
      const ch = text[charIdx] ?? ' ';
      const lit = localX < 5 && sampleGlyphPixel(ch, localX, gy);
      out = lit ? fg : bg;
      break;
    }

    case 'SPONSOR_LOGO': {
      // Uses inlineSampleGrid or pre-sampled map if available, else clean split sponsor palette
      if (options.participantId && options.preSampledImageColors?.[options.participantId]) {
        out = options.preSampledImageColors[options.participantId]!;
      } else if (step.parameters?.inlineSampleGrid) {
        const g = step.parameters.inlineSampleGrid;
        const ix = Math.floor(clamp(u, 0, 0.9999) * g.width);
        const iy = Math.floor(clamp(v, 0, 0.9999) * g.height);
        const hex = g.hexPixels[iy * g.width + ix];
        out = hex ? parseHexColor(hex) : bg;
      } else {
        out = samplePalette(palette, u);
      }
      break;
    }

    case 'GENTLE_DISCO': {
      // Smooth continuous hue/palette sweep capped well below strobe threshold
      const safeHz = Math.min(speedHz, 1.0);
      const idxWave = 0.5 + 0.5 * Math.sin(2 * Math.PI * (tSec * safeHz + deterministicHash01(Math.round(u * 4), Math.round(v * 4), seed) * 0.4));
      out = samplePalette(palette, idxWave);
      break;
    }

    case 'IMAGE': {
      if (options.participantId && options.preSampledImageColors?.[options.participantId]) {
        out = options.preSampledImageColors[options.participantId]!;
      } else if (step.parameters?.inlineSampleGrid) {
        const g = step.parameters.inlineSampleGrid;
        const ix = Math.floor(clamp(u, 0, 0.9999) * g.width);
        const iy = Math.floor(clamp(v, 0, 0.9999) * g.height);
        const hex = g.hexPixels[iy * g.width + ix];
        out = hex ? parseHexColor(hex) : NEUTRAL_RGB;
      } else {
        out = NEUTRAL_RGB;
      }
      break;
    }
  }

  return scaleBrightness(out, safety.maxBrightness);
}

const PLAYABLE_MANIFEST_STATUSES = new Set(['COMMITTED', 'SCHEDULED', 'PLAYING']);

function mergeSafetyLimits(
  manifestSafety: SafetyProfile,
  overrideSafety?: SafetyProfile,
): SafetyProfile {
  if (!overrideSafety) return manifestSafety;
  return {
    maxBrightness: Math.min(manifestSafety.maxBrightness, overrideSafety.maxBrightness),
    maxTransitionHz: Math.min(manifestSafety.maxTransitionHz, overrideSafety.maxTransitionHz),
    reducedMotion: Boolean(manifestSafety.reducedMotion || overrideSafety.reducedMotion),
  };
}

/**
 * Evaluates a full ShowManifest for a phone at an estimated server UTC timestamp.
 * Automatically returns neutral #09132B if:
 * - show is not COMMITTED/SCHEDULED/PLAYING (drafts/approved/prepared must use previewShowManifestAtTime)
 * - serverNowMs < startAtMs (waiting for lead time)
 * - serverNowMs > leaseUntilMs (expired lease safety cutoff!)
 * - serverNowMs >= startAtMs + durationMs (show finished)
 */
export function evaluateShowManifestAtTime(
  manifest: ShowManifest,
  u: number,
  v: number,
  estimatedServerNowMs: number,
  options: RenderOptions = {},
): { readonly color: RgbColor; readonly hex: string; readonly activeStepId: string | null; readonly reason: string } {
  if (!PLAYABLE_MANIFEST_STATUSES.has(manifest.status)) {
    return { color: NEUTRAL_RGB, hex: rgbToHex(NEUTRAL_RGB), activeStepId: null, reason: `SHOW_${manifest.status}` };
  }
  if (estimatedServerNowMs > manifest.leaseUntilMs) {
    return { color: NEUTRAL_RGB, hex: rgbToHex(NEUTRAL_RGB), activeStepId: null, reason: 'LEASE_EXPIRED' };
  }
  return evaluateManifestFrames(manifest, u, v, estimatedServerNowMs, options);
}

/**
 * Preview-only evaluator for DRAFT / VALIDATED / APPROVED / PREPARED organizer previews.
 * Never grants live playback authority to attendee devices.
 */
export function previewShowManifestAtTime(
  manifest: ShowManifest,
  u: number,
  v: number,
  previewNowMs: number,
  options: RenderOptions = {},
): { readonly color: RgbColor; readonly hex: string; readonly activeStepId: string | null; readonly reason: string } {
  return evaluateManifestFrames(manifest, u, v, previewNowMs, options);
}

function evaluateManifestFrames(
  manifest: ShowManifest,
  u: number,
  v: number,
  estimatedServerNowMs: number,
  options: RenderOptions = {},
): { readonly color: RgbColor; readonly hex: string; readonly activeStepId: string | null; readonly reason: string } {
  const elapsedMs = estimatedServerNowMs - manifest.startAtMs;
  if (elapsedMs < 0) {
    return { color: NEUTRAL_RGB, hex: rgbToHex(NEUTRAL_RGB), activeStepId: null, reason: 'WAITING_FOR_START' };
  }
  if (elapsedMs >= manifest.durationMs) {
    return { color: NEUTRAL_RGB, hex: rgbToHex(NEUTRAL_RGB), activeStepId: null, reason: 'SHOW_ENDED' };
  }

  // Locate active timeline step
  let activeStep: ShowTimelineStep | null = null;
  let prevStep: ShowTimelineStep | null = null;
  for (const step of manifest.timeline) {
    if (elapsedMs >= step.offsetMs && elapsedMs < step.offsetMs + step.durationMs) {
      activeStep = step;
      break;
    }
    if (step.offsetMs + step.durationMs <= elapsedMs) {
      prevStep = step;
    }
  }

  if (!activeStep) {
    return { color: NEUTRAL_RGB, hex: rgbToHex(NEUTRAL_RGB), activeStepId: null, reason: 'TIMELINE_GAP' };
  }

  const stepElapsed = elapsedMs - activeStep.offsetMs;
  // Low-power / stricter device safety limits can ONLY tighten (never loosen) manifest limits
  const effectiveSafety = mergeSafetyLimits(manifest.safetyProfile ?? DEFAULT_SAFETY_PROFILE, options.safetyProfile);
  const evalOpts: RenderOptions = {
    ...options,
    safetyProfile: effectiveSafety,
    reducedMotion: Boolean(options.reducedMotion || effectiveSafety.reducedMotion),
  };

  if (evalOpts.reducedMotion) {
    const rmStep: ShowTimelineStep = {
      id: 'reduced-motion-fallback',
      effect: manifest.reducedMotionFallback.effect,
      offsetMs: 0,
      durationMs: manifest.durationMs,
      palette: manifest.reducedMotionFallback.palette,
    };
    const rmColor = evaluateEffectColor(rmStep, u, v, stepElapsed, evalOpts);
    return { color: rmColor, hex: rgbToHex(rmColor), activeStepId: activeStep.id, reason: 'REDUCED_MOTION' };
  }

  let color = evaluateEffectColor(activeStep, u, v, stepElapsed, evalOpts);

  // Smooth fade-in crossfade from previous step (or neutral)
  const fadeMs = Math.max(0, activeStep.transitionInMs ?? 0);
  if (fadeMs > 0 && stepElapsed < fadeMs) {
    const fromColor = prevStep
      ? evaluateEffectColor(prevStep, u, v, prevStep.durationMs, evalOpts)
      : NEUTRAL_RGB;
    color = lerpColor(fromColor, color, stepElapsed / fadeMs);
  }

  return { color, hex: rgbToHex(color), activeStepId: activeStep.id, reason: 'PLAYING' };
}

/** Honest preview coverage & sparsity analysis using ACTUAL mapped positions (never invents pixels). */
export function computePreviewQualityReport(
  participants: Readonly<Record<string, ApprovedMapParticipant>>,
  effect: EffectType,
): PreviewQualityReport {
  const list = Object.values(participants);
  let opticalCount = 0;
  let nativeArCount = 0;
  let manualCount = 0;

  for (const p of list) {
    if (p.mappingSource === 'OPTICAL_PHONE_CAMERA') opticalCount++;
    else if (p.mappingSource === 'NATIVE_ARCORE' || p.mappingSource === 'NATIVE_ARKIT') nativeArCount++;
    else manualCount++;
  }

  let minSpacing = list.length >= 2 ? Infinity : 0;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!;
      const b = list[j]!;
      const d = Math.sqrt((a.u - b.u) * (a.u - b.u) + (a.v - b.v) * (a.v - b.v));
      if (d < minSpacing) minSpacing = d;
    }
  }

  const warnings: string[] = [];
  if (list.length === 0) {
    warnings.push('No mapped phones available. Preview is empty.');
  }
  if (manualCount > 0) {
    warnings.push(`${manualCount} phone(s) use MANUAL_GRID fallback placement.`);
  }
  const highResEffect = effect === 'TEXT_SCROLL' || effect === 'SPONSOR_LOGO' || effect === 'IMAGE';
  const recommendedSimpleFallback = list.length < 9 && highResEffect;
  if (recommendedSimpleFallback) {
    warnings.push(
      `Only ${list.length} mapped phone(s): "${effect}" will look coarse. Prefer SOLID, GRADIENT, WAVE, or quadrant color pattern.`,
    );
  }
  if (list.length >= 2 && minSpacing < 0.05) {
    warnings.push(`Tightly clustered phones detected (min spacing ${(minSpacing * 100).toFixed(1)}% of frame); possible overlap or glare.`);
  }

  // Heuristic spread/coverage score (NOT a calibrated percentage)
  let coverageScore = 0;
  if (list.length > 0) {
    const us = list.map((p) => p.u);
    const vs = list.map((p) => p.v);
    const spanU = Math.max(...us) - Math.min(...us);
    const spanV = Math.max(...vs) - Math.min(...vs);
    const areaFactor = list.length >= 4 ? clamp(spanU * spanV * 2.5, 0.1, 1) : 0.25;
    const countFactor = clamp(list.length / 16, 0.1, 1);
    coverageScore = Number((areaFactor * 0.5 + countFactor * 0.5).toFixed(3));
  }

  return {
    participantCount: list.length,
    opticalCount,
    nativeArCount,
    manualCount,
    coverageScore,
    minSpacingNorm: Number(minSpacing.toFixed(4)),
    warnings,
    recommendedSimpleFallback,
  };
}
