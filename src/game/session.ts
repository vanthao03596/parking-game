import { applyIntent, cellOfBike, colOf, inspect, rowOf } from '../core/rules.ts';
import { Search } from '../core/solver.ts';
import type { Intent, Level, MoveResult, State } from '../core/types.ts';

export interface Position {
  state: State;
  /** The move that led here; null for the opening. */
  move: { bike: number; row: number; col: number; kind: 'exit' | 'topple' } | null;
  guidedTopples: number;
  /** null until the solver has had time to look. */
  winnable: boolean | null;
  /** Bikes to tap for a win from here, if one is known. */
  line: number[];
  /** Called once, when `winnable` becomes known. */
  onKnown: ((winnable: boolean) => void) | null;
}

/** One attempt at a level: the current position, how it came about, and whether it can still be won. */
export class Session {
  readonly level: Level;
  readonly history: Position[];
  private search: { at: number; job: Search } | null = null;

  constructor(level: Level) {
    this.level = level;
    this.history = [{ state: level.start, move: null, guidedTopples: 0, winnable: null, line: [], onKnown: null }];
  }

  get now(): Position { return this.history[this.history.length - 1]!; }
  get state(): State { return this.now.state; }
  get topplesUsed(): number { return this.level.rules.maxTopples - this.state.topplesLeft; }

  inspect(bike: number): Intent | null { return inspect(this.level, this.state, bike); }

  /** Play a tap against the latest position. Shakes return a result but leave no trace in the history. */
  play(bike: number, guided = false, onKnown: Position['onKnown'] = null): MoveResult | null {
    const before = this.now;
    const intent = this.inspect(bike);
    if (!intent) return null;
    const result = applyIntent(this.level, before.state, intent);
    if (intent.kind === 'shake') return result;
    const cell = cellOfBike(before.state, bike);
    const next: Position = {
      state: result.state,
      move: { bike, row: rowOf(this.level, cell), col: colOf(this.level, cell), kind: intent.kind },
      guidedTopples: before.guidedTopples + (guided && intent.kind === 'topple' ? 1 : 0),
      winnable: null, line: [], onKnown,
    };
    this.history.push(next);
    // Following a known winning line needs no search at all.
    if (result.state.status === 'won') this.learn(next, true, []);
    else if (result.state.status === 'lost' || before.winnable === false) this.learn(next, false, []);
    else if (before.line[0] === bike) this.learn(next, true, before.line.slice(1));
    return result;
  }

  private learn(p: Position, winnable: boolean, line: number[]): void {
    p.winnable = winnable;
    p.line = line;
    p.onKnown?.(winnable);
    p.onKnown = null;
  }

  /** Spend up to `budget` milliseconds finding out which positions can still be won. True when all are known. */
  think(budget: number): boolean {
    const deadline = performance.now() + budget;
    for (;;) {
      const at = this.history.findIndex((p) => p.winnable === null);
      if (at < 0) { this.search = null; return true; }
      const p = this.history[at]!;
      const before = this.history[at - 1];
      if (before?.winnable === false) { this.learn(p, false, []); continue; }
      if (before && before.line[0] === p.move!.bike) { this.learn(p, true, before.line.slice(1)); continue; }
      if (this.search?.at !== at) this.search = { at, job: new Search(this.level, p.state, p.state.topplesLeft) };
      const { job } = this.search;
      while (job.status === 'searching') {
        job.run(60);
        if (performance.now() > deadline && job.status === 'searching') return false;
      }
      this.learn(p, job.status === 'won', job.line);
      this.search = null;
    }
  }

  /** Index of the first move after which the level could no longer be won, or 0 if it still can be. */
  brokenBy(): number {
    this.think(Infinity);
    const i = this.history.findIndex((p) => p.winnable === false);
    return Math.max(0, i);
  }

  /** Go back to the latest position that could still be won. Returns the index of the move that was undone. */
  rewind(): number {
    const broken = this.brokenBy();
    if (broken > 0) { this.history.length = broken; this.search = null; }
    return broken;
  }
}
