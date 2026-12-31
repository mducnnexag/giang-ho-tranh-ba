import { describe, expect, it } from "vitest";
import {
  NO_MODS, SEASON, SEASON_DEEDS, SEASON_GUILD_DEEDS, SEASON_RULE_IDS, SECTS, SECT_IDS, SIDES, advanceSeason, casualties, catchUp, changeSide, chooseRule, chooseSide, countTroops, createRng, createSeason, defeated, drainSeason,
  endSeason, holdPeak, makeFighter, medianLevel, nextSeasonEvent, seasonBoard, seasonEvent, seasonGuildEvent, seasonJoin, seasonMidnight, seasonPhase, seasonRules, seasonTime, seasonView, sideHeal, sideMods, sideSkills, tick, troopsOf, wear,
  type DeedId, type Fighter, type Mods, type SeasonNews, type SeasonState, type SideId,
} from "../src";

const DAY = 86_400_000, HOUR = 3_600_000, START = seasonMidnight(Date.UTC(2027, 0, 4, 5));
const names = { nguoi: (id: number) => `Người ${id}`, bang: (id: number) => `Bang ${id}` };

/** Mọi số trong trạng thái phải hữu hạn, và không âm, trừ danh tiếng. */
function check(x: unknown, path = ""): void {
  if (typeof x === "number") {
    expect(Number.isFinite(x), path).toBe(true);
    if (!path.endsWith(".nghieng")) expect(x, path).toBeGreaterThanOrEqual(0);
  } else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) check(v, `${path}.${k}`);
}

describe("lịch mùa", () => {
  it("mở khóa đúng tuần, trận luận kiếm đúng 20:00-22:00", () => {
    const s = createSeason(START), at = (d: number) => seasonPhase(s, START + d * DAY);
    expect(at(0.5)).toMatchObject({ tuan: 1, co: { danhTongDan: false, vungTrong: false, biKip: false, danhSon: false, chinhTa: false } });
    expect(at(8)).toMatchObject({ tuan: 2, co: { danhTongDan: true, vungTrong: true, biKip: true, danhSon: true, chinhTa: false } });
    expect(at(15).co.chinhTa).toBe(true);
    expect(at(22)).toMatchObject({ tuan: 4, co: { luanKiem: false } });
    expect(at(28.5)).toMatchObject({ tuan: 0, co: { danhTongDan: false } });
    const hour = (t: number) => ((t + 7 * HOUR) % DAY) / HOUR;
    expect(hour(seasonTime(s, SEASON.finalOpen))).toBe(20);
    expect(hour(seasonTime(s, SEASON.finalClose))).toBe(22);
    expect(seasonPhase(s, START + 27 * DAY + 21 * HOUR).co.luanKiem).toBe(true);
  });
  it("luật Khai Quan Sớm mở vùng trong từ tuần 1 nhưng vẫn cấm đánh tổng đàn", () => {
    expect(seasonPhase(createSeason(START, { luat: "khai_quan" }), START).co).toMatchObject({ vungTrong: true, danhTongDan: false });
  });
  it("tua nhanh thì 4 tuần còn đúng 1 giờ", () => {
    const s = createSeason(START, { tocDo: SEASON.fast });
    expect(seasonTime(s, 4 * SEASON.week) - START).toBe(HOUR);
  });
});

