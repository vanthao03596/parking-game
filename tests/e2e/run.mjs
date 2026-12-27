/** Usage: node tests/e2e/run.mjs [name ...]. Builds nothing: run `npm run build` first. */
import { launch } from './harness.mjs';
import { scenarios } from './scenarios.mjs';

const wanted = process.argv.slice(2);
const queue = Object.entries(scenarios).filter(([name]) => wanted.length === 0 || wanted.some((w) => name.includes(w)));
const results = [];
const browser = await launch();
const worker = async () => {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const [name, run] = job;
    const t = Date.now();
    const notes = [];
    try {
      await run(browser, (text) => notes.push(text));
      results.push(true);
      console.log(`✓ ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)${notes.map((n) => `\n    ${n}`).join('')}`);
    } catch (e) {
      results.push(false);
      console.log(`✗ ${name}\n${String(e.stack ?? e).split('\n').slice(0, 14).map((l) => `    ${l}`).join('\n')}${notes.map((n) => `\n    ${n}`).join('')}`);
    }
  }
};
await Promise.all([worker(), worker()]);
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
