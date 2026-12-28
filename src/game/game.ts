import type { Haptics, Sound } from '../audio/audio.ts';
import { parseLevel } from '../core/level.ts';
import { cellAt, gridlockCells, starsFor } from '../core/rules.ts';
import type { Level, LevelPack } from '../core/types.ts';
import guideLines from '../data/guide.json' with { type: 'json' };
import type { Ui } from '../ui/ui.ts';
import { layoutBands, type Stage } from '../view/stage.ts';
import type { World } from '../view/world.ts';
import type { PlayLog } from './log.ts';
import { Session } from './session.ts';
import { openLevels, type SaveFile } from './storage.ts';

interface GuideLine { text: string; point: 'cell' | 'queue' | 'slots'; gesture: 'tap' | 'hold'; until: 'exit' | 'topple' | 'preview' }
const GUIDE = guideLines as Record<string, GuideLine>;

/** How long a finger rests before it counts as asking for a preview. */
const HOLD_MS = 270;
/** How far a finger may slide and still count as a tap. */
const SLOP = 26;

interface Press { bike: number; x: number; y: number; since: number; timer: number; previewing: boolean }

export interface GameParts { app: HTMLElement; stage: Stage; world: World; ui: Ui; sound: Sound; haptics: Haptics; save: SaveFile; log: PlayLog; pack: LevelPack; serial: string }

/** Glue between fingers, rules, stage and storage. */
export class Game {
  session!: Session;
  private readonly p: GameParts;
  private readonly ids: number[];
  private phase: 'playing' | 'won' | 'lost' = 'playing';
  /** Shows the win or lose card again after another panel covered it. */
  private ending: (() => void) | null = null;
  private startedAt = 0;
  private step = 0;
  private guestsShown = 0;
  private topplesShown = 0;
  private readonly presses = new Map<number, Press>();

  constructor(parts: GameParts) {
    this.p = parts;
    this.ids = parts.pack.levels.map((l) => l.id);
    const view = parts.stage.renderer.domElement;
    view.addEventListener('pointerdown', (e) => this.down(e));
    view.addEventListener('pointermove', (e) => this.move(e));
    view.addEventListener('pointerup', (e) => this.up(e));
    view.addEventListener('pointercancel', (e) => this.cancel(e.pointerId));
    view.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  get level(): Level { return this.session.level; }

  /** Open where the player left off. */
  begin(): void {
    const { save } = this.p;
    const open = openLevels(this.ids, save.data.stars);
    this.start(open.has(save.data.current) ? save.data.current : this.firstUncleared());
  }

  private firstUncleared(): number {
    return this.ids.find((id) => !this.p.save.data.stars[id]) ?? this.ids[this.ids.length - 1]!;
  }

  start(id: number): void {
    const { pack, save, log, ui } = this.p;
    const def = pack.levels.find((l) => l.id === id) ?? pack.levels[0]!;
    this.session = new Session(parseLevel(def, pack.config));
    this.phase = 'playing';
    this.ending = null;
    this.startedAt = performance.now();
    this.step = 0;
    save.data.current = def.id;
    const attempt = (save.data.attempts[def.id] ?? 0) + 1;
    save.data.attempts[def.id] = attempt;
    save.write();
    log.add({ type: 'level_start', level: def.id, attempt });
    ui.closePanel();
    this.dropPresses();
    ui.setLevel(def.id);
    this.relayout();
    this.runGuide();
  }

  /** Fit everything to the current window. Animations in flight snap to their result. */
  relayout(): void {
    const { app, ui, world } = this.p;
    const probe = getComputedStyle(document.getElementById('probe')!);
    const safeTop = parseFloat(probe.paddingTop) || 0, safeBottom = parseFloat(probe.paddingBottom) || 0;
    const bands = layoutBands(app.clientWidth, app.clientHeight, safeTop, safeBottom, this.level.guide.length > 0);
    ui.layout({ top: bands.top, bottom: bands.bottom, 'guide-y': bands.guide.y, 'guide-h': bands.guide.h, 'safe-top': safeTop, 'safe-bottom': safeBottom });
    world.show(this.level, this.session.state, bands);
    this.syncHud();
    if (this.phase === 'lost') this.ending?.();
    this.pointGuide();
  }

  private syncHud(): void {
    const { state } = this.session;
    this.guestsShown = state.queue.length;
    this.topplesShown = state.topplesLeft;
    this.p.ui.setGuests(this.guestsShown);
    this.p.ui.setTopples(this.topplesShown, this.level.rules.maxTopples);
    this.p.ui.clearFloat();
  }

  /** Called by the world when a passenger is on board or a row has landed, so numbers change with the picture. */
  boarded(): void { this.p.ui.setGuests(--this.guestsShown, true); }
  toppled(): void { this.p.ui.setTopples(--this.topplesShown, this.level.rules.maxTopples); }

  /* ---------- Fingers ---------- */

  private down(e: PointerEvent): void {
    if (e.button > 0) return;
    this.p.sound.unlock();
    if (this.phase !== 'playing') return;
    const box = this.p.app.getBoundingClientRect();
    const x = e.clientX - box.left, y = e.clientY - box.top;
    const bike = this.p.world.pick(this.session.state, x, y);
    if (bike < 0) return;
    try { this.p.stage.renderer.domElement.setPointerCapture(e.pointerId); } catch { /* synthetic events have no capture */ }
    this.p.world.press(bike);
    this.p.haptics.buzz(8);
    const press: Press = { bike, x: e.clientX, y: e.clientY, since: e.timeStamp, previewing: false, timer: 0 };
    press.timer = window.setTimeout(() => this.preview(press), HOLD_MS);
    this.presses.set(e.pointerId, press);
  }

  private move(e: PointerEvent): void {
    const press = this.presses.get(e.pointerId);
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) this.cancel(e.pointerId);
  }

