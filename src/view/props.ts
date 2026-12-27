import type * as THREE from 'three';
import { ball, block, carve, cone, drum, egg, melt, pair, ring, spin, stick } from './sdf.ts';
import { buildToy, type ToyPart } from './toy.ts';

/* ---------- Obstacles: exactly one cell each, always inside the lot ---------- */

/** Sugarcane juice cart: glass box, steel roller, a bundle of cane and a little striped roof. */
export function buildCart(): THREE.BufferGeometry {
  const parts: ToyPart[] = [
    { sdf: block(0, 0.27, 0, 0.37, 0.12, 0.25, 0.05), color: 0x36b0a0, step: 0.05 },
    { sdf: block(0, 0.405, 0, 0.39, 0.025, 0.27, 0.02), color: 0xf7ecd2, step: 0.045 },
    { sdf: pair(drum(0.24, 0.11, 0.2, 'z', 0.11, 0.035, 0.03)), color: 0x443a42, step: 0.04 },
    { sdf: pair(drum(0.24, 0.11, 0.235, 'z', 0.055, 0.02, 0.012)), color: 0xf7ecd2, step: 0.03 },
    { sdf: pair(stick(0.33, 0.42, -0.2, 0.33, 0.82, -0.2, 0.02)), color: 0xf7ecd2, step: 0.034 },
    // Press.
    { sdf: block(-0.16, 0.5, 0.02, 0.13, 0.09, 0.12, 0.03), color: 0xe5574a, step: 0.04 },
    { sdf: drum(-0.16, 0.6, 0.07, 'x', 0.048, 0.12, 0.02), color: 0xd8d4cc, gloss: 0.85, step: 0.03 },
    { sdf: drum(-0.16, 0.6, -0.03, 'x', 0.048, 0.12, 0.02), color: 0xd8d4cc, gloss: 0.85, step: 0.03 },
    { sdf: ring(-0.31, 0.56, 0.02, 'x', 0.08, 0.016), color: 0x443a42, step: 0.026 },
    // Glasses of juice, limes.
    ...[[0.06, 0.15], [0.17, 0.17], [0.28, 0.15]].map(([x, z]): ToyPart => ({ sdf: cone(x!, 0.43, z!, 0.03, 0.54, 0.043, 0.01), color: 0xd9e36a, step: 0.028 })),
    { sdf: melt(0.01, ball(0.1, 0.455, 0.05, 0.032), ball(0.17, 0.455, 0.045, 0.032), ball(0.135, 0.5, 0.045, 0.032)), color: 0x7dbb3c, step: 0.026 },
    // Cane.
    ...[[-0.02, 0.45, 0], [0.05, 0.45, 0.02], [0.015, 0.505, 0.01]].map(([y, h, t], i): ToyPart => ({
      sdf: stick(-0.36, h!, -0.13 + y! * 1.1, 0.36, h! + t!, -0.13 + y! * 1.1, 0.03), color: i === 2 ? 0xa9c94a : 0x8db53d, step: 0.034,
    })),
  ];
  for (let i = 0; i < 6; i++) {
    const x = -0.35 + i * 0.14;
    parts.push({ sdf: spin(block(x, 0.83, -0.13, 0.0705, 0.022, 0.16, 0.012), 'x', 0.3, 0, 0.85, -0.2), color: i % 2 ? 0xfff6e2 : 0xe5574a, step: 0.04 });
  }
  return buildToy(parts, { step: 0.045 });
}

