import { MAP } from "@giang-ho/core";
import * as THREE from "three";
import type { TerrainData } from "../map-data";
import { MIST_PARS, env } from "./atmosphere";

export const WATER_LEVEL = -0.12;

/** Một tấm phẳng phủ cả bản đồ. Đất che phần không phải nước. */
export function createWater(data: TerrainData): THREE.Mesh {
  const n = MAP.size + 1;
  // Độ sâu 0..2 ô, để vẽ bọt sát bờ và màu đậm dần ra giữa dòng
  const px = new Uint8Array(n * n * 4);
  data.height.forEach((h, i) => px.fill(Math.round(THREE.MathUtils.clamp((WATER_LEVEL - h) / 2, 0, 1) * 255), i * 4, i * 4 + 4));
  const depth = new THREE.DataTexture(px, n, n);
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  depth.needsUpdate = true;

  const geo = new THREE.PlaneGeometry(MAP.size, MAP.size).rotateX(-Math.PI / 2).translate(MAP.size / 2, WATER_LEVEL, MAP.size / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...env, uDepth: { value: depth }, uDeep: { value: new THREE.Color(0x1f6f86) }, uShallow: { value: new THREE.Color(0x6fc0b4) }, uFoam: { value: new THREE.Color(0xeef4e6) } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      ${MIST_PARS}
      uniform sampler2D uDepth;
      uniform vec3 uDeep, uShallow, uFoam;
      void main() {
        float d = texture2D(uDepth, (vWorld.xz + 0.5) / (uSize + 1.0)).r;
        float a = texture2D(uNoise, vWorld.xz / 17.0 + vec2(uTime * 0.012, uTime * 0.007)).r;
        float b = texture2D(uNoise, vWorld.zx / 11.0 - vec2(uTime * 0.010, uTime * 0.013)).r;
        vec3 col = mix(uShallow, uDeep, smoothstep(0.05, 0.75, d + (a - 0.5) * 0.25));
        float detail = 1.0 - uFar;
        float wave = sin(d * 34.0 - uTime * 1.5 + a * 5.0);
        float foam = smoothstep(0.55, 0.9, wave) * (1.0 - smoothstep(0.03, 0.34, d)) * 0.55 + (1.0 - smoothstep(0.0, 0.06, d)) * 0.6;
        // Gợn nước: đường mảnh nơi hai lớp nhiễu giao nhau
        float glint = (1.0 - smoothstep(0.0, 0.022, abs(a - b))) * smoothstep(0.25, 0.6, d) * 0.26;
        col = mix(col, uFoam, clamp((foam + glint) * detail, 0.0, 1.0));
        gl_FragColor = vec4(applyMist(col), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.matrixAutoUpdate = false;
  return mesh;
}
