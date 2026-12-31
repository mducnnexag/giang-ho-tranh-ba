import { CONFIG, TROOP_IDS } from "./config";
import { troopsOf, type Tiers, type Troops } from "./combat";
import { MAP, cellAt } from "./map";
import type { Point } from "./path";
import { createRng } from "./rng";
import { CAMP_ID, type Camp } from "./state";

/** Mỗi trại gắn với một vùng và một cấp cố định, chỉ đổi chỗ sau mỗi lần bị dẹp. */
export const CAMP_SLOTS: { region: number; cap: number }[] = MAP.regions.flatMap((r) => CONFIG.camp.levels[r.ring].map((cap) => ({ region: r.id, cap })));

/** Chỗ cho những trại mọc thêm khi luật mùa cho nhiều trại hơn. Rải đều mọi vùng, mọi cấp. */
const ALL_SLOTS = [...CAMP_SLOTS, ...CAMP_SLOTS.filter((_, i) => i % 2), ...CAMP_SLOTS.filter((_, i) => i % 2 === 0)];
export const campCount = (times: number): number => Math.min(ALL_SLOTS.length, Math.round(CAMP_SLOTS.length * times));

const spots = new Map<number, Point[]>();
/** Đất trống dựng được trại trong một vùng: không sát núi, xa cửa ải và danh sơn. */
function spotsOf(region: number): Point[] {
  let s = spots.get(region);
  if (s) return s;
  spots.set(region, (s = []));
  for (let z = 6; z < MAP.size - 6; z += 3)
    for (let x = 6; x < MAP.size - 6; x += 3) {
      if (cellAt(x, z) !== region) continue;
      if (![0, 1, 2, 3, 4, 5, 6, 7].every((a) => cellAt(x + Math.cos((a * Math.PI) / 4) * 3, z + Math.sin((a * Math.PI) / 4) * 3) === region)) continue;
      if (MAP.passes.some((p) => Math.hypot(p.x - x, p.z - z) < 8) || MAP.sites.some((p) => Math.hypot(p.x - x, p.z - z) < 8)) continue;
      s.push([x, z]);
    }
  return s;
}

/** Chỗ mới cho một trại, tránh những thứ đang có. Cùng hạt giống và cùng bản đồ thì luôn ra cùng một chỗ. */
export function placeCamp(slot: number, lan: number, tu: number, avoid: readonly Point[], seed: number): Camp {
  const { region, cap } = ALL_SLOTS[slot]!, all = spotsOf(region), rng = createRng(seed ^ Math.imul(slot + 1, 7919) ^ Math.imul(lan + 1, 104_729));
  let best = all[0]!, bestD = -1;
  for (let i = 0; i < 40; i++) {
    const p = all[Math.floor(rng() * all.length)]!;
    const d = Math.min(...avoid.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])), 999);
    if (d >= CONFIG.camp.spacing) { best = p; break; }
    if (d > bestD) { bestD = d; best = p; }
  }
  return { id: CAMP_ID + slot, cap, x: best[0], z: best[1], lan, tu };
}

/** Quân trong trại. Hệ quân xoay vòng, nên người chơi phái nào cũng tìm được trại mình khắc. */
export function campTroops(c: Camp): Troops {
  return troopsOf(TROOP_IDS[(c.id + c.lan) % 3]!, CONFIG.camp.troops[c.cap - 1] as unknown as Tiers);
}
