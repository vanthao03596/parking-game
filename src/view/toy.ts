import * as THREE from 'three';
import { polygonise, type Sdf } from './sdf.ts';

/** One moulded piece of a toy. */
export interface ToyPart {
  sdf: Sdf;
  /** sRGB hex. For tinted parts this multiplies the instance colour, so white means "exactly the tint". */
  color: number;
  /** Which movable part of the rig it belongs to. */
  part?: number;
  /** 0 keeps `color`; 1–3 multiply by the instance's tint A, B or C. */
  tint?: 0 | 1 | 2 | 3;
  glow?: number;
  /** 0 matte plastic … 1 polished metal. */
  gloss?: number;
  /** Mesh resolution. Small details want small steps. */
  step?: number;
}

export interface ToyOptions {
  step?: number;
  /** Let the ground darken the lower parts a little. */
  ground?: boolean;
  /** Strength of the baked ambient occlusion. */
  shade?: number;
  /** Scales every step: above 1 means fewer triangles. */
  coarse?: number;
}

/**
 * Mesh a list of parts into one geometry with everything a single shared material needs baked into
 * the vertices: colour, part number, tint channel, glow, gloss and soft occlusion in the creases.
 */
export function buildToy(parts: ToyPart[], { step = 0.035, ground = true, shade = 1, coarse = 1 }: ToyOptions = {}): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const mat: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  const near = (s: Sdf, x: number, y: number, z: number, limit: number): number => {
    const b = s.box;
    const dx = Math.max(b[0] - x, 0, x - b[3]), dy = Math.max(b[1] - y, 0, y - b[4]), dz = Math.max(b[2] - z, 0, z - b[5]);
    return dx + dy + dz > limit ? limit : s(x, y, z);
  };
  parts.forEach((p, me) => {
    const raw = polygonise(p.sdf, (p.step ?? step) * coarse);
    const base = position.length / 3;
    const buried = new Uint8Array(raw.position.length / 3);
    c.setHex(p.color, THREE.SRGBColorSpace);
    for (let i = 0; i < raw.position.length; i += 3) {
      const x = raw.position[i]!, y = raw.position[i + 1]!, z = raw.position[i + 2]!;
      const nx = raw.normal[i]!, ny = raw.normal[i + 1]!, nz = raw.normal[i + 2]!;
      for (let o = 0; o < parts.length; o++) {
        // Only parts that move together may hide each other's surfaces.
        if (o !== me && (parts[o]!.part ?? 0) === (p.part ?? 0) && near(parts[o]!.sdf, x, y, z, 1) < -0.012) { buried[i / 3] = 1; break; }
      }
      let occ = 0;
      let w = 0.5;
      for (let s = 1; s <= 4; s++) {
        const r = 0.03 * s * s * 0.55 + 0.012;
        const sx = x + nx * r, sy = y + ny * r, sz = z + nz * r;
        let d = ground ? Math.min(r, sy + 0.01) : r;
        for (const o of parts) d = Math.min(d, near(o.sdf, sx, sy, sz, r));
        occ += (w * (r - Math.max(d, 0))) / r;
        w *= 0.8;
      }
      const ao = 1 - Math.min(0.72, occ * 0.42 * shade);
      position.push(x, y, z);
      normal.push(nx, ny, nz);
      // Creases go warm rather than grey, which keeps bright plastic looking bright.
      color.push(c.r * ao, c.g * Math.pow(ao, 1.18), c.b * Math.pow(ao, 1.28));
      mat.push(p.part ?? 0, p.tint ?? 0, p.glow ?? 0, p.gloss ?? 0);
    }
    for (let i = 0; i < raw.index.length; i += 3) {
      const a = raw.index[i]!, b = raw.index[i + 1]!, d = raw.index[i + 2]!;
      if (buried[a] && buried[b] && buried[d]) continue;
      index.push(base + a, base + b, base + d);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute('aMat', new THREE.Float32BufferAttribute(mat, 4));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** GLSL that poses the movable parts and paints decals for one kind of toy. */
export interface RigShader {
  /** Edits `p` and `n` in place. Can read `part`, `iPoseA`, `iPoseB` and `iMark`. */
  pose: string;
  /** Edits `diffuseColor`. Can read `vPart`, `vLocal`, `vLocalN`, `vTintA`, `vMark`, `tMarks` and `tFaces`. */
  decal: string;
}

const PARS_VERTEX = /* glsl */ `
attribute vec3 color;
attribute vec4 aMat;
varying vec3 vToy;
varying vec2 vSurface;
varying vec3 vLocal;
varying vec3 vLocalN;
flat varying float vPart;
flat varying vec4 vMark;
flat varying vec3 vTintA;
#ifdef USE_INSTANCING
attribute vec3 iTintA;
attribute vec3 iTintB;
attribute vec3 iTintC;
attribute vec4 iPoseA;
attribute vec4 iPoseB;
attribute vec4 iMark;
#endif
mat3 rx(float a){float s=sin(a),c=cos(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}
mat3 ry(float a){float s=sin(a),c=cos(a);return mat3(c,0.,-s,0.,1.,0.,s,0.,c);}
mat3 rz(float a){float s=sin(a),c=cos(a);return mat3(c,s,0.,-s,c,0.,0.,0.,1.);}
void turn(inout vec3 p, inout vec3 n, vec3 pivot, mat3 m){p=m*(p-pivot)+pivot;n=m*n;}
`;

const PARS_POSE = (rig?: RigShader): string => `
void poseToy(inout vec3 p, inout vec3 n, float part){
#ifdef USE_INSTANCING
${rig?.pose ?? ''}
#endif
}
`;

const PARS_FRAGMENT = /* glsl */ `
varying vec3 vToy;
varying vec2 vSurface;
varying vec3 vLocal;
varying vec3 vLocalN;
flat varying float vPart;
flat varying vec4 vMark;
flat varying vec3 vTintA;
uniform sampler2D tMarks;
uniform sampler2D tFaces;
`;

export interface ToyMaterialOptions { rig?: RigShader; marks?: THREE.Texture; faces?: THREE.Texture; ghost?: boolean }

export function toyMaterial({ rig, marks, faces, ghost = false }: ToyMaterialOptions = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.56, metalness: 0 });
  if (ghost) { m.transparent = true; m.opacity = 0.8; }
  m.onBeforeCompile = (s) => {
    s.uniforms.tMarks = { value: marks ?? null };
    s.uniforms.tFaces = { value: faces ?? null };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${PARS_VERTEX}${PARS_POSE(rig)}`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `
        vec3 objectNormal = normal;
        vec3 toyP = position;
        vPart = aMat.x; vLocal = position; vLocalN = normal; vSurface = aMat.zw;
        vToy = color; vMark = vec4(-1., 0., 0., 0.); vTintA = vec3(1.);
        #ifdef USE_INSTANCING
          vToy *= aMat.y < .5 ? vec3(1.) : aMat.y < 1.5 ? iTintA : aMat.y < 2.5 ? iTintB : iTintC;
          vMark = iMark; vTintA = iTintA;
        #endif
        poseToy(toyP, objectNormal, aMat.x);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = toyP;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS_FRAGMENT}`)
      .replace('#include <color_fragment>', /* glsl */ `
        diffuseColor.rgb = vToy;
        ${rig?.decal ?? ''}
        // The fraction of the last slot dims a figure: people further back in the queue stand in shade.
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.2, .17, .24), fract(vMark.w));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .05, .03), vMark.z * .75);
        ${ghost ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), .16);' : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .2, max(vSurface.y, 0.));')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = max(vSurface.y, 0.) * .7;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vToy * vSurface.x + vec3(.9, .02, .01) * vMark.z * .5;');
  };
  m.customProgramCacheKey = () => `toy:${ghost}:${rig?.pose ?? ''}:${rig?.decal ?? ''}`;
  return m;
}

