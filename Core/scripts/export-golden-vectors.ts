// Exports deterministic golden RGB test vectors for all 13 OptiCrowd presets.
// Use fixtures/golden-render-vectors.json in Android Studio (Kotlin) unit tests
// to guarantee 100% color-for-color parity between laptop preview and phones.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EFFECT_TYPES,
  DEFAULT_SAFETY_PROFILE,
  evaluateEffectColor,
  rgbToHex,
  type ShowTimelineStep,
} from '../src/index.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(__dirname, '../fixtures/golden-render-vectors.json');

const samplePoints = [
  { u: 0.25, v: 0.25 },
  { u: 0.75, v: 0.25 },
  { u: 0.25, v: 0.75 },
  { u: 0.75, v: 0.75 },
] as const;

const sampleTimesMs = [0, 500, 1500, 3000] as const;

const inline2x2 = {
  width: 2,
  height: 2,
  hexPixels: ['#FF3B30', '#34C759', '#007AFF', '#FFD60A'],
};

const vectors: Record<string, unknown>[] = [];

for (const effect of EFFECT_TYPES) {
  const step: ShowTimelineStep = {
    id: `golden_${effect.toLowerCase()}`,
    effect,
    offsetMs: 0,
    durationMs: 10_000,
    palette: ['#09132B', '#4540C7', '#F4F6FB'],
    parameters: {
      speedHz: 0.5,
      directionDeg: 0,
      originU: 0.5,
      originV: 0.5,
      seed: 2027,
      text: '2027',
      countdownFrom: 5,
      inlineSampleGrid: inline2x2,
      ...(effect === 'SPONSOR_LOGO' ? { sponsoredLabel: 'Demo Sponsor' } : {}),
    },
  };

  for (const t of sampleTimesMs) {
    for (const pt of samplePoints) {
      const rgb = evaluateEffectColor(step, pt.u, pt.v, t, {
        safetyProfile: DEFAULT_SAFETY_PROFILE,
      });
      vectors.push({
        effect,
        u: pt.u,
        v: pt.v,
        elapsedMs: t,
        seed: 2027,
        expectedRgb: rgb,
        expectedHex: rgbToHex(rgb),
      });
    }
  }
}

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(
  outPath,
  JSON.stringify(
    {
      schemaVersion: '1.1',
      safetyProfile: DEFAULT_SAFETY_PROFILE,
      note: 'Cross-platform golden render test vectors. Android Kotlin & iOS Swift renderers must match expectedRgb identically.',
      vectorCount: vectors.length,
      vectors,
    },
    null,
    2,
  ),
  'utf-8',
);

console.log(`Exported ${vectors.length} golden render vectors -> ${outPath}`);
