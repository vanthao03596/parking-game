import { parseLevel } from '../src/core/level.ts';
import { winRate } from '../src/core/player.ts';
import { legalMoves, inspect } from '../src/core/rules.ts';
import { solve } from '../src/core/solver.ts';
import type { LevelDef, RuleConfig } from '../src/core/types.ts';
import type { Plan } from './plan.ts';

export function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Draft { cells: string[]; queue: string[] }

const DIRS = '^>v<';

function toDef(plan: Plan, d: Draft): LevelDef {
  const map: string[] = [];
  for (let r = 0; r < plan.rows; r++) map.push(d.cells.slice(r * plan.cols, (r + 1) * plan.cols).join(' '));
  return { id: plan.id, par: plan.par, queue: d.queue.join(''), map };
}

/** How far a draft is from its plan. 0 means it meets every requirement. */
function cost(plan: Plan, def: LevelDef, rules: RuleConfig): number {
  const level = parseLevel(def, rules);
  if (level.start.status !== 'playing') return 1000;
  // A bike that starts nose-to-wall can only ever be freed by being toppled away: allow it, but not many.
  const moves = legalMoves(level, level.start);
  const exits = moves.filter((b) => inspect(level, level.start, b)!.kind === 'exit').length;
  let c = 0;
  if (exits < 2) c += 40 * (2 - exits);
  if (exits > plan.bikes / 2) c += 10 * (exits - plan.bikes / 2);
  const best = solve(level);
  if (!best.winnable) return c + 500;
  c += 60 * Math.abs(best.minTopples - plan.par);
  if (c < 60) {
    // Every solution at par has to include one topple of at least `plan.row` bikes.
    const singles = solve(level, level.start, { maxRow: plan.row - 1 });
    if (singles.winnable && singles.minTopples <= plan.par) c += 30;
    const rate = winRate(level, 150_000);
    if (Number.isNaN(rate)) return 900;
    const off = Math.abs(rate * 100 - plan.target);
    c += off <= 0.8 ? 0 : off;
  } else c += 40;
  return c;
}

/** Simulated annealing from a random lot towards the plan. Deterministic for a given seed. */
export function searchLevel(plan: Plan, rules: RuleConfig, seed: number, maxSteps = 6000): { def: LevelDef; cost: number; steps: number } {
  const random = rng(seed);
  const int = (n: number): number => Math.floor(random() * n);
  const size = plan.rows * plan.cols;
  const cells = new Array<string>(size).fill('.');
  const free = (): number => { for (;;) { const c = int(size); if (cells[c] === '.') return c; } };
  for (let i = 0; i < plan.walls; i++) cells[free()] = '#';
  const queue: string[] = [];
  for (let i = 0; i < plan.bikes; i++) {
    const color = String.fromCharCode(65 + (i % plan.colors));
    cells[free()] = color + DIRS[int(4)];
    queue.push(color);
  }
  for (let i = queue.length - 1; i > 0; i--) { const j = int(i + 1); [queue[i], queue[j]] = [queue[j]!, queue[i]!]; }

  let draft: Draft = { cells, queue };
  let score = cost(plan, toDef(plan, draft), rules);
  let step = 0;
  for (; step < maxSteps && score > 0; step++) {
    const next: Draft = { cells: [...draft.cells], queue: [...draft.queue] };
    const edits = random() < 0.25 ? 2 : 1;
    for (let e = 0; e < edits; e++) {
      const roll = random();
      const filled = next.cells.flatMap((t, i) => (t === '.' ? [] : [i]));
      const pick = filled[int(filled.length)]!;
      if (roll < 0.35) {
        const to = int(size);
        [next.cells[pick], next.cells[to]] = [next.cells[to]!, next.cells[pick]!];
      } else if (roll < 0.6) {
        if (next.cells[pick] !== '#') next.cells[pick] = next.cells[pick]![0]! + DIRS[int(4)];
      } else if (roll < 0.75) {
        const other = filled[int(filled.length)]!;
        const a = next.cells[pick]!, b = next.cells[other]!;
        if (a !== '#' && b !== '#') { next.cells[pick] = b[0]! + a[1]!; next.cells[other] = a[0]! + b[1]!; }
      } else {
        const i = int(next.queue.length), j = Math.min(next.queue.length - 1, i + 1 + int(3));
        [next.queue[i], next.queue[j]] = [next.queue[j]!, next.queue[i]!];
      }
    }
    const s = cost(plan, toDef(plan, next), rules);
    const heat = 6 * (1 - step / maxSteps) + 0.3;
    if (s <= score || random() < Math.exp((score - s) / heat)) { draft = next; score = s; }
  }
  return { def: toDef(plan, draft), cost: score, steps: step };
}
