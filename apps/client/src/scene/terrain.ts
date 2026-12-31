import { MAP, hash2 } from "@giang-ho/core";
import * as THREE from "three";
import { KIND, kindAt, sample, type TerrainData } from "../map-data";
import { withAtmosphere } from "./atmosphere";
import { biomeOf, filledRegions } from "./biomes";

const SIZE = MAP.size;
/** Mảnh gần: 32 ô, lưới 1 ô. Mảnh xa: 64 ô, lưới 2 ô. */
const LOD = { near: { chunk: 32, step: 1 }, far: { chunk: 64, step: 2 } } as const;
type Level = keyof typeof LOD;

// Bảng màu lấy theo tranh sơn thủy thanh lục: chân núi vàng đất, sườn lục, đỉnh lam
const RAMP: [number, THREE.Color][] = [
  [0.4, new THREE.Color(0xa9a466)],
  [2.2, new THREE.Color(0x6fa26a)],
  [4.6, new THREE.Color(0x3f9079)],
  [7.6, new THREE.Color(0x34799a)],
  [11, new THREE.Color(0x2d5f96)],
  [15, new THREE.Color(0xb9cfd6)],
];
const SAND = new THREE.Color(0xcdbf8a);
const BED = new THREE.Color(0x5b7a66);
const ROAD = new THREE.Color(0xc9b184);
const SUN = new THREE.Vector3(-0.62, 0.95, -0.48).normalize();

function ramp(h: number, out: THREE.Color): THREE.Color {
  for (let i = 1; i < RAMP.length; i++) {
    const [h1, c1] = RAMP[i]!;
    const [h0, c0] = RAMP[i - 1]!;
    if (h <= h1) return out.lerpColors(c0, c1, THREE.MathUtils.clamp((h - h0) / (h1 - h0), 0, 1));
  }
  return out.copy(RAMP[RAMP.length - 1]![1]);
}

export class Terrain {
  readonly group = new THREE.Group();
  private readonly regions = filledRegions();
  private readonly built = new Map<string, THREE.Mesh>();
  private readonly material = withAtmosphere(new THREE.MeshBasicMaterial({ vertexColors: true }), { regions: true });
  private level: Level | null = null;

  constructor(private readonly data: TerrainData) {
    // Mảnh xa dựng sẵn vì ít tam giác. Mảnh gần chỉ dựng khi nhìn tới.
    for (let z = 0; z < SIZE; z += LOD.far.chunk) for (let x = 0; x < SIZE; x += LOD.far.chunk) this.chunk("far", x, z);
  }

  /** Chọn độ chi tiết theo mức zoom, dựng thêm mảnh gần nằm trong khung nhìn. */
  update(near: boolean, frustum: THREE.Frustum): void {
    const level: Level = near ? "near" : "far";
    if (level === "near") {
      const { chunk } = LOD.near;
      const box = new THREE.Box3();
      for (let z = 0; z < SIZE; z += chunk)
        for (let x = 0; x < SIZE; x += chunk) {
          box.min.set(x, MAP.height.min, z);
          box.max.set(x + chunk, MAP.height.max, z + chunk);
          if (frustum.intersectsBox(box)) this.chunk("near", x, z);
        }
    }
    if (level === this.level) return;
    this.level = level;
    for (const [key, mesh] of this.built) mesh.visible = key.startsWith(level);
  }

  private chunk(level: Level, x: number, z: number): void {
    const key = `${level}:${x}:${z}`;
    if (this.built.has(key)) return;
    const mesh = new THREE.Mesh(this.geometry(x, z, LOD[level].chunk, LOD[level].step), this.material);
    mesh.matrixAutoUpdate = false;
    mesh.visible = level === this.level;
    this.built.set(key, mesh);
    this.group.add(mesh);
  }

  private geometry(x0: number, z0: number, size: number, step: number): THREE.BufferGeometry {
    const n = size / step;
    // Đỉnh xê dịch nhẹ để mặt đất không lộ lưới ô vuông. Mép chung hai mảnh dùng cùng một số nên không hở.
    const grid = new Float32Array((n + 1) ** 2 * 3);
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const gx = x0 + i * step, gz = z0 + j * step;
        const inside = gx > 0 && gz > 0 && gx < SIZE && gz < SIZE;
        const px = gx + (inside ? (hash2(gx, gz, step) - 0.5) * 0.62 * step : 0);
        const pz = gz + (inside ? (hash2(gx, gz, step + 9) - 0.5) * 0.62 * step : 0);
        grid.set([px, sample(this.data.height, px, pz), pz], (j * (n + 1) + i) * 3);
      }
    const pos = new Float32Array(n * n * 18);
    const col = new Uint8Array(n * n * 18);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const color = new THREE.Color(), nor = new THREE.Vector3(), e = new THREE.Vector3();
    let o = 0;
    const face = (ia: number, ib: number, ic: number) => {
      a.fromArray(grid, ia * 3); b.fromArray(grid, ib * 3); c.fromArray(grid, ic * 3);
      nor.subVectors(c, b).cross(e.subVectors(a, b)).normalize();
      this.faceColor((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3, nor, color);
      const r = color.r * 255, g = color.g * 255, bl = color.b * 255;
      for (const v of [a, b, c]) {
        pos[o] = v.x; pos[o + 1] = v.y; pos[o + 2] = v.z;
        col[o] = r; col[o + 1] = g; col[o + 2] = bl;
        o += 3;
      }
    };
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * (n + 1) + i;
        if (hash2(x0 + i, z0 + j, 5) > 0.5) { face(k, k + n + 1, k + 1); face(k + 1, k + n + 1, k + n + 2); }
        else { face(k, k + n + 1, k + n + 2); face(k, k + n + 2, k + 1); }
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
    geo.computeBoundingSphere();
    return geo;
  }

  /** Màu một mặt tam giác, đã nhân sẵn ánh sáng nên lúc vẽ không phải tính lại. */
  private faceColor(x: number, y: number, z: number, nor: THREE.Vector3, out: THREE.Color): void {
    const id = this.regions[Math.min(MAP.nav - 1, Math.floor(z / MAP.cell)) * MAP.nav + Math.min(MAP.nav - 1, Math.floor(x / MAP.cell))]!;
    const kind = kindAt(this.data, x, z);
    const grain = hash2(Math.floor(x * 7), Math.floor(z * 7), 3) - 0.5;
    const patch = Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2) * Math.sin(z * 0.19 + Math.sin(x * 0.11) * 2);
    if (y < -0.25) out.copy(BED);
    else if (y < 0.16) out.copy(SAND);
    else if (kind === KIND.mountain || y > 1.6) {
      ramp(y + grain * 1.6 + (1 - nor.y) * 1.2, out);
    } else {
      out.setHex(biomeOf(id).land);
      out.offsetHSL(patch * 0.012, 0, patch * 0.028);
      if (kind === KIND.pass) out.lerp(ROAD, 0.75);
    }
    const light = 0.56 + 0.62 * Math.max(0, nor.dot(SUN));
    out.multiplyScalar(light * sample(this.data.shade, x, z) * (1 + grain * 0.07));
    out.r = Math.min(1, out.r * 1.05); out.g = Math.min(1, out.g * 1.02); out.b = Math.min(1, out.b);
  }
}
