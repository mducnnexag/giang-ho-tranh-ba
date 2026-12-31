import { COSTUMES, SECTS, type CostumeId, type SectId } from "@giang-ho/core";
import * as THREE from "three";
import { box, merge, paint, roof } from "./shapes";

/**
 * Tổng đàn ba phái và trại sơn tặc, dựng bằng khối. Mặt tiền nhìn về +Z (phía camera).
 * Phần sơn WHITE sẽ nhuộm theo màu riêng: mái và cờ tổng đàn theo màu phái, cờ trại theo cấp.
 * Mỗi hình tối đa 1.500 tam giác, bản nhẹ tối đa 260.
 */
type Part = THREE.BufferGeometry;
export type Tier = 0 | 1 | 2;
export const TIERS: Tier[] = [0, 1, 2];
/** Ba mốc hình: cấp 1-3, 4-7, 8-10 */
export const tierOf = (cap: number): Tier => (cap >= 8 ? 2 : cap >= 4 ? 1 : 0);

const WHITE = 0xffffff, STONE = 0xbab5a3, STONE_DARK = 0x969381, WOOD = 0x7a4a33, WOOD_DARK = 0x4a3530, RED = 0xa93b2c, GOLD = 0xe7b84a, BRASS = 0xb98b35, TILE = 0x4d5b57;
const OCHRE = 0xdca952, MAROON = 0x7d3a2a, LEAF = 0x4f8a3f, LEAF_LIGHT = 0x79a84b;
const SLATE = 0x77766f, NIGHT = 0x3b3440, TIMBER = 0x574043, ASH = 0xb3a99d, LAMP = 0xe0482c;
const MARBLE = 0xe3e5dd, MARBLE_DARK = 0xb3bdbb, ICE = 0xf0f3f3, ROCK = 0x87959a, STEEL = 0xc9d8dc, PINE = 0x3d6f62, INDIGO = 0x4f6b7d;
const HIDE = 0xb99a6b, HIDE_DARK = 0x8f7049, LOG = 0x6b4a33, FIRE = 0xffa63d, EMBER = 0xc4401d, DARK = 0x3a2b22, BONE = 0xe6dcc0, CRATE = 0xa0713f;

const cyl = (bottom: number, top: number, h: number, x: number, y: number, z: number, hex: number, seg = 6): Part => paint(new THREE.CylinderGeometry(top, bottom, h, seg, 1).translate(x, y + h / 2, z), hex);
const post = (r: number, h: number, x: number, y: number, z: number, hex: number, seg = 5): Part => paint(new THREE.CylinderGeometry(r, r * 1.12, h, seg, 1, true).translate(x, y + h / 2, z), hex);
const cone = (r: number, h: number, x: number, y: number, z: number, hex: number, seg = 6): Part => paint(new THREE.ConeGeometry(r, h, seg, 1, true).translate(x, y + h / 2, z), hex);
/** Mái bốn dốc thẳng, chỉ 4 tam giác, cho bản nhẹ */
const hip = (w: number, d: number, h: number, x: number, y: number, z: number, hex: number): Part => paint(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, true).rotateY(Math.PI / 4).scale(w, h, d).translate(x, y + h / 2, z), hex);
const both = (f: (s: 1 | -1) => Part[]): Part[] => [...f(-1), ...f(1)];

/** Mái tròn hai dốc, có viền tuyết hoặc viền tối ở chân mái */
function dome(r: number, h: number, y: number, hex: number, seg = 10): Part[] {
  const ring = (a: number, b: number, low: number, high: number, color: number) => paint(new THREE.CylinderGeometry(b, a, high - low, seg, 1, true).translate(0, (low + high) / 2, 0), color);
  return [ring(r, r * 0.6, y, y + h * 0.36, hex), ring(r * 0.6, 0.05, y + h * 0.36, y + h, hex), ring(r * 0.97, r * 1.0, y - 0.09, y, MARBLE)];
}

/** Cờ phái treo dọc trên cột */
function pennant(x: number, z: number, h: number, y = 0.2, side = 1): Part[] {
  const cloth = new THREE.BufferGeometry(), w = 0.42 * side;
  cloth.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, -1, 0, w, -0.8, 0, 0, 0, 0, w, -0.8, 0, w, 0, 0], 3));
  return [post(0.035, h, x, y, z, WOOD_DARK, 4), paint(cloth.translate(x, y + h - 0.06, z), WHITE)];
}

