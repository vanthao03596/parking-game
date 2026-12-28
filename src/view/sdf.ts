/**
 * A tiny signed-distance-field modelling kit. Shapes are functions returning the distance to their
 * surface; blending them gives the soft, moulded look of vinyl toys without any imported model.
 */
export type Box = [number, number, number, number, number, number];
export interface Sdf {
  (x: number, y: number, z: number): number;
  box: Box;
}

const make = (f: (x: number, y: number, z: number) => number, box: Box): Sdf => Object.assign(f, { box });
const grow = (b: Box, k: number): Box => [b[0] - k, b[1] - k, b[2] - k, b[3] + k, b[4] + k, b[5] + k];
const join = (a: Box, b: Box): Box => [
  Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]),
  Math.max(a[3], b[3]), Math.max(a[4], b[4]), Math.max(a[5], b[5]),
];

export const ball = (cx: number, cy: number, cz: number, r: number): Sdf =>
  make((x, y, z) => Math.hypot(x - cx, y - cy, z - cz) - r, [cx - r, cy - r, cz - r, cx + r, cy + r, cz + r]);

export const egg = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): Sdf =>
  make((x, y, z) => {
    const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz;
    const k0 = Math.hypot(px, py, pz);
    const k1 = Math.hypot(px / rx, py / ry, pz / rz);
    return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  }, [cx - rx, cy - ry, cz - rz, cx + rx, cy + ry, cz + rz]);

/** Box with half sizes and rounded edges. */
export const block = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, r = 0.03): Sdf =>
  make((x, y, z) => {
    const qx = Math.abs(x - cx) - hx + r, qy = Math.abs(y - cy) - hy + r, qz = Math.abs(z - cz) - hz + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
  }, [cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz]);

/** Rounded stick from a to b, optionally tapering. */
export const stick = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, r2 = r): Sdf => {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = dx * dx + dy * dy + dz * dz || 1e-9;
  const m = Math.max(r, r2);
  return make((x, y, z) => {
    const px = x - ax, py = y - ay, pz = z - az;
    const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / len));
    return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (r + (r2 - r) * t);
  }, grow(join([ax, ay, az, ax, ay, az], [bx, by, bz, bx, by, bz]), m));
};

export type Axis = 'x' | 'y' | 'z';

/** Rounded disc or cylinder around an axis. */
export const drum = (cx: number, cy: number, cz: number, axis: Axis, radius: number, half: number, r = 0.02): Sdf => {
  const hx = axis === 'x' ? half : radius, hy = axis === 'y' ? half : radius, hz = axis === 'z' ? half : radius;
  return make((x, y, z) => {
    const px = x - cx, py = y - cy, pz = z - cz;
    const radial = axis === 'x' ? Math.hypot(py, pz) : axis === 'y' ? Math.hypot(px, pz) : Math.hypot(px, py);
    const along = Math.abs(axis === 'x' ? px : axis === 'y' ? py : pz);
    const qr = radial - radius + r, qa = along - half + r;
    return Math.hypot(Math.max(qr, 0), Math.max(qa, 0)) + Math.min(Math.max(qr, qa), 0) - r;
  }, [cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz]);
};

export const ring = (cx: number, cy: number, cz: number, axis: Axis, radius: number, tube: number): Sdf => {
  const o = radius + tube;
  const hx = axis === 'x' ? tube : o, hy = axis === 'y' ? tube : o, hz = axis === 'z' ? tube : o;
  return make((x, y, z) => {
    const px = x - cx, py = y - cy, pz = z - cz;
    const radial = axis === 'x' ? Math.hypot(py, pz) : axis === 'y' ? Math.hypot(px, pz) : Math.hypot(px, py);
    const along = axis === 'x' ? px : axis === 'y' ? py : pz;
    return Math.hypot(radial - radius, along) - tube;
  }, [cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz]);
};

