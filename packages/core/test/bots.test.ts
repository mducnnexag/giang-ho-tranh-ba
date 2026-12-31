import { describe, expect, it } from "vitest";
import {
  BASE_ID, BOT, BOT_SECTS, DAY_MS, HOUR_MS, MAX_SLOTS, RESOURCE_IDS, Realm, REALM_ROWS, SECT_IDS, addBots, advanceScroll, botCurfew, botHallLimit, botPlay, botWantsScroll, cellAt, cleanName, countTroops, createRng, isBot, kindOf,
  newScroll, nextBotTurn, pickBase, regionById, resourcesAt, returnTroops, scrollArrive, scrollView, troopsOf, vnDay, vnTime, type Player, type ScrollView,
} from "../src";

const T0 = Date.parse("2027-01-04T12:00:00+07:00"), MIN = 60_000;

function world(seed = 5) {
  const realm = new Realm();
  realm.start(T0, seed);
  return { realm, ids: addBots(realm, T0, seed) };
}
/** Chép thế giới qua ổ đĩa, như khi máy chủ khởi động lại */
function reload(realm: Realm): Realm {
  const copy = new Realm();
  for (let i = 0; i < REALM_ROWS; i++) copy.load(i, realm.row(i));
  copy.start(T0, 1);
  return copy;
}

interface Count { wakes: number; rows: number; orders: Record<string, number>; errors: Record<string, number> }
/** Chạy thế giới như máy chủ: xử lý từng việc đúng giờ, bot tới lượt thì chơi, ghi ổ đĩa mỗi 15 giây. */
function run(realm: Realm, ids: number[], from: number, to: number, each: (now: number, bot: number | null) => void = () => {}, count?: Count): void {
  if (count) for (const k of ["march", "recall", "manage", "setTrap", "scout"] as const) {
    const real = realm[k].bind(realm) as (...a: unknown[]) => string | null;
    (realm as unknown as Record<string, unknown>)[k] = (...a: unknown[]) => {
      const e = real(...a);
      count.orders[k] = (count.orders[k] ?? 0) + 1;
      if (e) count.errors[`${k} ${e}`] = (count.errors[`${k} ${e}`] ?? 0) + 1;
      return e;
    };
  }
  const turns = new Map(ids.map((id) => [id, nextBotTurn(id, from)]));
  let save = Infinity;
  for (;;) {
    const now = Math.min(realm.nextEvent() ?? Infinity, ...turns.values());
    if (save < now) { if (count) count.rows += realm.dirty.size + 1; realm.dirty.clear(); realm.news.clear(); save = Infinity; }
    if (now > to) return;
    if (count) count.wakes++;
    realm.advance(now);
    each(now, null);
    for (const [id, t] of turns) if (t <= now) {
      botPlay(realm, id, t, createRng(id * 7919 + t / 1000));
      turns.set(id, nextBotTurn(id, t));
      each(now, id);
    }
    if (realm.dirty.size && save === Infinity) save = now + 15_000;
  }
}

describe("mười môn phái máy", () => {
  it("tên hợp lệ và không trùng, đủ ba phái, vùng nào cũng có", () => {
    expect(BOT_SECTS).toHaveLength(10);
    expect(new Set(BOT_SECTS.map((b) => b.ten.toLowerCase())).size).toBe(10);
    for (const b of BOT_SECTS) { expect(cleanName(b.ten)).toBe(b.ten); expect(regionById(b.vung)!.ring).toBe("outer"); }
    expect(new Set(BOT_SECTS.map((b) => b.phai)).size).toBe(SECT_IDS.length);
    expect(new Set(BOT_SECTS.map((b) => b.vung)).size).toBe(6);
  });
  it("vào thế giới trống thì ai về đúng vùng nấy, gọi lại không thêm ai", () => {
    for (const seed of [1, 2, 3]) {
      const { realm, ids } = world(seed), bots = ids.map((id) => realm.players.get(id)!);
      expect(bots.map((p) => [p.name, p.sect, cellAt(...p.base)])).toEqual(BOT_SECTS.map((b) => [b.ten, b.phai, b.vung]));
      expect(bots.every(isBot)).toBe(true);
      expect(addBots(realm, T0 + 1000, seed)).toEqual(ids);
      expect(realm.players.size).toBe(10);
    }
  });
  it("người thật lấy mất tên thì bot vẫn vào được với tên khác", () => {
    const realm = new Realm();
    realm.start(T0, 1);
    const p = realm.join(BOT_SECTS[0]!.ten, "con_lon", "abc", T0, 1) as Player;
    expect(isBot(p)).toBe(false);
    expect(addBots(realm, T0, 1)).toHaveLength(10);
  });
});

