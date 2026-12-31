import { describe, expect, it } from "vitest";
import {
  BASE_ID, PEAK, POST_ID, REALM_ROWS, Realm, SEASON, SEASON_DEEDS, SEASON_GUILD_DEEDS, SITE, answerInvite, createGuild, createRng, disbandGuild, kickMember, nextHoldCount, noTroops, requestJoin, siteInfo, transferLeader, troopsOf, upgrade, vnAt, vnDay,
  type Army, type Player, type Point, type RealmOptions,
} from "../src";

const MIN = 60_000, HOUR = 60 * MIN, DAY_MS = 24 * HOUR;
/** Tối thứ hai, trong giờ tranh đoạt */
const DAY = 20_801, EVENING = vnAt(DAY, 20, 5), NUI = POST_ID + 204, DINH = POST_ID + PEAK;

const world = (o: RealmOptions = { mua: { tuan: 3 } }, now = EVENING, men: [number, number, number][] = [[600, 0, 0], [600, 0, 0], [600, 0, 0], [600, 0, 0]]) => {
  const r = new Realm(o);
  r.start(now, 42);
  const p = men.map((quan, i) => {
    const q = r.join(`Người ${i + 1}`, "con_lon", `khoa-${i + 1}`, now, i + 1) as Player;
    q.moi = 0;
    q.eco.quan = troopsOf("quyen", quan);
    q.eco.cap.tong_dan = 8;
    return q;
  });
  return { r, p: p as [Player, Player, Player, Player] };
};
const guild = (r: Realm, now: number, boss: Player, ...rest: Player[]): number => {
  expect(r.bang(now, (s) => createGuild(s, boss.id, `Bang ${boss.id}`, `B${boss.id}`, now))).toBeNull();
  const id = r.guildId(boss.id)!;
  for (const q of rest) expect(r.invite(boss.id, q.name, now) ?? r.bang(now, (s) => answerInvite(s, q.id, id, true, now))).toBeNull();
  return id;
};
const rush = (r: Realm, a: Army, now: number) => {
  a.path = [a.path.at(-1)!];
  a.t0 = now;
  (r as unknown as { schedule(a: Army): void }).schedule(a);
};
const goNow = (r: Realm, p: Player, to: { muc: number } | Point, now: number): Army => {
  expect(r.march(p.id, 0, to, now)).toBeNull();
  rush(r, r.armyOf(p.id, 0)!, now);
  return r.armyOf(p.id, 0)!;
};
const clear = (r: Realm, muc: number, now: number) => { r.sites[muc - POST_ID]!.guards = { left: noTroops(), day: vnDay(now) }; };
/** Chạy từng giây tới khi hết đánh nhau, trả về giờ lúc đó */
const settle = (r: Realm, t: number, most = 40 * MIN): number => {
  const end = t + most;
  while (t < end && r.fighting) r.advance((t += 1000));
  return t;
};

