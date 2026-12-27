import { describe, expect, it } from 'vitest';
import { inspect } from '../../src/core/rules.ts';
import { bikeAt, draw, expectKind, lot, randomLot, rng, tap } from './helpers.ts';

/** Turn a drawing a quarter clockwise so that every case is checked in all four directions. */
const DIRS = '^>v<';
function turn(map: string[], times: number): string[] {
  let cells = map.map((l) => l.split(' '));
  for (let n = 0; n < times; n++) {
    cells = cells[0]!.map((_, c) => cells.map((__, r) => {
      const t = cells[cells.length - 1 - r]![c]!;
      return t.length === 2 ? t[0]! + DIRS[(DIRS.indexOf(t[1]!) + 1) % 4]! : t;
    }));
  }
  return cells.map((r) => r.join(' '));
}
function turnCell(rows: number, cols: number, r: number, c: number, times: number): [number, number] {
  for (let n = 0; n < times; n++) { [r, c] = [c, rows - 1 - r]; [rows, cols] = [cols, rows]; }
  return [r, c];
}

interface Case { name: string; before: string[]; tap: [number, number]; after?: string[]; blocker?: { type: string; cell?: [number, number] } }

const CASES: Case[] = [
  { name: 'a row of one bike counts', before: ['A> B^ . .'], tap: [0, 0], after: ['A> . B^ .'] },
  { name: 'a long row moves as one, colours and directions kept', before: ['A> B^ Cv A^ Bv .'], tap: [0, 0], after: ['A> . B^ Cv A^ Bv'] },
  { name: 'ramming from far away gives the same result', before: ['A> . . . B^ Cv .'], tap: [0, 0], after: ['A> . . . . B^ Cv'] },
  { name: 'only the bikes before a gap move, into that gap', before: ['A> B^ Cv . A^ B^ .'], tap: [0, 0], after: ['A> . B^ Cv A^ B^ .'] },
  { name: 'facing either way across the path is fine', before: ['A> Bv . .'], tap: [0, 0], after: ['A> . Bv .'] },
  { name: 'the row may land in the last cell before the edge', before: ['A> B^ .'], tap: [0, 0], after: ['A> . B^'] },
  { name: 'the row may land right in front of an obstacle', before: ['A> B^ . #'], tap: [0, 0], after: ['A> . B^ #'] },
  { name: 'the row may land right in front of a bike on the same axis', before: ['A> B^ . C<'], tap: [0, 0], after: ['A> . B^ C<'] },
  { name: 'the edge right behind the row prevents it', before: ['A> . B^ C^'], tap: [0, 0], blocker: { type: 'edge', cell: [0, 3] } },
  { name: 'an obstacle right behind the row prevents it', before: ['A> B^ C^ # .'], tap: [0, 0], blocker: { type: 'obstacle', cell: [0, 3] } },
  { name: 'a bike facing the rammer right behind the row prevents it', before: ['A> B^ C^ A< .'], tap: [0, 0], blocker: { type: 'bike', cell: [0, 3] } },
  { name: 'a bike facing away right behind the row prevents it', before: ['A> B^ C^ A> .'], tap: [0, 0], blocker: { type: 'bike', cell: [0, 3] } },
  { name: 'a first blocker facing the rammer cannot be toppled', before: ['A> . B< . .', '. . . . C>'], tap: [0, 0], blocker: { type: 'bike', cell: [0, 2] } },
  { name: 'a first blocker facing the same way cannot be toppled', before: ['A> B> . . C^'], tap: [0, 0], blocker: { type: 'bike', cell: [0, 1] } },
  { name: 'an obstacle in the way stops the bike', before: ['A> . # B^ .'], tap: [0, 0], blocker: { type: 'obstacle', cell: [0, 2] } },
  { name: 'bikes beside the path are left alone', before: ['Bv Cv Bv .', 'A> B^ C^ .', 'B^ C< B> .'], tap: [1, 0], after: ['Bv Cv Bv .', 'A> . B^ C^', 'B^ C< B> .'] },
];