describe("nhịp chơi", () => {
  it("ban ngày 4-6 phút một lượt, đêm khuya thưa hơn, luôn sau giờ đang hỏi", () => {
    for (const id of [1, 4, 9]) {
      let day = 0, night = 0;
      for (let t = nextBotTurn(id, T0); t < T0 + DAY_MS; ) {
        const next = nextBotTurn(id, t), gap = (next - t) / MIN;
        expect(next).toBeGreaterThan(t);
        expect(nextBotTurn(id, next - 1)).toBe(next);
        expect(gap).toBeGreaterThanOrEqual(4);
        expect(gap).toBeLessThanOrEqual(17);
        if (vnTime(t).hour < BOT.night.to) night++; else { day++; if (vnTime(next).hour >= BOT.night.to) expect(gap).toBeLessThanOrEqual(6); }
        t = next;
      }
      expect(day).toBeGreaterThan(205);
      expect(night).toBeLessThan(30);
    }
  });
  it("mười bot không dồn vào một phút", () => {
    const at = Array.from({ length: 10 }, (_, i) => nextBotTurn(i + 1, T0));
    expect(new Set(at).size).toBeGreaterThanOrEqual(4);
  });
});

it("mười bot chơi 7 ngày: lên Tổng Đàn 5-7, đúng luật, nhẹ ổ đĩa, tối nào cũng ở nhà", { timeout: 20_000 }, () => {
  const { realm, ids } = world(), count: Count = { wakes: 0, rows: 0, orders: {}, errors: {} };
  let outside = 0, nights = 0;
  run(realm, ids, T0, T0 + 7 * DAY_MS, (now, bot) => {
    if (vnTime(now).hour >= 20 && vnTime(now).hour < 22) { nights++; outside += realm.armies.size; }
    if (bot === null) return;
    const e = realm.players.get(bot)!.eco, have = resourcesAt(e, now);
    for (const r of RESOURCE_IDS) if (!(have[r] >= 0)) throw new Error(`${r} âm`);
    for (const t of Object.values(e.quan).flat()) if (!Number.isInteger(t) || t < 0) throw new Error("số quân sai");
  }, count);
  const bots = ids.map((id) => realm.players.get(id)!), end = T0 + 7 * DAY_MS;
  for (const p of bots) {
    expect(p.eco.cap.tong_dan).toBeGreaterThanOrEqual(5);
    expect(p.eco.cap.tong_dan).toBeLessThanOrEqual(7);
    expect(p.eco.cap.tong_dan).toBeLessThanOrEqual(botHallLimit(p, end));
    expect(p.eco.hiepKhach.length).toBeGreaterThanOrEqual(2);
    expect(p.eco.viec.xong).toBeGreaterThan(15);
    expect(countTroops(p.eco.quan)).toBeGreaterThan(2500);
    expect(p.trai[1]).toBeGreaterThan(2); // mới 12 giờ trưa, còn nửa số chuyến để dành buổi chiều
  }
  // Tối nào cũng ở nhà. Người đi xa lúc 19:40 có thể về trễ vài phút
  expect(nights).toBeGreaterThan(500);
  expect(outside / nights).toBeLessThan(0.05);
  // Lệnh hỏng chỉ có thể do chọn bừa chỗ đặt bẫy
  expect(Object.keys(count.errors).filter((k) => !k.startsWith("setTrap"))).toEqual([]);
  const perDay = Object.values(count.orders).reduce((a, b) => a + b, 0) / 7;
  expect(perDay).toBeGreaterThan(200);
  expect(perDay).toBeLessThan(1500);
  // Hạn mức là 100.000 dòng mỗi ngày. Mỗi lần thức cũng có thể tốn một dòng để đặt báo thức
  expect((count.rows + count.wakes) / 7).toBeLessThan(10_000);
});

it("máy chủ khởi động lại giữa chừng thì bot vẫn chơi ra cùng kết quả", { timeout: 20_000 }, () => {
  const a = world(), mid = T0 + 9 * HOUR_MS + 1234, end = T0 + 26 * HOUR_MS;
  run(a.realm, a.ids, T0, mid);
  const b = reload(a.realm);
  run(a.realm, a.ids, mid, end);
  run(b, a.ids, mid, end);
  for (let i = 0; i < REALM_ROWS; i++) expect(JSON.parse(b.row(i))).toEqual(JSON.parse(a.realm.row(i)));
});

