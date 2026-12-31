import { beforeEach, describe, expect, it } from "vitest";
import {
  BASE_ID, CAMP_ID, CONFIG, DAY_MS, MAP, MARTIALS, MARTIAL_TIERS, POST_ID, REALM_ROWS, Realm, SCROLL, SCROLL_BOOKS, META_ROW, TROOPS, SEASON, SEASON_DEEDS, advanceEconomy, botWantsScroll, cellAt, countTroops, createRng, findPath, isBot, isWalkable, pathLength, pickBase, scrollPoints, seasonMidnight, seasonView, troopsOf, vnAt, vnDay,
  SEASON_GUILD_DEEDS, SITE_LIST, answerInvite, createGuild, disbandGuild, leaveGuild, seasonBook, transferLeader, type Army, type Player, type Point, type SectId,
} from "../src";

const MIN = 60_000, HOUR = 60 * MIN;
const DAY = 20_800, NOON = vnAt(DAY, 12);
const SECTS: SectId[] = ["thieu_lam", "duong_mon", "con_lon"];

const reload = (r: Realm, now: number, skip?: number) => {
  const copy = new Realm();
  copy.botsOn = r.botsOn;
  copy.botAt = r.botAt;
  for (let i = 0; i < REALM_ROWS; i++) if (i !== skip) copy.load(i, r.row(i));
  copy.start(now, 0);
  return copy;
};
const add = (r: Realm, name: string, sect: SectId = "thieu_lam", now = NOON, seed = 1) => {
  const p = r.join(name, sect, `khoa-${name}`, now, seed) as Player;
  p.eco.quan = troopsOf(sect === "thieu_lam" ? "quyen" : sect === "con_lon" ? "khinh" : "am", [3000, 0, 0]);
  return p;
};
/** Đặt một đạo quân đứng sẵn ở `at` */
function stand(r: Realm, p: Player, at: Point, n: number, now: number): Army {
  const away: Point = [at[0] + 1.2, at[1]];
  expect(r.march(p.id, 0, away, now)).toBeNull();
  const a = r.armyOf(p.id, 0)!;
  a.phan[0]!.quan = [n, 0, 0];
  a.path = [away, at]; a.t0 = now; // còn một bước nữa là tới
  (r as unknown as { schedule(a: Army): void }).schedule(a);
  return a;
}
const run = (r: Realm, until: number) => { for (let t = r.nextEvent(); t !== null && t <= until; t = r.nextEvent()) r.advance(t); r.advance(until); };
/** Cho An cầm sách: đứng chờ ở trung tâm từ trước, sách hiện là nhặt được sau 60 giây */
function pickUp(r: Realm, p: Player, n = 600): { a: Army; t: number } {
  const t = r.scroll.when, a = stand(r, p, r.scroll.place, n, t - MIN);
  run(r, t + SCROLL.grabMs - 1);
  expect(r.scroll).toMatchObject({ phase: "dat", grabs: [{ army: a.id, owner: p.id, side: r.scrollSide(p.id) }] });
  run(r, t + SCROLL.grabMs);
  expect(r.scroll).toMatchObject({ phase: "mang", army: a.id, owner: p.id });
  return { a, t: t + SCROLL.grabMs };
}

let r: Realm;
beforeEach(() => { r = new Realm(); r.start(NOON, 42); });

