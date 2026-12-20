// Real pure-TypeScript projective homography, diagonal-intersection center,
// planar 4-anchor calibration, and exact minimum-cost 4-slot assignment.
// Zero external dependencies; works identically in Node 24, browsers, and Web Workers.

import type { MarkerQuad, UVPoint } from '../contracts/types.ts';

export type Homography3x3 = readonly [
  number, number, number,
  number, number, number,
  number, number, number,
];

export type SlotId = 'TL' | 'TR' | 'BL' | 'BR';

export const CANONICAL_SLOT_TARGETS: Readonly<Record<SlotId, UVPoint>> = Object.freeze({
  TL: [0.25, 0.25],
  TR: [0.75, 0.25],
  BL: [0.25, 0.75],
  BR: [0.75, 0.75],
});

/** Solves an 8x8 linear system via Gaussian elimination with partial pivoting. */
function solve8x8(A: number[][], b: number[]): number[] | null {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let maxRow = col;
    let maxVal = Math.abs(M[col]![col]!);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r]![col]!);
      if (v > maxVal) { maxVal = v; maxRow = r; }
    }
    if (maxVal < 1e-10) return null;
    if (maxRow !== col) {
      const tmp = M[col]!;
      M[col] = M[maxRow]!;
      M[maxRow] = tmp;
    }
    const pivot = M[col]![col]!;
    for (let j = col; j <= n; j++) M[col]![j]! /= pivot;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r]![col]!;
      for (let j = col; j <= n; j++) M[r]![j]! -= factor * M[col]![j]!;
    }
  }
  return M.map((row) => row[n]!);
}

/** Computes projective homography H mapping src[i] -> dst[i] for 4 non-collinear points. */
export function computeHomography4pt(
  src: readonly [UVPoint, UVPoint, UVPoint, UVPoint],
  dst: readonly [UVPoint, UVPoint, UVPoint, UVPoint],
): Homography3x3 | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i]!;
    const [u, v] = dst[i]!;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solve8x8(A, b);
  if (!h || h.some((v) => !Number.isFinite(v))) return null;
  return [h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, h[6]!, h[7]!, 1];
}

export function applyHomography(H: Homography3x3, x: number, y: number): UVPoint | null {
  const w = H[6] * x + H[7] * y + H[8];
  if (!Number.isFinite(w) || Math.abs(w) < 1e-9) return null;
  const u = (H[0] * x + H[1] * y + H[2]) / w;
  const v = (H[3] * x + H[4] * y + H[5]) / w;
  if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
  return [u, v];
}

/**
 * Perspective-exact marker center via intersection of quad diagonals (0->2) and (1->3).
 * Falls back cleanly to arithmetic centroid if lines are nearly parallel.
 */
export function computeDiagonalIntersectionCenter(corners: MarkerQuad): UVPoint {
  const [p0, p1, p2, p3] = corners;
  const x1 = p0[0], y1 = p0[1];
  const x2 = p2[0], y2 = p2[1];
  const x3 = p1[0], y3 = p1[1];
  const x4 = p3[0], y4 = p3[1];
  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(denom) < 1e-9) {
    return [
      (x1 + x2 + x3 + x4) * 0.25,
      (y1 + y2 + y3 + y4) * 0.25,
    ];
  }
  const det1 = x1 * y2 - y1 * x2;
  const det2 = x3 * y4 - y3 * x4;
  const ix = (det1 * (x3 - x4) - (x1 - x2) * det2) / denom;
  const iy = (det1 * (y3 - y4) - (y1 - y2) * det2) / denom;
  if (!Number.isFinite(ix) || !Number.isFinite(iy)) {
    return [
      (x1 + x2 + x3 + x4) * 0.25,
      (y1 + y2 + y3 + y4) * 0.25,
    ];
  }
  return [ix, iy];
}