describe("Chính - Tà", () => {
  const week3 = START + 14 * DAY + 1000;
  it("chọn từ tuần 3, bang chọn chung, người không bang chọn riêng", () => {
    const s = createSeason(START);
    for (const id of [1, 2]) seasonJoin(s, id, 5, START);
    seasonJoin(s, 3, null, START);
    expect(chooseSide(s, { nguoi: 3 }, "ta", START)).toBe("chua_toi_tuan");
    expect(chooseSide(s, { nguoi: 1 }, "ta", week3)).toBe("theo_bang");
    expect(chooseSide(s, { bang: 5 }, "chinh", week3)).toBeNull();
    expect(chooseSide(s, { nguoi: 3 }, "ta", week3)).toBeNull();
    expect(chooseSide(s, { nguoi: 3 }, "chinh", week3)).toBe("da_chon_phe");
    expect([1, 2, 3].map((i) => s.nguoi[i]!.phe)).toEqual(["chinh", "chinh", "ta"]);
  });
  it("để quá hạn thì hệ thống chọn theo danh tiếng", () => {
    const s = createSeason(START);
    seasonEvent(s, { loai: "cuop", nguoi: 1 }, START + 8 * DAY);
    seasonEvent(s, { loai: "cuu_vien", nguoi: 2 }, START + 8 * DAY);
    advanceSeason(s, START + 16 * DAY);
    expect([s.nguoi[1]!.phe, s.nguoi[2]!.phe]).toEqual(["ta", "chinh"]);
    seasonJoin(s, 9, null, START + 17 * DAY);
    expect(s.nguoi[9]!.phe).not.toBeNull();
  });
  it("làm việc thiện, việc ác mở dần 3 kỹ năng", () => {
    const s = createSeason(START), now = week3;
    chooseSide(s, { nguoi: 1 }, "ta", now);
    expect(sideSkills(s, 1, now)).toHaveLength(1);
    for (let i = 0; i < 5; i++) seasonEvent(s, { loai: "cuop", nguoi: 1 }, now);
    expect(sideMods(s, 1, now)).toMatchObject({ cong: 0.05, noiLuc: 0.2 });
    for (let i = 0; i < 9; i++) seasonEvent(s, { loai: "cuop", nguoi: 1 }, now + DAY);
    expect(sideSkills(s, 1, now + DAY)).toHaveLength(3);
    expect(sideHeal(s, 1, true, now + DAY)).toBe(0.5);
    expect(sideSkills(s, 1, START + 28.5 * DAY)).toHaveLength(0);
  });
  it("phản phái được một lần, mất điểm, mất danh tiếng và bị khóa kỹ năng một ngày", () => {
    const s = createSeason(START);
    seasonJoin(s, 1, 5, START);
    chooseSide(s, { bang: 5 }, "chinh", week3);
    for (let i = 0; i < 10; i++) seasonEvent(s, { loai: "cuu_vien", nguoi: 1 }, week3);
    expect(changeSide(s, { bang: 5 }, week3)).toBeNull();
    expect(s.nguoi[1]).toMatchObject({ phe: "ta", nghieng: 0, diem: 48 });
    expect(s.bang[5]).toMatchObject({ phe: "ta", diem: 48 });
    expect(sideSkills(s, 1, week3 + DAY - 1)).toHaveLength(0);
    expect(sideSkills(s, 1, week3 + DAY)).toHaveLength(1);
    expect(changeSide(s, { bang: 5 }, week3)).toBe("het_luot_phan_phai");
  });
  it("vào bang khác phe cũng là phản phái", () => {
    const s = createSeason(START);
    seasonJoin(s, 1, 5, START);
    chooseSide(s, { bang: 5 }, "chinh", week3);
    chooseSide(s, { nguoi: 2 }, "ta", week3);
    seasonJoin(s, 2, 5, week3);
    expect(s.nguoi[2]).toMatchObject({ phe: "chinh", phan: 1 });
  });

  const fight = (a: Fighter, b: Fighter) => {
    const all = new Map([[1, a], [2, b]]);
    for (let t = 0; t < 3600 && !defeated(a) && !defeated(b); t++) tick(all, [{ from: 1, to: 2, ground: 1 }, { from: 2, to: 1, ground: 1 }]);
    return [a.n / a.n0, b.n / b.n0] as const;
  };
  const mods = (p: SideId, k: number): Mods => {
    const m: Mods = { ...NO_MODS };
    for (const q of SIDES[p].skills.slice(0, k)) for (const [key, v] of Object.entries(q.mods)) m[key as keyof Mods] += v;
    return m;
  };
  it.each([1, 2])("mở %i kỹ năng: hai bên ngang sức đánh nhau gần như hòa, và cùng hơn quân thường như nhau", (k) => {
    for (const sect of SECT_IDS) for (const n of [1000, 5000, 20000]) {
      const f = (m: Mods) => makeFighter([{ sect, quan: troopsOf(SECTS[sect].troop, [n, 0, 0]), mods: m }]);
      expect(Math.max(...fight(f(mods("chinh", k)), f(mods("ta", k))))).toBeLessThan(0.06);
      const c = fight(f(mods("chinh", k)), f(NO_MODS))[0], t = fight(f(mods("ta", k)), f(NO_MODS))[0];
      expect(Math.abs(c - t)).toBeLessThan(0.035);
    }
  });
  it("kỹ năng 3: qua nhiều trận cân sức, hai bên cứu được số quân như nhau", () => {
    let chinh = 0, ta = 0;
    for (let i = 0; i <= 70; i++) {
      const quan = troopsOf("quyen", [5000, 0, 0]);
      const a = makeFighter([{ sect: null, quan, mods: NO_MODS }]), b = makeFighter([{ sect: null, quan: troopsOf("quyen", [3500 + i * 50, 0, 0]), mods: NO_MODS }]);
      const [x, y] = fight(a, b), nang = countTroops(casualties(quan, a).nang), i2 = x > y ? 0 : 1;
      chinh += nang * SIDES.chinh.skills[2].heal[i2];
      ta += nang * SIDES.ta.skills[2].heal[i2];
    }
    expect(ta / chinh).toBeGreaterThan(0.93);
    expect(ta / chinh).toBeLessThan(1.07);
  });
});