describe("bí kíp trong thế giới", () => {
  it("bản lưu cũ chưa có dòng bí kíp thì dựng mới, dòng của máy chủ vẫn ở chỗ cũ", () => {
    expect(META_ROW).toBe(30);
    expect(r.row(META_ROW)).toBe("{}");
    const old = reload(r, NOON, REALM_ROWS - 1);
    expect(old.scroll).toEqual(r.scroll);
    expect(old.dirty.has(REALM_ROWS - 1)).toBe(true);
    expect(reload(r, NOON).dirty.size).toBe(0);
  });

  it("chỗ sách ra không bao giờ nằm trong trại sơn tặc", () => {
    for (let d = 0, t = NOON; d < 12; d++, t = r.scroll.when + 3 * HOUR) {
      for (const c of r.camps.values()) expect(Math.hypot(c.x - r.scroll.place[0], c.z - r.scroll.place[1])).toBeGreaterThanOrEqual(CONFIG.camp.spacing - 0.01);
      run(r, r.scroll.when);
      expect(r.scroll.phase).toBe("dat");
      run(r, vnAt(DAY + d, 22));
      expect(r.scroll.phase).toBe("cho");
    }
  });

  it("đứng yên 60 giây thì nhặt được, rời chỗ thì phải đếm lại, và ai cũng được báo", () => {
    const p = add(r, "An"), t = r.scroll.when, a = stand(r, p, r.scroll.place, 600, t - MIN);
    run(r, t);
    expect(r.news.sach).toBe(true);
    expect(r.news.suSach.map((e) => e.type)).toEqual(["hien"]);
    r.march(p.id, 0, [r.scroll.place[0] + 1.5, r.scroll.place[1]], t + 30_000);
    expect(r.scroll.grabs).toEqual([]);
    run(r, t + 59_000);
    expect(a.state).toBe("dung");
    expect(r.scroll.grabs[0]!.done).toBe(a.t0 + SCROLL.grabMs);
    r.urgent = false;
    run(r, a.t0 + SCROLL.grabMs);
    expect(r.scroll.phase).toBe("mang");
    expect(r.urgent).toBe(true);
    expect(r.dirty.has(REALM_ROWS - 1)).toBe(true);
  });

  it("mang sách: hết bảo hộ, đi chậm 20%, công thêm 10%, Côn Lôn phải đi đường thường", () => {
    const p = add(r, "An", "con_lon"), foe = add(r, "Bình", "thieu_lam", NOON, 2);
    expect(p.moi).toBeGreaterThan(NOON);
    const { a, t } = pickUp(r, p), fast = CONFIG.march.speed * TROOPS.khinh.speed;
    expect(p.moi).toBe(0);
    expect(r.denied(foe.id, a.id, t, true)).toBeNull();
    r.recall(p.id, 0, t);
    expect(a.speed / fast).toBeCloseTo(1 - SCROLL.slow, 5);
    expect(pathLength(a.path)).toBeCloseTo(pathLength(findPath(a.path[0]!, p.base, false)!), 5);
    // Bị chặn đánh giữa đường thì công có thêm 10%
    foe.moi = 0;
    const b = stand(r, foe, a.path[1]!, 600, t);
    expect(r.march(foe.id, 0, { muc: a.id }, t)).toBeNull();
    for (let now = t; a.state === "ve" && now < t + 5 * MIN; now += 1000) r.advance(now);
    expect([a.state, b.state]).toEqual(["danh", "danh"]);
    const cong = a.f!.cong;
    r.scroll.phase = "cho"; r.scroll.when = Infinity;
    a.f = null;
    (r as unknown as { enter(a: Army, muc: number, k: string, t: number): void }).enter(a, b.id, "giao_tranh", t);
    expect(cong / a.f!.cong).toBeCloseTo(1.1, 2);
  });

  it("thua trận thì bên thắng cầm sách và tự mang về, tới nhà thì tính điểm mỗi phút", () => {
    const p = add(r, "An"), q = add(r, "Bình", "thieu_lam", NOON, 2), { a, t } = pickUp(r, p, 150);
    q.base = pickBase([p.base], 3)!;
    q.moi = 0;
    const b = stand(r, q, [a.path[0]![0] + 1, a.path[0]![1]], 3000, t);
    expect(r.march(q.id, 0, { muc: a.id }, t)).toBeNull();
    r.news.clear();
    let won = t;
    for (; r.scroll.owner === p.id && won < t + 5 * MIN; won += 1000) r.advance(won);
    expect(r.scroll).toMatchObject({ phase: "mang", army: b.id, owner: q.id });
    expect(r.news.suSach).toMatchObject([{ type: "mat", from: p.id, unit: { army: b.id, owner: q.id } }]);
    expect(b.state).toBe("ve");
    expect(b.speed).toBeCloseTo(CONFIG.march.speed * TROOPS.quyen.speed * (1 - SCROLL.slow), 5);
    // Cho nhà ở ngay cạnh, về tới nơi là tính điểm
    b.path = [q.base, q.base]; b.t0 = won;
    (r as unknown as { schedule(a: Army): void }).schedule(b);
    run(r, won);
    expect(r.scroll).toMatchObject({ phase: "giu", army: null, owner: q.id });
    run(r, won + 20 * MIN);
    expect(scrollPoints(r.scroll, r.scrollSide(q.id), won + 20 * MIN)).toBe(20);
  });

  it("thua sơn tặc hay không ai thắng thì sách nằm lại đất, người đứng gần nhặt sau 15 giây", () => {
    const p = add(r, "An"), q = add(r, "Bình", "thieu_lam", NOON, 2), { a, t } = pickUp(r, p, 3);
    const c = [...r.camps.values()].find((x) => x.cap >= 8 && x.tu <= t)!;
    c.x = a.path[0]![0] + 1; c.z = a.path[0]![1];
    const b = stand(r, q, [a.path[0]![0], a.path[0]![1] + 1], 600, t);
    expect(r.march(p.id, 0, { muc: c.id }, t)).toBeNull();
    run(r, t + 14_000);
    expect(r.scroll).toMatchObject({ phase: "dat", fallen: true, grabs: [{ army: b.id }] });
    run(r, t + 45_000);
    expect(r.scroll).toMatchObject({ phase: "mang", army: b.id });
  });

  it("22:00 chưa về tới nhà thì sách trở lại trung tâm, người mang đi nhanh lại từ chỗ đang đứng", () => {
    const p = add(r, "An"), { a } = pickUp(r, p), late = vnAt(DAY, 21, 59);
    r.recall(p.id, 0, late);
    const slow = a.speed, from = a.path[0]!;
    run(r, vnAt(DAY, 22));
    expect(r.scroll).toMatchObject({ phase: "cho", owner: null });
    expect(a.state).toBe("ve");
    expect(a.speed / slow).toBeCloseTo(1 / (1 - SCROLL.slow), 5);
    expect(Math.hypot(a.path[0]![0] - from[0], a.path[0]![1] - from[1])).toBeGreaterThan(10);
    expect(r.nextEvent()).toBeGreaterThan(vnAt(DAY, 22));
  });

  it("tổng đàn giữ sách thì có bảo hộ vẫn bị công trong khung giờ, phá được là cướp được sách", () => {
    const p = add(r, "An"), q = add(r, "Bình", "thieu_lam", NOON, 2), now = vnAt(DAY, 20, 30);
    run(r, now);
    q.moi = 0;
    p.bao = now + DAY_MS; p.moi = 0;
    p.eco.quan = troopsOf("quyen", [50, 0, 0]);
    expect(r.denied(q.id, BASE_ID + p.id, now)).toBe("dang_bao_ho");
    Object.assign(r.scroll, { phase: "giu", army: null, owner: p.id, side: r.scrollSide(p.id), since: now, grabs: [] });
    expect(r.denied(q.id, BASE_ID + p.id, now)).toBeNull();
    expect(r.denied(q.id, BASE_ID + p.id, vnAt(DAY, 22))).toBe("dang_bao_ho");
    const home = p.base, b = stand(r, q, [home[0] + 3, home[1]], 3000, now);
    expect(r.march(q.id, 0, { muc: BASE_ID + p.id }, now)).toBeNull();
    run(r, now + 8 * MIN);
    expect(p.base).not.toEqual(home);
    expect(r.scroll).toMatchObject({ phase: "mang", army: b.id, owner: q.id });
    expect(b.state).toBe("ve");
    expect(b.muc).toBeNull();
  });

  it("đủ điểm thì học được võ công, có báo cáo, và lần xuất quân sau mạnh hơn", () => {
    const p = add(r, "An"), now = vnAt(DAY, 20, 30);
    run(r, now);
    Object.assign(r.scroll, { phase: "giu", army: null, owner: p.id, side: r.scrollSide(p.id), since: now, grabs: [] });
    r.scroll.goal = SCROLL.goal.trial;
    run(r, now + SCROLL.goal.trial * MIN);
    expect(r.scroll.learned).toMatchObject([{ book: 0, owner: p.id }]);
    expect(r.reports.get(p.id)![0]!.chu).toContain(SCROLL_BOOKS[0]!.name);
    expect(r.march(p.id, 0, [p.base[0] + 5, p.base[1]], now + 61 * MIN)).toBeNull();
    expect(r.armyOf(p.id, 0)!.phan[0]!.mods.cong).toBeCloseTo(0.04);
  });
});