/** A round street tree in a brick ring, short enough not to cover the bay behind it. */
export function buildTree(): THREE.BufferGeometry {
  // Separate clumps in three greens: light on top, deep underneath.
  const clump = (x: number, y: number, z: number, r: number, color: number): ToyPart => ({ sdf: egg(x, y, z, r, r * 0.88, r), color, step: 0.05 });
  const parts: ToyPart[] = [
    { sdf: carve(drum(0, 0.085, 0, 'y', 0.4, 0.085, 0.035), drum(0, 0.15, 0, 'y', 0.29, 0.08, 0.01), 0.01), color: 0xf1e2c8, step: 0.045 },
    { sdf: drum(0, 0.07, 0, 'y', 0.31, 0.05, 0.01), color: 0x7a5038, step: 0.05 },
    { sdf: melt(0.05, stick(0, 0.05, 0, 0.0, 0.42, 0.02, 0.075, 0.06), stick(0, 0.12, 0.02, 0.11, 0.09, 0.12, 0.04), stick(0, 0.12, 0.02, -0.11, 0.09, 0.1, 0.04)), color: 0xa8744d, step: 0.04 },
    clump(0.19, 0.46, -0.03, 0.155, 0x4f8f35), clump(-0.2, 0.46, -0.05, 0.16, 0x4f8f35), clump(0, 0.45, -0.2, 0.15, 0x4f8f35),
    clump(0.13, 0.55, 0.08, 0.15, 0x6fae3f), clump(-0.13, 0.55, 0.09, 0.155, 0x6fae3f), clump(0.02, 0.57, -0.1, 0.17, 0x6fae3f),
    clump(0.01, 0.67, 0.02, 0.15, 0x97cb52),
  ];
  for (const [x, y, z] of [[0.2, 0.67, 0.13], [-0.2, 0.67, 0.14], [0.07, 0.79, 0.07], [-0.09, 0.78, -0.02], [0.02, 0.62, 0.2], [0.3, 0.55, 0.02], [-0.32, 0.55, 0.0]] as const) {
    parts.push({ sdf: ball(x, y, z, 0.036), color: 0xffe3ec, step: 0.028 });
  }
  return buildToy(parts, { step: 0.045 });
}

/** A dog asleep in a curl, on its favourite piece of cardboard. */
export function buildDog(): THREE.BufferGeometry {
  const FUR = 0xe0a15a, CREAM = 0xfff0d8, INK = 0x3a2a30;
  return buildToy([
    { sdf: block(0, 0.012, 0.01, 0.41, 0.012, 0.33, 0.01), color: 0xcaa06a, step: 0.05 },
    { sdf: melt(0.12, egg(0.06, 0.16, -0.06, 0.27, 0.145, 0.2), egg(0.23, 0.14, 0.05, 0.13, 0.12, 0.13)), color: FUR, step: 0.045 },
    { sdf: melt(0.05, stick(0.28, 0.08, 0.12, 0.08, 0.075, 0.215, 0.055, 0.045), stick(0.08, 0.075, 0.215, -0.05, 0.08, 0.2, 0.045, 0.03)), color: CREAM, step: 0.036 },
    { sdf: melt(0.06, egg(-0.2, 0.19, 0.07, 0.155, 0.135, 0.15), egg(-0.24, 0.135, 0.2, 0.082, 0.06, 0.075)), color: FUR, step: 0.038 },
    { sdf: egg(-0.245, 0.125, 0.225, 0.066, 0.045, 0.062), color: CREAM, step: 0.03 },
    { sdf: egg(-0.25, 0.157, 0.28, 0.03, 0.023, 0.02), color: INK, gloss: 0.4, step: 0.022 },
    { sdf: melt(0.02, spin(egg(-0.33, 0.24, 0.03, 0.05, 0.085, 0.045), 'z', 0.7, -0.33, 0.24, 0.03), spin(egg(-0.08, 0.25, 0.02, 0.05, 0.085, 0.045), 'z', -0.7, -0.08, 0.25, 0.02)), color: 0xa56a38, step: 0.032 },
    { sdf: stick(-0.305, 0.208, 0.195, -0.262, 0.2, 0.215, 0.011), color: INK, step: 0.018 },
    { sdf: stick(-0.17, 0.215, 0.205, -0.128, 0.222, 0.19, 0.011), color: INK, step: 0.018 },
  ], { step: 0.04 });
}

/* ---------- Street dressing: always outside the curb ---------- */

export function buildStool(): THREE.BufferGeometry {
  // Tint A colours it.
  return buildToy([
    { sdf: melt(0.03, block(0, 0.27, 0, 0.16, 0.03, 0.16, 0.03), block(0, 0.235, 0, 0.145, 0.03, 0.145, 0.02)), color: 0xffffff, tint: 1 },
    { sdf: drum(0, 0.302, 0, 'y', 0.035, 0.006, 0.003), color: 0x6b4a4a, step: 0.025 },
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]): ToyPart => ({ sdf: stick(0.12 * x!, 0.24, 0.12 * z!, 0.155 * x!, 0.03, 0.155 * z!, 0.032, 0.03), color: 0xffffff, tint: 1 })),
  ], { step: 0.042 });
}