describe("trần điểm mỗi ngày", () => {
  const now = START + 8 * DAY;
  it.each(["cuu_vien", "cuop", "ha_quan", "thu_thang", "dep_trai", "thua_cong"] as const)("%s: quá hạn mức trong ngày thì không được gì nữa, hôm sau tính lại", (loai) => {
    const s = createSeason(START), d = SEASON_DEEDS[loai], many = (from: number, n: number, t: number) => { for (let i = 0; i < n; i++) seasonEvent(s, { loai, nguoi: 1, nan: 100 + from + i }, t); };
    many(0, d.daily, now);
    const { diem, nghieng } = s.nguoi[1]!;
    expect(diem).toBe(d.daily * d.points);
    many(d.daily, 200, now);
    expect(s.nguoi[1]).toMatchObject({ diem, nghieng });
    many(0, 1, now + DAY);
    expect(s.nguoi[1]!.diem).toBe(diem + d.points);
  });
  it("hai người quen đánh qua đánh lại thì mỗi ngày chỉ tính vài lần đầu", () => {
    const s = createSeason(START), d = SEASON_DEEDS.ha_quan;
    for (let i = 0; i < 50; i++) for (const [a, b] of [[1, 2], [2, 1]] as const) seasonEvent(s, { loai: "ha_quan", nguoi: a, nan: b }, now + i * 60_000);
    expect([s.nguoi[1]!.diem, s.nguoi[2]!.diem]).toEqual([SEASON.sameFoe * d.points, SEASON.sameFoe * d.points]);
    seasonEvent(s, { loai: "ha_quan", nguoi: 1, nan: 3 }, now + HOUR);
    expect(s.nguoi[1]!.diem).toBe((SEASON.sameFoe + 1) * d.points);
  });
  it("mỗi danh sơn mỗi tối chỉ cho một bang điểm chiếm một lần, điểm giữ thì vẫn cộng", () => {
    const s = createSeason(START), take = (bang: number, noi: number, t: number) => seasonGuildEvent(s, { loai: "chiem_danh_son", bang, noi }, t), one = SEASON_GUILD_DEEDS.chiem_danh_son.points;
    for (let i = 0; i < 6; i++) { take(5, 204, now + i); take(6, 204, now + i); }
    expect([s.bang[5]!.diem, s.bang[6]!.diem]).toEqual([one, one]);
    take(5, 205, now);
    expect(s.bang[5]!.diem).toBe(2 * one);
    seasonGuildEvent(s, { loai: "giu_danh_son", bang: 5, so: 2 }, now);
    expect(s.bang[5]!.diem).toBe(2 * one + 2 * SEASON_GUILD_DEEDS.giu_danh_son.points);
    take(5, 204, now + DAY);
    expect(s.bang[5]!.diem).toBe(3 * one + 2 * SEASON_GUILD_DEEDS.giu_danh_son.points);
  });
});