describe("môn phái máy trong thế giới", () => {
  it("vào lúc thế giới sinh ra, khởi động lại không thêm ai, tắt thì không có ai", () => {
    expect([...r.players.values()].filter(isBot)).toHaveLength(0);
    const w = new Realm();
    w.botsOn = true;
    w.start(NOON, 5);
    expect([...w.players.values()].filter(isBot)).toHaveLength(10);
    const again = reload(w, NOON);
    expect(again.players.size).toBe(10);
    const off = reload(w, NOON);
    off.botsOn = false;
    const before = off.row(0);
    run(off, NOON + HOUR);
    expect(off.row(0)).toBe(before);
    expect(off.armies.size).toBe(0);
  });

  it("đuổi theo người mang bí kíp và cướp được, nhưng không đụng tới người mới", () => {
    for (const fresh of [false, true]) {
      const w = new Realm();
      w.botsOn = true;
      w.start(NOON, 5);
      const p = add(w, "An", "con_lon", NOON, 9), hunters = [...w.players.keys()].filter((id) => id !== p.id && botWantsScroll(id, vnAt(DAY, 20)));
      expect(hunters.length).toBeGreaterThan(0);
      p.eco.cap.tong_dan = 6;
      if (!fresh) p.created = NOON - 5 * DAY_MS;
      for (const q of w.players.values()) if (isBot(q)) q.eco.quan = troopsOf(q.sect === "con_lon" ? "khinh" : q.sect === "duong_mon" ? "am" : "quyen", [600, 0, 0]);
      const { a, t } = pickUp(w, p, 120), chasers = new Set<number>();
      for (let now = t; now < vnAt(DAY, 21, 50); now += 20_000) {
        w.advance(now);
        for (const x of w.armies.values()) if (x.muc === a.id) chasers.add(x.owner);
        if (w.scroll.owner !== p.id) break;
      }
      if (fresh) { expect(chasers.size).toBe(0); expect(w.scroll.owner).toBe(p.id); }
      else {
        expect(chasers.size).toBe(1); // cả đám bot chỉ được một người đuổi mỗi ngày
        expect(hunters).toContain([...chasers][0]);
        expect(isBot(w.players.get(w.scroll.owner!)!)).toBe(true);
        run(w, vnAt(DAY, 21, 59));
        expect(w.news.suSach.some((e) => e.type === "ve_nha" && isBot(w.players.get(e.owner)!))).toBe(true);
      }
    }
  });
});

