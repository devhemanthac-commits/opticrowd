import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SAFETY_PROFILE,
  EFFECT_TYPES,
  NEUTRAL_HEX,
  computePreviewQualityReport,
  evaluateEffectColor,
  evaluateShowManifestAtTime,
  mapCanvasUvToImageUv,
  rgbToHex,
  sampleImageForParticipants,
  validateImageUpload,
  type ShowManifest,
  type ShowTimelineStep,
} from '../src/index.ts';

describe('Deterministic 13-Preset Renderer & Safety', () => {
  it('evaluates all 13 presets deterministically inside [0..255]', () => {
    for (const effect of EFFECT_TYPES) {
      const step: ShowTimelineStep = {
        id: `s_${effect}`,
        effect,
        offsetMs: 0,
        durationMs: 10_000,
        palette: ['#09132B', '#4540C7', '#F4F6FB'],
        parameters: {
          speedHz: 99, // intentionally absurd — must clamp safely!
          seed: 2027,
          text: '2027',
          countdownFrom: 5,
          inlineSampleGrid: {
            width: 2,
            height: 2,
            hexPixels: ['#FF0000', '#00FF00', '#0000FF', '#FFFF00'],
          },
        },
      };
      const c1 = evaluateEffectColor(step, 0.25, 0.75, 1200, { safetyProfile: DEFAULT_SAFETY_PROFILE });
      const c2 = evaluateEffectColor(step, 0.25, 0.75, 1200, { safetyProfile: DEFAULT_SAFETY_PROFILE });
      assert.deepEqual(c1, c2);
      assert.ok(c1.r >= 0 && c1.r <= 255);
      assert.ok(c1.g >= 0 && c1.g <= 255);
      assert.ok(c1.b >= 0 && c1.b <= 255);
    }
  });

  it('returns neutral #09132B before start, after stop, and after expired lease', () => {
    const manifest: ShowManifest = {
      schemaVersion: '1.1',
      eventId: 'evt1',
      showVersion: 1,
      mapVersion: 1,
      title: 'Test Show',
      status: 'COMMITTED',
      authorityEpoch: 1,
      startAtMs: 10_000,
      durationMs: 20_000,
      leaseUntilMs: 18_000,
      assetHashes: {},
      timeline: [
        { id: 't1', effect: 'SOLID', offsetMs: 0, durationMs: 20_000, palette: ['#FF5500'] },
      ],
      safetyProfile: DEFAULT_SAFETY_PROFILE,
      reducedMotionFallback: { effect: 'SOLID', palette: ['#4540C7'] },
      requiresHumanApproval: false,
    };

    assert.equal(evaluateShowManifestAtTime(manifest, 0.5, 0.5, 9_500).hex, NEUTRAL_HEX);
    assert.equal(evaluateShowManifestAtTime(manifest, 0.5, 0.5, 12_000).reason, 'PLAYING');
    assert.equal(evaluateShowManifestAtTime(manifest, 0.5, 0.5, 19_000).reason, 'LEASE_EXPIRED');
    assert.equal(evaluateShowManifestAtTime(manifest, 0.5, 0.5, 19_000).hex, NEUTRAL_HEX);
    assert.equal(evaluateShowManifestAtTime({ ...manifest, status: 'STOPPED' }, 0.5, 0.5, 12_000).hex, NEUTRAL_HEX);
  });

  it('warns honestly on sparse 4-phone layouts for TEXT_SCROLL / IMAGE', () => {
    const four = {
      p1: { u: 0.25, v: 0.25, mappingSource: 'OPTICAL_PHONE_CAMERA' as const, trackingState: 'normal' as const, uncertainty: 0.002 },
      p2: { u: 0.75, v: 0.25, mappingSource: 'OPTICAL_PHONE_CAMERA' as const, trackingState: 'normal' as const, uncertainty: 0.002 },
      p3: { u: 0.25, v: 0.75, mappingSource: 'MANUAL_GRID' as const, trackingState: 'normal' as const, uncertainty: 0.05 },
      p4: { u: 0.75, v: 0.75, mappingSource: 'OPTICAL_PHONE_CAMERA' as const, trackingState: 'normal' as const, uncertainty: 0.002 },
    };
    const report = computePreviewQualityReport(four, 'TEXT_SCROLL');
    assert.equal(report.recommendedSimpleFallback, true);
    assert.equal(report.manualCount, 1);
    assert.ok(report.warnings.length >= 2);
  });
});

describe('Image Validation & Sampling Pipeline', () => {
  it('accepts valid PNG/JPEG/WebP magic bytes and rejects SVG/script payloads', () => {
    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    assert.equal(validateImageUpload(pngHeader, 64, 64).valid, true);
    assert.equal(validateImageUpload(pngHeader, 64, 64).detectedFormat, 'png');

    const jpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.equal(validateImageUpload(jpegHeader, 128, 128).detectedFormat, 'jpeg');

    const svgBytes = new TextEncoder().encode('<svg><script>alert(1)</script></svg>');
    const svgRes = validateImageUpload(svgBytes, 100, 100);
    assert.equal(svgRes.valid, false);
    assert.ok(svgRes.errors.some((e) => e.includes('SVG')));
  });

  it('samples 2x2 quadrant image accurately with transparency & contain letterboxing', () => {
    // 2x2 RGBA: TL=Red, TR=Green, BL=Blue, BR=transparent (should blend to neutral #09132B)
    const rgba = new Uint8Array([
      255, 0, 0, 255,     0, 255, 0, 255,
      0, 0, 255, 255,     255, 255, 255, 0,
    ]);
    const four = {
      p1: { u: 0.25, v: 0.25, mappingSource: 'OPTICAL_PHONE_CAMERA' as const, trackingState: 'normal' as const, uncertainty: 0.002 },
      p2: { u: 0.75, v: 0.25, mappingSource: 'OPTICAL_PHONE_CAMERA' as const, trackingState: 'normal' as const, uncertainty: 0.002 },
      p3: { u: 0.25, v: 0.75, mappingSource: 'OPTICAL_PHONE_CAMERA' as const, trackingState: 'normal' as const, uncertainty: 0.002 },
      p4: { u: 0.75, v: 0.75, mappingSource: 'OPTICAL_PHONE_CAMERA' as const, trackingState: 'normal' as const, uncertainty: 0.002 },
    };

    // Match canvas aspect 1:1 to 2x2 image so all 4 quadrants land cleanly
    const sampled = sampleImageForParticipants(
      rgba,
      2,
      2,
      four,
      { cropMode: 'crop', footprintRadiusPx: 0, maxBrightness: 1.0 },
      1.0,
    );
    assert.equal(sampled.inBoundsCount, 4);
    assert.equal(sampled.assignments.find((a) => a.participantId === 'p1')?.hex, '#FF0000');
    assert.equal(sampled.assignments.find((a) => a.participantId === 'p2')?.hex, '#00FF00');
    assert.equal(sampled.assignments.find((a) => a.participantId === 'p3')?.hex, '#0000FF');
    assert.equal(sampled.assignments.find((a) => a.participantId === 'p4')?.hex, NEUTRAL_HEX);

    // Contain letterboxing on 16:9 canvas with 1:1 square image puts extreme left u=0.05 out of bounds
    const letterbox = mapCanvasUvToImageUv(0.05, 0.5, 100, 100, 'contain', 16 / 9);
    assert.equal(letterbox.outOfBounds, true);
    assert.equal(rgbToHex({ r: 9, g: 19, b: 43 }), NEUTRAL_HEX);
  });
});
