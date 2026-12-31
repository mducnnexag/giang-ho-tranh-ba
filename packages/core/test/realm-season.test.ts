import { describe, expect, it } from "vitest";
import {
  ARENA, BASE_ID, POST_ID, SITE_LIST, CAMP_ID, CAMP_SLOTS, CONFIG, MAP, NORMAL_RULES, noTroops, vnDay, REALM_ROWS, Realm, SEASON, advanceEconomy, campTroops, casualties, cellAt, countTroops, answerInvite, createGuild, createRng, heroPrice, makeFighter, marchSpeed, nextArenaTime,
  production, recruit, seasonMidnight, softened, train, trainTime, troopsOf, upgrade, vnAt, type Player, type Point, type RealmOptions, type SeasonRuleId, type SectId,
} from "../src";

const HOUR = 3_600_000, DAY = 24 * HOUR, SECTS: SectId[] = ["thieu_lam", "duong_mon", "con_lon"];
/** 20:05 một tối, trong khung giờ công tổng đàn */
const NIGHT = vnAt(20_800, 20, 5);
const reload = (r: Realm, o: RealmOptions, now: number, rows = Array.from({ length: REALM_ROWS }, (_, i) => i)) => {
  const copy = new Realm(o);
  for (const i of rows) copy.load(i, r.row(i));
  copy.start(now, 0);
  return copy;
};
const world = (o: RealmOptions, now = NIGHT, n = 2, seed = 7) => {
  const r = new Realm(o);
  r.start(now, seed);
  const p = Array.from({ length: n }, (_, i) => r.join(`Người ${i + 1}`, SECTS[(i + 1) % 3]!, `khoa-${i + 1}`, now, i + 1) as Player);
  return { r, p };
};
const strong = (p: Player, n = 3000) => { p.eco.quan = troopsOf("quyen", [n, 0, 0]); p.eco.cap.tong_dan = 6; p.moi = 0; };
const dump = (r: Realm, now: number) => {
  for (const p of r.players.values()) r.eco(p, now);
  return Array.from({ length: REALM_ROWS }, (_, i) => JSON.parse(r.row(i)) as unknown);
};
/** Không có số âm hay NaN ở bất cứ đâu cần dương */
const sane = (r: Realm) => {
  expect(JSON.stringify([r.season, r.arena, ...r.players.values()])).not.toMatch(/null,null,null,null|NaN|Infinity/);
  for (const p of r.players.values()) {
    for (const v of [...Object.values(p.eco.kho), p.eco.danhVong, countTroops(p.eco.quan), countTroops(p.eco.thuong), ...Object.values(p.eco.cap)]) expect(v).toBeGreaterThanOrEqual(0);
    expect(cellAt(...p.base)).toBeGreaterThan(0);
  }
  for (const m of Object.values(r.season!.nguoi)) expect(m.diem).toBeGreaterThanOrEqual(0);
};