it("bot, bí kíp và người thật cùng chơi: ngủ rồi tính bù ra kết quả giống hệt bản luôn thức", { timeout: 40_000 }, () => {
  const rng = createRng(23), start = vnAt(DAY, 19);
  const awake = new Realm();
  let sleepy = new Realm();
  const both = (f: (r: Realm) => unknown) => expect(f(sleepy)).toEqual(f(awake));
  both((w) => { w.botsOn = true; w.start(start, 7); });
  for (let i = 1; i <= 6; i++) both((w) => { const p = add(w, `Người ${i}`, SECTS[i % 3], start, i); p.moi = 0; p.created = start - 9 * DAY_MS; p.eco.cap.tong_dan = 5; return p.base; });
  both((w) => { for (const p of w.players.values()) p.eco.quan = troopsOf("quyen", [800 + p.id, 0, 0]); return null; });
  const dump = (now: number) => (w: Realm) => {
    for (const p of w.players.values()) advanceEconomy(p.eco, now);
    return Array.from({ length: REALM_ROWS }, (_, i) => JSON.parse(w.row(i)));
  };
  const seen = new Set<string>(), players = [...awake.players.values()].filter((p) => !isBot(p)).map((p) => p.id);
  let now = start;
  for (let step = 0; step < 170; step++) {
    const until = now + Math.floor(rng() * 170_000);
    for (; now < until; now += 1000) awake.advance(now);
    now = until;
    sleepy = reload(sleepy, now);
    const id = players[Math.floor(rng() * players.length)]!, k = rng(), s = awake.scroll;
    const at = s.phase === "dat" || s.phase === "cho" ? s.place : [rng() * MAP.size, rng() * MAP.size] as Point;
    const muc = s.phase === "mang" ? s.army! : s.phase === "giu" ? BASE_ID + s.owner! : CAMP_ID + Math.floor(rng() * 116);
    if (k < 0.45) both((w) => w.march(id, 0, at, now));
    else if (k < 0.8) both((w) => w.march(id, 0, { muc }, now));
    else both((w) => w.recall(id, 0, now));
    both(dump(now));
    for (const e of awake.news.suSach) seen.add(e.type);
    awake.news.clear();
  }
  expect(now).toBeGreaterThan(vnAt(DAY, 22, 30));
  for (const k of ["hien", "nhat", "mat", "ve_nha"]) expect([...seen]).toContain(k);
  for (const p of awake.players.values()) expect(countTroops(p.eco.quan)).toBeGreaterThanOrEqual(0);
  expect([...awake.camps.values()].every((c) => isWalkable(c.x, c.z) && cellAt(c.x, c.z) !== null)).toBe(true);
});