const tree = (x: number, z: number, s: number, hex: number): Part[] => [post(0.06 * s, 0.5 * s, x, 0.2, z, WOOD_DARK, 4), paint(new THREE.IcosahedronGeometry(0.36 * s, 0).scale(1, 0.85, 1).translate(x, 0.2 + 0.72 * s, z), hex)];
const pine = (x: number, z: number, s: number, y = 0): Part[] => [post(0.05 * s, 0.3 * s, x, y, z, WOOD_DARK, 4), cone(0.36 * s, 0.6 * s, x, y + 0.22 * s, z, PINE, 6), cone(0.27 * s, 0.55 * s, x, y + 0.52 * s, z, PINE, 6), cone(0.16 * s, 0.34 * s, x, y + 0.86 * s, z, ICE, 6)];

/** Tường bao vuông, hở cổng rộng gate ở mặt nam */
function yard(size: number, h: number, gate: number, wall: number, cap: number): Part[] {
  const e = size / 2 - 0.2, w = e - gate / 2, mid = gate / 2 + w / 2;
  return [
    box(2 * e, h, 0.2, 0, 0.2, -e, wall), box(2 * e + 0.12, 0.11, 0.34, 0, 0.2 + h, -e, cap),
    ...both((s) => [box(0.2, h, 2 * e, s * e, 0.2, 0, wall), box(0.34, 0.11, 2 * e + 0.12, s * e, 0.2 + h, 0, cap), box(w, h, 0.2, s * mid, 0.2, e, wall), box(w + 0.1, 0.11, 0.34, s * mid, 0.2 + h, e, cap)]),
  ];
}

/** Nhà ngang: thân, cửa, mái */
const cell = (x: number, z: number, w: number, d: number, wall: number, tile: number): Part[] => [box(w, 0.62, d, x, 0.2, z, wall), roof(w + 0.5, d + 0.5, 0.5, x, 0.82, z, tile)];

/** Tháp nhiều tầng, càng lên càng nhỏ. Trả về cả độ cao đỉnh. */
function pagoda(x: number, z: number, floors: number, w: number, wall: number, y0 = 0.2): { parts: Part[]; top: number } {
  const parts: Part[] = [box(w + 0.35, 0.16, w + 0.35, x, y0, z, STONE_DARK)];
  let y = y0 + 0.16;
  for (let i = 0; i < floors; i++) {
    const s = w * (1 - (i / floors) * 0.42), last = i === floors - 1;
    parts.push(box(s, 0.5, s, x, y, z, wall), roof(s + 0.44, s + 0.44, last ? 0.55 : 0.24, x, y + 0.5, z, WHITE, last ? 0.1 : 0.62));
    y += 0.5 + (last ? 0.55 : 0.13);
  }
  parts.push(cone(0.07, 0.4, x, y - 0.04, z, GOLD, 5));
  return { parts, top: y + 0.36 };
}

