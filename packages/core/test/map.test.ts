import { describe, expect, it } from "vitest";
import { CONFIG, MAP, cellAt, createRng, hash2, isWalkable, regionAt } from "../src";

/** Các ô đi tới được từ một ô, đi 4 hướng. Có thể cấm qua cửa ải. */
function flood(startX: number, startZ: number, throughPasses: boolean): Set<number> {
  const n = MAP.nav;
  const start = Math.floor(startZ / MAP.cell) * n + Math.floor(startX / MAP.cell);
  const seen = new Set([start]);
  const todo = [start];
  while (todo.length) {
    const i = todo.pop()!;
    const x = i % n;
    for (const j of [x > 0 ? i - 1 : -1, x < n - 1 ? i + 1 : -1, i - n, i + n]) {
      const v = MAP.grid[j] ?? 0;
      if (j < 0 || seen.has(j) || v === 0 || (!throughPasses && v > 100)) continue;
      seen.add(j);
      todo.push(j);
    }
  }
  return seen;
}

describe("bản đồ", () => {
  it("đủ vùng, cửa ải, danh sơn theo spec", () => {
    expect(MAP.size).toBe(CONFIG.map.size);
    expect(MAP.grid.length).toBe(MAP.nav * MAP.nav);
    expect(MAP.regions).toHaveLength(CONFIG.map.regions);
    expect(MAP.passes).toHaveLength(CONFIG.map.passes);
    expect(MAP.sites).toHaveLength(CONFIG.map.sites);
    const rings = MAP.regions.map((r) => r.ring);
    expect(rings.filter((r) => r === "outer")).toHaveLength(6);
    expect(rings.filter((r) => r === "inner")).toHaveLength(3);
  });

  it("6 cửa nối vùng ngoài, 6 cửa ngoài vào trong, 3 cửa vào trung tâm", () => {
    const ring = (id: number) => MAP.regions.find((r) => r.id === id)!.ring;
    const kinds = MAP.passes.map((p) => p.links.map(ring).sort().join("-"));
    const count = (k: string) => kinds.filter((x) => x === k).length;
    expect([count("outer-outer"), count("inner-outer"), count("center-inner")]).toEqual([6, 6, 3]);
  });

  it("mỗi vùng trong có 2 danh sơn, trung tâm có 1", () => {
    const by = (id: number) => MAP.sites.filter((s) => s.region === id).length;
    expect(MAP.regions.map((r) => by(r.id))).toEqual([0, 0, 0, 0, 0, 0, 2, 2, 2, 1]);
  });

  it("không có cửa ải thì không vùng nào sang được vùng khác", () => {
    for (const r of MAP.regions) {
      const ids = new Set([...flood(r.x, r.z, false)].map((i) => MAP.grid[i]));
      expect([...ids], r.name).toEqual([r.id]);
    }
  });

  it("qua cửa ải thì tới được mọi vùng, mọi cửa, mọi danh sơn", () => {
    const seen = flood(MAP.size / 2, MAP.size / 2, true);
    expect(new Set([...seen].map((i) => MAP.grid[i])).size).toBe(CONFIG.map.regions + CONFIG.map.passes);
    expect(seen.size).toBe(MAP.grid.filter((v) => v > 0).length);
    for (const s of MAP.sites) expect(isWalkable(s.x, s.z), s.name).toBe(true);
  });

  it("hướng của cửa ải đi từ vùng thứ nhất sang vùng thứ hai", () => {
    for (const p of MAP.passes) {
      const d = p.length / 2 + 3;
      const at = (s: number) => regionAt(p.x + Math.cos(p.angle) * d * s, p.z + Math.sin(p.angle) * d * s)?.id;
      expect([at(-1), at(1)], p.name).toEqual(p.links);
    }
  });

  it("ngoài bản đồ là bị chặn", () => {
    expect(cellAt(-1, 5)).toBe(0);
    expect(cellAt(5, 256)).toBe(0);
  });
});

describe("số ngẫu nhiên", () => {
  it("cùng hạt giống ra cùng dãy", () => {
    const a = createRng(42), b = createRng(42), c = createRng(43);
    const xs = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(xs);
    expect(Array.from({ length: 5 }, c)).not.toEqual(xs);
    expect(hash2(3, 9, 1)).toBe(hash2(3, 9, 1));
  });
});
