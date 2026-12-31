/**
 * RÀ SOÁT BẢO MẬT. Mỗi bài dựng lại đúng một cách khai thác.
 * Bài còn chữ "SAI" là lỗi ĐANG CÓ, xanh nghĩa là khai thác được. Sửa xong thì bài đó đỏ, khi ấy đổi các dòng có chữ "SAI" thành kết quả đúng ghi ngay bên cạnh.
 * Bài không còn chữ "SAI" là lỗi đã sửa, giữ lại để không ai làm hỏng lần nữa.
 * Chỉ dùng những hàm mà applyOrder gọi, tức đúng những gì một client tự viết gửi lên được.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  BASE_ID, CAMP_ID, CONFIG, META_ROW, PEAK, REALM_ROWS, Realm, answerInvite, banditReward, cancelUpgrade, cellAt, cleanName, countTroops, createGuild, hash2, leaveGuild, placeCamp,
  positionAt, resourcesAt, seasonTime, SEASON, storage, troopsOf, upgrade, vnAt, vnDay, type Army, type Player, type Point, type SectId,
} from "../src";

const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN;
const DAY = 20_802, NOON = vnAt(DAY, 12), EVENING = vnAt(DAY, 20, 5);
const CHAT_ROW = 34;

let r: Realm;
const world = (o: ConstructorParameters<typeof Realm>[0] = {}, now = NOON): Realm => { r = new Realm(o); r.start(now, 42, 4242); return r; };
beforeEach(() => { world(); });

function add(name: string, seed: number, sect: SectId = "thieu_lam", men = 600, now = NOON): Player {
  const p = r.join(name, sect, `khoa-${name}`, now, seed) as Player;
  p.moi = 0;
  p.eco.quan = troopsOf("quyen", [men, 0, 0]);
  return p;
}
const invite = (boss: Player, p: Player, now: number) => {
  expect(r.invite(boss.id, p.name, now)).toBeNull();
  expect(r.bang(now, (s) => answerInvite(s, p.id, r.guildId(boss.id)!, true, now))).toBeNull();
};
function guild(name: string, now: number, boss: Player, ...rest: Player[]): number {
  expect(r.bang(now, (s) => createGuild(s, boss.id, name, name.slice(-2), now))).toBeNull();
  for (const p of rest) invite(boss, p, now);
  return r.guildId(boss.id)!;
}
/** Cho đạo quân đang đi tới nơi ngay, chỉ để khỏi chờ đi đường */
function rush(a: Army, now: number): void {
  a.path = [a.path.at(-1)!];
  a.t0 = now;
  (r as unknown as { schedule(a: Army): void }).schedule(a);
}
const squad = (n: number) => ({ he: "quyen" as const, quan: [n, 0, 0] as [number, number, number], tuong: [null, null] as [null, null] });
const one = squad(1);
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Đất trống gần một điểm */
const near = ([x, z]: Point, d: number): Point => [0, 1, 2, 3, 4, 5, 6, 7].map((k): Point => [x + d * Math.cos((k * Math.PI) / 4), z + d * Math.sin((k * Math.PI) / 4)]).find((p) => cellAt(...p) === cellAt(x, z))!;

