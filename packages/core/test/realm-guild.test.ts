import { beforeEach, describe, expect, it } from "vitest";
import { BASE_ID, MAP, NIGHT, POST_ID, META_ROW, REALM_ROWS, Realm, SITE, answerInvite, arrivalTime, countTroops, createGuild, disbandGuild, guardsAt, kickMember, leaveGuild, nightEnd, noTroops, production, requestJoin, siteInfo, siteNear, troopsOf, upgrade, vnAt, type Army, type Player, type Point, type SectId } from "../src";

const MIN = 60_000, HOUR = 60 * MIN;
/** Trưa thứ ba. Tối hôm đó có cả giờ tranh đoạt lẫn Đạo Kinh Đêm */
const DAY = 20_802, NOON = vnAt(DAY, 12), EVENING = vnAt(DAY, 20, 5);
const NUI = POST_ID + 204, AI = POST_ID + 101;

let r: Realm;
beforeEach(() => { r = new Realm(); r.start(NOON, 42); });

function add(name: string, seed: number, sect: SectId = "thieu_lam", men: [number, number, number] = [600, 0, 0]): Player {
  const p = r.join(name, sect, `khoa-${name}`, NOON, seed) as Player;
  p.moi = 0;
  p.eco.quan = troopsOf("quyen", men);
  return p;
}
/** Lập bang, người đầu là bang chủ */
function guild(name: string, ...members: Player[]): number {
  const [boss, ...rest] = members;
  expect(r.bang(NOON, (s) => createGuild(s, boss!.id, name, name.slice(-2), NOON))).toBeNull();
  const id = r.guildId(boss!.id)!;
  for (const p of rest) {
    expect(r.invite(boss!.id, p.name, NOON)).toBeNull();
    expect(r.bang(NOON, (s) => answerInvite(s, p.id, id, true, NOON))).toBeNull();
  }
  return id;
}
/** Sửa tay một đạo quân xong thì phải tính lại giờ tới nơi */
const replan = (a: Army) => (r as unknown as { schedule(a: Army): void }).schedule(a);
/** Cho đạo quân đang đi tới nơi ngay, khỏi chờ đi đường */
function rush(a: Army, now: number): void {
  a.path = [a.path.at(-1)!];
  a.t0 = now;
  replan(a);
}
function goNow(p: Player, to: { muc: number; lay?: boolean } | Point, now: number): Army {
  expect(r.march(p.id, 0, to, now)).toBeNull();
  rush(r.armyOf(p.id, 0)!, now);
  return r.armyOf(p.id, 0)!;
}
/** Núi không còn lính gác, để thử phần sau trận */
const clear = (muc: number) => { r.sites[muc - POST_ID]!.guards = { left: noTroops(), day: DAY }; };
const last = (p: Player) => r.reports.get(p.id)?.[0];
const hurt = (p: Player) => countTroops(p.eco.thuong);

it("bản lưu cũ thiếu các dòng mới thì vẫn mở được, và dòng của máy chủ không lẫn vào Realm", () => {
  const p = add("An", 1), old = new Realm();
  for (let i = 0; i < META_ROW; i++) old.load(i, r.row(i));
  old.start(NOON, 9);
  expect(old.players.get(p.id)!.name).toBe("An");
  expect(old.night.start).toBe(vnAt(DAY, 21));
  expect(old.sites[204]).toMatchObject({ guild: null, since: NOON });
  expect(old.dirty.has(REALM_ROWS - 1)).toBe(true);
  expect(old.row(META_ROW)).toBe("{}");
});