export interface SlotAssignmentResult {
  readonly ok: boolean;
  readonly ambiguous: boolean;
  readonly assignments: readonly {
    readonly participantId: string;
    readonly markerId: number;
    readonly slot: SlotId;
    readonly u: number;
    readonly v: number;
    readonly cost: number;
  }[];
  readonly totalCost: number;
  readonly margin: number;
  readonly reason?: string;
}

const ALL_SLOT_PERMS: readonly (readonly [SlotId, SlotId, SlotId, SlotId])[] = (() => {
  const slots: SlotId[] = ['TL', 'TR', 'BL', 'BR'];
  const out: [SlotId, SlotId, SlotId, SlotId][] = [];
  const permute = (arr: SlotId[], l: number) => {
    if (l === arr.length) {
      out.push([arr[0]!, arr[1]!, arr[2]!, arr[3]!]);
      return;
    }
    for (let i = l; i < arr.length; i++) {
      [arr[l], arr[i]] = [arr[i]!, arr[l]!];
      permute(arr, l + 1);
      [arr[l], arr[i]] = [arr[i]!, arr[l]!];
    }
  };
  permute(slots, 0);
  return out;
})();

/**
 * Exact minimum-cost 1-to-1 assignment of 4 detected phone positions to TL, TR, BL, BR.
 * Normalizes positions by their bounding box center first so irregular/zoomed clusters
 * still map unambiguously, and flags ambiguous layouts when the second-best permutation
 * is nearly tied with the best permutation.
 */
export function assignFourSlotsOptimal(
  items: readonly { readonly participantId: string; readonly markerId: number; readonly u: number; readonly v: number }[],
  minMargin = 0.03,
): SlotAssignmentResult {
  if (items.length !== 4) {
    return {
      ok: false,
      ambiguous: false,
      assignments: [],
      totalCost: Infinity,
      margin: 0,
      reason: `EXPECTED_4_DETECTIONS_GOT_${items.length}`,
    };
  }

  // Relative coordinates around centroid (preserves irregular spacing, removes camera framing bias)
  const us = items.map((p) => p.u);
  const vs = items.map((p) => p.v);
  const minU = Math.min(...us), maxU = Math.max(...us);
  const minV = Math.min(...vs), maxV = Math.max(...vs);
  const spanU = Math.max(0.05, maxU - minU);
  const spanV = Math.max(0.05, maxV - minV);

  const normPts = items.map((p) => ({
    u: 0.25 + ((p.u - minU) / spanU) * 0.5,
    v: 0.25 + ((p.v - minV) / spanV) * 0.5,
  }));

  let bestCost = Infinity;
  let secondCost = Infinity;
  let bestPerm: readonly [SlotId, SlotId, SlotId, SlotId] = ALL_SLOT_PERMS[0]!;

  for (const perm of ALL_SLOT_PERMS) {
    let cost = 0;
    for (let i = 0; i < 4; i++) {
      const target = CANONICAL_SLOT_TARGETS[perm[i]!];
      const du = normPts[i]!.u - target[0];
      const dv = normPts[i]!.v - target[1];
      cost += du * du + dv * dv;
    }
    if (cost < bestCost) {
      secondCost = bestCost;
      bestCost = cost;
      bestPerm = perm;
    } else if (cost < secondCost) {
      secondCost = cost;
    }
  }

  const margin = secondCost - bestCost;
  const ambiguous = margin < minMargin;

  return {
    ok: !ambiguous,
    ambiguous,
    assignments: items.map((p, i) => {
      const slot = bestPerm[i]!;
      const target = CANONICAL_SLOT_TARGETS[slot];
      const du = normPts[i]!.u - target[0];
      const dv = normPts[i]!.v - target[1];
      return {
        participantId: p.participantId,
        markerId: p.markerId,
        slot,
        u: p.u,
        v: p.v,
        cost: du * du + dv * dv,
      };
    }),
    totalCost: bestCost,
    margin,
    ...(ambiguous ? { reason: 'AMBIGUOUS_LAYOUT_CONFIRM_MANUALLY' } : {}),
  };
}