describe("sập máy chủ", () => {
  it("A1 do thám một đạo quân, nó về nhà trước khi thám tử tới: advance ném lỗi, máy chủ ngủ dậy là chết hẳn", () => {
    const an = add("An", 1), binh = Array.from({ length: 6 }, (_, i) => add(`Bình ${"abcdef"[i]}`, 50 + i)).sort((p, q) => dist(q.base, an.base) - dist(p.base, an.base))[0]!;
    expect(r.march(binh.id, 0, near(binh.base, 6), NOON, squad(10))).toBeNull();
    expect(r.scout(an.id, { muc: binh.id * 8 }, NOON + 5 * SEC)).toBeNull();
    const { den } = r.scouts[0]!;
    expect(den - NOON).toBeGreaterThan(45 * SEC); // đủ lâu để máy chủ ghi đĩa rồi ngủ
    expect(r.recall(binh.id, 0, NOON + 6 * SEC)).toBeNull();
    r.advance(NOON + 30 * SEC);
    expect(r.armies.size).toBe(0); // về nhà rồi
    const disk = Array.from({ length: REALM_ROWS }, (_, i) => r.row(i)); // nhịp ghi đĩa 15 giây

    expect(() => r.advance(den)).toThrow(TypeError); // SAI. Đúng: không ném, báo "mục tiêu đã đi mất"
    // World gọi advance ngay trong constructor. Bản trên đĩa còn thám tử đó, nên khởi động lần nào cũng chết,
    // không vào được cả trang quản trị để nạp bản sao lưu.
    for (const later of [0, HOUR, 24 * HOUR]) {
      const n = new Realm();
      disk.forEach((d, i) => { if (i !== META_ROW) n.load(i, d); });
      n.start(den + later, 1, 2);
      expect(() => n.advance(den + later)).toThrow(TypeError); // SAI
    }
  });

  it("A2 mỗi lệnh của người bị đuổi bắt máy chủ tìm đường lại cho mọi kẻ đuổi, tới 19 lần A* mỗi kẻ: 10 tài khoản là nghẽn", () => {
    const v = add("Mồi", 3), foes = Array.from({ length: 10 }, (_, i) => add(`Đuổi ${"abcdefghij"[i]}`, i * 97 + 3));
    for (const p of [v, ...foes]) p.eco.cap.tong_dan = 8; // 3 đạo quân mỗi người
    expect(r.march(v.id, 0, [128, 40], NOON, squad(1))).toBeNull();
    const cost = (n: number) => { const t = performance.now(); expect(r.march(v.id, 0, n % 2 ? [128, 40] : [40, 200], NOON + 2000 + n * 200)).toBeNull(); return performance.now() - t; };
    const alone = Math.min(cost(0), cost(1), cost(2));
    for (const p of foes) for (const slot of [0, 1, 2]) expect(r.march(p.id, slot, { muc: v.id * 8 }, NOON + 3000, squad(1))).toBeNull();
    const chased = Math.min(cost(3), cost(4), cost(5));
    // Máy viết bài này: một lệnh lẻ chưa tới 1 ms, có 30 đạo đuổi thì 170 tới 600 ms. Người chơi được gửi 5 lệnh/giây.
    expect(chased / alone).toBeGreaterThan(20); // SAI. Đúng: gần như không đổi
  }, 60_000);

  it("A3 46 tài khoản phụ, mỗi người một bang, nói 50 câu toàn biểu tượng: dòng chat quá 2 MB, SQLite từ chối và cả thế giới không lưu được nữa", () => {
    const text = (i: number) => "🐉".repeat(196) + String(i).padStart(4, "0");
    for (let i = 0; i < 46; i++) {
      const p = add(`Phụ ${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`, i);
      expect(r.bang(NOON, (s) => createGuild(s, p.id, `Bang ${p.name}`, p.name.slice(-2), NOON))).toBeNull();
    }
    for (let k = 0; k < 50; k++) for (const p of r.players.values()) expect(r.talk(p.id, "bang", text(k), NOON + k * 5 * SEC)).toBeNull();
    // MAX_ROW_BYTES trong admin.ts: Durable Object chỉ nhận tối đa 2 MB mỗi dòng. World.save ghi mọi dòng trong MỘT giao dịch.
    expect(new TextEncoder().encode(r.row(CHAT_ROW)).length).toBeGreaterThan(2_000_000); // SAI. Đúng: luôn dưới trần, ví dụ 1 MB
  });
});