describe("khóa theo tuần", () => {
  it("mùa đầu bắt đầu từ nửa đêm, tuần 1 chưa công được tổng đàn, tuần 2 thì được", () => {
    const { r, p } = world({ mua: {} });
    p.forEach((q) => strong(q));
    expect(r.season).toMatchObject({ so: 1, tocDo: 1, batDau: seasonMidnight(NIGHT) });
    expect(r.march(1, 0, { muc: BASE_ID + 2 }, NIGHT)).toBe("tuan_dau");
    expect(r.nextEvent()).toBe(seasonMidnight(NIGHT) + 7 * DAY);
    const later = NIGHT + 7 * DAY;
    expect(r.march(1, 0, { muc: BASE_ID + 2 }, later)).toBeNull();
    expect(r.news.loa.some(([id, chu]) => id === null && chu.startsWith("Tuần 2"))).toBe(true);
  });

  it("tuần 1 chưa vào được vùng trong, trừ khi luật mùa mở sớm", () => {
    const inner = MAP.regions.find((k) => k.ring === "inner")!, to: Point = [inner.x, inner.z];
    const { r, p } = world({ mua: {} });
    p.forEach((q) => strong(q));
    expect(r.march(1, 0, to, NIGHT)).toBe("vung_dong");
    expect(countTroops(p[0]!.eco.quan)).toBe(3000);
    const camp = [...r.camps.values()].find((c) => cellAt(c.x, c.z) === inner.id)!;
    expect(r.march(1, 0, { muc: camp.id }, NIGHT)).toBe("vung_dong");
    r.season!.luat = "khai_quan";
    expect(r.march(1, 0, to, NIGHT)).toBeNull();
    expect(r.march(2, 0, to, NIGHT + 7 * DAY)).toBeNull();
  });

  it("bắt đầu từ tuần 3 thì mở hết ngay, và không báo lại các mốc đã qua", () => {
    const { r, p } = world({ mua: { tuan: 3 } });
    p.forEach((q) => strong(q));
    expect(r.open(NIGHT)).toMatchObject({ danhTongDan: true, vungTrong: true, chinhTa: true });
    expect(r.news.loa).toEqual([]);
    expect(r.march(1, 0, { muc: BASE_ID + 2 }, NIGHT)).toBeNull();
    expect(r.chooseSide(1, "ta", NIGHT)).toBeNull();
    expect(r.chooseSide(1, "chinh", NIGHT)).toBe("da_chon_phe");
  });

  it("không bật mùa thì mọi thứ như cũ: không khóa, không mốc nào", () => {
    const { r } = world({});
    expect([r.season, r.nextEvent(), r.rules]).toEqual([null, r.scroll.when, NORMAL_RULES]);
    expect(r.chooseSide(1, "ta", NIGHT)).toBe("chua_toi_tuan");
    r.deed({ loai: "cuop", nguoi: 1 }, NIGHT);
  });
});

it("bản lưu cũ chưa có mùa thì mở mùa 1 cho mọi người đang có", () => {
  const { r } = world({}, NIGHT, 5);
  const old = Array.from({ length: 30 }, (_, i) => i), copy = reload(r, { mua: {} }, NIGHT + HOUR, old);
  expect(copy.season).toMatchObject({ so: 1, batDau: seasonMidnight(NIGHT) });
  expect(Object.keys(copy.season!.nguoi)).toEqual(["1", "2", "3", "4", "5"]);
  expect([...copy.players.values()].map((p) => p.base)).toEqual([...r.players.values()].map((p) => p.base));
  expect(copy.arena.tiep).toBe(nextArenaTime(NIGHT + HOUR));
});

it("đổi tốc độ tua giữa mùa thì vẫn đứng đúng chỗ trong mùa", () => {
  const { r } = world({ mua: {} }), t = seasonMidnight(NIGHT) + 10 * DAY;
  r.advance(t);
  const fast = reload(r, { mua: { tocDo: SEASON.fast } }, t);
  expect(fast.nextEvent()! - t).toBeCloseTo((4 * DAY) / SEASON.fast, -1);
});