describe("truy nã", () => {
  const now = START + 8 * DAY;
  const wanted = () => {
    const s = createSeason(START);
    seasonJoin(s, 1, 5, now);
    seasonJoin(s, 2, 5, now);
    for (let i = 0; i < 4; i++) seasonEvent(s, { loai: "cuop", nguoi: 1, nan: 9 }, now + i * HOUR);
    return s;
  };
  it("cướp 3 lần trong 24 giờ thì bị treo thưởng, cướp nữa thì thưởng tăng", () => {
    const s = wanted();
    expect(s.truyNa).toEqual([{ nguoi: 1, thuong: 90, den: now + 3 * HOUR + DAY, lan: 4 }]);
    expect(nextSeasonEvent(s)).toBe(now + 3 * HOUR + DAY);
  });
  it("cướp rải rác thì không bị", () => {
    const s = createSeason(START);
    for (let i = 0; i < 6; i++) seasonEvent(s, { loai: "cuop", nguoi: 1 }, now + i * 13 * HOUR);
    expect(s.truyNa).toHaveLength(0);
  });
  it("hạ được thì nhận thưởng một lần, người cùng bang thì không", () => {
    const s = wanted(), t = now + 4 * HOUR;
    seasonEvent(s, { loai: "ha_quan", nguoi: 2, nan: 1 }, t);
    expect(s.truyNa).toHaveLength(1);
    drainSeason(s);
    seasonEvent(s, { loai: "ha_quan", nguoi: 3, nan: 1 }, t);
    expect(drainSeason(s)).toEqual([{ loai: "danh_vong", nguoi: 3, so: 90, ke: 1 }, { loai: "go_truy_na", nguoi: 1, boi: 3 }]);
    seasonEvent(s, { loai: "ha_quan", nguoi: 3, nan: 1 }, t);
    expect(drainSeason(s)).toEqual([]);
  });
  it("nhờ người quen hạ mãi thì mỗi ngày chỉ nhận tới một mức, và mỗi người chỉ tính một mục", () => {
    const s = createSeason(START);
    let got = 0, lean = 0;
    for (let k = 0; k < 12; k++) {
      const t = now + k * HOUR;
      for (let i = 0; i < 12; i++) seasonEvent(s, { loai: "cuop", nguoi: 1, nan: 100 + i }, t);
      drainSeason(s);
      seasonEvent(s, { loai: "ha_quan", nguoi: 3, nan: 1 }, t);
      for (const n of drainSeason(s)) if (n.loai === "danh_vong") got += n.so;
      expect(s.truyNa).toHaveLength(0);
      if (got === SEASON.bounty.daily) lean ||= s.nguoi[3]!.nghieng;
    }
    expect(got).toBe(SEASON.bounty.daily);
    expect(s.nguoi[3]).toMatchObject({ san: [1], nghieng: lean });
    // Hôm sau lại nhận được
    for (let i = 0; i < 3; i++) seasonEvent(s, { loai: "cuop", nguoi: 1, nan: 9 }, now + DAY);
    drainSeason(s);
    seasonEvent(s, { loai: "ha_quan", nguoi: 3, nan: 1 }, now + DAY);
    expect(drainSeason(s)[0]).toEqual({ loai: "danh_vong", nguoi: 3, so: 30, ke: 1 });
  });
  it("vừa rời bang chưa đủ 24 giờ thì hạ người bang cũ cũng không lĩnh được", () => {
    const s = wanted(), t = now + 4 * HOUR;
    seasonJoin(s, 2, null, t);
    seasonJoin(s, 2, 6, t + HOUR);
    seasonEvent(s, { loai: "ha_quan", nguoi: 2, nan: 1 }, t + 2 * HOUR);
    expect(s.truyNa).toHaveLength(1);
    // Người bị truy nã đổi bang trước thì cũng vậy
    seasonJoin(s, 4, 5, t);
    seasonJoin(s, 1, null, t + 2 * HOUR);
    seasonEvent(s, { loai: "ha_quan", nguoi: 4, nan: 1 }, t + 3 * HOUR);
    expect(s.truyNa).toHaveLength(1);
    s.truyNa[0]!.den = t + 3 * DAY;
    drainSeason(s);
    seasonEvent(s, { loai: "ha_quan", nguoi: 4, nan: 1 }, t + 27 * HOUR);
    expect(drainSeason(s)[0]).toMatchObject({ loai: "danh_vong", nguoi: 4 });
  });
  it("nhà không đủ quân giữ thì phá được cũng không tính là hạ được người bị truy nã", () => {
    const s = wanted();
    seasonEvent(s, { loai: "cuop", nguoi: 3, nan: 1, vang: true }, now + 4 * HOUR);
    expect(s.truyNa).toHaveLength(1);
    seasonEvent(s, { loai: "cuop", nguoi: 3, nan: 1 }, now + 5 * HOUR);
    expect(s.truyNa.filter((b) => b.nguoi === 1)).toHaveLength(0);
  });
  it("hết hạn thì tự gỡ", () => {
    const s = wanted();
    advanceSeason(s, now + 2 * DAY);
    expect(s.truyNa).toHaveLength(0);
    expect(s.tin.at(-1)).toEqual({ loai: "go_truy_na", nguoi: 1, boi: null });
  });
});