  private up(e: PointerEvent): void {
    const press = this.presses.get(e.pointerId);
    if (!press) return;
    this.cancel(e.pointerId);
    // Phones only allow sound to start when the finger lifts.
    this.p.sound.unlock();
    // The clock of the finger decides, not ours: after a stutter the hold timer may beat a quick tap to it.
    if (!press.previewing || e.timeStamp - press.since < HOLD_MS) this.tap(press.bike);
  }

  private cancel(pointer: number): void {
    const press = this.presses.get(pointer);
    if (!press) return;
    clearTimeout(press.timer);
    if (press.previewing) this.p.world.hidePreview();
    this.presses.delete(pointer);
  }

  private dropPresses(): void { for (const id of [...this.presses.keys()]) this.cancel(id); }

  private preview(press: Press): void {
    if (this.phase !== 'playing') return;
    const intent = this.session.inspect(press.bike);
    if (!intent) return;
    press.previewing = true;
    const slot = this.session.state.slots.indexOf(-1);
    this.p.world.showPreview(intent, slot);
    this.p.sound.peek();
    this.p.haptics.buzz(14);
    this.p.log.add({ type: 'preview', level: this.level.id, ...this.at(intent.from), predicted: intent.kind });
    this.advance('preview');
  }

  private at(cell: number): { row: number; col: number } {
    return { row: Math.floor(cell / this.level.cols), col: cell % this.level.cols };
  }

  /** One tap, resolved on the spot against the latest position. The animation catches up in its own time. */
  tap(bike: number): void {
    const { log, world, haptics } = this.p;
    if (this.phase !== 'playing') return;
    let logged = 0;
    const result = this.session.play(bike, this.isGuidedTopple(bike), (winnable) => { if (logged) log.amend(logged, { winnable }); });
    if (!result) return;
    const { intent } = result;
    const level = this.level.id;
    log.add({ type: 'tap', level, ...this.at(intent.from), result: intent.kind });
    if (intent.kind === 'topple') {
      logged = log.add({ type: 'topple', level, bikes: intent.row.length, topplesLeft: result.state.topplesLeft, winnable: this.session.now.winnable });
      haptics.buzz([20, 60, ...intent.row.flatMap(() => [16, 52])].slice(0, -1));
    } else haptics.buzz(intent.kind === 'shake' ? [18, 40, 18] : 12);
    world.enact(result);
    if (intent.kind !== 'shake') this.advance(intent.kind);
    if (result.state.status === 'won') this.win();
    else if (result.state.status === 'lost') this.lose();
    this.pointGuide();
  }