export function buildTeaTable(): THREE.BufferGeometry {
  return buildToy([
    { sdf: block(0, 0.33, 0, 0.27, 0.028, 0.2, 0.025), color: 0x3f8fd0 },
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]): ToyPart => ({ sdf: stick(0.21 * x!, 0.31, 0.14 * z!, 0.23 * x!, 0.03, 0.17 * z!, 0.03), color: 0x3f8fd0 })),
    { sdf: melt(0.02, cone(-0.12, 0.36, -0.03, 0.075, 0.5, 0.055, 0.02), ball(-0.12, 0.52, -0.03, 0.02), stick(-0.05, 0.4, -0.03, 0.0, 0.47, -0.03, 0.018)), color: 0xf7ecd2, step: 0.03 },
    { sdf: cone(0.09, 0.36, 0.08, 0.026, 0.45, 0.036, 0.008), color: 0xd9973c, step: 0.026 },
    { sdf: cone(0.18, 0.36, -0.03, 0.026, 0.45, 0.036, 0.008), color: 0xd9973c, step: 0.026 },
  ], { step: 0.045 });
}

/** Pot plants: broad leaves, a flowering bush and a snake plant. */
export function buildPlant(kind: 0 | 1 | 2): THREE.BufferGeometry {
  const pot: ToyPart[] = [
    { sdf: melt(0.02, cone(0, 0.0, 0, 0.11, 0.2, 0.155, 0.02), ring(0, 0.2, 0, 'y', 0.145, 0.024)), color: 0xffffff, tint: 1 },
    { sdf: drum(0, 0.19, 0, 'y', 0.135, 0.015, 0.008), color: 0x6e4a35 },
  ];
  if (kind === 0) {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2, r = 0.17 + (i % 2) * 0.05, y = 0.36 + (i % 3) * 0.06;
      pot.push({ sdf: spin(egg(Math.cos(a) * r, y, Math.sin(a) * r, 0.115, 0.022, 0.085), 'z', Math.cos(a) * -0.5, Math.cos(a) * r, y, 0), color: i % 2 ? 0x3f8f4c : 0x57a94f, step: 0.034 });
    }
    pot.push({ sdf: egg(0, 0.5, 0, 0.09, 0.03, 0.12), color: 0x6fbf55, step: 0.034 });
    pot.push({ sdf: stick(0, 0.18, 0, 0, 0.46, 0, 0.025), color: 0x4a7d3a });
  } else if (kind === 1) {
    pot.push({ sdf: melt(0.08, ball(0, 0.36, 0, 0.17), ball(0.11, 0.31, 0.07, 0.11), ball(-0.12, 0.32, 0.05, 0.11), ball(0, 0.32, -0.11, 0.11)), color: 0x5f9e43 });
    for (const [x, y, z] of [[0.05, 0.53, 0.03], [-0.1, 0.46, 0.09], [0.15, 0.41, 0.11], [0.0, 0.42, 0.18], [-0.18, 0.38, 0.04], [0.09, 0.45, -0.12], [-0.05, 0.5, -0.08]] as const) {
      pot.push({ sdf: ball(x, y, z, 0.045), color: 0xf0609a, step: 0.032 });
    }
  } else {
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05, r = 0.06 + (i % 2) * 0.02, lean = 0.05 + (i % 3) * 0.03;
      pot.push({ sdf: stick(Math.cos(a) * r, 0.18, Math.sin(a) * r, Math.cos(a) * (r + lean), 0.5 + (i % 3) * 0.06, Math.sin(a) * (r + lean), 0.042, 0.012), color: i % 2 ? 0xb9cf5a : 0x6fae4f, step: 0.034 });
    }
  }
  return buildToy(pot, { step: 0.044 });
}