describe("việc trong thế giới tính vào mùa", () => {
  const start = NIGHT + 7 * DAY;
  it("phá tổng đàn là cướp, cướp nhiều thì bị truy nã, ai hạ được thì nhận Danh Vọng", () => {
    const { r, p } = world({ mua: { tuan: 2 } }, start, 6);
    p.forEach((q) => strong(q, 10));
    strong(p[0]!, 4000);
    p[0]!.eco.cap.tong_dan = 10;
    let t = start;
    for (const v of [2, 3, 4]) {
      p[v - 1]!.eco.quan = troopsOf("quyen", [CONFIG.combat.realMen, 0, 0]); // có người giữ nhà mới tính là cướp
      expect(r.march(1, 0, { muc: BASE_ID + v }, t)).toBeNull();
      t = r.armyOf(1, 0)!.t0 + 3 * 60_000 * 4;
      while (r.armyOf(1, 0)) r.advance((t += 60_000));
    }
    expect(r.season!.nguoi[1]!.dem.cuop).toBe(3);
    expect(r.season!.truyNa).toMatchObject([{ nguoi: 1, thuong: SEASON.bounty.base }]);
    // Người 5 chặn đánh quân của người 1
    p[4]!.eco.quan = troopsOf("khinh", [6000, 3000, 3000]);
    p[4]!.eco.cap.tong_dan = 10;
    p[0]!.eco.quan = troopsOf("quyen", [CONFIG.combat.realMen, 0, 0]);
    const fame = p[4]!.eco.danhVong, b = p[0]!.base;
    r.march(1, 0, [b[0] + 4, b[1]], t);
    r.advance((t += 30_000));
    expect(r.march(5, 0, { muc: 8 }, t)).toBeNull();
    r.advance((t += 2 * HOUR));
    expect(r.season!.truyNa).toEqual([]);
    expect(p[4]!.eco.danhVong - fame).toBe(SEASON.bounty.base);
    expect(r.reports.get(5)!.some((x) => x.loai === "su_kien" && x.chu!.includes("truy nã"))).toBe(true);
    expect(r.season!.nguoi[5]!.dem.ha_quan).toBe(1);
  });

  it("công không thành: bên công bị trừ danh tiếng, bên thủ được ghi công một lần", () => {
    const { r, p } = world({ mua: { tuan: 2 } }, start, 3);
    p.forEach((q) => strong(q, 300));
    strong(p[1]!, 5000);
    expect(r.march(1, 0, { muc: BASE_ID + 2 }, start)).toBeNull();
    r.advance(start + HOUR);
    expect(r.season!.nguoi[1]!.dem).toEqual({ thua_cong: 1 });
    expect(r.season!.nguoi[2]!.dem).toEqual({ thu_thang: 1 });
  });

  it("dẹp trại và nâng Tổng Đàn có điểm, đúng giờ xong dù đang ngủ", () => {
    const { r, p } = world({ mua: {} });
    strong(p[0]!, 2000);
    const camp = [...r.camps.values()].filter((c) => c.cap === 1).sort((a, b) => Math.hypot(a.x - p[0]!.base[0], a.z - p[0]!.base[1]) - Math.hypot(b.x - p[0]!.base[0], b.z - p[0]!.base[1]))[0]!;
    expect(r.march(1, 0, { muc: camp.id }, NIGHT)).toBeNull();
    p[1]!.eco.kho = { luong: 1e6, go: 1e6, sat: 1e6 };
    for (const ct of ["tong_dan"] as const) expect(r.manage(2, NIGHT, (e) => upgrade(e, ct, NIGHT))).toBeNull();
    const done = p[1]!.eco.xay[0]!.t1;
    expect(r.nextEvent()).toBeLessThanOrEqual(done);
    r.advance(NIGHT + 20 * HOUR);
    expect(p[1]!.eco.cap.tong_dan).toBe(2);
    expect(r.season!.nguoi[2]).toMatchObject({ dem: { phat_trien: 1 }, diem: 6 });
    expect(r.season!.nguoi[1]!.dem.dep_trai).toBe(1);
  });

  it("người vào trễ được xây nhanh hơn", () => {
    const { r, p } = world({ mua: {} }, NIGHT, 5);
    p.slice(1).forEach((q) => (q.eco.cap.tong_dan = 6));
    r.manage(1, NIGHT, () => null);
    r.manage(2, NIGHT, () => null);
    expect([p[0]!.eco.tocXay, p[1]!.eco.tocXay]).toEqual([3, 1]);
  });
});