describe("luận kiếm và hết mùa", () => {
  const open = START + SEASON.finalOpen, close = START + SEASON.finalClose;
  const played = () => {
    const s = createSeason(START, { luat: "than_hanh" });
    for (const [id, bang] of [[1, 5], [2, 5], [3, 6], [4, null]] as const) seasonJoin(s, id, bang, START);
    for (const id of [1, 2, 2, 3, 3, 3]) for (let i = 0; i < 9; i++) seasonEvent(s, { loai: "cuu_vien", nguoi: id }, START + 9 * DAY);
    holdPeak(s, 1, open - HOUR);
    holdPeak(s, 3, open + 1.2 * HOUR);
    return s;
  };
  it("bang giữ đỉnh lâu nhất thắng, chỉ tính trong giờ luận kiếm, người nhiều điểm nhất bang lên ngôi", () => {
    const s = played();
    expect(seasonView(s, { id: 4 }, names, open + 1.7 * HOUR).luanKiem).toEqual([{ ten: "Bang 5", ms: 1.2 * HOUR, giu: false }, { ten: "Bang 6", ms: 0.5 * HOUR, giu: true }]);
    advanceSeason(s, close);
    expect(s.dinh.tich).toEqual({ b5: 1.2 * HOUR, b6: 0.8 * HOUR });
    expect(s.minhChu).toBe(2);
  });
  it("Minh Chủ chọn luật, quá hạn thì hệ thống chọn, không lặp luật cũ", () => {
    const s = played();
    expect(chooseRule(s, 2, "phong_nien", close - 1)).toBe("khong_phai_minh_chu");
    expect(chooseRule(s, 1, "phong_nien", close)).toBe("khong_phai_minh_chu");
    expect(chooseRule(s, 2, "than_hanh", close)).toBe("luat_khong_hop_le");
    const late = JSON.parse(JSON.stringify(s)) as SeasonState;
    expect(chooseRule(s, 2, "phong_nien", close)).toBeNull();
    expect(chooseRule(s, 2, "song_thu", close)).toBe("het_han");
    advanceSeason(late, START + SEASON.pickRule);
    expect(SEASON_RULE_IDS).toContain(late.luatSau);
    expect(late.luatSau).not.toBe("than_hanh");
    expect(seasonRules("phong_nien")).toMatchObject({ sanLuong: 1.3, hanhQuan: 1 });
  });
  it("giữ hiệp khách, danh hiệu, trang phục, thành viên bang; điểm và phe làm lại từ đầu", () => {
    const s = played(), end = START + 29 * DAY;
    advanceSeason(s, end);
    expect(s.tin.at(-1)).toEqual({ loai: "het_mua" });
    expect(wear(s, 2, { mac: "long_bao" })).toBeNull();
    expect(wear(s, 1, { mac: "long_bao" })).toBe("khong_co");
    const p = endSeason(s, end);
    expect(p.xoa).toEqual(expect.arrayContaining(["cong_trinh", "quan", "tai_nguyen", "danh_son"]));
    expect(p.giu).toEqual(expect.arrayContaining(["tai_khoan", "hiep_khach", "danh_hieu", "trang_phuc", "thanh_vien_bang"]));
    expect(p.bang).toEqual([{ id: 5, nguoi: [1, 2] }, { id: 6, nguoi: [3] }]);
    expect(p.muaSau).toMatchObject({ so: 2, batDau: end, luat: s.luatSau, minhChu: null, truyNa: [], diemPhe: { chinh: 0, ta: 0 } });
    expect(p.muaSau.nguoi[2]).toMatchObject({ bang: 5, phe: null, diem: 0, nghieng: 0 });
    expect(p.muaSau.hoSo[2]).toMatchObject({ mac: "long_bao", deo: "minh_chu" });
    expect(p.muaSau.hoSo[4]).toBeUndefined();
  });
});

