import { addTroops, countTroops, noTroops, type Troops } from "./combat";
import { SECTS, TROOP_IDS, type SectId, type TroopId } from "./config";
import {
  BUILDINGS, BUILDING_IDS, DAILY, ECONOMY, HALL_NEEDS, TIERS, TUTORIAL, grow,
  type BuildingId, type Quest, type Tier,
} from "./economy-config";
import { HEROES, addExp, type HeroId, type OwnedHero } from "./heroes";
import { createRng } from "./rng";

const HOUR = 3_600_000, DAY = 24 * HOUR;

export interface Resources { luong: number; go: number; sat: number }
export const RESOURCE_IDS = ["luong", "go", "sat"] as const satisfies readonly (keyof Resources)[];
/** Nhà nào làm ra thứ gì */
export const PRODUCER: Record<keyof Resources, BuildingId> = { luong: "nong_trang", go: "lam_truong", sat: "mo_sat" };

export interface QueuedBuild { ct: BuildingId; cap: number }
/** giup = những ai trong bang đã giúp việc này. Ghi ngay ở đây để rời bang rồi vào lại cũng không giúp lần nữa được */
export interface BuildJob extends QueuedBuild { t0: number; t1: number; giup?: number[] }
export interface TrainJob { he: TroopId; bac: Tier; soLuong: number; t0: number; t1: number }
export interface HealJob { quan: Troops; t0: number; t1: number }

export interface QuestState {
  dang: Quest;
  tienDo: number;
  /** Đã giao bao nhiêu việc trước việc này, kể cả việc đã đổi */
  so: number;
  /** Đã nhận thưởng bao nhiêu việc */
  xong: number;
  /** Số lượt còn lại, tính tới ngày `ngay` */
  luot: number;
  ngay: number;
}

/**
 * Phần phát triển của một người chơi. Chỉ gồm số và chữ nên lưu thẳng thành JSON được.
 * Muốn biết số tài nguyên lúc này thì gọi resourcesAt, đừng đọc `kho`: đó là số ở mốc giờ `moc`.
 */
export interface Economy {
  phai: SectId;
  seed: number;
  kho: Resources;
  moc: number;
  danhVong: number;
  cap: Record<BuildingId, number>;
  /** Việc đang xây và việc chờ. Đã trả tiền từ lúc đặt */
  xay: BuildJob[];
  cho: QueuedBuild[];
  /** Xây nhanh gấp mấy lần. Chỉ áp dụng cho việc khởi công từ lúc này. Đổi bằng setBuildSpeed */
  tocXay: number;
  /** Phần cộng cho sản lượng nhờ danh sơn của bang, 0.08 = +8%. Bỏ trống là không có. Đổi bằng setYield */
  sanLuong?: number;
  luyen: TrainJob | null;
  chua: HealJob | null;
  /** Quân khỏe đang ở nhà. Quân đã ra ngoài không tính ở đây */
  quan: Troops;
  /** Trọng thương đang nằm chờ, chưa kể những người đang được chữa */
  thuong: Troops;
  hiepKhach: OwnedHero[];
  viec: QuestState;
  /** Luật mùa đang đổi những gì. Bỏ trống = như thường */
  luat?: SeasonEconomy;
  /** Y Quán chữa nhanh gấp mấy lần, nhờ kinh mạch */
  tocChua: number;
}
export interface SeasonEconomy { sanLuong: number; giaHiepKhach: number; tocLuyen: number; kinhNghiem: number }

export type EconomyError =
  | "khong_hop_le" | "thieu_tai_nguyen"
  | "cap_toi_da" | "thieu_dieu_kien" | "hang_cho_day" | "khong_co_viec_xay"
  | "bac_chua_mo" | "dang_luyen" | "qua_dong"
  | "khong_co_thuong_binh" | "dang_chua"
  | "da_co_hiep_khach" | "tuu_quan_day" | "thieu_danh_vong"
  | "viec_chua_xong" | "het_luot_viec"
  | "khong_du_quan";

