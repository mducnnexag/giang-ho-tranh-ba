import { describe, expect, it } from "vitest";
import {
  COMPANION_SHARE, HEROES, HERO_IDS, HERO_MAX_LEVEL, NO_MODS, SECTS, SECT_IDS, addExp, expToNext, heroMods, heroScale, heroSpells, makeFighter, passivesAt, tick, troopsOf,
  type Fielded, type HeroId, type OwnedHero, type SectId,
} from "../src";

type Pair = readonly [HeroId, HeroId] | null;
const at = (id: HeroId, cap = HERO_MAX_LEVEL): Fielded => ({ id, cap });
const pairs = HERO_IDS.flatMap((a) => HERO_IDS.filter((b) => b !== a).map((b) => [a, b] as const));

/** Hai đạo quân đánh tới khi một bên hết người. Trả về phần quân còn lại của bên thứ nhất, âm nếu thua. */
function duel(a: SectId, pa: Pair, b: SectId, pb: Pair, na = 5000, nb = 5000): number {
  const side = (sect: SectId, p: Pair, n: number) => {
    const [x, y] = p ? [at(p[0]), at(p[1])] : [null, null];
    return makeFighter([{ sect, mods: heroMods(x, y), chieu: heroSpells(x, y), quan: troopsOf(SECTS[sect].troop, [Math.round(n * SECTS[sect].capacity), 0, 0]) }]);
  };
  const x = side(a, pa, na), y = side(b, pb, nb), all = new Map([[1, x], [2, y]]);
  while (x.n >= 1 && y.n >= 1) tick(all, [{ from: 1, to: 2, ground: 1 }, { from: 2, to: 1, ground: 1 }]);
  return x.n > y.n ? x.n / x.n0 : -y.n / y.n0;
}

describe("hiệp khách", () => {
  it("tám người, tên không trùng, mỗi phái hai người và hai khách tự do", () => {
    expect(HERO_IDS.length).toBe(8);
    expect(new Set(HERO_IDS.flatMap((id) => [HEROES[id].name, HEROES[id].skill.name, ...HEROES[id].passives.map((p) => p.name)])).size).toBe(32);
    for (const s of [...SECT_IDS, null]) expect(HERO_IDS.filter((id) => HEROES[id].sect === s).length).toBe(2);
  });
  it("chủ tướng cho đủ, người đồng hành cho đủ tuyệt kỹ và một nửa bị động", () => {
    const { skill, passives } = HEROES.han_phong;
    expect(heroMods(at("han_phong"), null).cong).toBeCloseTo(passives[0].mods.cong!, 9);
    expect(heroMods(null, at("han_phong")).cong).toBeCloseTo(passives[0].mods.cong! * COMPANION_SHARE, 9);
    const [a, b] = heroSpells(at("a_tuu"), at("han_phong"));
    expect(a!.danh).toBeCloseTo(HEROES.a_tuu.skill.danh, 9);
    expect(b).toEqual({ danh: skill.danh, hoi: 0, minh: {}, dich: skill.dich, giay: skill.giay });
  });
  it("cấp 1 có 40% sức của cấp 30", () => {
    expect([heroScale(1), heroScale(30), heroScale(99)]).toEqual([0.4, 1, 1]);
    expect(heroSpells(at("han_phong", 1), null)[0]!.dich.thu).toBeCloseTo(HEROES.han_phong.skill.dich.thu! * 0.4, 9);
    expect(passivesAt(at("moc_an", 1))[0]!.mau).toBeCloseTo(HEROES.moc_an.passives[0].mods.mau! * 0.4, 9);
  });
  it("không có ai thì không cộng gì, một người không giữ được hai vai", () => {
    expect([heroMods(null, null), heroSpells(null, null)]).toEqual([NO_MODS, []]);
    expect(heroMods(at("a_tuu"), at("a_tuu"))).toEqual(heroMods(at("a_tuu"), null));
    expect(heroSpells(at("a_tuu"), at("a_tuu")).length).toBe(1);
  });
  it("lên cấp, dư thì giữ lại, cấp 30 thì dừng", () => {
    const h: OwnedHero = { id: "moc_an", cap: 1, kinhNghiem: 0 };
    addExp(h, expToNext(1) - 1);
    expect(h).toMatchObject({ cap: 1, kinhNghiem: expToNext(1) - 1 });
    addExp(h, 1 + expToNext(2) + 5);
    expect(h).toMatchObject({ cap: 3, kinhNghiem: 5 });
    addExp(h, 1e6);
    expect(h).toMatchObject({ cap: HERO_MAX_LEVEL, kinhNghiem: 0 });
  });
});

describe("sức mạnh khiêm tốn", () => {
  /** Cặp này cấp 30 thì mạnh thêm bao nhiêu. Tìm số quân bù cho đối thủ để hòa; đông gấp k lần thì mạnh gấp k^1,75. */
  function worth(p: Pair): number {
    let lo = 0.9, hi = 1.3;
    for (let i = 0; i < 14; i++) {
      const k = (lo + hi) / 2;
      if (duel("duong_mon", p, "duong_mon", null, 5000, 5000 * k) > 0) lo = k; else hi = k;
    }
    return lo ** 1.75 - 1;
  }
  it("cặp cấp 30 nào cũng mạnh thêm từ 8% tới 20%", () => {
    const all = pairs.map((p) => ({ p, w: worth(p) })).sort((a, b) => a.w - b.w);
    expect(all[0]!.w, all[0]!.p.join("+")).toBeGreaterThan(0.08);
    expect(all.at(-1)!.w, all.at(-1)!.p.join("+")).toBeLessThan(0.2);
  });
  it("vòng khắc chế ba phái giữ nguyên khi hai bên cùng có hiệp khách, dù mỗi bên chọn cặp nào", () => {
    for (const [win, lose] of [["thieu_lam", "con_lon"], ["con_lon", "duong_mon"], ["duong_mon", "thieu_lam"]] as const) {
      expect(Math.min(...pairs.flatMap((p) => pairs.map((q) => duel(win, p, lose, q)))), `${win} gặp ${lose}`).toBeGreaterThan(0.05);
    }
  });
});