it("với người thật: thỉnh thoảng chặn đánh người yếu, mỗi ngày nhiều nhất một lần, và không đụng tới người mới", () => {
  const { realm, ids } = world(), from = T0 + 5 * DAY_MS, to = from + 5 * DAY_MS;
  run(realm, ids, T0, from);
  // Bốn người cùng vùng với hai bot: một người chơi đã lâu, còn lại mỗi người là "mới" theo một kiểu
  const names = ["Lâu Năm", "Còn Bảo Hộ", "Mới Vào", "Đàn Thấp"], people = names.map((ten, i) => {
    const p = realm.join(ten, "thieu_lam", `ma${i}`, from, i + 1) as Player;
    p.base = pickBase([...realm.players.values()].map((q) => q.base), i + 1, 1)!;
    p.moi = i === 1 ? Infinity : 0;
    p.created = i === 2 ? from + 100 * DAY_MS : T0;
    p.eco.cap.tong_dan = i === 3 ? BOT.hunt.minHall - 1 : 6;
    return p;
  });
  const fights = new Map(people.map((p) => [p.id, new Map<number, number>()])), chased = new Set<number>(), out = new Map<number, number>();
  run(realm, ids, from, to, (now) => {
    const { hour } = vnTime(now);
    for (const p of people) {
      // Sáng nào cũng đem 300 quân ra đóng cách nhà vài ô, chiều gọi về. Thua thì hôm sau ra tiếp
      if (hour >= 8 && hour < 19 && out.get(p.id) !== vnDay(now) && !realm.armyOf(p.id, 0)) {
        returnTroops(p.eco, troopsOf("quyen", [300, 0, 0]));
        for (const [x, z] of [[12, 0], [-12, 0], [0, 12], [0, -12]] as const)
          if (realm.march(p.id, 0, [p.base[0] + x, p.base[1] + z], now, { he: "quyen", quan: [300, 0, 0], tuong: [null, null] }) === null) { out.set(p.id, vnDay(now)); break; }
      }
      for (const r of realm.reports.get(p.id) ?? []) if (r.loai === "giao_tranh") fights.get(p.id)!.set(r.id, vnDay(r.luc));
      if (realm.stands.has(BASE_ID + p.id)) throw new Error("bot không được công tổng đàn");
    }
    for (const a of realm.armies.values()) if (a.muc !== null && kindOf(a.muc) === "quan") chased.add(Math.floor(a.muc / MAX_SLOTS));
  });
  const [old, ...fresh] = people.map((p) => [...fights.get(p.id)!.values()]);
  expect(old!.length).toBeGreaterThan(0);
  expect(new Set(old).size).toBe(old!.length);
  expect(fresh).toEqual([[], [], []]);
  for (const p of people.slice(1)) expect(chased.has(p.id)).toBe(false);
}, 20_000);

it("có bí kíp thì vài bot ra tranh, nhặt được thì đem về nhà", { timeout: 20_000 }, () => {
  const { realm, ids } = world(), day = Date.parse("2027-01-08T19:30:00+07:00");
  run(realm, ids, T0, day);
  const s = newScroll(3, day), t = s.when, going = new Set<number>();
  advanceScroll(s, t);
  const play = (now: number, view: ScrollView) => { for (const id of ids) botPlay(realm, id, now, createRng(id), view); };
  expect(botCurfew(t)).toBe(true);
  play(t, scrollView(s));
  for (const a of realm.armies.values()) going.add(a.owner);
  expect([...going].sort()).toEqual(ids.filter((id) => botWantsScroll(id, t)).sort());
  expect(going.size).toBeGreaterThan(0);
  expect(going.size).toBeLessThan(8);
  let now = t;
  while (![...realm.armies.values()].some((a) => a.state === "dung")) { now = realm.nextEvent()!; realm.advance(now); }
  const first = [...realm.armies.values()].find((a) => a.state === "dung")!;
  const u = { army: first.id, owner: first.owner, side: first.owner };
  expect(scrollArrive(s, u, first.path[0]!, now)).toBeNull();
  botPlay(realm, first.owner, now + 5000, createRng(1), scrollView(s));
  expect(first.state).toBe("dung"); // đang đứng nhặt thì không bỏ đi
  advanceScroll(s, now + MIN);
  botPlay(realm, first.owner, now + MIN, createRng(1), scrollView(s));
  expect(first.state).toBe("ve");
});
