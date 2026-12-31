import { describe, expect, it } from "vitest";
import {
  DAY_MS, HOUR_MS, SCROLL, SCROLL_BOOKS, advanceScroll, carriesScroll, cellAt, createRng, holdsScroll, inWarHours, newScroll, nextScrollEvent, scrollArrive, scrollBeaten, scrollExposed,
  scrollHome, scrollLeave, scrollMods, scrollPoints, scrollSacked, scrollView, vnDay, vnTime, type Point, type ScrollEvent, type ScrollState, type ScrollUnit,
} from "../src";

const at = (iso: string) => Date.parse(`${iso}+07:00`);
const NOON = at("2027-01-05T12:00:00"), OPEN = at("2027-01-05T20:00:00"), CLOSE = at("2027-01-05T22:00:00");
const MIN = 60_000, FAR: Point = [30, 80];
const clone = <T>(s: T): T => JSON.parse(JSON.stringify(s)) as T;
const unit = (owner: number, side = owner): ScrollUnit => ({ army: owner * 8, owner, side });
const kinds = (l: ScrollEvent[]) => l.map((e) => e.type);

/** Sách vừa hiện ở trung tâm */
function lying(goal?: number): { s: ScrollState; t: number } {
  const s = newScroll(1, NOON, goal), t = s.when;
  expect(kinds(advanceScroll(s, t))).toEqual(["hien"]);
  return { s, t };
}
/** Người 1 đã nhặt, đang mang */
function carried(goal?: number) {
  const { s, t } = lying(goal);
  expect(scrollArrive(s, unit(1), s.place, t)).toBeNull();
  expect(kinds(advanceScroll(s, t + SCROLL.grabMs))).toEqual(["nhat"]);
  return { s, t: t + SCROLL.grabMs };
}
/** Người 1 đã cất vào Tàng Kinh Các */
function kept(goal: number = SCROLL.goal.trial) {
  const { s, t } = carried(goal);
  expect(scrollHome(s, 8, t + MIN)).toMatchObject({ type: "ve_nha", owner: 1 });
  return { s, t: t + MIN };
}

describe("lịch và chỗ xuất hiện", () => {
  it("biết trước giờ và chỗ, luôn ở vùng trung tâm, từ 20:00 tới 20:30", () => {
    const places = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const s = newScroll(seed, NOON), v = vnTime(s.when);
      expect([vnDay(s.when), v.hour, v.minute % 5, v.second]).toEqual([vnDay(NOON), 20, 0, 0]);
      expect(v.minute).toBeLessThanOrEqual(30);
      expect(cellAt(...s.place)).toBe(SCROLL.region);
      expect(scrollView(s)).toMatchObject({ phase: "cho", when: s.when, place: s.place });
      places.add(s.place.join());
    }
    expect(places.size).toBeGreaterThan(10);
  });
  it("mở thế giới giữa khung giờ thì hiện sau 5 phút, sát giờ đóng thì để tối mai", () => {
    expect(newScroll(1, OPEN + HOUR_MS).when).toBe(OPEN + HOUR_MS + SCROLL.noticeMs);
    expect(newScroll(1, CLOSE - 10 * MIN).when).toBeGreaterThanOrEqual(OPEN + DAY_MS);
  });
  it("không ai nhặt thì 22:00 biến mất, tối mai hiện lại chỗ khác", () => {
    const { s } = lying(), old = [...s.place];
    expect(advanceScroll(s, CLOSE)).toMatchObject([{ type: "ve_trung_tam", why: "het_gio", from: null }]);
    expect(s.phase).toBe("cho");
    expect(vnDay(s.when)).toBe(vnDay(NOON) + 1);
    expect(s.place).not.toEqual(old);
  });
});

