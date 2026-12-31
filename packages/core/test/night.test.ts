import { describe, expect, it } from "vitest";
import {
  DAY_MS, NIGHT, advanceNight, answerRequest, bookOf, createGuild, disbandGuild, isNightTarget, leaveGuild, newGuilds, newNight, nextNightEvent, nextNightStart, nightArrive, nightBeaten,
  nightGentle, nightHome, nightLeave, nightPickup, requestJoin, vnWeekday, type GuildState, type NightEvent, type NightState, type Point,
} from "../src";

const at = (iso: string) => Date.parse(`${iso}+07:00`);
/** Thứ ba 05/01/2027 */
const NOON = at("2027-01-05T12:00:00"), OPEN = at("2027-01-05T21:00:00");
const clone = <T>(s: T): T => JSON.parse(JSON.stringify(s)) as T;
const P: Point = [100, 100];

/** Bang g gồm người g*10+1 .. g*10+size */
function guilds(sizes: number[]): GuildState {
  const s = newGuilds();
  sizes.forEach((size, i) => {
    const g = i + 1;
    createGuild(s, g * 10 + 1, `Bang ${"ABCDEFGH"[i]}`, `B${g}`, 0);
    const id = s.of[g * 10 + 1]!;
    for (let k = 2; k <= size; k++) { requestJoin(s, g * 10 + k, id, 0); answerRequest(s, g * 10 + 1, g * 10 + k, true, 0); }
  });
  return s;
}
const unit = (owner: number, slot = 0) => ({ army: owner * 8 + slot, owner });

/** Đêm đang diễn ra, có 2 bang mục tiêu. Người 97, 98, 99 không có bang, làm kẻ trộm */
function running(): { s: NightState; g: GuildState } {
  const g = guilds([3, 3, 3]), s = newNight(NOON, 1);
  expect(advanceNight(s, g, OPEN).map((e) => e.type)).toEqual(["cong_bo", "bat_dau"]);
  expect(s.targets).toHaveLength(2);
  return { s, g };
}

describe("lịch", () => {
  it("21:00 thứ ba, thứ năm, thứ bảy", () => {
    const got: number[] = [];
    for (let t = NOON; got.length < 6; t = got.at(-1)!) got.push(nextNightStart(t));
    expect(got.map(vnWeekday)).toEqual([2, 4, 6, 2, 4, 6]);
    expect(got[0]).toBe(OPEN);
    expect(got[3]! - got[0]!).toBe(7 * DAY_MS);
  });
  it("công bố trước 1 giờ, mở màn, kéo dài 30 phút", () => {
    const g = guilds([3, 3, 3]), s = newNight(NOON, 1);
    expect(nextNightEvent(s)).toBe(at("2027-01-05T20:00:00"));
    expect(advanceNight(s, g, nextNightEvent(s) - 1)).toEqual([]);
    const [a] = advanceNight(s, g, nextNightEvent(s));
    expect(a).toMatchObject({ type: "cong_bo", start: OPEN });
    expect(s.targets).toHaveLength(2);
    expect(nightArrive(s, unit(99), 11, OPEN - 1)).toBe("chua_mo_man");
    expect(advanceNight(s, g, OPEN)).toEqual([{ type: "bat_dau", at: OPEN, end: OPEN + NIGHT.lengthMs, targets: a!.type === "cong_bo" ? a.targets : [] }]);
    const [end] = advanceNight(s, g, OPEN + NIGHT.lengthMs);
    expect(end?.type).toBe("ket_thuc");
    expect(s).toMatchObject({ phase: "cho", start: at("2027-01-07T21:00:00"), books: [], targets: [], defenders: {} });
  });
});

