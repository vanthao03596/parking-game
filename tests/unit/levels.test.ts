import { describe, expect, it } from 'vitest';
import handmade from '../../src/data/handmade.json' with { type: 'json' };
import guide from '../../src/data/guide.json' with { type: 'json' };
import pack from '../../src/data/levels.json' with { type: 'json' };
import { parseLevel } from '../../src/core/level.ts';
import { winRate } from '../../src/core/player.ts';
import { inspect, legalMoves, play } from '../../src/core/rules.ts';
import { solve } from '../../src/core/solver.ts';
import type { LevelDef, LevelPack } from '../../src/core/types.ts';
import { PLAN } from '../../tools/plan.ts';
import { difference } from '../../tools/similarity.ts';

const { config, levels } = pack as LevelPack;

/** LEVEL DATA once more, typed in from the brief, so that a slip in handmade.json cannot hide. */
const BRIEF: Record<number, [number, string, string]> = {
  1: [0, 'BABAABAB', '. . . . . B>/. B^ A^ A^ . ./. . . B^ . ./. . B< . . ./. . A< . . ./. . A< . . .'],
  2: [1, 'BCBAACAABB', '. . . . . ./A< . Av Av Bv B</A< . . . . B</. . B< . . ./. . C< . C^ ./. . . . . .'],
  3: [1, 'CCBABCCABABA', '. . . . . ./. Av . . C< #/. B> C^ A^ A^ ./. B> B^ B^ . ./A> C< . . . ./. . . Cv . .'],
  20: [1, 'ACBDABBBDACCCA', '. . . . . ./. D^ D^ . . ./# A^ A^ B^ B^ ./. . . . . ./. Av Av Bv . C</. . . . . C</. . . B^ C^ C^'],
  50: [2, 'BCDCABBADDDBACAC', '. . . . . A< ./. . . # . B< ./. . . . B> A< ./C> . D> . A> C^ ./C> . D> . B> . ./. . D^ . # . ./. . B> Cv Dv Av .'],
};

describe('the 50 levels', () => {
  it('are numbered from 1 and use the given configuration', () => {
    expect(levels.length).toBeGreaterThanOrEqual(50);
    expect(levels.map((l) => l.id)).toEqual(levels.map((_, i) => i + 1));
    expect(config).toEqual({ slots: 3, pickable: 2, maxTopples: 3 });
    expect(PLAN.map((p) => p.id).concat(1, 2, 3, 20, 50).sort((a, b) => a - b)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
  });

  it('1, 2, 3, 20 and 50 are exact copies of LEVEL DATA', () => {
    for (const [id, [par, queue, map]] of Object.entries(BRIEF)) {
      const level = levels[Number(id) - 1]!;
      expect([level.par, level.queue, level.map.join('/')]).toEqual([par, queue, map]);
    }
    for (const h of handmade.levels as LevelDef[]) expect(levels[h.id - 1]).toEqual(h);
    expect(levels[0]!.guide).toEqual([{ say: 'tap', row: 0, col: 5 }, { say: 'match' }, { say: 'slots' }]);
    expect(levels[1]!.guide).toEqual([{ say: 'hold', row: 1, col: 5 }, { say: 'topple', row: 1, col: 5 }]);
  });

  it('every guide line exists, and only levels 1 and 2 have a guide', () => {
    for (const l of levels) {
      expect(Boolean(l.guide)).toBe(l.id <= 2);
      for (const step of l.guide ?? []) expect(Object.keys(guide)).toContain(step.say);
    }
  });

  for (const def of levels) {
    it(`level ${def.id} can be won with exactly ${def.par} topple(s) and no fewer`, () => {
      const level = parseLevel(def, config);
      const best = solve(level);
      expect(best.minTopples).toBe(def.par);
      let s = level.start;
      for (const bike of best.line) s = play(level, s, bike)!.state;
      expect(s.status).toBe('won');
      const plan = PLAN.find((p) => p.id === def.id);
      if (!plan) return;
      // The generated ones also have a size, a difficulty and a proper row to knock over.
      expect([level.rows, level.cols, level.bikeColor.length, new Set(level.bikeColor).size, def.par]).toEqual([plan.rows, plan.cols, plan.bikes, plan.colors, plan.par]);
      expect(Math.abs(winRate(level) * 100 - plan.target)).toBeLessThanOrEqual(3);
      const single = solve(level, level.start, { maxRow: 1 });
      expect(single.winnable && single.minTopples <= def.par).toBe(false);
    });
  }

  it('differ from each other in at least a quarter of their cells, turned or mirrored', () => {
    let nearest = 1;
    for (const a of levels) for (const b of levels) if (a.id < b.id) nearest = Math.min(nearest, difference(a, b));
    expect(nearest).toBeGreaterThanOrEqual(0.25);
  });

  it('the comparison really sees through turning and mirroring', () => {
    const a = levels[5]!;
    const mirrored: LevelDef = { ...a, map: a.map.map((l) => l.split(' ').reverse().map((t) => t.replace(/[<>]/, (d) => (d === '<' ? '>' : '<'))).join(' ')) };
    expect(difference(a, mirrored)).toBe(0);
    const upsideDown: LevelDef = { ...a, map: [...a.map].reverse().map((l) => l.split(' ').reverse().map((t) => t.replace(/[<>^v]/, (d) => '<>^v'['><v^'.indexOf(d)]!)).join(' ')) };
    expect(difference(a, upsideDown)).toBe(0);
  });

  it('follow the rhythm of five: the last is the hardest, the next one eases off, the baseline rises', () => {
    const rate = (id: number): number => winRate(parseLevel(levels[id - 1]!, config));
    const finales: number[] = [];
    const openers: number[] = [];
    for (let last = 10; last <= 50; last += 5) {
      const group = [4, 3, 2, 1, 0].map((n) => rate(last - n));
      expect(Math.min(...group)).toBe(group[4]);
      if (last < 50) expect(rate(last + 1)).toBeGreaterThan(group[4]!);
      finales.push(group[4]!);
      openers.push(group[0]!);
    }
    for (const list of [finales, openers]) for (let i = 1; i < list.length; i++) expect(list[i]!).toBeLessThan(list[i - 1]! + 0.03);
  });

  it('checking whether a position can be won stays cheap after every move', () => {
    let worst = 0;
    for (const def of levels) {
      const level = parseLevel(def, config);
      let s = level.start;
      for (let turn = 0; s.status === 'playing'; turn++) {
        worst = Math.max(worst, solve(level, s).nodes);
        const moves = legalMoves(level, s);
        const bike = moves[(turn * 7 + def.id) % moves.length]!;
        expect(inspect(level, s, bike)!.kind).not.toBe('shake');
        s = play(level, s, bike)!.state;
      }
    }
    expect(worst).toBeLessThan(40_000);
  });
});
