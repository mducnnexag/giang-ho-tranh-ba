import { describe, expect, it } from "vitest";
import { CONFIG, MAP, REALM_ROWS, Realm, armyInArea, arrivalTime, cellAt, cleanName, createRng, positionAt, type Area, type Army, type Player, type Point, type SectId } from "../src";

const add = (r: Realm, name: string, sect: SectId = "thieu_lam", seed = 1) => r.join(name, sect, `khoa-${name}`, 0, seed) as Player;
const reload = (r: Realm) => {
  const copy = new Realm();
  for (let i = 0; i < REALM_ROWS; i++) copy.load(i, r.row(i));
  return copy;
};
const dump = (r: Realm) => Array.from({ length: REALM_ROWS }, (_, i) => JSON.parse(r.row(i)));
/** Một điểm đất trống cùng vùng, cách tổng đàn chừng d ô */
function nearBase(p: Player, d: number): Point {
  for (let a = 0; a < 32; a++) {
    const q: Point = [p.base[0] + Math.cos(a) * d, p.base[1] + Math.sin(a) * d];
    if (cellAt(...q) === cellAt(...p.base)) return q;
  }
  throw new Error("không có chỗ");
}

describe("tên", () => {
  it.each([["Trương Tam", "Trương Tam"], ["  Lý   Tứ ", "Lý Tứ"], ["Nguyễn".normalize("NFD"), "Nguyễn"], ["A1", "A1"]])("nhận %s", (raw, want) => expect(cleanName(raw)).toBe(want));
  it.each(["", "a", "a".repeat(17), "<b>x</b>", "ab\u202Ecd", "12345", "a\nb<", "tên_lạ", "👍👍👍"])("từ chối %j", (raw) => expect(cleanName(raw)).toBeNull());
});

describe("lập phái", () => {
  it("không trùng tên, không phân biệt hoa thường", () => {
    const r = new Realm();
    add(r, "Lệ Hồng");
    expect(r.join("lệ hồng", "con_lon", "k2", 0, 2)).toBe("trung_ten");
    expect(r.join("x", "con_lon", "k2", 0, 2)).toBe("ten_khong_hop_le");
    expect(r.players.size).toBe(1);
  });
  it("gửi lại cùng một mã thì không tạo người thứ hai", () => {
    const r = new Realm();
    expect(add(r, "An")).toBe(add(r, "An"));
    expect(r.players.size).toBe(1);
  });
});

describe("hành quân", () => {
  it("đi, tới nơi, rồi về nhà đúng giờ", () => {
    const r = new Realm(), p = add(r, "An");
    expect(r.march(p.id, 0, nearBase(p, 10), 1000)).toBeNull();
    const a = r.armyOf(p.id, 0)!, at = arrivalTime(a);
    expect(at - 1000).toBeCloseTo(20_000, -2);
    expect(r.nextEvent()).toBe(at);
    r.advance(at - 1);
    expect(r.armyOf(p.id, 0)!.state).toBe("di");
    r.advance(at);
    expect(r.armyOf(p.id, 0)).toMatchObject({ state: "dung", t0: at });
    expect(r.nextEvent()).toBeNull();
    r.recall(p.id, 0, at + 5000);
    r.advance(at + 5000 + 20_100);
    expect(r.armyOf(p.id, 0)).toBeUndefined();
    expect(r.recall(p.id, 0, at + 60_000)).toBe("khong_co_quan");
  });

  it("đổi hướng giữa đường thì đi tiếp từ chỗ đang đứng, không nhảy", () => {
    const r = new Realm(), p = add(r, "An");
    r.march(p.id, 0, [128, 128], 0);
    for (const t of [30_000, 47_000, 90_000]) {
      const before = positionAt(r.armyOf(p.id, 0)!, t);
      r.march(p.id, 0, nearBase(p, 10 + t / 9000), t);
      const after = positionAt(r.armyOf(p.id, 0)!, t);
      expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.03);
      r.march(p.id, 0, [128, 128], t);
    }
    expect(r.armies.size).toBe(1);
  });

  it("tới tổng đàn người khác thì dừng ở mép, tới nhà mình thì là về", () => {
    const r = new Realm(), a = add(r, "An", "con_lon", 1), b = add(r, "Bình", "duong_mon", 2);
    r.march(a.id, 0, [b.base[0] + 1, b.base[1]], 0);
    r.advance(1e9);
    const s = positionAt(r.armyOf(a.id, 0)!, 1e9);
    expect(Math.hypot(s.x - b.base[0], s.z - b.base[1])).toBeGreaterThan(CONFIG.base.stop - 1.1);
    r.march(a.id, 0, a.base, 1e9);
    expect(r.armyOf(a.id, 0)!.state).toBe("ve");
  });

  it("từ chối chỗ không tới được và chỗ đang đứng", () => {
    const r = new Realm(), p = add(r, "An");
    expect(r.march(p.id, 0, [1, 1], 0)).toBe("khong_toi_duoc");
    expect(r.march(p.id, 0, [-50, 9999], 0)).toBe("khong_toi_duoc");
    const t = nearBase(p, 8);
    r.march(p.id, 0, t, 0);
    expect(r.march(p.id, 0, t, 1e6)).toBe("da_o_do");
  });
});

it("ngủ bao lâu, thức lúc nào cũng ra kết quả giống hệt", () => {
  const rng = createRng(11);
  const awake = new Realm();
  let sleepy = new Realm();
  const both = (f: (r: Realm) => unknown) => expect(f(sleepy)).toEqual(f(awake));
  const sects: SectId[] = ["thieu_lam", "duong_mon", "con_lon"];
  for (let i = 1; i <= 24; i++) both((r) => add(r, `Người ${i}`, sects[i % 3], i));
  let now = 1_000_000;
  for (let step = 0; step < 150; step++) {
    const until = now + Math.floor(rng() * 90_000);
    // Bản thức: chạy từng giây. Bản ngủ: chỉ dậy khi có lệnh, và mỗi lần dậy đều đọc lại từ ổ đĩa
    for (; now < until; now += 1000) awake.advance(now);
    now = until;
    sleepy = reload(sleepy);
    const id = 1 + Math.floor(rng() * 24), target: Point = [rng() * MAP.size, rng() * MAP.size];
    if (rng() < 0.3) both((r) => r.recall(id, 0, now)); else both((r) => r.march(id, 0, target, now));
    both(dump);
  }
});

it("lệnh gửi lại sau khi mất mạng không làm lần hai, kể cả khi máy chủ vừa khởi động lại", () => {
  const r = new Realm(), p = add(r, "An");
  expect(r.isRepeat(p.id, "phien-a", 5)).toBe(false);
  r.markDone(p.id, "phien-a", 5);
  const copy = reload(r);
  expect(copy.isRepeat(p.id, "phien-a", 5)).toBe(true);
  expect(copy.isRepeat(p.id, "phien-a", 6)).toBe(false);
  expect(copy.isRepeat(p.id, "phien-b", 1)).toBe(false);
});

it("đạo quân thuộc vùng nhìn khi đường đi cắt qua vùng đó", () => {
  const army = (...path: Point[]) => ({ path }) as Army;
  const area: Area = [1, 1, 2, 2]; // từ 32 tới 64
  expect(armyInArea(army([0, 40], [100, 50]), area)).toBe(true);
  expect(armyInArea(army([0, 0], [100, 20]), area)).toBe(false);
  expect(armyInArea(army([0, 80], [80, 0], [80, 80]), area)).toBe(true);
  expect(armyInArea(army([40, 40]), area)).toBe(true);
  expect(armyInArea(army([70, 40]), area)).toBe(false);
});
