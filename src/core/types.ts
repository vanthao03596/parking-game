/** Direction a bike faces. The numeric order is clockwise so rotations are `(d + 1) & 3`. */
export type Dir = 0 | 1 | 2 | 3;
export const UP = 0 as const;
export const RIGHT = 1 as const;
export const DOWN = 2 as const;
export const LEFT = 3 as const;

/** Row/column step for each direction. Row 0 is the back row, nearest the passengers. */
export const DROW: readonly number[] = [-1, 0, 1, 0];
export const DCOL: readonly number[] = [0, 1, 0, -1];

export interface RuleConfig {
  /** Waiting slots at the curb. */
  slots: number;
  /** How many passengers at the head of the queue can be picked up. */
  pickable: number;
  /** Successful topples allowed per level. */
  maxTopples: number;
}

export interface GuideStep {
  /** Key into `guide.json`, which holds the spoken line and how the step behaves. */
  say: string;
  row?: number;
  col?: number;
}

/** One level exactly as it is written in `levels.json`. */
export interface LevelDef {
  id: number;
  par: number;
  queue: string;
  map: string[];
  guide?: GuideStep[];
}

export interface LevelPack {
  config: RuleConfig;
  levels: LevelDef[];
}

/** The parts of a level that never change while it is being played. */
export interface Level {
  readonly id: number;
  readonly par: number;
  readonly rows: number;
  readonly cols: number;
  readonly rules: RuleConfig;
  /** Colour index per bike, by bike index. */
  readonly bikeColor: Uint8Array;
  /** Direction per bike, by bike index. Bikes never turn. */
  readonly bikeDir: Uint8Array;
  /** Colour index per passenger, first to last. */
  readonly queue: Uint8Array;
  readonly start: State;
  readonly guide: readonly GuideStep[];
}

export const EMPTY = -1;
export const WALL = -2;

export type LoseReason = 'slots' | 'gridlock';
export type Status = 'playing' | 'won' | 'lost';

/** A position. Never mutated after creation: every move returns a new one. */
export interface State {
  /** Row-major cells: bike index, EMPTY or WALL. */
  readonly grid: Int8Array;
  /** Bike index waiting in each slot, or EMPTY. */
  readonly slots: Int8Array;
  /** Indices into `level.queue` of the passengers still here, in order. */
  readonly queue: Uint8Array;
  readonly topplesLeft: number;
  /** Bikes still parked in the lot. */
  readonly parked: number;
  readonly status: Status;
  readonly loseReason: LoseReason | null;
}

export type Blocker =
  | { readonly type: 'edge'; readonly cell: number; readonly dir: Dir }
  | { readonly type: 'obstacle'; readonly cell: number }
  | { readonly type: 'bike'; readonly cell: number; readonly bike: number };

/** What a tap on a bike would do in a given position. The preview and the move both read this. */
export type Intent =
  | { readonly kind: 'exit'; readonly bike: number; readonly from: number; readonly path: readonly number[] }
  | {
      readonly kind: 'topple';
      readonly bike: number;
      readonly from: number;
      readonly dir: Dir;
      /** Empty cells driven through before the hit. */
      readonly path: readonly number[];
      /** Toppled bikes, nearest first, with their current cells. */
      readonly row: readonly number[];
      readonly cells: readonly number[];
      /** The empty cell the last bike lands in. */
      readonly landing: number;
    }
  | {
      readonly kind: 'shake';
      readonly bike: number;
      readonly from: number;
      readonly path: readonly number[];
      /** `topples`: everything else was fine, the level is just out of topples. */
      readonly why: 'blocked' | 'topples';
      readonly blocker: Blocker;
    };

export interface Pickup {
  readonly bike: number;
  readonly slot: number;
  /** Index into `level.queue`. */
  readonly passenger: number;
}

export interface MoveResult {
  readonly intent: Intent;
  readonly state: State;
  /** Slot the bike parked in, for exits. */
  readonly slot: number;
  /** Passengers collected after the move, in order. */
  readonly pickups: readonly Pickup[];
}
