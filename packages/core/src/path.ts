import { CONFIG } from "./config";
import { MAP, type Pass, type WorldMap } from "./map";

export type Point = [x: number, z: number];

/** Chi phí đi qua mỗi ô lưới. 0 = bị chặn. Ô sát núi đắt hơn để quân không đi sát vách. */
function buildCost(map: WorldMap): Float32Array {
  const n = map.nav;
  const cost = new Float32Array(n * n);
  for (let z = 0; z < n; z++)
    for (let x = 0; x < n; x++) {
      if (!map.grid[z * n + x]) continue;
      let walls = 0;
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= n || nz >= n || !map.grid[nz * n + nx]) walls++;
        }
      cost[z * n + x] = walls ? 2.2 : 1;
    }
  return cost;
}

const costs = new WeakMap<WorldMap, Float32Array>();
function costOf(map: WorldMap): Float32Array {
  let c = costs.get(map);
  if (!c) costs.set(map, (c = buildCost(map)));
  return c;
}

const round = (v: number) => Math.round(v * 100) / 100;

/** Điểm đi được gần nhất, lùi vào trong mép ô một đoạn inset. null nếu quá xa đất liền. */
export function nearestWalkable(x: number, z: number, inset = 0.5, map: WorldMap = MAP): Point | null {
  const radius: number = CONFIG.march.snapRadius;
  const n = map.nav, c = map.cell;
  const open = (cx: number, cz: number) => cx >= 0 && cz >= 0 && cx < n && cz < n && map.grid[cz * n + cx]! > 0;
  const cx = Math.floor(x / c), cz = Math.floor(z / c);
  if (open(cx, cz)) return [round(x), round(z)];
  const r = Math.ceil(radius / c);
  let best: Point | null = null, bestD = radius;
  for (let j = cz - r; j <= cz + r; j++)
    for (let i = cx - r; i <= cx + r; i++) {
      if (!open(i, j)) continue;
      const px = Math.min(Math.max(x, i * c + inset), (i + 1) * c - inset), pz = Math.min(Math.max(z, j * c + inset), (j + 1) * c - inset);
      const d = Math.hypot(px - x, pz - z);
      if (d < bestD) { bestD = d; best = [round(px), round(pz)]; }
    }
  return best;
}

/**
 * Chi phí đi thẳng giữa hai điểm tính theo ô lưới, Infinity nếu vướng.
 * Duyệt đúng từng ô mà đoạn thẳng đi qua, nên không bỏ sót góc núi nào.
 */
function lineCost(cost: Float32Array, n: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  let x = Math.floor(ax), z = Math.floor(az);
  const ex = Math.floor(bx), ez = Math.floor(bz);
  const sx = Math.sign(dx), sz = Math.sign(dz);
  // t tại lần cắt cạnh ô kế tiếp theo mỗi trục
  let tx = dx ? ((sx > 0 ? x + 1 : x) - ax) / dx : Infinity, tz = dz ? ((sz > 0 ? z + 1 : z) - az) / dz : Infinity;
  let t = 0, sum = 0;
  for (let guard = Math.abs(ex - x) + Math.abs(ez - z) + 1; guard > 0; guard--) {
    const c = x < 0 || z < 0 || x >= n || z >= n ? 0 : cost[z * n + x]!;
    if (!c) return Infinity;
    const next = Math.min(tx, tz, 1);
    sum += (next - t) * c;
    t = next;
    if (tx <= tz) { x += sx; tx += sx / dx; } else { z += sz; tz += sz / dz; }
  }
  return sum * len;
}

/** Hàng đợi ưu tiên nhị phân, đủ nhanh cho lưới 128 x 128. */
class Heap {
  private readonly ids: number[] = [];
  private readonly keys: number[] = [];
  get size(): number { return this.ids.length; }
  push(id: number, key: number): void {
    const { ids, keys } = this;
    let i = ids.length;
    ids.push(id); keys.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p]! <= key) break;
      ids[i] = ids[p]!; keys[i] = keys[p]!;
      i = p;
    }
    ids[i] = id; keys[i] = key;
  }
  pop(): number {
    const { ids, keys } = this;
    const top = ids[0]!;
    const id = ids.pop()!, key = keys.pop()!;
    const n = ids.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1]! < keys[c]!) c++;
        if (keys[c]! >= key) break;
        ids[i] = ids[c]!; keys[i] = keys[c]!;
        i = c;
      }
      ids[i] = id; keys[i] = key;
    }
    return top;
  }
}

/**
 * Đường đi từ a tới b, là các điểm gấp khúc trong tọa độ thế giới. null nếu không tới được.
 * straight = đi thẳng qua mọi địa hình (Côn Lôn), nhưng điểm đến vẫn phải đứng được.
 */
