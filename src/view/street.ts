import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { buildBarrier, buildHouse, buildPlant, buildPole, buildStool, buildTeaTable } from './props.ts';
import type { Stage } from './stage.ts';
import { lotTexture, pavementTexture, roadTexture, signsTexture } from './textures.ts';
import { Crowd, toyMaterial } from './toy.ts';

const CURB = 0.17;

/** Everything that does not move: the lot, the street around it and the houses behind. */
export class Street {
  /** Size of one street prop so that it looks the same on screen whatever the size of the lot. */
  scale = 1;
  private readonly scene: THREE.Scene;
  private readonly plastic = toyMaterial();
  private readonly houses: Crowd[];
  private readonly plants: Crowd[];
  private readonly stools: Crowd;
  private readonly tables: Crowd;
  private readonly poles: Crowd;
  private readonly barrier: Crowd;
  private readonly signs: THREE.Mesh[] = [];
  private readonly cables: THREE.Mesh;
  private readonly pavementTop: THREE.Mesh;
  private readonly pavementBottom: THREE.Mesh;
  private readonly curbTop: THREE.Mesh;
  private readonly curbBottom: THREE.Mesh;
  private lot: THREE.Group | null = null;
  private lotSize = '';
  private readonly stone = new THREE.MeshStandardMaterial({ color: 0xf3e6cf, roughness: 0.75 });

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const crowd = (g: THREE.BufferGeometry, n: number, shadow = true): Crowd => {
      const c = new Crowd(g, this.plastic, n, undefined, shadow);
      c.mesh.receiveShadow = true;
      scene.add(c.mesh);
      return c;
    };
    this.houses = [buildHouse(0), buildHouse(1), buildHouse(2)].map((g) => crowd(g, 5, false));
    this.plants = [buildPlant(0), buildPlant(1), buildPlant(2)].map((g) => crowd(g, 8));
    this.stools = crowd(buildStool(), 10);
    this.tables = crowd(buildTeaTable(), 3);
    this.poles = crowd(buildPole(), 2);
    this.barrier = crowd(buildBarrier(), 1);

