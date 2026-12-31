import { describe, expect, it } from "vitest";
import {
  MARTIAL, MARTIALS, MARTIAL_IDS, MARTIAL_TIERS, NO_MODS, SECT_IDS, addFragments, addMods, armyMartial, dropFragments, endMartialSeason, equipMartial, learnMartial, martialEffect,
  martialHolder, martialMods, meridianEffect, newMartialState, previewSlots, seasonBook, slotsOf, unequipMartial, type MartialId, type MartialSlots, type MartialState,
} from "../src";
import { allBuilds, allMeridians, powerOf, relative } from "../../../tools/sim/martial-lab";

const HEROES = ["thach_tam", "moc_an"];
const known = (...hoc: MartialId[]): MartialState => ({ ...newMartialState(), hoc });

describe("24 món võ học", () => {
  it("đủ loại, đủ phái, tên không trùng", () => {
    const all = MARTIAL_IDS.map((id) => MARTIALS[id]), count = (f: (m: (typeof all)[number]) => boolean) => all.filter(f).length;
    expect([all.length, count((m) => m.loai === "noi"), count((m) => m.loai === "chieu"), count((m) => m.loai === "khinh")]).toEqual([24, 8, 10, 6]);
    expect(new Set(all.map((m) => m.ten)).size).toBe(24);
    for (const s of SECT_IDS) expect(count((m) => m.phai === s)).toBe(6);
    for (const t of ["am", "duong", "hoa"]) expect(count((m) => m.loai === "noi" && m.tinh === t)).toBeGreaterThanOrEqual(2);
    expect(all.filter((m) => m.loai === "khinh").every((m) => m.tinh === "hoa")).toBe(true);
    expect(count((m) => m.bac === 3)).toBe(3);
  });
});

describe("luật ghép", () => {
  const sum = (s: MartialSlots) => addMods(...s.filter((id) => id !== null).map(martialMods));
  it("ba món cùng phái thì cộng hưởng, bốn món cũng chỉ thưởng một lần", () => {
    const ba: MartialSlots = ["de_dang", "dam_thuy", "tao_diep", "tra_ma"], bon: MartialSlots = ["de_dang", "dam_thuy", "tao_diep", "thien_giai"];
    for (const s of [ba, bon]) {
      const e = martialEffect(s);
      expect(e.congHuong).toBe("thieu_lam");
      expect(e.mods.tuyetKy).toBeCloseTo(sum(s).tuyetKy + MARTIAL.resonance, 10);
      expect(e.ghiChu[0]).toContain("Cộng hưởng Thiếu Lâm");
    }
  });
  it("hai món cùng phái, hoặc ba món tự do, thì không cộng hưởng", () => {
    for (const s of [["de_dang", "dam_thuy", "hoa_dien", "tra_ma"], ["thao_duong", "kinh_trap", "hoa_dien", "tra_ma"]] as MartialSlots[]) {
      const e = martialEffect(s);
      expect(e.congHuong).toBeNull();
      expect(e.mods).toEqual(sum(s));
    }
  });
  it("nội công cùng tính với cả hai chiêu thì thêm 8% công", () => {
    for (const s of [["han_tung", "da_vu", "tao_diep", null], ["hieu_chung", "hoa_dien", "pha_bang", null]] as MartialSlots[]) {
      const e = martialEffect(s);
      expect([e.thuanTinh, e.tauHoa]).toEqual([true, false]);
      expect(e.mods.cong).toBeCloseTo(sum(s).cong + 0.08, 10);
    }
  });
  it("nội công trái tính với cả hai chiêu thì tẩu hỏa nhập ma, có ghi chú báo trước", () => {
    for (const s of [["han_tung", "hoa_dien", "pha_bang", null], ["hieu_chung", "da_vu", "tao_diep", null]] as MartialSlots[]) {
      const e = martialEffect(s);
      expect([e.thuanTinh, e.tauHoa]).toEqual([false, true]);
      expect(e.mods).toEqual(sum(s));
      expect(e.ghiChu.join()).toContain("15% khả năng tự mất 3% số quân lúc vào trận");
    }
  });
  it("chỉ một chiêu trái tính, có chiêu Hòa, hay còn ô trống thì không sao", () => {
    for (const s of [["han_tung", "hoa_dien", "da_vu", null], ["han_tung", "hoa_dien", "van_van", null], ["han_tung", "hoa_dien", null, null], [null, "hoa_dien", "pha_bang", null], [null, null, null, null]] as MartialSlots[]) {
      const e = martialEffect(s);
      expect([e.thuanTinh, e.tauHoa]).toEqual([false, false]);
      expect(e.mods).toEqual(sum(s));
    }
    expect(martialEffect([null, null, null, null]).mods).toEqual(NO_MODS);
  });
  it("nội công Hòa ghép gì cũng được và không có thưởng", () => {
    for (const s of allBuilds().filter(([n]) => MARTIALS[n!].tinh === "hoa")) expect([martialEffect(s).thuanTinh, martialEffect(s).tauHoa]).toEqual([false, false]);
  });
  it("người đồng hành cho một nửa, và không gây tẩu hỏa nhập ma", () => {
    const lech: MartialSlots = ["han_tung", "hoa_dien", "pha_bang", "tra_ma"];
    expect(armyMartial(null, lech).tauHoa).toBe(false);
    expect(armyMartial(null, lech).mods.toc).toBeCloseTo(0.075, 10);
    expect(armyMartial(lech, null)).toEqual({ mods: martialEffect(lech).mods, tauHoa: true });
  });
});