/** Thiếu Lâm: chùa tường vàng, cột đỏ, bảo tháp phía sau, lư hương giữa sân. */
function temple(t: Tier): Part[] {
  const S = [4.7, 5.3, 5.8][t]!, e = S / 2 - 0.2, parts = [box(S, 0.5, S, 0, -0.3, 0, STONE), ...yard(S, [0.55, 0.65, 0.75][t]!, [1.2, 1.35, 1.5][t]!, OCHRE, MAROON)];
  // Cổng: cấp thấp một mái, từ cấp vừa có tam quan ba mái
  const g = [1.0, 1.2, 1.35][t]!;
  parts.push(...both((s) => [box(0.17, g, 0.17, s * 0.6, 0.2, e, RED)]), roof(1.95, 0.95, 0.5, 0, 0.2 + g, e, WHITE));
  if (t) parts.push(...both((s) => [box(0.15, 0.95, 0.15, s * 1.3, 0.2, e, RED), roof(1.05, 0.8, 0.36, s * 1.02, 1.12, e, WHITE)]), box(0.6, 0.26, 0.06, 0, 0.2 + g - 0.3, e + 0.1, GOLD));
  // Chính điện
  const hz = [-0.75, -0.7, -0.45][t]!, hx = t === 1 ? 0.5 : 0, w = [1.9, 2.1, 2.5][t]!, d = [1.2, 1.35, 1.45][t]!;
  parts.push(box(w + 0.6, 0.22, d + 0.7, hx, 0.2, hz, STONE_DARK), box(w, 0.85, d, hx, 0.42, hz, RED), roof(w + 1.1, d + 1.1, t ? 0.6 : 0.95, hx, 1.27, hz, WHITE));
  for (let i = 0; i < 4; i++) parts.push(post(0.065, 0.85, hx + (i / 3 - 0.5) * (w - 0.1), 0.42, hz + d / 2 + 0.24, GOLD, 5));
  parts.push(box(0.46, 0.62, 0.06, hx, 0.42, hz + d / 2 + 0.02, WOOD_DARK), box(0.9, 0.08, 0.5, hx, 0.2, hz + d / 2 + 0.55, STONE));
  let y = 1.27 + 0.5;
  for (let i = 0; i < t; i++) {
    const k = 0.68 - i * 0.2, last = i === t - 1;
    parts.push(box(w * k, 0.62, d * k, hx, y - 0.1, hz, OCHRE), box(w * k + 0.06, 0.1, d * k + 0.06, hx, y + 0.3, hz, RED), roof(w * k + 0.7, d * k + 0.62, last ? 0.75 : 0.45, hx, y + 0.52, hz, WHITE));
    y += 0.52 + (last ? 0.75 : 0.36);
  }
  if (!t) y = 1.27 + 0.95;
  parts.push(box(t ? 0.7 : 1.3, 0.09, 0.12, hx, y - 0.03, hz, GOLD), cyl(0.09, 0.03, 0.26, hx, y + 0.04, hz, GOLD, 5));
  // Lư hương
  const lz = hz + d / 2 + 1.15;
  parts.push(cyl(0.12, 0.24, 0.3, hx, 0.2, lz, BRASS, 6), cyl(0.27, 0.27, 0.07, hx, 0.5, lz, GOLD, 6));
  if (t === 0) parts.push(...tree(1.55, 1.1, 1, LEAF), ...cell(-1.6, 0.75, 0.8, 1.5, OCHRE, TILE));
  if (t === 1) parts.push(...pagoda(-1.65, -1.4, 4, 0.8, OCHRE).parts, ...both((s) => cell(s * 1.86, 0.95, 0.72, 1.7, OCHRE, TILE)), ...tree(2.0, -1.9, 0.9, LEAF));
  if (t === 2) {
    parts.push(...pagoda(0, -2.1, 6, 1.05, OCHRE).parts, ...both((s) => [...cell(s * 2.15, -0.75, 0.75, 2.3, OCHRE, TILE), ...tree(s * 2.1, -2.3, 0.95, s > 0 ? LEAF : LEAF_LIGHT)]));
    // Lầu chuông bên phải, lầu trống bên trái
    parts.push(...both((s) => {
      const x = s * 1.95, z = 1.35, p: Part[] = [box(1.05, 0.5, 1.05, x, 0.2, z, OCHRE), roof(1.55, 1.55, 0.75, x, 1.42, z, WHITE, 0.15), cone(0.06, 0.25, x, 2.13, z, GOLD, 4)];
      for (const a of [-1, 1]) for (const b of [-1, 1]) p.push(box(0.09, 0.75, 0.09, x + a * 0.42, 0.7, z + b * 0.42, RED));
      p.push(s > 0 ? cyl(0.24, 0.13, 0.42, x, 0.88, z, GOLD, 6) : paint(new THREE.CylinderGeometry(0.26, 0.26, 0.42, 7).rotateZ(Math.PI / 2).translate(x, 1.02, z), LAMP));
      return p;
    }));
  }
  return parts;
}

/** Chòi canh Đường Môn, trên có nỏ lớn */
function turret(x: number, z: number, h: number, bow: boolean): Part[] {
  const p = [cyl(0.52, 0.4, h, x, 0.2, z, NIGHT, 4), box(0.98, 0.1, 0.98, x, 0.2 + h, z, TIMBER), box(1.02, 0.2, 0.08, x, 0.3 + h, z + 0.47, CRATE)];
  for (const a of [-1, 1]) for (const b of [-1, 1]) p.push(post(0.045, 0.62, x + a * 0.4, 0.3 + h, z + b * 0.4, WOOD_DARK, 3));
  p.push(roof(1.3, 1.3, 0.62, x, 0.9 + h, z, WHITE, 0.12), box(0.15, 0.2, 0.15, x, 0.62 + h, z + 0.52, LAMP));
  if (bow) p.push(box(0.09, 0.09, 0.85, x, 0.52 + h, z + 0.3, WOOD), box(0.95, 0.07, 0.09, x, 0.54 + h, z + 0.62, BRASS));
  return p;
}

/** Bánh răng đồng của cơ quan, dựng đứng */
function cog(x: number, z: number, r: number, y: number): Part[] {
  const g: Part[] = [cyl(r, r, 0.14, 0, -0.07, 0, BRASS, 8), cyl(r * 0.36, r * 0.36, 0.22, 0, -0.11, 0, NIGHT, 6)];
  for (let i = 0; i < 8; i++) g.push(paint(new THREE.BoxGeometry(0.2 * r + 0.06, 0.13, 0.22 * r).translate(r * 1.06, 0, 0).rotateY((i * Math.PI) / 4), BRASS));
  return g.map((q) => q.rotateX(1.15).translate(x, y, z));
}

