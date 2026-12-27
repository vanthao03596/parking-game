import { describe, expect, it } from 'vitest';
import { gridlockCells, inspect, legalMoves, pickableColors, play, starsFor } from '../../src/core/rules.ts';
import { parseLevel } from '../../src/core/level.ts';
import type { State } from '../../src/core/types.ts';
import { RULES, bikeAt, draw, lot, randomLot, rng, tap } from './helpers.ts';

const slots = (s: State): number[] => Array.from(s.slots);

describe('leaving the lot', () => {
  it('drives straight out in all four directions and takes the first free slot', () => {
    const level = lot(['. A^ .', 'B< . C>', '. Dv .'], { queue: 'DCBA' });
    let s = tap(level, level.start, 0, 1).state;
    expect(slots(s)).toEqual([0, -1, -1]);
    s = tap(level, s, 1, 0).state;
    expect(slots(s)).toEqual([0, 1, -1]);
    const r = tap(level, s, 2, 1); // D is first in the queue: goes at once, and then B, now second, goes too.
    expect(r.slot).toBe(2);
    expect(r.pickups.map((p) => p.slot)).toEqual([2, 1, 0]);
    expect(slots(r.state)).toEqual([-1, -1, -1]);
  });

  it('a slot freed in the middle is the next one used', () => {
    const level = lot(['A^ B^ C^ D^ D^'], { queue: 'CDADB' });
    let s = tap(level, level.start, 0, 0).state;
    s = tap(level, s, 0, 1).state;
    expect(slots(s)).toEqual([0, 1, -1]);
    const c = tap(level, s, 0, 2); // Takes C, which brings A within reach. B stays out of reach.
    expect(c.pickups.map((p) => p.passenger)).toEqual([0, 2]);
    expect(slots(c.state)).toEqual([-1, 1, -1]);
    expect(tap(level, c.state, 0, 3).slot).toBe(0);
  });

  it('refuses taps on bikes that left, and every tap once the level is over', () => {
    const level = lot(['A^ B^'], { queue: 'AB' });
    const one = tap(level, level.start, 0, 0).state;
    expect(play(level, one, 0)).toBeNull();
    const done = tap(level, one, 0, 1).state;
    expect(done.status).toBe('won');
    expect(play(level, done, 1)).toBeNull();
  });
});

describe('the queue', () => {
  it('only the first two passengers can be picked up', () => {
    const level = lot(['A^ B^ C^ . D^'], { queue: 'ABCD' });
    expect(pickableColors(level, level.start)).toEqual([0, 1]);
    expect(tap(level, level.start, 0, 2).pickups).toEqual([]);
    expect(tap(level, level.start, 0, 1).pickups).toEqual([{ bike: 1, slot: 0, passenger: 1 }]);
  });

  it('keeps matching until nothing fits', () => {
    const level = lot(['A^ B^ C^ D^'], { queue: 'DCAB' });
    let s = tap(level, level.start, 0, 0).state; // A waits
    s = tap(level, s, 0, 1).state; // B waits
    const r = tap(level, s, 0, 2); // C leaves, A is second now and leaves, then B.
    expect(r.pickups.map((p) => p.passenger)).toEqual([1, 2, 3]);
    expect(Array.from(r.state.queue)).toEqual([0]);
  });

  it('one bike takes one passenger, even if both in front match', () => {
    const level = lot(['A^ A^'], { queue: 'AA' });
    const r = tap(level, level.start, 0, 0);
    expect(r.pickups).toHaveLength(1);
    expect(r.state.queue).toHaveLength(1);
  });

  it('slots and reach come from the configuration', () => {
    const level = lot(['A^ B^ C^ D^ D^'], { queue: 'DDCBA', rules: { slots: 2, pickable: 1 } });
    let s = tap(level, level.start, 0, 0).state;
    expect(s.slots).toHaveLength(2);
    s = tap(level, s, 0, 1).state;
    expect(s.loseReason).toBe('slots');
  });
});