describe("học, lắp, tháo", () => {
  it("đủ mảnh và đủ cấp Tàng Kinh Các thì học được", () => {
    const st = newMartialState();
    expect(learnMartial(st, "toString", 10)).toBe("khong_co_mon");
    expect(learnMartial(st, "han_tung", 10)).toBe("thieu_manh");
    addFragments(st, { mon: "han_tung", so: 9 });
    expect(learnMartial(st, "han_tung", 10)).toBe("thieu_manh");
    addFragments(st, { mon: "han_tung", so: 9 });
    expect(st.manh.han_tung).toBe(10);
    expect(learnMartial(st, "han_tung", 1)).toBe("tang_kinh_thap");
    expect(learnMartial(st, "han_tung", 2)).toBeNull();
    expect(st).toEqual(known("han_tung"));
    expect(learnMartial(st, "han_tung", 2)).toBe("da_hoc");
    addFragments(st, { mon: "han_tung", so: 1 });
    expect(st.manh).toEqual({});
  });
  it("lắp đúng ô, mỗi món một người", () => {
    const st = known("han_tung", "da_vu", "tao_diep", "truc_anh");
    expect(equipMartial(st, HEROES, "thach_tam", 0, "khong_co")).toBe("khong_co_mon");
    expect(equipMartial(st, HEROES, "bach_lo", 0, "han_tung")).toBe("khong_co_hiep_khach");
    for (const o of [-1, 4, 0.5, NaN]) expect(equipMartial(st, HEROES, "thach_tam", o, "han_tung")).toBe("sai_o");
    expect(equipMartial(st, HEROES, "thach_tam", 0, "co_tam")).toBe("chua_hoc");
    expect(equipMartial(st, HEROES, "thach_tam", 1, "han_tung")).toBe("sai_loai");
    expect(st.o).toEqual({});
    expect(equipMartial(st, HEROES, "thach_tam", 0, "han_tung")).toBeNull();
    expect(equipMartial(st, HEROES, "thach_tam", 0, "han_tung")).toBeNull();
    expect(equipMartial(st, HEROES, "moc_an", 0, "han_tung")).toBe("dang_lap_noi_khac");
    expect(martialHolder(st, "han_tung")).toBe("thach_tam");
    expect(equipMartial(st, HEROES, "thach_tam", 0, "truc_anh")).toBeNull();
    expect(equipMartial(st, HEROES, "moc_an", 0, "han_tung")).toBeNull();
    expect(st.o).toEqual({ thach_tam: ["truc_anh", null, null, null], moc_an: ["han_tung", null, null, null] });
  });
  it("lắp món đang ở ô chiêu kia thì hai ô đổi chỗ, không nhân đôi", () => {
    const st = known("da_vu", "tao_diep");
    equipMartial(st, HEROES, "moc_an", 1, "da_vu");
    equipMartial(st, HEROES, "moc_an", 2, "tao_diep");
    expect(previewSlots(slotsOf(st, "moc_an"), 1, "tao_diep")).toEqual([null, "tao_diep", "da_vu", null]);
    expect(equipMartial(st, HEROES, "moc_an", 1, "tao_diep")).toBeNull();
    expect(st.o.moc_an).toEqual([null, "tao_diep", "da_vu", null]);
  });
  it("tháo", () => {
    const st = known("da_vu");
    equipMartial(st, HEROES, "moc_an", 2, "da_vu");
    expect(unequipMartial(st, "moc_an", 7)).toBe("sai_o");
    expect(unequipMartial(st, "moc_an", 1)).toBe("o_trong");
    expect(unequipMartial(st, "thach_tam", 2)).toBe("o_trong");
    expect(unequipMartial(st, "moc_an", 2)).toBeNull();
    expect(st).toEqual(known("da_vu"));
  });
});

