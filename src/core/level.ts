import { openingState } from './rules.ts';
import { EMPTY, WALL, type Level, type LevelDef, type RuleConfig } from './types.ts';

const DIR_CHARS = '^>v<';

/** Turn a level from JSON into a playable one. Throws with a readable reason if the data is wrong. */
export function parseLevel(def: LevelDef, rules: RuleConfig): Level {
  const fail = (why: string): never => { throw new Error(`Level ${def.id}: ${why}`); };
  const rows = def.map.length;
  const cells = def.map.map((line) => line.trim().split(/\s+/));
  const cols = cells[0]?.length ?? 0;
  if (rows === 0 || cols === 0) fail('empty map');
  if (cells.some((r) => r.length !== cols)) fail('rows have different lengths');
  if (rows * cols > 120) fail('map is larger than 120 cells');

  const grid = new Int8Array(rows * cols).fill(EMPTY);
  const colors: number[] = [];
  const dirs: number[] = [];
  cells.flat().forEach((token, i) => {
    if (token === '.') return;
    if (token === '#') { grid[i] = WALL; return; }
    const color = token.charCodeAt(0) - 65;
    const dir = DIR_CHARS.indexOf(token[1] ?? '?');
    if (token.length !== 2 || color < 0 || color > 25 || dir < 0) fail(`unknown cell "${token}"`);
    grid[i] = colors.length;
    colors.push(color);
    dirs.push(dir);
  });

  const queue = Uint8Array.from(def.queue, (ch) => ch.charCodeAt(0) - 65);
  const sorted = (a: ArrayLike<number>): string => Array.from(a).sort((x, y) => x - y).join();
  if (sorted(colors) !== sorted(queue)) fail('passengers and bikes do not match, colour by colour');

  const base = {
    id: def.id, par: def.par, rows, cols, rules, queue, guide: def.guide ?? [],
    bikeColor: Uint8Array.from(colors), bikeDir: Uint8Array.from(dirs),
  };
  return { ...base, start: openingState(base, grid) };
}

export const colorLetter = (color: number): string => String.fromCharCode(65 + color);
export const dirChar = (dir: number): string => DIR_CHARS[dir]!;