describe("chọn mục tiêu", () => {
  it("luân phiên đều, bang nhỏ không bị chọn", () => {
    const g = guilds([3, 4, 5, 3, 6, 2]), s = newNight(NOON, 7), count: Record<number, number> = {};
    for (let i = 0; i < 10; i++) {
      const e = advanceNight(s, g, s.start).find((k) => k.type === "cong_bo") as Extract<NightEvent, { type: "cong_bo" }>;
      expect(new Set(e.targets).size).toBe(2);
      for (const id of e.targets) count[id] = (count[id] ?? 0) + 1;
      advanceNight(s, g, s.start + NIGHT.lengthMs);
    }
    expect(count).toEqual({ 1: 4, 2: 4, 3: 4, 4: 4, 5: 4 });
  });
  it("bang mới lập không bị chọn liền nhiều đêm để bù", () => {
    const s = newNight(NOON, 7), old = guilds([3, 3, 3]), more = guilds([3, 3, 3, 3]);
    advanceNight(s, old, NOON + 28 * DAY_MS);
    const hit = advanceNight(s, more, NOON + 42 * DAY_MS).flatMap((e) => (e.type === "cong_bo" ? [e.targets.includes(4)] : []));
    expect(hit).toHaveLength(6);
    expect(hit.filter(Boolean)).toHaveLength(3);
  });
  it("cùng hạt giống ra cùng kết quả, khác hạt giống thì khác", () => {
    const pick = (seed: number) => { const s = newNight(NOON, seed); advanceNight(s, guilds([3, 3, 3, 3, 3]), OPEN - 1); return s.targets.join(); };
    expect(pick(5)).toBe(pick(5));
    expect(new Set(Array.from({ length: 20 }, (_, i) => pick(i))).size).toBeGreaterThan(3);
  });
  it("chỉ có 2 bang thì chọn 1, để bang kia đi trộm. Không có bang nào thì nghỉ", () => {
    const s = newNight(NOON, 1);
    advanceNight(s, guilds([3, 3]), OPEN);
    expect(s.targets).toHaveLength(1);
    const t = newNight(NOON, 1);
    expect(advanceNight(t, guilds([2]), OPEN + DAY_MS)).toEqual([]);
    expect(t).toMatchObject({ phase: "cho", start: at("2027-01-07T21:00:00") });
  });
  it("bang mục tiêu tan trước giờ mở màn thì bỏ ra", () => {
    const g = guilds([3, 3, 3]), s = newNight(NOON, 1);
    advanceNight(s, g, OPEN - 1);
    const [a, b] = s.targets;
    disbandGuild(g, a! * 10 + 1);
    advanceNight(s, g, OPEN);
    expect(s.targets).toEqual([b]);
  });
});