export interface Reward extends Partial<Resources> {
  danhVong?: number;
  kinhNghiem?: number;
  /** Ai nhận kinh nghiệm. Bỏ trống thì mọi hiệp khách đều nhận */
  hiepKhach?: HeroId[];
}

/** Việc bên ngoài báo vào. "xay" và "luyen" thì phần này tự ghi khi xong, đừng báo thêm. */
export type QuestEvent =
  | { loai: "dep_trai"; cap: number }
  | { loai: "luyen"; soLuong: number }
  | { loai: "xay" | "do_tham" | "hanh_quan" };

/** Số nguyên không âm. Thứ gì lạ thì thành 0. */
const whole = (n: number): number => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
const isCount = (n: number): boolean => Number.isSafeInteger(n) && n > 0;
/** Đi qua từng hệ, từng bậc, luôn theo một thứ tự. */
const eachKind = (f: (he: TroopId, bac: Tier) => void) => { for (const he of TROOP_IDS) for (const bac of [0, 1, 2] as const) f(he, bac); };

// ---------------------------------------------------------------- Hỏi

/** Sản lượng mỗi giờ của một nhà sản xuất. */
export const outputAt = (cap: number): number => Math.round(ECONOMY.produce.perHour * grow(ECONOMY.produce.growth, cap - 1));

/** Sản lượng mỗi giờ của riêng các nhà sản xuất, chưa cộng thưởng. */
const baseOutput = (e: Economy, k = 1): Resources => ({ luong: Math.round(outputAt(e.cap.nong_trang) * k), go: Math.round(outputAt(e.cap.lam_truong) * k), sat: Math.round(outputAt(e.cap.mo_sat) * k) });

/** Sản lượng mỗi giờ, sau luật mùa và phần thưởng của bang. */
export function production(e: Economy): Resources {
  const p = baseOutput(e, e.luat?.sanLuong), k = 1 + (e.sanLuong ?? 0);
  return { luong: p.luong * k, go: p.go * k, sat: p.sat * k };
}

/** Kho chứa được bao nhiêu. Không tính phần thưởng của bang, để mất danh sơn thì kho không co lại. */
export function storage(e: Economy): Resources {
  const p = baseOutput(e, e.luat?.sanLuong), { storageHours: h, storageBase: b } = ECONOMY.produce;
  return { luong: p.luong * h + b, go: p.go * h + b, sat: p.sat * h + b };
}

/** Phần tài nguyên cất kín, không ai cướp được. Kho càng lớn thì phần này càng nhiều. */
export function safeStock(e: Economy): Resources {
  const s = storage(e), k = ECONOMY.produce.safeShare;
  return { luong: Math.floor(s.luong * k), go: Math.floor(s.go * k), sat: Math.floor(s.sat * k) };
}

/** Tài nguyên tại một thời điểm. Đầy kho thì ngừng, còn phần đã vượt kho từ trước thì không mất. */
export function resourcesAt(e: Economy, now: number): Resources {
  const p = production(e), room = storage(e), hours = Math.max(0, now - e.moc) / HOUR;
  const at = (id: keyof Resources) => Math.max(e.kho[id], Math.min(room[id], e.kho[id] + p[id] * hours));
  return { luong: at("luong"), go: at("go"), sat: at("sat") };
}

export const canAfford = (have: Resources, cost: Resources): boolean => RESOURCE_IDS.every((id) => have[id] >= cost[id]);

/** Còn bao lâu thì đủ trả, mili giây. 0 = đủ rồi, null = kho không chứa nổi chừng đó. */
export function affordableIn(e: Economy, cost: Resources, now: number): number | null {
  const have = resourcesAt(e, now), p = production(e), room = storage(e);
  let ms = 0;
  for (const id of RESOURCE_IDS) {
    if (have[id] >= cost[id]) continue;
    if (cost[id] > room[id]) return null;
    ms = Math.max(ms, Math.ceil(((cost[id] - have[id]) / p[id]) * HOUR));
  }
  return ms;
}