/** Shadow pass twin of `toyMaterial`, so that shadows follow the posed parts. */
export function toyDepthMaterial(rig?: RigShader): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${PARS_VERTEX}${PARS_POSE(rig)}`)
      .replace('#include <begin_vertex>', 'vec3 toyP = position; vec3 toyN = normal; poseToy(toyP, toyN, aMat.x); vec3 transformed = toyP;');
  };
  m.customProgramCacheKey = () => `toy-depth:${rig?.pose ?? ''}`;
  return m;
}

const UP = new THREE.Vector3(0, 1, 0);
const quatA = new THREE.Quaternion();
const quatB = new THREE.Quaternion();
const quatC = new THREE.Quaternion();
const axis = new THREE.Vector3();
const vPos = new THREE.Vector3();
const vScale = new THREE.Vector3();
const matrix = new THREE.Matrix4();

/** One figure or bike inside a `Crowd`. Plain numbers: set them, then the crowd uploads them once per frame. */
export class Puppet {
  x = 0; y = 0; z = 0;
  /** Turn around the vertical axis. */
  heading = 0;
  /** Fall: rotation by `tip` around the ground axis that leans the top towards (tipX, tipZ). */
  tip = 0; tipX = 1; tipZ = 0;
  /** Lean forward or back along its own axis, applied before heading. */
  pitch = 0;
  roll = 0;
  sx = 1; sy = 1; sz = 1;
  shown = true;
  readonly tintA = new THREE.Color(1, 1, 1);
  readonly tintB = new THREE.Color(1, 1, 1);
  readonly tintC = new THREE.Color(1, 1, 1);
  readonly pose = new Float32Array(8);
  /** Symbol index, or -1. */
  mark = -1;
  /** Rig-specific: the upright angle of a bike's symbol, or a person's head turn. */
  aux = 0;
  flash = 0;
  face = 0;
  /** 0 full colour … just under 1 deep shade. */
  dim = 0;

  place(x: number, y: number, z: number): this { this.x = x; this.y = y; this.z = z; return this; }
  size(s: number): this { this.sx = this.sy = this.sz = s; return this; }
  rest(): this { this.tip = 0; this.pitch = 0; this.roll = 0; this.pose.fill(0); this.flash = 0; this.y = 0; return this; }

  compose(out: THREE.Matrix4): THREE.Matrix4 {
    quatA.setFromAxisAngle(UP, this.heading);
    if (this.pitch !== 0) quatA.multiply(quatB.setFromAxisAngle(axis.set(1, 0, 0), this.pitch));
    if (this.roll !== 0) quatA.multiply(quatB.setFromAxisAngle(axis.set(0, 0, 1), this.roll));
    if (this.tip !== 0) quatA.premultiply(quatC.setFromAxisAngle(axis.set(this.tipZ, 0, -this.tipX).normalize(), this.tip));
    return out.compose(vPos.set(this.x, this.y, this.z), quatA, vScale.set(this.sx, this.sy, this.sz));
  }
}

/** Many copies of one toy drawn in a single call, each with its own colours, pose and expression. */
export class Crowd {
  readonly mesh: THREE.InstancedMesh;
  /** A second mesh that shares the same instances, e.g. the depth pre-pass of see-through ghosts. */
  readonly puppets: Puppet[] = [];
  private readonly capacity: number;
  private readonly data: Record<'iTintA' | 'iTintB' | 'iTintC' | 'iPoseA' | 'iPoseB' | 'iMark', THREE.InstancedBufferAttribute>;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number, rig?: RigShader, shadow = true) {
    this.capacity = capacity;
    const own = new THREE.BufferGeometry();
    for (const name of Object.keys(geometry.attributes)) own.setAttribute(name, geometry.getAttribute(name));
    own.setIndex(geometry.getIndex());
    const attr = (size: number): THREE.InstancedBufferAttribute =>
      new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.data = { iTintA: attr(3), iTintB: attr(3), iTintC: attr(3), iPoseA: attr(4), iPoseB: attr(4), iMark: attr(4) };
    for (const [name, a] of Object.entries(this.data)) own.setAttribute(name, a);
    this.mesh = new THREE.InstancedMesh(own, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = shadow;
    if (shadow) this.mesh.customDepthMaterial = toyDepthMaterial(rig);
    this.mesh.count = 0;
  }

  add(): Puppet {
    if (this.puppets.length >= this.capacity) return new Puppet(); // Drawn nowhere, but safe to animate.
    const p = new Puppet();
    this.puppets.push(p);
    return p;
  }

  remove(p: Puppet): void {
    const i = this.puppets.indexOf(p);
    if (i >= 0) this.puppets.splice(i, 1);
  }

  clear(): void { this.puppets.length = 0; }

  /** Copy every visible puppet into the instance buffers. */
  flush(): void {
    const { iTintA, iTintB, iTintC, iPoseA, iPoseB, iMark } = this.data;
    let n = 0;
    for (const p of this.puppets) {
      if (!p.shown) continue;
      this.mesh.setMatrixAt(n, p.compose(matrix));
      iTintA.setXYZ(n, p.tintA.r, p.tintA.g, p.tintA.b);
      iTintB.setXYZ(n, p.tintB.r, p.tintB.g, p.tintB.b);
      iTintC.setXYZ(n, p.tintC.r, p.tintC.g, p.tintC.b);
      iPoseA.setXYZW(n, p.pose[0]!, p.pose[1]!, p.pose[2]!, p.pose[3]!);
      iPoseB.setXYZW(n, p.pose[4]!, p.pose[5]!, p.pose[6]!, p.pose[7]!);
      iMark.setXYZW(n, p.mark, p.aux, p.flash, p.face + Math.min(0.99, p.dim));
      n++;
    }
    this.mesh.count = n;
    if (n === 0) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const a of Object.values(this.data)) a.needsUpdate = true;
  }
}