/** Cone around the y axis from radius r0 at y0 to r1 at y1. */
export const cone = (cx: number, y0: number, cz: number, r0: number, y1: number, r1: number, round = 0.02): Sdf => {
  const h = (y1 - y0) / 2, my = (y0 + y1) / 2, a = r0 - round, b = r1 - round;
  const hh = h - round, k2x = b - a, k2y = 2 * hh, k2 = k2x * k2x + k2y * k2y, m = Math.max(r0, r1);
  return make((x, y, z) => {
    const qx = Math.hypot(x - cx, z - cz), qy = y - my;
    const cax = qx - Math.min(qx, qy < 0 ? a : b), cay = Math.abs(qy) - hh;
    const t = Math.min(1, Math.max(0, ((b - qx) * k2x + (hh - qy) * k2y) / k2));
    const cbx = qx - b + k2x * t, cby = qy - hh + k2y * t;
    const s = cbx < 0 && cay < 0 ? -1 : 1;
    return s * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby)) - round;
  }, [cx - m, Math.min(y0, y1), cz - m, cx + m, Math.max(y0, y1), cz + m]);
};

/** Melt shapes together over a distance k. */
export const melt = (k: number, ...s: Sdf[]): Sdf =>
  make((x, y, z) => {
    let d = s[0]!(x, y, z);
    for (let i = 1; i < s.length; i++) {
      const e = s[i]!(x, y, z);
      const h = Math.max(k - Math.abs(d - e), 0) / k;
      d = Math.min(d, e) - h * h * k * 0.25;
    }
    return d;
  }, grow(s.map((q) => q.box).reduce(join), k * 0.25));

/** Carve b out of a with a soft lip. */
export const carve = (a: Sdf, b: Sdf, k = 0.02): Sdf =>
  make((x, y, z) => {
    const d = a(x, y, z), e = -b(x, y, z);
    const h = Math.max(k - Math.abs(d - e), 0) / k;
    return Math.max(d, e) + h * h * k * 0.25;
  }, a.box);

/** Keep only what is inside both. */
export const overlap = (a: Sdf, b: Sdf, k = 0.02): Sdf =>
  make((x, y, z) => {
    const d = a(x, y, z), e = b(x, y, z);
    const h = Math.max(k - Math.abs(d - e), 0) / k;
    return Math.max(d, e) + h * h * k * 0.25;
  }, [
    Math.max(a.box[0], b.box[0]), Math.max(a.box[1], b.box[1]), Math.max(a.box[2], b.box[2]),
    Math.min(a.box[3], b.box[3]), Math.min(a.box[4], b.box[4]), Math.min(a.box[5], b.box[5]),
  ]);

/** Hollow a shape out to a skin of the given thickness. */
export const shell = (a: Sdf, thickness: number): Sdf => make((x, y, z) => Math.abs(a(x, y, z)) - thickness, grow(a.box, thickness));

/** Rotate around an axis through a pivot. */
export const spin = (a: Sdf, axis: Axis, angle: number, px = 0, py = 0, pz = 0): Sdf => {
  const c = Math.cos(angle), s = Math.sin(angle);
  const back = (x: number, y: number, z: number): [number, number, number] => {
    const X = x - px, Y = y - py, Z = z - pz;
    if (axis === 'x') return [x, Y * c + Z * s + py, -Y * s + Z * c + pz];
    if (axis === 'y') return [X * c - Z * s + px, y, X * s + Z * c + pz];
    return [X * c + Y * s + px, -X * s + Y * c + py, z];
  };
  const fwd = (x: number, y: number, z: number): [number, number, number] => {
    const X = x - px, Y = y - py, Z = z - pz;
    if (axis === 'x') return [x, Y * c - Z * s + py, Y * s + Z * c + pz];
    if (axis === 'y') return [X * c + Z * s + px, y, -X * s + Z * c + pz];
    return [X * c - Y * s + px, X * s + Y * c + py, z];
  };
  const b = a.box;
  let box: Box | null = null;
  for (let i = 0; i < 8; i++) {
    const [x, y, z] = fwd(b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]);
    box = box ? join(box, [x, y, z, x, y, z]) : [x, y, z, x, y, z];
  }
  return make((x, y, z) => { const p = back(x, y, z); return a(p[0], p[1], p[2]); }, box!);
};