describe("luật mùa đổi thế giới thật", () => {
  /** Chuyển sang mùa 2 với luật này */
  const next = (luat: SeasonRuleId) => {
    const o = { mua: { tocDo: SEASON.fast } }, { r, p } = world(o, NIGHT, 3);
    r.season!.luatSau = luat;
    r.advance(NIGHT + Math.round((29 * DAY) / SEASON.fast));
    expect(r.season).toMatchObject({ so: 2, luat });
    return { r, p, t: NIGHT + Math.round((29 * DAY) / SEASON.fast) };
  };
  it("hành quân nhanh hơn 20%", () => {
    const { r, p, t } = next("than_hanh");
    r.march(1, 0, [p[0]!.base[0] + 4, p[0]!.base[1]], t);
    expect(r.armyOf(1, 0)!.speed).toBeCloseTo(marchSpeed(r.armyOf(1, 0)!.phan[0]!.he) * 1.2, 9);
  });
  it("sản lượng thêm 30%", () => {
    const { p } = next("phong_nien");
    expect(production(p[0]!.eco).luong).toBe(Math.round(180 * 1.3));
  });
  it("trại nhiều gấp rưỡi, và mùa sau nữa thì về như cũ", () => {
    const { r, t } = next("luc_lam");
    expect(r.camps.size).toBe(CAMP_SLOTS.length * 1.5);
    expect(new Set([...r.camps.values()].map((c) => `${c.x},${c.z}`)).size).toBe(r.camps.size);
    for (const c of r.camps.values()) expect(countTroops(campTroops(c))).toBeGreaterThan(0);
    r.season!.luatSau = "than_hanh";
    r.advance(t + Math.round((29 * DAY) / SEASON.fast));
    expect(r.camps.size).toBe(CAMP_SLOTS.length);
  });
  it("hiệp khách rẻ hơn, luyện quân nhanh hơn", () => {
    const { p, t } = next("cau_hien"), e = p[0]!.eco, price = heroPrice(e)!;
    expect(price).toBe(Math.round(heroPrice({ ...e, luat: undefined })! * 0.6));
    e.danhVong = price;
    expect(recruit(e, "thach_tam", t)).toBeNull();
    expect(e.danhVong).toBe(0);
    expect(trainTime(e, 0, 100)).toBe(Math.round(trainTime({ ...e, luat: undefined }, 0, 100) / 1.25));
    expect(train(e, "quyen", 0, 10, t)).toBeNull();
  });
  it("Nghĩa Chiến: không ai chết, người đáng ra chết thành trọng thương", () => {
    const f = makeFighter([{ sect: null, quan: troopsOf("am", [500, 300, 200]), mods: { cong: 0, thu: 0, mau: 0, toc: 0, giam: 0, noiLuc: 0, tuyetKy: 0 } }]);
    f.n = 0;
    f.mat = [0, 0, 1000];
    const c = casualties(troopsOf("am", [500, 300, 200]), f), all = (x: typeof c) => countTroops(x.con) + countTroops(x.nang) + countTroops(x.chet);
    const kind = softened(c, 0, 0), heal = softened(c, 1, 0.5);
    expect(countTroops(c.chet)).toBe(100);
    expect([countTroops(kind.chet), countTroops(kind.nang)]).toEqual([0, 550]);
    expect([countTroops(heal.nang), heal.nhe - c.nhe]).toEqual([225, 225]);
    for (const x of [kind, heal]) expect(all(x)).toBe(all(c));
    expect(softened(c, 1, 0)).toBe(c);
  });
});

describe("chiến trường trong thế giới", () => {
  it("đăng ký, tới giờ tự mở, hết trận thì trả Danh Vọng và điểm mùa", () => {
    const { r, p } = world({ mua: {} }), open = nextArenaTime(NIGHT);
    expect(r.arenaJoin(1, "quyen", NIGHT)).toBeNull();
    expect(r.arenaJoin(1, "quyen", NIGHT)).toBe("da_dang_ky");
    expect(r.nextEvent()).toBe(open);
    r.advance(open + 60_000);
    expect(r.arena.tran).toMatchObject({ t0: open, nhip: 60 });
    expect(r.news.sanNhip && r.news.sanChung).toBe(true);
    expect(r.nextEvent()).toBe(open + ARENA.minutes * 60_000);
    expect(r.arenaOrder(1, { loai: "cu_diem", id: 0 }, open + 61_000)).toBeNull();
    expect(r.arenaOrder(2, { loai: "cu_diem", id: 0 }, open + 61_000)).toBe("khong_trong_tran");
    r.advance(open + HOUR);
    expect(r.arena.tran).toBeNull();
    expect(p[0]!.eco.danhVong).toBeGreaterThan(0);
    expect(r.season!.nguoi[1]!.dem.nam_bac).toBe(1);
    expect(r.reports.get(1)![0]!.chu).toMatch(/^Nam - Bắc: phe (Nam|Bắc)/);
  });
});

