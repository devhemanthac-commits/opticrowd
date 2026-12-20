// Coordinate math, explicit OpenCV <-> ARCore/ARKit axis conversions,
// unit quaternion helpers, 2D quad geometry, and frame-purity runtime guards.

import type {
  CameraIntrinsics,
  CoordinateFrame,
  MarkerQuad,
  Mat4,
  Quat,
  UVPoint,
  Vec3,
} from '../contracts/types.ts';

/**
 * Explicit axis conversion matrix between OpenCV camera coordinates
 * (+X right, +Y down, +Z forward) and ARCore/ARKit world coordinates
 * (+X right, +Y up, -Z forward). Matrix is self-inverse: diag(1, -1, -1).
 */
export const OPENCV_TO_AR_AXIS_FLIP: Mat4 = [
  [1, 0, 0, 0],
  [0, -1, 0, 0],
  [0, 0, -1, 0],
  [0, 0, 0, 1],
];

export const MAT4_IDENTITY: Mat4 = [
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 0],
  [0, 0, 0, 1],
];

/** Runtime guard preventing mixing "global-meters" with "view-normalized" coordinates. */
export function assertSameFrame(expected: CoordinateFrame, actual: CoordinateFrame, context: string): void {
  if (expected !== actual) {
    throw new Error(`Coordinate frame mismatch in ${context}: expected "${expected}", got "${actual}". Never mix units.`);
  }
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function isFiniteVec3(p: Vec3): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
}

/** Converts a 3D point from OpenCV (+Y down, +Z forward) to ARCore/ARKit (+Y up, -Z forward). */
export function convertOpenCvPointToAR(p: Vec3): Vec3 {
  return { x: p.x, y: -p.y, z: -p.z };
}

/** Converts a 3D point from ARCore/ARKit (+Y up, -Z forward) to OpenCV (+Y down, +Z forward). */
export function convertARPointToOpenCv(p: Vec3): Vec3 {
  return { x: p.x, y: -p.y, z: -p.z };
}

export function mat4Multiply(a: Mat4, b: Mat4): Mat4 {
  const row = (r: 0 | 1 | 2 | 3): readonly [number, number, number, number] => [
    a[r][0] * b[0][0] + a[r][1] * b[1][0] + a[r][2] * b[2][0] + a[r][3] * b[3][0],
    a[r][0] * b[0][1] + a[r][1] * b[1][1] + a[r][2] * b[2][1] + a[r][3] * b[3][1],
    a[r][0] * b[0][2] + a[r][1] * b[1][2] + a[r][2] * b[2][2] + a[r][3] * b[3][2],
    a[r][0] * b[0][3] + a[r][1] * b[1][3] + a[r][2] * b[2][3] + a[r][3] * b[3][3],
  ];
  return [row(0), row(1), row(2), row(3)];
}

/** Applies rigid/homogeneous transform p_global = T_global_zone * p_local. */
export function transformPointMat4(T: Mat4, p: Vec3): Vec3 {
  const w = T[3][0] * p.x + T[3][1] * p.y + T[3][2] * p.z + T[3][3];
  const invW = Math.abs(w) > 1e-9 ? 1 / w : 1;
  return {
    x: (T[0][0] * p.x + T[0][1] * p.y + T[0][2] * p.z + T[0][3]) * invW,
    y: (T[1][0] * p.x + T[1][1] * p.y + T[1][2] * p.z + T[1][3]) * invW,
    z: (T[2][0] * p.x + T[2][1] * p.y + T[2][2] * p.z + T[2][3]) * invW,
  };
}

/** Applies only the rotation submatrix: delta_global = R_global_local * delta_local. */
export function rotateVectorMat4(T: Mat4, delta: Vec3): Vec3 {
  return {
    x: T[0][0] * delta.x + T[0][1] * delta.y + T[0][2] * delta.z,
    y: T[1][0] * delta.x + T[1][1] * delta.y + T[1][2] * delta.z,
    z: T[2][0] * delta.x + T[2][1] * delta.y + T[2][2] * delta.z,
  };
}

