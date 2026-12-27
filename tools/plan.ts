/** What each generated level has to be. Levels missing here (1, 2, 3, 20, 50) are handmade. */
export interface Plan {
  id: number; rows: number; cols: number; bikes: number; colors: number; par: number; target: number; walls: number;
  /** Par cannot be reached unless some topple knocks over at least this many bikes. */
  row: number;
}

/** Levels whose solution needs a long, noisy row. Everywhere else two bikes are enough. */
const LONG_ROWS: Record<number, number> = {
  5: 3, 7: 3, 10: 3, 13: 3, 15: 3, 17: 3, 19: 4, 21: 3, 24: 3, 25: 4, 27: 3, 29: 3, 31: 4, 33: 3, 35: 3, 37: 3, 40: 3, 42: 4, 43: 3, 45: 3, 47: 3, 49: 3,
};

const size = (rows: number, cols: number, colors: number) =>
  (id: number, bikes: number, par: number, target: number, walls: number): Plan =>
    ({ id, rows, cols, colors, bikes, par, target, walls, row: LONG_ROWS[id] ?? 2 });

const small = size(6, 6, 3);
const medium = size(7, 6, 4);
const large = size(7, 7, 4);

/**
 * Win-rate targets breathe in groups of five: each group ends on its hardest level, the next one
 * opens easier, and both the openings (93, 91, 86, 82, 77 …) and the finales (65, 62, 60, 52, 50 …) keep dropping.
 */
export const PLAN: readonly Plan[] = [
  small(4, 10, 1, 96, 0), small(5, 11, 1, 65, 1),
  small(6, 10, 1, 93, 1), small(7, 11, 1, 87, 0), small(8, 11, 1, 80, 1), small(9, 12, 2, 72, 1), small(10, 12, 2, 62, 1),

  medium(11, 12, 1, 91, 1), medium(12, 12, 1, 85, 0), medium(13, 13, 1, 78, 1), medium(14, 13, 2, 70, 1), medium(15, 14, 2, 60, 2),
  medium(16, 12, 1, 86, 1), medium(17, 13, 1, 79, 2), medium(18, 13, 2, 71, 0), medium(19, 14, 2, 62, 1),
  medium(21, 12, 1, 82, 1), medium(22, 13, 2, 74, 1), medium(23, 14, 2, 66, 2), medium(24, 14, 2, 57, 1),

  large(25, 14, 2, 50, 2),
  large(26, 14, 1, 77, 1), large(27, 14, 2, 71, 1), large(28, 15, 2, 64, 0), large(29, 15, 2, 56, 2), large(30, 15, 3, 46, 1),
  large(31, 14, 1, 72, 2), large(32, 15, 2, 65, 1), large(33, 15, 2, 58, 1), large(34, 15, 2, 50, 2), large(35, 16, 3, 42, 1),
  large(36, 14, 1, 66, 1), large(37, 15, 2, 59, 2), large(38, 15, 2, 52, 1), large(39, 16, 3, 45, 0), large(40, 16, 3, 37, 2),
  large(41, 15, 2, 60, 2), large(42, 15, 2, 53, 1), large(43, 16, 2, 46, 1), large(44, 16, 3, 39, 2), large(45, 16, 3, 32, 1),
  large(46, 15, 2, 52, 1), large(47, 16, 2, 45, 2), large(48, 16, 3, 37, 1), large(49, 16, 3, 28, 2),
];