/** Đường Môn: thành gỗ đen, chòi canh có nỏ, lầu cao, bánh răng cơ quan, đèn lồng đỏ. */
function fortress(t: Tier): Part[] {
  const S = [4.6, 5.3, 5.8][t]!, e = S / 2 - 0.2, h = [0.75, 0.9, 1.05][t]!, parts = [box(S, 0.5, S, 0, -0.3, 0, SLATE), ...yard(S, h, 1.3, TIMBER, NIGHT)];
  // Chông gỗ trên đầu tường
  const n = 5 + t;
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) parts.push(cone(0.07, 0.26, s * e, 0.3 + h, (i / (n - 1) - 0.5) * (S - 1.5), ASH, 4));
  parts.push(...both((s) => [box(0.24, h + 0.5, 0.26, s * 0.72, 0.2, e, NIGHT), box(0.14, 0.24, 0.14, s * 0.98, 0.2 + h * 0.62, e + 0.2, LAMP)]), roof(2.1, 0.95, 0.5, 0, 0.7 + h, e, WHITE));
  // Lầu chính: mỗi mốc thêm một tầng
  const hz = [-0.75, -0.85, -0.7][t]!;
  let y = 0.2, w = [1.9, 2.2, 2.6][t]!, d = [1.35, 1.5, 1.7][t]!;
  parts.push(box(w + 0.5, 0.18, d + 0.5, 0, y, hz, STONE_DARK));
  y += 0.18;
  for (let i = 0; i <= t; i++) {
    const last = i === t, f = 0.72 - i * 0.06;
    parts.push(box(w, f, d, 0, y, hz, i % 2 ? TIMBER : NIGHT));
    for (const a of i ? [-0.27, 0.27] : [-0.34, 0.34]) parts.push(box(w * 0.2, f * 0.5, 0.05, a * w, y + f * 0.25, hz + d / 2 + 0.01, i ? GOLD : ASH));
    if (!i) parts.push(box(0.5, 0.58, 0.05, 0, y, hz + d / 2 + 0.02, RED));
    parts.push(roof(w + 0.8, d + 0.8, last ? 0.85 : 0.42, 0, y + f, hz, WHITE, last ? 0.4 : 0.75));
    y += f + (last ? 0.85 : 0.24);
    w *= 0.76;
    d *= 0.76;
  }
  parts.push(box(0.75 - t * 0.12, 0.09, 0.11, 0, y - 0.03, hz, BRASS), ...both((s) => [cone(0.06, 0.34, s * (0.33 - t * 0.06), y - 0.04, hz, BRASS, 4)]));
  const at = e - 0.32;
  if (t === 0) parts.push(...turret(at, at - 0.75, 1.15, true), ...cog(-1.35, 0.95, 0.42, 0.62), box(0.45, 0.4, 0.45, -1.5, 0.2, 0.2, CRATE));
  if (t === 1) parts.push(...both((s) => turret(s * at, at - 0.55, 1.4, true)), ...cog(-1.75, -1.1, 0.5, 0.72), box(0.5, 0.45, 0.5, 1.85, 0.2, -1.2, CRATE), box(0.4, 0.35, 0.4, 1.8, 0.2, -0.55, CRATE), ...both((s) => pennant(s * 0.98, 1.35, 1.5, 0.2, s)));
  if (t === 2) parts.push(...both((s) => [...turret(s * at, at - 0.5, 1.7, true), ...turret(s * at, -at, 2.0, true), ...cog(s * 1.95, 0.35, 0.55, 0.78), ...pennant(s * 1.0, 1.5, 1.7, 0.2, s)]));
  return parts;
}

/** Kiếm đá cắm trên đài */
function blade(x: number, z: number, h: number, y: number): Part[] {
  const w = h * 0.075;
  return [
    paint(new THREE.CylinderGeometry(w * 1.15, w * 0.75, h * 0.66, 4, 1, true).rotateY(Math.PI / 4).scale(1.35, 1, 0.45).translate(x, y + h * 0.33, z), STEEL),
    box(w * 5.2, h * 0.05, w * 1.5, x, y + h * 0.66, z, GOLD), post(w * 0.42, h * 0.22, x, y + h * 0.71, z, INDIGO, 5), paint(new THREE.OctahedronGeometry(w * 0.7).translate(x, y + h * 0.96, z), GOLD),
  ];
}

/** Đá tuyết: chân đá xám, đỉnh phủ tuyết */
const crag = (x: number, z: number, r: number, h: number, turn: number): Part[] => {
  const g = [paint(new THREE.CylinderGeometry(r * 0.52, r, h * 0.55, 5, 1, true).translate(0, h * 0.275, 0), ROCK), paint(new THREE.CylinderGeometry(0, r * 0.52, h * 0.45, 5, 1, true).translate(0.02, h * 0.775, 0), ICE)];
  return g.map((p) => p.rotateY(turn).translate(x, -0.1, z));
};

