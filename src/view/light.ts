import * as THREE from 'three';

/** Soft studio surroundings for reflections: a warm sky, a cream floor and one big window. */
export function studioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(10, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 d;
        void main(){
          vec3 n = normalize(d);
          vec3 c = mix(vec3(.62,.47,.36), vec3(.95,.93,.94), smoothstep(-.35, .35, n.y));
          c = mix(c, vec3(.86,.93,1.08), smoothstep(.35, 1., n.y));
          c += vec3(5.,4.1,3.) * smoothstep(.86, .95, dot(n, normalize(vec3(-.62,.72,.3))));
          c += vec3(1.1,1.15,1.3) * smoothstep(.8, .95, dot(n, normalize(vec3(.75,.5,-.4))));
          gl_FragColor = vec4(c, 1.);
        }`,
    }),
  );
  scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.04);
  pmrem.dispose();
  sky.geometry.dispose();
  sky.material.dispose();
  return target.texture;
}

export const ENVIRONMENT_STRENGTH = 0.36;

/** Late-afternoon sun from the upper left, with enough sky light that shaded paint keeps its hue. */
export function sunlight(): { sun: THREE.DirectionalLight; sky: THREE.HemisphereLight } {
  const sun = new THREE.DirectionalLight(0xffe3bd, 3.1);
  sun.position.set(-5.6, 9, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.001;
  sun.shadow.normalBias = 0.06;
  sun.shadow.radius = 4;
  sun.shadow.intensity = 0.62;
  const sky = new THREE.HemisphereLight(0xeaf0ff, 0xe8b98f, 0.55);
  return { sun, sky };
}