describe("lấy sách", () => {
  const setup = () => {
    const { s, g } = running(), [a, b] = s.targets as [number, number];
    return { s, g, mine: a * 10 + 1, mate: a * 10 + 2, other: b * 10 + 1 };
  };
  it("chờ 20 giây rồi lấy, mang về nhà được điểm", () => {
    const { s, g, mine } = setup(), u = unit(99);
    expect(nightArrive(s, u, mine, OPEN)).toBeNull();
    expect(nextNightEvent(s)).toBe(OPEN + NIGHT.grabMs);
    expect(nightArrive(s, u, mine, OPEN + 5000)).toBeNull();
    expect(advanceNight(s, g, OPEN + NIGHT.grabMs - 1)).toEqual([]);
    expect(advanceNight(s, g, OPEN + NIGHT.grabMs)).toEqual([{ type: "lay_sach", at: OPEN + NIGHT.grabMs, army: u.army, owner: 99, book: mine }]);
    expect(bookOf(s, u.army)?.id).toBe(mine);
    expect(nightArrive(s, u, s.targets[1]! * 10 + 1, OPEN + 30_000)).toBe("dang_mang_sach");
    expect(nightArrive(s, unit(98), mine, OPEN + 30_000)).toBe("khong_co_sach");
    expect(nightHome(s, u.army)).toBe(mine);
    expect(nightHome(s, u.army)).toBeNull();
    expect(s.points).toEqual({ 99: NIGHT.points.home });
  });
  it("bỏ đi giữa chừng thì phải đếm lại, hai người cùng lấy thì ai tới trước được", () => {
    const { s, g, mine } = setup();
    nightArrive(s, unit(99), mine, OPEN);
    nightLeave(s, unit(99).army);
    nightArrive(s, unit(98), mine, OPEN + 1000);
    nightArrive(s, unit(97), mine, OPEN + 2000);
    expect(advanceNight(s, g, OPEN + 60_000)).toMatchObject([{ type: "lay_sach", owner: 98 }]);
    expect(s.grabs).toEqual([]);
  });
  it("người bang mục tiêu chỉ được phòng thủ, kể cả với bang mục tiêu kia và kể cả vừa rời bang", () => {
    const { s, g, mine, mate, other } = setup();
    expect(nightArrive(s, unit(mate), other, OPEN)).toBe("chi_phong_thu");
    leaveGuild(g, mate, OPEN);
    expect(nightArrive(s, unit(mate), other, OPEN)).toBe("chi_phong_thu");
    expect(isNightTarget(s, mate)).toBe(true);
    expect(nightArrive(s, unit(99), 555, OPEN)).toBe("khong_co_sach");
    nightArrive(s, unit(99), mine, OPEN);
    advanceNight(s, g, OPEN + 20_000);
    nightBeaten(s, unit(99), other, P, OPEN + 21_000);
    expect(nightPickup(s, unit(other), mine)).toBe("chi_phong_thu");
  });
  it("bị hạ thì rơi, người ngoài nhặt đi tiếp, người giữ nhặt thì về giá", () => {
    const { s, g, mine, mate } = setup();
    nightArrive(s, unit(99), mine, OPEN);
    advanceNight(s, g, OPEN + 20_000);
    expect(nightPickup(s, unit(98), mine)).toBe("khong_co_sach");
    expect(nightBeaten(s, unit(99), 98, P, OPEN + 30_000)).toBe(mine);
    expect(s.points).toEqual({});
    expect(nightPickup(s, unit(98), mine)).toBeNull();
    expect(bookOf(s, unit(98).army)?.owner).toBe(98);
    expect(nightBeaten(s, unit(98), mate, P, OPEN + 40_000)).toBe(mine);
    expect(nightPickup(s, unit(mate), mine)).toBeNull();
    expect(s.books.find((b) => b.id === mine)).toEqual({ id: mine, guild: s.targets[0], at: "gia", army: null, owner: null, fallen: null });
    expect(s.points).toEqual({ [mate]: NIGHT.points.beat + NIGHT.points.recover });
  });
  it("nhờ người lấy sách ra rồi nhặt về mãi thì chỉ có điểm lần đầu", () => {
    const { s, g, mine, mate } = setup();
    for (let i = 0; i < 10; i++) {
      const t = OPEN + i * 60_000;
      expect(nightArrive(s, unit(99), mine, t)).toBeNull();
      advanceNight(s, g, t + 20_000);
      expect(nightBeaten(s, unit(99), null, P, t + 30_000)).toBe(mine);
      expect(nightPickup(s, unit(mate), mine)).toBeNull();
    }
    expect(s.points).toEqual({ [mate]: NIGHT.points.recover });
  });
  it("đang mang sách thì không nhặt thêm", () => {
    const { s, g, mine, mate } = setup();
    nightArrive(s, unit(99), mine, OPEN);
    nightArrive(s, unit(98), mate, OPEN);
    advanceNight(s, g, OPEN + 20_000);
    nightBeaten(s, unit(98), 99, P, OPEN + 21_000);
    expect(nightPickup(s, unit(99), mate)).toBe("dang_mang_sach");
  });
  it("sách rơi 3 phút không ai nhặt thì tự về giá", () => {
    const { s, g, mine } = setup();
    nightArrive(s, unit(99), mine, OPEN);
    advanceNight(s, g, OPEN + 20_000);
    nightBeaten(s, unit(99), null, P, OPEN + 30_000);
    expect(advanceNight(s, g, OPEN + 30_000 + NIGHT.dropMs)).toEqual([{ type: "ve_gia", at: OPEN + 30_000 + NIGHT.dropMs, book: mine }]);
  });
  it("hạ cùng một kẻ trộm chỉ tính điểm 3 lần, hạ người không lấy sách thì không có điểm", () => {
    const { s, g, mine } = setup();
    nightBeaten(s, unit(99), mine, P, OPEN);
    expect(s.points).toEqual({});
    for (let i = 0; i < 5; i++) {
      nightArrive(s, unit(99), mine, OPEN + i * 1000);
      expect(nightBeaten(s, unit(99), mine, P, OPEN + i * 1000 + 500)).toBeNull();
    }
    advanceNight(s, g, OPEN + 60_000);
    expect(s.points).toEqual({ [mine]: NIGHT.beatPerThief * NIGHT.points.beat });
  });
  it("hết giờ: sách còn trên giá có điểm giữ, sách đang mang thì không ai được", () => {
    const { s, g, mine, mate } = setup();
    nightArrive(s, unit(99), mine, OPEN);
    nightArrive(s, unit(98), mate, OPEN);
    advanceNight(s, g, OPEN + 20_000);
    nightHome(s, unit(99).army);
    const e = advanceNight(s, g, OPEN + NIGHT.lengthMs).at(-1) as Extract<NightEvent, { type: "ket_thuc" }>;
    expect(e.result.targets).toEqual([{ guild: s.last!.targets[0]!.guild, total: 3, lost: 1 }, { guild: s.last!.targets[1]!.guild, total: 3, lost: 0 }]);
    expect(e.result.scores[0]).toEqual({ player: 99, points: 10, fame: 10 });
    expect(e.result.scores).toHaveLength(5);
    expect(e.result.scores.some((k) => k.player === mine || k.player === mate || k.player === 98)).toBe(false);
    expect(nightHome(s, unit(98).army)).toBeNull();
    expect(nightBeaten(s, unit(98), mine, P, OPEN)).toBeNull();
    expect(nightPickup(s, unit(98), mine)).toBe("chua_mo_man");
  });
  it("Danh Vọng có trần", () => {
    const { s, g } = setup();
    s.points[99] = 500;
    advanceNight(s, g, OPEN + NIGHT.lengthMs);
    expect(s.last!.scores[0]).toEqual({ player: 99, points: 500, fame: NIGHT.maxFame });
  });
  it("trận nào chỉ bị thương nhẹ", () => {
    const { s, g, mine, mate, other } = setup();
    expect(nightGentle(s, unit(99), unit(mine))).toBe(true);
    expect(nightGentle(s, unit(99), unit(98))).toBe(false);
    expect(nightGentle(s, unit(mine), unit(other))).toBe(false);
    nightArrive(s, unit(99), mate, OPEN);
    expect(nightGentle(s, unit(98), unit(99))).toBe(true);
    advanceNight(s, g, OPEN + NIGHT.lengthMs);
    expect(nightGentle(s, unit(99), unit(mine))).toBe(false);
  });
});