/** Côn Lôn: đài đá trắng nhiều bậc, điện tròn mái xanh, kiếm đá lớn, núi tuyết sau lưng. */
function sanctuary(t: Tier): Part[] {
  const R = [2.35, 2.65, 2.9][t]!, rise = 0.32, parts: Part[] = [];
  let y = 0;
  for (let i = 0; i <= t; i++) {
    const r = R - i * 0.52;
    parts.push(cyl(r + 0.06, r, i ? rise : rise + 0.3, 0, i ? y : -0.3, 0, i % 2 ? MARBLE : MARBLE_DARK, 12), cyl(r + 0.05, r + 0.05, 0.07, 0, y + rise - 0.05, 0, MARBLE, 12));
    const n = 14 - i * 2;
    for (let k = 0; k < n; k++) {
      const a = Math.PI / 2 + ((k + 0.5) / n) * Math.PI * 2;
      if (Math.abs(Math.cos(a) * r) < 0.6 && Math.sin(a) > 0) continue;
      parts.push(box(0.1, 0.24, 0.1, Math.cos(a) * (r - 0.1), y + rise, Math.sin(a) * (r - 0.1), ICE));
    }
    y += rise;
  }
  // Bậc thang mặt nam
  const steps = 3 * (t + 1);
  for (let i = 0; i < steps; i++) parts.push(box(0.95, (y / steps) * (i + 1), 0.24, 0, 0, R + 0.32 - i * ((R + 0.2 - (R - t * 0.52 - 0.1)) / steps + 0.03), i % 2 ? MARBLE : ICE));
  // Điện tròn
  const hr = [0.95, 1.0, 1.05][t]!, hz = -0.15;
  let r = hr;
  const hall: Part[] = [cyl(hr + 0.3, hr + 0.25, 0.12, 0, y, 0, MARBLE_DARK, 10)];
  y += 0.12;
  for (let i = 0; i <= t; i++) {
    const last = i === t, f = i ? 0.4 : 0.78;
    hall.push(cyl(r, r, f, 0, y, 0, i ? INDIGO : ICE, 10));
    if (!i) for (let k = 0; k < 8; k++) { const a = ((k + 0.5) / 8) * Math.PI * 2; hall.push(post(0.055, f, Math.cos(a) * (r + 0.13), y, Math.sin(a) * (r + 0.13), INDIGO, 4)); }
    if (!i) hall.push(box(0.46, 0.62, 0.1, 0, y, r - 0.02, INDIGO), box(0.34, 0.15, 0.08, 0, y + 0.6, r + 0.06, GOLD));
    hall.push(...dome(r + 0.52, last ? 1.05 : 0.62, y + f, WHITE));
    y += f + (last ? 1.05 : 0.3);
    r *= 0.72;
  }
  hall.push(paint(new THREE.OctahedronGeometry(0.12).scale(1, 1.4, 1).translate(0, y + 0.08, 0), GOLD));
  parts.push(...hall.map((p) => p.translate(0, 0, hz)));
  if (t === 0) parts.push(...crag(-1.75, -1.35, 0.75, 1.7, 0.4), ...blade(1.55, 0.75, 1.9, 0.3), ...pine(1.65, -1.05, 1.1, 0.3));
  if (t === 1) parts.push(...crag(-1.85, -1.6, 0.95, 2.5, 0.4), ...crag(-2.35, -0.55, 0.6, 1.4, 1.5), ...crag(1.7, -1.9, 0.75, 1.8, 0.9), ...blade(2.0, 0.55, 2.6, 0.3), ...pine(-2.05, 0.7, 1.15, 0.3), ...pine(2.2, -0.7, 1.0, 0.3));
  if (t === 2) parts.push(...crag(-1.7, -2.05, 1.15, 3.9, 0.4), ...crag(-2.55, -1.0, 0.8, 2.1, 1.5), ...crag(1.55, -2.2, 1.05, 3.2, 0.9), ...crag(2.6, -1.1, 0.7, 1.7, 2.2), ...crag(0, -2.75, 0.9, 2.7, 0.2),
    ...both((s) => [...blade(s * 2.0, 1.15, 3.0, 0.3), ...pine(s * 2.45, 0.2, 1.15, 0.3)]));
  return parts;
}

