import {
  EMPTY, WALL,
  type Blocker, type Dir, type Intent, type Level, type LoseReason, type MoveResult, type Pickup, type State,
} from './types.ts';

/**
 * The rules of the game. Everything here is a pure function of (level, state, bike);
 * the game, the solver, the simulated player and the generator all call the same code.
 */

export const rowOf = (level: Level, cell: number): number => Math.floor(cell / level.cols);
export const colOf = (level: Level, cell: number): number => cell % level.cols;

export function cellAt(level: Level, row: number, col: number): number {
  return row >= 0 && row < level.rows && col >= 0 && col < level.cols ? row * level.cols + col : -1;
}

/** The neighbouring cell in a direction, or -1 past the edge. */
export function neighbour(level: Level, cell: number, dir: number): number {
  const cols = level.cols;
  const col = cell % cols;
  switch (dir) {
    case 0: return cell >= cols ? cell - cols : -1;
    case 1: return col + 1 < cols ? cell + 1 : -1;
    case 2: return cell + cols < level.rows * cols ? cell + cols : -1;
    default: return col > 0 ? cell - 1 : -1;
  }
}

/** Current cell of a parked bike, or -1 once it has left the lot. */
export const cellOfBike = (state: State, bike: number): number => state.grid.indexOf(bike);

const perpendicular = (a: number, b: number): boolean => ((a ^ b) & 1) === 1;

/** Outcome codes from the allocation-free tracer that both `inspect` and the solver use. */
export const EXIT = 1;
export const TOPPLE = 2;
export const SHAKE = 0;

/**
 * Follow a bike straight ahead.
 * Returns EXIT, TOPPLE or SHAKE, ignoring how many topples are left; `probe` holds the details.
 */
export const probe = { first: -1, last: -1, end: -1, count: 0 };

export function trace(level: Level, grid: Int8Array, cell: number, dir: number): number {
  let c = neighbour(level, cell, dir);
  while (c >= 0 && grid[c] === EMPTY) c = neighbour(level, c, dir);
  probe.first = c;
  probe.last = -1;
  probe.end = c;
  probe.count = 0;
  if (c < 0) return EXIT;
  // Walk the unbroken row of bikes standing across our path.
  while (c >= 0 && grid[c]! >= 0 && perpendicular(level.bikeDir[grid[c]!]!, dir)) {
    probe.last = c;
    probe.count++;
    c = neighbour(level, c, dir);
  }
  probe.end = c;
  return probe.count > 0 && c >= 0 && grid[c] === EMPTY ? TOPPLE : SHAKE;
}

/** What tapping `bike` would do right now. Used for the preview, the move and the red flash. */
export function inspect(level: Level, state: State, bike: number): Intent | null {
  const from = cellOfBike(state, bike);
  if (from < 0 || state.status !== 'playing') return null;
  const dir = level.bikeDir[bike]! as Dir;
  const kind = trace(level, state.grid, from, dir);
  const { first, last, end } = probe;

  const path: number[] = [];
  for (let c = neighbour(level, from, dir); c >= 0 && c !== first; c = neighbour(level, c, dir)) path.push(c);
  if (kind === EXIT) return { kind: 'exit', bike, from, path };

  const cells: number[] = [];
  if (last >= 0) {
    for (let c = first; ; c = neighbour(level, c, dir)) {
      cells.push(c);
      if (c === last) break;
    }
  }
  if (kind === TOPPLE && state.topplesLeft > 0) {
    return { kind: 'topple', bike, from, dir, path, row: cells.map((c) => state.grid[c]!), cells, landing: end };
  }
  if (kind === TOPPLE) {
    return { kind: 'shake', bike, from, path, why: 'topples', blocker: { type: 'bike', cell: first, bike: state.grid[first]! } };
  }
  // `end` is what stops the move: the first thing in the way, or whatever stands behind the row.
  let blocker: Blocker;
  if (end < 0) blocker = { type: 'edge', cell: last, dir };
  else if (state.grid[end] === WALL) blocker = { type: 'obstacle', cell: end };
  else blocker = { type: 'bike', cell: end, bike: state.grid[end]! };
  return { kind: 'shake', bike, from, path, why: 'blocked', blocker };
}

/** True if any bike can leave, or any topple is possible with the topples left. */
export function hasMove(level: Level, grid: Int8Array, topplesLeft: number): boolean {
  for (let c = 0; c < grid.length; c++) {
    const bike = grid[c]!;
    if (bike < 0) continue;
    const kind = trace(level, grid, c, level.bikeDir[bike]!);
    if (kind === EXIT || (kind === TOPPLE && topplesLeft > 0)) return true;
  }
  return false;
}

/** Collect passengers until no waiting bike matches one of the pickable ones. Mutates its fresh arguments. */
function settle(level: Level, slots: Int8Array, queue: Uint8Array, pickups: Pickup[]): Uint8Array {
  for (;;) {
    let found = false;
    const reach = Math.min(level.rules.pickable, queue.length);
    for (let q = 0; q < reach && !found; q++) {
      const color = level.queue[queue[q]!]!;
      for (let s = 0; s < slots.length; s++) {
        const bike = slots[s]!;
        if (bike < 0 || level.bikeColor[bike] !== color) continue;
        pickups.push({ bike, slot: s, passenger: queue[q]! });
        slots[s] = EMPTY;
        const next = new Uint8Array(queue.length - 1);
        next.set(queue.subarray(0, q));
        next.set(queue.subarray(q + 1), q);
        queue = next;
        found = true;
        break;
      }
    }
    if (!found) return queue;
  }
}

