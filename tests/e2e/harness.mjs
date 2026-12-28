/** Drives the finished dist/index.html in Chromium with real touch and mouse input, with the network switched off. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseLevel } from '../../src/core/level.ts';
import { legalMoves, play } from '../../src/core/rules.ts';
import { solve } from '../../src/core/solver.ts';

export const FILE = new URL('../../dist/index.html', import.meta.url).href;
export const pack = JSON.parse(readFileSync(new URL('../../src/data/levels.json', import.meta.url), 'utf8'));
export const guide = JSON.parse(readFileSync(new URL('../../src/data/guide.json', import.meta.url), 'utf8'));
export const level = (id) => parseLevel(pack.levels[id - 1], pack.config);
export { solve, play, legalMoves, assert };

const SHOTS = fileURLToPath(new URL('./shots/', import.meta.url));
mkdirSync(SHOTS, { recursive: true });

export async function launch() {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)('playwright')); }
  catch { throw new Error('Playwright is needed for these tests: npm install --no-save playwright && npx playwright install chromium'); }
  return chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required'] });
}

/** Records vibration and every sound source that starts, before the game's own code runs. */
function spy() {
  window.spy = { buzz: [], notes: 0, contexts: 0 };
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (p) => { window.spy.buzz.push(p); return true; } });
  const Real = window.AudioContext;
  window.AudioContext = class extends Real { constructor(...a) { super(...a); window.spy.contexts++; } };
  const start = AudioScheduledSourceNode.prototype.start;
  AudioScheduledSourceNode.prototype.start = function (...a) { window.spy.notes++; return start.apply(this, a); };
}