/** Giá để lên tới cấp `cap`. */
export function upgradeCost(ct: BuildingId, cap: number): Resources {
  const b = ECONOMY.build, n = b.cost * BUILDINGS[ct].weight * grow(b.costGrowth, cap - 2);
  return { luong: Math.round(n), go: Math.round(n), sat: Math.round(n * b.iron) };
}

/** Thời gian để lên tới cấp `cap`, mili giây. */
export const upgradeTime = (ct: BuildingId, cap: number, tocXay = 1): number =>
  Math.round((ECONOMY.build.minutes * 60_000 * BUILDINGS[ct].weight * grow(ECONOMY.build.timeGrowth, cap - 2)) / tocXay);

/** Cấp của công trình sau khi mọi việc đang xây và đang chờ làm xong. */
export const plannedLevel = (e: Economy, ct: BuildingId): number =>
  e.cap[ct] + e.xay.filter((j) => j.ct === ct).length + e.cho.filter((j) => j.ct === ct).length;

const needsFor = (ct: BuildingId, cap: number): QueuedBuild[] =>
  ct === "tong_dan" ? HALL_NEEDS.map((n) => ({ ct: n, cap: cap - 1 })) : [{ ct: "tong_dan", cap }];

/** Còn thiếu công trình nào, cấp mấy, mới nâng tiếp được. Việc đang xây và đang chờ cũng được tính. */
export const upgradeNeeds = (e: Economy, ct: BuildingId): QueuedBuild[] =>
  needsFor(ct, plannedLevel(e, ct) + 1).filter((n) => plannedLevel(e, n.ct) < n.cap);

/** Khởi công ngay được chưa, xét theo các nhà đã xây xong. */
const isReady = (e: Economy, j: QueuedBuild): boolean =>
  e.cap[j.ct] === j.cap - 1 && needsFor(j.ct, j.cap).every((n) => e.cap[n.ct] >= n.cap);

/** Đặt lệnh nâng bây giờ thì khởi công ngay, hay phải vào hàng chờ. */
export const startsNow = (e: Economy, ct: BuildingId): boolean => e.xay.length < ECONOMY.build.builders && isReady(e, { ct, cap: plannedLevel(e, ct) + 1 });

/** Số đạo quân được ra ngoài cùng lúc. */
export const armySlots = (e: Economy): number => ECONOMY.army.slotLevels.filter((l) => e.cap.tong_dan >= l).length;

/** Một đạo quân chở được bao nhiêu người. */
export const armyCapacity = (e: Economy): number => Math.round(e.cap.tong_dan * ECONOMY.army.perLevel * SECTS[e.phai].capacity);

/** Y Quán có bao nhiêu chỗ nằm, và bao nhiêu người đang nằm, kể cả người đang được chữa. */
export const infirmaryBeds = (e: Economy): number => e.cap.y_quan * ECONOMY.heal.bedsPerLevel;
export const woundedCount = (e: Economy): number => countTroops(e.thuong) + (e.chua ? countTroops(e.chua.quan) : 0);

export const isTierOpen = (e: Economy, bac: Tier): boolean => e.cap.luyen_vo >= TIERS[bac].unlock;
/** Một đợt luyện được nhiều nhất bao nhiêu người. */
export const trainBatch = (e: Economy): number => e.cap.luyen_vo * ECONOMY.train.batchPerLevel;
export function trainCost(bac: Tier, soLuong: number): Resources {
  const c = TIERS[bac].cost;
  return { luong: c.luong * soLuong, go: c.go * soLuong, sat: c.sat * soLuong };
}
export const trainTime = (e: Economy, bac: Tier, soLuong: number): number =>
  Math.round((TIERS[bac].seconds * soLuong * 1000 * (1 - ECONOMY.train.fasterPerLevel * (e.cap.luyen_vo - 1))) / (e.luat?.tocLuyen ?? 1));