it("trọn hai mùa tua nhanh với bot: hết mùa thì làm lại từ đầu, giữ đúng những gì được giữ", () => {
  const o = { mua: { tocDo: SEASON.fast } }, N = 24, { r, p } = world(o, NIGHT, N, 11), rng = createRng(5);
  p.forEach((q, i) => { strong(q, 800); q.eco.danhVong = 5000; q.eco.cap.tuu_quan = 4; if (i % 2) { expect(r.manage(q.id, NIGHT, (e) => recruit(e, "thach_tam", NIGHT))).toBeNull(); q.eco.hiepKhach[0]!.cap = 9; Object.assign(q.vo, { hoc: ["da_vu", "huyen_mac"], manh: { huyen_mac: 2, hoa_dien: 4 }, o: { thach_tam: [null, null, "da_vu", null] } }); Object.assign(q.mach, { cong: 3, tay: NIGHT }); } });
  // Tuyệt học lắp ở ô nội công thì hết mùa phải tự rời ra
  p[1]!.vo.o.thach_tam![0] = "huyen_mac";
  const bases = p.map((q) => [...q.base]), names = p.map((q) => q.name), end = NIGHT + Math.round((29 * DAY) / SEASON.fast);
  let t = NIGHT, crowned = 0;
  while (t < end - 1) {
    t = Math.min(end - 1, t + Math.floor(rng() * 9000));
    const id = 1 + Math.floor(rng() * N), k = rng();
    if (k < 0.4) r.march(id, 0, { muc: CAMP_ID + Math.floor(rng() * CAMP_SLOTS.length) }, t);
    else if (k < 0.6) r.march(id, 0, { muc: BASE_ID + 1 + Math.floor(rng() * N) }, t);
    else if (k < 0.7) r.march(id, 0, { muc: (1 + Math.floor(rng() * N)) * 8 }, t);
    else if (k < 0.75) r.chooseSide(id, rng() < 0.5 ? "chinh" : "ta", t);
    else if (k < 0.77) r.changeSide(id, t);
    else if (k < 0.85) r.arenaJoin(id, "am", t);
    else if (k < 0.9) r.manage(id, t, (e) => upgrade(e, "tong_dan", t));
    else if (r.season!.minhChu !== null) { crowned = r.season!.minhChu; r.chooseRule(crowned, "luc_lam", t); }
    if (rng() < 0.02) sane(r);
    r.news.clear();
  }
  sane(r);
  expect(crowned).toBeGreaterThan(0);
  expect(Object.values(r.season!.nguoi).filter((m) => m.diem > 0).length).toBeGreaterThan(N / 2);
  expect(r.armies.size).toBeGreaterThan(0);
  const titles = structuredClone(r.season!.hoSo), heroes = p.map((q) => q.eco.hiepKhach.map((h) => h.id));
  r.advance(end);
  expect(r.news.lai).toBe(true);
  expect(r.season).toMatchObject({ so: 2, luat: "luc_lam", batDau: end, minhChu: null, truyNa: [], hoSo: titles });
  expect(titles[crowned]!.danhHieu.map((d) => d.ma)).toContain("minh_chu");
  expect(r.duels).toEqual([]);
  expect([r.armies.size, r.stands.size, r.traps.length, r.scouts.length, r.fighting]).toEqual([0, 0, 0, 0, false]);
  expect(r.camps.size).toBe(CAMP_SLOTS.length * 1.5);
  expect(p.map((q) => q.name)).toEqual(names);
  p.forEach((q, i) => {
    expect(q.eco).toMatchObject({ danhVong: 0, xay: [], cho: [], luyen: null, chua: null, cap: { tong_dan: 1 }, luat: { kinhNghiem: 1.5 } });
    expect(q.eco.hiepKhach).toEqual(heroes[i]!.map((id) => ({ id, cap: 1, kinhNghiem: 0 })));
    if (i % 2) {
      expect(q.vo).toMatchObject({ hoc: ["da_vu"], o: { thach_tam: [null, null, "da_vu", null] } });
      expect(q.vo.manh).toMatchObject({ hoa_dien: expect.any(Number) });
      expect(q.vo.manh).not.toHaveProperty("huyen_mac");
    }
    expect(q.mach).toEqual({ cong: 0, thu: 0, hanh: 0, tay: null });
    expect(r.season!.nguoi[q.id]).toMatchObject({ diem: 0, phe: null });
    expect(r.findByKey(q.key)).toBe(q);
  });
  expect(p.some((q, i) => String(q.base) !== String(bases[i]))).toBe(true);
  for (const a of p) for (const b of p) if (a !== b) expect(Math.hypot(a.base[0] - b.base[0], a.base[1] - b.base[1])).toBeGreaterThanOrEqual(CONFIG.base.spacing);
  // Mùa sau chơi tiếp bình thường, và bản lưu đọc lại được
  const again = reload(r, o, end);
  expect(dump(again, end)).toEqual(dump(r, end));
  for (const w of [r, again]) w.advance(end + 2 * HOUR);
  expect(r.season!.so).toBe(3);
  expect(dump(again, end + 2 * HOUR)).toEqual(dump(r, end + 2 * HOUR));
  sane(r);
}, 60_000);

