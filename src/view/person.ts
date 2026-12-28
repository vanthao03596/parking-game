import type * as THREE from 'three';
import { ball, block, carve, cone, egg, melt, overlap, pair, ring, spin, stick } from './sdf.ts';
import { buildToy, type RigShader, type ToyPart } from './toy.ts';

/** Movable parts. People face +z, towards the camera. */
const HEAD = 1, ARM_L = 2, ARM_R = 3, LEG_L = 4, LEG_R = 5, EXTRA_A = 6, EXTRA_B = 7;

/** Faces in the expression sheet, in atlas order. */
export const FACE = { calm: 0, happy: 1, impatient: 2, shocked: 3, laughing: 4, crying: 5, dizzy: 6, smug: 7 } as const;

/** Pose slots of `Puppet.pose` for people. */
export const POSE = { headX: 0, headZ: 1, armLx: 2, armRx: 3, armLz: 4, armRz: 5, sit: 6, extra: 7 } as const;

export const personRig: RigShader = {
  pose: /* glsl */ `
    // Extras are optional pieces: 1 shows the ponytail, 2 the backpack, 3 both.
    if (part > 5.5 && part < 6.5 && (iPoseB.w < .5 || iPoseB.w > 1.5 && iPoseB.w < 2.5)) p = vec3(0., .7, 0.);
    if (part > 6.5 && iPoseB.w < 1.5) p = vec3(0., .4, 0.);
    if (part > .5 && part < 1.5 || part > 5.5 && part < 6.5) turn(p, n, vec3(0., .56, 0.), ry(iMark.y) * rx(iPoseA.x) * rz(iPoseA.y));
    if (part > 1.5 && part < 2.5) turn(p, n, vec3(.15, .48, 0.), rz(iPoseB.x) * rx(iPoseA.z));
    if (part > 2.5 && part < 3.5) turn(p, n, vec3(-.15, .48, 0.), rz(iPoseB.y) * rx(iPoseA.w));
    if (part > 3.5 && part < 5.5) turn(p, n, vec3(part < 4.5 ? .075 : -.075, .24, 0.), rz((part < 4.5 ? .55 : -.55) * iPoseB.z) * rx(-1.25 * iPoseB.z));`,
  // Both pictures are sampled for every pixel and masked afterwards: sampling inside a branch breaks mipmapping.
  decal: /* glsl */ `
    // Face, projected onto the front of the head.
    vec2 f = clamp(vec2(vLocal.x / .5 + .5, (vLocal.y - .53) / .4), 0., 1.);
    vec4 face = texture2D(tFaces, vec2((f.x + mod(floor(vMark.w), 4.)) / 4., (f.y + 1. - floor(vMark.w / 4.)) / 2.));
    float onFace = step(.5, vPart) * step(vPart, 1.5) * step(vSurface.y, -.5) * smoothstep(.1, .25, vLocalN.z);
    diffuseColor.rgb = mix(diffuseColor.rgb, face.rgb, face.a * onFace);
    // Symbol on the helmet, up front where the camera sees it best.
    vec3 d = vLocal - vec3(0., .845, 0.);
    vec2 q = vec2(d.x, dot(d, vec3(0., .5, -.866)) + .012) / .158;
    vec4 badge = texture2D(tMarks, vec2((clamp(q.x * .5 + .5, .01, .99) + max(vMark.x, 0.)) / 4., q.y * .5 + .5));
    float onHelmet = step(.5, vPart) * step(vPart, 1.5) * step(-.5, vMark.x) * step(.9, vLocal.y) * step(.5, dot(vLocalN, vec3(0., .866, .5))) * step(dot(q, q), 1.);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(1., .97, .9), vTintA * vTintA * .16 + .012, badge.r), badge.a * onHelmet);`,
};

export type Outfit = 'rider' | 'attendant' | 'uncle' | 'auntie' | 'grandma';

const SKIN = 0xf2b98a, SHOE = 0x6b4a3a, HAIR = 0x3a2a2c, STEEL = 0xd8d2c4;

