import * as THREE from 'three';

/** A flat picture lying on the ground: contact shadow, headlight beam, arrow, highlight. */
export class Decal {
  x = 0; z = 0; y = 0;
  w = 1; h = 1;
  /** Turn around the vertical axis, same convention as bikes. */
  heading = 0;
  readonly color = new THREE.Color(1, 1, 1);
  alpha = 1;
  /** Cell of the decal sheet. */
  readonly art: number;
  constructor(art: number, hex = 0xffffff, alpha = 1) { this.art = art; this.color.setHex(hex); this.alpha = alpha; }
  at(x: number, z: number): this { this.x = x; this.z = z; return this; }
  size(w: number, h = w): this { this.w = w; this.h = h; return this; }
}

/** Every ground decal in one draw call, painted in the order of its layers. */
export class DecalLayer {
  readonly mesh: THREE.InstancedMesh;
  private readonly items = new Set<Decal>();
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly art: THREE.InstancedBufferAttribute;
  private readonly capacity: number;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(texture: THREE.Texture, capacity: number, order: number, lift: number) {
    this.capacity = capacity;
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.art = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    g.setAttribute('iTint', this.tint);
    g.setAttribute('iArt', this.art);
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { map: { value: texture } },
      vertexShader: /* glsl */ `
        attribute vec4 iTint; attribute float iArt; varying vec4 vTint; varying vec2 vUv;
        void main(){
          vTint = iTint;
          vUv = vec2((uv.x + mod(iArt, 4.)) / 4., (uv.y + 1. - floor(iArt / 4.)) / 2.);
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map; varying vec4 vTint; varying vec2 vUv;
        void main(){
          gl_FragColor = vec4(vTint.rgb, vTint.a * texture2D(map, vUv).a);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.InstancedMesh(g, material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.position.y = lift;
    this.mesh.count = 0;
  }

  add(d: Decal): Decal { this.items.add(d); return d; }
  remove(d: Decal): void { this.items.delete(d); }
  clear(): void { this.items.clear(); }

  flush(): void {
    let n = 0;
    for (const d of this.items) {
      if (d.alpha <= 0.003 || n >= this.capacity) continue;
      this.q.setFromAxisAngle(this.up, d.heading);
      this.mesh.setMatrixAt(n, this.m.compose(this.p.set(d.x, d.y, d.z), this.q, this.s.set(d.w, 1, d.h)));
      this.tint.setXYZW(n, d.color.r, d.color.g, d.color.b, d.alpha);
      this.art.setX(n, d.art);
      n++;
    }
    this.mesh.count = n;
    if (n === 0) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.tint.needsUpdate = true;
    this.art.needsUpdate = true;
  }
}
