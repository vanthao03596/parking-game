import type { LevelDef } from '../src/core/types.ts';

/** 0 empty, 1–4 a bike facing up/right/down/left, 5 obstacle. Colour is ignored, so a recolour counts as a copy. */
type Board = number[][];

const board = (level: LevelDef): Board =>
  level.map.map((line) => line.trim().split(/\s+/).map((t) => (t === '.' ? 0 : t === '#' ? 5 : 1 + '^>v<'.indexOf(t[1]!))));

/** Quarter turn clockwise: up becomes right, and so on. */
const turn = (b: Board): Board =>
  b[0]!.map((_, c) => b.map((_, r) => b[b.length - 1 - r]![c]!).map((v) => (v >= 1 && v <= 4 ? (v % 4) + 1 : v)));

const mirror = (b: Board): Board => b.map((r) => [...r].reverse().map((v) => (v === 2 ? 4 : v === 4 ? 2 : v)));

function symmetries(b: Board): Board[] {
  const out: Board[] = [];
  for (let cur = b, i = 0; i < 4; i++, cur = turn(cur)) out.push(cur, mirror(cur));
  return out;
}

/** Cells that differ with `a` laid over `b` at an offset. Anything hanging over the side is compared with empty ground. */
function overlap(a: Board, b: Board, dr: number, dc: number): number {
  let diff = 0;
  const r0 = Math.min(0, dr), r1 = Math.max(b.length, a.length + dr);
  const c0 = Math.min(0, dc), c1 = Math.max(b[0]!.length, a[0]!.length + dc);
  for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
    if ((b[r]?.[c] ?? 0) !== (a[r - dr]?.[c - dc] ?? 0)) diff++;
  }
  return diff;
}

/** Smallest share of cells that differ between two levels under any rotation, mirroring and, for unequal sizes, placement. */
export function difference(a: LevelDef, b: LevelDef): number {
  const B = board(b);
  let best = Infinity;
  for (const A of symmetries(board(a))) {
    const dr = B.length - A.length;
    const dc = B[0]!.length - A[0]!.length;
    for (let r = Math.min(0, dr); r <= Math.max(0, dr); r++) for (let c = Math.min(0, dc); c <= Math.max(0, dc); c++) best = Math.min(best, overlap(A, B, r, c));
  }
  return best / Math.max(B.length * B[0]!.length, a.map.length * a.map[0]!.trim().split(/\s+/).length);
}