export const shift = (a: Sdf, dx: number, dy: number, dz: number): Sdf => {
  const b = a.box;
  return make((x, y, z) => a(x - dx, y - dy, z - dz), [b[0] + dx, b[1] + dy, b[2] + dz, b[3] + dx, b[4] + dy, b[5] + dz]);
};

/** Both the shape and its mirror image across x = 0. */
export const pair = (a: Sdf): Sdf => {
  const b = a.box;
  const m = Math.max(Math.abs(b[0]), Math.abs(b[3]));
  return make((x, y, z) => Math.min(a(x, y, z), a(-x, y, z)), [-m, b[1], b[2], m, b[4], b[5]]);
};

export interface RawMesh { position: number[]; normal: number[]; index: number[] }

/** Naive surface nets, then each vertex is slid onto the true surface so that coarse grids still look smooth. */
export function polygonise(sdf: Sdf, step: number): RawMesh {
  const b = grow(sdf.box, step * 1.5);
  const nx = Math.max(2, Math.ceil((b[3] - b[0]) / step)) + 1;
  const ny = Math.max(2, Math.ceil((b[4] - b[1]) / step)) + 1;
  const nz = Math.max(2, Math.ceil((b[5] - b[2]) / step)) + 1;
  const at = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
  const field = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    field[at(i, j, k)] = sdf(b[0] + i * step, b[1] + j * step, b[2] + k * step);
  }
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const cell = new Int32Array(nx * ny * nz).fill(-1);
  const e = step * 0.05;

  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) if (field[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]! < 0) mask |= 1 << c;
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let c = 0; c < 8; c++) for (let a = 0; a < 3; a++) {
      const o = c | (1 << a);
      if (o === c || ((mask >> c) & 1) === ((mask >> o) & 1)) continue;
      const f0 = field[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]!;
      const f1 = field[at(i + (o & 1), j + ((o >> 1) & 1), k + (o >> 2))]!;
      const t = f0 / (f0 - f1);
      sx += (c & 1) + (a === 0 ? t : 0);
      sy += ((c >> 1) & 1) + (a === 1 ? t : 0);
      sz += (c >> 2) + (a === 2 ? t : 0);
      n++;
    }
    let x = b[0] + (i + sx / n) * step, y = b[1] + (j + sy / n) * step, z = b[2] + (k + sz / n) * step;
    let gx = 0, gy = 1, gz = 0;
    for (let pass = 0; pass < 3; pass++) {
      const d = sdf(x, y, z);
      gx = sdf(x + e, y, z) - sdf(x - e, y, z);
      gy = sdf(x, y + e, z) - sdf(x, y - e, z);
      gz = sdf(x, y, z + e) - sdf(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1;
      gx /= l; gy /= l; gz /= l;
      if (pass === 2) break;
      const move = Math.max(-step * 0.5, Math.min(step * 0.5, d));
      x -= gx * move; y -= gy * move; z -= gz * move;
    }
    cell[at(i, j, k)] = position.length / 3;
    position.push(x, y, z);
    normal.push(gx, gy, gz);
  }

  const quad = (a: number, c: number, d: number, f: number, flip: boolean): void => {
    if (a < 0 || c < 0 || d < 0 || f < 0) return;
    if (flip) index.push(a, d, c, a, f, d); else index.push(a, c, d, a, d, f);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const inside = field[at(i, j, k)]! < 0;
    if (inside !== field[at(i + 1, j, k)]! < 0) quad(cell[at(i, j - 1, k - 1)]!, cell[at(i, j, k - 1)]!, cell[at(i, j, k)]!, cell[at(i, j - 1, k)]!, !inside);
    if (inside !== field[at(i, j + 1, k)]! < 0) quad(cell[at(i - 1, j, k - 1)]!, cell[at(i - 1, j, k)]!, cell[at(i, j, k)]!, cell[at(i, j, k - 1)]!, !inside);
    if (inside !== field[at(i, j, k + 1)]! < 0) quad(cell[at(i - 1, j - 1, k)]!, cell[at(i, j - 1, k)]!, cell[at(i, j, k)]!, cell[at(i - 1, j, k)]!, !inside);
  }
  return { position, normal, index };
}