describe("bang hội trong mùa giải", () => {
  it("tuần chưa mở thì không ai tranh được danh sơn, kể cả hội quân", () => {
    const { r, p: [a] } = world({ mua: {} });
    guild(r, EVENING, a);
    expect(r.open(EVENING).danhSon).toBe(false);
    expect(r.march(a.id, 0, { muc: NUI }, EVENING)).toBe("danh_son_chua_mo");
    expect(r.march(a.id, 0, { muc: POST_ID + 101 }, EVENING)).toBe("danh_son_chua_mo");
    expect(["danh_son_chua_mo", "vung_dong"]).toContain(r.gather(a.id, 0, NUI, 3, EVENING));
    const later = EVENING + 7 * DAY_MS;
    expect(r.open(later).danhSon).toBe(true);
    expect(r.march(a.id, 0, { muc: NUI }, later)).toBeNull();
  });

  it("chiếm danh sơn thì bang có điểm, giữ bao nhiêu giờ thì cộng bấy nhiêu", () => {
    const { r, p: [a, b, c] } = world(), id = guild(r, EVENING, a, b), foe = guild(r, EVENING, c), points = (g: number) => r.season!.bang[g]?.diem ?? 0;
    clear(r, NUI, EVENING);
    goNow(r, a, { muc: NUI }, EVENING);
    r.advance(EVENING + 1000);
    expect(r.sites[204]!.guild).toBe(id);
    const won = points(id);
    expect(won).toBe(SEASON_GUILD_DEEDS.chiem_danh_son.points);
    // Nửa đêm đầu tiên: gần 4 giờ. Hôm sau trọn 24 giờ
    expect(nextHoldCount(r.sites)).toBe(vnAt(DAY + 1, 0));
    r.advance(vnAt(DAY + 1, 0) - 1);
    expect(points(id)).toBe(won);
    r.advance(vnAt(DAY + 1, 0));
    expect(points(id)).toBe(won + 3 * SEASON_GUILD_DEEDS.giu_danh_son.points);
    r.advance(vnAt(DAY + 2, 0));
    expect(points(id)).toBe(won + 27 * SEASON_GUILD_DEEDS.giu_danh_son.points);
    // Mất núi lúc 20:05 thì vẫn được tính 20 giờ vừa giữ
    const t = vnAt(DAY + 2, 20, 5);
    r.recall(a.id, 0, t);
    goNow(r, c, { muc: NUI }, t);
    r.advance(t + 1000);
    expect(r.sites[204]!.guild).toBe(foe);
    expect(points(id)).toBe(won + 47 * SEASON_GUILD_DEEDS.giu_danh_son.points);
    expect(points(foe)).toBe(won);
  });

  it("hai bang nhường nhau một ngọn núi thì mỗi bang chỉ được điểm chiếm một lần mỗi tối", () => {
    const { r, p: [a, , c] } = world(), one = guild(r, EVENING, a), two = guild(r, EVENING, c), points = (g: number) => r.season!.bang[g]?.diem ?? 0, win = SEASON_GUILD_DEEDS.chiem_danh_son.points;
    clear(r, NUI, EVENING);
    const swap = (day: number) => {
      let t = vnAt(day, 20, 5);
      for (let i = 0; i < 4; i++, t += 20 * MIN) {
        const [to, from] = i % 2 ? [c, a] : [a, c];
        if (r.armyOf(from.id, 0)) { r.recall(from.id, 0, t); rush(r, r.armyOf(from.id, 0)!, t); r.advance(t); }
        r.sites[204]!.shield = 0;
        goNow(r, to, { muc: NUI }, t);
        r.advance(t + 1000);
        expect(r.sites[204]!.guild).toBe(r.guildId(to.id));
      }
    };
    swap(DAY);
    expect([points(one), points(two)]).toEqual([win, win]);
    // Tối hôm sau mỗi bang lại được một lần. Bang giữ qua đêm thì có thêm 2 giờ trước nửa đêm và 20 giờ sau đó
    swap(DAY + 1);
    expect([points(one), points(two)]).toEqual([2 * win, 2 * win + 22 * SEASON_GUILD_DEEDS.giu_danh_son.points]);
  });

  it("danh sơn trung tâm đổi chủ hay bỏ trống thì mùa giải biết ngay", () => {
    const { r, p: [a, b] } = world(), id = guild(r, EVENING, a, b);
    clear(r, DINH, EVENING);
    goNow(r, b, { muc: DINH }, EVENING);
    r.advance(EVENING + 1000);
    expect(r.season!.dinh.ai).toBe(`b${id}`);
    expect(r.bang(EVENING + 2000, (s) => disbandGuild(s, a.id))).toBeNull();
    expect(r.season!.dinh.ai).toBeNull();
  });

  it("bang chủ chọn phe cho cả bang, người trong bang phải theo, vào ra bang thì mùa giải cập nhật", () => {
    const { r, p: [a, b, c] } = world(), id = guild(r, EVENING, a, b), side = () => [a, b, c].map((q) => r.season!.nguoi[q.id]!.phe), of = () => [a, b, c].map((q) => r.season!.nguoi[q.id]!.bang);
    expect(of()).toEqual([id, id, null]);
    expect([r.leads(a.id), r.leads(b.id), r.leads(c.id)]).toEqual([id, null, null]);
    expect(r.chooseSide(b.id, "ta", EVENING)).toBe("theo_bang");
    expect(r.chooseSide(a.id, "ta", EVENING)).toBeNull();
    expect(side()).toEqual(["ta", "ta", null]);
    expect(r.bang(EVENING, (s) => requestJoin(s, c.id, id, EVENING)) ?? r.invite(a.id, c.name, EVENING)).toBeNull();
    expect(side()).toEqual(["ta", "ta", "ta"]);
    // Nhường chức thì quyền chọn phe đi theo
    expect(r.bang(EVENING, (s) => transferLeader(s, a.id, b.id))).toBeNull();
    expect(r.news.mua.has(a.id) && r.news.mua.has(b.id)).toBe(true);
    expect(r.changeSide(a.id, EVENING)).toBe("theo_bang");
    expect(r.changeSide(b.id, EVENING)).toBeNull();
    expect(side()).toEqual(["chinh", "chinh", "chinh"]);
    expect(r.bang(EVENING, (s) => kickMember(s, b.id, c.id))).toBeNull();
    expect(of()).toEqual([id, id, null]);
  });

  it("theo phe rồi mới lập bang thì bang theo phe của người lập, không đổi phe miễn phí được", () => {
    const { r, p: [a] } = world();
    expect(r.chooseSide(a.id, "ta", EVENING)).toBeNull();
    guild(r, EVENING, a);
    expect(r.chooseSide(a.id, "chinh", EVENING)).toBe("da_chon_phe");
    expect(r.season!.nguoi[a.id]!.phe).toBe("ta");
  });

  it("hạ kẻ đang đánh người cùng bang thì được tính cứu viện, tự cứu mình thì không", () => {
    const { r, p: [a, b, c] } = world(undefined, EVENING, [[0, 0, 500], [0, 0, 900], [900, 0, 0], [0, 0, 0]]), t = EVENING;
    guild(r, t, a, b);
    goNow(r, c, { muc: BASE_ID + a.id }, t);
    r.advance(t + 1);
    expect(r.fighting).toBe(true);
    goNow(r, b, { muc: r.armyOf(c.id, 0)!.id }, t + 2);
    settle(r, t + 2);
    expect(r.season!.nguoi[b.id]!.dem).toMatchObject({ cuu_vien: 1, ha_quan: 1 });
    expect(r.season!.nguoi[b.id]!.diem).toBe(SEASON_DEEDS.cuu_vien.points + SEASON_DEEDS.ha_quan.points);
    expect(r.season!.nguoi[a.id]!.dem.cuu_vien).toBeUndefined();
  });

  it("sang mùa mới: bang giữ người và chức, còn danh sơn, kho bang, hội quân, việc nhờ giúp thì làm lại", () => {
    const o = { mua: { tuan: 3 } }, { r, p: [a, b, c] } = world(o), id = guild(r, EVENING, a, b);
    expect(r.chooseSide(a.id, "ta", EVENING)).toBeNull();
    clear(r, NUI, EVENING);
    goNow(r, a, { muc: NUI }, EVENING);
    r.advance(EVENING + 1000);
    const end = r.season!.batDau + 29 * DAY_MS, t = end - 5 * MIN;
    r.advance(t);
    Object.assign(b.eco.kho, { luong: 9e6, go: 9e6, sat: 9e6 });
    b.eco.quan = troopsOf("quyen", [300, 0, 0]);
    expect(r.manage(b.id, t, (e) => upgrade(e, "nong_trang", t))).toBeNull();
    expect(r.askHelp(b.id, "nong_trang", t)).toBeNull();
    expect(r.gather(b.id, 0, [...r.camps.values()].find((k) => k.tu <= t)!.id, 10, t)).toBeNull();
    r.guilds.guilds[id]!.kho.luong = 500;
    r.guilds.guilds[id]!.chia = end + HOUR;
    expect(r.sites[204]!.guild).toBe(id);
    r.advance(end);
    expect(r.season!.so).toBe(2);
    expect(Object.values(r.sites).every((h) => h.guild === null)).toBe(true);
    expect([r.rallies.list, r.guilds.help]).toEqual([[], []]);
    expect(r.guilds.guilds[id]).toMatchObject({ kho: { luong: 0, go: 0, sat: 0 }, chia: null, members: [{ id: a.id, role: "bang_chu" }, { id: b.id }] });
    expect([a, b, c].map((q) => r.season!.nguoi[q.id])).toMatchObject([{ bang: id, phe: null }, { bang: id, phe: null }, { bang: null }]);
    // Đọc lại từ ổ đĩa vẫn y như vậy, và chạy tiếp được
    const copy = new Realm(o);
    for (let i = 0; i < REALM_ROWS; i++) copy.load(i, r.row(i));
    copy.start(end, 0);
    for (const w of [r, copy]) w.advance(end + DAY_MS);
    for (let i = 33; i < REALM_ROWS; i++) expect(copy.row(i)).toBe(r.row(i));
  });

  it("bật mùa giải cho thế giới đã có bang thì mùa nhận đúng ai ở bang nào, ai giữ núi trung tâm", () => {
    const { r, p: [a, b] } = world({}), id = guild(r, EVENING, a, b);
    clear(r, DINH, EVENING);
    goNow(r, a, { muc: DINH }, EVENING);
    r.advance(EVENING + 1000);
    const copy = new Realm({ mua: { tuan: 3 } });
    for (let i = 0; i < REALM_ROWS; i++) if (i < 30 || i > 32) copy.load(i, r.row(i));
    copy.start(EVENING + 2000, 0);
    expect(copy.season!.nguoi[b.id]).toMatchObject({ bang: id });
    expect(copy.season!.dinh.ai).toBe(`b${id}`);
  });
});

