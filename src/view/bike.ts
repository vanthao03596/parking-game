import type * as THREE from 'three';
import { block, carve, drum, egg, melt, overlap, pair, ring, shift, spin, stick } from './sdf.ts';
import { buildToy, type RigShader, type ToyPart } from './toy.ts';

/** Movable parts of the scooter. The nose points to −z. */
const FRONT = 1, REAR_WHEEL = 2, FRONT_WHEEL = 3, MIRRORS = 4;

/** Where a rider sits, relative to the bike. */
export const SEAT = { y: 0.47, z: 0.1 };

export const bikeRig: RigShader = {
  // iPoseA: steering, rear wheel wobble, front wheel wobble, mirror rattle.
  pose: /* glsl */ `
    if (part > 1.5 && part < 2.5) turn(p, n, vec3(0., .15, .25), ry(iPoseA.y) * rz(iPoseA.y * .6));
    if (part > 3.5) turn(p, n, vec3(0., .6, -.16), rz(iPoseA.w) * rx(iPoseA.w * .7));
    if (part > 2.5 && part < 3.5) turn(p, n, vec3(0., .15, -.29), ry(iPoseA.z) * rz(iPoseA.z * .6));
    if (part > .5 && part < 1.5 || part > 2.5) turn(p, n, vec3(0., .4, -.2), ry(iPoseA.x));`,
  // The symbol sits on the seat and always reads upright, whichever way the bike faces.
  decal: /* glsl */ `
    vec2 q = (vLocal.xz - vec2(0., .158)) / .178;
    float co = cos(vMark.y), si = sin(vMark.y);
    q = vec2(q.x * co + q.y * si, -q.x * si + q.y * co);
    vec4 badge = texture2D(tMarks, vec2((clamp(q.x * .5 + .5, .01, .99) + max(vMark.x, 0.)) / 4., .5 - q.y * .5));
    float onSeat = step(vPart, .5) * step(.35, vLocalN.y) * step(-.5, vMark.x) * step(dot(q, q), 1.);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(1., .97, .9), vTintA * vTintA * .16 + .012, badge.r), badge.a * onSeat);`,
};

const RUBBER = 0x3b3540, HUB = 0xf6ecd8, STEEL = 0xc9c6c0, DARK = 0x4a3f45, LAMP = 0xfff0b8, TAIL = 0xff5a3c;

function wheel(z: number, part: number): ToyPart[] {
  return [
    { sdf: ring(0, 0.15, z, 'x', 0.092, 0.06), color: RUBBER, part, step: 0.04 },
    { sdf: drum(0, 0.15, z, 'x', 0.07, 0.066, 0.02), color: HUB, part, step: 0.038 },
  ];
}

export function buildBike(): THREE.BufferGeometry {
  // One plump shell: rounded haunches, a dip for the feet and a tall leg shield.
  const haunch = melt(0.12,
    egg(0, 0.31, 0.19, 0.225, 0.17, 0.245),
    egg(0, 0.35, 0.34, 0.15, 0.1, 0.12),
    block(0, 0.33, 0.06, 0.15, 0.12, 0.06, 0.05),
  );
  const shield = spin(block(0, 0.36, -0.17, 0.205, 0.205, 0.045, 0.045), 'x', -0.24, 0, 0.2, -0.16);
  const floor = block(0, 0.185, -0.03, 0.175, 0.045, 0.2, 0.04);
  const arch = ring(0, 0.15, 0.25, 'x', 0.01, 0.175);
  const shell = carve(melt(0.1, haunch, floor, shield), arch, 0.03);

  const fender = carve(
    overlap(egg(0, 0.17, -0.295, 0.125, 0.205, 0.215), block(0, 0.34, -0.3, 0.3, 0.17, 0.4, 0.01), 0.05),
    drum(0, 0.15, -0.29, 'x', 0.158, 0.085, 0.03), 0.02,
  );
  const nose = melt(0.09, egg(0, 0.555, -0.2, 0.13, 0.085, 0.105), stick(0, 0.4, -0.23, 0, 0.55, -0.2, 0.075));

  const parts: ToyPart[] = [
    { sdf: shell, color: 0xffffff, tint: 1, step: 0.044 },
    // Seat: same paint, a shade deeper, so the bike still reads as one colour from above.
    { sdf: melt(0.05, egg(0, 0.475, 0.17, 0.172, 0.055, 0.215), egg(0, 0.5, 0.33, 0.12, 0.045, 0.07)), color: 0xd2c8c8, tint: 1, step: 0.04 },
    { sdf: block(0, 0.232, -0.05, 0.13, 0.012, 0.115, 0.012), color: DARK, step: 0.04 },
    { sdf: egg(0, 0.35, 0.445, 0.085, 0.05, 0.035), color: TAIL, glow: 0.25, step: 0.028 },
    { sdf: melt(0.04, stick(0.17, 0.13, 0.12, 0.185, 0.16, 0.42, 0.034, 0.046), stick(0.12, 0.14, 0.05, 0.17, 0.13, 0.14, 0.025)), color: STEEL, gloss: 0.8, step: 0.03 },
    { sdf: shift(ring(0, 0.4, 0.44, 'z', 0.1, 0.016), 0, 0.02, -0.02), color: STEEL, gloss: 0.8, step: 0.024 },

    { sdf: fender, color: 0xffffff, tint: 1, part: FRONT, step: 0.038 },
    { sdf: nose, color: 0xffffff, tint: 1, part: FRONT, step: 0.038 },
    { sdf: pair(stick(0.05, 0.57, -0.185, 0.235, 0.6, -0.125, 0.024)), color: STEEL, gloss: 0.7, part: FRONT, step: 0.026 },
    { sdf: pair(stick(0.2, 0.595, -0.135, 0.29, 0.605, -0.1, 0.043)), color: DARK, part: FRONT, step: 0.038 },
    // Oversized headlight that bulges upward, so that it shows even when the bike faces away.
    { sdf: ring(0, 0.575, -0.3, 'z', 0.112, 0.026), color: STEEL, gloss: 0.85, part: FRONT, step: 0.03 },
    { sdf: egg(0, 0.575, -0.32, 0.115, 0.115, 0.1), color: LAMP, glow: 0.85, part: FRONT, step: 0.034 },

    { sdf: pair(stick(0.17, 0.59, -0.14, 0.215, 0.72, -0.15, 0.014)), color: STEEL, gloss: 0.7, part: MIRRORS, step: 0.022 },
    { sdf: pair(spin(egg(0.225, 0.745, -0.15, 0.066, 0.05, 0.026), 'x', -0.5, 0, 0.745, -0.15)), color: 0xffffff, tint: 1, part: MIRRORS, step: 0.026 },
    { sdf: pair(spin(egg(0.225, 0.748, -0.137, 0.05, 0.036, 0.022), 'x', -0.5, 0, 0.745, -0.15)), color: 0xdff2ff, gloss: 0.7, part: MIRRORS, step: 0.024 },
    ...wheel(0.25, REAR_WHEEL),
    ...wheel(-0.29, FRONT_WHEEL),
  ];
  // Wider than life: these are toys.
  return buildToy(parts, { coarse: 1.17 }).scale(1.12, 1, 0.96);
}