describe("nhặt", () => {
  it("phải đứng yên đủ 60 giây, tới trước được trước", () => {
    const { s, t } = lying();
    expect(scrollArrive(s, unit(1), s.place, t + 1000)).toBeNull();
    expect(scrollArrive(s, unit(2), [s.place[0] + 2, s.place[1]], t + 1500)).toBeNull();
    expect(scrollView(s).grab).toEqual({ owner: 1, done: t + 1000 + SCROLL.grabMs });
    expect(advanceScroll(s, t + SCROLL.grabMs)).toEqual([]);
    expect(advanceScroll(s, t + 2 * SCROLL.grabMs)).toEqual([{ type: "nhat", at: t + 1000 + SCROLL.grabMs, unit: unit(1) }]);
    expect(carriesScroll(s, 8)).toBe(true);
    expect(holdsScroll(s, 1)).toBe(true);
    expect(s.grabs).toEqual([]);
  });
  it("rời chỗ hay đánh nhau thì đếm lại từ đầu, đứng thêm không được cộng dồn", () => {
    const { s, t } = lying();
    scrollArrive(s, unit(1), s.place, t);
    scrollArrive(s, unit(1), s.place, t + 30_000);
    expect(nextScrollEvent(s)).toBe(t + SCROLL.grabMs);
    scrollLeave(s, 8);
    expect(advanceScroll(s, t + 2 * MIN)).toEqual([]);
    scrollArrive(s, unit(1), s.place, t + 2 * MIN);
    expect(nextScrollEvent(s)).toBe(t + 2 * MIN + SCROLL.grabMs);
  });
  it("mọi lý do không nhặt được", () => {
    const s = newScroll(1, NOON);
    expect(scrollArrive(s, unit(1), s.place, NOON)).toBe("khong_co_sach");
    const b = lying();
    expect(scrollArrive(b.s, unit(1), FAR, b.t)).toBe("qua_xa");
    b.s.rest[1] = b.t + 1;
    expect(scrollArrive(b.s, unit(1), b.s.place, b.t)).toBe("dang_nghi");
  });
});

describe("đang mang", () => {
  it("cả thế giới biết đạo quân nào mang, không kèm chỗ nằm cũ", () => {
    const { s } = carried();
    expect(scrollView(s)).toMatchObject({ phase: "mang", army: 8, owner: 1, place: null, when: CLOSE });
    expect(JSON.stringify(scrollView(s))).not.toContain("seed");
  });
  it("thua thì bên thắng nhặt ngay", () => {
    const { s, t } = carried();
    expect(scrollBeaten(s, 999, unit(3), FAR, t)).toBeNull();
    expect(scrollBeaten(s, 8, unit(2), FAR, t + 5000)).toEqual({ type: "mat", at: t + 5000, from: 1, place: FAR, unit: unit(2) });
    expect(s).toMatchObject({ phase: "mang", army: 16, owner: 2, side: 2 });
  });
  it("thua sơn tặc thì rơi tại chỗ, ai tới đứng 15 giây thì nhặt được", () => {
    const { s, t } = carried();
    expect(scrollBeaten(s, 8, null, FAR, t)).toMatchObject({ type: "mat", unit: null });
    expect(scrollView(s)).toMatchObject({ phase: "dat", fallen: true, place: FAR, owner: null });
    expect(scrollArrive(s, unit(2), FAR, t + 1000)).toBeNull();
    expect(advanceScroll(s, t + MIN)).toMatchObject([{ type: "nhat", at: t + 1000 + SCROLL.fallenGrabMs, unit: { owner: 2 } }]);
  });
  it("rơi mà không ai nhặt thì 3 phút sau về trung tâm, 5 phút sau nữa hiện lại", () => {
    const { s, t } = carried();
    scrollBeaten(s, 8, null, FAR, t);
    const gone = t + SCROLL.fallenMs;
    expect(advanceScroll(s, gone)).toMatchObject([{ type: "ve_trung_tam", at: gone, why: "khong_ai_nhat", when: gone + SCROLL.noticeMs }]);
    expect(advanceScroll(s, gone + SCROLL.noticeMs)).toMatchObject([{ type: "hien" }]);
    expect(cellAt(...s.place)).toBe(SCROLL.region);
  });
  it("22:00 chưa về tới nhà thì sách về trung tâm", () => {
    const { s } = carried();
    expect(advanceScroll(s, CLOSE)).toMatchObject([{ type: "ve_trung_tam", why: "het_gio", from: 1 }]);
    expect(scrollHome(s, 8, CLOSE + 1000)).toBeNull();
    expect(s.points).toEqual({});
  });
});