  /* ---------- Endings ---------- */

  private win(): void {
    const { save, log, world, ui, sound, haptics } = this.p;
    this.phase = 'won';
    this.dropPresses();
    const { level, session } = this;
    const topples = session.topplesUsed;
    const stars = starsFor(level.par, topples, session.now.guidedTopples);
    save.data.stars[level.id] = Math.max(stars, save.data.stars[level.id] ?? 0);
    const next = this.ids[this.ids.indexOf(level.id) + 1];
    save.data.current = next ?? this.firstUncleared();
    save.write();
    log.add({ type: 'win', level: level.id, seconds: Math.round((performance.now() - this.startedAt) / 100) / 10, topples, stars });
    ui.setGuide('');
    world.whenSettled(() => {
      if (this.session !== session) return;
      world.cheer();
      sound.win();
      haptics.buzz([30, 60, 30, 60, 80]);
      this.ending = () => ui.win(
        { stars, topples, par: level.par, hasNext: next !== undefined, allDone: this.ids.every((id) => save.data.stars[id]) },
        { next: () => { sound.click(); if (next === undefined) this.openLevels(); else this.start(next); }, again: () => { sound.click(); this.start(level.id); }, star: (i) => sound.star(i) },
      );
      if (!ui.open) this.ending();
    });
  }

  private lose(): void {
    const { log, world, ui, sound, haptics } = this.p;
    this.phase = 'lost';
    this.dropPresses();
    const { session } = this;
    const { state } = session;
    const broken = session.brokenBy();
    const move = session.history[broken]?.move;
    log.add({
      type: 'lose', level: this.level.id, reason: state.loseReason!, bikesLeft: state.parked + state.slots.filter((b) => b >= 0).length,
      brokenBy: move ? { move: broken, row: move.row, col: move.col, kind: move.kind } : null,
    });
    world.whenSettled(() => {
      if (this.session !== session || this.phase !== 'lost') return;
      sound.lose();
      haptics.buzz([60, 50, 120]);
      this.ending = () => this.showLoss();
      if (!ui.open) this.ending();
    });
  }

  /** Highlight what went wrong and bring up the card on the other half of the screen. */
  private showLoss(): void {
    const { ui, world, sound, log, stage } = this.p;
    const { state } = this.session;
    const reason = state.loseReason!;
    const cells = reason === 'gridlock' ? gridlockCells(this.level, state) : [];
    world.raiseAlarm(reason === 'slots' ? 'slots' : cells);
    const { lot } = stage.bands;
    const high = reason === 'gridlock' && world.screenY(cells) > lot.y + lot.h * 0.5;
    ui.setGuide('');
    ui.setHand(null);
    ui.lose(
      { reason, toppled: state.topplesLeft === 0, slots: this.level.rules.slots, pickable: this.level.rules.pickable, canUndo: this.session.brokenBy() > 0, place: high ? 'high' : 'low' },
      {
        retry: () => { sound.click(); this.retry(); },
        undo: () => {
          sound.click();
          const removed = this.session.rewind();
          log.add({ type: 'undo', level: this.level.id, move: removed });
          this.phase = 'playing';
          this.ending = null;
          ui.closePanel();
          world.sync(this.session.state);
          this.syncHud();
          this.pointGuide();
        },
      },
    );
  }