describe("cùng bang", () => {
  it("không đánh quân và nhà của nhau, rời bang thì lại đánh được", () => {
    const a = add("An", 1), b = add("Bình", 2);
    guild("Hoa Khai", a, b);
    r.march(b.id, 0, [b.base[0] + 6, b.base[1]], EVENING);
    expect(r.march(a.id, 0, { muc: b.id * 8 }, EVENING)).toBe("cung_bang");
    expect(r.march(a.id, 0, { muc: BASE_ID + b.id }, EVENING)).toBe("cung_bang");
    r.bang(EVENING, (s) => leaveGuild(s, b.id, EVENING));
    expect(r.march(a.id, 0, { muc: BASE_ID + b.id }, EVENING)).toBeNull();
  });
  it("mời người không có thì báo, không phân biệt hoa thường", () => {
    const a = add("An", 1), b = add("Bình", 2);
    guild("Hoa Khai", a);
    expect(r.invite(a.id, "Không Có", NOON)).toBe("khong_co_nguoi_nay");
    expect(r.invite(a.id, "  bÌNH ", NOON)).toBeNull();
    expect([...r.news.dsBang]).toContain(b.id);
  });
  it("nhờ giúp thì việc xây xong sớm hơn thật", () => {
    const a = add("An", 1), b = add("Bình", 2);
    guild("Hoa Khai", a, b);
    expect(r.askHelp(a.id, "nong_trang", NOON)).toBe("khong_co_viec_xay");
    r.manage(a.id, NOON, (e) => { e.cap.tong_dan = 9; e.cap.nong_trang = 7; e.kho = { luong: 1e6, go: 1e6, sat: 1e6 }; return upgrade(e, "nong_trang", NOON); });
    const before = a.eco.xay[0]!.t1;
    expect(r.askHelp(a.id, "nong_trang", NOON)).toBeNull();
    expect(r.askHelp(a.id, "nong_trang", NOON)).toBe("da_nho");
    r.news.clear();
    expect(r.help(b.id, null, NOON + 1000)).toBeNull();
    expect(before - a.eco.xay[0]!.t1).toBeGreaterThanOrEqual(MIN);
    expect(r.guilds.help[0]!.end).toBe(a.eco.xay[0]!.t1);
    expect([...r.news.toi]).toEqual([a.id]);
    expect(r.help(b.id, null, NOON + 2000)).toBe("khong_co_viec");
  });
  it("chat bang chỉ báo cho bang đó, tan bang thì xóa sạch", () => {
    const a = add("An", 1), b = add("Bình", 2), id = guild("Hoa Khai", a);
    expect(r.talk(b.id, "bang", "chào", NOON)).toBe("chua_co_bang");
    expect(r.talk(a.id, "bang", "chào", NOON)).toBeNull();
    expect(r.news.tin).toMatchObject([{ bang: id, dong: { text: "chào", from: a.id } }]);
    r.bang(NOON, (s) => disbandGuild(s, a.id));
    expect(r.chat.guilds[id]).toBeUndefined();
    expect([...r.news.doiBang]).toContain(a.id);
  });
});