describe("tính bù", () => {
  function play(tick: number | null) {
    const g = guilds([3, 3, 3]);
    let s = newNight(NOON, 3), t = OPEN - 90 * 60_000;
    const log: NightEvent[] = [];
    const peek = newNight(NOON, 3);
    advanceNight(peek, g, OPEN);
    const [a, b] = peek.targets as [number, number], x = a * 10 + 1, y = b * 10 + 2;
    const steps: [number, () => void][] = [
      [10_500, () => nightArrive(s, unit(99), x, OPEN + 10_500)],
      [12_000, () => nightArrive(s, unit(98), y, OPEN + 12_000)],
      [95_000, () => nightBeaten(s, unit(99), x, P, OPEN + 95_000)],
      [100_000, () => nightHome(s, unit(98).army)],
      [400_000, () => nightArrive(s, unit(98), x, OPEN + 400_000)],
      [470_250, () => nightBeaten(s, unit(98), 97, P, OPEN + 470_250)],
      [480_000, () => nightPickup(s, unit(97), x)],
      [3 * 3_600_000, () => undefined],
    ];
    for (const [when, act] of steps) {
      if (tick) for (; t < OPEN + when; t += tick) { log.push(...advanceNight(s, g, t)); if (t % (tick * 61) === 0) s = clone(s); }
      s = clone(s);
      log.push(...advanceNight(s, g, OPEN + when));
      act();
    }
    return { s, log };
  }
  it("thức từng giây và ngủ rồi thức ra kết quả giống hệt", () => {
    const a = play(1000), b = play(null);
    expect(a.log).toEqual(b.log);
    expect(a.s).toEqual(b.s);
    expect(b.log.map((e) => e.type)).toEqual(["cong_bo", "bat_dau", "lay_sach", "lay_sach", "ve_gia", "lay_sach", "ket_thuc"]);
  });
  it("ngủ hai tuần thì vẫn đủ 6 đêm", () => {
    const g = guilds([3, 3, 3]), s = newNight(NOON, 3);
    expect(advanceNight(s, g, NOON + 14 * DAY_MS).filter((e) => e.type === "ket_thuc")).toHaveLength(6);
  });
});
