/**
 * Mô phỏng tiến độ người chơi bằng chính luật trong packages/core, có tính luyện quân, chữa thương, dẹp trại và việc Kỳ Nhân.
 * Chạy: npx esbuild tools/sim/economy.ts --bundle --platform=node --format=esm | node --input-type=module
 */
import { casualties, countTroops, makeFighter, tick, troopsOf, type Tiers, type Troops } from "../../packages/core/src/combat";
import { CONFIG, SECTS, type SectId } from "../../packages/core/src/config";
import { BUILDING_IDS, banditReward, type BuildingId, type Tier } from "../../packages/core/src/economy-config";
import {
  RESOURCE_IDS, addWounded, advanceEconomy, armyCapacity, armySlots, checkUpgrade, claimQuest, grant, heal, isTierOpen, loseTroops, newEconomy, noteQuest, plannedLevel,
  recruit, resourcesAt, returnTroops, swapQuest, takeTroops, train, trainBatch, trainCost, upgrade, upgradeCost, woundedCount,
  type Economy, type Resources,
} from "../../packages/core/src/economy";
import { HERO_IDS, heroMods, heroSpells } from "../../packages/core/src/heroes";

const MIN = 60_000, DAY = 1440, DAYS = 21, SECT: SectId = "thieu_lam", HE = SECTS[SECT].troop;
/** xây trước: thợ bận hết mới luyện quân. xen kẽ: giữ quân được nửa sức chứa rồi mới xây. quân trước: đầy quân mới xây. */
type Style = "xây trước" | "xen kẽ" | "quân trước";
interface Player { name: string; hours: [from: number, to: number][]; style: Style }

const CASUAL: Player["hours"] = [[7.5, 7.75], [12, 12.25], [18, 18.25], [21, 22]];
const ACTIVE: Player["hours"] = [[7, 8], [12, 13], [17, 18], [20, 23]];
const PLAYERS: Player[] = ([["4 lần/ngày", CASUAL], ["6 giờ/ngày", ACTIVE]] as const).flatMap(([name, hours]) =>
  (["xây trước", "xen kẽ", "quân trước"] as const).map((style) => ({ name: `${name}, ${style}`, hours, style })));
/** Đi tới trại, đánh, rồi về: chừng này phút mỗi chuyến */
const TRIP = 7;

/** Đem quân đánh một trại, trả về thương vong, hoặc null nếu thua. */
function raid(e: Economy, quan: Troops, cap: number) {
  const [a = null, b = null] = [...e.hiepKhach].sort((x, y) => y.cap - x.cap);
  const us = makeFighter([{ sect: SECT, quan, mods: heroMods(a, b), chieu: heroSpells(a, b) }]);
  const them = makeFighter([{ sect: null, quan: troopsOf("khinh", CONFIG.camp.troops[cap - 1] as unknown as Tiers), mods: heroMods(null, null) }]);
  const all = new Map([[1, us], [2, them]]);
  while (us.n >= 1 && them.n >= 1) tick(all, [{ from: 1, to: 2, ground: 0 }, { from: 2, to: 1, ground: 0 }]);
  return us.n >= 1 ? { ...casualties(quan, us), left: us.n / us.n0 } : null;
}

/** Lấy quân bậc cao trước cho đầy một đạo. */
function pick(e: Economy): Troops {
  let room = armyCapacity(e);
  const so: Tiers = [0, 0, 0];
  for (const bac of [2, 1, 0] as const) room -= so[bac] = Math.min(room, e.quan[HE][bac]);
  return troopsOf(HE, so);
}

function nextBuilding(e: Economy): BuildingId | null {
  const rank = (ct: BuildingId) => plannedLevel(e, ct) - (ct === "tong_dan" ? 0.5 : ct === "nong_trang" || ct === "lam_truong" || ct === "mo_sat" ? 0.2 : 0);
  // Bỏ qua việc còn thiếu điều kiện, nhưng thiếu tài nguyên thì đợi chứ không xây thứ khác
  const list = BUILDING_IDS.filter((ct) => !["cap_toi_da", "thieu_dieu_kien", "hang_cho_day"].includes(checkUpgrade(e, ct, e.moc) ?? "")).sort((a, b) => rank(a) - rank(b));
  return list[0] ?? null;
}