describe("môn phái máy không tranh ngôi với người thật", () => {
  const start = seasonMidnight(NOON), names = { nguoi: String, bang: String };
  /** Hai tuần cuối mùa nén còn nửa ngày */
  const withBots = () => {
    const w = new Realm({ mua: { tuan: 3, tocDo: 28 } });
    w.botsOn = true;
    w.start(start, 42);
    return { w, bot: [...w.players.values()].filter(isBot).map((p) => p.id) };
  };

  it("người thật duy nhất thì đứng hạng 1, thành Minh Chủ và có danh hiệu, dù máy làm nhiều việc hơn", () => {
    const { w, bot } = withBots(), an = add(w, "An", "thieu_lam", start);
    for (let k = 0; k < 40; k++) for (const id of bot) { w.deed({ loai: "dep_trai", nguoi: id, so: 9 }, start + k); w.deed({ loai: "cuop", nguoi: id }, start + k); }
    w.peak(bot[0]!, start + 50);
    w.deed({ loai: "dep_trai", nguoi: an.id, so: 1 }, start + 60);
    const view = seasonView(w.season!, { id: an.id }, names, start + 60);
    expect(view.hangNguoi).toMatchObject([{ id: an.id, hang: 1 }]);
    expect(view).toMatchObject({ toi: { hang: 1 }, truyNa: [], phe: { chinh: { nguoi: 0, diem: 0 }, ta: { nguoi: 0, diem: 0 } } });
    expect(w.season!.dinh.ai).toBeNull();
    w.advance(start + DAY_MS / 2);
    expect(w.season!.minhChu).toBe(an.id);
    expect([w.season!.hoSo, w.season!.nguoi].map((o) => Object.keys(o).map(Number))).toEqual([[an.id], [an.id]]);
    w.advance(start + DAY_MS);
    expect([w.season!.so, Object.keys(w.season!.nguoi).map(Number)]).toEqual([2, [an.id]]);
  });

  it("người thật cướp của máy vẫn bị truy nã như thường", () => {
    const { w } = withBots(), an = add(w, "An", "thieu_lam", start);
    for (let k = 0; k < SEASON.bounty.raids; k++) w.deed({ loai: "cuop", nguoi: an.id }, start + k);
    expect(w.season!.truyNa).toMatchObject([{ nguoi: an.id }]);
  });

  it("máy giữ sách đủ điểm thì sách bay về trung tâm, điểm về 0, và tối đó người thật vẫn có sách để tranh", () => {
    const w = new Realm(), now = vnAt(DAY, 20, 5);
    w.botsOn = true;
    w.start(NOON, 42);
    const id = [...w.players.values()].find(isBot)!.id, an = add(w, "An");
    w.advance(now);
    Object.assign(w.scroll, { phase: "giu", army: null, owner: id, side: w.scrollSide(id), since: now, goal: SCROLL.goal.trial, grabs: [], points: { [w.scrollSide(an.id)]: 7 * SCROLL.pointMs } });
    w.advance(now + 30 * MIN);
    expect(scrollPoints(w.scroll, w.scrollSide(id), now + 30 * MIN)).toBe(30);
    w.news.clear();
    const done = now + SCROLL.goal.trial * MIN;
    w.advance(done);
    expect(w.news.suSach).toMatchObject([{ type: "ve_trung_tam", why: "du_diem", from: id }]);
    expect(w.scroll).toMatchObject({ phase: "cho", owner: null, learned: [], points: { [w.scrollSide(an.id)]: 7 * SCROLL.pointMs }, rest: { [id]: vnAt(DAY + 1, 20) } });
    expect(scrollPoints(w.scroll, w.scrollSide(id), done)).toBe(0);
    w.advance(done + SCROLL.noticeMs);
    expect(w.scroll.phase).toBe("dat");
    // Người thật giữ đủ thì vẫn học được
    Object.assign(w.scroll, { phase: "giu", army: null, owner: an.id, side: w.scrollSide(an.id), since: vnAt(DAY + 1, 20), grabs: [] });
    w.advance(vnAt(DAY + 1, 20, SCROLL.goal.trial));
    expect(w.scroll.learned).toMatchObject([{ owner: an.id }]);
  });
});