describe('losing', () => {
  it('slots full: three waiting and none matches the first two', () => {
    const level = lot(['A^ B^ C^ D^ D^'], { queue: 'DDABC' });
    let s = tap(level, level.start, 0, 0).state;
    s = tap(level, s, 0, 1).state;
    expect(s.status).toBe('playing');
    s = tap(level, s, 0, 2).state;
    expect([s.status, s.loseReason]).toEqual(['lost', 'slots']);
    expect(play(level, s, 3)).toBeNull();
  });

  it('is only checked after all matches: a third bike that matches is no loss', () => {
    const level = lot(['A^ B^ D^ C^ D^ D^'], { queue: 'DDDABC' });
    let s = tap(level, level.start, 0, 0).state;
    s = tap(level, s, 0, 1).state;
    s = tap(level, s, 0, 2).state;
    expect(s.status).toBe('playing');
    expect(slots(s)).toEqual([0, 1, -1]);
  });

  it('gridlock: nothing can leave and nothing can topple', () => {
    const jam = lot(['. . A^ .', 'B> C> . D<'], { queue: 'ABCD' });
    const s = tap(jam, jam.start, 0, 2).state;
    expect([s.status, s.loseReason]).toEqual(['lost', 'gridlock']);
    expect(legalMoves(jam, s)).toEqual([]);
  });

  it('gridlock depends on the topples left', () => {
    const level = lot(['# # # # # # #', 'A> B^ . . . . C<', '# # # # # # #'], { rules: { maxTopples: 2 } });
    let s = tap(level, level.start, 1, 0).state;
    expect(s.status).toBe('playing');
    s = tap(level, s, 1, 0).state;
    expect([s.status, s.loseReason, s.topplesLeft]).toEqual(['lost', 'gridlock', 0]);
  });

  it('a level that opens in gridlock is lost from the start', () => {
    expect(lot(['A> B<']).start.loseReason).toBe('gridlock');
  });

  it('points at the smallest knot of bikes that block each other', () => {
    const level = lot(['A> . . B<', '. . . .', 'C> C> # .'], { queue: 'ABCC' });
    expect(level.start.status).toBe('lost');
    expect(gridlockCells(level, level.start).sort()).toEqual([0, 3]);
    const wall = lot(['A> . #']);
    expect(gridlockCells(wall, wall.start)).toEqual([0, 2]);
  });
});

describe('winning', () => {
  it('needs every bike gone with a passenger', () => {
    const level = lot(['A^ B^ A^'], { queue: 'ABA' });
    let s = level.start;
    for (const c of [1, 0]) { s = tap(level, s, 0, c).state; expect(s.status).toBe('playing'); }
    s = tap(level, s, 0, 2).state;
    expect([s.status, s.parked, s.queue.length]).toEqual(['won', 0, 0]);
  });

  it('gives stars by topples over par', () => {
    expect([0, 1, 2, 3].map((t) => starsFor(0, t))).toEqual([3, 2, 1, 1]);
    expect([1, 2, 3].map((t) => starsFor(1, t))).toEqual([3, 2, 1]);
    expect([2, 3].map((t) => starsFor(2, t))).toEqual([3, 2]);
    expect(starsFor(3, 3)).toBe(3);
  });

  it('does not count the guided topple', () => {
    expect([1, 2, 3].map((t) => starsFor(1, t, 1))).toEqual([3, 3, 2]);
  });
});

describe('pure functions', () => {
  it('never change the position they are given, and the preview always matches the move', () => {
    const random = rng(99);
    let checked = 0;
    for (let n = 0; n < 1500; n++) {
      const level = randomLot(random, 6, 6, 10 + (n % 8), n % 3, 3);
      let s = level.start;
      while (s.status === 'playing') {
        const parked = Array.from(s.grid).filter((b) => b >= 0);
        const bike = parked[Math.floor(random() * parked.length)]!;
        const copy = JSON.stringify([draw(level, s), slots(s), Array.from(s.queue), s.topplesLeft]);
        const preview = inspect(level, s, bike);
        const result = play(level, s, bike)!;
        expect(result.intent).toEqual(preview);
        expect(JSON.stringify([draw(level, s), slots(s), Array.from(s.queue), s.topplesLeft])).toBe(copy);
        // What the preview promised is what happened.
        if (preview!.kind === 'topple') preview!.row.forEach((b, i) => expect(result.state.grid[preview!.cells[i + 1] ?? preview!.landing]).toBe(b));
        if (preview!.kind === 'exit') expect(result.state.grid.includes(bike)).toBe(false);
        if (preview!.kind === 'shake') { expect(result.state).toBe(s); if (random() < 0.5) break; }
        s = result.state;
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(5000);
  });

  it('level data with mistakes is refused with a reason', () => {
    const bad = (map: string[], queue: string): (() => unknown) => () => parseLevel({ id: 9, par: 0, map, queue }, RULES);
    expect(bad(['A^ B^'], 'AA')).toThrow('Level 9');
    expect(bad(['A^ .', '.'], 'A')).toThrow('different lengths');
    expect(bad(['A? .'], 'A')).toThrow('unknown cell');
    expect(bikeAt(lot(['. A^']), lot(['. A^']).start, 0, 1)).toBe(0);
  });
});