/** One narrow tube house. Tint A is the wall, tint B the awning stripe, tint C the shutters. */
export function buildHouse(kind: 0 | 1 | 2): THREE.BufferGeometry {
  const W = 0.82;
  const p: ToyPart[] = [
    { sdf: block(0, 1.5, -0.3, W, 1.5, 0.3, 0.06), color: 0xffffff, tint: 1, step: 0.11 },
    { sdf: block(0, 1.28, 0.02, W + 0.02, 0.05, 0.06, 0.03), color: 0xfff3dc, step: 0.07 },
    { sdf: block(0, 2.95, 0.02, W + 0.04, 0.08, 0.08, 0.04), color: 0xfff3dc, step: 0.08 },
    { sdf: block(0, 0.03, 0.05, W, 0.04, 0.1, 0.02), color: 0xd9c4a6, step: 0.07 },
    // Shop front.
    { sdf: block(0, 0.52, -0.02, 0.66, 0.48, 0.06, 0.02), color: 0x5b3f3c, step: 0.09 },
    { sdf: pair(block(0.69, 0.55, 0.03, 0.05, 0.52, 0.05, 0.03)), color: 0xfff3dc, step: 0.06 },
  ];
  if (kind === 0) {
    // Shelves of goods.
    const colors = [0xffc94a, 0xe5574a, 0x57b3d8, 0x7dbb3c, 0xf7ecd2, 0xe77fa0];
    for (let row = 0; row < 2; row++) {
      p.push({ sdf: block(0, 0.2 + row * 0.3, 0.06, 0.6, 0.022, 0.06, 0.012), color: 0xc98f57, step: 0.055 });
      for (let i = 0; i < 6; i++) p.push({ sdf: block(-0.48 + i * 0.19, 0.29 + row * 0.3, 0.07, 0.07, 0.07, 0.045, 0.025), color: colors[(i + row * 2) % 6]!, step: 0.045 });
    }
  } else if (kind === 1) {
    // Rolled-down shutter, half open door.
    for (let i = 0; i < 7; i++) p.push({ sdf: block(-0.2, 0.98 - i * 0.125, 0.035, 0.42, 0.055, 0.025, 0.025), color: i % 2 ? 0xffffff : 0xe6e0e0, tint: 3, step: 0.06 });
    p.push({ sdf: block(0.46, 0.42, 0.04, 0.17, 0.4, 0.025, 0.03), color: 0xffffff, tint: 3, step: 0.06 });
    p.push({ sdf: ball(0.35, 0.42, 0.075, 0.025), color: 0xffd24a, step: 0.03 });
  } else {
    // Counter with a steaming pot and bowls.
    p.push({ sdf: block(-0.12, 0.22, 0.13, 0.48, 0.2, 0.11, 0.04), color: 0xc98f57, step: 0.06 });
    p.push({ sdf: block(-0.12, 0.435, 0.13, 0.5, 0.025, 0.13, 0.02), color: 0xf7ecd2, step: 0.055 });
    p.push({ sdf: melt(0.02, drum(-0.34, 0.56, 0.12, 'y', 0.12, 0.1, 0.03), ring(-0.34, 0.66, 0.12, 'y', 0.115, 0.018)), color: 0xd8d4cc, gloss: 0.8, step: 0.04 });
    for (let i = 0; i < 3; i++) p.push({ sdf: cone(-0.05 + i * 0.16, 0.46, 0.14, 0.035, 0.53, 0.068, 0.01), color: i === 1 ? 0x57b3d8 : 0xffffff, step: 0.034 });
  }
  // Striped awning.
  for (let i = 0; i < 8; i++) {
    const x = -0.7 + i * 0.2;
    p.push({ sdf: melt(0.03, spin(block(x, 1.12, 0.2, 0.101, 0.026, 0.23, 0.02), 'x', 0.55, 0, 1.18, 0.02), egg(x, 0.985, 0.4, 0.1, 0.07, 0.03)), color: i % 2 ? 0xfff6e2 : 0xffffff, tint: i % 2 ? 0 : 2, step: 0.052 });
  }
  // First floor: windows with shutters, or a balcony.
  if (kind === 1) {
    p.push({ sdf: block(0, 1.62, 0.14, 0.62, 0.035, 0.16, 0.03), color: 0xfff3dc, step: 0.06 });
    p.push({ sdf: block(0, 2.1, 0.0, 0.3, 0.42, 0.03, 0.03), color: 0x6b8fa3, gloss: 0.5, step: 0.07 });
    p.push({ sdf: pair(block(0.42, 2.1, 0.03, 0.11, 0.42, 0.025, 0.02)), color: 0xffffff, tint: 3, step: 0.06 });
    p.push({ sdf: stick(-0.6, 1.92, 0.28, 0.6, 1.92, 0.28, 0.025), color: 0x4a3f45, step: 0.05 });
    for (let i = 0; i < 9; i++) p.push({ sdf: stick(-0.58 + i * 0.145, 1.66, 0.28, -0.58 + i * 0.145, 1.92, 0.28, 0.016), color: 0x4a3f45, step: 0.04 });
    p.push({ sdf: melt(0.05, ball(-0.4, 1.78, 0.2, 0.1), ball(-0.26, 1.76, 0.22, 0.09)), color: 0x5f9e43, step: 0.05 });
  } else {
    for (const x of kind === 0 ? [-0.38, 0.38] : [0]) {
      p.push({ sdf: block(x, 2.08, 0.0, 0.19, 0.3, 0.03, 0.03), color: 0x6b8fa3, gloss: 0.5, step: 0.06 });
      p.push({ sdf: block(x, 1.75, 0.05, 0.27, 0.03, 0.06, 0.02), color: 0xfff3dc, step: 0.05 });
      for (const s of [-1, 1]) p.push({ sdf: block(x + s * 0.24, 2.08, 0.035, 0.055, 0.31, 0.02, 0.018), color: 0xffffff, tint: 3, step: 0.05 });
    }
  }
  return buildToy(p, { step: 0.07, shade: 1.1, coarse: 1.12 });
}

