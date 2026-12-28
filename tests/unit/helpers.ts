import { colorLetter, dirChar, parseLevel } from '../../src/core/level.ts';
import { cellAt, play } from '../../src/core/rules.ts';
import type { Intent, Level, MoveResult, RuleConfig, State } from '../../src/core/types.ts';

export const RULES: RuleConfig = { slots: 3, pickable: 2, maxTopples: 3 };

/** Build a level from a drawing. Without a queue, passengers come in the order the bikes are drawn. */
export function lot(map: string[], options: { queue?: string; rules?: Partial<RuleConfig>; par?: number } = {}): Level {
  const queue = options.queue ?? map.join(' ').split(/\s+/).filter((t) => t.length === 2).map((t) => t[0]).join('');
  return parseLevel({ id: 0, par: options.par ?? 0, queue, map }, { ...RULES, ...options.rules });
}

export const bikeAt = (level: Level, state: State, row: number, col: number): number => {
  const bike = state.grid[cellAt(level, row, col)]!;
  if (bike < 0) throw new Error(`no bike at ${row},${col}`);
  return bike;
};

export function tap(level: Level, state: State, row: number, col: number): MoveResult {
  const result = play(level, state, bikeAt(level, state, row, col));
  if (!result) throw new Error('the level is over');
  return result;
}

/** Draw a position in the same notation as the level data. */
export function draw(level: Level, state: State): string[] {
  const out: string[] = [];
  for (let r = 0; r < level.rows; r++) {
    out.push(Array.from({ length: level.cols }, (_, c) => {
      const v = state.grid[r * level.cols + c]!;
      return v === -1 ? '.' : v === -2 ? '#' : colorLetter(level.bikeColor[v]!) + dirChar(level.bikeDir[v]!);
    }).join(' '));
  }
  return out;
}

export function expectKind<K extends Intent['kind']>(intent: Intent | null, kind: K): Extract<Intent, { kind: K }> {
  if (intent?.kind !== kind) throw new Error(`expected ${kind}, got ${intent?.kind}`);
  return intent as Extract<Intent, { kind: K }>;
}

/** Small seeded generator so that failures can be repeated. */
export function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random lot, usually crowded. */
export function randomLot(random: () => number, rows: number, cols: number, bikes: number, walls: number, colors: number, rules: Partial<RuleConfig> = {}): Level {
  const cells = Array.from({ length: rows * cols }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [cells[i], cells[j]] = [cells[j]!, cells[i]!]; }
  const tokens = new Array<string>(rows * cols).fill('.');
  const queue: string[] = [];
  for (let i = 0; i < bikes; i++) {
    const color = colorLetter(Math.floor(random() * colors));
    tokens[cells[i]!] = color + dirChar(Math.floor(random() * 4));
    queue.splice(Math.floor(random() * (queue.length + 1)), 0, color);
  }
  for (let i = 0; i < walls; i++) tokens[cells[bikes + i]!] = '#';
  return lot(Array.from({ length: rows }, (_, r) => tokens.slice(r * cols, (r + 1) * cols).join(' ')), { queue: queue.join(''), rules });
}
