import { describe, expect, it } from "vitest";
import { CONFIG, MAP, arrivalTime, cellAt, createRng, findPath, isWalkable, nearestWalkable, pathLength, pickBase, positionAt, regionAt, travelTime, type Point } from "../src";

const regionPoint = (id: number): Point => { const r = MAP.regions.find((k) => k.id === id)!; return [r.x, r.z]; };

/** Tọa độ được làm tròn 2 số lẻ nên cho phép chạm mép ô 0,02 */
const onLand = (x: number, z: number) => [[0, 0], [-0.02, -0.02], [0.02, -0.02], [-0.02, 0.02], [0.02, 0.02]].some(([i, j]) => isWalkable(x + i!, z + j!));

/** Đi dọc đường, mỗi 0,1 ô kiểm tra một lần. */
function* walk(path: Point[]) {
  const m = { path, t0: 0, speed: 1 };
  for (let s = 0; s <= pathLength(path); s += 0.1) yield positionAt(m, s * 1000);
}

describe("tìm đường", () => {
  it("nối được mọi cặp vùng mà không xuyên núi hay sông", () => {
    for (const a of MAP.regions)
      for (const b of MAP.regions) {
        if (a.id === b.id) continue;
        const path = findPath(regionPoint(a.id), regionPoint(b.id));
        expect(path, `${a.name} tới ${b.name}`).not.toBeNull();
        for (const p of walk(path!)) if (!onLand(p.x, p.z)) throw new Error(`${a.name} tới ${b.name}: xuyên tường tại ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
      }
  });

  it("sang vùng khác thì phải qua cửa ải", () => {
    const seen = new Set([...walk(findPath(regionPoint(1), regionPoint(10))!)].map((p) => cellAt(p.x, p.z)));
    expect([...seen].filter((v) => v > 100).length).toBeGreaterThanOrEqual(2);
  });

  it("qua cửa ải thì đi lọt giữa vòm, qua cầu thì đi giữa cầu", () => {
    for (const p of MAP.passes) {
      const ux = Math.cos(p.angle), uz = Math.sin(p.angle), out = p.length / 2 + 3;
      const path = findPath([p.x - ux * out, p.z - uz * out], [p.x + ux * out, p.z + uz * out])!;
      let through = 0;
      for (const q of walk(path)) {
        const along = (q.x - p.x) * ux + (q.z - p.z) * uz, off = Math.abs((q.z - p.z) * ux - (q.x - p.x) * uz);
        if (Math.abs(along) > (p.type === "gate" ? 2 : p.length / 2 - 1) || off > 5) continue;
        through++;
        expect(off, `${p.name} lệch tâm`).toBeLessThan(0.3);
      }
      expect(through, `${p.name} không đi qua`).toBeGreaterThan(5);
    }
  });

  it("đất trống thì đi thẳng", () => {
    const [x, z] = regionPoint(4);
    expect(findPath([x - 5, z - 3], [x + 6, z + 4])).toEqual([[x - 5, z - 3], [x + 6, z + 4]]);
  });

  it("Côn Lôn đi thẳng qua núi", () => {
    const a = regionPoint(1), b = regionPoint(10);
    const fly = findPath(a, b, true)!;
    expect(fly).toHaveLength(2);
    expect([...walk(fly)].some((p) => !isWalkable(p.x, p.z))).toBe(true);
    expect(pathLength(fly)).toBeLessThan(pathLength(findPath(a, b)!));
  });

  it("chạm vào núi thì tới chỗ đứng được gần nhất, giữa núi lớn thì từ chối", () => {
    const pass = MAP.passes.find((p) => p.type === "gate")!;
    const wall: Point = [pass.x - Math.sin(pass.angle) * 6.5, pass.z + Math.cos(pass.angle) * 6.5];
    expect(isWalkable(...wall)).toBe(false);
    const end = findPath(regionPoint(pass.links[0]), wall)!.at(-1)!;
    expect(isWalkable(...end)).toBe(true);
    expect(Math.hypot(end[0] - wall[0], end[1] - wall[1])).toBeLessThan(CONFIG.march.snapRadius);
    expect(nearestWalkable(2, 2)).toBeNull();
    expect(findPath(regionPoint(1), [2, 2])).toBeNull();
  });

  it("đủ nhanh cho máy chủ", () => {
    const t = performance.now();
    for (let i = 0; i < 20; i++) findPath(regionPoint(1), regionPoint(4));
    expect((performance.now() - t) / 20).toBeLessThan(25);
  });
});

describe("hành quân", () => {
  const m = { path: [[0, 0], [10, 0], [10, 5]] as Point[], t0: 1000, speed: 0.5 };

  it("vị trí theo giờ, dừng lại ở đích", () => {
    expect(arrivalTime(m)).toBe(31_000);
    expect(positionAt(m, 0)).toMatchObject({ x: 0, z: 0 });
    expect(positionAt(m, 11_000)).toMatchObject({ x: 5, z: 0, angle: 0 });
    expect(positionAt(m, 26_000)).toMatchObject({ x: 10, z: 2.5 });
    expect(positionAt(m, 1e9)).toMatchObject({ x: 10, z: 5 });
  });

  it("đúng thời gian trong spec: 60 ô mất 2 phút", () => {
    expect(travelTime([[0, 0], [60, 0]], CONFIG.march.speed)).toBe(120_000);
  });
});

describe("chọn chỗ lập tổng đàn", () => {
  it.each([1, 2, 3])("đủ chỗ cho 200 người, cách nhau đủ xa, chia đều 6 vùng ngoài (lần %i)", (seed) => {
    const taken: Point[] = [];
    for (let i = 0; i < CONFIG.world.maxPlayers; i++) {
      const p = pickBase(taken, seed * 1000 + i);
      if (!p) throw new Error(`hết chỗ ở người thứ ${i + 1}`);
      taken.push(p);
    }
    const count = new Map<number, number>();
    taken.forEach((p, i) => {
      const r = regionAt(...p)!;
      expect(r.ring).toBe("outer");
      count.set(r.id, (count.get(r.id) ?? 0) + 1);
      for (let j = 0; j < i; j++) expect(Math.hypot(p[0] - taken[j]![0], p[1] - taken[j]![1])).toBeGreaterThanOrEqual(CONFIG.base.spacing);
    });
    expect(Math.max(...count.values()) - Math.min(...count.values())).toBeLessThanOrEqual(1);
  });

  it("người mới nào cũng đi được tới trung tâm", () => {
    const rng = createRng(5);
    for (let i = 0; i < 12; i++) expect(findPath(pickBase([], Math.floor(rng() * 1e9))!, [128, 128])).not.toBeNull();
  });
});
