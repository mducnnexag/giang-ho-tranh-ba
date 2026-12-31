import { campTroops } from "./camps";
import { countTroops, troopsOf, type Part } from "./combat";
import { SECTS, type SectId } from "./config";
import {
  RESOURCE_IDS, armyCapacity, armySlots, canAfford, checkUpgrade, claimQuest, heal, isTierOpen, plannedLevel, questCredits, recruit, resourcesAt, swapQuest, train, trainBatch, trainCost, upgrade,
  upgradeCost, woundedCount, type Economy,
} from "./economy";
import { BUILDING_IDS, banditReward, type BuildingId, type Tier } from "./economy-config";
import { HERO_IDS, heroMods, heroSpells, type HeroId, type OwnedHero } from "./heroes";
import { DAY_MS, WAR_HOURS, inWarHours, vnAt, vnDay, vnTime } from "./hours";
import { MAP, cellAt } from "./map";
import { positionAt } from "./march";
import { autoMuster, forecast, type Muster } from "./muster";
import type { Point } from "./path";
import type { Realm } from "./realm";
import { hash2 } from "./rng";
import { SCROLL, type ScrollView } from "./scroll";
import { pickBase } from "./spawn";
import { MAX_SLOTS, kindOf, type Army, type Camp, type Player } from "./state";

const MINUTE = 60_000;

export const BOT = {
  /** Mã của bot luôn bắt đầu bằng chuỗi này. Mã người thật là bản băm nên không bao giờ trùng */
  key: "bot:",
  /** Cứ chừng này một lượt, xê dịch 0 hoặc 1 phút, nên hai lượt cách nhau 4-6 phút */
  turnMs: 5 * MINUTE,
  /** Đêm khuya thì cứ `nightEvery` lượt chỉ làm một */
  night: { from: 0, to: 6 },
  nightEvery: 3,
  /**
   * Bot chỉ khởi công Tổng Đàn cấp 2, 3, ... 10 khi đã chơi được chừng này ngày, để không bỏ xa người thật.
   * Mỗi bot nhanh chậm khác nhau `pace` phần.
   */
  hallDays: [0, 0.3, 1, 2.2, 4, 6.5, 10, 14, 20],
  pace: 0.25,
  /** Giữ quân tới chừng này phần sức chứa rồi mới xây, và nhiều nhất chừng này phần */
  fill: { first: 0.5, full: 0.85 },
  camp: {
    /** Mỗi ngày dẹp nhiều nhất chừng này trại, tùy bot và tùy hôm, chia đều từ giờ `spread[0]` tới `spread[1]` để lúc nào cũng có quân qua lại */
    perDay: [8, 14],
    spread: [6, 19],
    /** Chỉ dẹp trại trong tầm này, và chỉ khi tính ra còn ít nhất chừng này phần quân */
    range: 70,
    keep: 0.75,
    /** Đạo quân ít hơn chừng này phần sức chứa thì ở nhà dưỡng sức */
    minFill: 0.4,
    /** Trại gần nhà người thật hơn mức này thì nhường */
    leave: 14,
  },
  hunt: {
    /** Mỗi bot mỗi ngày chỉ rình trong một giờ, giờ nào thì tùy hôm, từ `from` tới trước `to` */
    from: 9,
    to: 19,
    chance: 0.5,
    range: 60,
    /** Chỉ đánh khi chắc thắng và còn ít nhất chừng này phần quân */
    keep: 0.6,
    /** Người chơi chưa đủ chừng này ngày, hoặc Tổng Đàn thấp hơn mức này, thì coi là người mới và không đụng tới */
    minDays: 2,
    minHall: 4,
  },
  /** Từ chừng này phút trước 20:00 thì không đi đâu nữa, để tối quân có mặt ở nhà */
  curfewMin: 20,
  /** Mỗi tối chừng này phần số bot ra tranh bí kíp */
  scrollShare: 0.3,
  trapChance: 0.08,
} as const;

