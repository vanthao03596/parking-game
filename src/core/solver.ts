import { EXIT, TOPPLE, applyIntent, inspect, probe, trace } from './rules.ts';
import { EMPTY, type Level, type State } from './types.ts';

/**
 * Exhaustive search over the real rules.
 *
 * Which passengers have left depends only on which colours have left the lot, never on the order,
 * so a position is fully described by its parked bikes plus the topples left. That keeps the
 * table small enough to finish on a phone within a few frames.
 */

const CELLS = 120;
const KINDS = 26 * 4;
const HASH_A = new Uint32Array(CELLS * KINDS);
const HASH_B = new Uint32Array(CELLS * KINDS);
{
  let s = 0x9e3779b9;
  const next = (): number => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
  for (let i = 0; i < HASH_A.length; i++) { HASH_A[i] = next(); HASH_B[i] = next(); }
}

/**
 * 53-bit key of the parked bikes, plus an optional small tag such as the topples left.
 * Two bikes of the same colour and direction are interchangeable.
 */
export function layoutKey(level: Level, grid: Int8Array, tag = 0): number {
  let a = Math.imul(tag, 0x9e3779b1);
  let b = Math.imul(tag, 0x85ebca77);
  for (let c = 0; c < grid.length; c++) {
    const bike = grid[c]!;
    if (bike < 0) continue;
    const i = c * KINDS + level.bikeColor[bike]! * 4 + level.bikeDir[bike]!;
    a ^= HASH_A[i]!;
    b ^= HASH_B[i]!;
  }
  return (a >>> 0) * 0x200000 + ((b >>> 0) & 0x1fffff);
}

/** Can every bike leave without another topple, ignoring colours? If not, no order of exits will help. */
const scratch = new Int8Array(CELLS);
function canClearWithoutTopple(level: Level, grid: Int8Array): boolean {
  const g = scratch.subarray(0, grid.length);
  g.set(grid);
  for (;;) {
    let left = 0;
    let moved = false;
    for (let c = 0; c < g.length; c++) {
      const bike = g[c]!;
      if (bike < 0) continue;
      if (trace(level, g, c, level.bikeDir[bike]!) === EXIT) { g[c] = EMPTY; moved = true; } else left++;
    }
    if (left === 0) return true;
    if (!moved) return false;
  }
}

interface Frame { state: State; budget: number; key: number; moves: number[]; next: number }

export type SearchStatus = 'searching' | 'won' | 'impossible';

export interface SearchOptions {
  /** Only allow topples whose row has at most this many bikes. Used by the generator. */
  maxRow?: number;
}

/** A resumable depth-first search for a win that uses at most `budget` topples. */
export class Search {
  status: SearchStatus = 'searching';
  /** Bikes to tap, in order, once `status` is `won`. */
  line: number[] = [];
  nodes = 0;
  private readonly stack: Frame[] = [];
  private readonly level: Level;
  private readonly dead: Map<number, number>;
  private readonly maxRow: number;

  constructor(level: Level, state: State, budget: number, dead = new Map<number, number>(), options: SearchOptions = {}) {
    this.level = level;
    this.dead = dead;
    this.maxRow = options.maxRow ?? Infinity;
    if (state.status === 'won') this.status = 'won';
    else if (state.status === 'lost' || !this.push(state, Math.min(budget, state.topplesLeft))) this.status = 'impossible';
  }

  /** Visit up to `maxNodes` positions, then return so the caller can draw a frame. */
  run(maxNodes = Infinity): SearchStatus {
    const { stack, level } = this;
    let quota = maxNodes;
    while (this.status === 'searching' && quota-- > 0) {
      const frame = stack[stack.length - 1];
      if (!frame) { this.status = 'impossible'; break; }
      if (frame.next >= frame.moves.length) {
        this.dead.set(frame.key, frame.budget);
        stack.pop();
        continue;
      }
      const bike = frame.moves[frame.next++]!;
      const intent = inspect(level, frame.state, bike)!;
      const { state } = applyIntent(level, frame.state, intent);
      this.nodes++;
      if (state.status === 'won') {
        this.line = stack.map((f) => f.moves[f.next - 1]!);
        this.status = 'won';
      } else if (state.status === 'playing') {
        this.push(state, frame.budget - (intent.kind === 'topple' ? 1 : 0));
      }
    }
    return this.status;
  }

  private push(state: State, budget: number): boolean {
    const { level } = this;
    const key = layoutKey(level, state.grid);
    if ((this.dead.get(key) ?? -1) >= budget) return false;
    if (budget === 0 && !canClearWithoutTopple(level, state.grid)) { this.dead.set(key, 0); return false; }
    // Exits that meet a passenger first, then the other exits, then topples.
    const matching: number[] = [];
    const waiting: number[] = [];
    const topples: number[] = [];
    const reach = Math.min(level.rules.pickable, state.queue.length);
    for (let c = 0; c < state.grid.length; c++) {
      const bike = state.grid[c]!;
      if (bike < 0) continue;
      const kind = trace(level, state.grid, c, level.bikeDir[bike]!);
      if (kind === EXIT) {
        let match = false;
        for (let q = 0; q < reach; q++) match ||= level.queue[state.queue[q]!] === level.bikeColor[bike];
        (match ? matching : waiting).push(bike);
      } else if (kind === TOPPLE && budget > 0 && probe.count <= this.maxRow) topples.push(bike);
    }
    this.stack.push({ state, budget, key, moves: matching.concat(waiting, topples), next: 0 });
    return true;
  }
}

export interface Solution {
  winnable: boolean;
  /** Fewest topples that still win from here, or -1. */
  minTopples: number;
  line: number[];
  nodes: number;
}

/** Whether a position can still be won, and the fewest topples it takes. */
export function solve(level: Level, state: State = level.start, options: SearchOptions = {}): Solution {
  const dead = new Map<number, number>();
  let nodes = 0;
  for (let budget = 0; budget <= state.topplesLeft; budget++) {
    const search = new Search(level, state, budget, dead, options);
    search.run();
    nodes += search.nodes;
    if (search.status === 'won') return { winnable: true, minTopples: budget, line: search.line, nodes };
  }
  return { winnable: false, minTopples: -1, line: [], nodes };
}