describe("giữ sách", () => {
  it("1 điểm mỗi phút, không cần thức dậy mỗi phút", () => {
    const { s, t } = kept();
    expect([0, 59_999, MIN, 10 * MIN].map((d) => scrollPoints(s, 1, t + d))).toEqual([0, 0, 1, 10]);
    expect(scrollPoints(scrollView(s), 1, t + 10 * MIN)).toBe(10);
    expect(nextScrollEvent(s)).toBe(t + SCROLL.goal.trial * MIN);
  });
  it("trong khung giờ thì bị công được, ngoài khung thì không. Bị phá thì mất sách nhưng giữ điểm", () => {
    const { s, t } = kept(SCROLL.goal.real);
    expect([scrollExposed(s, 1, t), scrollExposed(s, 2, t), scrollExposed(s, 1, CLOSE)]).toEqual([true, false, false]);
    expect(scrollSacked(s, 2, unit(3), FAR, t)).toBeNull();
    expect(scrollSacked(s, 1, unit(2), FAR, t + 10 * MIN)).toMatchObject({ type: "mat", from: 1, unit: { owner: 2 } });
    expect(scrollPoints(s, 1, t + HOUR_MS)).toBe(10);
    expect(carriesScroll(s, 16)).toBe(true);
  });
  it("trận công thành kéo qua 22:00 thì sách vẫn ở lại", () => {
    const { s } = kept(SCROLL.goal.real);
    expect(kinds(advanceScroll(s, CLOSE + 5000))).toEqual(["tam_dung"]);
    expect(scrollSacked(s, 1, unit(2), FAR, CLOSE + 5000)).toBeNull();
    expect(s.phase).toBe("giu");
  });
  it("22:00 ngừng tính điểm, 20:00 hôm sau tính tiếp, đủ 2 giờ thì về trung tâm và phải nghỉ tới tối kế", () => {
    const { s, t } = kept(SCROLL.goal.real), first = CLOSE - t;
    advanceScroll(s, CLOSE + 8 * HOUR_MS);
    expect(s.points[1]).toBe(first);
    expect(scrollPoints(s, 1, CLOSE + 8 * HOUR_MS)).toBe(Math.floor(first / MIN));
    const full = OPEN + DAY_MS + SCROLL.maxKeepMs - first;
    expect(nextScrollEvent(s)).toBe(full);
    expect(advanceScroll(s, full)).toMatchObject([{ type: "ve_trung_tam", why: "du_gio", from: 1, when: full + SCROLL.noticeMs }]);
    expect(scrollPoints(s, 1, full)).toBe(120);
    advanceScroll(s, s.when);
    expect(scrollArrive(s, unit(1), s.place, s.when - 1)).toBe("dang_nghi");
    expect(scrollArrive(s, unit(2), s.place, full + SCROLL.noticeMs)).toBeNull();
  });
  it("người đang phải nghỉ thắng trận thì sách rơi xuống đất", () => {
    const { s, t } = carried();
    s.rest[2] = t + HOUR_MS;
    expect(scrollBeaten(s, 8, unit(2), FAR, t)).toMatchObject({ unit: null });
  });
  it("mất sách rồi giành lại vẫn tính chung vào 2 giờ", () => {
    const { s, t } = kept(SCROLL.goal.real);
    scrollSacked(s, 1, unit(2), FAR, t + 30 * MIN);
    scrollBeaten(s, 16, unit(1), FAR, t + 31 * MIN);
    scrollHome(s, 8, t + 32 * MIN);
    expect(scrollView(s).kept).toBe(30 * MIN);
  });
  it("đủ điểm thì học được võ công, tối mai có quyển kế tiếp và điểm về 0", () => {
    const { s, t } = kept();
    const done = t + 60 * MIN;
    expect(advanceScroll(s, done)).toEqual([{ type: "hoc_duoc", at: done, book: 0, side: 1, owner: 1 }]);
    expect(s).toMatchObject({ phase: "cho", book: 1, points: {}, learned: [{ book: 0, side: 1 }] });
    expect(vnDay(s.when)).toBe(vnDay(NOON) + 1);
    expect(scrollMods(s, 1).cong).toBe(SCROLL_BOOKS[0]!.mods.cong);
    expect(scrollMods({ learned: [...s.learned, ...s.learned] }, 1)).toEqual(scrollMods(s, 1)); // học lại quyển cũ thì không cộng dồn
    expect(scrollMods(s, 2).cong).toBe(0);
  });
  it("môn phái máy giữ đủ điểm thì không học được: mất điểm của mình, nhả sách ra ngay, và nghỉ tối đó", () => {
    const { s, t } = kept(), done = t + 60 * MIN;
    s.points[2] = 20 * MIN;
    expect(advanceScroll(s, done, (id) => id !== 1)).toMatchObject([{ type: "ve_trung_tam", at: done, why: "du_diem", from: 1, when: done + SCROLL.noticeMs }]);
    expect(s).toMatchObject({ phase: "cho", book: 0, learned: [], points: { 2: 20 * MIN } });
    expect(s.points[1]).toBeUndefined();
    advanceScroll(s, s.when);
    expect(scrollArrive(s, unit(1), s.place, s.when)).toBe("dang_nghi");
    expect(scrollArrive(s, unit(2), s.place, s.when)).toBeNull();
  });
  it("chơi theo bang: người trong bang góp chung, cần 480 điểm tức ít nhất 4 người giữ đủ", () => {
    const s = newScroll(5, NOON, SCROLL.goal.real);
    let day = 0;
    for (let owner = 1; !s.learned.length; owner++, day++) {
      if (s.phase === "cho") advanceScroll(s, s.when);
      let t = s.when - 2 * HOUR_MS; // s.when đang là 22:00
      t = Math.max(t, OPEN + day * DAY_MS + 30 * MIN);
      scrollArrive(s, unit(owner, 77), s.place, t);
      advanceScroll(s, t + MIN);
      scrollHome(s, owner * 8, t + 2 * MIN);
      while (s.phase === "giu") advanceScroll(s, nextScrollEvent(s));
      expect(day).toBeLessThan(20);
    }
    expect(s.learned[0]).toMatchObject({ side: 77 });
    expect(day).toBeGreaterThanOrEqual(4);
  });
});