export interface BotSect { ten: string; phai: SectId; vung: number }
/** Mười môn phái máy. vung: vùng muốn dựng tổng đàn, 1-6 là các vùng ngoài. */
export const BOT_SECTS: readonly BotSect[] = [
  { ten: "Hắc Đàm Tự", phai: "thieu_lam", vung: 1 },
  { ten: "Trúc Ảnh Lâu", phai: "duong_mon", vung: 2 },
  { ten: "Xích Phong Tự", phai: "thieu_lam", vung: 3 },
  { ten: "Thạch Cốc Môn", phai: "duong_mon", vung: 4 },
  { ten: "Lưu Vân Quán", phai: "con_lon", vung: 5 },
  { ten: "Khê Nguyệt Các", phai: "con_lon", vung: 6 },
  { ten: "Dạ Vũ Đường", phai: "duong_mon", vung: 1 },
  { ten: "Tùng Hạc Viện", phai: "con_lon", vung: 3 },
  { ten: "Hoàng Thạch Viện", phai: "thieu_lam", vung: 4 },
  { ten: "Tuyết Tùng Môn", phai: "con_lon", vung: 5 },
];

export const isBot = (p: Pick<Player, "key">): boolean => p.key.startsWith(BOT.key);

/**
 * Cho đủ mười môn phái máy vào thế giới, trả về mã của họ. Gọi lại bao nhiêu lần cũng không thêm ai.
 * Realm luôn xếp người mới vào vùng thưa nhất, nên bot chỉ về đúng vùng mong muốn khi vào lúc thế giới còn trống.
 */
export function addBots(realm: Realm, now: number, seed: number): number[] {
  const ids: number[] = [];
  BOT_SECTS.forEach((b, i) => {
    const key = `${BOT.key}${i + 1}`, bases = [...realm.players.values()].map((p) => p.base);
    let s = seed + i * 1000;
    if (!realm.findByKey(key)) for (let k = 0; k < 60; k++) {
      const at = pickBase(bases, seed + i * 1000 + k);
      if (at && cellAt(...at) === b.vung) { s = seed + i * 1000 + k; break; }
    }
    // Có người thật lấy mất tên thì thêm số
    for (const ten of [b.ten, `${b.ten} 2`, `Phái Máy ${i + 1}`]) {
      const p = realm.join(ten, b.phai, key, now, s);
      if (typeof p !== "string") { ids.push(p.id); break; }
    }
  });
  return ids;
}

/** Lượt kế tiếp của bot này, luôn sau `now`. Chỉ tính từ mã và giờ nên không phải lưu. Các lượt rơi vào phút chẵn để nhiều bot thức cùng lúc. */
export function nextBotTurn(id: number, now: number): number {
  const at = (k: number) => k * BOT.turnMs + (id % 5) * MINUTE + (hash2(id, k, 61) < 0.5 ? 0 : MINUTE);
  for (let k = Math.floor(now / BOT.turnMs) - 2; ; k++) {
    const t = at(k), { hour } = vnTime(t);
    if (t > now && (hour < BOT.night.from || hour >= BOT.night.to || (k + id) % BOT.nightEvery === 0)) return t;
  }
}

/** Cấp Tổng Đàn cao nhất mà bot này được khởi công lúc này. */
export function botHallLimit(p: Pick<Player, "id" | "created">, now: number): number {
  const days = (now - p.created) / DAY_MS, slow = 1 + BOT.pace * (2 * hash2(p.id, 7, 13) - 1);
  return 1 + BOT.hallDays.filter((d) => days >= d * slow).length;
}

// ---------------------------------------------------------------- Việc ở nhà