describe("bí kíp và mùa giải", () => {
  const MUA = { mua: {} }, start = seasonMidnight(NOON);
  const season = (tuan: number) => { const w = new Realm({ mua: { tuan } }); w.start(NOON, 42); return w; };

  it("tuần đầu chưa có sách, tối đầu tiên của tuần 2 mới ra, tắt bật máy chủ cũng không dời thêm", () => {
    r = new Realm(MUA);
    r.start(NOON, 42);
    expect(vnDay(r.scroll.when)).toBe(DAY + 7);
    const again = new Realm(MUA);
    for (let i = 0; i < REALM_ROWS; i++) again.load(i, r.row(i));
    again.start(NOON + HOUR, 1);
    expect([again.scroll, again.dirty.size]).toEqual([r.scroll, 0]);
    run(r, r.scroll.when);
    expect(r.scroll.phase).toBe("dat");
  });

  it("tối cuối mùa xong thì nghỉ, sang mùa mới là sách mới và mất hết những quyển đã học", () => {
    r = new Realm(MUA);
    r.start(NOON, 42);
    const an = add(r, "An"), end = start + 28 * DAY_MS;
    run(r, NOON + 20 * DAY_MS);
    r.season!.luatSau = "than_hanh";
    r.scroll.learned = [{ book: 0, side: r.scrollSide(an.id), owner: an.id, at: NOON }];
    run(r, vnAt(DAY + 27, 22));
    expect([r.scroll.phase, r.scroll.when > end + SEASON.rest]).toEqual(["cho", true]);
    run(r, end + SEASON.rest);
    expect(r.season!.so).toBe(2);
    expect(r.scroll).toMatchObject({ phase: "cho", round: 1, learned: [], points: {} });
    expect(r.scroll.when).toBeGreaterThanOrEqual(end + SEASON.rest + 7 * DAY_MS);
  });

  it("mang được sách về nhà thì được điểm mùa giải", () => {
    r = season(3);
    const an = add(r, "An"), { t } = pickUp(r, an);
    r.recall(an.id, 0, t);
    run(r, r.nextEvent()! + 10 * MIN);
    expect(r.scroll).toMatchObject({ phase: "giu", owner: an.id });
    expect(r.season!.nguoi[an.id]!.diem).toBe(SEASON_DEEDS.bi_kip.points);
  });

  it("mùa Song Thư thì giữ nửa thời gian là học xong", () => {
    r = season(4);
    r.season!.luatSau = "song_thu";
    run(r, start + 7 * DAY_MS + SEASON.rest);
    expect([r.rules.soBiKip, r.scroll.goal]).toEqual([2, SCROLL.goal.real / 2]);
  });

  it("trọn một mùa với mười môn phái máy: thức từng việc hay ngủ từng quãng đều ra cùng kết quả", { timeout: 40_000 }, () => {
    const make = () => { const w = new Realm({ mua: { tocDo: 14 } }); w.botsOn = true; w.start(NOON, 9); return w; };
    const awake = make();
    let sleepy = make();
    const rng = createRng(3), rows = (w: Realm) => Array.from({ length: REALM_ROWS }, (_, i) => JSON.parse(w.row(i)) as unknown);
    let seen = 0, learned = 0;
    for (let now = NOON; now < NOON + 3 * DAY_MS;) {
      now += Math.floor(rng() * 5 * HOUR);
      run(awake, now);
      seen += awake.news.suSach.filter((e) => e.type === "hien").length;
      learned += awake.scroll.learned.length;
      awake.news.clear();
      const copy = new Realm({ mua: { tocDo: 14 } });
      copy.botsOn = true; copy.botAt = sleepy.botAt;
      for (let i = 0; i < REALM_ROWS; i++) copy.load(i, sleepy.row(i));
      copy.start(now, 0);
      copy.advance(now);
      sleepy = copy;
      for (const w of [awake, sleepy]) for (const p of w.players.values()) w.eco(p, now);
      expect(rows(sleepy)).toEqual(rows(awake));
    }
    expect([awake.season!.so, seen > 0]).toEqual([2, true]);
    // Cả mùa chỉ có máy chơi: không ai có tên, không ai lên ngôi, và sách vẫn còn nguyên cho người thật
    expect(awake.season).toMatchObject({ nguoi: {}, hoSo: {}, truyNa: [], minhChu: null });
    expect(learned).toBe(0);
  });
});

