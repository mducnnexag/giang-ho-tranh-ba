import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Tô một màu cho cả khối. Màu trắng = phần sẽ nhuộm theo màu riêng của từng bản sao. */
export function paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const n = g.getAttribute("position").count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.deleteAttribute("uv");
  return g;
}

/** Gộp nhiều khối thành một, mặt phẳng rõ cạnh kiểu low-poly. */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts.map((p) => { p.deleteAttribute("normal"); return p; }));
  if (!g) throw new Error("Không gộp được khối");
  g.computeVertexNormals();
  return g;
}

export function box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number): THREE.BufferGeometry {
  return paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex);
}

/** Mái cong bốn góc hếch. y là chân mái, h là độ cao, w x d là kích thước tại chân. */
export function roof(w: number, d: number, h: number, x: number, y: number, z: number, hex: number, ridge = 0.45): THREE.BufferGeometry {
  const rings = [ // tỷ lệ bề rộng, độ cao: giữa mái võng xuống tạo đường cong
    [1, 0],
    [0.62, 0.3],
    [0.12, 1],
  ] as const;
  const pts: number[][] = [];
  for (const [s, t] of rings) {
    const hw = (w / 2) * (t === 1 ? ridge : s), hd = (d / 2) * s;
    const lift = t === 0 ? h * 0.32 : 0;
    for (const [sx, sz, corner] of [[-1, -1, 1], [0, -1, 0], [1, -1, 1], [1, 0, 0], [1, 1, 1], [0, 1, 0], [-1, 1, 1], [-1, 0, 0]] as const) {
      const out = t === 0 && corner ? 1.08 : 1;
      pts.push([x + sx * hw * out, y + t * h + lift * corner, z + sz * hd * out]);
    }
  }
  const v: number[] = [];
  const tri = (a: number, b: number, c: number) => v.push(...pts[a]!, ...pts[b]!, ...pts[c]!);
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < 8; i++) {
      const a = r * 8 + i, b = r * 8 + ((i + 1) % 8);
      tri(a, a + 8, b);
      tri(b, a + 8, b + 8);
    }
  for (let i = 1; i < 7; i++) tri(16, 16 + i + 1, 16 + i);
  for (let i = 1; i < 7; i++) tri(0, i, i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  return paint(g, hex);
}
