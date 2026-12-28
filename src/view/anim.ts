export const clamp01 = (k: number): number => (k < 0 ? 0 : k > 1 ? 1 : k);
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const smooth = (k: number): number => k * k * (3 - 2 * k);
export const sine = (k: number): number => 0.5 - 0.5 * Math.cos(Math.PI * k);
export const unsine = (e: number): number => Math.acos(1 - 2 * clamp01(e)) / Math.PI;
export const outBack = (k: number): number => { const q = k - 1; return 1 + 2.7 * q * q * q + 1.7 * q * q; };
/** 0 → 1 → 0. */
export const hump = (k: number): number => Math.sin(Math.PI * clamp01(k));

interface Clip { start: number; length: number; step: ((k: number) => void) | null; done: (() => void) | null }

/** Every animation in the world runs on this clock, so moves can be queued exactly behind one another. */
export class Timeline {
  now = 0;
  /** When everything scheduled so far will be over. */
  end = 0;
  private clips: Clip[] = [];

  play(start: number, length: number, step: (k: number) => void, done: (() => void) | null = null): void {
    this.clips.push({ start, length, step, done });
    this.end = Math.max(this.end, start + length);
  }

  /** Dust, sparkles and gags: they run on the clock but nothing ever waits for them. */
  decorate(start: number, length: number, step: (k: number) => void, done: (() => void) | null = null): void {
    this.clips.push({ start, length, step, done });
  }

  at(time: number, run: () => void): void {
    this.clips.push({ start: time, length: 0, step: null, done: run });
    this.end = Math.max(this.end, time);
  }

  clear(): void { this.clips = []; this.end = this.now; }

  tick(dt: number): void {
    this.now += dt;
    const { now } = this;
    const due = this.clips;
    this.clips = [];
    // Earliest first, so that after a slow frame everything still happens in order.
    due.sort((a, b) => a.start - b.start);
    for (let i = 0; i < due.length; i++) {
      const c = due[i]!;
      if (c.start > now) { this.clips.push(c); continue; }
      const k = c.length > 0 ? clamp01((now - c.start) / c.length) : 1;
      c.step?.(k);
      if (k < 1) this.clips.push(c); else c.done?.();
    }
  }
}

/** A drive along straight legs joined by rounded corners. */
export class Route {
  readonly length: number;
  private readonly xs: number[] = [];
  private readonly zs: number[] = [];
  private readonly at: number[] = [];
  x = 0; z = 0; heading = 0;
  /** Signed turn rate, used to lean into corners. */
  turn = 0;

  constructor(points: readonly (readonly [number, number])[], corner = 0.55) {
    const pts = points.filter((p, i) => i === 0 || Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1]) > 1e-3);
    const push = (x: number, z: number): void => { this.xs.push(x); this.zs.push(z); };
    push(pts[0]![0], pts[0]![1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!, [cx, cz] = pts[i + 1]!;
      const l1 = Math.hypot(bx - ax, bz - az), l2 = Math.hypot(cx - bx, cz - bz);
      const r = Math.min(corner, l1 * 0.5, l2 * 0.5);
      const sx = bx + ((ax - bx) / l1) * r, sz = bz + ((az - bz) / l1) * r;
      const ex = bx + ((cx - bx) / l2) * r, ez = bz + ((cz - bz) / l2) * r;
      for (let k = 0; k <= 8; k++) {
        const t = k / 8, u = 1 - t;
        push(u * u * sx + 2 * u * t * bx + t * t * ex, u * u * sz + 2 * u * t * bz + t * t * ez);
      }
    }
    const last = pts[pts.length - 1]!;
    push(last[0], last[1]);
    let total = 0;
    this.at.push(0);
    for (let i = 1; i < this.xs.length; i++) {
      total += Math.hypot(this.xs[i]! - this.xs[i - 1]!, this.zs[i]! - this.zs[i - 1]!);
      this.at.push(total);
    }
    this.length = total;
  }

  private locate(d: number): number {
    let i = 1;
    while (i < this.at.length - 1 && this.at[i]! < d) i++;
    while (i > 1 && this.at[i]! - this.at[i - 1]! < 1e-6) i--;
    return i;
  }

  private bearing(d: number): number {
    const i = this.locate(d);
    return Math.atan2(-(this.xs[i]! - this.xs[i - 1]!), -(this.zs[i]! - this.zs[i - 1]!));
  }

  /** Move to a distance along the route and fill in x, z, heading and turn. */
  sample(distance: number): this {
    const d = Math.min(this.length, Math.max(0, distance));
    const i = this.locate(d);
    const a = this.at[i - 1]!, b = this.at[i]!;
    const t = b > a ? (d - a) / (b - a) : 0;
    this.x = lerp(this.xs[i - 1]!, this.xs[i]!, t);
    this.z = lerp(this.zs[i - 1]!, this.zs[i]!, t);
    // Average the bearing over a wheelbase so that corners look driven, not snapped.
    const h0 = this.bearing(Math.max(0, d - 0.16)), h1 = this.bearing(Math.min(this.length, d + 0.16));
    const diff = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0));
    this.heading = h0 + diff / 2;
    this.turn = diff;
    return this;
  }
}