export interface HealPlan { quan: Troops; gia: Resources; ms: number }
/** Chữa chừng này người thì là những ai, tốn bao nhiêu, mất bao lâu. Bậc cao được chữa trước. */
export function healPlan(e: Economy, soLuong: number): HealPlan {
  const quan = noTroops(), gia: Resources = { luong: 0, go: 0, sat: 0 };
  let left = whole(soLuong), seconds = 0;
  for (const bac of [2, 1, 0] as const) {
    for (const he of TROOP_IDS) {
      const n = Math.min(left, e.thuong[he][bac]);
      quan[he][bac] = n;
      left -= n;
      seconds += n * TIERS[bac].seconds;
      for (const id of RESOURCE_IDS) gia[id] += n * TIERS[bac].cost[id];
    }
  }
  for (const id of RESOURCE_IDS) gia[id] = Math.ceil(gia[id] * ECONOMY.heal.cost);
  return { quan, gia, ms: Math.round((seconds * 1000 * ECONOMY.heal.time * (1 - ECONOMY.heal.fasterPerLevel * (e.cap.y_quan - 1))) / e.tocChua) };
}

/** Tửu Quán giữ được bao nhiêu hiệp khách. */
export const heroSeats = (e: Economy): number => ECONOMY.hero.seats[e.cap.tuu_quan - 1]!;
/** Danh Vọng để mời người tiếp theo. null = đã mời hết. */
export const heroPrice = (e: Economy): number | null => {
  const p = ECONOMY.hero.prices[e.hiepKhach.length];
  return p === undefined ? null : Math.round(p * (e.luat?.giaHiepKhach ?? 1));
};

// ---------------------------------------------------------------- Kỳ Nhân

const dayOf = (now: number): number => Math.floor((now + ECONOMY.quest.timezoneHours * HOUR) / DAY);

/** Còn bao nhiêu lượt việc. Mỗi ngày thêm 10, cộng dồn tối đa 30. */
export function questCredits(e: Economy, now: number): number {
  const { luot, ngay } = e.viec, { perDay, maxStored } = ECONOMY.quest;
  return Math.max(luot, Math.min(maxStored, luot + perDay * Math.max(0, dayOf(now) - ngay)));
}
/** Giờ có thêm lượt việc mới. */
export const nextQuestDay = (now: number): number => (dayOf(now) + 1) * DAY - ECONOMY.quest.timezoneHours * HOUR;

/** Cần bao nhiêu thì xong việc đang làm. */
export const questGoal = (q: Quest): number => (q.loai === "khoi_cong" ? 1 : q.can);
export function questProgress(e: Economy): number {
  const q = e.viec.dang;
  if (q.loai === "khoi_cong") return plannedLevel(e, q.ct) >= q.cap ? 1 : 0;
  return Math.min(q.can, q.loai === "chieu_mo" ? e.hiepKhach.length : e.viec.tienDo);
}
export const isQuestDone = (e: Economy): boolean => questProgress(e) >= questGoal(e.viec.dang);

/** Việc này có thưởng lớn không. Cứ 10 việc một lần. */
export const isBigQuest = (e: Economy): boolean => (e.viec.xong + 1) % ECONOMY.quest.bigEvery === 0;

/** Thưởng của việc đang làm, đã gồm thưởng lớn nếu có. */
export function questReward(e: Economy): Required<Omit<Reward, "hiepKhach">> {
  const q = ECONOMY.quest, big = isBigQuest(e), t = TUTORIAL[e.viec.so];
  const unit = Math.round((outputAt(e.cap.tong_dan) * q.rewardHours) / 10) * 10;
  const bonus = big ? unit * q.bigTimes : 0;
  const base = t?.thuong ?? { luong: unit, go: unit, sat: Math.round(unit * ECONOMY.build.iron) };
  return {
    luong: base.luong + bonus, go: base.go + bonus, sat: base.sat + Math.round(bonus * ECONOMY.build.iron),
    danhVong: (t?.danhVong ?? q.fame) + (big ? q.bigFame : 0),
    kinhNghiem: q.exp * e.cap.tong_dan,
  };
}