describe("viện binh tới muộn", () => {
  /** An giữ núi bằng ít quân, Cường và Dũng tới công, Bình tới cứu */
  const siege = (help: [number, number, number], start = EVENING + SITE.shieldMs + MIN, men: [number, number, number] = [900, 0, 0]) => {
    const { r, p } = world(undefined, EVENING, [[40, 0, 0], help, men, men]), [a, b, c, d] = p, id = guild(r, EVENING, a, b), foe = guild(r, EVENING, c, d);
    clear(r, NUI, EVENING);
    goNow(r, a, { muc: NUI }, EVENING);
    r.advance(EVENING + 1000);
    goNow(r, c, { muc: NUI }, start);
    r.advance(start + 1);
    goNow(r, b, { muc: NUI }, start + 2);
    r.advance(start + 3);
    return { r, a, b, c, d, id, foe, t: start + 3 };
  };
  /** Quân giữ của An đã bị hạ hết */
  const lostGuards = (r: Realm, a: Player) => r.reports.get(a.id)?.[0]?.thang === false;

  it("quân giữ thua hết mà viện binh còn đánh thì núi chưa đổi chủ, viện binh thắng thì núi còn nguyên", () => {
    const { r, a, b, c, id, t } = siege([0, 0, 900]);
    let k = t;
    while (!lostGuards(r, a)) r.advance((k += 1000));
    expect(r.fighting).toBe(true);
    expect(r.sites[204]!.guild).toBe(id);
    k = settle(r, k);
    r.advance(k + MIN);
    expect(r.sites[204]!.guild).toBe(id);
    expect(r.guardsOf(NUI).map((x) => x.owner)).toEqual([b.id]);
    expect(r.reports.get(c.id)![0]).toMatchObject({ loai: "danh_son", thang: false });
    expect(r.season!.nguoi[b.id]!.dem).toMatchObject({ cuu_vien: 1 });
  });

  it("viện binh cũng thua thì núi mới đổi chủ, dù đã quá 22:00, và kẻ thắng ở lại giữ", () => {
    const start = vnAt(DAY, 22) - 2000, { r, a, c, id, foe, t } = siege([400, 0, 0], start);
    let k = t;
    while (!lostGuards(r, a)) r.advance((k += 1000));
    expect(r.sites[204]!.guild).toBe(id);
    k = settle(r, k);
    expect(k).toBeGreaterThan(vnAt(DAY, 22));
    expect(r.sites[204]!.guild).toBe(foe);
    r.advance(k + MIN);
    expect(r.guardsOf(NUI).map((x) => x.owner)).toEqual([c.id]);
    // Hạ quân giữ rồi hạ viện binh vẫn là một trận, chỉ có một báo cáo
    expect(r.reports.get(c.id)!.filter((b) => b.loai === "danh_son")).toMatchObject([{ thang: true, doi: [{}, {}] }]);
  });

  it("người tới công thêm lúc đang đánh viện binh thì vào đánh cùng, núi chưa bị cướp ngang", () => {
    const { r, a, b, c, d, id, foe, t } = siege([800, 0, 0]);
    let k = t;
    while (!lostGuards(r, a)) r.advance((k += 1000));
    const x = goNow(r, d, { muc: NUI }, k + 1);
    r.advance(k + 2);
    expect(x.muc).toBe(r.armyOf(b.id, 0)!.id);
    expect(r.sites[204]!.guild).toBe(id);
    k = settle(r, k);
    r.advance(k + MIN);
    expect(r.sites[204]!.guild).toBe(foe);
    expect(r.guardsOf(NUI).map((q) => q.owner)).toEqual([c.id, d.id]);
  });

  it("viện binh rút đi thì núi về tay kẻ công ngay", () => {
    const { r, a, b, foe, t } = siege([0, 0, 900]);
    let k = t;
    while (!lostGuards(r, a)) r.advance((k += 1000));
    expect(r.recall(b.id, 0, k + 1)).toBeNull();
    expect(r.sites[204]!.guild).toBe(foe);
  });
});

