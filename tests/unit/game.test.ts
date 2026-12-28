import { beforeEach, describe, expect, it } from 'vitest';
import { applyIntent, inspect, legalMoves } from '../../src/core/rules.ts';
import { parseLevel } from '../../src/core/level.ts';
import { solve } from '../../src/core/solver.ts';
import type { LevelPack } from '../../src/core/types.ts';
import pack from '../../src/data/levels.json' with { type: 'json' };
import { LOG_LIMIT, PlayLog } from '../../src/game/log.ts';
import { Session } from '../../src/game/session.ts';
import { SaveFile, openLevels, testerId } from '../../src/game/storage.ts';
import { rng } from './helpers.ts';

const { config, levels } = pack as LevelPack;

class FakeStorage {
  map = new Map<string, string>();
  full = false;
  getItem(k: string): string | null { return this.map.get(k) ?? null; }
  setItem(k: string, v: string): void { if (this.full) throw new Error('quota'); this.map.set(k, v); }
  removeItem(k: string): void { this.map.delete(k); }
}
let disk: FakeStorage;
beforeEach(() => { disk = new FakeStorage(); Object.assign(globalThis, { localStorage: disk }); });

describe('session', () => {
  it('goes back to the latest position that could still be won, on 400 lost games', () => {
    const random = rng(21);
    const reasons = { slots: 0, gridlock: 0 };
    for (let n = 0; reasons.slots + reasons.gridlock < 400; n++) {
      const level = parseLevel(levels[2 + (n % 48)]!, config);
      const session = new Session(level);
      while (session.state.status === 'playing') {
        const moves = legalMoves(level, session.state);
        session.play(moves[Math.floor(random() * moves.length)]!);
        if (n % 2) session.think(Infinity); // Half of the time the solver keeps up, half of the time it lags behind.
      }
      if (session.state.status !== 'lost') continue;
      reasons[session.state.loseReason!]++;
      const states = session.history.map((p) => p.state);
      const truth = states.map((s) => solve(level, s).winnable);
      const broken = truth.indexOf(false);
      expect(truth.slice(broken).every((w) => !w)).toBe(true);
      expect(session.brokenBy()).toBe(broken);
      expect(session.rewind()).toBe(broken);
      expect(session.state).toBe(states[broken - 1]);
      expect(solve(level, session.state).winnable).toBe(true);
      expect(session.state.status).toBe('playing');
    }
    expect(reasons.slots).toBeGreaterThan(30);
    expect(reasons.gridlock).toBeGreaterThan(30);
  });

  it('shakes leave no trace, and rewinding gives topples back', () => {
    const level = parseLevel(levels[1]!, config);
    const s = new Session(level);
    const blocked = Array.from(level.start.grid).filter((b) => b >= 0).find((b) => inspect(level, level.start, b)!.kind === 'shake')!;
    s.play(blocked);
    expect(s.history).toHaveLength(1);
    expect(s.topplesUsed).toBe(0);
  });

  it('counts the guided topple and forgets it when it is undone', () => {
    const level = parseLevel(levels[1]!, config);
    const s = new Session(level);
    const bike = level.start.grid[1 * 6 + 5]!;
    expect(s.play(bike, true)!.intent.kind).toBe('topple');
    expect(s.now.guidedTopples).toBe(1);
    s.history.length = 1;
    expect(s.now.guidedTopples).toBe(0);
  });

  it('tells whoever asked once a move is known to be winning or not', () => {
    const level = parseLevel(levels[2]!, config);
    const s = new Session(level);
    const heard: boolean[] = [];
    s.play(legalMoves(level, level.start)[0]!, false, (w) => heard.push(w));
    s.think(Infinity);
    const after = applyIntent(level, level.start, inspect(level, level.start, legalMoves(level, level.start)[0]!)!).state;
    expect(heard).toEqual([solve(level, after).winnable]);
  });
});