describe('chain topple', () => {
  for (const c of CASES) for (let q = 0; q < 4; q++) {
    it(`${c.name} (driving ${['right', 'down', 'left', 'up'][q]})`, () => {
      const rows = c.before.length, cols = c.before[0]!.split(' ').length;
      const level = lot(turn(c.before, q));
      const [r, k] = turnCell(rows, cols, ...c.tap, q);
      const result = tap(level, level.start, r, k);
      if (c.after) {
        const intent = expectKind(result.intent, 'topple');
        expect(draw(level, result.state)).toEqual(turn(c.after, q));
        expect(result.state.topplesLeft).toBe(2);
        expect(result.state.grid[intent.from]).toBe(intent.bike);
        expect(result.state.queue).toEqual(level.start.queue);
      } else {
        const intent = expectKind(result.intent, 'shake');
        expect(intent.why).toBe('blocked');
        expect(result.state).toBe(level.start);
        expect(intent.blocker.type).toBe(c.blocker!.type);
        const [br, bc] = turnCell(rows, cols, ...c.blocker!.cell!, q);
        expect(intent.blocker.cell).toBe(br * level.cols + bc);
      }
    });
  }

  it('three topples are allowed, only successful ones count, and the fourth is refused for that reason alone', () => {
    const level = lot(['A> B^ . . . . . .', 'A> . . B< . . . .'], { queue: 'ABAB' });
    let state = level.start;
    for (const left of [2, 1, 0]) {
      state = tap(level, state, 1, 0).state; // Head-on: a shake costs nothing.
      const r = tap(level, state, 0, 0);
      expect(r.intent.kind).toBe('topple');
      expect(r.state.topplesLeft).toBe(left);
      state = r.state;
    }
    expect(draw(level, state)[0]).toBe('A> . . . B^ . . .');
    const refused = tap(level, state, 0, 0);
    const shake = expectKind(refused.intent, 'shake');
    expect(shake.why).toBe('topples');
    expect(shake.blocker).toMatchObject({ type: 'bike', cell: 4 });
    expect(refused.state).toBe(state);
    // Out of topples and blocked for another reason: the blocker is to blame, not the counter.
    expect(expectKind(tap(level, state, 1, 0).intent, 'shake').why).toBe('blocked');
  });

  it('the number of topples comes from the configuration', () => {
    const level = lot(['A> B^ . . .'], { rules: { maxTopples: 1 } });
    const once = tap(level, level.start, 0, 0).state;
    expect(expectKind(inspect(level, once, bikeAt(level, once, 0, 0)), 'shake').why).toBe('topples');
  });

  it('on 4,000 random lots, does what the written rules say', () => {
    const random = rng(7);
    let topples = 0;
    for (let n = 0; n < 4000; n++) {
      const level = randomLot(random, 5 + (n % 3), 6, 8 + (n % 14), n % 4, 3);
      if (level.start.status !== 'playing') continue;
      const before = draw(level, level.start).map((l) => l.split(' '));
      for (let r = 0; r < level.rows; r++) for (let c = 0; c < level.cols; c++) {
        if (before[r]![c]!.length !== 2) continue;
        // An independent reading of the rules, straight from the text and working on the drawing.
        const step = { '^': [-1, 0], '>': [0, 1], v: [1, 0], '<': [0, -1] }[before[r]![c]![1]!]!;
        const get = (i: number): string | undefined => before[r + step[0]! * i]?.[c + step[1]! * i];
        const across = (t: string | undefined): boolean => t?.length === 2 && ('^v'.includes(t[1]!) !== '^v'.includes(before[r]![c]![1]!));
        let first = 1;
        while (get(first) === '.') first++;
        const want = before.map((l) => [...l]);
        let kind = 'shake';
        if (get(first) === undefined) { kind = 'exit'; want[r]![c] = '.'; }
        else if (across(get(first))) {
          let end = first;
          while (across(get(end))) end++;
          if (get(end) === '.') {
            kind = 'topple';
            for (let i = end; i > first; i--) want[r + step[0]! * i]![c + step[1]! * i] = get(i - 1)!;
            want[r + step[0]! * first]![c + step[1]! * first] = '.';
          }
        }
        const result = tap(level, level.start, r, c);
        expect(result.intent.kind).toBe(kind);
        expect(draw(level, result.state)).toEqual(want.map((l) => l.join(' ')));
        if (kind === 'topple') topples++;
      }
    }
    expect(topples).toBeGreaterThan(1500);
  });
});