describe("mảnh võ học", () => {
  const bac3 = MARTIAL_IDS.filter((id) => MARTIALS[id].bac === 3);
  it("trại thấp không có gì, trại cao dần mới có, và Tuyệt học chỉ có trong bí kíp", () => {
    const st = newMartialState(), roll = (nguon: "trai" | "danh_son" | "ky_nhan", n = 0) => Array.from({ length: 400 }, (_, i) => dropFragments(st, nguon, i, n)).filter((d) => d !== null);
    const [c5, c6, c10] = [5, 6, 10].map((n) => roll("trai", n));
    expect(c5).toEqual([]);
    expect(c6!.length).toBeGreaterThan(80);
    expect(c10!.length).toBeGreaterThan(c6!.length);
    expect(c6!.every((d) => MARTIALS[d.mon].bac === 1)).toBe(true);
    expect(c10!.some((d) => MARTIALS[d.mon].bac === 2)).toBe(true);
    for (const d of [...c10!, ...roll("danh_son"), ...roll("ky_nhan")]) expect(bac3).not.toContain(d.mon);
    expect(dropFragments(st, "ky_nhan", 7)).toEqual(dropFragments(st, "ky_nhan", 7));
  });
  it("mỗi mùa một cuốn, xoay đủ ba món, cho đủ mảnh ngay", () => {
    expect(new Set([0, 1, 2].map(seasonBook))).toEqual(new Set(bac3));
    const st = newMartialState(), d = dropFragments(st, "bi_kip", 1, 4)!;
    expect(d.mon).toBe(seasonBook(1));
    addFragments(st, d);
    expect(learnMartial(st, d.mon, 1)).toBeNull();
    expect(dropFragments(st, "bi_kip", 1, 4)).toBeNull();
  });
  it("gom dần thì học được hết, không thừa mảnh nào, rồi hết thứ để rơi", () => {
    const st = newMartialState();
    let nhan = 0;
    for (let i = 0; i < 400; i++) {
      const d = dropFragments(st, "ky_nhan", i);
      if (!d) break;
      nhan += d.so;
      addFragments(st, d);
      learnMartial(st, d.mon, 10);
    }
    const thuong = MARTIAL_IDS.filter((id) => !bac3.includes(id));
    expect([...st.hoc].sort()).toEqual([...thuong].sort());
    expect(nhan).toBe(thuong.reduce((s, id) => s + MARTIAL_TIERS[MARTIALS[id].bac].manh, 0));
    expect(st.manh).toEqual({});
  });
  it("hết mùa thì Tuyệt học mất, món khác còn nguyên", () => {
    const st: MartialState = { hoc: ["han_tung", "huyen_mac", "nguyet_ha"], manh: { kinh_trap: 3, da_vu: 4 }, o: { moc_an: ["huyen_mac", null, null, null], thach_tam: ["han_tung", null, null, "nguyet_ha"] } };
    endMartialSeason(st);
    expect(st).toEqual({ hoc: ["han_tung"], manh: { da_vu: 4 }, o: { thach_tam: ["han_tung", null, null, null] } });
    expect(JSON.parse(JSON.stringify(st))).toEqual(st);
  });
});

describe("cân bằng (bản đầy đủ: tools/sim/martial.ts)", () => {
  const builds = allBuilds(), powers = builds.map(powerOf);
  it("không cách ghép nào hơn hay kém mức trung bình quá 15%", () => {
    expect(builds.length).toBe(2160);
    const e = relative("duong_mon", 5000, powers, { rounds: 2, seeds: 4 });
    expect(Math.max(...e)).toBeLessThanOrEqual(1.15);
    expect(Math.min(...e)).toBeGreaterThanOrEqual(0.85);
  });
  it("các cách rải 20 điểm kinh mạch chênh nhau không quá 10%", () => {
    const e = relative("duong_mon", 5000, allMeridians().map((m) => ({ mods: meridianEffect(m).mods, tauHoa: false })));
    expect(Math.max(...e) - Math.min(...e)).toBeLessThanOrEqual(0.1);
  });
});