function finish(
  level: Level, grid: Int8Array, slots: Int8Array, queue: Uint8Array, topplesLeft: number, parked: number,
): State {
  let status: State['status'] = 'playing';
  let loseReason: LoseReason | null = null;
  if (queue.length === 0) status = 'won';
  else if (slots.indexOf(EMPTY) < 0) { status = 'lost'; loseReason = 'slots'; }
  else if (!hasMove(level, grid, topplesLeft)) { status = 'lost'; loseReason = 'gridlock'; }
  return { grid, slots, queue, topplesLeft, parked, status, loseReason };
}

/** Build the opening position. */
export function openingState(level: Omit<Level, 'start'>, grid: Int8Array): State {
  const slots = new Int8Array(level.rules.slots).fill(EMPTY);
  const queue = Uint8Array.from(level.queue, (_, i) => i);
  return finish(level as Level, grid, slots, queue, level.rules.maxTopples, level.bikeColor.length);
}

const NO_PICKUPS: readonly Pickup[] = [];

/** Play one tap. An impossible move returns the very same state object. */
export function applyIntent(level: Level, state: State, intent: Intent): MoveResult {
  if (intent.kind === 'shake') return { intent, state, slot: -1, pickups: NO_PICKUPS };

  const grid = state.grid.slice();
  if (intent.kind === 'topple') {
    grid[intent.landing] = EMPTY;
    for (let i = intent.cells.length - 1; i >= 0; i--) {
      const to = i === intent.cells.length - 1 ? intent.landing : intent.cells[i + 1]!;
      grid[to] = intent.row[i]!;
    }
    grid[intent.cells[0]!] = EMPTY;
    const next = finish(level, grid, state.slots, state.queue, state.topplesLeft - 1, state.parked);
    return { intent, state: next, slot: -1, pickups: NO_PICKUPS };
  }

  grid[intent.from] = EMPTY;
  const slots = state.slots.slice();
  const slot = slots.indexOf(EMPTY);
  slots[slot] = intent.bike;
  const pickups: Pickup[] = [];
  const queue = settle(level, slots, state.queue, pickups);
  const next = finish(level, grid, slots, queue, state.topplesLeft, state.parked - 1);
  return { intent, state: next, slot, pickups };
}

/** Tap a bike. Returns null if the bike is not parked in the lot or the level is over. */
export function play(level: Level, state: State, bike: number): MoveResult | null {
  const intent = inspect(level, state, bike);
  return intent && applyIntent(level, state, intent);
}

/** Every bike whose tap would change the position. */
export function legalMoves(level: Level, state: State): number[] {
  const moves: number[] = [];
  if (state.status !== 'playing') return moves;
  for (let c = 0; c < state.grid.length; c++) {
    const bike = state.grid[c]!;
    if (bike < 0) continue;
    const kind = trace(level, state.grid, c, level.bikeDir[bike]!);
    if (kind === EXIT || (kind === TOPPLE && state.topplesLeft > 0)) moves.push(bike);
  }
  return moves;
}

/** Colours of the passengers that can be picked up right now. */
export function pickableColors(level: Level, state: State): number[] {
  return Array.from(state.queue.subarray(0, level.rules.pickable), (p) => level.queue[p]!);
}

/**
 * The cells responsible for a gridlock: the tightest ring of bikes blocking one another,
 * or a bike and the obstacle it is stuck behind.
 */
export function gridlockCells(level: Level, state: State): number[] {
  const { grid } = state;
  const blockedBy = new Map<number, number>();
  let best: number[] = [];
  for (let c = 0; c < grid.length; c++) {
    if (grid[c]! < 0) continue;
    trace(level, grid, c, level.bikeDir[grid[c]!]!);
    if (probe.first < 0) continue;
    blockedBy.set(c, probe.first);
    if (grid[probe.first] === WALL && best.length === 0) best = [c, probe.first];
  }
  let ring: number[] = [];
  for (const start of blockedBy.keys()) {
    const seen: number[] = [];
    let c: number | undefined = start;
    while (c !== undefined && !seen.includes(c)) { seen.push(c); c = blockedBy.get(c); }
    if (c === undefined) continue;
    const loop = seen.slice(seen.indexOf(c));
    if (ring.length === 0 || loop.length < ring.length) ring = loop;
  }
  if (ring.length > 0 && (best.length === 0 || ring.length <= 2)) best = ring;
  return best.length > 0 ? best : [...blockedBy.keys()];
}

/** Stars for a win: par or better earns 3, one over earns 2, anything else 1. */
export function starsFor(par: number, topples: number, guidedTopples = 0): 1 | 2 | 3 {
  const over = topples - guidedTopples - par;
  return over <= 0 ? 3 : over === 1 ? 2 : 1;
}

