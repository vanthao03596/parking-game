/**
 * Builds src/data/levels.json: the handmade levels, copied as they are, plus one generated level per
 * entry in plan.ts. Same seeds, same output. Usage: node tools/generate.ts [seed]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import type { LevelDef, LevelPack } from '../src/core/types.ts';
import { PLAN, type Plan } from './plan.ts';
import { searchLevel } from './search-level.ts';
import { difference } from './similarity.ts';

const handmade = JSON.parse(readFileSync(new URL('../src/data/handmade.json', import.meta.url), 'utf8')) as LevelPack;

if (!isMainThread) {
  parentPort!.on('message', ({ plan, seed }: { plan: Plan; seed: number }) => {
    let tries = 0;
    for (;;) {
      const found = searchLevel(plan, handmade.config, seed + tries * 7919);
      tries++;
      if (found.cost === 0) { parentPort!.postMessage({ plan, def: found.def, tries }); return; }
    }
  });
} else {
  const base = Number(process.argv[2] ?? 2024);
  const done = new Map<number, LevelDef>(handmade.levels.map((l) => [l.id, l]));
  const todo = PLAN.map((plan) => ({ plan, seed: base * 1000 + plan.id * 101 }));
  const attempts = new Map<number, number>();
  // Results are merged in level order, whatever order they finish in, so that the output is reproducible.
  const pending = new Map<number, LevelDef>();
  const settle = (): void => {
    for (const { id } of PLAN) {
      if (done.has(id)) continue;
      const def = pending.get(id);
      if (!def) return;
      pending.delete(id);
      const twin = [...done.values()].find((other) => difference(def, other) < 0.25);
      if (twin) {
        const n = (attempts.get(id) ?? 0) + 1;
        attempts.set(id, n);
        console.log(`level ${id} looks like level ${twin.id}, trying again`);
        todo.unshift({ plan: PLAN.find((p) => p.id === id)!, seed: base * 1000 + id * 101 + n * 1_000_003 });
        return;
      }
      done.set(id, def);
    }
  };
  const write = (): void => {
    const levels = [...done.values()].sort((a, b) => a.id - b.id);
    const text = levels.map((l) => {
      const guide = l.guide ? `\n      "guide": ${JSON.stringify(l.guide)},` : '';
      return `    { "id": ${l.id}, "par": ${l.par}, "queue": "${l.queue}",${guide} "map": [\n${l.map.map((m) => `      ${JSON.stringify(m)}`).join(',\n')} ] }`;
    });
    writeFileSync(new URL('../src/data/levels.json', import.meta.url), `{\n  "config": ${JSON.stringify(handmade.config)},\n  "levels": [\n${text.join(',\n')}\n  ]\n}\n`);
    console.log(`wrote ${levels.length} levels`);
  };
  const workers = Array.from({ length: Math.min(availableParallelism(), todo.length) }, () => new Worker(new URL(import.meta.url), { workerData }));
  const idle = [...workers];
  const pump = (): void => {
    while (idle.length > 0 && todo.length > 0) idle.pop()!.postMessage(todo.shift());
    if (idle.length === workers.length && todo.length === 0) { write(); for (const w of workers) void w.terminate(); }
  };
  for (const worker of workers) {
    worker.on('message', ({ plan, def, tries }: { plan: Plan; def: LevelDef; tries: number }) => {
      console.log(`level ${plan.id} found after ${tries} run(s)`);
      pending.set(plan.id, def);
      idle.push(worker);
      settle();
      pump();
    });
    worker.on('error', (e) => { throw e; });
  }
  pump();
}