/** Bản nhẹ của ba phái: giữ đúng nét nhận ra từ xa (tháp chùa, chòi canh, đài tròn có núi tuyết) */
const LITE: Record<SectId, (t: Tier) => Part[]> = {
  thieu_lam: (t) => {
    const S = [4.7, 5.3, 5.8][t]!, w = [3, 3.2, 3.6][t]!, hz = -0.6, x = t === 1 ? 0.5 : 0, out = [box(S, 1.05, S, 0, -0.3, 0, OCHRE), box(S - 0.45, 0.06, S - 0.45, 0, 0.72, 0, STONE), box(w - 1.1, 1.1, 1.4, x, 0.2, hz, RED), roof(w, 2.5, t ? 0.6 : 0.95, x, 1.27, hz, WHITE), hip(1.9, 0.95, 0.5, 0, 1.2, S / 2 - 0.2, WHITE)];
    for (let i = 0; i < t; i++) out.push(roof(w * 0.72 - i * 0.5, 1.8 - i * 0.4, 0.75, x, 2.05 + i * 0.75, hz, WHITE));
    if (t) for (let i = 0, n = t === 2 ? 5 : 3; i < n; i++) out.push(box(0.85 - i * 0.07, 0.4, 0.85 - i * 0.07, t === 2 ? 0 : -1.65, 0.36 + i * (t === 2 ? 0.8 : 0.72), t === 2 ? -2.05 : -1.4, OCHRE), hip(1.45 - i * 0.12, 1.45 - i * 0.12, i === n - 1 ? 0.7 : 0.4, t === 2 ? 0 : -1.65, 0.76 + i * (t === 2 ? 0.8 : 0.72), t === 2 ? -2.05 : -1.4, WHITE));
    return out;
  },
  duong_mon: (t) => {
    const S = [4.6, 5.3, 5.8][t]!, at = S / 2 - 0.5, out = [box(S, 1.25, S, 0, -0.3, 0, TIMBER), box(S - 0.45, 0.06, S - 0.45, 0, 0.92, 0, SLATE), hip(2.1, 0.95, 0.5, 0, 1.55, S / 2 - 0.2, WHITE)];
    let y = 0.4, w = [1.9, 2.2, 2.6][t]!;
    for (let i = 0; i <= t; i++) { out.push(box(w, 0.7, w * 0.68, 0, y, -0.75, NIGHT), roof(w + 0.8, w * 0.68 + 0.8, i === t ? 0.85 : 0.42, 0, y + 0.7, -0.75, WHITE)); y += 0.92; w *= 0.76; }
    for (const [x, z] of ([[1, 0.65], [-1, 0.65], [1, -1], [-1, -1]] as const).slice(0, [1, 2, 4][t])) out.push(box(0.75, 1.6 + t * 0.3, 0.75, x * at, 0.2, z * at, NIGHT), hip(1.3, 1.3, 0.62, x * at, 1.8 + t * 0.3, z * at, WHITE));
    return out;
  },
  con_lon: (t) => {
    const R = [2.35, 2.65, 2.9][t]!, out: Part[] = [];
    let y = 0;
    for (let i = 0; i <= t; i++) { out.push(paint(new THREE.CylinderGeometry(R - i * 0.52, R - i * 0.52 + 0.06, i ? 0.32 : 0.62, 8).translate(0, i ? y + 0.16 : 0.01, 0), MARBLE)); y += 0.32; }
    let r = 1;
    for (let i = 0; i <= t; i++) { out.push(post(r * 0.9, 0.6, 0, y, -0.15, i ? INDIGO : ICE, 6), cone(r + 0.55, i === t ? 1.1 : 0.6, 0, y + 0.6, -0.15, WHITE, 8)); y += i === t ? 1.6 : 0.85; r *= 0.72; }
    const rocks = [[[-1.75, -1.35, 0.75, 1.7]], [[-1.85, -1.6, 0.95, 2.5], [1.7, -1.9, 0.75, 1.8]], [[-1.7, -2.05, 1.15, 3.9], [1.55, -2.2, 1.05, 3.2], [2.6, -1.1, 0.7, 1.7]]][t]!;
    for (const [x, z, a, h] of rocks) out.push(...crag(x!, z!, a!, h!, 0.4));
    out.push(...blade(2.0, 0.9, 1.9 + t * 0.6, 0.3));
    return out;
  },
};
const FULL: Record<SectId, (t: Tier) => Part[]> = { thieu_lam: temple, duong_mon: fortress, con_lon: sanctuary };

export const hall = (sect: SectId, t: Tier): THREE.BufferGeometry => shade(merge(FULL[sect](t)));
export const hallLite = (sect: SectId, t: Tier): THREE.BufferGeometry => shade(merge(LITE[sect](t)));
/** Chỗ đặt tên và thanh máu, cao hơn nóc nhà một chút */
export const hallTop = (t: Tier): number => [3.2, 4.2, 5.4][t]!;
/** Vòng sáng quanh nhà ôm vừa bốn góc tường: nhà cấp cao thì rộng hơn */
export const hallRing = (t: Tier): number => [0.92, 1, 1.1][t]!;