it("ngủ hay thức cũng ra kết quả giống hệt, qua cả mốc mùa và trận Nam - Bắc", () => {
  // Bắt đầu 19:14 để trận Nam - Bắc 19:15 và 22:15 rơi vào giữa mùa tua nhanh
  const o = { mua: { tocDo: SEASON.fast * 0.35 } }, start = vnAt(20_800, 19, 14), rng = createRng(3), N = 14;
  const { r: awake, p } = world(o, start, N);
  p.forEach((q) => { strong(q, 900); q.eco.kho = { luong: 9e5, go: 9e5, sat: 9e5 }; });
  // Hai bang, mỗi bang năm người, để danh sơn, hội quân và kho bang cũng đi qua mốc mùa
  for (let i = 1; i <= 10; i++) expect(i <= 2 ? awake.bang(start, (s) => createGuild(s, i, `Bang ${i}`, `B${i}`, start)) : awake.invite(1 + ((i - 1) % 2), `Người ${i}`, start) ?? awake.bang(start, (s) => answerInvite(s, i, 1 + ((i - 1) % 2), true, start))).toBeNull();
  for (const h of Object.values(awake.sites)) h.guards = { left: noTroops(), day: vnDay(start) }; // không có lính gác thì mới tranh nhau được
  let sleepy = reload(awake, o, start);
  const seen = new Set<string>(), both = <T,>(f: (r: Realm) => T): T => { const a = f(awake); expect(f(sleepy)).toEqual(a); return a; };
  let now = start;
  for (let i = 0; i < 230; i++) {
    const until = now + Math.floor(rng() * 110_000);
    for (; now < until; now += 1000) { awake.advance(now); for (const [, chu] of awake.news.loa) seen.add(chu.slice(0, 7)); awake.news.clear(); }
    now = until;
    sleepy = reload(sleepy, o, now);
    const id = 1 + Math.floor(rng() * N), k = rng(), other = 1 + Math.floor(rng() * N), cp = Math.floor(rng() * 5);
    if (k < 0.1) both((r) => r.march(id, 0, { muc: POST_ID + SITE_LIST[Math.floor(k * 220)]!.id }, now));
    else if (k < 0.12) both((r) => r.gather(id, 0, CAMP_ID + Math.floor(k * 1000), 3, now));
    else if (k < 0.3) both((r) => r.march(id, 0, { muc: k < 0.2 ? BASE_ID + other : other * 8 }, now));
    else if (k < 0.45) both((r) => r.march(id, 0, { muc: CAMP_ID + Math.floor(k * 1000) % 116 }, now));
    else if (k < 0.55) both((r) => r.manage(id, now, (e) => upgrade(e, k < 0.5 ? "tong_dan" : "nong_trang", now)));
    else if (k < 0.65) both((r) => r.chooseSide(id, k < 0.6 ? "chinh" : "ta", now));
    else if (k < 0.7) both((r) => r.changeSide(id, now));
    else if (k < 0.82) both((r) => r.arenaJoin(id, "khinh", now));
    else both((r) => r.arenaOrder(id, { loai: "cu_diem", id: cp }, now));
    expect(dump(sleepy, now)).toEqual(dump(awake, now));
    for (const g of Object.values(awake.season!.bang)) if (g.diem) seen.add("bang có điểm");
    if (Object.values(awake.sites).some((h) => h.guild !== null)) seen.add("có danh sơn");
  }
  expect(awake.season!.so).toBeGreaterThan(1);
  for (const chu of ["Tuần 2:", "Tuần 4:", "Trận Na", "Luật mù", "Mùa 2 b", "bang có điểm", "có danh sơn"]) expect([...seen].join("|")).toContain(chu);
}, 60_000);