/** Việc thứ `so`. Cùng hạt giống thì luôn ra cùng việc, nên tải lại trang không đổi được việc. */
function makeQuest(e: Economy, so: number): Quest {
  const t = TUTORIAL[so];
  if (t) return { ...t.viec };
  const rng = createRng(e.seed + so * 7919), hall = e.cap.tong_dan;
  const pool = DAILY.filter((d) => hall >= d.from && hall <= d.to);
  let pick = rng() * pool.reduce((s, d) => s + d.weight, 0);
  const { loai } = pool.find((d) => (pick -= d.weight) < 0) ?? pool[0]!;
  switch (loai) {
    case "dep_trai": return { loai, cap: Math.max(1, hall - Math.floor(rng() * 3)), can: 1 + Math.floor(rng() * 3) };
    case "luyen": return { loai, can: 50 * hall };
    case "hanh_quan": return { loai, can: 2 };
    default: return { loai, can: 1 };
  }
}

function nextQuest(e: Economy, now: number): void {
  const v = e.viec, luot = questCredits(e, now) - 1, so = v.so + 1;
  e.viec = { dang: makeQuest(e, so), tienDo: 0, so, xong: v.xong, luot, ngay: Math.max(v.ngay, dayOf(now)) };
}

/** Ghi nhận tiến độ việc Kỳ Nhân. Việc không liên quan thì bỏ qua. */
export function noteQuest(e: Economy, event: QuestEvent): void {
  const v = e.viec, q = v.dang;
  if (q.loai === "khoi_cong" || q.loai === "chieu_mo" || q.loai !== event.loai) return;
  if (event.loai === "dep_trai" && q.loai === "dep_trai" && !(event.cap >= q.cap)) return;
  v.tienDo = Math.min(q.can, v.tienDo + (event.loai === "luyen" ? whole(event.soLuong) : 1));
}

// ---------------------------------------------------------------- Thời gian

export function newEconomy(phai: SectId, now: number, seed: number): Economy {
  const quan = noTroops();
  quan[SECTS[phai].troop][0] = ECONOMY.start.troops;
  return {
    phai, seed: seed >>> 0,
    kho: { ...ECONOMY.start.resources }, moc: now, danhVong: 0,
    cap: Object.fromEntries(BUILDING_IDS.map((ct) => [ct, 1])) as Record<BuildingId, number>,
    xay: [], cho: [], tocXay: 1, luyen: null, chua: null,
    quan, thuong: noTroops(), hiepKhach: [],
    viec: { dang: { ...TUTORIAL[0]!.viec }, tienDo: 0, so: 0, xong: 0, luot: ECONOMY.start.quests, ngay: dayOf(now) },
    tocChua: 1,
  };
}

/** Giờ của việc sắp xong gần nhất, để đặt báo thức. */
export function nextEconomyEvent(e: Economy): number | null {
  const t = Math.min(...e.xay.map((j) => j.t1), e.luyen?.t1 ?? Infinity, e.chua?.t1 ?? Infinity);
  return t === Infinity ? null : t;
}

/** Chốt tài nguyên ở một mốc giờ. Chỉ gọi khi có gì đổi thật, để gọi advanceEconomy bao nhiêu lần cũng ra cùng một số. */
function settle(e: Economy, t: number): void {
  e.kho = resourcesAt(e, t);
  e.moc = Math.max(e.moc, t);
}

/** Thợ rảnh thì nhận việc chờ đầu tiên làm được. */
function dispatch(e: Economy, t: number): void {
  while (e.xay.length < ECONOMY.build.builders) {
    const i = e.cho.findIndex((j) => isReady(e, j));
    if (i < 0) return;
    const { ct, cap } = e.cho.splice(i, 1)[0]!;
    e.xay.push({ ct, cap, t0: t, t1: t + upgradeTime(ct, cap, e.tocXay) });
  }
}

/**
 * Xử lý mọi việc đã xong, đúng thứ tự thời gian. Việc chờ được khởi công đúng lúc thợ rảnh, kể cả khi máy chủ đang ngủ.
 * Trình duyệt chạy chính hàm này để tự đếm giờ và tự hoàn thành việc xây.
 */