export function findPath(a: Point, b: Point, straight = false, map: WorldMap = MAP): Point[] | null {
  const to = nearestWalkable(b[0], b[1], 0.5, map);
  if (!to) return null;
  if (straight) return [[round(a[0]), round(a[1])], to];
  // Đang đi mà lỡ chạm mép núi vì làm tròn số thì chỉ nhích ra một chút, để không thấy quân nhảy
  const from = nearestWalkable(a[0], a[1], 0.01, map);
  if (!from) return null;

  const n = map.nav, cell = map.cell, cost = costOf(map);
  const sx = Math.floor(from[0] / cell), sz = Math.floor(from[1] / cell);
  const gx = Math.floor(to[0] / cell), gz = Math.floor(to[1] / cell);
  const start = sz * n + sx, goal = gz * n + gx;
  const g = new Float32Array(n * n).fill(Infinity);
  const parent = new Int32Array(n * n).fill(-1);
  const done = new Uint8Array(n * n);
  const h = (x: number, z: number) => {
    const dx = Math.abs(x - gx), dz = Math.abs(z - gz);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  };
  const heap = new Heap();
  g[start] = 0;
  heap.push(start, h(sx, sz));
  while (heap.size) {
    const i = heap.pop();
    if (i === goal) break;
    if (done[i]) continue;
    done[i] = 1;
    const x = i % n, z = (i - x) / n;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        const j = nz * n + nx;
        if (!cost[j] || done[j]) continue;
        // Không lách chéo qua khe giữa hai ô núi
        if (dx && dz && (!cost[z * n + nx] || !cost[nz * n + x])) continue;
        const d = g[i]! + ((dx && dz ? Math.SQRT2 : 1) * (cost[i]! + cost[j]!)) / 2;
        if (d < g[j]!) {
          g[j] = d;
          parent[j] = i;
          heap.push(j, d + h(nx, nz));
        }
      }
  }
  if (goal !== start && parent[goal]! < 0) return null;

  const cells: number[] = [];
  for (let i = goal; i >= 0; i = parent[i]!) cells.push(i);
  cells.reverse();
  const pts: Point[] = cells.map((i) => [((i % n) + 0.5) * cell, (Math.floor(i / n) + 0.5) * cell]);
  if (pts.length === 1) pts.push(to);
  pts[0] = from;
  pts[pts.length - 1] = to;

  // Chia đường thành các chặng, giữa hai chặng là đoạn đi thẳng qua giữa vòm cửa hoặc giữa cầu
  const legs: Point[][] = [[]];
  for (let i = 0; i < pts.length; ) {
    const pass = map.passes.find((p) => p.id === map.grid[cells[i]!]);
    if (!pass) { legs.at(-1)!.push(pts[i++]!); continue; }
    let j = i;
    while (j < cells.length && map.grid[cells[j]!] === pass.id) j++;
    const run = pts.slice(i, j);
    const lane = throughPass(pass, pts[Math.max(0, i - 1)]!, pts[Math.min(pts.length - 1, j)]!);
    if (!lane) legs.at(-1)!.push(...run);
    else {
      legs.at(-1)!.push(...run.filter((q) => lane.along(q) < -lane.half - 1), lane.enter);
      legs.push([lane.leave, ...run.filter((q) => lane.along(q) > lane.half + 1)]);
    }
    i = j;
  }
  const out = legs.flatMap((leg) => straighten(leg, cost, map));
  return out.map(([x, z]) => [round(x), round(z)] as Point).filter((p, i, all) => !i || p[0] !== all[i - 1]![0] || p[1] !== all[i - 1]![1]);
}

interface Lane {
  /** Tọa độ dọc theo hướng đi, 0 là giữa cửa */
  along: (q: Point) => number;
  half: number;
  enter: Point;
  leave: Point;
}

/** Đoạn thẳng phải đi để lọt giữa vòm cửa hay giữa cầu. null nếu đường này không xuyên qua cửa. */
function throughPass(p: Pass, before: Point, after: Point): Lane | null {
  let ux = Math.cos(p.angle), uz = Math.sin(p.angle);
  const along = (q: Point) => (q[0] - p.x) * ux + (q[1] - p.z) * uz;
  if (along(after) < along(before)) { ux = -ux; uz = -uz; }
  const half = p.type === "bridge" ? p.length / 2 - 0.5 : 2.5;
  if (along(before) > -half || along(after) < half) return null;
  return { along, half, enter: [p.x - ux * half, p.z - uz * half], leave: [p.x + ux * half, p.z + uz * half] };
}

/** Kéo thẳng: bỏ điểm giữa nếu đi thẳng không vướng và không tốn hơn. */
function straighten(pts: Point[], cost: Float32Array, map: WorldMap): Point[] {
  const k = 1 / map.cell;
  const line = (i: number, j: number) => lineCost(cost, map.nav, pts[i]![0] * k, pts[i]![1] * k, pts[j]![0] * k, pts[j]![1] * k);
  const out: Point[] = pts.slice(0, 1);
  let at = 0;
  while (at < pts.length - 1) {
    let next = at + 1, along = line(at, at + 1);
    for (let j = at + 2; j < pts.length; j++) {
      along += line(j - 1, j);
      if (line(at, j) <= along * 1.03) next = j;
      else if (j - next > 6) break;
    }
    out.push(pts[next]!);
    at = next;
  }
  return out;
}

/** Cắt bớt đoạn cuối, để dừng trước mục tiêu một khoảng. */
export function shorten(path: Point[], by: number): Point[] {
  const out = path.map((p) => [...p] as Point);
  while (out.length > 1) {
    const [bx, bz] = out.at(-1)!, [ax, az] = out.at(-2)!;
    const len = Math.hypot(bx - ax, bz - az);
    if (len > by) {
      const t = (len - by) / len;
      out[out.length - 1] = [round(ax + (bx - ax) * t), round(az + (bz - az) * t)];
      return out;
    }
    by -= len;
    out.pop();
  }
  return out;
}
