import * as THREE from 'three';
import { ENVIRONMENT_STRENGTH, studioEnvironment, sunlight } from './light.ts';

/** Screen strips in CSS pixels, from top to bottom. The 3D set is arranged to land exactly in them. */
export interface Bands {
  w: number; h: number;
  top: number;
  queue: { y: number; h: number };
  slots: { y: number; h: number };
  guide: { y: number; h: number };
  lot: { y: number; h: number };
  bottom: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function layoutBands(w: number, h: number, safeTop: number, safeBottom: number, hasGuide: boolean): Bands {
  const top = safeTop + clamp(h * 0.066, 44, 58);
  const bottom = safeBottom + clamp(h * 0.082, 58, 72);
  const queue = clamp(h * 0.12, 74, 118);
  const slots = clamp(h * 0.088, 54, 84);
  const guide = hasGuide ? clamp(h * 0.075, 50, 66) : 0;
  const y1 = top + queue, y2 = y1 + slots, y3 = y2 + guide;
  return {
    w, h, top, bottom,
    queue: { y: top, h: queue }, slots: { y: y1, h: slots }, guide: { y: y2, h: guide },
    lot: { y: y3, h: h - bottom - y3 },
  };
}

/** Degrees above the horizon. Steep enough that no bike hides another, shallow enough to show some volume. */
const ELEVATION = THREE.MathUtils.degToRad(68.5);
/** A long lens: the back row comes out within a few percent of the front row, so it is as easy to hit. */
const FOV = 14;

export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Renderer, light and the one fixed camera. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 200);
  readonly sun: THREE.DirectionalLight;
  bands: Bands = layoutBands(360, 740, 0, 0, false);
  /** On-screen size of one cell at the middle of the lot, in CSS pixels. */
  cellPx = 48;
  /** Everything around the lot grows with the screen by this factor, 1 on a phone. */
  zoom = 1;
  private readonly home = new THREE.Vector3();
  private nudgeAt = -1;
  private nudgeX = 0;
  private nudgeZ = 0;
  private quality = 1;
  private slowFrames = 0;
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly v2 = new THREE.Vector2();
  private readonly v3 = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.scene.background = new THREE.Color(0xcfa885);
    this.scene.environment = studioEnvironment(this.renderer);
    this.scene.environmentIntensity = ENVIRONMENT_STRENGTH;
    const { sun, sky } = sunlight();
    this.sun = sun;
    this.scene.add(sun, sun.target, sky);
  }

  /** After a lost graphics context everything is uploaded again by itself, except the pre-filtered reflections. */
  relight(): void { this.scene.environment = studioEnvironment(this.renderer); }

  private get pixelRatio(): number { return Math.max(1, Math.min(devicePixelRatio || 1, 2) * this.quality); }

  /** Size the canvas and place the camera so that a rows × cols lot fills its strip of the screen. */
  fit(bands: Bands, rows: number, cols: number): void {
    this.bands = bands;
    const { w, h, lot } = bands;
    this.zoom = clamp(Math.min(w / 380, h / 760), 1, 1.8);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    const rowScale = Math.sin(ELEVATION);
    this.cellPx = Math.min((w - 10) / cols, (lot.h - 8) / ((rows + 0.5) * rowScale));
    const distance = h / (2 * this.cellPx * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    this.home.set(0, Math.sin(ELEVATION) * distance, Math.cos(ELEVATION) * distance);
    this.camera.aspect = w / h;
    this.camera.near = distance * 0.5;
    this.camera.far = distance * 1.6;
    this.camera.position.copy(this.home);
    this.camera.lookAt(0, 0, 0);
    // Spare height goes mostly below the lot, where the pavement scene is.
    const spare = Math.max(0, lot.h - (rows + 0.5) * rowScale * this.cellPx);
    const middleY = lot.y + lot.h / 2 - spare * 0.2;
    // Lens shift, not a camera move, brings the lot to its strip, so perspective never changes with layout.
    this.camera.setViewOffset(w, h, 0, h / 2 - middleY, w, h);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    // Tight shadow frustum around what the camera sees.
    const reach = Math.max(w, h) / this.cellPx / 2 + 1.5;
    const middle = this.groundAt(w / 2, h / 2);
    this.sun.target.position.copy(middle);
    this.sun.position.copy(middle).add(new THREE.Vector3(-5.6, 9, 2.6).multiplyScalar(1.6));
    const s = this.sun.shadow.camera;
    s.left = s.bottom = -reach; s.right = s.top = reach; s.near = 2; s.far = 40;
    s.updateProjectionMatrix();
  }

  /** Ground point under a screen position. */
  groundAt(px: number, py: number, out = new THREE.Vector3()): THREE.Vector3 {
    this.v2.set((px / this.bands.w) * 2 - 1, 1 - (py / this.bands.h) * 2);
    this.ray.setFromCamera(this.v2, this.camera);
    return this.ray.ray.intersectPlane(this.plane, out) ?? out.set(0, 0, 0);
  }

  /** Screen position of a world point, in CSS pixels. */
  toScreen(x: number, y: number, z: number): { x: number; y: number } {
    this.v3.set(x, y, z).project(this.camera);
    return { x: ((this.v3.x + 1) / 2) * this.bands.w, y: ((1 - this.v3.y) / 2) * this.bands.h };
  }

  /** A brief knock of the camera, for big topples only. */
  nudge(now: number, dx: number, dz: number, strength: number): void {
    if (reducedMotion()) return;
    this.nudgeAt = now;
    this.nudgeX = dx * strength;
    this.nudgeZ = dz * strength;
  }

  render(now: number): void {
    const t = (now - this.nudgeAt) / 0.28;
    const k = this.nudgeAt >= 0 && t < 1 ? Math.sin(t * Math.PI * 3) * (1 - t) * (1 - t) : 0;
    this.camera.position.set(this.home.x + this.nudgeX * k, this.home.y, this.home.z + this.nudgeZ * k);
    this.renderer.render(this.scene, this.camera);
  }

  /** Trade sharpness for speed when a phone cannot keep up. Never goes back up, to avoid flicker. */
  watchFrameTime(ms: number): void {
    this.slowFrames = ms > 21 && ms < 120 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 0.5);
    if (this.slowFrames < 45 || this.quality <= 0.55) return;
    this.slowFrames = 0;
    this.quality *= 0.82;
    if (this.quality < 0.7) this.sun.shadow.mapSize.set(1024, 1024);
    this.renderer.setPixelRatio(this.pixelRatio);
  }
}