export function distanceVec3(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function distanceUV(a: UVPoint, b: UVPoint): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Projects a global ARCore/ARKit 3D point (+Y up, -Z forward, meters) into
 * observer view-normalized 2D coordinates [0..1] using real pinhole intrinsics.
 * Automatically flips axes via diag(1, -1, -1) into OpenCV camera convention.
 */
export function projectGlobalARToViewNormalized(
  globalPointAR: Vec3,
  intrinsics: CameraIntrinsics,
  widthPx: number,
  heightPx: number,
  cameraExtrinsicT_cam_global: Mat4 = MAT4_IDENTITY,
): UVPoint | null {
  if (widthPx <= 0 || heightPx <= 0 || !isFiniteVec3(globalPointAR)) return null;
  const pCamAR = transformPointMat4(cameraExtrinsicT_cam_global, globalPointAR);
  const pCv = convertARPointToOpenCv(pCamAR);
  // Point must lie strictly in front of the camera (+Z in OpenCV space)
  if (pCv.z <= 1e-4) return null;
  const px = intrinsics.fx * (pCv.x / pCv.z) + intrinsics.cx;
  const py = intrinsics.fy * (pCv.y / pCv.z) + intrinsics.cy;
  const u = px / widthPx;
  const v = py / heightPx;
  if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  return [u, v];
}

export function quaternionNorm(q: Quat): number {
  return Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
}

export function isUnitQuaternion(q: Quat, tolerance = 1e-3): boolean {
  if (!Number.isFinite(q.x) || !Number.isFinite(q.y) || !Number.isFinite(q.z) || !Number.isFinite(q.w)) {
    return false;
  }
  return Math.abs(quaternionNorm(q) - 1) <= tolerance;
}

export function normalizeQuaternion(q: Quat): Quat | null {
  const n = quaternionNorm(q);
  if (!Number.isFinite(n) || n < 1e-8) return null;
  return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n };
}

/** Shortest angular difference (degrees, 0..180) between two unit quaternions. */
export function quaternionAngleDeg(a: Quat, b: Quat): number {
  const dot = clamp(Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w), 0, 1);
  return (2 * Math.acos(dot) * 180) / Math.PI;
}

export function computeCentroidNorm(corners: MarkerQuad): UVPoint {
  const u = (corners[0][0] + corners[1][0] + corners[2][0] + corners[3][0]) / 4;
  const v = (corners[0][1] + corners[1][1] + corners[2][1] + corners[3][1]) / 4;
  return [u, v];
}

/** Shoelace polygon area in normalized [0..1] x [0..1] space. */
export function computePolygonAreaNorm(corners: MarkerQuad): number {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const cur = corners[i]!;
    const nxt = corners[(i + 1) % 4]!;
    sum += cur[0] * nxt[1] - nxt[0] * cur[1];
  }
  return Math.abs(sum) * 0.5;
}

/** Validates that a normalized 4-point marker quad lies inside [0..1], is non-degenerate and strictly convex. */
export function isValidConvexQuad(corners: MarkerQuad, minArea = 1e-5): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const p = corners[i]!;
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) return false;
    if (p[0] < 0 || p[0] > 1 || p[1] < 0 || p[1] > 1) return false;
    const pNext = corners[(i + 1) % 4]!;
    const pNext2 = corners[(i + 2) % 4]!;
    const dx1 = pNext[0] - p[0];
    const dy1 = pNext[1] - p[1];
    const dx2 = pNext2[0] - pNext[0];
    const dy2 = pNext2[1] - pNext[1];
    const cross = dx1 * dy2 - dy1 * dx2;
    if (Math.abs(cross) < 1e-9) return false;
    const curSign = cross > 0 ? 1 : -1;
    if (sign === 0) sign = curSign;
    else if (sign !== curSign) return false;
  }
  return computePolygonAreaNorm(corners) >= minArea;
}

/** Roll angle (degrees) in pixel space from TL->TR edge. */
export function computeRollDeg(corners: MarkerQuad, widthPx: number, heightPx: number): number {
  const dx = (corners[1][0] - corners[0][0]) * widthPx;
  const dy = (corners[1][1] - corners[0][1]) * heightPx;
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

/** Mirrors normalized u for accidental front-camera scans. */
export function mirrorNormalizedU(u: number): number {
  return clamp(1 - u, 0, 1);
}

/** Median of a finite numeric array. */
export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) * 0.5;
}

/** Population standard deviation (used as real observed positional jitter, not fake %). */
export function stdDev(values: readonly number[]): number {
  if (values.length <= 1) return 0;
  const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / values.length;
  return Math.sqrt(variance);
}

/** Rejects implausible teleport jumps between consecutive 3D poses. */
export function isJumpPlausible(
  prevPos: Vec3,
  nextPos: Vec3,
  deltaTimeMs: number,
  maxSpeedMps = 2.5,
  graceMeters = 0.25,
): boolean {
  if (deltaTimeMs <= 0) return distanceVec3(prevPos, nextPos) <= graceMeters;
  const dtSec = deltaTimeMs / 1000;
  const maxAllowed = maxSpeedMps * dtSec + graceMeters;
  return distanceVec3(prevPos, nextPos) <= maxAllowed;
}