    const ground = (map: THREE.Texture, size: number, lift: number): THREE.Mesh => {
      map.repeat.set(60 / size, 60 / size);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, roughness: 0.95 }));
      m.position.y = lift;
      m.receiveShadow = true;
      scene.add(m);
      return m;
    };
    const tiles = pavementTexture();
    ground(roadTexture(), 3, -0.02);
    this.pavementTop = ground(tiles, 2.2, 0);
    this.pavementBottom = ground(tiles.clone(), 2.2, 0);
    const bar = new RoundedBoxGeometry(60, 0.16, CURB, 3, 0.05);
    const curb = (): THREE.Mesh => {
      const m = new THREE.Mesh(bar, this.stone);
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
      return m;
    };
    this.curbTop = curb();
    this.curbBottom = curb();

    const board = signsTexture();
    for (let i = 0; i < 8; i++) {
      const g = new THREE.PlaneGeometry(1.36, 0.42);
      const uv = g.getAttribute('uv');
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) + (i % 2)) / 2, (uv.getY(k) + 3 - Math.floor(i / 2)) / 4);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: board, roughness: 0.5 }));
      this.signs.push(m);
      scene.add(m);
    }
    this.cables = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x3a3238, roughness: 0.6 }));
    scene.add(this.cables);
  }

  /** A raised slab with painted bays and a rounded curb. Only rebuilt when the grid changes. */
  private buildLot(rows: number, cols: number): void {
    const size = `${rows}x${cols}`;
    if (size === this.lotSize) return;
    if (this.lot) {
      this.scene.remove(this.lot);
      this.lot.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        (o.geometry as THREE.BufferGeometry).dispose();
        if (o.material !== this.stone) { (o.material as THREE.MeshStandardMaterial).map?.dispose(); (o.material as THREE.Material).dispose(); }
      });
    }
    this.lotSize = size;
    const lot = new THREE.Group();
    const slab = new THREE.Mesh(
      new THREE.PlaneGeometry(cols, rows).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: lotTexture(rows, cols), roughness: 0.92 }),
    );
    slab.receiveShadow = true;
    lot.add(slab);

    const frame = (w: number, h: number, r: number): THREE.Shape => {
      const s = new THREE.Shape();
      s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r);
      s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r);
      s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h);
      return s;
    };
    const outer = frame(cols / 2 + CURB - 0.03, rows / 2 + CURB - 0.03, 0.26);
    outer.holes.push(frame(cols / 2 + 0.03, rows / 2 + 0.03, 0.12));
    const g = new THREE.ExtrudeGeometry(outer, { depth: 0.075, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 3, curveSegments: 6 });
    g.rotateX(-Math.PI / 2).translate(0, -0.075, 0);
    const curb = new THREE.Mesh(g, this.stone);
    curb.castShadow = curb.receiveShadow = true;
    lot.add(curb);
    this.lot = lot;
    this.scene.add(lot);
  }

  /** Arrange the set for the current screen strips. */
  layout(stage: Stage, rows: number, cols: number): void {
    this.buildLot(rows, cols);
    const { bands } = stage;
    const s = (this.scale = (49 * stage.zoom) / stage.cellPx);
    const p = new THREE.Vector3();
    const at = (px: number, py: number): THREE.Vector3 => stage.groundAt(px, py, p);

    const front = at(bands.w / 2, bands.queue.y + bands.queue.h * 0.985).z;
    this.pavementTop.position.z = front - 30;
    this.curbTop.position.set(0, 0, front);
    const lotEnd = stage.toScreen(0, 0, rows / 2 + CURB).y;
    const spare = bands.lot.y + bands.lot.h - lotEnd;
    const kerb = at(bands.w / 2, lotEnd + Math.min(26, Math.max(6, spare * 0.42))).z;
    this.pavementBottom.position.z = kerb + 30;
    this.curbBottom.position.set(0, 0, kerb);

    // Houses, shoulder to shoulder, leaning back a little so that the steep camera still sees their faces.
    const lean = -0.42;
    const base = at(bands.w / 2, bands.queue.y + bands.queue.h * 0.4).z;
    for (const h of this.houses) h.clear();
    const walls = [0xf6c65b, 0x8fcfc0, 0xf4a58a, 0xf3e3c0, 0x9cc3e6, 0xf2b6c6, 0xc9d889, 0xf0b36a];
    const awnings = [0xe5574a, 0x3f8fd0, 0x3f9f6b, 0xe5574a, 0xf2a02c, 0x3f9f6b, 0x3f8fd0, 0xe5574a];
    const shutters = [0x3f8f7c, 0xb5654a, 0x4b84b8, 0x3f8f7c, 0xf3e6cf, 0x4b84b8, 0xb5654a, 0x3f8f7c];
    const step = 1.68 * s * 0.92;
    for (let i = 0; i < 8; i++) {
      const x = (i - 3.5) * step;
      const h = this.houses[(i * 2 + 1) % 3]!.add().place(x, 0, base).size(s * 0.92);
      h.pitch = lean;
      h.sy *= 1 + ((i * 5) % 3) * 0.04;
      h.tintA.setHex(walls[i]!); h.tintB.setHex(awnings[i]!); h.tintC.setHex(shutters[i]!);
      const sign = this.signs[i]!;
      sign.scale.setScalar(s * 0.92);
      sign.rotation.x = lean;
      const up = 1.5 * s * 0.92 * (h.sy / h.sx), out = 0.04 * s;
      sign.position.set(x, Math.cos(lean) * up - Math.sin(lean) * out, base + Math.sin(lean) * up + Math.cos(lean) * out);
      sign.visible = (i * 2 + 1) % 3 !== 1;
    }

    // Lamp posts and their hopeless tangle of cables.
    this.poles.clear();
    const poleX = (bands.w / 2 - 20) / stage.cellPx, poleZ = base + 0.32 * s, leanPole = -0.3;
    for (const side of [-1, 1]) {
      const pole = this.poles.add().place(side * poleX, 0, poleZ).size(s * 0.86);
      pole.pitch = leanPole;
    }
    const curves: THREE.BufferGeometry[] = [];
    const hang = (x0: number, y0: number, x1: number, y1: number, sag: number, r: number): void => {
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 14; k++) {
        const t = k / 14, y = (y0 + (y1 - y0) * t - Math.sin(Math.PI * t) * sag) * s * 0.86;
        pts.push(new THREE.Vector3(x0 + (x1 - x0) * t, Math.cos(leanPole) * y, poleZ + Math.sin(leanPole) * y + 0.02));
      }
      curves.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 22, r * s, 4));
    };
    for (let i = 0; i < 4; i++) hang(-poleX + (-0.32 + i * 0.2) * s, 2.66, poleX + (-0.32 + i * 0.2) * s, 2.66, 0.3 + (i * 0.37) % 0.5, 0.017);
    hang(-poleX, 2.16, poleX, 2.2, 0.42, 0.024);
    hang(-poleX, 2.1, poleX * 0.1, 2.75, 0.5, 0.014);
    hang(-poleX * 3, 2.7, -poleX, 2.66, 0.2, 0.017);
    hang(poleX, 2.66, poleX * 3, 2.7, 0.2, 0.017);
    this.cables.geometry.dispose();
    this.cables.geometry = merge(curves);

    // Front pavement: stools around a tea table, and pots.
    for (const c of [...this.plants, this.stools, this.tables, this.barrier]) c.clear();
    const seat = (px: number, py: number, hex: number, turn: number): void => {
      const q = at(px, py);
      const t = this.stools.add().place(q.x, 0, q.z).size(s);
      t.heading = turn; t.tintA.setHex(hex);
    };
    const pot = (px: number, py: number, kind: number, hex: number, size = 1): void => {
      const q = at(px, py);
      const t = this.plants[kind]!.add().place(q.x, 0, q.z).size(s * size);
      t.heading = px; t.tintA.setHex(hex);
    };
    const y = bands.lot.y + bands.lot.h - Math.max(2, Math.min(24, spare * 0.3));
    const { w } = bands;
    if (spare > 30) {
      const q = at(w * 0.24, y);
      this.tables.add().place(q.x, 0, q.z).size(s);
      seat(w * 0.24 - 32, y + 3, 0xe5372c, 0.2); seat(w * 0.24 + 32, y - 3, 0x2f7fd6, -0.15);
      pot(w - 26, y, 1, 0xd9764a); pot(w - 62, y + 5, 2, 0x4b84b8, 0.9); pot(w * 0.52, y + 3, 0, 0xd9764a); pot(w * 0.52 + 32, y + 6, 1, 0xf3e6cf, 0.85);
      seat(w * 0.7, y + 2, 0xe5372c, 0.4);
      pot(12, y + 2, 0, 0x4b84b8);
    }
    // Beside the lot, when there is room outside the curb.
    const margin = w / 2 - (cols / 2 + CURB) * stage.cellPx;
    if (margin > 34) {
      for (const [k, side] of [[0, -1], [1, 1], [2, -1], [3, 1]] as const) {
        const z = stage.toScreen(0, 0, (k - 1.5) * (rows / 4)).y;
        pot(w / 2 + side * (w / 2 - margin * 0.5), z, k % 3, k % 2 ? 0xd9764a : 0x4b84b8);
      }
    }
    // Pots at the house fronts.
    const doorstep = bands.queue.y + bands.queue.h * 0.47;
    pot(w * 0.47, doorstep, 1, 0xd9764a, 0.8); pot(w * 0.965, doorstep + 5, 0, 0x4b84b8, 0.85);
    this.flush();
  }

  /** Stand the barrier between the second and the third passenger. */
  placeBarrier(x: number, z: number, size: number): void {
    this.barrier.clear();
    this.barrier.add().place(x, 0, z).size(size);
    this.barrier.flush();
  }

  private flush(): void {
    for (const c of [...this.houses, ...this.plants, this.stools, this.tables, this.poles]) c.flush();
  }
}

function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const position: number[] = [], normal: number[] = [], index: number[] = [];
  for (const g of list) {
    const base = position.length / 3;
    position.push(...(g.getAttribute('position').array as Float32Array));
    normal.push(...(g.getAttribute('normal').array as Float32Array));
    for (const i of g.getIndex()!.array) index.push(base + i);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  out.setIndex(index);
  return out;
}
