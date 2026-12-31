import { MAP } from "@giang-ho/core";
import * as THREE from "three";
import { biomeOf, filledRegions } from "./biomes";

/** Màu sương, cũng là màu nền ngoài rìa bản đồ. */
export const MIST = 0xd5dccb;

/** Nhiễu lặp được 128 x 128, dùng cho sương trôi và mặt nước. */
function noiseTexture(): THREE.DataTexture {
  const n = 128;
  const acc = new Float32Array(n * n);
  let seed = 9;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let cells = 4, amp = 1; cells <= 32; cells *= 2, amp *= 0.5) {
    const g = Float32Array.from({ length: cells * cells }, rnd);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = (x / n) * cells, v = (y / n) * cells;
        const x0 = Math.floor(u), y0 = Math.floor(v);
        const sx = (u - x0) ** 2 * (3 - 2 * (u - x0)), sy = (v - y0) ** 2 * (3 - 2 * (v - y0));
        const at = (i: number, j: number) => g[(j % cells) * cells + (i % cells)]!;
        const top = at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx;
        const bot = at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx;
        acc[y * n + x]! += amp * (top * (1 - sy) + bot * sy);
      }
  }
  const lo = Math.min(...acc), hi = Math.max(...acc);
  const px = new Uint8Array(n * n * 4);
  acc.forEach((v, i) => px.fill(Math.round(((v - lo) / (hi - lo)) * 255), i * 4, i * 4 + 4));
  const t = new THREE.DataTexture(px, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Màu từng vùng, dùng để tô lãnh thổ khi nhìn từ xa. */
function regionTexture(): THREE.DataTexture {
  const ids = filledRegions();
  const px = new Uint8Array(ids.length * 4);
  const c = new THREE.Color();
  ids.forEach((id, i) => {
    c.setHex(biomeOf(id).tint, THREE.LinearSRGBColorSpace);
    px.set([c.r * 255, c.g * 255, c.b * 255, 255], i * 4);
  });
  const t = new THREE.DataTexture(px, MAP.nav, MAP.nav);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Số khoảng trống cho quân mở được cùng lúc */
export const GLADES = 16;

/** Biến dùng chung cho mọi vật liệu trong cảnh. */
export const env = {
  uTime: { value: 0 },
  /** 0 = nhìn gần, 1 = nhìn toàn bản đồ */
  uFar: { value: 0 },
  uCamDist: { value: 100 },
  uSize: { value: MAP.size },
  uMist: { value: new THREE.Color(MIST) },
  uNoise: { value: null as THREE.DataTexture | null },
  uRegions: { value: null as THREE.DataTexture | null },
  /** Những khoảng cây phải thấp xuống để lộ quân: x, z, bán kính, đã mở được bao nhiêu (0 tới 1) */
  uGlades: { value: Array.from({ length: GLADES }, () => new THREE.Vector4()) },
  uGladeCount: { value: 0 },
};

export function initAtmosphere(): void {
  env.uNoise.value = noiseTexture();
  env.uRegions.value = regionTexture();
}

export const MIST_PARS = /* glsl */ `
  uniform float uTime, uFar, uCamDist, uSize;
  uniform vec3 uMist;
  uniform sampler2D uNoise;
  varying vec3 vWorld;
  vec3 applyMist(vec3 color) {
    float n = texture2D(uNoise, vWorld.xz / 150.0 + uTime * 0.0035).r;
    float n2 = texture2D(uNoise, vWorld.zx / 61.0 - uTime * 0.005).r;
    vec2 e = min(vWorld.xz, uSize - vWorld.xz);
    // Rìa bản đồ tan vào sương, núi cao nhô lên khỏi sương
    float edge = 1.0 - smoothstep(0.5, 15.0, min(e.x, e.y) + (n - 0.5) * 16.0 + vWorld.y * 0.35);
    // Dải mây mỏng trôi trên mặt đất, chỉ thấy khi nhìn từ xa
    float cloud = smoothstep(0.62, 0.95, n * 0.6 + n2 * 0.5) * (0.10 + 0.32 * uFar) * exp(-max(vWorld.y, 0.0) * 0.16);
    float depth = smoothstep(1.25, 2.6, distance(cameraPosition, vWorld) / uCamDist) * 0.75;
    return mix(color, uMist, clamp(max(edge, max(cloud, depth)), 0.0, 1.0));
  }
`;

const VERTEX_WORLD = /* glsl */ `
  #include <project_vertex>
  vec4 wPos = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wPos = instanceMatrix * wPos;
  #endif
  vWorld = (modelMatrix * wPos).xyz;
`;

/** Cây trong khoảng trống thu nhỏ về gốc. Càng gần tâm càng thấp, giữa khoảng thì mất hẳn. */
const VERTEX_GLADE = /* glsl */ `
  #ifdef USE_INSTANCING
    float keep = 1.0;
    for (int i = 0; i < uGladeCount; i++) {
      vec4 g = uGlades[i];
      keep = min(keep, 1.0 - g.w * (1.0 - smoothstep(g.z * 0.82, g.z * 1.12, distance(instanceMatrix[3].xz, g.xy))));
    }
    transformed *= keep;
  #endif
`;

/**
 * Gắn sương vào một vật liệu có sẵn của Three.js.
 * wind = lay theo gió, regions = màu lãnh thổ khi nhìn xa, tint = màu riêng chỉ nhuộm phần sơn trắng,
 * glade = thấp xuống ở chỗ có quân cần nhìn thấy.
 */
export function withAtmosphere<T extends THREE.Material>(mat: T, opts: { wind?: boolean; regions?: boolean; tint?: boolean; glade?: boolean } = {}): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, env);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n varying vec3 vWorld;\n uniform float uTime;${opts.glade ? `\n uniform vec4 uGlades[${GLADES}];\n uniform int uGladeCount;` : ""}`)
      .replace("#include <project_vertex>", (opts.glade ? VERTEX_GLADE : "") + VERTEX_WORLD);
    if (opts.tint) {
      s.vertexShader = s.vertexShader.replace("#include <color_vertex>", "vColor = vec4(mix(color, instanceColor.rgb * color, step(2.9, color.r + color.g + color.b)), 1.0);");
    }
    if (opts.wind) {
      s.vertexShader = s.vertexShader.replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float phase = instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.27;
          float sway = sin(uTime * 1.3 + phase) * 0.035 * position.y * position.y;
          transformed.x += sway; transformed.z += sway * 0.6;
        #endif`,
      );
    }
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${MIST_PARS}\n uniform sampler2D uRegions;`)
      .replace(
        "#include <opaque_fragment>",
        `${opts.regions ? "outgoingLight = mix(outgoingLight, texture2D(uRegions, vWorld.xz / uSize).rgb * (0.35 + dot(outgoingLight, vec3(0.9))), uFar * mix(0.36, 0.06, smoothstep(1.2, 5.0, vWorld.y)));" : ""}
        outgoingLight = applyMist(outgoingLight);
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => JSON.stringify(opts);
  return mat;
}