describe("danh sơn và cửa ải", () => {
  it("chỉ đánh trong khung giờ và phải có bang", () => {
    const a = add("An", 1), b = add("Bình", 2);
    guild("Hoa Khai", a);
    expect(r.march(b.id, 0, { muc: NUI }, EVENING)).toBe("chua_co_bang");
    expect(r.march(a.id, 0, { muc: NUI }, NOON)).toBe("ngoai_gio");
    expect(r.march(a.id, 0, { muc: POST_ID + 999 }, EVENING)).toBe("khong_co_noi_nay");
    expect(r.march(a.id, 0, { muc: NUI }, EVENING)).toBeNull();
  });

  it("hạ lính gác thì chiếm được, quân đứng lại giữ, cả bang được thưởng", () => {
    const a = add("An", 1), b = add("Bình", 2), id = guild("Hoa Khai", a, b), rate = production(b.eco).luong;
    clear(NUI);
    const q = goNow(a, { muc: NUI }, EVENING);
    r.advance(EVENING + 5000);
    expect(r.sites[204]).toMatchObject({ guild: id, shield: EVENING + SITE.shieldMs });
    expect(r.urgent).toBe(true);
    expect(q).toMatchObject({ state: "dung", muc: NUI });
    const at = siteInfo(204)!;
    expect(Math.hypot(q.path[0]![0] - at.x, q.path[0]![1] - at.z)).toBeCloseTo(SITE.standOff.danh_son, 0);
    expect(last(a)).toMatchObject({ loai: "danh_son", thang: true });
    expect(last(a).manh!.so).toBeGreaterThan(0); // mảnh võ học, mỗi ngày một lần
    expect(a.son).toBe(DAY);
    expect(production(b.eco).luong / rate).toBeCloseTo(1.08);
    // Ra khỏi bang thì hết thưởng, và quân không còn cớ gì đứng giữ
    r.bang(EVENING + 6000, (s) => kickMember(s, a.id, b.id));
    expect(production(b.eco).luong).toBeCloseTo(rate);
    r.bang(EVENING + 7000, (s) => disbandGuild(s, a.id));
    expect(r.sites[204]!.guild).toBeNull();
    expect(q.state).toBe("ve");
  });

  it("đánh hụt thì lính gác hao đi, người sau đánh tiếp", () => {
    const a = add("An", 1);
    guild("Hoa Khai", a);
    goNow(a, { muc: AI }, EVENING);
    const full = countTroops(guardsAt(r.sites, 101, EVENING)!);
    for (let t = EVENING; t < EVENING + 10 * MIN; t += 1000) r.advance(t);
    const left = countTroops(guardsAt(r.sites, 101, EVENING)!);
    expect(left).toBeLessThan(full);
    expect(left).toBeGreaterThan(0);
    expect(last(a)).toMatchObject({ loai: "danh_son", thang: false, doi: [{ ten: siteInfo(101)!.name }] });
  });

  it("cả bang cùng giữ: người đánh gặp mọi đạo quân gộp lại, ai cũng chịu phần của mình", () => {
    const [a, b, c] = [add("An", 1), add("Bình", 2), add("Cường", 3, "con_lon", [0, 0, 600])] as [Player, Player, Player];
    guild("Hoa Khai", a, b);
    const foe = guild("Địch Phái", c);
    clear(NUI);
    goNow(a, { muc: NUI }, EVENING);
    r.advance(EVENING + 1000);
    goNow(b, { muc: NUI }, EVENING + 1000);
    r.advance(EVENING + 2000);
    expect(r.guardsOf(NUI).map((x) => x.owner)).toEqual([a.id, b.id]);
    // Quân đang giữ thì không bị chặn đánh lẻ, và chưa hết miễn chiến thì chưa ai đánh được
    expect(r.denied(c.id, a.id * 8, EVENING + 2000)).toBe("dang_giu_noi");
    expect(r.march(c.id, 0, { muc: NUI }, EVENING + 2000)).toBe("dang_mien_chien");
    const t = EVENING + SITE.shieldMs + MIN;
    goNow(c, { muc: NUI }, t);
    r.advance(t + 1);
    expect(r.fighting).toBe(true);
    expect(r.recall(a.id, 0, t + 1)).toBe("dang_giu_tran");
    expect(r.march(b.id, 0, a.base, t + 1)).toBe("dang_giu_tran");
    for (let k = t; k < t + 20 * MIN && r.fighting; k += 1000) r.advance(k);
    const [ra, rb, rc] = [last(a)!, last(b)!, last(c)!];
    expect(ra).toMatchObject({ loai: "danh_son", doi: [{ ten: "Cường" }] });
    expect(ra.ta!.n0).toBe(600);
    expect(rb.ta!.n0).toBe(600);
    expect(rc.doi![0]!.n0).toBe(1200);
    expect(ra.thang).toBe(!rc.thang);
    expect(hurt(a) + hurt(b)).toBeGreaterThan(0);
    expect(r.sites[204]!.guild).toBe(rc.thang ? foe : r.guildId(a.id));
  });

  it("đang bị đánh mà người cùng bang tới thì cứu viện, thắng rồi mới vào giữ", () => {
    const [a, b, c] = [add("An", 1, "thieu_lam", [500, 0, 0]), add("Bình", 2, "thieu_lam", [0, 0, 600]), add("Cường", 3)] as [Player, Player, Player], id = guild("Hoa Khai", a, b);
    guild("Địch Phái", c);
    clear(NUI);
    goNow(a, { muc: NUI }, EVENING);
    r.advance(EVENING + 1000);
    const t = EVENING + SITE.shieldMs + MIN;
    goNow(c, { muc: NUI }, t);
    r.advance(t + 1);
    goNow(b, { muc: NUI }, t + 2);
    for (let k = t; k < t + 20 * MIN && r.fighting; k += 1000) r.advance(k);
    r.advance(t + 21 * MIN);
    expect(r.sites[204]!.guild).toBe(id);
    expect(r.guardsOf(NUI).map((x) => x.owner)).toContain(b.id);
    expect(last(c)).toMatchObject({ thang: false });
  });

  it("nhiều nhất 5 đạo quân giữ một nơi", () => {
    const all = Array.from({ length: 6 }, (_, i) => add(`Người ${i}`, i + 1));
    guild("Hoa Khai", ...all);
    clear(NUI);
    all.slice(0, 5).forEach((p, i) => { goNow(p, { muc: NUI }, EVENING + i * 1000); r.advance(EVENING + i * 1000 + 500); });
    expect(r.guardsOf(NUI)).toHaveLength(SITE.maxGuards);
    expect(r.march(all[5]!.id, 0, { muc: NUI }, EVENING + 9000)).toBe("du_quan_giu");
  });

  it("giữ danh sơn thì kho bang có phần khi người khác dẹp trại trong vùng, và 22:00 chia về từng người", () => {
    const a = add("An", 1), b = add("Bình", 2, "thieu_lam", [0, 0, 6000]), id = guild("Hoa Khai", a);
    b.eco.cap.tong_dan = 10;
    r.guilds.guilds[id]!.members[0]!.joined = NOON - 48 * HOUR;
    const camp = [...r.camps.values()].filter((c) => siteNear([c.x, c.z]) !== null).sort((x, y) => x.cap - y.cap)[0]!;
    for (const s of MAP.sites) r.sites[s.id]!.guild = id;
    goNow(b, { muc: camp.id }, EVENING);
    r.advance(EVENING + 5 * MIN);
    const win = r.reports.get(b.id)!.find((x) => x.loai === "dep_trai")!;
    expect(win.thang).toBe(true);
    const kho = r.guilds.guilds[id]!.kho;
    expect(kho.luong).toBe(Math.floor((win.thuong!.luong * SITE.minRate) / 100));
    expect(r.nextEvent()).not.toBeNull();
    r.advance(vnAt(DAY, 22));
    expect(kho.luong).toBe(0);
    expect(last(a)).toMatchObject({ loai: "su_kien", thuong: { luong: Math.floor((win.thuong!.luong * SITE.minRate) / 100) } });
  });

  it("đi qua cửa ải của bang thì nhanh hơn 10%", () => {
    const a = add("An", 1), id = guild("Hoa Khai", a), k = MAP.passes.find((p) => p.id === 101)!;
    const speed = () => { r.march(a.id, 0, [k.x, k.z], EVENING); const v = r.armyOf(a.id, 0)!.speed; r.recall(a.id, 0, EVENING); return v; };
    const slow = speed();
    r.sites[101]!.guild = id;
    expect(speed() / slow).toBeCloseTo(1.1);
  });
});

