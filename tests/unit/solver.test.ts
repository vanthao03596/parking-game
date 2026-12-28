import { describe, expect, it } from 'vitest';
import { applyIntent, inspect, legalMoves, play } from '../../src/core/rules.ts';
import { playOnce, winRate } from '../../src/core/player.ts';
import { Search, solve } from '../../src/core/solver.ts';
import type { Level, State } from '../../src/core/types.ts';
import { draw, lot, randomLot, rng } from './helpers.ts';

/** Fewest topples to a win by trying everything, with no shortcuts. -1 if there is no win. */
function bruteForce(level: Level, start: State): number {
  const memo = new Map<string, number>();
  const visit = (s: State): number => {
    if (s.status === 'won') return 0;
    if (s.status === 'lost') return Infinity;
    const key = `${draw(level, s).join('|')}/${Array.from(s.slots, (b) => (b < 0 ? '-' : level.bikeColor[b])).join('')}/${s.queue.join()}/${s.topplesLeft}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    let best = Infinity;
    for (const bike of legalMoves(level, s)) {
      const r = play(level, s, bike)!;
      best = Math.min(best, visit(r.state) + (r.intent.kind === 'topple' ? 1 : 0));
    }
    memo.set(key, best);
    return best;
  };
  const n = visit(start);
  return n === Infinity ? -1 : n;
}

describe('solver', () => {
  it('agrees with brute force on 600 random lots, winnable or not', () => {
    const random = rng(11);
    const seen = { won: 0, lost: 0, topples: 0 };
    for (let n = 0; n < 600; n++) {
      const level = randomLot(random, 5, 5, 7 + (n % 4), n % 3, 3);
      const want = bruteForce(level, level.start);
      const got = solve(level);
      expect(got.minTopples).toBe(want);
      expect(got.winnable).toBe(want >= 0);
      if (want < 0) seen.lost++; else seen.won++;
      if (want > 0) seen.topples++;
      if (!got.winnable) continue;
      let s = level.start;
      for (const bike of got.line) s = play(level, s, bike)!.state;
      expect(s.status).toBe('won');
      expect(level.rules.maxTopples - s.topplesLeft).toBe(want);
    }
    expect(Math.min(seen.won, seen.lost, seen.topples)).toBeGreaterThan(40);
  });

  it('gives the same answer in small slices as in one go', () => {
    const random = rng(5);
    for (let n = 0; n < 150; n++) {
      const level = randomLot(random, 6, 6, 12, n % 3, 3);
      const job = new Search(level, level.start, 3);
      while (job.status === 'searching') job.run(3);
      expect(job.status === 'won').toBe(solve(level).winnable);
    }
  });

  it('respects a limit on the length of the toppled row', () => {
    // Both B have to be pushed under the gap, and the first push knocks over two.
    const level = lot(['# # # . . #', 'A> B^ B^ . . .', '# # # # # #'], { queue: 'BBA' });
    expect(bruteForce(level, level.start)).toBe(2);
    expect(solve(level).minTopples).toBe(2);
    expect(solve(level, level.start, { maxRow: 2 }).minTopples).toBe(2);
    expect(solve(level, level.start, { maxRow: 1 }).winnable).toBe(false);
  });
});

describe('simulated player', () => {
  it('exact win rate agrees with 6,000 played games', () => {
    const random = rng(3);
    let checked = 0;
    for (let n = 0; checked < 6; n++) {
      const level = randomLot(random, 5, 6, 10, 1, 3);
      const exact = winRate(level);
      if (exact < 0.05 || exact > 0.95) continue;
      checked++;
      let wins = 0;
      for (let g = 0; g < 6000; g++) if (playOnce(level, random)) wins++;
      expect(Math.abs(wins / 6000 - exact)).toBeLessThan(0.03);
    }
  });

  it('never makes a move that loses on the spot while there is another', () => {
    // A could leave at once but would fill the only slot. The one other move is C ramming B.
    const level = lot(['# # . .', 'C> B^ . .', '. . . Av'], { queue: 'BCA', rules: { slots: 1, pickable: 1 } });
    const a = level.start.grid[11]!;
    expect(play(level, level.start, a)!.state.loseReason).toBe('slots');
    expect(legalMoves(level, level.start)).toHaveLength(2);
    expect(winRate(level)).toBe(1);
  });
});

it('applying an inspected move is the same as playing it', () => {
  const level = lot(['A> B^ .', '. . .'], { queue: 'AB' });
  expect(applyIntent(level, level.start, inspect(level, level.start, 0)!)).toEqual(play(level, level.start, 0));
});