/** Concrete lamp post with its nest of cables. */
export function buildPole(): THREE.BufferGeometry {
  const p: ToyPart[] = [
    { sdf: stick(0, 0, 0, 0, 3.1, 0, 0.085, 0.06), color: 0xcdbfae, step: 0.07 },
    { sdf: block(0, 2.55, 0, 0.42, 0.035, 0.04, 0.02), color: 0x8a6f5c, step: 0.055 },
    { sdf: block(0, 2.15, 0.04, 0.3, 0.03, 0.035, 0.02), color: 0x8a6f5c, step: 0.055 },
    { sdf: block(0.02, 1.62, 0.1, 0.13, 0.17, 0.07, 0.03), color: 0x9fb0b5, step: 0.05 },
  ];
  for (const x of [-0.36, -0.2, 0.2, 0.36]) p.push({ sdf: melt(0.02, drum(x, 2.61, 0, 'y', 0.035, 0.035, 0.015), ball(x, 2.66, 0, 0.026)), color: 0xf2e6d8, step: 0.03 });
  for (let i = 0; i < 4; i++) p.push({ sdf: spin(ring(0.05 - i * 0.03, 2.02 - i * 0.05, 0.13, 'z', 0.14 + i * 0.03, 0.022), 'x', 0.12 * i, 0, 2.02 - i * 0.05, 0.13), color: 0x3a3238, step: 0.034 });
  return buildToy(p, { step: 0.06 });
}

/** Barrier gate: a stubby post and a striped arm that points away from the camera. */
export function buildBarrier(): THREE.BufferGeometry {
  const p: ToyPart[] = [
    { sdf: block(0, 0.24, 0.32, 0.12, 0.24, 0.12, 0.05), color: 0xf2a02c, step: 0.05 },
    { sdf: block(0, 0.5, 0.32, 0.09, 0.05, 0.09, 0.03), color: 0x4a3f45, step: 0.045 },
    { sdf: ball(0, 0.59, 0.32, 0.055), color: 0xff4a36, glow: 0.5, step: 0.035 },
  ];
  for (let i = 0; i < 6; i++) p.push({ sdf: block(0, 0.42, 0.2 - i * 0.17, 0.055, 0.05, 0.0855, 0.02), color: i % 2 ? 0xe5372c : 0xfff6e2, step: 0.04 });
  return buildToy(p, { step: 0.05 });
}

/** Puff of dust or exhaust: a soft plastic cloud. */
export function buildPuff(): THREE.BufferGeometry {
  return buildToy([{ sdf: melt(0.3, ball(0, 0, 0, 0.36), ball(0.28, 0.06, 0.05, 0.25), ball(-0.27, 0.0, 0.08, 0.27), ball(0.03, 0.24, -0.04, 0.26)), color: 0xffffff, tint: 1 }], { step: 0.14, ground: false });
}