function play({ hours, style }: Player) {
  const e = newEconomy(SECT, 0, 7), army: number[] = [], heroes: string[] = [];
  /** Tổng Đàn lên từng cấp vào ngày nào */
  const hall = new Map<number, number>();
  const out: { back: number; con: Troops; nang: Troops; cap: number }[] = [];
  let onArmy = 0, onBuild = 0, raids = 0, today = 0, idle = 0, online = 0;
  const value = (r: Resources) => r.luong + r.go + r.sat;
  for (let m = 0; m < DAYS * DAY; m++) {
    const h = (m / 60 + 7) % 24, now = m * MIN;
    if (m % DAY === 0) { today = 0; if (m) { army.push(total()); heroes.push(`${e.hiepKhach.length} người, cấp ${e.hiepKhach[0]?.cap ?? 0}`); } }
    function total() { return countTroops(e.quan) + woundedCount(e) + out.reduce((s, o) => s + countTroops(o.con) + countTroops(o.nang), 0); }
    for (const o of out.filter((o) => o.back <= m)) {
      advanceEconomy(e, now);
      returnTroops(e, o.con);
      addWounded(e, o.nang);
      const k = today++ < CONFIG.camp.fullPerDay ? 1 : CONFIG.camp.afterThat, r = banditReward(o.cap);
      raids++;
      grant(e, { luong: r.luong * k, go: r.go * k, sat: r.sat * k, danhVong: r.danhVong * k, kinhNghiem: r.kinhNghiem * k, hiepKhach: e.hiepKhach.slice(0, 2).map((x) => x.id) }, now);
      noteQuest(e, { loai: "dep_trai", cap: o.cap });
      out.splice(out.indexOf(o), 1);
    }
    if (!(m < 90 || hours.some(([a, b]) => h >= a && h < b))) continue;
    advanceEconomy(e, now);
    for (let l = hall.size + 2; l <= e.cap.tong_dan; l++) hall.set(l, m / DAY);
    // Do thám có thể chưa mở, nên coi như đổi sang việc khác
    if (e.viec.dang.loai === "do_tham") swapQuest(e, now);
    while (claimQuest(e, now) === null);
    const hero = HERO_IDS.find((id) => !e.hiepKhach.some((x) => x.id === id));
    if (hero) recruit(e, hero, now);

    const build = () => {
      for (let ct = nextBuilding(e); ct; ct = nextBuilding(e)) {
        const cost = upgradeCost(ct, plannedLevel(e, ct) + 1);
        if (upgrade(e, ct, now)) return;
        if (!hall.has(10)) onBuild += value(cost);
      }
    };
    const drill = (fill = 1) => {
      const waiting = countTroops(e.thuong), before = value(resourcesAt(e, now));
      for (let n = waiting; n >= 1 && !e.chua; n = Math.floor(n / 2)) heal(e, n, now);
      const want = Math.floor(fill * armySlots(e) * armyCapacity(e)) - total() - (e.luyen?.soLuong ?? 0);
      const bac = ([2, 1, 0] as Tier[]).find((b) => isTierOpen(e, b))!, have = resourcesAt(e, now);
      const n = Math.min(want, trainBatch(e), ...RESOURCE_IDS.map((id) => Math.floor(have[id] / trainCost(bac, 1)[id])));
      if (n >= Math.min(want, 50)) train(e, HE, bac, n, now);
      if (!hall.has(10)) onArmy += before - value(resourcesAt(e, now));
    };
    if (style !== "xây trước") drill(style === "xen kẽ" ? 0.5 : 1);
    build();
    if (e.xay.length + e.cho.length >= 3 || !nextBuilding(e)) drill();
    if (!hall.has(10)) { online++; if (e.xay.length < 2) idle++; }

    while (out.length < armySlots(e)) {
      const quan = pick(e);
      if (countTroops(quan) < armyCapacity(e) * 0.4) break;
      let best = null, cap = 0;
      for (let c = 1; c <= Math.min(10, e.cap.tong_dan + 1); c++) { const r = raid(e, quan, c); if (r && r.left > 0.75) { best = r; cap = c; } }
      if (!best) break;
      takeTroops(e, quan);
      noteQuest(e, { loai: "hanh_quan" });
      out.push({ back: m + TRIP, con: best.con, nang: best.nang, cap });
    }
    // Mỗi tối một trận giữa đường, thua đậm: mất 60% quân, 40% số đó trọng thương, 5% chết
    if (h === 21) {
      const q = pick(e)[HE], part = (k: number) => troopsOf(HE, [Math.floor(q[0] * k), Math.floor(q[1] * k), Math.floor(q[2] * k)]);
      loseTroops(e, part(0.24), part(0.03));
    }
  }
  const d = (l: number) => (hall.has(l) ? hall.get(l)!.toFixed(1).replace(".", ",") : `sau ${DAYS}`);
  return {
    "Tổng Đàn 5": d(5), "Tổng Đàn 7": d(7), "Tổng Đàn 10": d(10), "Quân ngày 3": army[2], "ngày 7": army[6], "ngày 14": army[13],
    "Tài nguyên cho quân": `${Math.round((100 * onArmy) / (onArmy + onBuild))}%`, "Trại/ngày": Math.round(raids / DAYS),
    "Hiệp khách ngày 7": heroes[6], "hiệp khách ngày 20": heroes[19], "Có thợ rảnh": `${Math.round((100 * idle) / online)}%`,
  };
}

const t0 = performance.now();
console.table(Object.fromEntries(PLAYERS.map((p) => [p.name, play(p)])));
console.log(`Xong sau ${((performance.now() - t0) / 1000).toFixed(1)} giây.`);
