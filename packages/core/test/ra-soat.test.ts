/**
 * RÀ SOÁT BẢO MẬT. Bài nào còn chữ "SAI" là chứng minh một lỗi ĐANG CÓ: bài xanh nghĩa là khai thác được.
 * Sửa xong lỗi nào thì bài đó đỏ, khi ấy đổi các dòng có chữ "SAI" thành kết quả đúng ghi ngay bên cạnh. Bài không có chữ đó là lỗi đã sửa.
 * Chỉ dùng những hàm mà applyOrder gọi, tức đúng những gì một client tự viết gửi lên được.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BASE_ID, CAMP_ID, CONFIG, META_ROW, PEAK, REALM_ROWS, Realm, answerInvite, arenaView, banditReward, cancelUpgrade, cellAt, cleanName, countTroops, createGuild, createRng, hash2, leaveGuild, nightView, placeCamp,
  positionAt, resourcesAt, seasonTime, SEASON, troopsOf, upgrade, vnAt, vnDay, type Army, type Player, type Point, type SectId,
} from "../src";

const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN;
const DAY = 20_802, NOON = vnAt(DAY, 12), EVENING = vnAt(DAY, 20, 5);
const ARENA_ROW = 32, CHAT_ROW = 34, NIGHT_ROW = 36;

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
  it("A1 do thám một đạo quân, nó về nhà trước khi thám tử tới: báo mục tiêu đã đi mất, máy chủ ngủ dậy vẫn chạy", () => {
    const an = add("An", 1), binh = Array.from({ length: 6 }, (_, i) => add(`Bình ${"abcdef"[i]}`, 50 + i)).sort((p, q) => dist(q.base, an.base) - dist(p.base, an.base))[0]!;
    expect(r.march(binh.id, 0, near(binh.base, 6), NOON, squad(10))).toBeNull();
    expect(r.scout(an.id, { muc: binh.id * 8 }, NOON + 5 * SEC)).toBeNull();
    const { den } = r.scouts[0]!;
    expect(den - NOON).toBeGreaterThan(45 * SEC); // đủ lâu để máy chủ ghi đĩa rồi ngủ
    expect(r.recall(binh.id, 0, NOON + 6 * SEC)).toBeNull();
    r.advance(NOON + 30 * SEC);
    expect(r.armies.size).toBe(0); // về nhà rồi
    const disk = Array.from({ length: REALM_ROWS }, (_, i) => r.row(i)); // nhịp ghi đĩa 15 giây

    const lines = vi.spyOn(console, "error");
    r.advance(den);
    expect(r.scouts).toEqual([]);
    expect(r.reports.get(an.id)![0]).toMatchObject({ loai: "do_tham", chu: "Mục tiêu đã đi mất." });
    // World gọi advance ngay trong constructor. Bản trên đĩa còn thám tử đó, khởi động lúc nào cũng phải qua được
    for (const later of [0, HOUR, 24 * HOUR]) {
      const n = new Realm();
      disk.forEach((d, i) => { if (i !== META_ROW) n.load(i, d); });
      n.start(den + later, 1, 2);
      n.advance(den + later);
      expect(n.reports.get(an.id)!.some((b) => b.chu === "Mục tiêu đã đi mất.")).toBe(true);
    }
    expect(lines).not.toHaveBeenCalled();
    lines.mockRestore();
  });

  it("một sự kiện bị lỗi thì ghi lại rồi bỏ đúng việc đó, những việc khác vẫn chạy, không lặp mãi", () => {
    const an = add("An", 1), binh = add("Bình", 2), cuong = add("Cường", 3);
    type Inside = { happen(a: Army, e: unknown, t: number): void; scouted(s: unknown, t: number): void; fight(t: number): void; guildEvents(e: unknown): void; nightEvents(...e: unknown[]): void };
    const inside = r as unknown as Inside, lines = vi.spyOn(console, "error").mockImplementation(() => {});
    const real = inside.happen;
    guild("Hoa Khai", NOON, cuong); // có bang thì Đạo Kinh Đêm mới chạy
    // Quân của An tới nơi là lỗi, quân của Bình thì không
    vi.spyOn(inside, "happen").mockImplementation(function (this: Realm, a, e, t) { if (a.owner === an.id && a.state === "di") throw new Error("hỏng"); real.call(this, a, e, t); });
    for (const p of [an, binh]) expect(r.march(p.id, 0, near(p.base, 6), NOON, squad(10))).toBeNull();
    r.advance(NOON + 10 * MIN);
    expect(lines).toHaveBeenCalledTimes(1);
    expect(r.armyOf(binh.id, 0)!.state).toBe("dung");
    expect(r.armyOf(an.id, 0)).toBeUndefined(); // bị gọi về, đã tới nhà
    expect(an.eco.quan.quyen[0]).toBe(600);
    // Thám tử lỗi thì mất đúng thám tử đó
    vi.spyOn(inside, "scouted").mockImplementationOnce(() => { throw new Error("hỏng"); });
    for (const p of [an, binh]) expect(r.scout(p.id, { muc: BASE_ID + cuong.id }, NOON + 10 * MIN)).toBeNull();
    r.advance(NOON + 30 * MIN);
    expect(lines).toHaveBeenCalledTimes(2);
    expect(r.scouts).toEqual([]);
    expect([an, binh].filter((p) => r.reports.get(p.id)?.some((b) => b.loai === "do_tham")).length).toBe(1);
    // Nhịp trận đánh lỗi thì dẹp trận, ai về nhà nấy, không mất quân
    const camp = [...r.camps.values()].filter((c) => c.tu <= NOON).sort((x, y) => dist([x.x, x.z], binh.base) - dist([y.x, y.z], binh.base))[0]!;
    vi.spyOn(inside, "fight").mockImplementation(() => { throw new Error("hỏng"); });
    expect(r.march(binh.id, 0, { muc: camp.id }, NOON + 30 * MIN)).toBeNull();
    r.advance(NOON + 90 * MIN);
    expect(r.fighting).toBe(false);
    expect(binh.eco.quan.quyen[0]).toBe(600);
    // Đạo Kinh Đêm lỗi thì tối nay nghỉ, mai làm lại
    vi.spyOn(inside, "nightEvents").mockImplementationOnce(() => { throw new Error("hỏng"); });
    r.advance(NOON + 30 * HOUR);
    expect(r.nextEvent()).toBeGreaterThan(NOON + 30 * HOUR);
    expect(r.night.start).toBeGreaterThan(NOON + 24 * HOUR);
    // Việc của bang lỗi mà không có cách bỏ: vẫn không lặp mãi
    vi.spyOn(inside, "guildEvents").mockImplementation(() => { throw new Error("hỏng"); });
    r.advance(NOON + 20 * 24 * HOUR);
    expect(r.nextEvent()).toBeGreaterThan(NOON + 20 * 24 * HOUR);
    expect(lines.mock.calls.length).toBeLessThan(40);
    vi.restoreAllMocks();
  });

  it("A2 mồi đổi hướng liên tục thì vài giây kẻ đuổi mới tính lại đường một lần: 30 đạo đuổi mà lệnh vẫn nhẹ như không ai đuổi", () => {
    const v = add("Mồi", 3), foes = Array.from({ length: 10 }, (_, i) => add(`Đuổi ${"abcdefghij"[i]}`, i * 97 + 3));
    for (const p of [v, ...foes]) p.eco.cap.tong_dan = 8; // 3 đạo quân mỗi người
    expect(r.march(v.id, 0, [128, 40], NOON, squad(1))).toBeNull();
    const cost = (n: number) => { const t = performance.now(); expect(r.march(v.id, 0, n % 2 ? [128, 40] : [40, 200], NOON + 2000 + n * 200)).toBeNull(); return performance.now() - t; };
    const alone = Math.min(cost(0), cost(1), cost(2));
    for (const p of foes) for (const slot of [0, 1, 2]) expect(r.march(p.id, slot, { muc: v.id * 8 }, NOON + 3000, squad(1))).toBeNull();
    const chased = Math.min(cost(3), cost(4), cost(5));
    expect(chased / alone).toBeLessThan(20); // trước khi sửa: hơn 200 lần. Để rộng vì máy chạy thử có lúc bận
    // Vẫn đuổi kịp: hoãn chứ không bỏ, tới giờ là tính bù theo hướng mới nhất
    const target = r.armyOf(v.id, 0)!;
    expect(target.ne!.cho).toBe(true);
    const goal = target.path.at(-1)!, due = target.ne!.luc;
    r.advance(due);
    expect(target.ne).toMatchObject({ cho: false });
    expect(target.path.at(-1)).toEqual(goal);
    for (const p of foes) expect(r.armyOf(p.id, 0)?.t0 ?? due).toBe(due);
  }, 60_000);

  it("A2 hoãn tính đường đuổi mà máy chủ thức từng giây hay ngủ rồi nạp lại vẫn ra y hệt nhau", () => {
    const reload = (x: Realm, t: number) => { const n = new Realm(); for (let i = 0; i < REALM_ROWS; i++) if (i !== META_ROW) n.load(i, x.row(i)); n.start(t, 1, 2); return n; };
    let late = 0;
    for (const seed of [1, 2, 3, 4]) {
      world();
      const rng = createRng(seed), prey = add("Mồi", 3 + seed), foes = Array.from({ length: 6 }, (_, i) => add(`Đuổi ${"abcdef"[i]}`, i * 97 + seed));
      for (const p of [prey, ...foes]) p.eco.cap.tong_dan = 8;
      let slept = reload(r, NOON), t = NOON;
      const both = (f: (x: Realm) => unknown) => expect(f(slept)).toEqual(f(r));
      both((x) => x.march(prey.id, 0, [128, 128], t));
      both((x) => foes.map((p) => x.march(p.id, 0, { muc: prey.id * 8 }, t)));
      for (let k = 0; k < 60; k++) {
        const to = t + Math.round(200 + rng() * (k % 7 ? 2500 : 40_000)), goal: Point = [40 + rng() * 176, 40 + rng() * 176], foe = foes[Math.floor(rng() * 6)]!;
        for (; t < to; t = Math.min(to, t + SEC)) r.advance(t);
        both((x) => x.march(prey.id, 0, goal, t));
        if (k % 5 === 0) both((x) => x.march(foe.id, 0, { muc: prey.id * 8 }, t));
        if (r.armyOf(prey.id, 0)?.ne?.cho) late++;
        slept = reload(slept, t);
      }
      r.advance(t + 10 * MIN);
      slept.advance(t + 10 * MIN);
      for (let i = 0; i < REALM_ROWS; i++) expect(slept.row(i), `dòng ${i}`).toBe(r.row(i));
    }
    expect(late).toBeGreaterThan(20);
  }, 30_000);

  it("A3 46 tài khoản phụ, mỗi người một bang, nói 50 câu dài hết cỡ: dòng chat vẫn dưới 1 MB, bang nói ít không bị mất lời", () => {
    const text = (i: number) => "ế".repeat(196) + String(i).padStart(4, "0");
    const an = add("An", 900);
    expect(r.bang(NOON, (s) => createGuild(s, an.id, "Ít Lời", "IL", NOON))).toBeNull();
    for (let k = 0; k < 5; k++) expect(r.talk(an.id, "bang", `câu ${k}`, NOON + k * SEC)).toBeNull();
    for (let i = 0; i < 46; i++) {
      const p = add(`Phụ ${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`, i);
      expect(r.bang(NOON, (s) => createGuild(s, p.id, `Bang ${p.name}`, p.name.slice(-2), NOON))).toBeNull();
    }
    for (let k = 0; k < 50; k++) for (const p of r.players.values()) if (p !== an) expect(r.talk(p.id, "bang", text(k), NOON + MIN + k * 5 * SEC)).toBeNull();
    expect(bytes(r.row(CHAT_ROW))).toBeLessThan(1_000_000);
    expect(r.chat.guilds[r.guildId(an.id)!]!.length).toBe(5);
    expect(r.talk(an.id, "bang", "🐉".repeat(196), NOON + HOUR)).toBe("tin_qua_dai"); // 784 byte
    expect(r.talk(an.id, "bang", "\u3164\u115f", NOON + HOUR)).toBe("tin_trong");
  });

  it("server đủ 200 người, ai cũng đầy quân, đầy báo cáo: dòng nào cũng còn xa trần 2 MB", () => {
    const wide = "ế".repeat(12), inside = r as unknown as { report(id: number, b: unknown): void; armies: Map<number, Army> };
    for (let i = 0; i < CONFIG.world.maxPlayers; i++) add(`${wide}${String(i).padStart(3, "0")}`, i);
    expect(r.players.size).toBeGreaterThan(150);
    const foe = (k: number) => ({ id: 100_000 + k, ten: wide + "ếếếế", phai: "thieu_lam", cap: 10, n0: 6000, n: 5999 });
    const loot = { luong: 123456, go: 123456, sat: 123456, danhVong: 1234 };
    for (const p of r.players.values()) {
      for (let k = 0; k < 25; k++) inside.report(p.id, { luc: NOON, loai: "giao_tranh", o: [123.456, 123.456], thang: true, ta: { n0: 6000, con: 6000, nhe: 6000, nang: 6000, chet: 6000, giay: 6000 }, doi: Array.from({ length: 8 }, (_, i) => foe(i)), thuong: loot, mat: loot, chu: "ế".repeat(150) });
      for (const slot of [0, 1, 2]) {
        const a = { id: p.id * 8 + slot, owner: p.id, slot, state: "dung", path: Array.from({ length: 60 }, (_, i): Point => [i + 0.1234, i + 0.5678]), t0: NOON, speed: 0.512345678, phan: [{ owner: p.id, sect: p.sect, slot, he: "quyen", quan: [2000, 2000, 2000], tuong: [null, null], mods: { cong: 0.123456789, thu: 0.123456789, mau: 0.123456789, toc: 0.123456789, giam: 0.123456789, noiLuc: 0.123456789, tuyetKy: 0.123456789 }, tauHoa: 0.1 }], muc: null, f: null, so: { tu: NOON, loai: "cong", doi: Array.from({ length: 8 }, (_, i) => foe(i)) }, tiep: null, cham: 0, mien: 0, thua: false };
        inside.armies.set(a.id, a as unknown as Army);
      }
      for (let k = 0; k < 4; k++) r.markDone(p.id, "x".repeat(28) + k, 1_000_000);
    }
    const sizes = Array.from({ length: REALM_ROWS }, (_, i) => bytes(r.row(i)));
    expect(Math.max(...sizes)).toBeLessThan(1_500_000);
  });
});

describe("nhân lợi ích, lách luật", () => {
  it("B1 bẫy đặt là nổ ngay và đặt lại vô hạn: 600 người đi ngang chỉ còn 12, kể cả quân người mới đang được bảo hộ", () => {
    const duong = add("Đường", 1, "duong_mon"), moi = add("Người Mới", 2);
    moi.moi = NOON + 24 * HOUR;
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
    expect(left).toBeLessThan(600 * 0.15); // SAI. Đúng: SPEC 3.4 tối đa 3 bẫy, tức còn khoảng 0,96^3 = 88%
  });

  it("B2 rời bang rồi vào lại thì xóa được dấu 'đã giúp': hai tài khoản xây xong tòa nhà hàng chục giờ trong vài giây", () => {
    const main = add("Chính", 1), alt = add("Phụ", 2);
    guild("Hoa Khai", NOON, alt, main);
    main.eco.cap = { ...main.eco.cap, tong_dan: 9, luyen_vo: 9, tang_kinh: 9, nong_trang: 9 };
    main.eco.kho = { luong: 1e6, go: 1e6, sat: 1e6 };
    expect(r.manage(main.id, NOON, (e) => upgrade(e, "tong_dan", NOON))).toBeNull();
    const job = main.eco.xay[0]!, full = job.t1 - job.t0;
    expect(full).toBeGreaterThan(30 * HOUR);
    const id = r.guildId(alt.id)!;
    let t = NOON, orders = 0;
    while (main.eco.cap.tong_dan === 9 && orders < 2000) {
      expect(r.askHelp(main.id, "tong_dan", t)).toBeNull();
      expect(r.help(alt.id, null, t)).toBeNull();
      r.bang(t, (s) => leaveGuild(s, main.id, t));
      r.invite(alt.id, main.name, t);
      r.bang(t, (s) => answerInvite(s, main.id, id, true, t));
      orders += 5; // 3 lệnh của Chính, 2 lệnh của Phụ
      t += 600;
    }
    expect(main.eco.cap.tong_dan).toBe(10); // SAI. Đúng: SPEC 3.11 tối đa 10 lượt, mỗi người một lượt cho một việc
    expect(t - NOON).toBeLessThan(5 * MIN); // SAI. Việc 35 giờ xong trong 4 phút
  });

  it("B3 chia quân làm ba đạo cùng đánh một trại: việc Kỳ Nhân, điểm mùa và lượt rơi mảnh võ học đều nhân ba", () => {
    world({ mua: { tuan: 1 } });
    const p = add("An", 1, "thieu_lam", 2000), camp = [...r.camps.values()].find((c) => c.cap === 1)!;
    p.eco.cap.tong_dan = 8;
    p.eco.viec.dang = { loai: "dep_trai", cap: 1, can: 3 };
    const before = r.season!.nguoi[p.id]!.diem;
    // Một đạo đánh thật, hai đạo mỗi đạo một người
    for (const [slot, men] of [[1, 1], [2, 1], [0, 1500]] as const) { expect(r.march(p.id, slot, { muc: camp.id }, NOON, squad(men))).toBeNull(); rush(r.armyOf(p.id, slot)!, slot ? NOON + SEC - 1 : NOON + SEC - 2); }
    r.advance(NOON + 2 * MIN);
    expect(r.camps.get(camp.id)!.lan).toBe(1); // chỉ dẹp đúng một trại
    expect(p.eco.viec.tienDo).toBeGreaterThan(1); // SAI. Đúng: 1
    expect(r.season!.nguoi[p.id]!.diem - before).toBeGreaterThan(1); // SAI. Đúng: 1 (cấp 1 x 1 điểm)
    expect(p.trai[1]).toBeGreaterThan(1); // và lượt trong ngày cũng bị đếm dư
  });

  it("B4 chủ xướng hội quân đổi hướng cả đạo: bắt quân người khác đi đánh nhà người ta mà chủ quân vẫn được bảo hộ, và giữ quân không trả", () => {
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
    expect(r.march(lead.id, 0, { muc: BASE_ID + victim.id }, t)).toBeNull(); // SAI. Đúng: đạo hội quân chỉ được đi tiếp tới mục tiêu đã rủ, hoặc về
    rush(a, t);
    r.advance(t + 5 * MIN);
    expect(r.reports.get(newbie.id)!.some((b) => b.loai === "cong" && b.thang)).toBe(true); // quân của Mới đã phá nhà Nạn Nhân
    expect(newbie.moi).toBeGreaterThan(t); // SAI. Đúng: đã đi đánh người thì hết bảo hộ
  });

  it("B5 người góp quân không có cách nào gọi quân về: chủ xướng cho đạo hội quân đứng giữa đồng thì quân, hiệp khách và lượt đạo của họ bị giữ mãi", () => {
    const lead = add("Chủ", 1), b = add("Bạn", 2);
    b.eco.hiepKhach = [{ id: "thach_tam", cap: 5, kinhNghiem: 0 }];
    guild("Hoa Khai", NOON, lead, b);
    expect(r.gather(lead.id, 0, [...r.camps.values()][0]!.id, 3, NOON)).toBeNull();
    expect(r.joinRally(b.id, 0, r.rallies.list[0]!.id, NOON)).toBeNull();
    const t = NOON + 3 * MIN + SEC;
    expect(r.march(lead.id, 0, near(lead.base, 8), t)).toBeNull(); // SAI như trên
    const days = t + 3 * 24 * HOUR;
    r.advance(days);
    expect(r.recall(b.id, 0, days)).toBe("khong_co_quan"); // SAI. Đúng: tách phần của mình ra và đi về
    expect(r.quitRally(b.id, 1, days)).toBe("khong_co_hoi_quan");
    r.bang(days, (s) => leaveGuild(s, b.id, days)); // rời bang cũng không ăn thua
    r.advance(days + HOUR);
    expect(countTroops(b.eco.quan)).toBe(0);
    expect(r.march(b.id, 0, near(b.base, 8), days + HOUR, squad(1))).toBe("dao_quan_ban");
  });

  it("B6 quá 20 trại mỗi ngày thưởng chỉ còn 30%, nhưng đi hội quân do tài khoản phụ xướng thì vẫn nhận đủ", () => {
    const alt = add("Phụ", 1, "thieu_lam", 1), main = add("Chính", 2, "thieu_lam", 600), camp = [...r.camps.values()].find((c) => c.cap === 1)!;
    guild("Hoa Khai", NOON, alt, main);
    main.trai = [DAY, 100]; // hôm nay đã dẹp 100 trại
    expect(r.gather(alt.id, 0, camp.id, 3, NOON)).toBeNull();
    expect(r.joinRally(main.id, 0, r.rallies.list[0]!.id, NOON)).toBeNull();
    r.advance(NOON + 3 * MIN);
    rush(r.armyOf(alt.id, 0)!, NOON + 3 * MIN);
    r.advance(NOON + 6 * MIN);
    const got = r.reports.get(main.id)![0]!.thuong!.luong, full = banditReward(1).luong;
    expect(got).toBeGreaterThan(full * 0.95); // SAI. Đúng: khoảng full x CONFIG.camp.afterThat = 30%
  });

  it("B7 góp một người vào trận dẹp trại cấp 10 của người khác: hưởng trọn điểm mùa, việc Kỳ Nhân và lượt rơi mảnh như người đánh thật", () => {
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
    expect(points).toEqual(alts.map(() => 10)); // SAI. Đúng: gần 0, hoặc chia theo phần quân như thưởng
    expect(pieces).toBeGreaterThan(3); // SAI. Mảnh võ học Thượng thừa cho người góp 1 quân
  });

  it("B8 tự dàn trận thua để cày điểm mùa: đạo một người không bao giờ mất ai, quá 20 lần mỗi ngày vẫn được 2 điểm mỗi lần, không có trần", () => {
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
    expect(gained).toBeGreaterThan(400); // SAI. Đúng: 0. Để so: giữ một danh sơn trọn ngày được 240 điểm cho cả bang
  });

  it("B9 tự dựng người bị truy nã rồi tự lĩnh thưởng: phá ba nhà trống của tài khoản phụ, khác bang là được", () => {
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
    expect(r.season!.truyNa.map((b) => b.nguoi)).toEqual([raider.id]); // SAI. Đúng: nhà trống không quân, không mất gì thì không tính là một lần cướp
    const fame = main.eco.danhVong;
    expect(r.march(raider.id, 0, near(raider.base, 6), t, one)).toBeNull();
    expect(r.march(main.id, 0, { muc: raider.id * 8 }, t)).toBeNull();
    rush(r.armyOf(main.id, 0)!, t); r.armyOf(main.id, 0)!.path = [positionOf(r.armyOf(raider.id, 0)!, t)];
    r.advance(t + 5 * SEC);
    expect(main.eco.danhVong - fame).toBe(SEASON.bounty.base); // SAI. 60 Danh Vọng cho trận với đúng một người lính
  });

  it("B10 nhờ tài khoản phụ 'phá nhà' bằng một người lúc 20:00: khỏi mất gì mà được bảo hộ 8 giờ, trùm hết khung giờ tranh đoạt", () => {
    const main = add("Chính", 1), alt = add("Phụ", 2), t = vnAt(DAY, 20);
    // Quân đem gửi ngoài đồng, tài nguyên gửi vào hàng chờ xây (hoàn đủ khi hủy)
    main.eco.cap = { ...main.eco.cap, tong_dan: 8, luyen_vo: 8, tang_kinh: 7, nong_trang: 7, lam_truong: 7, mo_sat: 7, y_quan: 7, tuu_quan: 7 };
    main.eco.kho = { luong: 60_000, go: 60_000, sat: 36_000 };
    for (const ct of ["lam_truong", "mo_sat", "tuu_quan", "y_quan"] as const) expect(r.manage(main.id, t - MIN, (e) => upgrade(e, ct, t - MIN))).toBeNull();
    const kept = main.eco.cho.length;
    expect(kept).toBe(2);
    expect(r.march(main.id, 0, near(main.base, 10), t - 10 * SEC, squad(600))).toBeNull();
    const before = resourcesAt(main.eco, t).luong;
    expect(r.march(alt.id, 0, { muc: BASE_ID + main.id }, t, one)).toBeNull();
    rush(r.armyOf(alt.id, 0)!, t);
    r.advance(t + SEC);
    expect(main.bao).toBeGreaterThan(vnAt(DAY, 22)); // SAI. Đúng: khiên chỉ tặng khi mất thật, ví dụ có quân thủ bị hạ hoặc mất tài nguyên đáng kể
    const lost = before - resourcesAt(main.eco, t + SEC).luong;
    for (const ct of ["tuu_quan", "y_quan"] as const) expect(r.manage(main.id, t + 2 * SEC, (e) => cancelUpgrade(e, ct, t + 2 * SEC))).toBeNull();
    // Phần gửi trong hàng chờ quay lại đủ, và chưa ai từng thấy nó khi do thám hay khi cướp
    expect(resourcesAt(main.eco, t + 2 * SEC).luong - (before - lost)).toBeGreaterThan(7000);
    expect(alt.eco.quan.quyen[0]).toBeGreaterThanOrEqual(599);
  });

  it("B11 miễn đánh vĩnh viễn: cứ chạm một người lính của tài khoản phụ rồi rút, 15 giây lại một lần, không ai chặn được đạo quân nữa", () => {
    const main = add("Chính", 1), alt = add("Phụ", 2), hunter = add("Thợ Săn", 3, "thieu_lam", 600), at = near(main.base, 10);
    expect(r.march(main.id, 0, at, NOON, squad(300))).toBeNull();
    expect(r.march(alt.id, 0, at, NOON, one)).toBeNull();
    expect(r.march(hunter.id, 0, at, NOON)).toBeNull();
    for (const p of [main, alt, hunter]) rush(r.armyOf(p.id, 0)!, NOON);
    let t = NOON + SEC, tries = 0, caught = 0;
    r.advance(t);
    for (let k = 0; k < 40; k++) { // 40 lần x 14 giây, hơn 9 phút
      // Hai lệnh sát nhau: chạm vào Phụ rồi rút ra ngay tại chỗ
      expect(r.march(main.id, 0, { muc: alt.id * 8 }, t)).toBeNull();
      r.advance(t + 1);
      expect(r.armyOf(main.id, 0)!.f).not.toBeNull();
      const p = r.armyOf(main.id, 0)!.path[0]!;
      expect(r.march(main.id, 0, [p[0] + (k % 2 ? 1.1 : -1.1), p[1]], t + 2)).toBeNull();
      expect(r.armyOf(main.id, 0)!.mien).toBeGreaterThan(t + 14 * SEC);
      for (let s = 3; s < 14; s += 2) { // Thợ Săn đánh liên tục
        if (r.march(hunter.id, 0, { muc: main.id * 8 }, t + s * SEC) === null) tries++;
        r.advance(t + s * SEC + SEC);
        if (r.armyOf(main.id, 0)?.f) caught++;
      }
      t += 14 * SEC;
    }
    expect(tries).toBeGreaterThan(200);
    expect(caught).toBe(0); // SAI. Đúng: mỗi quãng chỉ được miễn một lần, hết 15 giây là đánh được
  });

  it("B12 đánh thuê ngôi Minh Chủ: người đầu bảng xin vào bang đang giữ đỉnh một giây trước giờ khép là lên ngôi, không cần giữ núi phút nào", () => {
    world({ mua: { tuan: 4 } });
    const boss = add("Giữ Núi", 1), star = add("Đầu Bảng", 2), s = r.season!, id = guild("Hoa Khai", NOON, boss), close = seasonTime(s, SEASON.finalClose);
    s.nguoi[boss.id]!.diem = 900; s.nguoi[star.id]!.diem = 2000; // khác phe thì vào bang bị trừ 20%, vẫn thừa
    Object.assign(r.sites[PEAK]!, { guild: id, since: NOON });
    r.peak(boss.id, NOON);
    r.advance(close - 2 * SEC);
    expect(r.invite(boss.id, star.name, close - 2 * SEC)).toBeNull();
    expect(r.bang(close - SEC, (g) => answerInvite(g, star.id, id, true, close - SEC))).toBeNull();
    r.advance(close + 1);
    expect(s.minhChu).toBe(star.id); // SAI (nên xét lại). Đúng: chỉ chọn trong những người đã ở bang từ lúc mở luận kiếm
  });
});

describe("đoán trước", () => {
  it("B13 dò ra hạt giống từ chỗ mọc trại cũng không biết trước bang nào bị chọn làm mục tiêu Đạo Kinh Đêm, đội nào ở chiến trường", () => {
    world({}, NOON);
    // Kẻ dò chỉ dùng thứ ai cũng thấy: vị trí trại trên bản đồ. Ở đây dò 5.000 số cho nhanh, thật ra 2^32 số cũng chỉ là vài phút tính trên máy mình
    const seen = [0, 1, 2].map((k) => r.camps.get(CAMP_ID + k)!);
    const fits = (seed: number) => { const put: Point[] = []; return seen.every((c, k) => { const g = placeCamp(k, 0, NOON, put, seed); put.push([g.x, g.z]); return g.x === c.x && g.z === c.z; }); };
    const found = Array.from({ length: 5000 }, (_, i) => i).filter(fits);
    expect(found).toEqual([42]); // chỗ mọc trại thì ai cũng thấy, nên hạt giống này coi như công khai
    const secret = 987_654_321, fresh = new Realm({ mua: { tuan: 3 } });
    fresh.start(NOON, 42, secret);
    expect([fresh.night.seed, fresh.arena.hat]).toEqual([secret, secret]);
    // Bản lưu cũ còn dùng hạt giống công khai thì đổi ngay lúc mở
    const old = new Realm({ mua: { tuan: 3 } });
    for (let i = 0; i < REALM_ROWS; i++) if (i !== META_ROW) old.load(i, i === NIGHT_ROW ? JSON.stringify({ ...fresh.night, seed: 42 }) : i === ARENA_ROW ? JSON.stringify({ san: { ...fresh.arena, hat: 42 } }) : fresh.row(i));
    old.start(NOON, 7, 8);
    expect([old.night.seed, old.arena.hat]).toEqual([secret, secret]);
    r = fresh;

    const ids = [0, 1, 2, 3].map((g) => guild(`Bang ${"abcd"[g]!.repeat(2)}`, NOON, ...([0, 1, 2].map((k) => add(`Người ${"abcd"[g]}${"xyz"[k]}`, g * 10 + k)) as [Player, Player, Player])));
    const day = vnDay(r.night.start), guess = [...ids].sort((a, b) => hash2(a, day, found[0]!) - hash2(b, day, found[0]!)).slice(0, 2).sort((a, b) => a - b);
    expect(r.night.targets).toEqual([]); // còn lâu mới công bố
    r.advance(r.night.start - 10 * MIN);
    const chosen = [...ids].sort((a, b) => hash2(a, day, secret) - hash2(b, day, secret)).slice(0, 2).sort((a, b) => a - b);
    expect(r.night.targets).toEqual(chosen);
    expect(chosen).not.toEqual(guess);
    // Hạt giống này không có trong bất cứ thứ gì gửi cho người chơi
    expect(JSON.stringify([nightView(r.night), arenaView(r.arena, null)])).not.toContain(String(secret));
  });
});

describe("mạo danh, gửi trùng", () => {
  it("C1 tên có ký tự vô hình hay chữ kiểu cách để giả người khác đều bị chặn, tên tiếng Việt vẫn nguyên dấu", () => {
    add("An", 1);
    expect(typeof r.join("An", "thieu_lam", "k2", NOON, 2)).toBe("string"); // trùng tên thì chặn
    for (const [i, name] of ["An\uFE0F", "An\u034F", "An\u3164", "\u3164\u3164", "A\u200Dn", "\uFEFFAn", "An\u{E0100}", "A\u0301\u0302\u0303\u0304n", "\u0301An"].entries()) {
      expect(cleanName(name)).toBeNull();
      expect(r.join(name, "thieu_lam", `gia-${i}`, NOON, 10 + i)).toBe("ten_khong_hop_le");
    }
    for (const name of ["Ａｎ", "𝐀𝐧", "ⓐn"]) expect(r.join(name, "thieu_lam", `gia-${name}`, NOON, 30)).toBe("trung_ten");
    for (const name of ["Nguyễn Tường Ưng", "Đặng Quỳnh Ỷ", "Lâm Phong Ẵm Ọe"]) for (const form of ["NFC", "NFD"] as const) {
      expect(cleanName(name.normalize(form))).toBe(name.normalize("NFC"));
    }
    expect(r.bang(NOON, (s) => createGuild(s, 1, "Hoa\u3164Khai", "HK", NOON))).toBe("ten_khong_hop_le");
    expect(r.bang(NOON, (s) => createGuild(s, 1, "Hoa Khai", "H\u3164", NOON))).toBe("ten_tat_khong_hop_le");
  });

  it("C2 nhớ vài phiên gần nhất: mở hai máy rồi rớt mạng, lệnh gửi lại của máy nào cũng không bị làm lần hai", () => {
    const p = add("An", 1);
    r.markDone(p.id, "maydienthoai", 5);
    expect(r.isRepeat(p.id, "maydienthoai", 5)).toBe(true);
    r.markDone(p.id, "maytinhban", 1);
    expect(r.isRepeat(p.id, "maydienthoai", 5)).toBe(true);
    expect(r.isRepeat(p.id, "maydienthoai", 6)).toBe(false);
    const again = new Realm();
    for (let i = 0; i < REALM_ROWS; i++) if (i !== META_ROW) again.load(i, r.row(i));
    expect([again.isRepeat(p.id, "maydienthoai", 5), again.isRepeat(p.id, "maytinhban", 1), again.isRepeat(p.id, "maytinhban", 2)]).toEqual([true, true, false]);
    for (const s of ["thu3", "thu4", "thu5"]) r.markDone(p.id, s, 1);
    expect(r.isRepeat(p.id, "maydienthoai", 5)).toBe(false); // chỉ nhớ 4 phiên
  });
});
const bytes = (text: string) => new TextEncoder().encode(text).length;
const positionOf = (a: Army, t: number): Point => { const p = positionAt(a, t); return [p.x, p.z]; };