  retry(): void {
    if (this.phase !== 'won') this.p.log.add({ type: 'retry', level: this.level.id, when: this.phase === 'lost' ? 'after_loss' : 'mid_level' });
    this.start(this.level.id);
  }

  /* ---------- Panels ---------- */

  /** Help and level select sit on top of the ending, which comes back when they close. */
  private readonly reopenEnding = (): void => {
    this.p.sound.click();
    this.ending?.();
  };

  openHelp(): void {
    const { log, ui, pack } = this.p;
    this.dropPresses();
    log.add({ type: 'help', level: this.level.id, when: this.phase === 'playing' ? 'playing' : this.phase === 'lost' ? 'after_loss' : 'after_win' });
    ui.help(pack.config, 4, {
      close: this.reopenEnding,
      save: () => this.exportLog(),
      copy: async () => { try { await navigator.clipboard.writeText(log.exportText()); return true; } catch { return this.copyByHand(log.exportText()); } },
    });
  }

  private exportLog(): void {
    const url = URL.createObjectURL(new Blob([this.p.log.exportText()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `do-ca-dan-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  /** Clipboard for pages opened straight from disk, where the modern API may be blocked. */
  private copyByHand(text: string): boolean {
    const box = document.createElement('textarea');
    box.value = text;
    document.body.append(box);
    box.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* reported to the player */ }
    box.remove();
    return ok;
  }

  openLevels(): void {
    const { ui, save, log, sound, serial } = this.p;
    this.dropPresses();
    const open = openLevels(this.ids, save.data.stars);
    ui.ticket(
      this.ids.map((id) => ({ id, stars: save.data.stars[id] ?? 0, open: open.has(id), current: id === this.level.id })),
      serial,
      { close: this.reopenEnding, choose: (id) => { sound.click(); log.add({ type: 'level_select', level: id }); this.start(id); } },
    );
  }

  /* ---------- Guide ---------- */

  private get line(): GuideLine | undefined { const s = this.level.guide[this.step]; return s && GUIDE[s.say]; }
  private guideCell(): number {
    const s = this.level.guide[this.step];
    return s?.row === undefined || s.col === undefined ? -1 : cellAt(this.level, s.row, s.col);
  }

  /** The topple the guide asks for is a present: it does not count against the stars. */
  private isGuidedTopple(bike: number): boolean {
    if (this.session.now.guidedTopples > 0) return false;
    return this.level.guide.slice(this.step).some((s) => GUIDE[s.say]?.until === 'topple' && s.row !== undefined && s.col !== undefined
      && this.session.state.grid[cellAt(this.level, s.row, s.col)] === bike);
  }

  /** Something happened that a guide step may have been waiting for. Doing the next step early is fine too. */
  private advance(what: GuideLine['until']): void {
    const { guide } = this.level;
    if (this.step >= guide.length) return;
    const next = guide[this.step + 1];
    if (this.line?.until === what) this.step++;
    else if (next && GUIDE[next.say]?.until === what) this.step += 2;
    else return;
    this.runGuide();
  }

  private runGuide(): void {
    // Skip steps about a bike that has already gone.
    while (this.line?.point === 'cell' && (this.session.state.grid[this.guideCell()] ?? -1) < 0) this.step++;
    const text = this.line?.text ?? '';
    this.p.ui.setGuide(text);
    if (text) this.p.sound.speak(text);
    this.pointGuide();
  }

  private pointGuide(): void {
    const { ui, world } = this.p;
    const { line } = this;
    if (!line || this.phase !== 'playing') { ui.setHand(null); world.pointTowards(null); return; }
    if (line.point === 'cell') {
      const cell = this.guideCell();
      if ((this.session.state.grid[cell] ?? -1) < 0) { this.runGuide(); return; }
      ui.setHand(world.cellOnScreen(cell), line.gesture === 'hold');
      world.pointTowards(cell);
    } else {
      ui.setHand(line.point === 'queue' ? world.queueOnScreen() : world.slotsOnScreen());
      world.pointTowards(null);
    }
  }
}
