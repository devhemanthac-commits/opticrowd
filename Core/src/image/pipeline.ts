// Safe image validation and per-phone UV sampling pipeline.
// - Magic-byte header verification (PNG/JPEG/WebP ONLY; rejects SVG/HTML/scripts).
// - Bounds checks on file size & dimensions (prevents memory bombs / DoS).
// - Contain (letterbox -> neutral) and Crop (cover) transforms.
// - Footprint RGB box-averaging per phone (u, v) to avoid single-pixel aliasing.

import {
  NEUTRAL_HEX,
  NEUTRAL_RGB,
  type AllowedImageFormat,
  type ApprovedMapParticipant,
  type ImageSamplingConfig,
  type ImageValidationResult,
  type PixelAssignment,
  type RgbColor,
  type SampledImageResult,
} from '../contracts/types.ts';
import { clamp } from '../spatial/math.ts';
import { parseHexColor, rgbToHex, scaleBrightness } from '../renderer/presets.ts';

export const IMAGE_LIMITS = {
  maxByteLength: 5 * 1024 * 1024, // 5 MB raw upload cap
  maxWidthPx: 4096,
  maxHeightPx: 4096,
  minWidthPx: 2,
  minHeightPx: 2,
} as const;

/** Portable 64-bit FNV-1a content hash (zero deps, identical in Node & Browser). */
export function computeContentHashHex(bytes: Uint8Array): string {
  let h1 = 0x811c9dc5 >>> 0;
  let h2 = 0x050c5d1f >>> 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!;
    h1 ^= b;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= b ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/** Detects real image type from magic bytes (never trusts file extension alone). */
export function detectImageFormat(bytes: Uint8Array): AllowedImageFormat | null {
  if (bytes.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  return null;
}

function looksLikeSvgOrScript(bytes: Uint8Array): boolean {
  const sampleLen = Math.min(bytes.length, 256);
  let text = '';
  for (let i = 0; i < sampleLen; i++) {
    text += String.fromCharCode(bytes[i]!);
  }
  const lower = text.toLowerCase();
  return lower.includes('<svg') || lower.includes('<script') || lower.includes('<!doctype html') || lower.includes('<html');
}

export function validateImageUpload(
  bytes: Uint8Array,
  declaredWidth: number,
  declaredHeight: number,
): ImageValidationResult {
  const errors: string[] = [];

  if (bytes.length === 0) {
    errors.push('Image file is empty.');
  }
  if (bytes.length > IMAGE_LIMITS.maxByteLength) {
    errors.push(`Image size ${bytes.length} bytes exceeds ${IMAGE_LIMITS.maxByteLength} byte limit.`);
  }
  if (looksLikeSvgOrScript(bytes)) {
    errors.push('SVG/HTML/script payloads are strictly rejected for security.');
  }

  const format = detectImageFormat(bytes);
  if (!format) {
    errors.push('Unsupported or malformed image header. Allowed: PNG, JPEG, WebP.');
  }

  if (
    !Number.isInteger(declaredWidth) ||
    !Number.isInteger(declaredHeight) ||
    declaredWidth < IMAGE_LIMITS.minWidthPx ||
    declaredHeight < IMAGE_LIMITS.minHeightPx
  ) {
    errors.push('Invalid image dimensions.');
  } else if (declaredWidth > IMAGE_LIMITS.maxWidthPx || declaredHeight > IMAGE_LIMITS.maxHeightPx) {
    errors.push(`Dimensions ${declaredWidth}x${declaredHeight} exceed ${IMAGE_LIMITS.maxWidthPx}x${IMAGE_LIMITS.maxHeightPx} cap.`);
  }

  return {
    valid: errors.length === 0,
    detectedFormat: format,
    width: declaredWidth,
    height: declaredHeight,
    byteLength: bytes.length,
    errors,
  };
}

/**
 * Maps observer canvas (u, v) in [0..1] onto image (iu, iv) considering
 * image aspect ratio vs target canvas aspect ratio (default 16:9).
 */
export function mapCanvasUvToImageUv(
  u: number,
  v: number,
  imageWidth: number,
  imageHeight: number,
  cropMode: 'contain' | 'crop',
  canvasAspect = 16 / 9,
): { readonly iu: number; readonly iv: number; readonly outOfBounds: boolean } {
  const imgAspect = imageWidth / Math.max(1, imageHeight);
  let iu = u;
  let iv = v;

  if (cropMode === 'contain') {
    if (imgAspect > canvasAspect) {
      const scale = imgAspect / canvasAspect;
      iv = (v - 0.5) * scale + 0.5;
    } else if (imgAspect < canvasAspect) {
      const scale = canvasAspect / imgAspect;
      iu = (u - 0.5) * scale + 0.5;
    }
  } else {
    // crop / cover
    if (imgAspect > canvasAspect) {
      const scale = canvasAspect / imgAspect;
      iu = (u - 0.5) * scale + 0.5;
    } else if (imgAspect < canvasAspect) {
      const scale = imgAspect / canvasAspect;
      iv = (v - 0.5) * scale + 0.5;
    }
  }

  const outOfBounds = iu < 0 || iu > 1 || iv < 0 || iv > 1;
  return { iu, iv, outOfBounds };
}

/**
 * Samples RGBA image buffer for every mapped participant using footprint averaging.
 * Transparent pixels blend toward neutral background (#09132B).
 */
export function sampleImageForParticipants(
  rgba: Uint8Array,
  imageWidth: number,
  imageHeight: number,
  participants: Readonly<Record<string, ApprovedMapParticipant>>,
  config: ImageSamplingConfig,
  canvasAspect = 16 / 9,
): SampledImageResult {
  const expectedLen = imageWidth * imageHeight * 4;
  if (rgba.length < expectedLen) {
    throw new Error(`RGBA buffer too small: expected ${expectedLen} bytes, got ${rgba.length}.`);
  }

  const neutral = config.neutralHex ? parseHexColor(config.neutralHex) : NEUTRAL_RGB;
  const radius = Math.max(0, Math.floor(config.footprintRadiusPx));
  const maxB = clamp(config.maxBrightness, 0.1, 1.0);
  const warnings: string[] = [];
  const assignments: PixelAssignment[] = [];

  let inBoundsCount = 0;
  let outOfBoundsCount = 0;

  for (const [participantId, p] of Object.entries(participants)) {
    const mapped = mapCanvasUvToImageUv(p.u, p.v, imageWidth, imageHeight, config.cropMode, canvasAspect);
    if (mapped.outOfBounds) {
      outOfBoundsCount++;
      const c = scaleBrightness(neutral, maxB);
      assignments.push({
        participantId,
        u: p.u,
        v: p.v,
        ix: null,
        iy: null,
        color: c,
        hex: rgbToHex(c),
        outOfBounds: true,
      });
      continue;
    }

    inBoundsCount++;
    const ix = clamp(Math.round(mapped.iu * (imageWidth - 1)), 0, imageWidth - 1);
    const iy = clamp(Math.round(mapped.iv * (imageHeight - 1)), 0, imageHeight - 1);

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;

    for (let dy = -radius; dy <= radius; dy++) {
      const sy = clamp(iy + dy, 0, imageHeight - 1);
      for (let dx = -radius; dx <= radius; dx++) {
        const sx = clamp(ix + dx, 0, imageWidth - 1);
        const offset = (sy * imageWidth + sx) * 4;
        const alpha = (rgba[offset + 3] ?? 255) / 255;
        const sr = rgba[offset] ?? 0;
        const sg = rgba[offset + 1] ?? 0;
        const sb = rgba[offset + 2] ?? 0;
        // Composite transparency over neutral dark color
        rSum += sr * alpha + neutral.r * (1 - alpha);
        gSum += sg * alpha + neutral.g * (1 - alpha);
        bSum += sb * alpha + neutral.b * (1 - alpha);
        count++;
      }
    }

    const avg: RgbColor = scaleBrightness(
      {
        r: Math.round(rSum / count),
        g: Math.round(gSum / count),
        b: Math.round(bSum / count),
      },
      maxB,
    );

    assignments.push({
      participantId,
      u: p.u,
      v: p.v,
      ix,
      iy,
      color: avg,
      hex: rgbToHex(avg),
      outOfBounds: false,
    });
  }

  if (assignments.length < 9) {
    warnings.push(
      `Sparse map (${assignments.length} phone(s)): complex images/logos cannot render fine detail — only coarse color regions.`,
    );
  }
  if (outOfBoundsCount > 0) {
    warnings.push(
      `${outOfBoundsCount} phone(s) fall inside letterbox margin and were assigned neutral ${config.neutralHex ?? NEUTRAL_HEX}.`,
    );
  }

  return {
    assignments,
    inBoundsCount,
    outOfBoundsCount,
    warnings,
    assetHash: computeContentHashHex(rgba),
  };
}