describe("nhân lợi ích, lách luật", () => {
  it("B1 đặt bẫy liên tục trước mặt quân đang đi: bẫy chưa kịp có hiệu lực, và nổ rồi phải chờ mới đặt lại", () => {
    const duong = add("Đường", 1, "duong_mon"), moi = add("Người Mới", 2);
    moi.base = near(duong.base, 12);
    moi.eco.cap.y_quan = 10;
    const to = near(moi.base, 20);
    expect(r.march(moi.id, 0, to, NOON, squad(600))).toBeNull();
    const a = r.armyOf(moi.id, 0)!;
    let t = NOON + SEC, sent = 0;
    // Client tự viết: quân địch đang ở đâu thì đặt bẫy ngay trước mặt chừng 1,6 ô. Đúng 5 lệnh mỗi giây.
    for (; r.armyOf(moi.id, 0)?.state === "di" && sent < 400; t += 200, sent++) {
      const now = positionAt(a, t), ahead: Point = [now.x + 1.6 * Math.cos(now.angle), now.z + 1.6 * Math.sin(now.angle)];
      r.setTrap(duong.id, ahead, t);
    }
    r.advance(t);
    const left = countTroops(troopsOf("quyen", a.phan[0]!.quan));
    expect(left).toBeGreaterThanOrEqual(Math.floor(600 * 0.96 ** 3)); // SPEC 3.4: nhiều nhất 3 bẫy
  });

  it("B2 rời bang rồi vào lại vẫn còn dấu 'đã giúp': một người chỉ giúp được một việc một lần", () => {
    const main = add("Chính", 1), alt = add("Phụ", 2);
    guild("Hoa Khai", NOON, alt, main);
    main.eco.cap = { ...main.eco.cap, tong_dan: 9, luyen_vo: 9, tang_kinh: 9, nong_trang: 9 };
    main.eco.kho = { luong: 1e6, go: 1e6, sat: 1e6 };
    expect(r.manage(main.id, NOON, (e) => upgrade(e, "tong_dan", NOON))).toBeNull();
    const job = main.eco.xay[0]!, full = job.t1 - job.t0;
    expect(full).toBeGreaterThan(30 * HOUR);
    const id = r.guildId(alt.id)!;
    let t = NOON, orders = 0;
    let helped = 0;
    while (main.eco.cap.tong_dan === 9 && orders < 200) {
      expect(r.askHelp(main.id, "tong_dan", t)).toBeNull();
      if (r.help(alt.id, null, t) === null) helped++;
      r.bang(t, (s) => leaveGuild(s, main.id, t));
      r.invite(alt.id, main.name, t);
      r.bang(t, (s) => answerInvite(s, main.id, id, true, t));
      orders += 5; // 3 lệnh của Chính, 2 lệnh của Phụ
      t += 600;
    }
    expect(main.eco.cap.tong_dan).toBe(9);
    expect(helped).toBe(1); // SPEC 3.11: tối đa 10 lượt, mỗi người một lượt cho một việc
    expect(job.giup).toEqual([alt.id]);
    expect(job.t1 - job.t0).toBe(full - Math.round(full / 100));
  });

  it("B3 chia quân làm ba đạo cùng đánh một trại: việc Kỳ Nhân, điểm mùa và lượt trong ngày vẫn chỉ tính một", () => {
    world({ mua: { tuan: 1 } });
    const p = add("An", 1, "thieu_lam", 2000), camp = [...r.camps.values()].find((c) => c.cap === 1)!;
    p.eco.cap.tong_dan = 8;
    p.eco.viec.dang = { loai: "dep_trai", cap: 1, can: 3 };
    const before = r.season!.nguoi[p.id]!.diem;
    // Một đạo đánh thật, hai đạo mỗi đạo một người
    for (const [slot, men] of [[1, 1], [2, 1], [0, 1500]] as const) { expect(r.march(p.id, slot, { muc: camp.id }, NOON, squad(men))).toBeNull(); rush(r.armyOf(p.id, slot)!, slot ? NOON + SEC - 1 : NOON + SEC - 2); }
    r.advance(NOON + 2 * MIN);
    expect(r.camps.get(camp.id)!.lan).toBe(1); // chỉ dẹp đúng một trại
    expect(p.eco.viec.tienDo).toBe(1);
    expect(r.season!.nguoi[p.id]!.diem - before).toBe(1); // cấp 1 x 1 điểm
    expect(p.trai[1]).toBe(1);
  });

  it("B4 chủ xướng hội quân đổi hướng thì phần người khác tự về nhà, không bị kéo đi đánh ai", () => {
    const lead = add("Chủ", 1), newbie = add("Mới", 2), victim = add("Nạn Nhân", 3), T = EVENING;
    newbie.moi = T + 20 * HOUR;
    victim.eco.quan = troopsOf("quyen", [50, 0, 0]);
    guild("Hoa Khai", NOON, lead, newbie);
    const camp = [...r.camps.values()][0]!;
    expect(r.gather(lead.id, 0, camp.id, 3, T)).toBeNull(); // rủ đi dẹp trại, việc này không làm mất bảo hộ
    expect(r.joinRally(newbie.id, 0, r.rallies.list[0]!.id, T)).toBeNull();
    r.advance(T + 3 * MIN + 1);
    const a = r.armyOf(lead.id, 0)!;
    expect(a.phan.map((x) => x.owner)).toEqual([lead.id, newbie.id]);

    const t = T + 3 * MIN + SEC;
    expect(r.march(lead.id, 0, { muc: camp.id }, t)).toBeNull(); // nhắc lại đúng mục tiêu đã rủ thì không tan
    expect(a.phan).toHaveLength(2);
    expect(r.march(lead.id, 0, { muc: BASE_ID + victim.id }, t)).toBeNull();
    expect(a.phan.map((x) => x.owner)).toEqual([lead.id]);
    expect(r.armyOf(newbie.id, 0) ?? { state: "ve" }).toMatchObject({ state: "ve" });
    rush(a, t);
    r.advance(t + 5 * MIN);
    expect(r.reports.get(newbie.id)?.some((b) => b.loai === "cong")).toBeFalsy();
    expect(r.reports.get(lead.id)!.some((b) => b.loai === "cong")).toBe(true);
    expect(newbie.moi).toBeGreaterThan(t); // không đánh ai nên vẫn được bảo hộ
    r.advance(t + HOUR);
    expect(countTroops(newbie.eco.quan)).toBe(600);
  });

  it("B4b góp quân đi đánh tổng đàn hay danh sơn thì mọi người góp đều hết bảo hộ", () => {
    const lead = add("Chủ", 1), newbie = add("Mới", 2), victim = add("Nạn Nhân", 3), T = EVENING;
    guild("Hoa Khai", NOON, lead, newbie);
    let t = T;
    for (const muc of [BASE_ID + victim.id, 30_204]) {
      newbie.moi = t + 20 * HOUR;
      expect(r.gather(lead.id, 0, muc, 3, t)).toBeNull();
      expect(r.joinRally(newbie.id, 0, r.rallies.list[0]!.id, t)).toBeNull();
      expect(newbie.moi).toBeGreaterThan(t);
      r.advance((t += 3 * MIN));
      expect(newbie.moi).toBe(0);
      for (const id of [newbie.id, lead.id]) { expect(r.recall(id, 0, t)).toBeNull(); const a = r.armyOf(id, 0); if (a) rush(a, t); }
      r.advance((t += SEC));
      expect(r.armies.size).toBe(0);
    }
  });

  it("B4c người còn bảo hộ tới giữ danh sơn của bang thì hết bảo hộ", () => {
    const lead = add("Chủ", 1), newbie = add("Mới", 2), id = guild("Hoa Khai", NOON, lead, newbie);
    Object.assign(r.sites[204]!, { guild: id, since: NOON });
    newbie.moi = NOON + 20 * HOUR;
    expect(r.march(newbie.id, 0, near(newbie.base, 8), NOON)).toBeNull();
    expect(newbie.moi).toBeGreaterThan(NOON);
    expect(r.march(newbie.id, 0, { muc: 30_204 }, NOON + SEC)).toBeNull();
    expect(newbie.moi).toBe(0);
  });

  it("B5 người góp quân rút được phần mình khi đang đi, và không ai giữ được quân của họ", () => {
    const lead = add("Chủ", 1), b = add("Bạn", 2);
    b.eco.hiepKhach = [{ id: "thach_tam", cap: 5, kinhNghiem: 0 }];
    guild("Hoa Khai", NOON, lead, b);
    expect(r.gather(lead.id, 0, [...r.camps.values()][0]!.id, 3, NOON)).toBeNull();
    expect(r.joinRally(b.id, 0, r.rallies.list[0]!.id, NOON)).toBeNull();
    const t = NOON + 3 * MIN + SEC;
    r.advance(t);
    const a = r.armyOf(lead.id, 0)!, before = positionAt(a, t);
    expect(a.phan).toHaveLength(2);
    expect(r.recall(b.id, 0, t)).toBeNull();
    // Phần của Bạn thành đạo riêng đi về, phần của Chủ đi tiếp từ đúng chỗ đó
    expect(a).toMatchObject({ state: "di", phan: [{ owner: lead.id }] });
    expect(dist(positionOf(a, t), [before.x, before.z])).toBeLessThan(0.01);
    expect(r.armyOf(b.id, 0)).toMatchObject({ state: "ve", phan: [{ owner: b.id, tuong: ["thach_tam", null] }] });
    r.advance(t + HOUR);
    expect(countTroops(b.eco.quan)).toBe(600);
    expect(r.march(b.id, 0, near(b.base, 8), t + HOUR, squad(1))).toBeNull();
  });

  it("B5b rời bang thì phần đang góp cũng về; đang đánh dở thì phải đợi xong trận", () => {
    const lead = add("Chủ", 1), b = add("Bạn", 2), c = add("Cò", 3);
    guild("Hoa Khai", NOON, lead, b, c);
    const camp = [...r.camps.values()].find((k) => k.cap === 5)!;
    expect(r.gather(lead.id, 0, camp.id, 3, NOON)).toBeNull();
    for (const p of [b, c]) expect(r.joinRally(p.id, 0, r.rallies.list[0]!.id, NOON)).toBeNull();
    const t = NOON + 3 * MIN + SEC;
    r.advance(t);
    expect(r.bang(t, (s) => leaveGuild(s, b.id, t))).toBeNull();
    const a = r.armyOf(lead.id, 0)!;
    expect(a.phan.map((x) => x.owner)).toEqual([lead.id, c.id]);
    expect(r.armyOf(b.id, 0)?.state ?? "ve").toBe("ve");
    rush(a, t);
    r.advance(t + 2 * SEC);
    expect(a.f).not.toBeNull();
    expect(r.recall(c.id, 0, t + 2 * SEC)).toBe("hoi_quan_dang_danh");
    r.advance(t + HOUR);
    expect(r.armies.size).toBe(0);
    expect(countTroops(c.eco.quan) + countTroops(c.eco.thuong)).toBe(600);
  });

  it("B6 quá 20 trại mỗi ngày thưởng chỉ còn 30%, đi hội quân do người khác xướng cũng vậy, và không kéo phần người khác xuống", () => {
    const alt = add("Phụ", 1, "thieu_lam", 1), main = add("Chính", 2, "thieu_lam", 600), camp = [...r.camps.values()].find((c) => c.cap === 1)!;
    guild("Hoa Khai", NOON, alt, main);
    main.trai = [DAY, 100]; // hôm nay đã dẹp 100 trại
    expect(r.gather(alt.id, 0, camp.id, 3, NOON)).toBeNull();
    expect(r.joinRally(main.id, 0, r.rallies.list[0]!.id, NOON)).toBeNull();
    r.advance(NOON + 3 * MIN);
    rush(r.armyOf(alt.id, 0)!, NOON + 3 * MIN);
    r.advance(NOON + 6 * MIN);
    const got = r.reports.get(main.id)![0]!.thuong!.luong, full = banditReward(1).luong;
    expect(got).toBeLessThanOrEqual(Math.ceil(full * CONFIG.camp.afterThat));
  });

  it("B6b hai người góp bằng nhau: người đã dẹp nhiều nhận 30% phần mình, người kia nhận đủ phần mình", () => {
    const boss = add("Chủ", 1), friend = add("Bạn", 2), camp = [...r.camps.values()].find((c) => c.cap === 1)!;
    guild("Hoa Khai", NOON, boss, friend);
    boss.trai = [DAY, 100];
    expect(r.gather(boss.id, 0, camp.id, 3, NOON)).toBeNull();
    expect(r.joinRally(friend.id, 0, r.rallies.list[0]!.id, NOON)).toBeNull();
    r.advance(NOON + 3 * MIN);
    rush(r.armyOf(boss.id, 0)!, NOON + 3 * MIN);
    r.advance(NOON + 6 * MIN);
    const got = (p: Player) => r.reports.get(p.id)!.find((b) => b.loai === "dep_trai")!.thuong!.luong, half = banditReward(1).luong / 2;
    expect(got(friend)).toBeCloseTo(half, -1);
    expect(got(boss)).toBeCloseTo(half * CONFIG.camp.afterThat, -1);
    expect([boss.trai[1], friend.trai[1]]).toEqual([101, 1]);
  });

  it("B7 góp một người vào trận dẹp trại cấp 10 của người khác thì không được tính công", () => {
    world({ mua: { tuan: 1 } });
    const main = add("Mạnh", 1), alts = Array.from({ length: 10 }, (_, i) => add(`Ké ${"abcdefghij"[i]}`, 20 + i, "thieu_lam", 1)), camp = [...r.camps.values()].find((c) => c.cap === 10)!;
    main.eco.cap.tong_dan = 10; main.eco.quan = { quyen: [0, 0, 6000], khinh: [0, 0, 6000], am: [0, 0, 6000] };
    const he = (["quyen", "khinh", "am"] as const)[(camp.id + camp.lan) % 3]!;
    // Vùng trung tâm tuần 1 còn khóa đường nên mở luật mùa cho nhanh, không ảnh hưởng tới lỗi
    r.season!.luat = "khai_quan";
    expect(r.march(main.id, 0, { muc: camp.id }, NOON, { he: ({ quyen: "am", khinh: "quyen", am: "khinh" } as const)[he], quan: [0, 0, 6000], tuong: [null, null] })).toBeNull();
    rush(r.armyOf(main.id, 0)!, NOON + SEC);
    for (const p of alts) expect(r.march(p.id, 0, { muc: camp.id }, NOON, one)).toBeNull();
    for (const p of alts) rush(r.armyOf(p.id, 0)!, NOON + 2 * SEC);
    r.advance(NOON + 10 * MIN);
    const points = alts.map((p) => r.season!.nguoi[p.id]!.diem), pieces = alts.filter((p) => Object.keys(p.vo.manh).length).length;
    expect(points).toEqual(alts.map(() => 0));
    expect(pieces).toBe(0);
    expect(r.season!.nguoi[main.id]!.diem).toBe(10);
  });

  it("B8 tự dàn trận thua để cày điểm mùa: đạo một người ra cho đánh thì không được điểm nào", () => {
    world({ mua: { tuan: 1 } });
    const main = add("Chính", 1), alt = add("Phụ", 2);
    main.base = near(alt.base, 14);
    let t = NOON;
    const spot = near(alt.base, 5);
    expect(r.march(main.id, 0, near(spot, 1.2), t, squad(500))).toBeNull();
    t += 2 * MIN; r.advance(t);
    const start = r.season!.nguoi[main.id]!.diem, from = t;
    let wins = 0;
    while (t < from + 2 * HOUR) {
      if (r.armyOf(alt.id, 0)) { t += SEC; r.advance(t); continue; }
      expect(r.march(alt.id, 0, spot, t, one)).toBeNull();
      if (r.march(main.id, 0, { muc: alt.id * 8 }, t + 100) === null) wins++;
      t += SEC;
    }
    const gained = r.season!.nguoi[main.id]!.diem - start;
    expect(countTroops(alt.eco.quan) + countTroops(alt.eco.thuong) + (r.armyOf(alt.id, 0) ? 1 : 0)).toBe(600); // Phụ không mất ai
    expect(wins).toBeGreaterThan(150);
    expect(gained).toBe(0); // để so: giữ một danh sơn trọn ngày được 240 điểm cho cả bang
  });

  it("B9 phá nhà trống của tài khoản phụ không tính là cướp, hạ một người lính không lĩnh được thưởng truy nã", () => {
    world({ mua: { tuan: 3 } });
    const raider = add("Cướp", 1), main = add("Chính", 2), empties = [3, 4, 5].map((k) => add(`Nhà Trống ${"abc"[k - 3]}`, k, "thieu_lam", 0));
    let t = EVENING;
    for (const v of empties) {
      expect(r.march(raider.id, 0, { muc: BASE_ID + v.id }, t, one)).toBeNull();
      rush(r.armyOf(raider.id, 0)!, t);
      r.advance(t + SEC);
      rush(r.armyOf(raider.id, 0)!, t + SEC);
      t += 2 * SEC; r.advance(t);
    }
    expect(r.season!.truyNa).toEqual([]);
    expect(empties.map((v) => v.bao)).toEqual([0, 0, 0]);
    r.season!.truyNa.push({ nguoi: raider.id, thuong: SEASON.bounty.base, den: t + 24 * HOUR, lan: 3 }); // cứ cho là đã bị truy nã thật
    const fame = main.eco.danhVong;
    expect(r.march(raider.id, 0, near(raider.base, 6), t, one)).toBeNull();
    expect(r.march(main.id, 0, { muc: raider.id * 8 }, t)).toBeNull();
    rush(r.armyOf(main.id, 0)!, t); r.armyOf(main.id, 0)!.path = [positionOf(r.armyOf(raider.id, 0)!, t)];
    r.advance(t + 5 * SEC);
    expect(r.reports.get(main.id)![0]).toMatchObject({ loai: "giao_tranh", thang: true });
    expect(main.eco.danhVong).toBe(fame);
    expect(r.season!.truyNa).toHaveLength(1);
  });

  it("B10 nhờ tài khoản phụ 'phá nhà' lúc 20:00: chưa mất thật thì không có khiên, và hủy việc chờ chỉ hoàn tới sức chứa kho", () => {
    const main = add("Chính", 1), alt = add("Phụ", 2), t = vnAt(DAY, 20);
    // Quân đem gửi ngoài đồng, tài nguyên gửi vào hàng chờ xây (hoàn đủ khi hủy)
    main.eco.cap = { ...main.eco.cap, tong_dan: 8, luyen_vo: 8, tang_kinh: 7, nong_trang: 7, lam_truong: 7, mo_sat: 7, y_quan: 7, tuu_quan: 7 };
    main.eco.kho = { ...storage(main.eco) }; // kho đầy, không ai có nhiều hơn mức này được
    for (const ct of ["lam_truong", "mo_sat", "tuu_quan", "y_quan"] as const) expect(r.manage(main.id, t - MIN, (e) => upgrade(e, ct, t - MIN))).toBeNull();
    const kept = main.eco.cho.length;
    expect(kept).toBe(2);
    expect(r.march(main.id, 0, near(main.base, 10), t - 10 * SEC, squad(600))).toBeNull();
    const before = resourcesAt(main.eco, t).luong;
    const home = main.base;
    expect(r.march(alt.id, 0, { muc: BASE_ID + main.id }, t, one)).toBeNull();
    rush(r.armyOf(alt.id, 0)!, t);
    r.advance(t + SEC);
    // Một người lính thì không lấy được gì
    expect([main.bao, main.base]).toEqual([0, home]);
    expect(resourcesAt(main.eco, t + SEC).luong).toBeGreaterThanOrEqual(before);
    rush(r.armyOf(alt.id, 0)!, t + SEC);
    r.advance(t + 2 * SEC);
    // Đủ người thì lấy được phần ngoài kho kín, nhưng nhà trống mất ít nên vẫn chưa có khiên
    expect(r.march(alt.id, 0, { muc: BASE_ID + main.id }, t + 2 * SEC, squad(300))).toBeNull();
    rush(r.armyOf(alt.id, 0)!, t + 2 * SEC);
    r.advance(t + 3 * SEC);
    expect(r.reports.get(main.id)![0]!.mat!.luong).toBeGreaterThan(0);
    expect(main.bao).toBe(0);
    main.eco.kho = { ...storage(main.eco) }; // kho đầy lại
    for (const ct of ["tuu_quan", "y_quan"] as const) expect(r.manage(main.id, t + 4 * SEC, (e) => cancelUpgrade(e, ct, t + 4 * SEC))).toBeNull();
    expect(resourcesAt(main.eco, t + 4 * SEC)).toEqual(storage(main.eco));
  });

  it("B10b nhà có quân giữ mà thua, hoặc nhà trống bị lấy nhiều trong ngày, thì vẫn dời đi và có khiên như cũ", () => {
    const foe = add("Địch", 1, "thieu_lam", 600), manned = add("Có Quân", 2, "thieu_lam", 100), rich = add("Giàu", 3, "thieu_lam", 0);
    let t = EVENING;
    const hit = (v: Player) => { expect(r.march(foe.id, 0, { muc: BASE_ID + v.id }, t, squad(400))).toBeNull(); rush(r.armyOf(foe.id, 0)!, t); r.advance((t += 5 * MIN)); if (r.armyOf(foe.id, 0)) { rush(r.armyOf(foe.id, 0)!, t); r.advance((t += SEC)); } };
    hit(manned);
    expect(manned.bao).toBeGreaterThan(t + 7 * HOUR);
    rich.eco.kho = { ...storage(rich.eco) };
    hit(rich);
    expect(rich.bao).toBeGreaterThan(t + 7 * HOUR);
  });

  it("B11 chạm quân của tài khoản phụ rồi rút thì chỉ được miễn với đúng tài khoản đó, người khác vẫn chặn được", () => {
    const main = add("Chính", 1), alt = add("Phụ", 2), hunter = add("Thợ Săn", 3, "thieu_lam", 600), at = near(main.base, 10);
    expect(r.march(main.id, 0, at, NOON, squad(300))).toBeNull();
    expect(r.march(alt.id, 0, at, NOON, one)).toBeNull();
    expect(r.march(hunter.id, 0, at, NOON)).toBeNull();
    for (const p of [main, alt, hunter]) rush(r.armyOf(p.id, 0)!, NOON);
    const t = NOON + SEC;
    r.advance(t);
    expect(r.march(main.id, 0, { muc: alt.id * 8 }, t)).toBeNull();
    r.advance(t + 1);
    expect(r.armyOf(main.id, 0)!.f).not.toBeNull();
    const p = r.armyOf(main.id, 0)!.path[0]!;
    expect(r.march(main.id, 0, [p[0] + 1.1, p[1]], t + 2)).toBeNull();
    // Phụ vừa đánh nhau thì chưa đánh lại được, Thợ Săn thì đánh được ngay
    expect([r.denied(alt.id, main.id * 8, t + 3), r.denied(alt.id, main.id * 8, t + 3 + CONFIG.combat.escapeMs)]).toEqual(["vua_thoat", null]);
    expect(r.denied(hunter.id, main.id * 8, t + 3)).toBeNull();
    expect(r.march(hunter.id, 0, { muc: main.id * 8 }, t + 2 * SEC)).toBeNull();
    r.advance(t + 6 * SEC);
    expect(r.armyOf(main.id, 0)!.f).not.toBeNull();
    // Thoát khỏi Thợ Săn thì tới lượt Thợ Săn phải chờ, còn hạn của Phụ vẫn như cũ
    const q = r.armyOf(main.id, 0)!.path[0]!;
    expect(r.march(main.id, 0, [q[0] + 1.1, q[1]], t + 7 * SEC)).toBeNull();
    expect(r.denied(hunter.id, main.id * 8, t + 8 * SEC)).toBe("vua_thoat");
    expect(r.denied(alt.id, main.id * 8, t + 3 + CONFIG.combat.escapeMs)).toBeNull();
  });

  it("B12 ngôi Minh Chủ chỉ xét người đã ở bang từ lúc mở luận kiếm, vào bang phút chót thì không được", () => {
    world({ mua: { tuan: 4 } });
    const boss = add("Giữ Núi", 1), star = add("Đầu Bảng", 2), s = r.season!, id = guild("Hoa Khai", NOON, boss), close = seasonTime(s, SEASON.finalClose);
    s.nguoi[boss.id]!.diem = 900; s.nguoi[star.id]!.diem = 2000; // khác phe thì vào bang bị trừ 20%, vẫn thừa
    Object.assign(r.sites[PEAK]!, { guild: id, since: NOON });
    r.peak(boss.id, NOON);
    r.advance(close - 2 * SEC);
    expect(r.invite(boss.id, star.name, close - 2 * SEC)).toBeNull();
    expect(r.bang(close - SEC, (g) => answerInvite(g, star.id, id, true, close - SEC))).toBeNull();
    r.advance(close + 1);
    expect(s.minhChu).toBe(boss.id);
  });
});