it("ba bang giành nhau một ngọn núi: ngủ hay thức cũng ra một kết quả, không ai kẹt lại giữa trận", { timeout: 60_000 }, () => {
  const seen = new Set<string>(), { x, z } = siteInfo(204)!, quan = (n: number) => ({ he: "quyen" as const, quan: [n, 0, 0] as [number, number, number], tuong: [null, null] as [null, null] });
  for (let hat = 1; hat <= 4; hat++) {
    const rng = createRng(hat), start = vnAt(DAY, 20, 1), { r: awake } = world(undefined, start, Array.from({ length: 9 }, () => [3000, 0, 0]));
    const load = (now: number) => { const c = new Realm({ mua: { tuan: 3 } }); for (let i = 0; i < REALM_ROWS; i++) c.load(i, awake.row(i)); c.start(now, 0); return c; };
    const all = [...awake.players.values()];
    for (let i = 0; i < 3; i++) guild(awake, start, all[i]!, all[i + 3]!, all[i + 6]!);
    all.forEach((q, i) => (q.base = [x + Math.cos(i * 0.7) * 14, z + Math.sin(i * 0.7) * 14])); // ở sát núi cho nhanh
    clear(awake, NUI, start);
    let sleepy = load(start), now = start;
    for (let step = 0; step < 220; step++) {
      const until = now + Math.floor(rng() * 12_000), id = 1 + Math.floor(rng() * 9), k = rng(), men = 50 + Math.floor(rng() * 700), fresh = awake.armyOf(id, 0) ? undefined : quan(men);
      awake.sites[204]!.shield = sleepy.sites[204]!.shield = 0;
      for (; now < until; now += 1000) awake.advance(now);
      now = until;
      const run = (r: Realm) => [k < 0.85 ? r.march(id, 0, { muc: k < 0.75 ? NUI : (1 + Math.floor(k * 900) % 9) * 8 }, now, fresh) : r.recall(id, 0, now), ...all.map((q) => { r.eco(r.players.get(q.id)!, now); return null; })];
      expect(run(sleepy)).toEqual(run(awake));
      for (let i = 0; i < REALM_ROWS; i++) expect(sleepy.row(i) === awake.row(i), `hạt ${hat}, bước ${step}, dòng ${i}`).toBe(true);
      for (const a of awake.armies.values()) {
        if (a.tiep && a.tiep !== "ve" && "nui" in a.tiep) seen.add("đánh nốt viện binh");
        if (a.f) expect(awake.armies.get(a.muc!)?.f ?? awake.stands.get(a.muc!)).toBeTruthy(); else if (a.state === "danh") expect(awake.stands.has(a.muc!)).toBe(true);
      }
      seen.add(`bang ${awake.sites[204]!.guild}`);
      if (step % 5 === 0) sleepy = load(now);
    }
  }
  expect([...seen].sort()).toEqual(expect.arrayContaining(["bang 1", "bang 2", "bang 3", "đánh nốt viện binh"]));
});