describe("hội quân", () => {
  const three = () => {
    const l = [add("An", 1), add("Bình", 2), add("Cường", 3)] as [Player, Player, Player];
    guild("Hoa Khai", ...l);
    return l;
  };
  it("gộp quân, đi từ nhà chủ xướng, xong thì ai về nhà nấy", () => {
    const [a, b, c] = three();
    clear(NUI);
    expect(r.gather(a.id, 0, NUI, 3, EVENING)).toBeNull();
    const id = r.rallies.list[0]!.id;
    expect(r.joinRally(b.id, 0, id, EVENING)).toBeNull();
    expect(r.joinRally(c.id, 0, id, EVENING)).toBeNull();
    // Đang chờ thì đạo quân đó không nhận lệnh khác
    expect(r.march(b.id, 0, [b.base[0] + 6, b.base[1]], EVENING)).toBe("dang_hoi_quan");
    expect(r.armies.size).toBe(0);
    const go = EVENING + 3 * MIN;
    r.advance(go);
    const q = r.armyOf(a.id, 0)!;
    expect(r.armies.size).toBe(1);
    expect(q.phan.map((x) => x.owner)).toEqual([a.id, b.id, c.id]);
    expect(q.path[0]).toEqual(a.base);
    expect(countTroops(b.eco.quan)).toBe(0);
    // Quân đang đi chung thì không gọi thêm lần nữa được
    b.eco.quan = troopsOf("quyen", [50, 0, 0]);
    expect(r.march(b.id, 0, [b.base[0] + 6, b.base[1]], go)).toBe("dao_quan_ban");
    // Chiếm được thì tách ra, mỗi người giữ bằng đạo quân của mình
    r.advance(arrivalTime(q) + 5000);
    expect(r.guardsOf(NUI).map((x) => x.owner)).toEqual([a.id, b.id, c.id]);
    r.recall(b.id, 0, arrivalTime(q) + 6000);
    r.advance(EVENING + 3 * HOUR);
    expect(countTroops(b.eco.quan)).toBe(650);
  });
  it("rủ từ trước 20:00 được, miễn là giờ đi đã mở", () => {
    const [a] = three();
    expect(r.gather(a.id, 0, NUI, 3, vnAt(DAY, 19, 50))).toBe("ngoai_gio");
    expect(r.gather(a.id, 0, NUI, 10, vnAt(DAY, 19, 50))).toBeNull();
    expect(r.gather(a.id, 0, 5, 3, vnAt(DAY, 19, 51))).toBe("khong_hop_le");
  });
  it("tới giờ mà hết quân thì ở lại, chủ xướng hết quân thì hủy", () => {
    const [a, b] = three();
    r.gather(a.id, 0, NUI, 3, EVENING);
    const id = r.rallies.list[0]!.id;
    r.joinRally(b.id, 0, id, EVENING);
    b.eco.quan = noTroops();
    r.advance(EVENING + 3 * MIN);
    expect(r.armyOf(a.id, 0)!.phan).toHaveLength(1);
    expect(last(b)!.chu).toContain("ở lại");
    r.recall(a.id, 0, EVENING + 4 * MIN);
    r.advance(EVENING + 30 * MIN);
    r.gather(a.id, 0, NUI, 3, EVENING + 30 * MIN);
    a.eco.quan = noTroops();
    r.advance(EVENING + 34 * MIN);
    expect(r.armies.size).toBe(0);
    expect(last(a)!.chu).toContain("không còn quân");
  });
  it("chủ xướng rút là hủy, rời bang là bị gạch tên", () => {
    const [a, b, c] = three();
    r.gather(a.id, 0, NUI, 5, EVENING);
    r.joinRally(b.id, 0, r.rallies.list[0]!.id, EVENING);
    r.joinRally(c.id, 0, r.rallies.list[0]!.id, EVENING);
    r.bang(EVENING, (s) => leaveGuild(s, c.id, EVENING));
    expect(r.rallies.list[0]!.members.map((m) => m.id)).toEqual([a.id, b.id]);
    expect(r.quitRally(b.id, r.rallies.list[0]!.id, EVENING)).toBeNull();
    expect(r.quitRally(a.id, r.rallies.list[0]!.id, EVENING)).toBeNull();
    expect(r.rallies.list).toEqual([]);
  });
});