describe("đoán trước", () => {
  it("B13 hạt giống lộ qua chỗ mọc trại: dò ra rồi biết trước bang nào bị chọn làm mục tiêu Đạo Kinh Đêm", () => {
    world({}, NOON);
    // Kẻ dò chỉ dùng thứ ai cũng thấy: vị trí trại trên bản đồ. Ở đây dò 5.000 số cho nhanh, thật ra 2^32 số cũng chỉ là vài phút tính trên máy mình
    const seen = [0, 1, 2].map((k) => r.camps.get(CAMP_ID + k)!);
    const fits = (seed: number) => { const put: Point[] = []; return seen.every((c, k) => { const g = placeCamp(k, 0, NOON, put, seed); put.push([g.x, g.z]); return g.x === c.x && g.z === c.z; }); };
    const found = Array.from({ length: 5000 }, (_, i) => i).filter(fits);
    expect(found).toEqual([42]); // SAI. Đúng: những thứ bốc thăm phải dùng `secret` (đã có sẵn cho võ học và luận võ), không dùng `seed`

    const ids = [0, 1, 2, 3].map((g) => guild(`Bang ${"abcd"[g]!.repeat(2)}`, NOON, ...([0, 1, 2].map((k) => add(`Người ${"abcd"[g]}${"xyz"[k]}`, g * 10 + k)) as [Player, Player, Player])));
    const day = vnDay(r.night.start), guess = [...ids].sort((a, b) => hash2(a, day, found[0]!) - hash2(b, day, found[0]!)).slice(0, 2).sort((a, b) => a - b);
    expect(r.night.targets).toEqual([]); // còn lâu mới công bố
    r.advance(r.night.start - 10 * MIN);
    expect(r.night.targets).toEqual(guess); // SAI. Biết trước cả ngày
  });
});

