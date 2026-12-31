import { MAP, createRng, hash2 } from "@giang-ho/core";
import * as THREE from "three";
import { KIND, kindAt, sample, type TerrainData } from "../map-data";
import { GLADES, env, withAtmosphere } from "./atmosphere";
import { biomeOf, filledRegions, type PlantType } from "./biomes";
import { merge, paint } from "./shapes";

const CHUNK = 32;
const PER_SIDE = MAP.size / CHUNK;
const TYPES: PlantType[] = ["pine", "round", "bamboo", "rock"];
const WHITE = 0xffffff;

/** Mỗi loại cây có bản chi tiết (nhìn gần) và bản rất nhẹ (nhìn vừa và xa). */
function shapes(): Record<PlantType, { full: THREE.BufferGeometry; lite: THREE.BufferGeometry }> {
  const cone = (r: number, h: number, y: number, seg: number, open = false) => paint(new THREE.ConeGeometry(r, h, seg, 1, open).rotateY(y).translate(0, y + h / 2, 0), WHITE);
  const trunk = (h: number, r = 0.1) => paint(new THREE.CylinderGeometry(r * 0.7, r, h, 5, 1, true).translate(0, h / 2, 0), 0x6b4a35);
  const blob = (r: number, x: number, y: number, z: number, hex: number, d = 0) => paint(new THREE.IcosahedronGeometry(r, d).scale(1, 0.82, 1).translate(x, y, z), hex);
  const cane = (x: number, z: number, h: number) => paint(new THREE.CylinderGeometry(0.035, 0.05, h, 3, 1, true).translate(x, h / 2, z), 0x7f9a4a);
  const leaf = (x: number, y: number, z: number, s: number, hex = WHITE) => paint(new THREE.OctahedronGeometry(s).scale(1, 0.62, 1).rotateY(x * 9).translate(x, y, z), hex);
  return {
    pine: {
      full: merge([trunk(0.5), cone(0.62, 0.9, 0.35, 6), cone(0.48, 0.8, 0.85, 6), cone(0.32, 0.75, 1.32, 6)]),
      lite: cone(0.6, 1.9, 0.1, 4, true),
    },
    round: {
      full: merge([trunk(0.75), blob(0.62, 0, 1.15, 0, WHITE), blob(0.42, 0.38, 0.9, 0.18, 0xe6e6e6), blob(0.36, -0.36, 0.95, -0.2, 0xf2f2f2)]),
      lite: paint(new THREE.OctahedronGeometry(0.68).translate(0, 0.95, 0), WHITE),
    },
    bamboo: {
      full: merge([cane(0, 0, 1.7), cane(0.2, 0.12, 1.4), cane(-0.18, 0.1, 1.5), leaf(0, 1.75, 0, 0.36), leaf(0.24, 1.4, 0.14, 0.32, 0xeeeeee), leaf(-0.22, 1.48, 0.1, 0.3), leaf(0.04, 1.1, -0.12, 0.26, 0xdddddd)]),
      lite: paint(new THREE.OctahedronGeometry(0.42).scale(1, 1.9, 1).translate(0, 1.0, 0), WHITE),
    },
    rock: {
      full: merge([paint(new THREE.IcosahedronGeometry(0.5, 0).scale(1.1, 0.8, 0.9).translate(0, 0.2, 0), WHITE), paint(new THREE.IcosahedronGeometry(0.28, 0).translate(0.5, 0.08, 0.2), 0xe8e8e8)]),
      lite: paint(new THREE.OctahedronGeometry(0.52).scale(1.1, 0.8, 0.9).translate(0, 0.15, 0), WHITE),
    },
  };
}

interface Bucket {
  matrices: Float32Array;
  colors: Float32Array;
  count: number;
}

/** Một chỗ không có cây */
export interface Clearing { x: number; z: number; r: number }

/**
 * Khoảng trống quanh một vật bán kính r. Camera nhìn từ phía nam (z lớn) và nghiêng 48 độ,
 * nên cây phía nam cách vật vài ô vẫn che nó: khoảng trống lấn thêm về phía đó.
 */