export class Player {
  static async open(browser, { w = 360, h = 640, touch = true, query = '?test', save = null, url = FILE, offline = true, dpr = 1, draw = false, ...options } = {}) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch, acceptDownloads: true, ...options });
    if (offline) await ctx.setOffline(true);
    const me = new Player();
    me.ctx = ctx;
    me.errors = [];
    me.requests = [];
    const p = me.p = await ctx.newPage();
    p.on('pageerror', (e) => me.errors.push(e.message));
    p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/ReadPixels|GPU stall/.test(m.text())) me.errors.push(m.text()); });
    p.on('request', (r) => { if (!/^(data|blob):/.test(r.url())) me.requests.push(r.url()); });
    await p.addInitScript(spy);
    if (save) await p.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, save);
    me.query = query; me.url = url; me.draw = draw;
    await me.load();
    return me;
  }

  async load(query = this.query) {
    const t = Date.now();
    await this.p.goto(this.url + query);
    if (query.includes('test')) await this.p.waitForFunction(() => window.doCaDan, null, { timeout: 30000 });
    else await this.p.waitForFunction(() => !document.getElementById('splash'), null, { timeout: 30000 });
    this.readyIn = Date.now() - t;
    // Software rendering is slow. Unless a test looks at pixels, everything runs for real except the drawing itself.
    if (!this.draw && query.includes('test')) await this.p.evaluate(() => { const { stage } = window.doCaDan; window.draw = stage.render; stage.render = () => {}; });
    this.cdp = await this.ctx.newCDPSession(this.p);
  }

  /** Read the position from the running game. */
  state() {
    return this.p.evaluate(() => {
      const { game, save, world } = window.doCaDan;
      const s = game.session.state;
      return {
        level: game.level.id, phase: game.phase, grid: [...s.grid], slots: [...s.slots], queue: [...s.queue], topplesLeft: s.topplesLeft,
        status: s.status, loseReason: s.loseReason, moves: game.session.history.length - 1, save: structuredClone(save.data),
        guide: document.getElementById('guide-text').textContent, handOn: document.getElementById('hand').classList.contains('on'), step: game.step,
        preview: world.preview && { ghosts: world.preview.ghosts.map((g) => [g.x, g.z]), decals: world.preview.decals.length },
        alarm: Boolean(world.alarm), panel: document.querySelector('#panels .card, #panels .ticket')?.innerText ?? null,
        guests: document.getElementById('guests').textContent, pips: [...document.querySelectorAll('#pips i')].filter((i) => !i.classList.contains('used')).length,
      };
    });
  }

  log() { return this.p.evaluate(() => window.doCaDan.log.rows()); }
  start(id) { return this.p.evaluate((n) => window.doCaDan.game.start(n), id); }

  /** Page position of the middle of a cell. */
  spot(cell) {
    return this.p.evaluate((c) => {
      const box = document.getElementById('app').getBoundingClientRect();
      const q = window.doCaDan.world.cellOnScreen(c);
      return { x: q.x + box.left, y: q.y + box.top };
    }, cell);
  }
  async spotOf(bike) { return this.spot((await this.state()).grid.indexOf(bike)); }

  async finger(type, at) { await this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at.x, y: at.y }] : [] }); }
  async touch(at, ms = 0) {
    await this.finger('touchStart', at);
    if (ms) await this.p.waitForTimeout(ms);
    await this.finger('touchEnd');
  }
  async tap(bike) { await this.touch(await this.spotOf(bike)); }
  async click(bike) { const at = await this.spotOf(bike); await this.p.mouse.click(at.x, at.y); }

  /** Play animations to their end without drawing them. Checks that nothing hangs. */
  async settle() {
    await this.p.evaluate(() => {
      const { stage, world } = window.doCaDan;
      const draw = stage.render;
      stage.render = () => {};
      let n = 0;
      while (world.time.now < world.time.end && n++ < 3000) world.tick(0.03);
      for (let i = 0; i < 3; i++) world.tick(0.03);
      stage.render = draw;
      if (n >= 3000) throw new Error('an animation never ends');
    });
  }

  /** Every bike must stand exactly in its cell or slot, upright, at rest. */
  async exactlyInPlace() {
    const off = await this.p.evaluate(() => {
      const { game, world } = window.doCaDan;
      const s = game.session.state, bad = [];
      const check = (bike, x, z) => {
        const a = world.actors.get(bike);
        if (!a) return bad.push(`bike ${bike} is not drawn`);
        const b = a.body;
        if (Math.abs(b.x - x) + Math.abs(b.z - z) + Math.abs(b.y) + Math.abs(b.tip) > 1e-6) bad.push(`bike ${bike} stands at ${b.x},${b.z} tip ${b.tip}, wants ${x},${z}`);
        if (!b.shown) bad.push(`bike ${bike} is hidden`);
      };
      s.grid.forEach((v, c) => { if (v >= 0) check(v, world.x(c), world.z(c)); });
      s.slots.forEach((v, i) => { if (v >= 0) check(v, world.slotX[i], world.slotZ); });
      const drawn = [...world.actors.keys()].length, want = [...s.grid, ...s.slots].filter((v) => v >= 0).length;
      if (drawn !== want) bad.push(`${drawn} bikes drawn, ${want} expected`);
      if (world.fans.length !== s.queue.length) bad.push(`${world.fans.length} passengers drawn, ${s.queue.length} expected`);
      return bad;
    });
    assert.deepEqual(off, []);
  }

  press(selector) { return this.p.locator(selector).click({ timeout: 5000 }); }
  async shot(name) {
    await this.p.evaluate(() => new Promise((done) => {
      const { stage } = window.doCaDan;
      if (!window.draw) { done(); return; }
      const mute = stage.render;
      stage.render = window.draw;
      requestAnimationFrame(() => requestAnimationFrame(() => { stage.render = mute; done(); }));
    }));
    await this.p.screenshot({ path: `${SHOTS}${name}.png` });
  }
  clean() { assert.deepEqual(this.errors, []); assert.deepEqual([...new Set(this.requests)].filter((u) => !u.startsWith(this.url)), []); }
  close() { return this.ctx.close(); }
}

/** A line of taps that ends in the given kind of loss, from a level that could still be won. */
export function losingLine(lv, reason, seed = 1) {
  let s = seed;
  const random = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  for (let n = 0; n < 50000; n++) {
    let state = lv.start;
    const line = [], states = [state];
    while (state.status === 'playing') {
      const moves = legalMoves(lv, state);
      const bike = moves[Math.floor(random() * moves.length)];
      state = play(lv, state, bike).state;
      line.push(bike); states.push(state);
    }
    if (state.loseReason !== reason) continue;
    const broken = states.findIndex((x) => !solve(lv, x).winnable);
    if (broken > 1 && broken < states.length - 1) return { line, states, broken };
  }
  throw new Error(`no ${reason} loss found`);
}
