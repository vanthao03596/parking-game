import * as THREE from 'three';
import { colOf, rowOf } from '../core/rules.ts';
import { DCOL, DROW, EMPTY, WALL, type Intent, type Level, type MoveResult, type Pickup, type State } from '../core/types.ts';
import { Route, Timeline, clamp01, hump, lerp, outBack, sine, smooth, unsine } from './anim.ts';
import { SEAT, bikeRig, buildBike } from './bike.ts';
import { Decal, DecalLayer } from './decals.ts';
import { paint, paintColor } from './palette.ts';
import { FACE, POSE, buildPerson, personRig } from './person.ts';
import { buildCart, buildDog, buildPuff, buildTree } from './props.ts';
import { reducedMotion, type Bands, type Stage } from './stage.ts';
import { Street } from './street.ts';
import { DECAL, decalTexture, facesTexture, marksTexture } from './textures.ts';
import { Crowd, toyMaterial, type Puppet } from './toy.ts';

export type Sfx = 'engine' | 'ride' | 'horn' | 'ram' | 'fall' | 'land' | 'hop' | 'pickup' | 'convoy' | 'park';

/** What the world tells the rest of the game about. */
export interface WorldHooks {
  sound(name: Sfx, step?: number): void;
  /** A figure says something. Coordinates are CSS pixels. */
  shout(text: string, x: number, y: number): void;
  /** A passenger got on: the counter may go down now. */
  boarded(): void;
  /** A topple visibly landed: the counter may go down now. */
  toppled(): void;
  noTopplesLeft(): void;
  convoy(color: number): void;
}

const BIKE = 0.95;
const HALF_TURN = Math.PI / 2;
const headingOf = (dir: number): number => -dir * HALF_TURN;

interface Actor {
  bike: number;
  body: Puppet;
  shadow: Decal;
  beam: Decal;
  /** Animations that involve this bike must not start before this time. */
  busyUntil: number;
}

interface Fan {
  passenger: number;
  body: Puppet;
  shadow: Decal;
  /** Where it should stand; it walks there by itself. */
  tx: number; tz: number; ts: number; tdim: number;
  /** Set while an animation owns the figure. */
  held: boolean;
  phase: number;
  spot: number;
}

const SHIRTS = [0xfff3e0, 0xffb59a, 0x9ed8c8, 0xd9c2f0, 0xffe08a, 0xa9cdf0, 0xf5a9b8];
const TROUSERS = [0x4a5a8a, 0x6b5344, 0x55606b, 0x7a4a5a];
const SHOUTS = {
  owner: ['Ối, xe tui!', 'Trời đất ơi!', 'Xe mới mua mà!', 'Ai làm vậy?!'],
  faint: ['Xỉu ngang…', 'Đỡ tui với!'],
  jump: ['Đền đi nha!', 'Nhẹ tay thôi!'],
  laugh: ['Ha ha ha!', 'Đổ cả dàn!', 'Coi kìa, coi kìa!'],
};

export class World {
  readonly time = new Timeline();
  private readonly stage: Stage;
  private readonly hooks: WorldHooks;
  private readonly street: Street;
  private readonly bikes: Crowd;
  private readonly ghosts: Crowd;
  private readonly riders: Crowd;
  private readonly attendant: Crowd;
  private readonly owners: Crowd[];
  private readonly obstacles: Crowd[];
  private readonly puffs: Crowd;
  private readonly under: DecalLayer;
  private readonly over: DecalLayer;

  private level!: Level;
  private actors = new Map<number, Actor>();
  private fans: Fan[] = [];
  private leaving = new Set<Fan>();
  private cellFree: number[] = [];
  private slotFree: number[] = [];
  private slotX: number[] = [];
  private slotZ = 0;
  private laneZ = 0;
  private slotMarks: { dashes: Decal; fill: Decal }[] = [];
  private slotsTaken = 0;
  private queueFree = 0;
  private streak: number[] = [];
  private wallProps = new Map<number, Puppet>();
  private preview: { decals: Decal[]; ghosts: Puppet[]; hidden: Actor[]; flashed: Puppet[] } | null = null;
  private alarm: { decals: Decal[]; puppets: Puppet[] } | null = null;
  private boss!: Puppet;
  private bossHome = { x: 0, z: 0, s: 1 };
  private owner!: Puppet;
  private ownerHome = { x: 0, z: 0, s: 1 };
  private fanHome = { x: 0, z: 0, s: 1 };
  private bystander!: Puppet;
  private lastGag = -1;
  private gagUntil = 0;
  private pointAt: { x: number; z: number } | null = null;
  /** Callbacks that still have to run even if the animations before them are cut short. */
  private readonly waiting = new Set<() => void>();
  private clock = 0;

  constructor(stage: Stage, hooks: WorldHooks) {
    this.stage = stage;
    this.hooks = hooks;
    const { scene } = stage;
    const marks = marksTexture(), faces = facesTexture(), sheet = decalTexture();
    this.street = new Street(scene);
    this.under = new DecalLayer(sheet, 96, 1, 0.012);
    this.over = new DecalLayer(sheet, 64, 2, 0.02);

    const bike = buildBike();
    this.bikes = new Crowd(bike, toyMaterial({ rig: bikeRig, marks }), 40, bikeRig);
    this.ghosts = new Crowd(bike, toyMaterial({ rig: bikeRig, marks, ghost: true }), 8, bikeRig, false);
    this.ghosts.mesh.renderOrder = 4;
    const skin = toyMaterial({ rig: personRig, marks, faces });
    this.riders = new Crowd(buildPerson('rider'), skin, 24, personRig);
    this.attendant = new Crowd(buildPerson('attendant'), skin, 1, personRig);
    this.owners = (['uncle', 'auntie', 'grandma'] as const).map((o) => new Crowd(buildPerson(o), skin, 2, personRig));
    const plastic = toyMaterial();
    this.obstacles = [buildCart(), buildTree(), buildDog()].map((g) => new Crowd(g, plastic, 8));
    this.puffs = new Crowd(buildPuff(), toyMaterial({ ghost: true }), 60, undefined, false);
    this.puffs.mesh.renderOrder = 5;
    scene.add(this.under.mesh, this.over.mesh);
    for (const c of this.everyCrowd()) scene.add(c.mesh);
  }

  private everyCrowd(): Crowd[] {
    return [this.bikes, this.ghosts, this.riders, this.attendant, ...this.owners, ...this.obstacles, this.puffs];
  }

  /* ---------- Placement ---------- */

  private x(cell: number): number { return colOf(this.level, cell) - (this.level.cols - 1) / 2; }
  private z(cell: number): number { return rowOf(this.level, cell) - (this.level.rows - 1) / 2; }