describe("bí kíp và bang hội", () => {
  const start = vnAt(DAY, 20, 30);
  /** An và Bình cùng một bang, Chi đi một mình. An đang giữ sách từ `start` */
  const held = (season = false) => {
    r = new Realm(season ? { mua: { tuan: 3 } } : {});
    r.start(NOON, 42);
    const [an, binh, chi] = ["An", "Bình", "Chi"].map((n, i) => add(r, n, SECTS[i], NOON, i + 1)) as [Player, Player, Player];
    expect(r.bang(NOON, (s) => createGuild(s, an.id, "Hoa Khai", "HK", NOON))).toBeNull();
    const bang = r.guildId(an.id)!;
    expect(r.invite(an.id, binh.name, NOON) ?? r.bang(NOON, (s) => answerInvite(s, binh.id, bang, true, NOON))).toBeNull();
    run(r, start);
    Object.assign(r.scroll, { phase: "giu", army: null, owner: an.id, side: r.scrollSide(an.id), since: start, grabs: [] });
    return { an, binh, chi, bang };
  };

  it("có bang thì phe là bang, không thì mỗi người một phe. Ai cũng cần 480 điểm, chơi thử thì 60", () => {
    const { an, binh, chi, bang } = held();
    expect([an, binh, chi].map((p) => r.scrollSide(p.id))).toEqual([bang, bang, -chi.id]);
    expect([bang, -chi.id, 99].map((s) => r.scrollSideName(s))).toEqual(["Hoa Khai", "Chi", "Bang đã tan"]);
    expect(r.scroll.goal).toBe(480);
    const trial = new Realm({ mua: { tuan: 3 } });
    trial.scrollNow = true;
    trial.start(NOON, 1);
    expect(trial.scroll.goal).toBe(60);
    // Bản lưu hồi chưa có bang còn ngưỡng cũ
    r.scroll.goal = 60;
    const again = reload(r, start);
    expect([again.scroll.goal, again.dirty.size]).toEqual([480, 1]);
  });

  it("đủ điểm thì cả bang học được, ai cũng có báo cáo và đủ mảnh Tuyệt học của mùa, bang được điểm mùa", () => {
    const { an, binh, chi, bang } = held(true), before = r.season!.bang[bang]!.diem;
    r.scroll.points[bang] = 470 * MIN;
    binh.vo.hoc = [seasonBook(0)];
    run(r, start + 10 * MIN);
    expect(r.scroll.learned).toMatchObject([{ book: 0, side: bang, owner: an.id }]);
    const can = MARTIAL_TIERS[MARTIALS[seasonBook(0)].bac].manh, bao = (p: Player) => r.reports.get(p.id)?.find((b) => b.chu?.includes(SCROLL_BOOKS[0]!.name));
    expect(bao(an)).toMatchObject({ chu: expect.stringContaining("Bang bạn đã"), manh: { mon: seasonBook(0), so: can } });
    expect(an.vo.manh[seasonBook(0)]).toBe(can);
    expect(bao(binh)).toBeDefined();
    expect(bao(binh)).not.toHaveProperty("manh"); // đã học rồi thì không cần mảnh nữa
    expect(bao(chi)).toBeUndefined();
    expect(r.season!.bang[bang]!.diem).toBe(before + SEASON_GUILD_DEEDS.hoc_bi_kip.points);
    const mods = (p: Player) => { expect(r.march(p.id, 0, [p.base[0] + 5, p.base[1]], start + 2 * HOUR)).toBeNull(); return r.armyOf(p.id, 0)!.phan[0]!.mods.cong; };
    expect(mods(binh) - mods(chi)).toBeCloseTo(0.04);
    // Rời bang thì để lại những gì bang đã học
    r.advance(start + 5 * HOUR);
    expect(r.bang(start + 5 * HOUR, (s) => leaveGuild(s, binh.id, start + 5 * HOUR))).toBeNull();
    expect(r.recall(binh.id, 0, start + 5 * HOUR)).toBeNull();
    run(r, start + 6 * HOUR);
    expect(r.march(binh.id, 0, [binh.base[0] + 5, binh.base[1]], start + 6 * HOUR)).toBeNull();
    expect(r.armyOf(binh.id, 0)!.phan[0]!.mods.cong).toBeLessThan(0.04);
  });

  it("đang giữ sách mà rời bang hay vào bang thì điểm trước đó của phe cũ, từ lúc đó của phe mới", () => {
    const { an, binh, bang } = held(), t1 = start + 10 * MIN, t2 = t1 + 5 * MIN;
    expect(r.bang(t1, (s) => transferLeader(s, an.id, binh.id)) ?? r.bang(t1, (s) => leaveGuild(s, an.id, t1))).toBeNull();
    expect(r.scroll).toMatchObject({ phase: "giu", owner: an.id, side: -an.id });
    r.news.clear();
    expect(r.bang(t2, (s) => createGuild(s, an.id, "Trường Lạc", "TL", t2))).toBeNull();
    const moi = r.guildId(an.id)!;
    expect(r.news.sach).toBe(true);
    expect([bang, -an.id, moi].map((s) => scrollPoints(r.scroll, s, t2 + 3 * MIN))).toEqual([10, 5, 3]);
    // Bang tan thì điểm mất theo
    expect(r.bang(t2, (s) => disbandGuild(s, binh.id))).toBeNull();
    expect(r.scroll.points[bang]).toBeUndefined();
  });

  it("đang mang sách tới danh sơn của bang mình thì đem sách về nhà, không đứng giữ", () => {
    const { an, bang } = held(), site = SITE_LIST[0]!;
    r.sites[site.id]!.guild = bang;
    expect(r.march(an.id, 0, { muc: POST_ID + site.id }, start)).toBeNull();
    const a = r.armyOf(an.id, 0)!;
    Object.assign(r.scroll, { phase: "mang", army: a.id, when: vnAt(DAY, 22) });
    a.path = [a.path.at(-1)!]; a.t0 = start + 1000;
    (r as unknown as { schedule(a: Army): void }).schedule(a);
    r.advance(start + 2000);
    expect(a.state).toBe("ve");
  });
});