export function advanceEconomy(e: Economy, now: number): void {
  for (let t = nextEconomyEvent(e); t !== null && t <= now; t = nextEconomyEvent(e)) {
    const done = e.xay.filter((j) => j.t1 === t);
    if (done.length) {
      settle(e, t);
      e.xay = e.xay.filter((j) => j.t1 !== t);
      for (const j of done) {
        e.cap[j.ct] = j.cap;
        noteQuest(e, { loai: "xay" });
      }
      dispatch(e, t);
    }
    if (e.luyen?.t1 === t) {
      const { he, bac, soLuong } = e.luyen;
      e.quan[he][bac] += soLuong;
      e.luyen = null;
      noteQuest(e, { loai: "luyen", soLuong });
    }
    if (e.chua?.t1 === t) {
      addTroops(e.quan, e.chua.quan);
      e.chua = null;
    }
  }
}

// ---------------------------------------------------------------- Lệnh
// Mỗi lệnh có một hàm check đi kèm: giao diện dùng để báo trước vì sao chưa làm được.
// Lệnh bị từ chối thì không đổi gì, ngoài những việc vốn đã tới giờ xong.

function pay(e: Economy, cost: Resources, now: number): void {
  settle(e, now);
  for (const id of RESOURCE_IDS) e.kho[id] -= cost[id];
}

export function checkUpgrade(e: Economy, ct: BuildingId, now: number): EconomyError | null {
  if (!Object.hasOwn(BUILDINGS, ct)) return "khong_hop_le";
  const cap = plannedLevel(e, ct) + 1;
  if (cap > ECONOMY.build.maxLevel) return "cap_toi_da";
  if (upgradeNeeds(e, ct).length) return "thieu_dieu_kien";
  if (!startsNow(e, ct) && e.cho.length >= ECONOMY.build.queue) return "hang_cho_day";
  return canAfford(resourcesAt(e, now), upgradeCost(ct, cap)) ? null : "thieu_tai_nguyen";
}

/** Nâng cấp. Trả tiền ngay. Thợ bận hoặc còn đợi nhà khác xong thì vào hàng chờ. */
export function upgrade(e: Economy, ct: BuildingId, now: number): EconomyError | null {
  advanceEconomy(e, now);
  const bad = checkUpgrade(e, ct, now);
  if (bad) return bad;
  const cap = plannedLevel(e, ct) + 1;
  pay(e, upgradeCost(ct, cap), now);
  e.cho.push({ ct, cap });
  dispatch(e, now);
  return null;
}

/**
 * Hủy việc đang chờ (việc cấp cao nhất) của một công trình, hoàn lại tài nguyên tới khi đầy kho, để không ai đem hàng chờ ra làm kho kín.
 * Việc chờ khác mà cần tới nó thì hủy theo. Việc đã khởi công thì không hủy được.
 */
export function cancelUpgrade(e: Economy, ct: BuildingId, now: number): EconomyError | null {
  advanceEconomy(e, now);
  const i = e.cho.map((j) => j.ct).lastIndexOf(ct);
  if (i < 0) return "khong_co_viec_xay";
  settle(e, now);
  const old = e.cho;
  e.cho = [];
  old.forEach((j, k) => {
    if (k !== i && plannedLevel(e, j.ct) === j.cap - 1 && !upgradeNeeds(e, j.ct).length) return void e.cho.push(j);
    const cost = upgradeCost(j.ct, j.cap), room = storage(e);
    for (const id of RESOURCE_IDS) e.kho[id] = Math.max(e.kho[id], Math.min(room[id], e.kho[id] + cost[id]));
  });
  return null;
}

/** Bớt thời gian một việc đang xây, ví dụ khi bang hội giúp. `viec` là chỗ của nó trong e.xay. */
export function speedUp(e: Economy, viec: number, giamMs: number, now: number): EconomyError | null {
  advanceEconomy(e, now);
  const j = e.xay[viec];
  if (!j) return "khong_co_viec_xay";
  j.t1 = Math.max(now, j.t1 - whole(giamMs));
  advanceEconomy(e, now);
  return null;
}

/** Đổi tốc độ xây, ví dụ cho người vào trễ. Việc đã khởi công giữ nguyên giờ xong. */
export function setBuildSpeed(e: Economy, tocXay: number, now: number): void {
  advanceEconomy(e, now);
  if (Number.isFinite(tocXay) && tocXay > 0) e.tocXay = tocXay;
}