describe("mạo danh, gửi trùng", () => {
  it("C1 tên có ký tự vô hình: lập được phái nhìn giống hệt người khác, hoặc tên trống trơn", () => {
    add("An", 1);
    expect(typeof r.join("An", "thieu_lam", "k2", NOON, 2)).toBe("string"); // trùng tên thì chặn
    for (const [i, name] of ["An\uFE0F", "An\u034F", "An\u3164", "\u3164\u3164"].entries()) {
      expect(cleanName(name)).not.toBeNull(); // SAI. Đúng: null, vì đó là dấu chọn kiểu chữ, dấu nối vô hình, ô trống Hangul
      expect(typeof r.join(name, "thieu_lam", `gia-${i}`, NOON, 10 + i)).toBe("object"); // SAI
    }
  });

  it("C2 chỉ nhớ một phiên gần nhất: mở hai máy rồi rớt mạng, lệnh gửi lại của máy cũ được làm lần hai", () => {
    const p = add("An", 1);
    r.markDone(p.id, "maydienthoai", 5);
    expect(r.isRepeat(p.id, "maydienthoai", 5)).toBe(true);
    r.markDone(p.id, "maytinhban", 1);
    expect(r.isRepeat(p.id, "maydienthoai", 5)).toBe(false); // SAI. Đúng: true, nhớ vài phiên gần nhất của mỗi người
  });
});
const positionOf = (a: Army, t: number): Point => { const p = positionAt(a, t); return [p.x, p.z]; };