export const opening = (x: number, z: number, r: number, south: number): Clearing => ({ x, z: z + south / 2, r: r + south / 2 });

/** Quân đứng trong rừng: mở khoảng này, và lấn thêm về phía camera chừng này */
const GLADE = 3.4, GLADE_SOUTH = 2.2;
/** Mở nhanh, khép chậm hơn một chút. Tính bằng giây */
const GLADE_OPEN = 0.45, GLADE_CLOSE = 1.1;

/**
 * Những khoảng rừng tạm mở ra quanh quân. Chỉ đổi vài con số gửi cho shader:
 * không thêm lệnh vẽ, không đụng tới danh sách cây.
 */
export class Glades {
  private readonly open = new Map<number, { x: number; z: number; k: number; on: boolean }>();
  private wanted: { id: number; x: number; z: number; d: number }[] = [];

  /** Gọi mỗi khung hình cho mọi đạo quân cần nhìn rõ. d = cách tâm nhìn bao xa, gần thì được ưu tiên. */
  want(id: number, x: number, z: number, d: number): void {
    this.wanted.push({ id, x, z, d });
  }

  update(dt: number): void {
    for (const g of this.open.values()) g.on = false;
    if (this.wanted.length > GLADES) this.wanted.sort((a, b) => a.d - b.d).length = GLADES;
    for (const { id, x, z } of this.wanted) {
      const g = this.open.get(id) ?? { x, z, k: 0, on: true };
      // Quân nhích lùi khi áp sát hay đổi chỗ thì khoảng trống trôi theo, không nhảy
      const f = g.k < 0.05 ? 1 : Math.min(1, dt * 5);
      g.x += (x - g.x) * f;
      g.z += (z - g.z) * f;
      g.on = true;
      this.open.set(id, g);
    }
    this.wanted = [];
    for (const [id, g] of this.open) {
      g.k = THREE.MathUtils.clamp(g.k + (g.on ? dt / GLADE_OPEN : -dt / GLADE_CLOSE), 0, 1);
      if (!g.on && !g.k) this.open.delete(id);
    }
    let n = 0;
    // Khoảng đang mở đứng trước khoảng đang khép
    for (const on of [true, false]) for (const g of this.open.values()) if (g.on === on && n < GLADES) {
      const c = opening(g.x, g.z, GLADE, GLADE_SOUTH);
      env.uGlades.value[n++]!.set(c.x, c.z, c.r, THREE.MathUtils.smoothstep(g.k, 0, 1));
    }
    env.uGladeCount.value = n;
  }
}

/** Cây và đá trên cả bản đồ. Chỉ các mảnh trong khung nhìn được đưa vào bộ vẽ, mỗi loại một lệnh vẽ. */
export class Scatter {
  readonly group = new THREE.Group();
  readonly total: number;
  private readonly all: Record<PlantType, Bucket[]>;
  private buckets: Record<PlantType, Bucket[]>;
  private readonly meshes: Record<PlantType, { full: THREE.InstancedMesh; lite: THREE.InstancedMesh }>;
  private readonly shadow: THREE.InstancedMesh;
  private lastKey = "";
  /** Những điểm đã dọn cây trong từng mảnh */
  private cleared: string[] = Array.from({ length: PER_SIDE ** 2 }, () => "");