/** Đổi phần cộng sản lượng. Phần đã làm ra tới lúc này vẫn tính theo mức cũ. Trả về true nếu có đổi. */
export function setYield(e: Economy, them: number, now: number): boolean {
  if ((e.sanLuong ?? 0) === them) return false;
  advanceEconomy(e, now);
  settle(e, now);
  e.sanLuong = them;
  return true;
}

/** Đổi tốc độ chữa thương. Đợt đang chữa giữ nguyên giờ xong. */
export function setHealSpeed(e: Economy, tocChua: number): void {
  if (Number.isFinite(tocChua) && tocChua > 0) e.tocChua = tocChua;
}

export function checkTrain(e: Economy, he: TroopId, bac: Tier, soLuong: number, now: number): EconomyError | null {
  if (!TROOP_IDS.includes(he) || !Object.hasOwn(TIERS, bac) || !isCount(soLuong)) return "khong_hop_le";
  if (!isTierOpen(e, bac)) return "bac_chua_mo";
  if (e.luyen) return "dang_luyen";
  if (soLuong > trainBatch(e)) return "qua_dong";
  return canAfford(resourcesAt(e, now), trainCost(bac, soLuong)) ? null : "thieu_tai_nguyen";
}

/** Luyện đệ tử. Mỗi lúc một đợt. */
export function train(e: Economy, he: TroopId, bac: Tier, soLuong: number, now: number): EconomyError | null {
  advanceEconomy(e, now);
  const bad = checkTrain(e, he, bac, soLuong, now);
  if (bad) return bad;
  pay(e, trainCost(bac, soLuong), now);
  e.luyen = { he, bac, soLuong, t0: now, t1: now + trainTime(e, bac, soLuong) };
  return null;
}

export function checkHeal(e: Economy, soLuong: number, now: number): EconomyError | null {
  if (!isCount(soLuong)) return "khong_hop_le";
  if (e.chua) return "dang_chua";
  const waiting = countTroops(e.thuong);
  if (!waiting) return "khong_co_thuong_binh";
  if (soLuong > waiting) return "qua_dong";
  return canAfford(resourcesAt(e, now), healPlan(e, soLuong).gia) ? null : "thieu_tai_nguyen";
}

/** Chữa thương. Mỗi lúc một đợt, bậc cao được chữa trước. */
export function heal(e: Economy, soLuong: number, now: number): EconomyError | null {
  advanceEconomy(e, now);
  const bad = checkHeal(e, soLuong, now);
  if (bad) return bad;
  const { quan, gia, ms } = healPlan(e, soLuong);
  pay(e, gia, now);
  addTroops(e.thuong, quan, -1);
  e.chua = { quan, t0: now, t1: now + ms };
  return null;
}

export function checkRecruit(e: Economy, id: HeroId): EconomyError | null {
  if (!Object.hasOwn(HEROES, id)) return "khong_hop_le";
  if (e.hiepKhach.some((h) => h.id === id)) return "da_co_hiep_khach";
  if (e.hiepKhach.length >= heroSeats(e)) return "tuu_quan_day";
  return e.danhVong >= heroPrice(e)! ? null : "thieu_danh_vong";
}

/** Mời đích danh một hiệp khách bằng Danh Vọng. Không quay ngẫu nhiên. */
export function recruit(e: Economy, id: HeroId, now: number): EconomyError | null {
  advanceEconomy(e, now);
  const bad = checkRecruit(e, id);
  if (bad) return bad;
  e.danhVong -= heroPrice(e)!;
  e.hiepKhach.push({ id, cap: 1, kinhNghiem: 0 });
  return null;
}

export function checkClaim(e: Economy, now: number): EconomyError | null {
  if (!isQuestDone(e)) return "viec_chua_xong";
  return questCredits(e, now) > 0 ? null : "het_luot_viec";
}

