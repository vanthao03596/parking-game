import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { FILE, Player, assert, guide, legalMoves, level, losingLine, play, solve } from './harness.mjs';

const eq = assert.deepEqual;
const ok = assert.ok;
const cleared = (n, extra = {}) => ['docadan:save:khach', JSON.stringify({ current: n + 1, stars: Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, 1])), ...extra })];
const last = (rows, type) => rows.filter((r) => r.type === type).at(-1);

export const scenarios = {
  async 'clean session: file from disk, no network, nothing left over'(browser, note) {
    const g = await Player.open(browser, { query: '' });
    eq(await g.p.evaluate(() => [navigator.onLine, location.protocol, typeof window.doCaDan]), [false, 'file:', 'undefined']);
    eq(await g.p.textContent('#level-no'), '1');
    eq(g.requests, [FILE]);
    const html = readFileSync(new URL(FILE), 'utf8');
    const size = statSync(new URL(FILE)).size;
    ok(size < 5e6);
    eq(html.match(/<(script|link|img|audio|video|iframe)[^>]*(src|href)="(?!data:)[^"]+"/g), null);
    for (const word of ['MIT License', 'SIL OPEN FONT LICENSE', 'three.js']) ok(html.includes(word), word);
    ok(await g.p.evaluate(() => document.fonts.check('800 20px "Baloo 2 Variable"', 'ĐổCảDànặữỹ')));
    note(`${(size / 1e6).toFixed(2)} MB, playable ${g.readyIn} ms after opening (software rendering)`);
    g.clean();
    await g.close();
  },

  async 'static site: same file over http'(browser) {
    const seen = [];
    const server = createServer((req, res) => {
      seen.push(req.url);
      if (req.url.split('?')[0] !== '/') { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(readFileSync(new URL(FILE)));
    });
    await new Promise((r) => server.listen(0, r));
    const g = await Player.open(browser, { url: `http://localhost:${server.address().port}/`, offline: false, query: '?player=7' });
    eq(await g.p.textContent('#level-no'), '1');
    eq(seen, ['/?player=7']);
    g.clean();
    await g.close();
    server.close();
  },

  async 'level 1: guide, touch, matching, win, next level after reload'(browser) {
    const g = await Player.open(browser);
    let s = await g.state();
    eq([s.level, s.guide, s.handOn, s.guests, s.pips], [1, guide.tap.text, true, '8', 3]);
    // The hand points at the bike the attendant means.
    const [hand, bike] = [await g.p.locator('#hand').boundingBox(), await g.spot(5)];
    ok(Math.abs(hand.x + 19 - bike.x) < 12 && Math.abs(hand.y + 4 - bike.y) < 16, 'hand is off');
    const bands = await g.p.evaluate(() => JSON.stringify(window.doCaDan.stage.bands));
    const texts = [];
    const lv = level(1);
    for (const b of [s.grid[5], ...solve(lv, play(lv, lv.start, s.grid[5]).state).line]) {
      await g.tap(b);
      s = await g.state();
      texts.push(s.guide);
    }
    eq(texts.slice(0, 3), [guide.match.text, guide.slots.text, '']);
    eq(await g.p.evaluate(() => JSON.stringify(window.doCaDan.stage.bands)), bands, 'the lot jumped when the guide ended');
    eq([s.status, s.save.stars[1], s.save.current], ['won', 3, 2]);
    await g.settle();
    s = await g.state();
    eq([s.guests, s.panel.includes('Đỉnh của chóp!')], ['0', true]);
    await g.shot('win');
    const rows = await g.log();
    eq(rows.filter((r) => r.type === 'tap').map((r) => r.result), Array(8).fill('exit'));
    const { time, session, player, seconds, ...win } = last(rows, 'win');
    ok(time && session && seconds > 0);
    eq([player, win.level, win.topples, win.stars], ['khach', 1, 0, 3]);
    await g.load();
    eq((await g.state()).level, 2);
    g.clean();
    await g.close();
  },

  async 'level 2: hold previews without moving, tap topples three bikes, guided topple is free'(browser, note) {
    const g = await Player.open(browser, { save: cleared(1) });
    const lv = level(2);
    const bike = lv.start.grid[11];
    let s = await g.state();
    eq([s.level, s.guide], [2, guide.hold.text]);
    await g.finger('touchStart', await g.spot(11));
    await g.p.waitForFunction(() => window.doCaDan.world.preview, null, { timeout: 5000 });
    s = await g.state();
    eq([s.preview.ghosts.length, s.guide], [3, guide.topple.text]);
    const promised = s.preview.ghosts;
    await g.shot('preview');
    await g.finger('touchEnd');
    await g.p.waitForTimeout(150);
    s = await g.state();
    eq([s.preview, s.moves, s.grid], [null, 0, [...lv.start.grid]]);
    const { predicted, row, col } = last(await g.log(), 'preview');
    eq([predicted, row, col], ['topple', 1, 5]);

    // Watch the topple on its own clock, in fine steps.
    const beats = await g.p.evaluate(({ bike }) => {
      const { game, world, stage } = window.doCaDan;
      const heard = [], real = world.hooks.sound, draw = stage.render;
      world.hooks.sound = (name, step) => heard.push([name, step ?? 0, world.time.now]);
      stage.render = () => {};
      const t0 = world.time.now;
      game.tap(bike);
      const end = world.time.end;
      while (world.time.now < end + 0.1) world.tick(1 / 480);
      world.hooks.sound = real; stage.render = draw;
      return { heard: heard.map(([n, i, t]) => [n, i, t - t0]), length: end - t0 };
    }, { bike });
    const falls = beats.heard.filter(([n]) => n === 'fall').slice(0, 3);
    eq(falls.map(([, i]) => i), [0, 1, 2]);
    for (let i = 1; i < 3; i++) { const gap = (falls[i][2] - falls[i - 1][2]) * 1000; ok(gap > 57 && gap < 83, `falls ${gap} ms apart`); }
    ok(beats.length < 1.2);
    note(`3 bikes fall ${falls.slice(1).map((f, i) => Math.round((f[2] - falls[i][2]) * 1000)).join(' and ')} ms apart, all over after ${beats.length.toFixed(2)} s`);
    await g.exactlyInPlace();
    s = await g.state();
    const want = play(lv, lv.start, bike);
    eq(s.grid, [...want.state.grid]);
    eq([s.topplesLeft, s.pips, s.guide], [2, 2, '']);
    // The bikes ended up where the ghosts were.
    const real = await g.p.evaluate((row) => row.map((b) => { const q = window.doCaDan.world.actors.get(b).body; return [q.x, q.z]; }), [...want.intent.row]);
    eq(real, promised);
    const t = last(await g.log(), 'topple');
    await g.p.waitForTimeout(100);
    eq([t.bikes, t.topplesLeft], [3, 2]);
    eq(last(await g.log(), 'topple').winnable, true);

    // One more topple than par would cost a star, were the first one not a present.
    let state = want.state;
    const extra = legalMoves(lv, state).find((b) => { const r = play(lv, state, b); return r.intent.kind === 'topple' && solve(lv, r.state).minTopples === 0; });
    const line = extra === undefined ? solve(lv, state).line : [extra, ...solve(lv, play(lv, state, extra).state).line];
    for (const b of line) await g.tap(b);
    s = await g.state();
    eq([s.status, s.save.stars[2]], ['won', 3]);
    note(`won with ${3 - s.topplesLeft} topple(s), 3 stars`);
    g.clean();
    await g.close();
  },

  async 'preview equals result for every bike of six levels, with a mouse'(browser, note) {
    const g = await Player.open(browser, { touch: false, w: 390, h: 844, save: cleared(49) });
    let count = 0;
    for (const id of [3, 9, 20, 31, 42, 50]) {
      const wrong = await g.p.evaluate((id) => {
        const { game, world, stage } = window.doCaDan;
        const draw = stage.render; stage.render = () => {};
        const bad = [];
        let n = 0;
        game.start(id);
        const bikes = [...game.session.state.grid].filter((b) => b >= 0);
        for (const b of bikes) {
          game.start(id);
          const intent = game.session.inspect(b);
          world.showPreview(intent, game.session.state.slots.indexOf(-1));
          const ghosts = world.preview.ghosts.map((q) => [q.x, q.z, q.heading]);
          world.hidePreview();
          const before = game.session.state;
          game.tap(b);
          const after = game.session.state;
          // Freeze before a passenger takes the bike away: compare with what the rules say is standing there.
          if (intent.kind === 'topple') {
            while (world.time.now < world.time.end) world.tick(0.03);
            intent.row.forEach((x, i) => { const q = world.actors.get(x).body; if (q.x !== ghosts[i][0] || q.z !== ghosts[i][1] || q.heading !== ghosts[i][2]) bad.push([id, b]); });
          } else if (intent.kind === 'exit') {
            if (ghosts.length !== 1 || ghosts[0][0] !== world.slotX[0] || after.grid.includes(b)) bad.push([id, b]);
          } else if (ghosts.length || after !== before) bad.push([id, b]);
          n++;
        }
        stage.render = draw;
        return { bad, n };
      }, id);
      eq(wrong.bad, []);
      count += wrong.n;
    }
    // And the real gesture: press, wait, release, with a mouse.
    await g.start(3);
    const s = await g.state();
    const at = await g.spotOf(s.grid.find((b) => b >= 0));
    await g.p.mouse.move(at.x, at.y);
    await g.p.mouse.down();
    await g.p.waitForFunction(() => window.doCaDan.world.preview, null, { timeout: 5000 });
    await g.p.mouse.up();
    eq([(await g.state()).moves, (await g.state()).preview], [0, null]);
    // Sliding away cancels, and the right button does nothing.
    const exit = level(3).start.grid.find((b) => b >= 0 && play(level(3), level(3).start, b).intent.kind === 'exit');
    const e = await g.spotOf(exit);
    await g.p.mouse.move(e.x, e.y); await g.p.mouse.down(); await g.p.mouse.move(e.x + 80, e.y + 40); await g.p.mouse.up();
    await g.p.mouse.click(e.x, e.y, { button: 'right' });
    eq((await g.state()).moves, 0);
    await g.click(exit);
    eq((await g.state()).moves, 1);
    note(`${count} bikes compared`);
    g.clean();
    await g.close();
  },

  async 'quick taps during animations: every tap counts, bikes end exactly in place'(browser, note) {
    const g = await Player.open(browser, { save: cleared(49) });
    for (const id of [2, 20, 50]) {
      await g.start(id);
      const lv = level(id);
      const { line } = solve(lv);
      // All taps within a few milliseconds, far faster than the first bike can leave.
      const cells = [];
      let s = lv.start;
      for (const b of line) { cells.push(s.grid.indexOf(b)); s = play(lv, s, b).state; }
      const spots = [];
      for (const c of cells) spots.push(await g.spot(c));
      const t = Date.now();
      for (const q of spots.slice(0, -1)) { await g.finger('touchStart', q); await g.finger('touchEnd'); }
      const spent = Date.now() - t;
      const now = await g.state();
      eq(now.moves, line.length - 1, `level ${id}: a tap was lost`);
      eq(await g.p.evaluate(() => window.doCaDan.world.time.now < window.doCaDan.world.time.end), true);
      await g.settle();
      await g.exactlyInPlace();
      await g.touch(spots.at(-1));
      await g.settle();
      eq([(await g.state()).status, (await g.state()).guests], ['won', '0']);
      note(`level ${id}: ${line.length - 1} taps in ${spent} ms`);
    }
    // A stutter lets the hold timer go off although the finger was up long before: still a tap.
    await g.start(20);
    const bike = solve(level(20)).line[0];
    await g.p.evaluate(async (at) => {
      const view = window.doCaDan.stage.renderer.domElement;
      const event = (type) => new PointerEvent(type, { clientX: at.x, clientY: at.y, pointerId: 9, bubbles: true });
      const down = event('pointerdown'), up = event('pointerup');
      view.dispatchEvent(down);
      await new Promise((r) => setTimeout(r, 400));
      view.dispatchEvent(up);
    }, await g.spotOf(bike));
    eq([(await g.state()).moves, (await g.state()).preview], [1, null]);
    g.clean();
    await g.close();
  },

  async 'random play on many levels: picture and rules never drift apart'(browser, note) {
    const g = await Player.open(browser, { save: cleared(49) });
    const n = await g.p.evaluate(async () => {
      const { game, world, stage } = window.doCaDan;
      const draw = stage.render; stage.render = () => {};
      let seed = 5, taps = 0;
      const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
      for (let round = 0; round < 60; round++) {
        game.start(3 + (round * 7) % 48);
        while (game.phase === 'playing') {
          const bikes = [...game.session.state.grid].filter((b) => b >= 0);
          game.tap(bikes[Math.floor(random() * bikes.length)]);
          taps++;
          for (let k = Math.floor(random() * 14); k > 0; k--) world.tick(0.033);
          if (random() < 0.2 || game.phase !== 'playing') {
            for (let k = 0; world.time.now < world.time.end; k++) { if (k > 3000) throw new Error('an animation never ends'); world.tick(0.033); }
            const s = game.session.state;
            s.grid.forEach((v, c) => { if (v < 0) return; const b = world.actors.get(v).body; if (Math.abs(b.x - world.x(c)) + Math.abs(b.z - world.z(c)) + Math.abs(b.tip) > 1e-6) throw new Error(`level ${game.level.id}: bike ${v} is off`); });
            s.slots.forEach((v, i) => { if (v >= 0 && Math.abs(world.actors.get(v).body.x - world.slotX[i]) > 1e-6) throw new Error('slot is off'); });
            if (world.fans.length !== s.queue.length) throw new Error('passengers are off');
            if (document.getElementById('guests').textContent !== String(s.queue.length)) throw new Error('counter is off');
            if (world.bikes.puppets.length !== world.actors.size) throw new Error(`${world.bikes.puppets.length} bikes drawn for ${world.actors.size}`);
          }
        }
      }
      stage.render = draw;
      return taps;
    });
    note(`${n} taps over 60 games`);
    g.clean();
    await g.close();
  },

  async 'slots full: reason, highlight, undo to a winnable position, retry'(browser, note) { await lossScenario(browser, 'slots', 20, note); },
  async 'gridlock: reason, highlight, undo to a winnable position, retry'(browser, note) { await lossScenario(browser, 'gridlock', 24, note); },

  async 'blocked bikes shake, and the counter flashes when topples run out'(browser) {
    const g = await Player.open(browser, { save: cleared(49) });
    // Find a bike that is refused for each kind of reason, somewhere in the levels.
    for (const type of ['edge', 'obstacle', 'bike']) {
      const found = await g.p.evaluate((type) => {
        const { game } = window.doCaDan;
        for (let id = 3; id <= 50; id++) {
          game.start(id);
          for (const b of game.session.state.grid) { const i = b >= 0 && game.session.inspect(b); if (i?.kind === 'shake' && i.blocker.type === type) return { id, b, cell: i.blocker.cell }; }
        }
        return null;
      }, type);
      ok(found, type);
      const before = await g.state();
      const red = await g.p.evaluate(({ b }) => {
        const { game, world } = window.doCaDan;
        const n = world.over.items.size;
        game.tap(b);
        world.tick(0.1);
        return { marks: world.over.items.size - n, flash: Math.max(0, ...[...world.actors.values()].map((a) => a.body.flash), ...[...world.wallProps.values()].map((w) => w.flash)) };
      }, found);
      ok(red.marks >= 1, 'no red mark');
      if (type !== 'edge') ok(red.flash > 0.1, 'the blocker does not flash');
      await g.settle();
      await g.exactlyInPlace();
      const after = await g.state();
      eq([after.moves, after.grid, after.topplesLeft], [0, before.grid, 3]);
      eq(last(await g.log(), 'tap').result, 'shake');
    }
    // Use up all topples, then ask for one more.
    const lv = level(50);
    const search = (s, line) => {
      if (s.status !== 'playing') return null;
      if (s.topplesLeft === 0) { const b = [...s.grid].find((x) => x >= 0 && play(lv, s, x).intent.why === 'topples'); return b === undefined ? null : { line, b }; }
      for (const b of legalMoves(lv, s)) { const r = play(lv, s, b); if (r.intent.kind === 'topple') { const f = search(r.state, [...line, b]); if (f) return f; } }
      return null;
    };
    const { line, b } = search(lv.start, []);
    await g.start(50);
    for (const x of line) await g.tap(x);
    await g.settle();
    eq([(await g.state()).topplesLeft, (await g.state()).pips], [0, 0]);
    eq(await g.p.locator('#topples-plate.alert').count(), 0);
    await g.tap(b);
    await g.settle();
    eq(await g.p.locator('#topples-plate.alert').count(), 1);
    eq((await g.state()).moves, 3);
    g.clean();
    await g.close();
  },

  async 'stars: one and two topples over par, best result is kept'(browser) {
    const g = await Player.open(browser, { save: cleared(2) });
    const lv = level(3); // par 1
    const lineWith = (n) => {
      const walk = (s, used, line, seen) => {
        if (s.status === 'won') return used === n ? line : null;
        if (s.status === 'lost' || used > n) return null;
        const key = `${s.grid}/${used}`;
        if (seen.has(key)) return null;
        seen.add(key);
        for (const b of legalMoves(lv, s)) { const r = play(lv, s, b); const f = walk(r.state, used + (r.intent.kind === 'topple' ? 1 : 0), [...line, b], seen); if (f) return f; }
        return null;
      };
      return walk(lv.start, 0, [], new Set());
    };
    for (const [topples, stars, best] of [[3, 1, 1], [2, 2, 2], [1, 3, 3], [2, 2, 3]]) {
      await g.start(3);
      for (const b of lineWith(topples)) await g.tap(b);
      await g.settle();
      const s = await g.state();
      eq([s.status, s.save.stars[3], last(await g.log(), 'win').stars, last(await g.log(), 'win').topples], ['won', best, stars, topples]);
      eq(await g.p.locator('.stars i.lit').count(), stars);
    }
    await g.press('[data-do="next"]');
    eq((await g.state()).level, 4);
    g.clean();
    await g.close();
  },

  async 'sound and vibration: unlocked by the first touch, separate toggles, remembered'(browser) {
    const g = await Player.open(browser, { save: cleared(5) });
    const spy = () => g.p.evaluate(() => ({ ...window.spy, buzz: window.spy.buzz.length }));
    eq(await spy(), { buzz: 0, notes: 0, contexts: 0 });
    const lv = level(6);
    const exits = [];
    let s = lv.start;
    for (const b of solve(lv).line) { exits.push(b); s = play(lv, s, b).state; }
    await g.tap(exits[0]);
    await g.p.waitForFunction(() => window.doCaDan.sound.running && window.spy.notes > 0, null, { timeout: 5000 });
    let a = await spy();
    ok(a.contexts === 1 && a.buzz > 0, JSON.stringify(a));
    await g.press('#b-sound');
    eq(await g.p.getAttribute('#b-sound', 'aria-pressed'), 'false');
    await g.settle();
    a = await spy();
    await g.tap(exits[1]);
    await g.settle();
    let b = await spy();
    eq(b.notes, a.notes, 'made a sound while muted');
    ok(b.buzz > a.buzz, 'muting the sound also muted the vibration');
    await g.press('#b-vibration');
    a = await spy();
    await g.press('#b-sound');
    await g.tap(exits[2]);
    await g.settle();
    b = await spy();
    eq(b.buzz, a.buzz, 'buzzed while switched off');
    ok(b.notes > a.notes, 'no sound after switching it back on');
    await g.press('#b-sound');
    await g.load();
    eq(await g.p.evaluate(() => ['b-sound', 'b-vibration'].map((i) => document.getElementById(i).getAttribute('aria-pressed'))), ['false', 'false']);
    await g.tap(exits[0]);
    await g.settle();
    a = await spy();
    eq([a.notes, a.buzz], [0, 0]);
    g.clean();
    await g.close();
  },

  async 'progress per tester, level select, replay, help, log export'(browser, note) {
    const g = await Player.open(browser, { query: '?test&player=7' });
    const win = async (id) => { for (const b of solve(level(id)).line) await g.tap(b); await g.settle(); };
    await win(1);
    await g.press('[data-do="next"]');
    await win(2);
    await g.load();
    eq((await g.state()).level, 3);
    await g.press('#b-levels');
    eq(await g.p.locator('.stub:not([disabled])').count(), 5);
    eq(await g.p.locator('.stub').count(), 50);
    ok((await g.state()).panel.includes('VÉ GIỮ XE'));
    eq(await g.p.locator('.stub[data-level="1"] i.lit').count(), 3);
    await g.shot('ticket');
    await g.press('.stub[data-level="1"]');
    eq([(await g.state()).level, last(await g.log(), 'level_select').level, last(await g.log(), 'level_start').attempt], [1, 1, 2]);
    await g.press('#b-levels');
    await g.press('.stub[data-level="5"]');
    eq((await g.state()).level, 5);
    // Another tester starts from scratch; the first one is untouched.
    await g.load('?test&player=8');
    eq([(await g.state()).level, (await g.state()).save.stars], [1, {}]);
    await g.load('?test&player=7');
    eq([(await g.state()).level, (await g.state()).save.stars], [5, { 1: 3, 2: 3 }]);
    // Help during play, after a loss and after a win; the card comes back when help closes.
    await g.press('#b-help');
    ok((await g.state()).panel.includes('Cách chơi'));
    await g.shot('help');
    const [download] = await Promise.all([g.p.waitForEvent('download'), g.press('[data-do="save"]')]);
    const data = JSON.parse(readFileSync(await download.path(), 'utf8'));
    ok(data.events.length > 10 && data.events.every((e) => e.time && e.session && e.player && e.type));
    eq(new Set(data.events.map((e) => e.player)), new Set(['7', '8']));
    ok(new Set(data.events.map((e) => e.session)).size >= 4);
    note(`${download.suggestedFilename()}: ${data.events.length} events`);
    await g.press('.close');
    const lost = losingLine(level(5), 'slots');
    for (const b of lost.line) await g.tap(b);
    await g.settle();
    await g.press('#b-help');
    await g.press('.close');
    ok((await g.state()).panel.includes('Hết chỗ chờ'));
    await g.press('[data-do="retry"]');
    await win(5);
    await g.press('#b-help');
    await g.press('.close');
    ok((await g.state()).panel.includes('Màn sau'));
    const rows = await g.log();
    eq(rows.filter((r) => r.type === 'help').map((r) => r.when), ['playing', 'after_loss', 'after_win']);
    await g.start(5);
    await g.press('#b-retry');
    eq(last(await g.log(), 'retry').when, 'mid_level');
    g.clean();
    await g.close();
  },

  async 'screens: lot in frame, 44-point targets, six passengers, nothing overlaps'(browser, note) {
    const g = await Player.open(browser, { touch: false, save: cleared(49) });
    for (const [w, h] of [[360, 640], [360, 800], [320, 568], [393, 852], [430, 932], [820, 1180], [1280, 800]]) {
      await g.p.setViewportSize({ width: w, height: h });
      await g.p.waitForFunction((h) => window.doCaDan.stage.bands.h === h, h);
      let shares = [], pitch = Infinity;
      for (const id of [1, 3, 20, 50]) {
        await g.start(id);
        const r = await g.p.evaluate(() => {
          const { game, world, stage } = window.doCaDan;
          const { bands } = stage;
          const bad = [];
          const { rows, cols } = game.level;
          const at = (c) => world.cellOnScreen(c);
          const state = game.session.state;
          let pitch = Infinity;
          state.grid.forEach((v, c) => {
            const q = at(c);
            if (q.x - 22 < -1 || q.x + 22 > bands.w + 1 || q.y - 22 < bands.lot.y - 1 || q.y + 22 > bands.lot.y + bands.lot.h + 1) bad.push(`cell ${c} at ${q.x.toFixed(0)},${q.y.toFixed(0)} is out of its strip`);
            if ((c + 1) % cols) pitch = Math.min(pitch, at(c + 1).x - q.x);
            if (c + cols < rows * cols) pitch = Math.min(pitch, at(c + cols).y - q.y);
            if (v < 0) return;
            // 44 × 44 points around each bike belong to that bike alone, on every screen from 360 points up.
            for (const dx of [-21.9, 0, 21.9]) for (const dy of [-21.9, 0, 21.9]) if (bands.w >= 360 && world.pick(state, q.x + dx, q.y + dy) !== v) bad.push(`bike ${v} misses ${dx},${dy}`);
          });
          const seen = world.fans.filter((f) => { const p = stage.toScreen(f.tx, 0, f.tz); return p.x < bands.w - 8; }).length;
          if (seen < 6) bad.push(`${seen} passengers in view`);
          const boxes = [...document.querySelectorAll('#bar button')].map((b) => b.getBoundingClientRect());
          for (const b of boxes) if (b.width < 44 || b.height < 44) bad.push(`button ${b.width}×${b.height}`);
          const view = document.getElementById('app').getBoundingClientRect();
          if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) bad.push('the page scrolls');
          for (const b of [...document.querySelectorAll('.plate')].map((e) => e.getBoundingClientRect())) if (b.left < view.left || b.right > view.right || b.bottom > view.top + bands.top + 4) bad.push('a plate is out of place');
          const guide = document.getElementById('guide-text');
          if (guide.textContent) { const lines = Math.round(guide.getClientRects()[0].height / parseFloat(getComputedStyle(guide).lineHeight)); if (lines > 2) bad.push(`guide takes ${lines} lines`); }
          return { bad, share: bands.lot.h / bands.h, pitch };
        });
        eq(r.bad, [], `${w}×${h}, level ${id}`);
        shares.push(Math.round(r.share * 100));
        pitch = Math.min(pitch, r.pitch);
      }
      note(`${w}×${h}: lot ${Math.min(...shares)}–${Math.max(...shares)}% of the height, tightest cell ${pitch.toFixed(1)} pt`);
    }
    g.clean();
    await g.close();
  },

  async 'instant feedback, reduced motion, rotation in the middle of a move'(browser, note) {
    const g = await Player.open(browser, { save: cleared(49), reducedMotion: 'reduce' });
    await g.start(50);
    // Something changes on screen in the very frame after the finger lands.
    const answer = await g.p.evaluate(() => new Promise((done) => {
      const { world, stage, game } = window.doCaDan;
      const view = stage.renderer.domElement, cell = game.session.state.grid.findIndex((v) => v >= 0), q = world.cellOnScreen(cell);
      const before = world.over.items.size, t = performance.now();
      view.dispatchEvent(new PointerEvent('pointerdown', { clientX: q.x, clientY: q.y, pointerId: 5, bubbles: true }));
      const work = performance.now() - t, marks = world.over.items.size - before;
      view.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 5, bubbles: true }));
      requestAnimationFrame(() => done({ work, marks, shown: performance.now() - t }));
    }));
    eq(answer.marks, 1);
    ok(answer.shown < 100, `${answer.shown} ms`);
    note(`touch answered after ${answer.work.toFixed(1)} ms of work, on the next frame ${answer.shown.toFixed(0)} ms after it`);
    // Reduced motion: no camera nudge even for a long row.
    const moved = await g.p.evaluate(() => {
      const { stage } = window.doCaDan;
      stage.nudge(10, 1, 0, 0.14);
      return stage.nudgeAt;
    });
    eq(moved, -1);
    const lv = level(50);
    await g.tap(solve(lv).line[0]);
    await g.p.setViewportSize({ width: 412, height: 732 });
    await g.p.waitForFunction(() => window.doCaDan.stage.bands.w === 412);
    await g.exactlyInPlace();
    eq((await g.state()).moves, 1);
    // Turning the phone while the last bike rides off must not swallow the win or the loss card.
    for (const [id, line, words] of [[20, solve(level(20)).line, 'Màn sau'], [20, losingLine(level(20), 'slots').line, 'Hết chỗ chờ']]) {
      await g.start(id);
      for (const b of line) await g.tap(b);
      const { width } = g.p.viewportSize();
      await g.p.setViewportSize({ width: width - 10, height: 700 });
      await g.p.waitForFunction((w) => window.doCaDan.stage.bands.w === w, width - 10);
      await g.settle();
      ok((await g.state()).panel?.includes(words), `no card after a resize: ${words}`);
      await g.exactlyInPlace();
    }
    g.clean();
    await g.close();
  },

  async 'convoy, and at least three different gags'(browser, note) {
    const g = await Player.open(browser, { save: cleared(49) });
    const seen = await g.p.evaluate(() => {
      const { game, world, stage } = window.doCaDan;
      const draw = stage.render; stage.render = () => {};
      const shouts = new Set(), gags = new Set(), convoys = [];
      const { shout, convoy } = world.hooks;
      world.hooks.shout = (t) => shouts.add(t);
      world.hooks.convoy = (c) => convoys.push(c);
      for (let n = 0; n < 24; n++) {
        game.start(2);
        game.tap(game.session.state.grid[11]);
        for (let k = 0; k < 110; k++) world.tick(0.033);
        gags.add(world.lastGag);
      }
      // Level 1 has three B in a row at the end of its queue order B A B A A B A B; count streaks as they leave.
      game.start(1);
      world.streak = [1, 1];
      game.tap(game.session.state.grid[5]);
      for (let k = 0; k < 120; k++) world.tick(0.033);
      world.hooks.shout = shout; world.hooks.convoy = convoy; stage.render = draw;
      return { shouts: [...shouts], gags: gags.size, convoys, leftovers: world.bikes.puppets.length - world.actors.size };
    });
    ok(seen.gags >= 3, `${seen.gags} gags`);
    eq([seen.convoys, seen.leftovers], [[1], 0]);
    note(`${seen.gags} gags; lines heard: ${seen.shouts.join(' · ')}`);
    g.clean();
    await g.close();
  },
};