  /** Fit the set to the screen and show a position with nothing in motion. */
  show(level: Level, state: State, bands: Bands): void {
    this.level = level;
    this.stage.fit(bands, level.rows, level.cols);
    this.street.layout(this.stage, level.rows, level.cols);
    const at = (px: number, py: number): THREE.Vector3 => this.stage.groundAt(px, py);
    const mid = at(bands.w / 2, bands.slots.y + bands.slots.h * 0.54);
    this.slotZ = mid.z;
    this.laneZ = at(bands.w / 2, bands.slots.y + 2).z - 0.05;
    const n = level.rules.slots;
    const gap = Math.min(1.1, (bands.w * 0.56) / this.stage.cellPx / n);
    this.slotX = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * gap);

    const { zoom } = this.stage;
    const s = (49 * zoom) / this.stage.cellPx;
    const guided = bands.guide.h > 0;
    const b = guided ? at(36, bands.guide.y + bands.guide.h * 0.93) : at(30 * zoom, bands.slots.y + bands.slots.h * 0.93);
    this.bossHome = { x: b.x, z: b.z, s: s * (guided ? 1.35 : 1.15) };
    const o = at(bands.w - 66 * zoom, bands.slots.y + bands.slots.h * 0.86);
    this.ownerHome = { x: o.x, z: o.z, s: s * 1.12 };
    const f = at(bands.w - 26 * zoom, bands.slots.y + bands.slots.h * 0.97);
    this.fanHome = { x: f.x, z: f.z, s: s * 1.05 };
    this.sync(state);
  }

  /** Drop every animation and put everything exactly where the state says. */
  sync(state: State): void {
    const { level } = this;
    this.time.clear();
    for (const run of this.waiting) this.time.at(this.time.now, run);
    this.hidePreview();
    this.clearAlarm();
    this.under.clear();
    this.over.clear();
    for (const c of this.everyCrowd()) c.clear();
    this.actors.clear();
    this.fans = [];
    this.leaving.clear();
    this.wallProps.clear();
    this.streak = [];
    this.queueFree = 0;
    this.gagUntil = 0;
    this.cellFree = new Array<number>(state.grid.length).fill(0);
    this.slotFree = new Array<number>(state.slots.length).fill(0);

    this.slotMarks = this.slotX.map((x) => ({
      fill: this.under.add(new Decal(DECAL.fill, 0xffc94a, 0).at(x, this.slotZ).size(0.98, 1.02)),
      dashes: this.under.add(new Decal(DECAL.dashes, 0xfff6e2, 0.95).at(x, this.slotZ).size(1, 1.04)),
    }));
    state.grid.forEach((v, cell) => {
      if (v === WALL) {
        // The same bay always gets the same obstacle.
        const kind = (cell * 7 + level.id * 5) % 3;
        const p = this.obstacles[kind]!.add().place(this.x(cell), 0, this.z(cell)).size(kind === 1 ? 1 : 0.98);
        if (kind === 2 && (cell + level.id) % 2) p.heading = 0.5;
        this.wallProps.set(cell, p);
        this.under.add(new Decal(DECAL.blob, 0x4a2f2a, 0.45).at(p.x + 0.04, p.z + 0.03).size(1.12));
      } else if (v !== EMPTY) {
        this.addActor(v, this.x(cell), this.z(cell), headingOf(level.bikeDir[v]!));
      }
    });
    state.slots.forEach((v, i) => { if (v !== EMPTY) this.addActor(v, this.slotX[i]!, this.slotZ, 0); });
    state.queue.forEach((passenger, i) => {
      const fan = this.addFan(passenger, i);
      fan.body.place(fan.tx, 0, fan.tz).size(fan.ts);
      fan.body.dim = fan.tdim;
    });
    this.slotsTaken = state.slots.filter((v) => v !== EMPTY).length;
    this.placeGate();

    this.boss = this.attendant.add().place(this.bossHome.x, 0, this.bossHome.z).size(this.bossHome.s);
    this.owner = this.owners[level.id % 2]!.add().place(this.ownerHome.x, 0, this.ownerHome.z).size(this.ownerHome.s);
    this.bystander = this.owners[2]!.add().place(this.fanHome.x, 0, this.fanHome.z).size(this.fanHome.s);
    for (const h of [this.bossHome, this.ownerHome, this.fanHome]) this.under.add(new Decal(DECAL.blob, 0x4a2f2a, 0.5).at(h.x, h.z + 0.02).size(0.6 * h.s, 0.4 * h.s));
  }

  private addActor(bike: number, x: number, z: number, heading: number): Actor {
    const body = this.bikes.add().place(x, 0, z).size(BIKE);
    this.dress(body, bike);
    body.heading = body.aux = heading;
    const actor: Actor = {
      bike, body, busyUntil: 0,
      shadow: this.under.add(new Decal(DECAL.blob, 0x4a2f2a, 0.62)),
      beam: this.under.add(new Decal(DECAL.beam, 0xffeb9c, 1)),
    };
    this.actors.set(bike, actor);
    return actor;
  }

  private dress(body: Puppet, bike: number): void {
    const color = this.level.bikeColor[bike]!;
    body.tintA.copy(paintColor(color));
    body.mark = color % 4;
  }

  private removeActor(a: Actor): void {
    this.bikes.remove(a.body);
    this.under.remove(a.shadow);
    this.under.remove(a.beam);
    this.actors.delete(a.bike);
  }

  private addFan(passenger: number, spot: number): Fan {
    const body = this.riders.add();
    const color = this.level.queue[passenger]!;
    body.tintA.copy(paintColor(color));
    body.mark = color % 4;
    const seed = passenger * 5 + this.level.id * 3;
    body.tintB.setHex(SHIRTS[seed % SHIRTS.length]!);
    body.tintC.setHex(TROUSERS[(seed >> 1) % TROUSERS.length]!);
    body.pose[POSE.extra] = seed % 4;
    body.pitch = -0.52;
    const fan: Fan = {
      passenger, body, shadow: this.under.add(new Decal(DECAL.blob, 0x4a2f2a, 0.5)),
      tx: 0, tz: 0, ts: 1, tdim: 0, held: false, phase: (seed * 1.7) % 6.28, spot,
    };
    this.assignSpot(fan, spot);
    this.fans.push(fan);
    return fan;
  }

  /** Spot 0 and 1 are in front of the barrier, big and bright; the rest line up behind it into the shade. */
  private assignSpot(fan: Fan, spot: number): void {
    const { bands, cellPx, zoom } = this.stage;
    const front = this.level.rules.pickable;
    const size = (bands.queue.h * 0.655) / (49 * 0.92) * (49 / cellPx);
    const near = this.near, pitch = Math.max(31, Math.min(58 * zoom, (bands.w - 40 - near * front - 30) / 6.6));
    const inFront = spot < front;
    const px = inFront ? 28 * zoom + spot * near : 28 * zoom + near * (front - 1) + 62 * zoom + (spot - front) * pitch;
    const py = bands.queue.y + bands.queue.h * (inFront ? 0.93 : 0.86);
    const g = this.stage.groundAt(px, py);
    fan.spot = spot;
    fan.tx = g.x;
    fan.tz = g.z;
    fan.ts = size * (inFront ? 1 : 0.8);
    fan.tdim = inFront ? 0 : Math.min(0.86, 0.4 + (spot - front) * 0.09);
  }

  /** Pixels between two passengers in front of the barrier. */
  private get near(): number { return Math.min(46 * this.stage.zoom, this.stage.bands.w * 0.128); }

  private placeGate(): void {
    const { bands, cellPx } = this.stage;
    const front = this.level.rules.pickable;
    const g = this.stage.groundAt(28 * this.stage.zoom + this.near * (front - 1) + 33 * this.stage.zoom, bands.queue.y + bands.queue.h * 0.83);
    this.street.placeBarrier(g.x, g.z, (49 / cellPx) * (bands.queue.h / 92));
  }

  /* ---------- Touch ---------- */

  /** Bike under a finger. Every bike answers to at least 44 × 44 CSS pixels around the centre of its cell. */
  pick(state: State, px: number, py: number): number {
    let best = -1;
    let bestD = Infinity;
    const half = Math.max(22, this.stage.cellPx * 0.5);
    state.grid.forEach((bike, cell) => {
      if (bike < 0) return;
      const c = this.cellOnScreen(cell);
      const dx = Math.abs(px - c.x), dy = Math.abs(py - c.y);
      if (dx > half || dy > half) return;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = bike; }
    });
    return best;
  }

  /** Screen position of the middle of a bike in a cell: the centre of its touch area and where the hand points. */
  cellOnScreen(cell: number): { x: number; y: number } { return this.stage.toScreen(this.x(cell), 0.2, this.z(cell)); }
  slotsOnScreen(): { x: number; y: number } { return this.stage.toScreen(this.slotX[0]!, 0, this.slotZ); }
  queueOnScreen(): { x: number; y: number } {
    const { bands } = this.stage;
    return { x: 28 * this.stage.zoom + this.near * 0.5, y: bands.queue.y + bands.queue.h * 0.7 };
  }
  pointTowards(cell: number | null): void { this.pointAt = cell === null ? null : { x: this.x(cell), z: this.z(cell) }; }

  /** Instant answer to a finger: the bike squats and a ring lights up under it. */
  press(bike: number): void {
    const a = this.actors.get(bike);
    if (!a) return;
    const { now } = this.time;
    const ring = this.over.add(new Decal(DECAL.fill, 0xffffff, 0.5).at(a.body.x, a.body.z).size(1));
    this.time.decorate(now, 0.26, (k) => {
      ring.alpha = 0.5 * (1 - k);
      ring.size(0.9 + 0.22 * k);
      if (a.busyUntil > this.time.now) return;
      const q = hump(k);
      a.body.sy = BIKE * (1 - 0.16 * q);
      a.body.sx = a.body.sz = BIKE * (1 + 0.07 * q);
    }, () => this.over.remove(ring));
  }

  /* ---------- Preview ---------- */

  showPreview(intent: Intent, slot: number): void {
    this.hidePreview();
    const pv: NonNullable<World['preview']> = { decals: [], ghosts: [], hidden: [], flashed: [] };
    this.preview = pv;
    const color = this.level.bikeColor[intent.bike]!;
    const dir = this.level.bikeDir[intent.bike]!;
    const tone = intent.kind === 'shake' ? 0xff3b2e : 0xffffff;
    const mark = (d: Decal): void => { pv.decals.push(this.over.add(d)); };
    const arrow = (x: number, z: number, i: number): void => {
      const d = new Decal(DECAL.chevron, tone, 0.9).at(x, z).size(0.62);
      d.heading = headingOf(dir);
      d.y = i * 1e-4;
      mark(d);
    };
    mark(new Decal(DECAL.frame, tone, 0.95).at(this.x(intent.from), this.z(intent.from)).size(1.02));
    intent.path.forEach((c, i) => arrow(this.x(c), this.z(c), i));
    const ghost = (bike: number, x: number, z: number, heading: number): void => {
      const g = this.ghosts.add().place(x, 0.02, z).size(BIKE);
      this.dress(g, bike);
      g.heading = g.aux = heading;
      pv.ghosts.push(g);
    };
    if (intent.kind === 'exit') {
      const last = intent.path[intent.path.length - 1] ?? intent.from;
      arrow(this.x(last) + DCOL[dir]!, this.z(last) + DROW[dir]!, 9);
      ghost(intent.bike, this.slotX[slot]!, this.slotZ, 0);
      const f = new Decal(DECAL.fill, paint(color).hex, 0.5).at(this.slotX[slot]!, this.slotZ).size(1.04);
      mark(f);
    } else if (intent.kind === 'topple') {
      intent.row.forEach((bike, i) => {
        const a = this.actors.get(bike);
        if (a) { a.body.shown = false; pv.hidden.push(a); }
        const to = intent.cells[i + 1] ?? intent.landing;
        mark(new Decal(DECAL.dashes, 0xffffff, 0.9).at(this.x(intent.cells[i]!), this.z(intent.cells[i]!)).size(0.96));
        mark(new Decal(DECAL.fill, 0xffd23f, 0.55).at(this.x(to), this.z(to)).size(0.98));
        ghost(bike, this.x(to), this.z(to), headingOf(this.level.bikeDir[bike]!));
      });
      arrow(this.x(intent.cells[0]!), this.z(intent.cells[0]!), 9);
    } else {
      const { blocker } = intent;
      mark(new Decal(DECAL.fill, 0xff3b2e, 0.6).at(this.x(blocker.cell), this.z(blocker.cell)).size(1.02));
      const p = blocker.type === 'bike' ? this.actors.get(blocker.bike)?.body : blocker.type === 'obstacle' ? this.wallProps.get(blocker.cell) : undefined;
      if (p) pv.flashed.push(p);
    }
  }

  hidePreview(): void {
    if (!this.preview) return;
    for (const d of this.preview.decals) this.over.remove(d);
    for (const g of this.preview.ghosts) this.ghosts.remove(g);
    for (const a of this.preview.hidden) a.body.shown = true;
    for (const p of this.preview.flashed) p.flash = 0;
    this.preview = null;
  }

  /* ---------- Moves ---------- */

  /** Act out a move that the rules have already decided. Moves may overlap; each waits only for what it touches. */
  enact(result: MoveResult): void {
    this.hidePreview();
    const { intent } = result;
    if (intent.kind === 'shake') this.shake(intent);
    else if (intent.kind === 'topple') this.topple(intent);
    else this.exit(intent, result.slot, result.pickups);
  }

  private shake(intent: Extract<Intent, { kind: 'shake' }>): void {
    const a = this.actors.get(intent.bike);
    if (!a) return;
    const t0 = Math.max(this.time.now, a.busyUntil);
    const dir = this.level.bikeDir[intent.bike]!;
    const x = this.x(intent.from), z = this.z(intent.from);
    a.busyUntil = t0 + 0.34;
    this.time.at(t0, () => this.hooks.sound('horn'));
    this.time.play(t0, 0.34, (k) => {
      const w = Math.sin(k * Math.PI * 7) * (1 - k);
      a.body.x = x + DCOL[dir]! * 0.09 * hump(k) + DROW[dir]! * w * 0.055;
      a.body.z = z + DROW[dir]! * 0.09 * hump(k) + DCOL[dir]! * w * 0.055;
      a.body.roll = w * 0.16;
      a.body.pose[0] = w * 0.3;
      a.body.pose[3] = w * 0.5;
    }, () => { a.body.x = x; a.body.z = z; a.body.roll = 0; a.body.pose.fill(0); });
    if (intent.why === 'topples') { this.time.at(t0, () => this.hooks.noTopplesLeft()); return; }
    this.flash(intent.blocker, t0);
  }

  /** Flash whatever stopped the move. */
  private flash(blocker: Extract<Intent, { kind: 'shake' }>['blocker'], t0: number): void {
    const puppet = blocker.type === 'bike' ? this.actors.get(blocker.bike)?.body : blocker.type === 'obstacle' ? this.wallProps.get(blocker.cell) : undefined;
    const mark = new Decal(DECAL.fill, 0xff2a1c, 0);
    if (blocker.type === 'edge') {
      // The curb itself is in the way: a red strip just past the last bike.
      const horizontal = blocker.dir % 2 === 1;
      mark.at(this.x(blocker.cell) + DCOL[blocker.dir]! * 0.55, this.z(blocker.cell) + DROW[blocker.dir]! * 0.55).size(horizontal ? 0.34 : 1.05, horizontal ? 1.05 : 0.34);
      mark.y = 0.05;
    } else mark.at(this.x(blocker.cell), this.z(blocker.cell)).size(1.06);
    this.over.add(mark);
    this.time.play(t0, 0.62, (k) => {
      const f = Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k * 0.3);
      mark.alpha = f * 0.85;
      if (puppet) puppet.flash = f * 0.8;
    }, () => { this.over.remove(mark); if (puppet) puppet.flash = 0; });
  }

  private topple(intent: Extract<Intent, { kind: 'topple' }>): void {
    const rammer = this.actors.get(intent.bike);
    const row = intent.row.map((b) => this.actors.get(b));
    if (!rammer || row.some((a) => !a)) return;
    const { dir, cells, landing } = intent;
    const dx = DCOL[dir]!, dz = DROW[dir]!;
    const n = row.length;
    const x0 = this.x(intent.from), z0 = this.z(intent.from);
    const reach = intent.path.length + 0.27;
    const approach = Math.min(0.29, 0.15 + reach * 0.03);
    const beat = n > 5 ? 0.06 : n > 3 ? 0.065 : 0.075;
    const fall = 0.17, lie = 0.1, hop = 0.27;
    // Whatever the length of the row, everybody is standing again inside 1.2 s.
    const catchUp = n > 1 ? Math.min(0.035, (1.16 - approach - fall - lie - hop) / (n - 1) - beat) : 0;

    let t0 = Math.max(this.time.now, rammer.busyUntil, this.cellFree[landing]!);
    for (const a of row) t0 = Math.max(t0, a!.busyUntil);
    for (const c of intent.path) t0 = Math.max(t0, this.cellFree[c]!);
    const hit = t0 + approach;

    this.time.at(t0, () => this.hooks.sound('engine'));
    this.time.play(t0, approach, (k) => {
      const s = k * k * reach;
      rammer.body.x = x0 + dx * s; rammer.body.z = z0 + dz * s;
      rammer.body.pitch = 0.16 * hump(k);
      if (this.chance(0.5)) this.puff(rammer.body.x - dx * 0.45, 0.12, rammer.body.z - dz * 0.45, -dx, -dz, 0xf3eee6, 0.11);
    });
    this.time.at(hit, () => {
      this.hooks.sound('ram');
      if (n >= 3) this.stage.nudge(this.clock, dx, dz, Math.min(0.14, 0.03 * n));
    });
    const back = 0.42 + Math.min(0.2, reach * 0.03);
    this.time.play(hit, back, (k) => {
      // Recoil, then roll back home.
      const s = lerp(reach, 0, smooth(k));
      rammer.body.x = x0 + dx * s; rammer.body.z = z0 + dz * s;
      rammer.body.pitch = -0.3 * hump(Math.min(1, k * 2.6)) * (1 - k);
      rammer.body.pose[0] = Math.sin(k * 26) * 0.22 * (1 - k);
      rammer.body.pose[3] = Math.sin(k * 60) * 0.6 * (1 - k);
      const q = hump(Math.min(1, k * 3.5));
      rammer.body.sz = BIKE * (1 - 0.13 * q); rammer.body.sx = BIKE * (1 + 0.1 * q);
    }, () => { rammer.body.rest().place(x0, 0, z0).size(BIKE); });
    rammer.busyUntil = hit + back;

    let last = hit;
    row.forEach((actor, i) => {
      const { body } = actor!;
      const fx = this.x(cells[i]!), fz = this.z(cells[i]!);
      const to = cells[i + 1] ?? landing;
      const tx = this.x(to), tz = this.z(to);
      const tf = hit + i * beat;
      const down = tf + fall;
      const up = down + lie + i * catchUp;
      const flat = 1.36 + (i === n - 1 ? 0.06 : 0);
      this.time.play(tf, fall, (k) => {
        // Tips slowly, then all at once, sliding into the next one.
        const q = Math.pow(k, 1.7);
        body.tipX = dx; body.tipZ = dz;
        body.tip = flat * q;
        const slide = 0.4 * smooth(k);
        body.x = fx + dx * slide; body.z = fz + dz * slide;
        body.y = 0.17 * Math.sin(body.tip);
        body.pose[3] = Math.sin(k * 30) * 0.35;
      }, () => {
        this.hooks.sound('fall', i);
        this.dust(fx + dx * 0.8, fz + dz * 0.8, dx, dz, i === n - 1 ? 7 : 4);
      });
      this.time.play(down, up - down, (k) => {
        // Clack: squash, one small bounce, wheels still wobbling.
        const b = hump(Math.min(1, k * 1.15));
        body.tip = flat - 0.2 * b;
        body.y = 0.17 * Math.sin(body.tip) + 0.05 * b;
        body.sx = BIKE * (1 - 0.14 * (1 - k)); body.sy = BIKE * (1 + 0.07 * (1 - k)); body.sz = BIKE * (1 + 0.05 * (1 - k));
        body.pose[1] = Math.sin(k * 24 + i) * 0.4 * (1 - k * 0.5);
        body.pose[2] = Math.cos(k * 21 + i) * 0.45 * (1 - k * 0.5);
        body.pose[0] = Math.sin(k * 15) * 0.4;
        body.pose[3] = Math.sin(k * 50) * 0.7 * (1 - k * 0.4);
      });
      this.time.play(up, hop, (k) => {
        // Hop back onto two wheels, exactly in the middle of the new bay.
        const m = smooth(k);
        body.x = lerp(fx + dx * 0.4, tx, m); body.z = lerp(fz + dz * 0.4, tz, m);
        body.tip = flat * (1 - outBack(Math.min(1, k * 1.08)));
        body.y = 0.17 * Math.max(0, Math.sin(body.tip)) + 0.34 * hump(k);
        body.sx = body.sz = BIKE * (1 - 0.06 * hump(k)); body.sy = BIKE * (1 + 0.12 * hump(k));
        body.pose[0] = Math.sin(k * 18) * 0.3 * (1 - k);
        body.pose[1] = Math.sin(k * 30) * 0.3 * (1 - k);
        body.pose[2] = Math.cos(k * 27) * 0.3 * (1 - k);
        body.pose[3] = Math.sin(k * 46) * 0.5 * (1 - k);
      }, () => {
        body.rest().place(tx, 0, tz).size(BIKE);
        this.hooks.sound('land', i);
        this.puff(tx - dx * 0.2, 0.05, tz + 0.2, -dx, -dz, 0xe9dcc6, 0.12);
      });
      const settled = up + hop;
      // A last wobble. It is cosmetic and gives way to whatever the bike does next.
      this.time.decorate(settled, 0.3, (k) => {
        if (actor!.busyUntil > settled + 0.001) return;
        const w = Math.sin(k * 17) * (1 - k);
        body.roll = w * 0.07; body.pose[3] = w * 0.4;
        body.sy = BIKE * (1 - 0.09 * hump(Math.min(1, k * 3)));
        if (k >= 1) { body.roll = 0; body.pose.fill(0); body.sy = BIKE; }
      });
      actor!.busyUntil = settled;
      this.cellFree[cells[i]!] = Math.max(this.cellFree[cells[i]!]!, up + hop * 0.6);
      last = Math.max(last, settled);
    });
    this.time.at(hit + (n - 1) * beat + fall, () => { this.hooks.toppled(); this.gag(n); });
    this.time.at(last, () => undefined);
  }

  /** Follow the street from wherever the bike leaves the lot to the front of its waiting slot. */
  private exitRoute(x0: number, z0: number, dir: number, slot: number): Route {
    const { rows, cols } = this.level;
    const sx = this.slotX[slot]!;
    const side = cols / 2 + 0.5, top = Math.max(-rows / 2 - 0.62, this.slotZ + 0.85), foot = rows / 2 + 0.55;
    const pts: [number, number][] = [[x0, z0]];
    if (dir === 0) pts.push([x0, top]);
    else {
      let s = dir === 1 ? side : -side;
      if (dir === 2) { s = x0 >= 0 ? side : -side; pts.push([x0, foot], [s, foot]); } else pts.push([s, z0]);
      pts.push([s, top]);
    }
    pts.push([sx, top], [sx, this.slotZ]);
    return new Route(pts, 0.5);
  }

  private exit(intent: Extract<Intent, { kind: 'exit' }>, slot: number, pickups: readonly Pickup[]): void {
    const a = this.actors.get(intent.bike);
    if (!a) return;
    const dir = this.level.bikeDir[intent.bike]!;
    const x0 = this.x(intent.from), z0 = this.z(intent.from);
    const route = this.exitRoute(x0, z0, dir, slot);
    const L = route.length;
    let T = Math.min(1.15, 0.5 + L * 0.055);
    let t0 = Math.max(this.time.now, a.busyUntil);
    // Never drive through a bike that is still on its way out of one of these cells.
    intent.path.forEach((c, j) => { t0 = Math.max(t0, this.cellFree[c]! - T * unsine((j + 0.45) / L)); });
    T = Math.max(T, this.slotFree[slot]! - t0);
    this.cellFree[intent.from] = t0 + T * unsine(0.75 / L);
    intent.path.forEach((c, j) => { this.cellFree[c] = Math.max(this.cellFree[c]!, t0 + T * unsine((j + 1.75) / L)); });
    const arrive = t0 + T;
    a.busyUntil = arrive;
    this.slotFree[slot] = Infinity;

    const { body } = a;
    const curb = Math.abs(dir % 2 ? (this.level.cols / 2) - Math.abs(x0) * Math.sign(x0 * DCOL[dir]!) : (this.level.rows / 2) - Math.abs(z0) * Math.sign(z0 * DROW[dir]!));
    let nextPuff = 0;
    this.time.at(t0, () => this.hooks.sound('engine'));
    this.time.play(t0, T, (k) => {
      const d = L * sine(k);
      route.sample(d);
      body.x = route.x; body.z = route.z;
      body.heading = body.aux = route.heading;
      body.roll = Math.max(-0.34, Math.min(0.34, route.turn * 0.75)) * hump(k);
      body.pitch = 0.2 * hump(Math.min(1, k * 4)) - 0.1 * hump(clamp01((k - 0.8) * 5));
      // Bump over the curb.
      body.y = 0.13 * hump(clamp01((d - curb + 0.35) / 0.8));
      body.pose[0] = route.turn * 0.4;
      body.pose[3] = Math.sin(k * 70) * 0.12;
      if (k >= nextPuff && k < 0.75) { nextPuff = k + 0.09; this.puff(body.x + Math.sin(body.heading) * 0.42, 0.14, body.z + Math.cos(body.heading) * 0.42, Math.sin(body.heading), Math.cos(body.heading), 0xf5f1ea, 0.13); }
    }, () => {
      body.rest().place(this.slotX[slot]!, 0, this.slotZ).size(BIKE);
      body.heading = body.aux = 0;
      this.slotsTaken++;
      this.hooks.sound('park');
      this.time.play(this.time.now, 0.18, (k) => { if (a.busyUntil <= this.time.now) body.sy = BIKE * (1 - 0.12 * hump(k)); });
    });

    for (const p of pickups) this.collect(p, arrive);
  }

  /** The passenger hops on and the two ride off together. */
  private collect(pickup: Pickup, notBefore: number): void {
    const a = this.actors.get(pickup.bike);
    if (!a) return;
    const t0 = Math.max(notBefore, a.busyUntil, this.queueFree);
    this.queueFree = t0 + 0.24;
    const sx = this.slotX[pickup.slot]!;
    const hopTime = 0.3;
    const go = t0 + hopTime + 0.1;
    const color = this.level.bikeColor[pickup.bike]!;
    const edge = this.stage.bands.w / 2 / this.stage.cellPx + 1.1;
    const route = new Route([[sx, this.slotZ], [sx, this.laneZ], [edge, this.laneZ]], 0.42);
    const ride = Math.min(0.95, 0.42 + route.length * 0.085);
    a.busyUntil = go + ride;
    this.slotFree[pickup.slot] = go + 0.46;

    // Third in a row of one colour: the previous two come round again to form a convoy.
    this.streak = this.streak[0] === color ? [...this.streak, color] : [color];
    const convoy = this.streak.length === 3;
    if (convoy) this.streak = [];

    this.time.at(t0, () => {
      const i = this.fans.findIndex((f) => f.passenger === pickup.passenger);
      const fan = this.fans[i];
      if (!fan) return;
      this.fans.splice(i, 1);
      this.leaving.add(fan);
      fan.held = true;
      this.fans.forEach((f, k) => this.assignSpot(f, k));
      this.hooks.sound('hop');
      const { body } = fan;
      const from = { x: body.x, z: body.z, s: body.sx };
      const size = 0.74;
      body.face = FACE.happy;
      this.time.play(t0, hopTime, (k) => {
        const m = smooth(k);
        body.x = lerp(from.x, sx, m);
        body.z = lerp(from.z, this.slotZ + SEAT.z * BIKE, m);
        body.y = lerp(0, SEAT.y * BIKE - 0.2 * size, m) + 0.85 * hump(k);
        body.size(lerp(from.s, size, m));
        body.pitch = lerp(-0.52, 0, m);
        body.heading = lerp(0, Math.PI, m);
        body.pose[POSE.sit] = m;
        body.pose[POSE.armLz] = 1.5 * hump(k); body.pose[POSE.armRz] = -1.5 * hump(k);
      }, () => {
        this.hooks.sound('pickup');
        this.hooks.boarded();
        this.sparkle(sx, this.slotZ, paint(color).hex);
        this.time.play(this.time.now, 0.1, (k) => { a.body.sy = BIKE * (1 - 0.2 * hump(k)); });
      });
      this.rideOff(a.body, body, route, go, ride, () => {
        this.slotsTaken--;
        this.hooks.sound(convoy ? 'convoy' : 'ride');
        if (convoy) { this.hooks.convoy(color); this.followers(a.body, fan, ride); }
      }, () => {
        this.removeActor(a);
        this.riders.remove(body);
        this.under.remove(fan.shadow);
        this.leaving.delete(fan);
      });
    });
    this.time.at(go + ride, () => undefined);
  }

  private rideOff(bike: Puppet, rider: Puppet, route: Route, start: number, length: number, begin: () => void, done: () => void): void {
    let begun = false;
    let nextPuff = 0;
    this.time.play(start, length, (k) => {
      if (!begun) { begun = true; begin(); }
      const d = route.length * Math.pow(k, 1.55);
      route.sample(d);
      bike.x = route.x; bike.z = route.z; bike.heading = bike.aux = route.heading;
      bike.roll = Math.max(-0.3, Math.min(0.3, route.turn * 0.7));
      bike.pitch = 0.26 * hump(Math.min(1, k * 2.2));
      bike.y = 0; bike.sy = BIKE;
      this.seat(rider, bike, k);
      if (k >= nextPuff) { nextPuff = k + 0.11; this.puff(bike.x + Math.sin(bike.heading) * 0.42, 0.14, bike.z + Math.cos(bike.heading) * 0.42, Math.sin(bike.heading), Math.cos(bike.heading), 0xf5f1ea, 0.14); }
    }, done);
  }

  private seat(rider: Puppet, bike: Puppet, k: number): void {
    const back = SEAT.z * BIKE;
    rider.x = bike.x + Math.sin(bike.heading) * back;
    rider.z = bike.z + Math.cos(bike.heading) * back;
    rider.y = bike.y + SEAT.y * BIKE - 0.2 * rider.sx + 0.03 * Math.abs(Math.sin(k * 22));
    rider.heading = bike.heading + Math.PI;
    rider.roll = -bike.roll; rider.pitch = 0.1;
    rider.pose[POSE.sit] = 1;
    rider.pose[POSE.armLx] = rider.pose[POSE.armRx] = -1.15;
    rider.pose[POSE.armLz] = -0.35; rider.pose[POSE.armRz] = 0.35;
  }

  private followers(bike: Puppet, fan: Fan, ride: number): void {
    for (let i = 1; i <= 2; i++) {
      const b = this.bikes.add();
      b.tintA.copy(bike.tintA); b.mark = bike.mark; b.size(BIKE).shown = false;
      const r = this.riders.add();
      r.tintA.copy(fan.body.tintA); r.mark = fan.body.mark;
      r.tintB.setHex(SHIRTS[(fan.passenger + i * 3) % SHIRTS.length]!); r.tintC.copy(fan.body.tintC);
      r.pose[POSE.extra] = i; r.face = FACE.happy; r.size(0.74).shown = false;
      const edge = this.stage.bands.w / 2 / this.stage.cellPx + 1.2;
      const lane = new Route([[-edge, this.laneZ], [edge, this.laneZ]]);
      this.rideOff(b, r, lane, this.time.now + 0.12 + i * 0.17, ride + 0.35, () => { b.shown = r.shown = true; }, () => { this.bikes.remove(b); this.riders.remove(r); });
    }
  }

  /* ---------- Particles ---------- */

  private lastPuff = 0;
  private chance(p: number): boolean { this.lastPuff = (this.lastPuff + p) % 1; return this.lastPuff < p; }

  private puff(x: number, y: number, z: number, dx: number, dz: number, hex: number, size: number, life = 0.5): void {
    if (this.puffs.puppets.length > 54) return;
    const p = this.puffs.add().place(x, y, z).size(0.001);
    p.tintA.setHex(hex);
    p.heading = Math.random() * 6.28;
    const vx = dx * (0.5 + Math.random() * 0.5) + (Math.random() - 0.5) * 0.4;
    const vz = dz * (0.5 + Math.random() * 0.5) + (Math.random() - 0.5) * 0.4;
    const full = size * (0.8 + Math.random() * 0.6);
    this.time.decorate(this.time.now, life, (k) => {
      const e = 1 - (1 - k) * (1 - k);
      p.x = x + vx * e * 0.45; p.z = z + vz * e * 0.45; p.y = y + 0.22 * e;
      p.size(full * (k < 0.35 ? 0.35 + (k / 0.35) * 0.65 : 1 - Math.pow((k - 0.35) / 0.65, 2)) + 0.0001);
    }, () => this.puffs.remove(p));
  }

  private dust(x: number, z: number, dx: number, dz: number, count: number): void {
    const n = reducedMotion() ? Math.ceil(count / 3) : count;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28;
      this.puff(x + Math.cos(a) * 0.2, 0.06, z + Math.sin(a) * 0.24, Math.cos(a) + dx * 0.6, Math.sin(a) + dz * 0.6, i % 2 ? 0xf0e4cf : 0xdccbb0, 0.17, 0.55);
    }
    const ring = this.under.add(new Decal(DECAL.ring, 0xfff6e2, 0.8).at(x, z));
    this.time.decorate(this.time.now, 0.32, (k) => { ring.size(0.4 + 1.0 * k); ring.alpha = 0.75 * (1 - k); }, () => this.under.remove(ring));
  }

  private sparkle(x: number, z: number, hex: number): void {
    const ring = this.over.add(new Decal(DECAL.ring, hex, 0.9).at(x, z));
    this.time.decorate(this.time.now, 0.4, (k) => { ring.size(0.6 + 1.1 * k); ring.alpha = 0.9 * (1 - k); }, () => this.over.remove(ring));
  }

  /* ---------- Street theatre ---------- */

  /** One of four gags, never the same twice in a row. */
  private gag(row: number): void {
    const { now } = this.time;
    if (now < this.gagUntil) return;
    let pick = Math.floor(Math.random() * 4);
    if (pick === this.lastGag) pick = (pick + 1) % 4;
    this.lastGag = pick;
    const line = (list: readonly string[]): string => list[Math.floor(Math.random() * list.length)]!;
    const shout = (p: Puppet, text: string): void => {
      const at = this.stage.toScreen(p.x, 0.95 * p.sy, p.z - 0.3);
      this.hooks.shout(text, at.x, at.y);
    };
    const { owner, bystander } = this;
    const oh = this.ownerHome, fh = this.fanHome;
    if (pick === 0) {
      // Hands on head, running on the spot.
      this.gagUntil = now + 1.7;
      owner.face = FACE.shocked;
      shout(owner, line(SHOUTS.owner));
      this.time.decorate(now, 1.7, (k) => {
        const e = Math.min(1, k * 9) * Math.min(1, (1 - k) * 7);
        owner.pose[POSE.armLz] = 2.5 * e; owner.pose[POSE.armRz] = -2.5 * e;
        owner.x = oh.x + Math.sin(k * 30) * 0.05 * e; owner.y = Math.abs(Math.sin(k * 26)) * 0.09 * e;
        owner.pose[POSE.headZ] = Math.sin(k * 30) * 0.2 * e;
        if (k > 0.7) owner.face = FACE.crying;
      }, () => { owner.rest().place(oh.x, 0, oh.z); owner.face = FACE.calm; });
    } else if (pick === 1) {
      // Faints stiff as a board, like one more bike in the row.
      this.gagUntil = now + 1.9;
      owner.face = FACE.shocked;
      this.time.decorate(now + 0.3, 0, () => undefined, () => { owner.face = FACE.dizzy; shout(owner, line(SHOUTS.faint)); });
      this.time.decorate(now + 0.25, 0.3, (k) => { owner.tipX = -1; owner.tipZ = 0; owner.tip = 1.45 * k * k; owner.y = 0.12 * k; }, () => {
        this.hooks.sound('fall', row);
        this.dust(oh.x - 0.5 * oh.s, oh.z, -1, 0, 3);
      });
      this.time.decorate(now + 1.35, 0.4, (k) => { owner.tip = 1.45 * (1 - outBack(k)); owner.y = 0.12 * (1 - k) + 0.3 * hump(k); }, () => { owner.rest().place(oh.x, 0, oh.z); owner.face = FACE.calm; });
    } else if (pick === 2) {
      // Jumps up and down, shaking a fist.
      this.gagUntil = now + 1.5;
      owner.face = FACE.impatient;
      shout(owner, line(SHOUTS.jump));
      this.time.decorate(now, 1.5, (k) => {
        const e = Math.min(1, k * 8) * Math.min(1, (1 - k) * 8);
        owner.y = Math.abs(Math.sin(k * Math.PI * 4)) * 0.28 * e;
        owner.sy = oh.s * (1 + 0.1 * Math.sin(k * Math.PI * 8) * e);
        owner.pose[POSE.armRz] = -2.3 * e; owner.pose[POSE.armRx] = Math.sin(k * 40) * 0.6 * e;
        owner.pose[POSE.armLz] = 0.5 * e;
      }, () => { owner.rest().place(oh.x, 0, oh.z).size(oh.s); owner.face = FACE.calm; });
    } else {
      // The old lady laughs so hard that she rolls over.
      this.gagUntil = now + 1.8;
      bystander.face = FACE.laughing;
      owner.face = FACE.shocked;
      shout(bystander, line(SHOUTS.laugh));
      this.time.decorate(now, 1.8, (k) => {
        const e = Math.min(1, k * 8) * Math.min(1, (1 - k) * 6);
        bystander.pose[POSE.armLx] = -0.9 * e; bystander.pose[POSE.armRx] = -0.9 * e;
        bystander.y = Math.abs(Math.sin(k * 34)) * 0.07 * e;
        bystander.tipX = -1; bystander.tipZ = 0;
        bystander.tip = 1.1 * hump(clamp01((k - 0.35) / 0.5));
        bystander.pose[POSE.headX] = Math.sin(k * 34) * 0.16 * e;
      }, () => { bystander.rest().place(fh.x, 0, fh.z); bystander.face = FACE.happy; owner.face = FACE.calm; });
    }
  }

  /** Everybody celebrates. */
  cheer(): void {
    const { now } = this.time;
    this.boss.face = this.owner.face = this.bystander.face = FACE.laughing;
    for (const [p, h, lag] of [[this.boss, this.bossHome, 0], [this.owner, this.ownerHome, 0.1], [this.bystander, this.fanHome, 0.2]] as const) {
      this.time.decorate(now + lag, 1.6, (k) => {
        p.y = Math.abs(Math.sin(k * Math.PI * 5)) * 0.25 * (1 - k);
        p.pose[POSE.armLz] = 2.4 * Math.min(1, k * 8); p.pose[POSE.armRz] = -2.4 * Math.min(1, k * 8);
        p.x = h.x;
      });
    }
    this.gagUntil = now + 99;
  }

  /** Mark the exact spot that ended the level. */
  raiseAlarm(cells: readonly number[] | 'slots'): void {
    this.clearAlarm();
    const alarm: NonNullable<World['alarm']> = { decals: [], puppets: [] };
    this.alarm = alarm;
    const mark = (x: number, z: number, w = 1.06): void => {
      alarm.decals.push(this.over.add(new Decal(DECAL.fill, 0xff2a1c, 0.6).at(x, z).size(w)), this.over.add(new Decal(DECAL.frame, 0xffffff, 0.95).at(x, z).size(w + 0.06)));
    };
    if (cells === 'slots') this.slotX.forEach((x) => mark(x, this.slotZ, 1.02));
    else {
      for (const c of cells) {
        mark(this.x(c), this.z(c));
        const wall = this.wallProps.get(c);
        if (wall) alarm.puppets.push(wall);
        for (const a of this.actors.values()) if (Math.abs(a.body.x - this.x(c)) < 0.1 && Math.abs(a.body.z - this.z(c)) < 0.1) alarm.puppets.push(a.body);
      }
    }
    this.boss.face = FACE.shocked;
    this.owner.face = FACE.crying;
  }

  clearAlarm(): void {
    if (!this.alarm) return;
    for (const d of this.alarm.decals) this.over.remove(d);
    for (const p of this.alarm.puppets) p.flash = 0;
    this.alarm = null;
  }

  /** Average screen height of some cells, used to keep panels off the highlighted spot. */
  screenY(cells: readonly number[]): number {
    return cells.reduce((sum, c) => sum + this.cellOnScreen(c).y, 0) / Math.max(1, cells.length);
  }

  /* ---------- Every frame ---------- */

  tick(dt: number): void {
    this.clock += dt;
    // When fast fingers get well ahead of the picture, play it a little faster instead of making anyone wait.
    this.time.tick(dt * (1 + Math.min(1.3, Math.max(0, this.time.end - this.time.now - 1.5) * 0.7)));
    const t = this.clock;
    const calm = reducedMotion() ? 0.35 : 1;

    for (const f of this.fans) this.idle(f, dt, t, calm);
    for (const f of this.leaving) { f.shadow.at(f.body.x, f.body.z).size(0.5 * f.body.sx); f.shadow.alpha = f.body.y > 0.2 ? 0.2 : 0.5; }
    for (const a of this.actors.values()) this.ground(a);

    // Attendant: points at the bike the guide is talking about, otherwise keeps an eye on the lot.
    const { boss, owner, bystander } = this;
    boss.pitch = owner.pitch = bystander.pitch = -0.5;
    if (this.time.now >= this.gagUntil) {
      boss.y = 0;
      boss.pose[POSE.headZ] = Math.sin(t * 1.1) * 0.07 * calm;
      if (this.pointAt) {
        const dx = this.pointAt.x - boss.x;
        boss.heading = lerp(boss.heading, dx > 0 ? 0.3 : -0.3, 0.1);
        boss.pose[POSE.armLz] = 1.15 + Math.sin(t * 7) * 0.13 * calm; boss.pose[POSE.armLx] = -0.5;
        boss.face = FACE.happy;
      } else {
        boss.heading = lerp(boss.heading, 0, 0.1);
        boss.pose[POSE.armLz] = 0.05 + Math.max(0, Math.sin(t * 0.6)) * 0.12; boss.pose[POSE.armLx] = 0;
        if (!this.alarm) boss.face = FACE.calm;
      }
      owner.pose[POSE.headZ] = Math.sin(t * 0.9 + 1) * 0.08 * calm;
      owner.sy = owner.sx * (1 + 0.012 * Math.sin(t * 2.4));
      bystander.pose[POSE.headZ] = Math.sin(t * 1.4 + 2) * 0.09 * calm;
      bystander.sy = bystander.sx * (1 + 0.012 * Math.sin(t * 2.1 + 1));
    }
    // The dog breathes.
    for (const p of this.obstacles[2]!.puppets) { p.sy = 0.98 * (1 + 0.05 * Math.sin(t * 1.9)); p.sx = 0.98 * (1 + 0.012 * Math.sin(t * 1.9)); }

    // Waiting slots: dashed when empty, solid when taken, the last free one blinks.
    const free = this.slotX.length - this.slotsTaken;
    this.slotMarks.forEach((m, i) => {
      let taken = false;
      for (const a of this.actors.values()) taken ||= Math.abs(a.body.x - this.slotX[i]!) < 0.3 && Math.abs(a.body.z - this.slotZ) < 0.3;
      const warn = free === 1 && !taken;
      const blink = 0.5 + 0.5 * Math.sin(t * 8);
      m.fill.color.setHex(warn ? 0xff5a2e : 0xfff1d0);
      m.fill.alpha = warn ? 0.2 + 0.6 * blink : taken ? 0.3 : 0.12;
      m.dashes.alpha = taken ? 0.35 : warn ? 0.55 + 0.45 * blink : 0.95;
    });

    if (this.preview) {
      const b = 0.5 + 0.5 * Math.sin(t * 7);
      for (const g of this.preview.ghosts) g.y = 0.03 + 0.05 * b;
      for (const p of this.preview.flashed) p.flash = 0.35 + 0.35 * b;
      let i = 0;
      for (const d of this.preview.decals) if (d.art === DECAL.chevron) d.alpha = 0.35 + 0.65 * clamp01(Math.sin(t * 8 - i++ * 0.9) + 0.4);
    }
    if (this.alarm) {
      const b = 0.5 + 0.5 * Math.sin(t * 6);
      for (const d of this.alarm.decals) d.alpha = d.art === DECAL.fill ? 0.35 + 0.4 * b : 0.6 + 0.4 * b;
      for (const p of this.alarm.puppets) p.flash = 0.15 + 0.4 * b;
    }
    for (const c of this.everyCrowd()) c.flush();
    this.under.flush();
    this.over.flush();
    this.stage.render(this.clock);
  }

  /** Contact shadow and headlight beam follow the bike. */
  private ground(a: Actor): void {
    const { body, shadow, beam } = a;
    const fx = -Math.sin(body.heading), fz = -Math.cos(body.heading);
    const lift = clamp01(1 - body.y * 1.3);
    shadow.at(body.x + 0.03 + Math.sin(body.tip) * body.tipX * 0.3, body.z + 0.02 + Math.sin(body.tip) * body.tipZ * 0.3);
    shadow.heading = body.heading;
    shadow.size((0.78 + 0.35 * Math.sin(Math.min(1.4, body.tip))) * lift + 0.1, 1.14 * lift);
    shadow.alpha = body.shown ? 0.62 * lift : 0;
    beam.at(body.x + fx * 0.78, body.z + fz * 0.78);
    beam.heading = body.heading;
    beam.size(1.0, 0.74);
    beam.alpha = body.shown ? clamp01(1 - Math.abs(body.tip) * 2) : 0;
  }

  /** Walk to the assigned spot; once there, get impatient. */
  private idle(f: Fan, dt: number, t: number, calm: number): void {
    const { body } = f;
    if (!f.held) {
      const k = 1 - Math.exp(-dt * 11);
      const dx = f.tx - body.x;
      body.x += dx * k;
      body.z += (f.tz - body.z) * k;
      body.size(body.sx + (f.ts - body.sx) * k);
      body.dim += (f.tdim - body.dim) * k;
      const walking = clamp01(Math.abs(dx) * 5);
      const front = f.spot < this.level.rules.pickable;
      const p = t * (front ? 5.2 : 3.1) + f.phase;
      // Front row taps a foot, peers down the road and now and then hops.
      const mood = Math.sin(t * 0.45 + f.phase);
      const hop = front && mood > 0.72 ? Math.abs(Math.sin(t * 9 + f.phase)) * 0.13 : 0;
      body.y = (walking * Math.abs(Math.sin(t * 22 + f.phase)) * 0.12 + hop * calm) * body.sx;
      body.sy = body.sx * (1 + (front ? 0.028 : 0.018) * Math.sin(p) * calm);
      body.roll = (Math.sin(p * 0.5) * (front ? 0.055 : 0.03)) * calm;
      body.aux = Math.sin(t * 0.7 + f.phase * 2) * 0.3 * calm;
      body.pose[POSE.armLz] = front && mood < -0.55 ? 0.95 : 0.08 + 0.05 * Math.sin(p);
      body.pose[POSE.armRz] = front && mood < -0.55 ? -0.95 : -0.08 - 0.05 * Math.sin(p);
      body.face = hop > 0 || mood < -0.55 ? FACE.impatient : front ? FACE.happy * (mood > 0.2 ? 1 : 0) : FACE.calm;
      const { bands, cellPx } = this.stage;
      body.shown = Math.abs(body.x) < bands.w / 2 / cellPx + 0.8;
    }
    f.shadow.at(body.x, body.z + 0.02).size(0.58 * body.sx, 0.4 * body.sx);
    f.shadow.alpha = body.shown ? 0.5 * clamp01(1 - body.y * 2) : 0;
  }

  /** Run once everything scheduled so far has played out, or been skipped by a new layout. */
  whenSettled(run: () => void): void {
    const once = (): void => { this.waiting.delete(once); run(); };
    this.waiting.add(once);
    this.time.at(this.time.end + 0.02, once);
  }
}
