// Official OpenCV 5.1 DICT_4X4_50 canonical marker bitmasks (verified 50/50 x 4 rotations).
// Bit convention: 1 = BLACK module, 0 = WHITE module (inside 1-cell solid BLACK border + white quiet zone).
// Bit order: MSB = row 0 col 0, LSB = row 3 col 3 (row-major 4x4 = 16 bits).
// Reserved anchors: 0=TL, 1=TR, 2=BR, 3=BL. Attendee ephemeral pool: 4..49 (46 IDs).

export const ARUCO_DICT_NAME = 'DICT_4X4_50' as const;
export const ARUCO_ANCHOR_IDS = [0, 1, 2, 3] as const;
export const ARUCO_FIRST_ATTENDEE_ID = 4;
export const ARUCO_MAX_ID = 49;

export const DICT_4X4_50_BITS: readonly number[] = [
  0x4acd, 0xf065, 0xccd2, 0x66b9, 0xab61, 0x8632, 0x61d1, 0x3b0d, 0x0125, 0x30a9, // 0..9
  0x066e, 0xee58, 0xf148, 0xd5f0, 0xdb4e, 0xd9c1, 0xb99a, 0x99ff, 0x93a1, 0x8950, // 10..19
  0x7974, 0x4fd4, 0x332a, 0x227d, 0x01b8, 0x6b8e, 0x531b, 0x5aab, 0xdedc, 0xcb90, // 20..29
  0xbbea, 0xa84d, 0x6130, 0x0f34, 0xf751, 0xf6d6, 0xe78a, 0xfb00, 0xf209, 0xe3a5, // 30..39
  0xe8e7, 0xd5d7, 0xcd73, 0xc74d, 0xdb17, 0xd114, 0xd2c0, 0xb49b, 0xafd1, 0xafec, // 40..49
];

export function getAruco4x4Grid(markerId: number): readonly (readonly (0 | 1)[])[] {
  if (!Number.isInteger(markerId) || markerId < 0 || markerId >= DICT_4X4_50_BITS.length) {
    throw new RangeError(`Invalid DICT_4X4_50 markerId: ${markerId}`);
  }
  const mask = DICT_4X4_50_BITS[markerId]!;
  const rows: (0 | 1)[][] = [];
  for (let r = 0; r < 4; r++) {
    const row: (0 | 1)[] = [];
    for (let c = 0; c < 4; c++) {
      const shift = 15 - (r * 4 + c);
      row.push(((mask >> shift) & 1) === 1 ? 1 : 0);
    }
    rows.push(row);
  }
  return rows;
}

export function rotate4x4MaskCW(mask: number): number {
  let out = 0;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const bit = (mask >> (15 - (r * 4 + c))) & 1;
      const nr = c;
      const nc = 3 - r;
      if (bit) out |= 1 << (15 - (nr * 4 + nc));
    }
  }
  return out;
}