/** Màu áo quân: màu phái, hoặc màu trang phục mùa nếu chủ quân đang mặc */
export const robeColor = (sect: SectId, mac?: CostumeId): number => (mac ? COSTUMES[mac].robe : SECTS[sect].color);
/** Ngói cùng màu áo nhưng trầm hơn */
export const roofColor = (sect: SectId, mac?: CostumeId): number => new THREE.Color(robeColor(sect, mac)).multiplyScalar(0.72).getHex();
/** Cờ trại cấp thấp màu đất, cấp cao đỏ sẫm */
export const campColor = (cap: number): number => new THREE.Color(0xd2a24c).lerp(new THREE.Color(0x9c1f1a), (cap - 1) / 9).getHex();

/** Mặt đứng sát đất tối hơn một chút, để nhà không như dán lên cỏ. Không đụng phần sẽ nhuộm màu. */
function shade(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute("position"), n = g.getAttribute("normal"), c = g.getAttribute("color");
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(n.getY(i)) > 0.5 || c.getX(i) + c.getY(i) + c.getZ(i) > 2.9) continue;
    const k = 0.76 + 0.24 * THREE.MathUtils.smoothstep(p.getY(i), 0, 1.1);
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}

/** Bán kính hàng rào trại theo mốc */
const FENCE = [1.6, 2.05, 2.5] as const;
export const campRadius = (cap: number): number => FENCE[tierOf(cap)] * campScale(cap);
/** Cùng một mốc thì cấp cao hơn cũng to hơn một chút */
export const campScale = (cap: number): number => 1.06 + cap * 0.02;
export const campTop = (cap: number): number => [2.7, 3.2, 3.7][tierOf(cap)]! * campScale(cap);

/** Cờ trại, vải nhuộm theo cấp */
function banner(x: number, z: number, h: number, w = 0.8): Part[] {
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, -w, 0, w, -w * 0.84, 0, 0, 0, 0, w, -w * 0.84, 0, w * 0.72, -w * 0.45, 0, 0, 0, 0, w * 0.72, -w * 0.45, 0, w, -w * 0.08, 0], 3));
  return [post(0.045, h, x, 0, z, DARK, 5), paint(cloth.translate(x, h, z), WHITE), cone(0.08, 0.2, x, h, z, BONE, 4)];
}

/** Lều da, cửa quay ra ngoài theo hướng face */
function tent(x: number, z: number, s: number, hex: number, face = 0): Part[] {
  return [paint(new THREE.ConeGeometry(0.72 * s, 1.15 * s, 7, 1, true).translate(x, 0.57 * s, z), hex), paint(new THREE.ConeGeometry(0.22 * s, 0.62 * s, 3, 1, true).translate(0, 0.31 * s, 0.53 * s).rotateY(face).translate(x, 0, z), DARK),
    ...[-0.5, 0.5].map((a) => paint(new THREE.CylinderGeometry(0.025, 0.025, 0.34 * s, 3, 1, true).rotateZ(a).translate(x - a * 0.16 * s, 1.24 * s, z), LOG))];
}

/** Chòi canh gỗ của trại */
function lookout(x: number, z: number, h: number): Part[] {
  const p: Part[] = [box(0.8, 0.09, 0.8, x, h, z, LOG), box(0.84, 0.18, 0.06, x, h + 0.09, z + 0.38, CRATE), box(0.06, 0.18, 0.84, x + 0.38, h + 0.09, z, CRATE), box(0.06, 0.18, 0.84, x - 0.38, h + 0.09, z, CRATE), hip(1.15, 1.15, 0.5, x, h + 0.68, z, HIDE_DARK)];
  for (const a of [-1, 1]) for (const b of [-1, 1]) p.push(post(0.05, h + 0.7, x + a * 0.32, 0, z + b * 0.32, LOG, 4));
  p.push(paint(new THREE.BoxGeometry(0.05, 0.95, 0.05).rotateZ(0.6).translate(x, h * 0.55, z + 0.33), LOG));
  return p;
}

function fire(x: number, z: number, s: number): Part[] {
  return [box(0.5 * s, 0.09, 0.09, x, 0.02, z, LOG), box(0.09, 0.09, 0.5 * s, x, 0.06, z, LOG), cone(0.17 * s, 0.5 * s, x, 0.08, z, FIRE, 5), cone(0.1 * s, 0.3 * s, x + 0.1 * s, 0.05, z + 0.05 * s, EMBER, 4)];
}