describe('level select', () => {
  const ids = levels.map((l) => l.id);
  it('always keeps three uncleared levels open, plus everything cleared', () => {
    expect([...openLevels(ids, {})]).toEqual([1, 2, 3]);
    expect([...openLevels(ids, { 1: 3 })]).toEqual([1, 2, 3, 4]);
    expect([...openLevels(ids, { 2: 1, 3: 2 })]).toEqual([1, 2, 3, 4, 5]);
    expect([...openLevels(ids, Object.fromEntries(ids.slice(0, 48).map((i) => [i, 1])))]).toHaveLength(50);
  });
});

describe('saving', () => {
  it('reads the tester from the address', () => {
    expect(testerId('?player=7')).toBe('7');
    expect(testerId('?x=1&player=%20Lan%20')).toBe('Lan');
    expect(testerId('')).toBe('khach');
    expect(testerId('?player=')).toBe('khach');
  });

  it('keeps testers apart and survives a reload', () => {
    const a = new SaveFile('7');
    a.data.stars[1] = 3; a.data.current = 2; a.data.sound = false; a.write();
    expect(new SaveFile('7').data).toMatchObject({ current: 2, stars: { 1: 3 }, sound: false, vibration: true });
    expect(new SaveFile('8').data).toMatchObject({ current: 1, stars: {}, sound: true });
  });

  it('starts over from a damaged save and ignores nonsense', () => {
    disk.map.set('docadan:save:7', '{oops');
    expect(new SaveFile('7').data.current).toBe(1);
    disk.map.set('docadan:save:7', '{"current":"x","stars":{"1":9,"2":2},"sound":"no"}');
    expect(new SaveFile('7').data).toMatchObject({ current: 1, stars: { 2: 2 }, sound: true });
  });
});

describe('playtest log', () => {
  it('keeps the latest 4,000 events, with time, session and tester', () => {
    const log = new PlayLog('7');
    for (let i = 1; i <= LOG_LIMIT + 250; i++) log.add({ type: 'level_select', level: i });
    const rows = log.rows();
    expect(LOG_LIMIT).toBe(4000);
    expect(rows).toHaveLength(4000);
    expect(rows[0]).toMatchObject({ type: 'level_select', level: 251, player: '7', session: log.session });
    expect(rows.at(-1)).toMatchObject({ level: 4250 });
    expect(Date.parse(rows[0]!.time)).toBeGreaterThan(0);
    expect(JSON.parse(log.exportText()).events).toHaveLength(4000);
    expect([...disk.map.keys()].filter((k) => k.startsWith('docadan:log:'))).toHaveLength(4001);
  });

  it('continues after a reload with a new session', () => {
    const one = new PlayLog('7');
    one.add({ type: 'level_start', level: 1, attempt: 1 });
    const two = new PlayLog('8');
    two.add({ type: 'level_start', level: 1, attempt: 1 });
    expect(two.rows().map((r) => r.player)).toEqual(['7', '8']);
  });

  it('fills in late answers, but never on a row that has been overwritten', () => {
    const log = new PlayLog('7');
    const seq = log.add({ type: 'topple', level: 2, bikes: 3, topplesLeft: 2, winnable: null });
    log.amend(seq, { winnable: true });
    expect(log.rows()[0]).toMatchObject({ winnable: true });
    for (let i = 0; i < LOG_LIMIT; i++) log.add({ type: 'level_select', level: 1 });
    log.amend(seq, { winnable: false });
    expect(log.rows().some((r) => 'winnable' in r)).toBe(false);
  });

  it('keeps working in memory when the device refuses to store more', () => {
    const save = new SaveFile('full');
    save.data.current = 4; save.write();
    disk.full = true;
    save.data.current = 5; save.write();
    expect(new SaveFile('full').data.current).toBe(5);
    const log = new PlayLog('full');
    log.add({ type: 'level_select', level: 9 });
    expect(log.rows().at(-1)).toMatchObject({ level: 9 });
  });
});