describe("môn phái máy và bang hội", () => {
  const world = (botGuilds: boolean) => {
    const w = new Realm({ mua: { tuan: 3 } });
    w.botsOn = true;
    w.botGuilds = botGuilds;
    w.start(NOON, 42);
    return { w, an: add(w, "An"), bots: [...w.players.values()].filter(isBot) };
  };

  it("trên máy chủ thật máy không lập bang, không vào bang, cũng không mời được", () => {
    const { w, an, bots } = world(false);
    expect(w.bang(NOON, (s) => createGuild(s, an.id, "Hoa Khai", "HK", NOON))).toBeNull();
    expect(w.invite(an.id, bots[0]!.name, NOON)).toBe("la_may");
    run(w, NOON + 2 * DAY_MS);
    expect(Object.values(w.guilds.guilds).map((g) => g.members.map((m) => m.id))).toEqual([[an.id]]);
    expect(bots.some((b) => w.guildId(b.id) !== null)).toBe(false);
  });

  it("bang do máy đứng đầu thì không có tên, không có điểm trong mùa giải, kể cả khi có người thật ở trong", () => {
    const { w, an, bots } = world(true), [boss, mate] = bots as [Player, Player], t = NOON;
    expect(w.bang(t, (s) => createGuild(s, boss.id, "Bang Máy", "BM", t))).toBeNull();
    const may = w.guildId(boss.id)!;
    for (const p of [mate, an]) expect(w.invite(boss.id, p.name, t) ?? w.bang(t, (s) => answerInvite(s, p.id, may, true, t))).toBeNull();
    for (const loai of ["chiem_danh_son", "hoc_bi_kip"] as const) w.guildDeed(loai, may, t);
    expect(w.season!.bang[may]).toBeUndefined();
    expect(w.season!.nguoi[an.id]!.bang ?? null).toBeNull();
    // Người thật lên làm bang chủ thì bang được tính như thường
    expect(w.bang(t, (s) => transferLeader(s, boss.id, an.id))).toBeNull();
    w.guildDeed("hoc_bi_kip", may, t);
    expect(w.season!.bang[may]!.diem).toBeGreaterThan(0);
  });
});