/** Trại sơn tặc: hàng rào cọc nhọn hở mặt nam, lều da, lửa, cờ. Cấp vừa thêm chòi canh, cấp cao thêm nhà thủ lĩnh. */
export function camp(t: Tier): THREE.BufferGeometry {
  const R = FENCE[t], n = [13, 18, 24][t]!, parts: Part[] = [cyl(R + 0.28, R + 0.18, 0.2, 0, -0.17, 0, 0xa58a5c, 12)];
  for (let i = 0; i < n; i++) {
    const a = Math.PI * 0.68 + (i / (n - 1)) * Math.PI * 1.64, x = Math.cos(a) * R, z = Math.sin(a) * R, h = 0.7 + t * 0.14 + (i % 3) * 0.1;
    parts.push(post(0.105, h, x, 0, z, LOG, 5), cone(0.105, 0.22, x, h, z, HIDE, 5));
  }
  if (t === 0) parts.push(...tent(-0.55, -0.55, 1, HIDE), ...tent(0.72, -0.35, 0.78, HIDE_DARK), ...fire(0.05, 0.72, 1), ...banner(1.25, 0.7, 2.3));
  if (t === 1) parts.push(...tent(-0.75, -0.85, 1.12, HIDE), ...tent(0.5, -1.0, 0.95, HIDE_DARK), ...tent(-1.15, 0.45, 0.8, HIDE_DARK, 0.7), ...lookout(1.2, -0.1, 1.25), ...fire(0.05, 0.75, 1.2), ...banner(1.45, 1.05, 2.8, 0.95), box(0.36, 0.32, 0.36, 0.75, 0, 0.9, CRATE), box(0.3, 0.26, 0.3, 0.42, 0, 1.2, CRATE));
  if (t === 2) {
    // Nhà thủ lĩnh: sàn gỗ, mái da nhuộm viền theo cấp, sừng thú trên nóc
    parts.push(box(2.1, 0.22, 1.35, 0, 0, -1.15, LOG), box(1.75, 0.75, 1.0, 0, 0.22, -1.2, CRATE), box(0.42, 0.55, 0.06, 0, 0.22, -0.68, DARK), hip(2.75, 1.95, 1.05, 0, 0.9, -1.2, HIDE), hip(2.9, 2.1, 0.62, 0, 0.84, -1.2, WHITE),
      ...both((s) => [paint(new THREE.ConeGeometry(0.075, 0.62, 5, 1, true).rotateZ(-s * 0.85).translate(s * 0.3, 1.98, -1.2), BONE), ...lookout(s * 1.65, 0.05, 1.45), ...tent(s * 1.35, 1.12, 0.78, s > 0 ? HIDE : HIDE_DARK, -s * 0.6), ...banner(s * 0.95, 1.95, 3.0, 0.9 * s)]),
      paint(new THREE.IcosahedronGeometry(0.17, 0).translate(0, 1.86, -1.0), BONE), ...fire(0, 0.75, 1.5));
    for (const [x, z, s] of [[-0.55, -0.1, 0.36], [-0.9, -0.2, 0.3], [0.62, -0.12, 0.4]] as const) parts.push(box(s, s * 0.9, s, x, 0, z, CRATE));
  }
  return shade(merge(parts));
}

export function campLite(t: Tier): THREE.BufferGeometry {
  const R = FENCE[t], parts: Part[] = [post(R, 0.75, 0, -0.05, 0, LOG, 9), cyl(R - 0.1, R - 0.1, 0.1, 0, 0.02, 0, 0xa58a5c, 9), ...banner(t ? 1.3 : 0.8, 0.8, 2.6 + t * 0.4, 0.95)];
  if (t < 2) parts.push(cone(0.8, 1.3, -0.6, 0, -0.55, HIDE, 5), cone(0.62, 1.0, 0.65, 0, -0.5, HIDE_DARK, 5));
  if (t === 1) parts.push(box(0.75, 1.5, 0.75, 1.2, 0, -0.1, LOG), hip(1.15, 1.15, 0.5, 1.2, 1.9, -0.1, HIDE_DARK));
  if (t === 2) parts.push(box(1.75, 0.9, 1.0, 0, 0, -1.2, CRATE), hip(2.8, 2.0, 1.05, 0, 0.9, -1.2, HIDE), ...both((s) => [box(0.75, 1.7, 0.75, s * 1.65, 0, 0.05, LOG), hip(1.15, 1.15, 0.5, s * 1.65, 2.1, 0.05, HIDE_DARK)]), cone(0.17, 0.6, 0, 0.1, 0.75, FIRE, 4));
  return shade(merge(parts));
}