it("người vào trễ xây nhanh từ 1 tới 3 lần", () => {
  expect([catchUp(5, 5), catchUp(8, 5), catchUp(5, 7), catchUp(1, 5), catchUp(1, 9)]).toEqual([1, 1, 2, 3, 3]);
  expect([medianLevel([]), medianLevel([3, 1, 2]), medianLevel([1, 2, 3, 6])]).toEqual([1, 2, 2.5]);
});

describe("chạy trọn một mùa tua nhanh, 30 người chơi giả", () => {
  /** save = cứ chừng này việc thì lưu ra JSON rồi đọc lại. sleepy = không gọi advance riêng, chỉ để các việc tự kéo lịch chạy. */
  function play(seed: number, save: number, sleepy: boolean): { s: SeasonState; news: SeasonNews[] } {
    const rng = createRng(seed), pick = <T>(l: readonly T[]) => l[Math.floor(rng() * l.length)]!;
    let s = createSeason(START, { tocDo: SEASON.fast }), n = 0;
    const news: SeasonNews[] = [], end = seasonTime(s, 4 * SEASON.week + SEASON.rest), deeds = [...Object.keys(SEASON_DEEDS), "cuop", "cuop", "ha_quan", "ha_quan"] as DeedId[];
    for (let id = 1; id <= 30; id++) seasonJoin(s, id, id % 4 ? id % 4 : null, START);
    for (let t = START; t < end; t += 1 + Math.floor(rng() * 1000)) {
      const id = 1 + Math.floor(rng() * 30), r = rng();
      if (!sleepy) advanceSeason(s, t);
      if (r < 0.8) seasonEvent(s, { loai: pick(deeds), nguoi: id, nan: 1 + Math.floor(rng() * 30), so: pick([undefined, 1, 5, 99, -3, NaN]) }, t);
      else if (r < 0.88) seasonGuildEvent(s, { loai: pick(["giu_danh_son", "giu_cua_ai", "hoc_bi_kip"] as const), bang: 1 + (id % 3), so: rng() * 3 }, t);
      else if (r < 0.92) holdPeak(s, rng() < 0.3 ? null : id, t);
      else if (r < 0.94) seasonJoin(s, id, rng() < 0.3 ? null : 1 + Math.floor(rng() * 5), t);
      else if (r < 0.97) chooseSide(s, rng() < 0.5 ? { nguoi: id } : { bang: 1 + (id % 3) }, rng() < 0.5 ? "chinh" : "ta", t);
      else if (r < 0.98) changeSide(s, rng() < 0.5 ? { nguoi: id } : { bang: 1 + (id % 3) }, t);
      else chooseRule(s, id, pick(SEASON_RULE_IDS), t);
      if (++n % 50 === 0) check(s);
      if (save && n % save === 0) s = JSON.parse(JSON.stringify(s)) as SeasonState;
      news.push(...drainSeason(s));
    }
    advanceSeason(s, end);
    news.push(...drainSeason(s));
    return { s, news };
  }
  it.each([1, 2, 3])("hạt giống %i: đủ các mốc, không số âm hay NaN, JSON hóa giữa chừng ra y hệt", { timeout: 30_000 }, (seed) => {
    const a = play(seed, 0, false), b = play(seed, 7, true);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    const kinds = a.news.map((x) => x.loai);
    expect(a.news.filter((x) => x.loai === "tuan").map((x) => (x as { tuan: number }).tuan)).toEqual([2, 3, 4]);
    for (const k of ["truy_na", "danh_vong", "go_truy_na", "minh_chu", "danh_hieu", "luat"] as const) expect(kinds).toContain(k);
    expect(kinds.filter((k) => k === "het_mua")).toHaveLength(1);
    expect(Object.values(a.s.nguoi).every((m) => m.phe)).toBe(true);
    const v = seasonView(a.s, { id: 3 }, names, seasonTime(a.s, 28.5 * DAY));
    check(v.toi);
    expect(v.hangNguoi.length).toBeGreaterThanOrEqual(20);
    const p = endSeason(a.s, seasonTime(a.s, 29 * DAY));
    check(p.muaSau);
    expect(seasonBoard(p.muaSau, "nguoi").every((r) => r.diem === 0)).toBe(true);
  });
});
