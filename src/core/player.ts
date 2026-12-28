import { applyIntent, inspect, legalMoves, pickableColors } from './rules.ts';
import { layoutKey } from './solver.ts';
import type { Level, State } from './types.ts';

/**
 * The simulated player used to measure difficulty:
 *   1. never plays a move that loses on the spot, if there is any other;
 *   2. among the rest, picks a bike that can leave and matches a pickable passenger;
 *   3. failing that, picks any move at random.
 */
export function candidateStates(level: Level, state: State): State[] {
  const wanted = pickableColors(level, state);
  const matching: State[] = [];
  const others: State[] = [];
  for (const bike of legalMoves(level, state)) {
    const intent = inspect(level, state, bike)!;
    const next = applyIntent(level, state, intent).state;
    if (next.status === 'lost') continue;
    if (intent.kind === 'exit' && wanted.includes(level.bikeColor[bike]!)) matching.push(next);
    else others.push(next);
  }
  return matching.length > 0 ? matching : others;
}

/**
 * The simulated player's exact chance of winning, by averaging over every position it can reach.
 * No sampling, so there is no noise to hide behind. Returns NaN if more than `limit` positions turn up.
 */
export function winRate(level: Level, limit = Infinity): number {
  const memo = new Map<number, number>();
  const visit = (state: State): number => {
    if (state.status === 'won') return 1;
    const key = layoutKey(level, state.grid, state.topplesLeft);
    const known = memo.get(key);
    if (known !== undefined) return known;
    if (memo.size > limit) return NaN;
    const next = candidateStates(level, state);
    let sum = 0;
    for (const s of next) sum += visit(s);
    const p = next.length > 0 ? sum / next.length : 0;
    memo.set(key, p);
    return p;
  };
  return visit(level.start);
}

/** One random game by the same player. Kept to cross-check `winRate`. */
export function playOnce(level: Level, random: () => number): boolean {
  let state = level.start;
  while (state.status === 'playing') {
    const next = candidateStates(level, state);
    if (next.length === 0) return false;
    state = next[Math.floor(random() * next.length)]!;
  }
  return state.status === 'won';
}

