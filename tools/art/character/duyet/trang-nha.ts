/** Bảng duyệt tổng đàn ba phái và trại sơn tặc. Hình 3D chụp bằng code của game. */
import { SECTS, SECT_IDS, type SectId } from "@giang-ho/core";
import * as THREE from "three";
import { withAtmosphere } from "../../../../apps/client/src/scene/atmosphere";
import { camp, campColor, campLite, campScale, hall, hallLite, roofColor, TIERS, type Tier } from "../../../../apps/client/src/scene/houses";
import { squad, type Shot } from "./canh";
import { pic, row, show } from "./khung";

const LEVEL = ["cấp 1-3", "cấp 4-7", "cấp 8-10"], CAP = [2, 6, 10];
const tris = (g: THREE.BufferGeometry) => g.getAttribute("position").count / 3;
type Built = NonNullable<Shot["houses"]>[number];
const mat = () => withAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { tint: true });
const home = (s: SectId, t: Tier, x = 0, z = 0, lite = false): Built => ({ geo: (lite ? hallLite : hall)(s, t), mat: mat(), color: roofColor(s), x, z });
const den = (t: Tier, x = 0, z = 0, lite = false): Built => ({ geo: (lite ? campLite : camp)(t), mat: mat(), color: campColor(CAP[t]!), x, z, scale: campScale(CAP[t]!) });

async function build(): Promise<true> {
  const out: string[] = [];
  const wide = await pic({ w: 1520, h: 640, dist: 36, at: [133, 227], map: true, clear: 16, look: 1, screen: [0, 0],
    houses: [home("thieu_lam", 2, -11.5, -1), home("duong_mon", 2, -3, -1.5), home("con_lon", 2, 5.5, -1), den(2, 12.6, 0.5)],
    men: [...squad(-90, 1.25, { kind: "thieu_lam", x: -11, z: 4.5, stride: 0 }), ...squad(-90, 1.25, { kind: "duong_mon", x: -3, z: 4.2, stride: 0 }), ...squad(-90, 1.25, { kind: "con_lon", x: 5.5, z: 5.2, stride: 0 }), ...Array.from({ length: 6 }, (_, i) => ({ kind: "son_tac" as const, x: 12.6 + (i - 2.5) * 0.95, z: 4.6 - Math.abs(i - 2.5) * 0.3, turn: -90 - (i - 2.5) * 8, scale: 1.19 }))] });
  for (const s of SECT_IDS) {
    const cells: string[] = [];
    for (const t of TIERS) cells.push(await pic({ w: 499, h: 420, dist: 12 + t, look: 1.1 + t * 0.4, houses: [home(s, t)] }, `<b>${LEVEL[t]}</b>, ${tris(hall(s, t))} tam giác`));
    out.push(`<h2>${SECTS[s].name}</h2>`, row("repeat(3, 1fr)", ...cells));
  }
  const camps: string[] = [];
  for (const t of TIERS) camps.push(await pic({ w: 499, h: 360, dist: 9.2 + t * 1.4, look: 0.7, houses: [den(t)] }, `<b>${LEVEL[t]}</b>, ${tris(camp(t))} tam giác`));
  const far: string[] = [];
  for (const s of SECT_IDS) far.push(await pic({ w: 371, h: 230, dist: 26, look: 1, houses: TIERS.map((t) => home(s, t, (t - 1) * 6.6, 0, true)) }, `<b>${SECTS[s].name}</b>, ${TIERS.map((t) => tris(hallLite(s, t))).join(" / ")} tam giác`));
  far.push(await pic({ w: 371, h: 230, dist: 22, look: 1, houses: TIERS.map((t) => den(t, (t - 1) * 5.6, 0, true)) }, `<b>Trại</b>, ${TIERS.map((t) => tris(campLite(t))).join(" / ")} tam giác`));
  return show(`<h1>Tổng đàn và trại sơn tặc</h1><div class="soft">Hình 3D chụp bằng code của game: cùng bản đồ, đèn, camera nghiêng 48 độ. Mái nhà nhuộm màu phái, cờ trại đậm dần theo cấp.</div>
    <h2>Trên bản đồ</h2>${wide}${out.join("")}<h2>Trại sơn tặc</h2>${row("repeat(3, 1fr)", ...camps)}
    <h2>Bản nhẹ, chỉ dùng khi nhìn từ xa</h2>${row("repeat(4, 1fr)", ...far)}`);
}

Object.assign(window, { xong: build() });