export function buildPerson(outfit: Outfit): THREE.BufferGeometry {
  const rider = outfit === 'rider';
  const stout = outfit === 'attendant' || outfit === 'uncle';
  const shirt: Partial<ToyPart> = rider ? { color: 0xffffff, tint: 2 }
    : { color: { attendant: 0x4a8f9e, uncle: 0xf7f0e2, auntie: 0xe77fa0, grandma: 0x9a6bb0 }[outfit] };
  const bottoms: Partial<ToyPart> = rider ? { color: 0xffffff, tint: 3 }
    : { color: { attendant: 0x5b4b3f, uncle: 0x3f7fc0, auntie: 0xe77fa0, grandma: 0x4b3b52 }[outfit] };
  const w = stout ? 0.185 : 0.155;
  const parts: ToyPart[] = [];
  const add = (sdf: ToyPart['sdf'], color: number, part = 0, more: Partial<ToyPart> = {}): void => { parts.push({ sdf, color, part, ...more }); };

  // Body: one bean from hips to neck.
  add(melt(0.1, egg(0, 0.33, 0, w, 0.15, 0.13), egg(0, 0.46, 0, w * 0.82, 0.1, 0.105)), 0xffffff, 0, shirt);
  add(egg(0, 0.255, 0, w * 0.97, 0.075, 0.128), 0xffffff, 0, bottoms);
  for (const [side, leg] of [[1, LEG_L], [-1, LEG_R]] as const) {
    add(stick(0.075 * side, 0.24, 0, 0.08 * side, 0.1, 0, 0.068, 0.062), 0xffffff, leg, bottoms);
    add(egg(0.085 * side, 0.052, 0.035, 0.066, 0.052, 0.095), outfit === 'uncle' || outfit === 'grandma' ? 0x4fa4c8 : SHOE, leg);
  }
  const sleeve = outfit === 'uncle' ? { color: SKIN } : shirt;
  for (const [side, arm] of [[1, ARM_L], [-1, ARM_R]] as const) {
    add(stick(0.145 * side, 0.475, 0, 0.225 * side, 0.36, 0.02, 0.055, 0.05), 0xffffff, arm, sleeve);
    add(melt(0.03, stick(0.225 * side, 0.36, 0.02, 0.25 * side, 0.285, 0.035, 0.04), ball(0.253 * side, 0.27, 0.04, 0.056)), SKIN, arm);
  }

  // Head. `gloss: -1` marks the skin that carries the painted face.
  add(melt(0.05, egg(0, 0.755, 0, 0.262, 0.222, 0.235), pair(egg(0.255, 0.72, 0, 0.045, 0.06, 0.04))), SKIN, HEAD, { gloss: -1 });
  add(ball(0, 0.705, 0.238, 0.032), 0xeaa477, HEAD, { step: 0.022 });

  if (rider) {
    // A solid dome with the face cut out; the hidden inside is dropped when meshing.
    const dome = carve(egg(0, 0.845, -0.015, 0.312, 0.262, 0.298), block(0, 0.6, 0.24, 0.42, 0.265, 0.27, 0.07), 0.03);
    add(overlap(dome, block(0, 0.98, 0, 0.5, 0.3, 0.5, 0.03), 0.03), 0xffffff, HEAD, { tint: 1 });
    add(spin(overlap(egg(0, 0.875, 0.2, 0.25, 0.034, 0.17), block(0, 0.87, 0.31, 0.4, 0.1, 0.17, 0.01), 0.02), 'x', 0.05, 0, 0.87, 0.2), 0xcfc4c4, HEAD, { tint: 1, step: 0.034 });
    add(pair(stick(0.262, 0.76, 0.02, 0.12, 0.55, 0.11, 0.015)), 0x3b3540, HEAD, { step: 0.024 });
    add(melt(0.08, egg(0, 0.62, -0.25, 0.085, 0.12, 0.08), egg(0, 0.5, -0.3, 0.05, 0.1, 0.05)), HAIR, EXTRA_A);
    add(melt(0.06, block(0, 0.4, -0.18, 0.125, 0.135, 0.075, 0.06), block(0, 0.35, -0.255, 0.08, 0.06, 0.03, 0.03)), 0xffe2a8, EXTRA_B, { tint: 1 });
  } else if (outfit === 'attendant') {
    // Floppy bucket hat, whistle, bib and a book of tickets.
    add(melt(0.04, spin(cone(0, 0.88, 0, 0.275, 1.08, 0.19, 0.05), 'x', -0.3, 0, 0.85, 0), spin(cone(0, 0.85, 0, 0.4, 0.92, 0.285, 0.03), 'x', -0.3, 0, 0.85, 0)), 0x8a9a4b, HEAD);
    add(spin(ring(0, 0.93, 0, 'y', 0.262, 0.022), 'x', -0.3, 0, 0.85, 0), 0x6a7838, HEAD, { step: 0.03 });
    add(overlap(egg(0, 0.74, 0, 0.285, 0.21, 0.25), block(0, 0.72, -0.14, 0.4, 0.12, 0.17, 0.02), 0.02), HAIR, HEAD);
    add(overlap(egg(0, 0.4, 0, 0.198, 0.175, 0.146), block(0, 0.42, 0.13, 0.12, 0.1, 0.1, 0.02), 0.01), 0xff9d2e, 0, { step: 0.028 });
    add(block(0, 0.425, 0.142, 0.085, 0.014, 0.018, 0.008), 0xfff3c9, 0, { step: 0.02 });
    add(ball(0.03, 0.5, 0.135, 0.028), STEEL, 0, { gloss: 0.8, step: 0.02 });
    add(spin(block(-0.27, 0.25, 0.09, 0.06, 0.08, 0.018, 0.012), 'x', -0.5, 0, 0.25, 0.09), 0xfff6dc, ARM_R, { step: 0.024 });
    add(spin(block(-0.27, 0.318, 0.06, 0.063, 0.018, 0.024, 0.01), 'x', -0.5, 0, 0.25, 0.09), 0xe8483a, ARM_R, { step: 0.02 });
    add(pair(melt(0.02, stick(0.02, 0.667, 0.245, 0.085, 0.652, 0.225, 0.022, 0.012))), HAIR, HEAD, { step: 0.02 });
  } else if (outfit === 'uncle') {
    add(overlap(egg(0, 0.79, -0.015, 0.288, 0.242, 0.262), block(0, 0.88, -0.12, 0.4, 0.17, 0.22, 0.04), 0.04), HAIR, HEAD);
    add(melt(0.05, egg(0.02, 0.985, 0.02, 0.16, 0.045, 0.12), egg(0.1, 0.96, 0.09, 0.09, 0.035, 0.07)), HAIR, HEAD, { step: 0.028 });
  } else if (outfit === 'auntie') {
    const hair = carve(egg(0, 0.785, -0.015, 0.302, 0.262, 0.278), block(0, 0.62, 0.25, 0.232, 0.27, 0.27, 0.1), 0.04);
    add(hair, 0x4a2f2a, HEAD, { step: 0.034 });
    add(melt(0.03, ball(0, 1.03, -0.07, 0.1), egg(0, 0.98, -0.05, 0.08, 0.05, 0.08)), 0x4a2f2a, HEAD);
    add(ring(0, 0.985, -0.06, 'y', 0.07, 0.02), 0xffd23f, HEAD, { step: 0.024 });
    for (const [x, y, z] of [[0.07, 0.42, 0.105], [-0.08, 0.36, 0.112], [0.01, 0.3, 0.13], [-0.02, 0.47, 0.095], [0.1, 0.32, 0.095]] as const) add(ball(x, y, z, 0.022), 0xffe9a8, 0, { step: 0.018 });
  } else {
    add(overlap(egg(0, 0.77, -0.015, 0.29, 0.245, 0.262), block(0, 0.76, -0.15, 0.4, 0.22, 0.2, 0.04), 0.04), 0xd9d6d2, HEAD);
    // Conical leaf hat, pushed back so that the face stays visible.
    add(spin(cone(0, 0.87, 0, 0.42, 1.14, 0.03, 0.02), 'x', -0.55, 0, 0.88, 0), 0xf3dfa4, HEAD);
    add(spin(ring(0, 0.955, 0, 'y', 0.295, 0.016), 'x', -0.55, 0, 0.88, 0), 0xd9b96a, HEAD, { step: 0.026 });
  }
  return buildToy(parts, { step: 0.042, coarse: 1.18 });
}