/** Nhận thưởng việc đang làm rồi nhận việc mới. */
export function claimQuest(e: Economy, now: number): EconomyError | null {
  advanceEconomy(e, now);
  const bad = checkClaim(e, now);
  if (bad) return bad;
  grant(e, questReward(e), now);
  e.viec.xong++;
  nextQuest(e, now);
  return null;
}

/** Đổi việc khác. Mất một lượt, không có thưởng. Để không ai bị kẹt vì một việc chưa làm nổi. */
export function swapQuest(e: Economy, now: number): EconomyError | null {
  advanceEconomy(e, now);
  if (questCredits(e, now) <= 0) return "het_luot_viec";
  nextQuest(e, now);
  return null;
}

// ---------------------------------------------------------------- Máy chủ gọi khi có chuyện ở ngoài

/** Cộng thưởng. Tài nguyên chỉ cộng tới khi đầy kho, phần dư mất. */
export function grant(e: Economy, reward: Reward, now: number): void {
  advanceEconomy(e, now);
  settle(e, now);
  const room = storage(e);
  for (const id of RESOURCE_IDS) e.kho[id] = Math.max(e.kho[id], Math.min(room[id], e.kho[id] + whole(reward[id] ?? 0)));
  e.danhVong += whole(reward.danhVong ?? 0);
  const exp = Math.floor(whole(reward.kinhNghiem ?? 0) * (1 + ECONOMY.hero.studyPerLevel * (e.cap.tang_kinh - 1)) * (e.luat?.kinhNghiem ?? 1));
  if (exp) for (const h of e.hiepKhach) if (!reward.hiepKhach || reward.hiepKhach.includes(h.id)) addExp(h, exp);
}

/** Bị cướp: mất tối đa `tyLe` (0 tới 1) phần tài nguyên nằm ngoài kho kín. Trả về số bị lấy, luôn là số nguyên. */
export function plunder(e: Economy, now: number, tyLe: number): Resources {
  advanceEconomy(e, now);
  settle(e, now);
  const safe = safeStock(e), k = Math.min(1, Math.max(0, tyLe || 0)), taken: Resources = { luong: 0, go: 0, sat: 0 };
  for (const id of RESOURCE_IDS) {
    taken[id] = whole((e.kho[id] - safe[id]) * k);
    e.kho[id] -= taken[id];
  }
  return taken;
}

/** Cho quân ra khỏi nhà. Không đủ thì không ai đi. */
export function takeTroops(e: Economy, quan: Troops): EconomyError | null {
  let valid = true, enough = true;
  eachKind((he, bac) => {
    const n = quan[he][bac];
    if (n !== 0 && !isCount(n)) valid = false;
    if (n > e.quan[he][bac]) enough = false;
  });
  if (!valid || !countTroops(quan)) return "khong_hop_le";
  if (!enough) return "khong_du_quan";
  addTroops(e.quan, quan, -1);
  return null;
}

/** Quân khỏe về nhà. */
export function returnTroops(e: Economy, quan: Troops): void {
  eachKind((he, bac) => { e.quan[he][bac] += whole(quan[he][bac]); });
}

/** Đưa người trọng thương vào Y Quán. Hết chỗ thì phần dư thành quân khỏe ở nhà, không ai mất trắng. */
export function addWounded(e: Economy, quan: Troops): void {
  let free = Math.max(0, infirmaryBeds(e) - woundedCount(e));
  eachKind((he, bac) => {
    const n = whole(quan[he][bac]), stay = Math.min(n, free);
    free -= stay;
    e.thuong[he][bac] += stay;
    e.quan[he][bac] += n - stay;
  });
}

/** Tổng đàn bị công: quân ở nhà mất phần chết, phần trọng thương vào Y Quán. */
export function loseTroops(e: Economy, nang: Troops, chet: Troops): void {
  const hurt = noTroops();
  eachKind((he, bac) => {
    const left = e.quan[he][bac] - Math.min(e.quan[he][bac], whole(chet[he][bac]));
    hurt[he][bac] = Math.min(left, whole(nang[he][bac]));
    e.quan[he][bac] = left - hurt[he][bac];
  });
  addWounded(e, hurt);
}
