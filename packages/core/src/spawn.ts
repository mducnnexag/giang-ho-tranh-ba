import { CONFIG } from "./config";
import { MAP, cellAt, type WorldMap } from "./map";
import type { Point } from "./path";
import { createRng } from "./rng";

/** Chỗ dựng được tổng đàn: đất trống, xa cửa ải và danh sơn. Tính một lần cho cả bản đồ. */
function candidates(map: WorldMap): { p: Point; region: number }[] {
  const { fromPass, fromSite, clearance } = CONFIG.base;
  const outer = new Set(map.regions.filter((r) => r.ring === "outer").map((r) => r.id));
  const out: { p: Point; region: number }[] = [];
  for (let z = 7; z < map.size - 6; z += 2)
    for (let x = 7; x < map.size - 6; x += 2) {
      const region = cellAt(x, z, map);
      if (!outer.has(region)) continue;
      let ok = true;
      for (let a = 0; a < 8 && ok; a++) {
        const t = (a * Math.PI) / 4;
        ok = cellAt(x + Math.cos(t) * clearance, z + Math.sin(t) * clearance, map) === region;
      }
      ok &&= map.passes.every((p) => Math.hypot(p.x - x, p.z - z) > fromPass) && map.sites.every((s) => Math.hypot(s.x - x, s.z - z) > fromSite);
      if (ok) out.push({ p: [x, z], region });
    }
  return out;
}

let cache: { p: Point; region: number }[] | null = null;

/**
 * Chọn chỗ cho người mới: vùng ngoài đang ít người nhất, vị trí ngẫu nhiên, cách tổng đàn khác đủ xa.
 * region: chỉ tìm trong vùng này (tổng đàn bị phá thì dời đi trong cùng vùng). null khi bản đồ hết chỗ.
 */
export function pickBase(taken: Point[], seed: number, region?: number): Point | null {
  cache ??= candidates(MAP);
  const load = new Map<number, number>();
  for (const [x, z] of taken) { const r = cellAt(x, z); load.set(r, (load.get(r) ?? 0) + 1); }
  const rng = createRng(seed);
  const gap = CONFIG.base.spacing ** 2;
  const free = cache.filter(({ p, region: r }) => (region === undefined || r === region) && taken.every((t) => (t[0] - p[0]) ** 2 + (t[1] - p[1]) ** 2 >= gap));
  let best: Point | null = null, bestKey = Infinity;
  for (const c of free) {
    const key = (load.get(c.region) ?? 0) + rng() * 0.999;
    if (key < bestKey) { bestKey = key; best = c.p; }
  }
  return best;
}
