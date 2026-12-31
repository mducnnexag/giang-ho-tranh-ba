import { MAP } from "@giang-ho/core";
import * as THREE from "three";
import { sample, type TerrainData } from "../map-data";
import { withAtmosphere } from "./atmosphere";
import { box, merge, paint, roof } from "./shapes";

const STONE = 0xb9b4a2, STONE_DARK = 0x969381, RED = 0xb3392b, WOOD = 0x7a4a33, TILE = 0x2f6470, TILE_GOLD = 0xd0962f, PLASTER = 0xefe6cf, GOLD = 0xe7b84a;

/** Cửa ải: tường thành chắn ngang, vòm ở giữa, lầu hai tầng mái. Trục x là hướng đi xuyên qua. */
function gate(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    parts.push(box(2.0, 2.3, 3.6, 0, -0.3, s * 2.9, STONE)); // tường hai bên vòm
    parts.push(box(2.3, 0.35, 3.7, 0, 2.0, s * 2.9, STONE_DARK));
    for (const x of [-1, 1]) for (let i = 0; i < 4; i++) parts.push(box(0.26, 0.4, 0.46, x, 2.35, s * (1.5 + i * 0.95), STONE)); // lỗ châu mai
    parts.push(box(2.5, 3.2, 1.3, 0, -0.3, s * 5.0, STONE_DARK)); // tháp góc
    parts.push(roof(3.5, 2.3, 1.0, 0, 2.9, s * 5.0, TILE));
  }
  parts.push(box(2.0, 0.7, 2.3, 0, 1.65, 0, STONE), box(2.3, 0.35, 2.4, 0, 2.0, 0, STONE_DARK));
  for (const x of [-0.75, 0.75]) for (const z of [-1.5, -0.5, 0.5, 1.5]) parts.push(box(0.2, 1.15, 0.2, x, 2.35, z, RED));
  parts.push(box(1.1, 1.1, 2.7, 0, 2.35, 0, PLASTER), roof(3.1, 4.9, 0.95, 0, 3.45, 0, TILE));
  parts.push(box(0.9, 0.7, 2.0, 0, 4.1, 0, RED), roof(2.3, 3.6, 1.05, 0, 4.75, 0, TILE));
  return merge(parts);
}

/** Độ cao giữa mặt cầu, t từ 0 tới 1 dọc theo cầu. */
export const bridgeArch = (t: number): number => 0.25 + Math.sin(t * Math.PI) * 1.15;

/** Cầu vồng qua sông, dài 1 đơn vị theo trục x rồi kéo giãn theo từng con sông. */
function bridge(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const N = 8;
  const arch = bridgeArch;
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N, y0 = arch(t0), y1 = arch(t1);
    const len = 1 / N;
    const slab = new THREE.BoxGeometry(len * 1.02, 0.28, 3.2);
    const pos = slab.getAttribute("position");
    for (let k = 0; k < pos.count; k++) pos.setY(k, pos.getY(k) + (pos.getX(k) < 0 ? y0 : y1));
    parts.push(paint(slab.translate(t0 + len / 2 - 0.5, 0, 0), i % 2 ? 0xa8754c : 0x9a6943));
    for (const z of [-1.5, 1.5]) {
      const rail = new THREE.BoxGeometry(len, 0.12, 0.12);
      const rp = rail.getAttribute("position");
      for (let k = 0; k < rp.count; k++) rp.setY(k, rp.getY(k) + 0.72 + (rp.getX(k) < 0 ? y0 : y1));
      parts.push(paint(rail.translate(t0 + len / 2 - 0.5, 0, z), RED), box(0.016, 0.7, 0.16, t0 - 0.5, y0, z, RED));
    }
  }
  for (const x of [-0.24, 0.24]) for (const z of [-1.1, 1.1]) parts.push(box(0.035, 2.6, 0.36, x, -1.9, z, STONE_DARK));
  return merge(parts);
}

/** Bảo tháp năm tầng trên danh sơn. */
function pagoda(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const hex = (r0: number, r1: number, h: number, y: number, color: number) => paint(new THREE.CylinderGeometry(r1, r0, h, 6, 1).translate(0, y + h / 2, 0), color);
  parts.push(hex(1.75, 1.6, 0.5, -0.25, STONE_DARK), hex(1.45, 1.35, 0.25, 0.25, STONE));
  let y = 0.5;
  for (let i = 0; i < 5; i++) {
    const r = 0.98 - i * 0.14;
    parts.push(hex(r, r * 0.95, 0.62, y, i % 2 ? PLASTER : RED));
    // Hai lớp hình nón cụt chồng nhau cho mái có độ hếch
    parts.push(hex(r * 1.72, r * 1.18, 0.16, y + 0.58, TILE_GOLD), hex(r * 1.18, r * 0.7, 0.26, y + 0.74, TILE_GOLD));
    y += 0.86;
  }
  parts.push(paint(new THREE.ConeGeometry(0.09, 0.9, 5).translate(0, y + 0.45, 0), GOLD), paint(new THREE.OctahedronGeometry(0.17).translate(0, y + 0.35, 0), GOLD));
  parts.push(box(0.5, 0.65, 0.12, 0, 0.5, 0.98, WOOD));
  return merge(parts);
}

/** Công trình cố định trên bản đồ: 15 cửa ải và 7 danh sơn. */
export function createLandmarks(data: TerrainData): THREE.Group {
  const group = new THREE.Group();
  const mat = withAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const add = (geo: THREE.BufferGeometry, items: THREE.Matrix4[]) => {
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((x, i) => mesh.setMatrixAt(i, x));
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  const place = (x: number, y: number, z: number, angle: number, sx: number, sy: number, sz: number) => {
    q.setFromAxisAngle(up, -angle);
    return m.compose(p.set(x, y, z), q, s.set(sx, sy, sz)).clone();
  };
  const gates = MAP.passes.filter((k) => k.type === "gate"), bridges = MAP.passes.filter((k) => k.type === "bridge");
  add(gate(), gates.map((k) => place(k.x, Math.max(0.3, sample(data.height, k.x, k.z)), k.z, k.angle, 1, 1, 1)));
  add(bridge(), bridges.map((k) => place(k.x, 0, k.z, k.angle, k.length + 1.5, 1, 1.35)));
  add(pagoda(), MAP.sites.map((k) => {
    const big = k.region === 10 ? 1.5 : 1.05;
    return place(k.x, sample(data.height, k.x, k.z) - 0.1, k.z, k.id, big, big, big);
  }));
  return group;
}