it("tua ngẫu nhiên 12 ngày: chạy từng giây và ngủ rồi thức ra cùng kết quả, lưu rồi đọc lại giữa chừng", () => {
  for (let seed = 1; seed <= 4; seed++) {
    const rng = createRng(seed), inputs: { t: number; f: (s: ScrollState, t: number) => unknown }[] = [];
    for (let day = 0; day < 12; day++) for (let i = 0; i < 60; i++) {
      const t = OPEN + day * DAY_MS + Math.floor(rng() * 2.2 * HOUR_MS), u = unit(1 + Math.floor(rng() * 5)), v = unit(1 + Math.floor(rng() * 5)), k = rng();
      inputs.push({ t, f: (s, now) => {
        if (k < 0.45) return scrollArrive(s, u, s.place, now);
        if (k < 0.55) return scrollLeave(s, u.army);
        if (k < 0.7) return s.army !== null && scrollBeaten(s, s.army, k < 0.6 ? null : v, FAR, now);
        if (k < 0.75) return s.owner !== null && scrollSacked(s, s.owner, v, FAR, now);
        return s.army !== null && scrollHome(s, s.army, now);
      } });
    }
    inputs.sort((a, b) => a.t - b.t);
    const awake = newScroll(seed, NOON), log: ScrollEvent[] = [];
    let asleep = newScroll(seed, NOON), t = NOON;
    const log2: ScrollEvent[] = [];
    for (const { t: when, f } of inputs) {
      // Bản thức: trong khung giờ chạy từng 7 giây, ngoài khung thì từng phút
      for (; t < when; t += inWarHours(t) ? 7000 : MIN) log.push(...advanceScroll(awake, t));
      log.push(...advanceScroll(awake, when));
      f(awake, when);
      asleep = clone(asleep);
      log2.push(...advanceScroll(asleep, when));
      f(asleep, when);
      expect(nextScrollEvent(asleep)).toBeGreaterThan(when);
      expect(Object.values(asleep.points).every((p) => p > 0 && Number.isInteger(p))).toBe(true);
      expect(Object.values(asleep.kept).every((p) => p <= SCROLL.maxKeepMs)).toBe(true);
    }
    expect(clone(asleep)).toEqual(clone(awake));
    expect(log2).toEqual(log);
    expect(new Set(kinds(log)).size).toBeGreaterThan(3);
  }
});