describe("Đạo Kinh Đêm", () => {
  const OPEN = vnAt(DAY, 21);
  /** Hai bang mục tiêu, một bang ngoài */
  function setup() {
    const l = Array.from({ length: 9 }, (_, i) => add(`Người ${i}`, i + 1));
    guild("Bang Một", ...l.slice(0, 3));
    guild("Bang Hai", ...l.slice(3, 6));
    guild("Bang Ba", ...l.slice(6, 9));
    r.advance(OPEN);
    expect(r.night.phase).toBe("dien");
    const safe = Object.values(r.guilds.guilds).find((g) => !r.night.targets.includes(g.id))!;
    const target = r.guilds.guilds[r.night.targets[0]!]!;
    const at = (id: number) => r.players.get(id)!;
    return { thief: at(safe.members[0]!.id), other: at(safe.members[1]!.id), host: at(target.members[0]!.id), guard: at(target.members[1]!.id) };
  }

  it("tới nhà lấy sách thì không công nhà, đủ giờ thì mang về và ghi điểm", () => {
    const { thief, host, guard } = setup();
    expect(r.march(guard.id, 0, { muc: BASE_ID + thief.id, lay: true }, OPEN)).toBe("chi_phong_thu");
    const a = goNow(thief, { muc: BASE_ID + host.id, lay: true }, OPEN);
    r.advance(OPEN + 1000);
    expect(r.fighting).toBe(false);
    expect(a).toMatchObject({ state: "dung", lay: true });
    r.advance(OPEN + 1000 + NIGHT.grabMs);
    expect(a.state).toBe("ve");
    expect(last(host)!.chu).toContain("lấy mất tàn quyển");
    rush(a, OPEN + 2 * MIN);
    r.advance(OPEN + 2 * MIN + 10);
    expect(r.night.points[thief.id]).toBe(NIGHT.points.home);
    expect(r.march(thief.id, 0, { muc: BASE_ID + host.id, lay: true }, OPEN + 3 * MIN)).toBe("khong_co_sach");
    const fame = thief.eco.danhVong;
    r.advance(nightEnd({ start: OPEN }));
    expect(thief.eco.danhVong).toBe(fame + NIGHT.points.home);
    expect(last(thief)!.chu).toContain("Danh Vọng");
  });

  it("bị hạ giữa đường thì sách rơi, chỉ bị thương nhẹ, người bang nhặt lại là về giá", () => {
    const { thief, host, guard } = setup();
    guard.eco.quan = troopsOf("quyen", [0, 0, 600]);
    const a = goNow(thief, { muc: BASE_ID + host.id, lay: true }, OPEN);
    r.advance(OPEN + NIGHT.grabMs + 100);
    expect(a.state).toBe("ve");
    const t = OPEN + NIGHT.grabMs + 2000;
    a.t0 = t; // cho quân trộm đứng gần như tại chỗ để chặn được ngay
    a.speed = 0.001;
    replan(a);
    goNow(guard, { muc: a.id }, t);
    const q = r.armyOf(guard.id, 0)!;
    q.path = [a.path[0]!];
    rush(q, t);
    for (let k = t; k < t + 10 * MIN && !a.thua; k += 1000) r.advance(k);
    expect(a.thua).toBe(true);
    expect(last(thief)).toMatchObject({ loai: "giao_tranh", thang: false, ta: { n0: 600, con: 600, nang: 0, chet: 0 } });
    expect(hurt(thief)).toBe(0);
    expect(r.night.books.find((b) => b.id === host.id)!.at).toBe("gia");
    expect(r.night.points[guard.id]).toBe(NIGHT.points.beat + NIGHT.points.recover);
  });

  it("nhận lệnh khác thì thôi lấy, hai người cùng lấy thì người tới sau về tay không", () => {
    const { thief, other, host } = setup();
    goNow(thief, { muc: BASE_ID + host.id, lay: true }, OPEN);
    r.advance(OPEN + 100);
    expect(r.recall(thief.id, 0, OPEN + 5000)).toBeNull();
    expect(r.night.grabs).toEqual([]);
    r.advance(OPEN + HOUR / 4);
    expect(r.night.books.find((b) => b.id === host.id)!.at).toBe("gia");
    const t = OPEN + HOUR / 4;
    expect(countTroops(thief.eco.quan)).toBeGreaterThan(0);
    goNow(thief, { muc: BASE_ID + host.id, lay: true }, t);
    r.advance(t + 1000);
    const b = goNow(other, { muc: BASE_ID + host.id, lay: true }, t + 1000);
    r.advance(t + NIGHT.grabMs + 500);
    expect(r.night.books.find((k) => k.id === host.id)).toMatchObject({ at: "mang", owner: thief.id });
    expect(b.state).toBe("ve");
    expect(b.lay).toBe(false);
  });
});

it("chưa có bang nào thì Đạo Kinh Đêm không đánh thức máy chủ", () => {
  add("An", 1);
  r.scroll.when = Infinity; // không xét giờ của bí kíp
  expect(r.nextEvent()).toBeNull();
  r.bang(NOON, (s) => createGuild(s, 1, "Hoa Khai", "HK", NOON));
  expect(r.nextEvent()).toBe(vnAt(DAY, 20));
  expect(r.bang(NOON, (s) => requestJoin(s, 1, 1, NOON))).toBe("da_co_bang");
});