/** Nhà nên nâng tiếp: việc Kỳ Nhân giao trước, rồi tới nhà thấp nhất. Thiếu tài nguyên thì vẫn trả về, để biết mà đợi. */
function nextBuilding(e: Economy, now: number, hall: number): BuildingId | null {
  const q = e.viec.dang;
  const rank = (ct: BuildingId) => plannedLevel(e, ct) - (q.loai === "khoi_cong" && q.ct === ct && plannedLevel(e, ct) < q.cap ? 9 : ct === "tong_dan" ? 0.5 : ct === "nong_trang" || ct === "lam_truong" || ct === "mo_sat" ? 0.2 : 0);
  return BUILDING_IDS.filter((ct) => {
    if (ct === "tong_dan" && plannedLevel(e, ct) >= hall) return false;
    const bad = checkUpgrade(e, ct, now);
    return !bad || bad === "thieu_tai_nguyen";
  }).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

/** Lo mọi việc ở nhà, trả về số lệnh đã làm. away: số quân đang ở ngoài. Không dùng số ngẫu nhiên, nên chạy thử trên bản sao thì biết trước có việc gì để làm không. */
function tend(e: Economy, now: number, hall: number, away: number): number {
  let done = 0;
  const ok = (bad: unknown) => { if (bad === null) done++; return bad === null; };
  while (ok(claimQuest(e, now)));
  for (const id of HERO_IDS) if (!e.hiepKhach.some((h) => h.id === id)) ok(recruit(e, id, now));
  for (let n = countTroops(e.thuong); n >= 1 && !e.chua; n = Math.floor(n / 2)) ok(heal(e, n, now));

  const he = SECTS[e.phai].troop, bac = ([2, 1, 0] as Tier[]).find((b) => isTierOpen(e, b))!;
  const drill = (fill: number) => {
    if (e.luyen) return;
    const have = resourcesAt(e, now), total = countTroops(e.quan) + woundedCount(e) + away;
    const want = Math.min(trainBatch(e), Math.floor(fill * armySlots(e) * armyCapacity(e)) - total);
    const n = Math.min(want, ...RESOURCE_IDS.map((r) => Math.floor(have[r] / trainCost(bac, 1)[r])));
    // Đợi gom đủ một đợt đáng kể, đừng luyện lắt nhắt vài người
    if (n >= Math.max(30, Math.min(want, trainBatch(e) / 2))) ok(train(e, he, bac, n, now));
  };
  drill(BOT.fill.first);
  let next = nextBuilding(e, now, hall);
  while (next && canAfford(resourcesAt(e, now), upgradeCost(next, plannedLevel(e, next) + 1)) && ok(upgrade(e, next, now))) next = nextBuilding(e, now, hall);
  if (!next || e.xay.length + e.cho.length >= 3) drill(BOT.fill.full);
  // Việc luyện quân mà quân đã đủ thì vẫn luyện một ít cho xong việc
  const q = e.viec.dang;
  if (q.loai === "luyen" && !e.luyen) ok(train(e, he, 0, Math.min(trainBatch(e), q.can - e.viec.tienDo), now));
  return done;
}

// ---------------------------------------------------------------- Việc ở ngoài

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const spotOf = (a: Army, now: number): Point => { const p = positionAt(a, now); return [p.x, p.z]; };

function partOf(p: Player, m: Muster): Part {
  const heroes = m.tuong.map((id) => p.eco.hiepKhach.find((h) => h.id === id) ?? null) as [OwnedHero | null, OwnedHero | null];
  return { sect: p.sect, quan: troopsOf(m.he, m.quan), mods: heroMods(...heroes), chieu: heroSpells(...heroes) };
}

function nearestCamp(realm: Realm, from: Point): Camp | null {
  let best: Camp | null = null, near = Infinity;
  for (const c of realm.camps.values()) { const d = Math.hypot(c.x - from[0], c.z - from[1]); if (d < near) { near = d; best = c; } }
  return best;
}

/** Trại đáng đi nhất: thắng chắc, thưởng nhiều so với thời gian đi. */
function bestCamp(realm: Realm, p: Player, us: Part, now: number): Camp | null {
  const people = [...realm.players.values()].filter((q) => !isBot(q)), busy = new Set([...realm.armies.values()].map((a) => a.muc));
  const cap = Math.min(10, p.eco.cap.tong_dan + 2), q = p.eco.viec.dang, wins = new Map<string, boolean>(), inner = realm.open(now).vungTrong;
  const list = [...realm.camps.values()].filter((c) => c.tu <= now && c.cap <= cap && !busy.has(c.id) && (inner || MAP.regions.find((g) => g.id === cellAt(c.x, c.z))?.ring === "outer")).map((c) => ({ c, d: dist(p.base, [c.x, c.z]) }))
    .filter(({ c, d }) => d <= BOT.camp.range && !people.some((h) => dist(h.base, [c.x, c.z]) < BOT.camp.leave))
    .map(({ c, d }) => ({ c, worth: (banditReward(c.cap).luong * (q.loai === "dep_trai" && c.cap >= q.cap ? 2 : 1)) / (d + 30) }))
    .sort((a, b) => b.worth - a.worth);
  for (const { c } of list) {
    const quan = campTroops(c), key = JSON.stringify(quan);
    if (!wins.has(key)) { const f = forecast(us, { sect: null, quan, mods: heroMods(null, null) }); wins.set(key, f.thang && f.con >= BOT.camp.keep); }
    if (wins.get(key)) return c;
  }
  return null;
}

/** Hôm nay đã có bot nào đánh người này chưa. Đọc từ báo cáo của hai bên và từ những đạo quân đang đuổi, nên máy chủ khởi động lại vẫn nhớ. */
function botheredToday(realm: Realm, person: number, now: number): boolean {
  const day = vnDay(now), bot = (id: number) => { const p = realm.players.get(id); return !!p && isBot(p); };
  const met = (owner: number, other: (id: number) => boolean) =>
    (realm.reports.get(owner) ?? []).some((r) => r.loai === "giao_tranh" && vnDay(r.luc) === day && r.doi?.some((d) => kindOf(d.id) === "quan" && other(Math.floor(d.id / MAX_SLOTS))));
  if (met(person, bot)) return true;
  for (const p of realm.players.values()) if (isBot(p) && met(p.id, (id) => id === person)) return true;
  for (const a of realm.armies.values()) if (a.muc !== null && kindOf(a.muc) === "quan" && Math.floor(a.muc / MAX_SLOTS) === person && bot(a.owner)) return true;
  return false;
}

export function isBotPrey(realm: Realm, a: Army, us: Part, now: number): boolean {
  const o = realm.players.get(a.owner);
  if (!o || isBot(o) || o.moi > now || now - Math.max(o.created, realm.season?.batDau ?? 0) < BOT.hunt.minDays * DAY_MS || o.eco.cap.tong_dan < BOT.hunt.minHall) return false;
  if (a.phan.length > 1 || a.f || a.thua || a.mien > now) return false;
  const them = a.phan[0]!, f = forecast(us, { sect: them.sect, quan: troopsOf(them.he, them.quan), mods: them.mods }, 1);
  return f.thang && f.con >= BOT.hunt.keep && !botheredToday(realm, a.owner, now);
}

/** Từ sát giờ tranh đoạt tới 22:00 thì quân ở nhà. */
export function botCurfew(now: number): boolean {
  const day = vnDay(now);
  if (WAR_HOURS.to - WAR_HOURS.from >= 24) return false; // bản chơi thử mở cả ngày
  return now >= vnAt(day, WAR_HOURS.from) - BOT.curfewMin * MINUTE && now < vnAt(day, WAR_HOURS.to);
}
/** Tối nay bot này có ra tranh bí kíp không. */
export const botWantsScroll = (id: number, now: number): boolean => hash2(id, vnDay(now), 97) < BOT.scrollShare;

function goForScroll(realm: Realm, p: Player, slot: number, us: Part, now: number, scroll: ScrollView): void {
  if (scroll.phase === "dat") {
    if (dist(p.base, scroll.place!) > 1) realm.march(p.id, slot, [scroll.place![0], scroll.place![1]], now);
  } else if (scroll.phase === "mang") {
    const a = realm.armies.get(scroll.army!);
    if (a && a.owner !== p.id && isBotPrey(realm, a, us, now)) realm.march(p.id, slot, { muc: a.id }, now);
  }
}

/**
 * Một lượt của môn phái máy. Ra lệnh qua đúng những hàm mà người thật dùng, không được ưu đãi gì.
 * scroll: tình hình bí kíp, nếu thế giới đã có. Không có thì bot ở nhà mọi tối.
 */
export function botPlay(realm: Realm, id: number, now: number, rng: () => number, scroll: ScrollView | null = null): void {
  realm.advance(now);
  const p = realm.players.get(id);
  if (!p) return;
  const e = realm.eco(p, now), hall = botHallLimit({ id, created: Math.max(p.created, realm.season?.batDau ?? 0) }, now); // mùa mới thì ai cũng xây lại từ đầu
  const mine = () => [...realm.armies.values()].filter((a) => a.owner === id);
  const away = () => mine().reduce((s, a) => s + a.phan.reduce((k, part) => k + part.quan[0] + part.quan[1] + part.quan[2], 0), 0);
  // Thử trên bản sao trước: không có việc gì thì khỏi ghi ổ đĩa
  if (tend(JSON.parse(JSON.stringify(e)) as Economy, now, hall, away())) realm.manage(id, now, (x) => (tend(x, now, hall, away()), null));
  // Việc quá sức thì lâu lâu đổi việc khác
  const q = e.viec.dang;
  if (q.loai === "dep_trai" && rng() < 0.02 && questCredits(e, now) > 0) realm.manage(id, now, (x) => swapQuest(x, now));

  if ((q.loai === "do_tham" || rng() < 0.01) && !realm.scouts.some((s) => s.owner === id)) {
    const near = nearestCamp(realm, p.base);
    if (near) realm.scout(id, { muc: near.id }, now);
  }
  if (SECTS[p.sect].traps && rng() < BOT.trapChance && realm.traps.filter((b) => b.owner === id).length < SECTS[p.sect].traps) {
    const goc = rng() * 2 * Math.PI, xa = 8 + rng() * 12;
    realm.setTrap(id, [p.base[0] + Math.cos(goc) * xa, p.base[1] + Math.sin(goc) * xa], now);
  }

  const home = botCurfew(now), scrolling = (home || inWarHours(now)) && scroll !== null && scroll.phase !== "giu" && botWantsScroll(id, now);
  for (const a of mine()) {
    const waiting = scrolling && scroll.phase === "dat" && a.state !== "ve" && dist(a.path.at(-1)!, scroll.place!) <= SCROLL.reach;
    const chasing = scrolling && scroll.phase === "mang" && a.muc === scroll.army;
    if (a.state === "dung" ? !waiting && a.muc === null : a.state === "di" && home && !waiting && !chasing) realm.recall(id, a.slot, now);
  }
  if (home && !scrolling) return;

  const heroBusy = (h: HeroId) => mine().some((a) => a.phan.some((part) => part.owner === id && part.tuong.includes(h)));
  const { hour } = vnTime(now), today = vnDay(now), huntHour = BOT.hunt.from + Math.floor(hash2(id, today, 31) * (BOT.hunt.to - BOT.hunt.from));
  // Còn được bảo hộ người mới thì bot cũng không gây sự, và chưa rời trại quá số chuyến trong ngày
  let hunting = hour === huntHour && p.moi <= now && rng() < BOT.hunt.chance;
  const [few, many] = BOT.camp.perDay, all = few + Math.floor(hash2(id, today, 53) * (many - few + 1));
  const [dawn, dusk] = BOT.camp.spread, most = Math.min(all, 1 + Math.floor((all * Math.max(0, now - vnAt(today, dawn))) / ((dusk - dawn) * 3_600_000)));
  let trips = p.trai[0] === today ? p.trai[1] : 0;
  for (let slot = 0; slot < armySlots(e); slot++) {
    if (realm.armyOf(id, slot)) continue;
    const m = autoMuster(e, heroBusy);
    if (m.quan[0] + m.quan[1] + m.quan[2] < armyCapacity(e) * BOT.camp.minFill) return;
    const us = partOf(p, m);
    if (scrolling) { goForScroll(realm, p, slot, us, now, scroll); return; }
    if (hunting) {
      hunting = false;
      const prey = [...realm.armies.values()].filter((a) => a.owner !== id && dist(spotOf(a, now), p.base) <= BOT.hunt.range).sort((a, b) => a.id - b.id).find((a) => isBotPrey(realm, a, us, now));
      if (prey && realm.march(id, slot, { muc: prey.id }, now, m) === null) continue;
    }
    if (trips >= most) return;
    const c = bestCamp(realm, p, us, now);
    if (!c) return;
    if (realm.march(id, slot, { muc: c.id }, now, m) === null) trips++;
  }
}
