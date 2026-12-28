/** Checks every shipped level against the rules, its plan and every other level. Usage: node tools/verify.ts */
import { readFileSync } from 'node:fs';
import { parseLevel } from '../src/core/level.ts';
import { winRate } from '../src/core/player.ts';
import { applyIntent, inspect } from '../src/core/rules.ts';
import { solve } from '../src/core/solver.ts';
import type { LevelPack } from '../src/core/types.ts';
import { PLAN } from './plan.ts';
import { difference } from './similarity.ts';

const read = (name: string): LevelPack => JSON.parse(readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8')) as LevelPack;
const pack = read('levels.json');
const handmade = read('handmade.json');
const problems: string[] = [];
const check = (ok: boolean, message: string): void => { if (!ok) problems.push(message); };

check(pack.levels.length >= 50, `expected at least 50 levels, found ${pack.levels.length}`);
check(JSON.stringify(pack.config) === JSON.stringify(handmade.config), 'config differs from LEVEL DATA');
for (const h of handmade.levels) {
  check(JSON.stringify(pack.levels.find((l) => l.id === h.id)) === JSON.stringify(h), `level ${h.id} is not an exact copy of LEVEL DATA`);
}

console.log('level  grid  bikes colours  par  solver  biggest topple  win%   target  nearest level');
for (const [i, def] of pack.levels.entries()) {
  check(def.id === i + 1, `level ${def.id} is out of order`);
  const level = parseLevel(def, pack.config);
  const best = solve(level);
  const plan = PLAN.find((p) => p.id === def.id);
  const rate = winRate(level) * 100;
  let widest = 0;
  let state = level.start;
  for (const bike of best.line) {
    const intent = inspect(level, state, bike)!;
    if (intent.kind === 'topple') widest = Math.max(widest, intent.row.length);
    state = applyIntent(level, state, intent).state;
  }
  check(state.status === 'won', `level ${def.id}: the solver's line does not win`);
  check(best.minTopples === def.par, `level ${def.id}: par ${def.par}, solver needs ${best.minTopples}`);
  let nearest = { id: 0, share: 1 };
  for (const other of pack.levels) {
    if (other.id === def.id) continue;
    const share = difference(def, other);
    if (share < nearest.share) nearest = { id: other.id, share };
  }
  const colors = new Set(level.bikeColor).size;
  if (plan) {
    check(nearest.share >= 0.25, `level ${def.id}: only ${(nearest.share * 100).toFixed(0)}% different from level ${nearest.id}`);
    check(level.rows === plan.rows && level.cols === plan.cols, `level ${def.id}: wrong grid`);
    check(level.bikeColor.length === plan.bikes && colors === plan.colors, `level ${def.id}: wrong bikes or colours`);
    check(widest >= 2, `level ${def.id}: no topple of two or more bikes`);
    const shorter = solve(level, level.start, { maxRow: plan.row - 1 });
    check(!shorter.winnable || shorter.minTopples > def.par, `level ${def.id}: par is reachable without a topple of ${plan.row} bikes`);
    check(Math.abs(rate - plan.target) <= 3, `level ${def.id}: win rate ${rate.toFixed(1)}%, target ${plan.target}%`);
  }
  console.log(
    `${String(def.id).padStart(5)}  ${level.rows}×${level.cols}  ${String(level.bikeColor.length).padStart(5)} ${String(colors).padStart(7)}  ${String(def.par).padStart(3)}  ${String(best.minTopples).padStart(6)}` +
    `  ${String(widest).padStart(14)}  ${rate.toFixed(1).padStart(5)}  ${(plan ? `${plan.target}` : handmade.levels.some((h) => h.id === def.id) ? 'handmade' : 'added').padStart(8)}  ${nearest.id} (${(nearest.share * 100).toFixed(0)}% different)`,
  );
}
if (problems.length > 0) { console.error(`\n${problems.length} problem(s):\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log('\nAll levels pass.');