  constructor(data: TerrainData) {
    this.buckets = this.all = this.plant(data);
    this.total = TYPES.reduce((s, t) => s + this.buckets[t].reduce((a, b) => a + b.count, 0), 0);
    const full = withAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true }), { wind: true, glade: true });
    const lite = withAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true }), { glade: true });
    const geo = shapes();
    this.meshes = Object.fromEntries(
      TYPES.map((t) => {
        const max = Math.max(1, this.buckets[t].reduce((a, b) => a + b.count, 0));
        const make = (g: THREE.BufferGeometry, m: THREE.Material) => {
          const mesh = new THREE.InstancedMesh(g, m, max);
          mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.frustumCulled = false;
          mesh.count = 0;
          this.group.add(mesh);
          return mesh;
        };
        return [t, { full: make(geo[t].full, full), lite: make(geo[t].lite, lite) }];
      }),
    ) as typeof this.meshes;
    // Bóng tròn dưới gốc cây, chỉ vẽ khi nhìn gần
    const disc = new THREE.CircleGeometry(0.72, 7).rotateX(-Math.PI / 2).translate(0.16, 0.07, 0.12);
    this.shadow = new THREE.InstancedMesh(disc, withAtmosphere(new THREE.MeshBasicMaterial({ color: 0x24402f, transparent: true, opacity: 0.26, depthWrite: false }), { glade: true }), 6000);
    this.shadow.frustumCulled = false;
    this.shadow.count = 0;
    this.group.add(this.shadow);
  }

  private plant(data: TerrainData): Record<PlantType, Bucket[]> {
    const regions = filledRegions();
    const rng = createRng(2026);
    const lists = Object.fromEntries(TYPES.map((t) => [t, Array.from({ length: PER_SIDE ** 2 }, () => ({ m: [] as number[], c: [] as number[] }))])) as Record<PlantType, { m: number[]; c: number[] }[]>;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), color = new THREE.Color();
    const marks = [...MAP.passes, ...MAP.sites];
    const GAP = 1.45;
    for (let gz = 0.5; gz < MAP.size; gz += GAP)
      for (let gx = 0.5; gx < MAP.size; gx += GAP) {
        const x = gx + (rng() - 0.5) * GAP * 0.9, z = gz + (rng() - 0.5) * GAP * 0.9;
        const roll = rng(), pick = rng(), tone = rng(), size = rng(), turn = rng();
        if (x < 0 || z < 0 || x >= MAP.size || z >= MAP.size) continue;
        const kind = kindAt(data, x, z);
        const y = sample(data.height, x, z);
        if ((kind !== KIND.land && kind !== KIND.mountain) || y < 0.2 || y > 7) continue;
        // Cây mọc thành cụm, chừa bãi trống cho quân đi
        const grove = Math.sin(x * 0.17 + Math.sin(z * 0.11) * 2.1) + Math.sin(z * 0.15 + Math.sin(x * 0.09) * 2.4) + (hash2(Math.floor(x / 6), Math.floor(z / 6), 4) - 0.5);
        const id = regions[Math.floor(z / MAP.cell) * MAP.nav + Math.floor(x / MAP.cell)]!;
        const biome = biomeOf(id);
        const slope = kind === KIND.mountain;
        const chance = slope ? 0.2 : THREE.MathUtils.smoothstep(grove, 0.35, 1.7) * 0.85 + 0.035;
        if (roll > chance * biome.density) continue;
        if (marks.some((k) => (k.x - x) ** 2 + (k.z - z) ** 2 < 30)) continue;
        let acc = 0;
        let plant = biome.plants[biome.plants.length - 1]!;
        for (const cand of biome.plants) if (pick < (acc += cand.share)) { plant = cand; break; }
        const type: PlantType = slope && plant.type === "bamboo" ? "pine" : plant.type;
        const k = (0.75 + size * 0.6) * (type === "rock" ? 0.9 : 1);
        q.setFromAxisAngle(up, turn * Math.PI * 2);
        m.compose(p.set(x, y - 0.06, z), q, s.set(k, k * (0.9 + tone * 0.25), k));
        color.setHex(plant.colors[Math.floor(tone * plant.colors.length) % plant.colors.length]!).multiplyScalar((0.9 + size * 0.2) * Math.min(1.08, 0.25 + 0.75 * sample(data.shade, x, z)));
        const b = lists[type][Math.floor(z / CHUNK) * PER_SIDE + Math.floor(x / CHUNK)]!;
        b.m.push(...m.elements);
        b.c.push(color.r, color.g, color.b);
      }
    return Object.fromEntries(TYPES.map((t) => [t, lists[t].map((b) => ({ matrices: new Float32Array(b.m), colors: new Float32Array(b.c), count: b.c.length / 3 }))])) as Record<PlantType, Bucket[]>;
  }

  /** Dọn cây quanh những điểm này (tổng đàn), chỗ khác mọc lại như cũ. */
  clear(points: Clearing[]): void {
    // Mỗi mảnh chỉ xét những điểm chạm tới nó, và mảnh nào không đổi thì giữ nguyên
    const near = Array.from({ length: PER_SIDE ** 2 }, (_, i) => {
      const x = (i % PER_SIDE) * CHUNK, z = Math.floor(i / PER_SIDE) * CHUNK;
      return points.filter((p) => p.x > x - p.r && p.x < x + CHUNK + p.r && p.z > z - p.r && p.z < z + CHUNK + p.r);
    });
    const keys = near.map((l) => l.map((p) => `${p.x},${p.z},${p.r}`).sort().join(" "));
    const old = this.cleared;
    this.cleared = keys;
    if (keys.every((k, i) => k === old[i])) return;
    this.buckets = Object.fromEntries(TYPES.map((t) => [t, this.all[t].map((b, c) => {
      if (keys[c] === old[c]) return this.buckets[t][c]!;
      const ok: number[] = [];
      for (let i = 0; i < b.count; i++) if (near[c]!.every((p) => (p.x - b.matrices[i * 16 + 12]!) ** 2 + (p.z - b.matrices[i * 16 + 14]!) ** 2 > p.r ** 2)) ok.push(i);
      if (ok.length === b.count) return b;
      const out: Bucket = { matrices: new Float32Array(ok.length * 16), colors: new Float32Array(ok.length * 3), count: ok.length };
      ok.forEach((i, k) => {
        out.matrices.set(b.matrices.subarray(i * 16, i * 16 + 16), k * 16);
        out.colors.set(b.colors.subarray(i * 3, i * 3 + 3), k * 3);
      });
      return out;
    })])) as Record<PlantType, Bucket[]>;
    this.lastKey = "";
  }

  /** Nạp lại danh sách cây khi tập mảnh nhìn thấy hoặc mức chi tiết thay đổi. */
  update(detail: "full" | "lite", withShadow: boolean, frustum: THREE.Frustum): void {
    const box = new THREE.Box3();
    const seen: number[] = [];
    for (let i = 0; i < PER_SIDE ** 2; i++) {
      const x = (i % PER_SIDE) * CHUNK, z = Math.floor(i / PER_SIDE) * CHUNK;
      box.min.set(x - 1, 0, z - 1);
      box.max.set(x + CHUNK + 1, 9, z + CHUNK + 1);
      if (frustum.intersectsBox(box)) seen.push(i);
    }
    const key = `${detail}:${withShadow}:${seen.join()}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    let shadows = 0;
    for (const t of TYPES) {
      const on = this.meshes[t][detail], off = this.meshes[t][detail === "full" ? "lite" : "full"];
      off.count = 0;
      off.visible = false;
      let n = 0;
      for (const i of seen) {
        const b = this.buckets[t][i]!;
        if (!b.count) continue;
        on.instanceMatrix.array.set(b.matrices, n * 16);
        on.instanceColor!.array.set(b.colors, n * 3);
        n += b.count;
        if (withShadow && shadows + b.count <= this.shadow.instanceMatrix.count) {
          this.shadow.instanceMatrix.array.set(b.matrices, shadows * 16);
          shadows += b.count;
        }
      }
      on.count = n;
      on.visible = n > 0;
      for (const attr of [on.instanceMatrix, on.instanceColor!]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, n * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
    this.shadow.count = shadows;
    this.shadow.visible = shadows > 0;
    this.shadow.instanceMatrix.clearUpdateRanges();
    this.shadow.instanceMatrix.addUpdateRange(0, shadows * 16);
    this.shadow.instanceMatrix.needsUpdate = true;
  }
}