async function lossScenario(browser, reason, id, note) {
  const g = await Player.open(browser, { save: cleared(49) });
  const lv = level(id);
  const { line, states, broken } = losingLine(lv, reason);
  await g.start(id);
  for (const b of line) await g.tap(b);
  let s = await g.state();
  eq([s.status, s.loseReason, s.phase], ['lost', reason, 'lost']);
  ok(!/không gỡ|hết cách/i.test(s.guide), 'gave the loss away during play');
  await g.settle();
  s = await g.state();
  eq(s.alarm, true);
  ok(s.panel.includes(reason === 'slots' ? '3 ô chờ đã đầy mà không xe nào hợp màu 2 khách đầu hàng.' : 'Không xe nào ra được nữa'), s.panel);
  await g.p.waitForTimeout(500);
  await g.shot(`lose-${reason}`);
  // The card must not cover what it talks about.
  const covered = await g.p.evaluate(() => {
    const { world, stage } = window.doCaDan;
    const card = document.querySelector('.card').getBoundingClientRect();
    return world.alarm.decals.filter((d) => { const q = stage.toScreen(d.x, 0, d.z); return q.y > card.top && q.y < card.bottom && q.x > card.left && q.x < card.right; }).length;
  });
  eq(covered, 0, 'the card covers the highlighted spot');
  const row = last(await g.log(), 'lose');
  const breaking = states[broken - 1].grid.indexOf(line[broken - 1]);
  eq([row.reason, row.bikesLeft, row.brokenBy.move, row.brokenBy.row, row.brokenBy.col], [reason, states.at(-1).queue.length, broken, Math.floor(breaking / lv.cols), breaking % lv.cols]);

  await g.press('[data-do="undo"]');
  s = await g.state();
  eq([s.grid, s.slots, s.queue, s.topplesLeft], [[...states[broken - 1].grid], [...states[broken - 1].slots], [...states[broken - 1].queue], states[broken - 1].topplesLeft]);
  eq([s.phase, s.panel, s.alarm, s.guests, s.pips], ['playing', null, false, String(s.queue.length), s.topplesLeft]);
  eq(last(await g.log(), 'undo').move, broken);
  await g.exactlyInPlace();
  const after = solve(lv, states[broken - 1]);
  ok(after.winnable);
  // Lose again, then retry.
  for (const b of line.slice(broken - 1)) await g.tap(b);
  await g.settle();
  const ms = await g.p.evaluate(() => { const t = performance.now(); document.querySelector('[data-do="retry"]').click(); return performance.now() - t; });
  s = await g.state();
  eq([s.phase, s.moves, s.grid, s.panel], ['playing', 0, [...lv.start.grid], null]);
  eq(last(await g.log(), 'retry').when, 'after_loss');
  eq(last(await g.log(), 'level_start').attempt, 2);
  // From the start again it can be won.
  for (const b of solve(lv).line) await g.tap(b);
  eq((await g.state()).status, 'won');
  note(`level ${id}: lost after ${line.length} moves, went back to before move ${broken}; retry took ${ms.toFixed(0)} ms`);
  g.clean();
  await g.close();
}
