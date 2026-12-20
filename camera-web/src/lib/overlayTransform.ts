// Exact camera-frame <-> displayed CSS viewport mapping for object-fit: cover previews.
// Never substitutes CSS display dimensions for actual camera frame dimensions.

export interface CoverViewport {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly drawW: number;
  readonly drawH: number;
}

export function computeCoverTransform(
  videoW: number,
  videoH: number,
  containerW: number,
  containerH: number,
): CoverViewport {
  if (videoW <= 0 || videoH <= 0 || containerW <= 0 || containerH <= 0) {
    return { scale: 1, offsetX: 0, offsetY: 0, drawW: containerW, drawH: containerH };
  }
  const scale = Math.max(containerW / videoW, containerH / videoH);
  const drawW = videoW * scale;
  const drawH = videoH * scale;
  const offsetX = (containerW - drawW) * 0.5;
  const offsetY = (containerH - drawH) * 0.5;
  return { scale, offsetX, offsetY, drawW, drawH };
}

export function normToDisplayPx(
  u: number,
  v: number,
  videoW: number,
  videoH: number,
  containerW: number,
  containerH: number,
  mirrored: boolean,
): readonly [number, number] {
  const { scale, offsetX, offsetY } = computeCoverTransform(videoW, videoH, containerW, containerH);
  const mappedU = mirrored ? 1 - u : u;
  return [
    offsetX + mappedU * videoW * scale,
    offsetY + v * videoH * scale,
  ];
}
