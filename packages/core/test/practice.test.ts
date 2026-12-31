import { beforeEach, describe, expect, it } from "vitest";
import {
  CONFIG, DUEL, MAP, MARTIALS, REALM_ROWS, Realm, armyMartial, arrivalTime, cellAt, countTroops, createRng, healPlan, heroMods, isBigQuest, isWalkable, leadPower, meridianEffect, newMeridians, slotsOf, troopsOf, vnAt,
  type Army, type MartialId, type Player, type Point, type SectId, type Stances,
} from "../src";

/** Võ học, kinh mạch và luận võ trong thế giới thật. */

const MIN = 60_000, HOUR = 60 * MIN, NOON = vnAt(20_800, 12);
const CCC: Stances = ["cuong", "cuong", "cuong"], NNN: Stances = ["nhu", "nhu", "nhu"];
const SPOT: Point = [MAP.regions[0]!.x, MAP.regions[0]!.z];

const rows = (r: Realm) => Array.from({ length: REALM_ROWS }, (_, i) => r.row(i));
const reload = (r: Realm, edit: (json: string) => string = (s) => s) => {
  const copy = new Realm();
  rows(r).forEach((s, i) => copy.load(i, edit(s)));
  copy.start(0, 0);
  return copy;
};
const add = (r: Realm, name: string, sect: SectId = "thieu_lam", seed = 1) => {
  const p = r.join(name, sect, `khoa-${name}`, NOON, seed) as Player;
  p.moi = 0;
  return p;
};
const near = (p: Point, d: number, from = 0): Point => {
  for (let a = from; a < from + 40; a++) {
    const q: Point = [p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d];
    if (cellAt(...q) === cellAt(...p) && isWalkable(p[0] + Math.cos(a) * d * 0.5, p[1] + Math.sin(a) * d * 0.5)) return q;
  }
  throw new Error("không có chỗ");
};
/** Đặt quân đứng sẵn một chỗ, khỏi chờ đi đường */
function stand(r: Realm, p: Player, at: Point, n: number, now = NOON, slot = 0): Army {
  p.eco.quan = troopsOf("quyen", [Math.max(n, 600), 0, 0]);
  expect(r.march(p.id, slot, at, now)).toBeNull();
  const a = r.armyOf(p.id, slot)!;
  a.phan[0]!.quan = [n, 0, 0];
  a.path = [at]; a.t0 = now; a.state = "dung";
  return a;
}
const run = (r: Realm, until: number) => { for (let t = r.nextEvent(); t !== null && t <= until; t = r.nextEvent()) r.advance(t); };
/** Có sẵn hai hiệp khách, mười điểm Tàng Kinh Các và mấy món đã học */
function master(p: Player, ...hoc: MartialId[]): Player {
  p.eco.hiepKhach = [{ id: "thach_tam", cap: 5, kinhNghiem: 0 }, { id: "moc_an", cap: 1, kinhNghiem: 0 }];
  p.eco.cap.tang_kinh = 5;
  p.vo.hoc = hoc;
  return p;
}

let r: Realm;
beforeEach(() => { r = new Realm(); r.start(NOON, 42, 77); });

describe("võ học và kinh mạch theo quân ra trận", () => {
  it("phần cộng gồm hiệp khách, võ học, kinh mạch; trình duyệt tính ra đúng số của máy chủ", () => {
    const p = master(add(r, "An"), "hieu_chung", "dam_thuy", "dong_tru", "tao_diep");
    expect(r.equip(p.id, "thach_tam", 0, "hieu_chung", NOON)).toBeNull();
    expect(r.equip(p.id, "thach_tam", 1, "dam_thuy", NOON)).toBeNull();
    expect(r.equip(p.id, "thach_tam", 2, "dong_tru", NOON)).toBeNull();
    expect(r.equip(p.id, "moc_an", 1, "tao_diep", NOON)).toBeNull();
    expect(r.meridian(p.id, "cong", 3, NOON)).toBeNull();
    const [chu, dong] = p.eco.hiepKhach, part = stand(r, p, near(p.base, 6), 300).phan[0]!;
    const vo = armyMartial(slotsOf(p.vo, "thach_tam"), slotsOf(p.vo, "moc_an")).mods, mach = meridianEffect(p.mach).mods, hk = heroMods(chu!, dong!);
    expect(part.tuong).toEqual(["thach_tam", "moc_an"]);
    for (const k of ["cong", "thu", "mau", "giam", "tuyetKy"] as const) expect(part.mods[k]).toBeCloseTo(vo[k] + mach[k] + hk[k], 9);
    expect(part.mods).toEqual(leadPower(p, chu!, dong!).mods);
    expect(part.tauHoa).toBe(false);
  });

  it("ghép trái tính thì cả quân đi đánh lẫn quân giữ nhà đều dễ tẩu hỏa nhập ma", () => {
    const p = master(add(r, "An"), "hieu_chung", "tao_diep", "da_vu"), q = add(r, "Bình", "con_lon", 2);
    p.vo.o.thach_tam = ["hieu_chung", "tao_diep", "da_vu", null];
    expect(stand(r, p, near(p.base, 6), 300).phan[0]!.tauHoa).toBe(true);
    r.recall(p.id, 0, NOON);
    run(r, NOON + 5 * MIN);
    const night = vnAt(20_800, 20), army = stand(r, q, near(p.base, 6), 600, night);
    expect(r.march(q.id, 0, { muc: 10_000 + p.id }, night)).toBeNull();
    r.advance(arrivalTime(army));
    expect([...r.stands.values()][0]!.f.tauHoa).toBe(true);
  });

  it("hiệp khách đang ở ngoài thì không đổi được võ học, về nhà rồi thì được", () => {
    const p = master(add(r, "An"), "hieu_chung", "dam_thuy");
    p.vo.o.thach_tam = ["hieu_chung", null, null, null];
    stand(r, p, near(p.base, 6), 300);
    expect(r.equip(p.id, "thach_tam", 1, "dam_thuy", NOON)).toBe("hiep_khach_di_vang");
    expect(r.equip(p.id, "thach_tam", 0, null, NOON)).toBe("hiep_khach_di_vang");
    r.recall(p.id, 0, NOON);
    run(r, NOON + 5 * MIN);
    expect(r.equip(p.id, "thach_tam", 1, "dam_thuy", NOON + 5 * MIN)).toBeNull();
    expect(r.equip(p.id, "thach_tam", 0, null, NOON + 5 * MIN)).toBeNull();
    expect(p.vo.o.thach_tam).toEqual([null, "dam_thuy", null, null]);
  });

  it("học cần đủ mảnh và đủ cấp Tàng Kinh Các; điểm kinh mạch theo cấp nhà", () => {
    const p = add(r, "An");
    p.vo.manh.tao_diep = 10;
    expect(r.learn(p.id, "tao_diep", NOON)).toBe("tang_kinh_thap");
    p.eco.cap.tang_kinh = 2;
    expect(r.learn(p.id, "tao_diep", NOON)).toBeNull();
    expect(p.vo).toEqual({ hoc: ["tao_diep"], manh: {}, o: {} });
    expect(r.meridian(p.id, "hanh", 4, NOON)).toBe("het_diem");
    expect(r.meridian(p.id, "hanh", 3, NOON)).toBeNull();
    expect(r.meridian(p.id, null, 0, NOON)).toBeNull();
    expect(p.mach).toEqual({ ...newMeridians(), tay: NOON });
  });

  it("kinh mạch làm Y Quán chữa nhanh hơn và dính bẫy mất ít quân hơn", () => {
    const d = add(r, "Đường", "duong_mon"), p = master(add(r, "An", "thieu_lam", 2));
    p.eco.cap.tong_dan = 10; p.eco.cap.tang_kinh = 10;
    p.eco.thuong = troopsOf("quyen", [100, 0, 0]);
    const cu = healPlan(p.eco, 100).ms;
    r.meridian(p.id, "thu", 12, NOON);
    r.meridian(p.id, "hanh", 8, NOON);
    const { chuaThuong, giamBay } = meridianEffect({ cong: 0, thu: 12, hanh: 8 }).perks;
    expect(chuaThuong + giamBay).toBeGreaterThan(0);
    expect(healPlan(p.eco, 100).ms).toBe(Math.round(cu / (1 + chuaThuong)));
    r.meridian(p.id, null, 0, NOON);
    expect(healPlan(p.eco, 100).ms).toBe(cu);
    p.mach = { cong: 0, thu: 0, hanh: 12, tay: null };
    p.eco.thuong = troopsOf("quyen", [0, 0, 0]);
    const from = near(d.base, 5), army = stand(r, p, from, 5000), goal = near(from, 18, 2);
    r.setTrap(d.id, [(from[0] + goal[0]) / 2, (from[1] + goal[1]) / 2], NOON - CONFIG.trap.armMs);
    r.march(p.id, 0, goal, NOON);
    r.advance(NOON + 17_000);
    expect(r.traps).toEqual([]);
    expect(army.phan[0]!.quan[0]).toBe(5000 - Math.round(5000 * CONFIG.trap.damage * (1 - meridianEffect(p.mach).perks.giamBay)));
  });
});

describe("mảnh võ học", () => {
  /** Dẹp nhiều trại cùng cấp, trả về số lần được mảnh */
  const farm = (p: Player, cap: number, times: number) => {
    let dem = 0;
    for (let i = 0, now = NOON; i < times; i++, now += 30 * MIN) {
      const c = [...r.camps.values()].find((x) => x.tu <= now && x.cap >= 1)!;
      c.cap = cap;
      const a = stand(r, p, near([c.x, c.z], 3), 200_000, now);
      expect(r.march(p.id, 0, { muc: c.id }, now)).toBeNull();
      r.advance(arrivalTime(a));
      while (a.f) r.advance(r.nextEvent()!);
      const bao = r.reports.get(p.id)![0]!;
      expect(bao).toMatchObject({ loai: "dep_trai", thang: true });
      if (bao.manh) { dem++; expect(bao.manh.so).toBe(1); }
      run(r, now + 25 * MIN);
      p.trai[1] = 0;
    }
    return dem;
  };
  it("trại từ cấp 6 mới rơi, báo cáo ghi rõ, và mảnh vào kho", () => {
    const p = add(r, "An");
    expect(farm(p, 5, 10)).toBe(0);
    const dem = farm(p, 7, 30);
    expect(dem).toBeGreaterThan(3);
    expect(dem).toBeLessThan(25);
    expect(Object.values(p.vo.manh).reduce((s, x) => s + x, 0)).toBe(dem);
    for (const id in p.vo.manh) expect(MARTIALS[id as MartialId].bac).toBe(1);
  });
  it("quá 20 trại trong ngày thì không rơi nữa", () => {
    const p = add(r, "An");
    const c = [...r.camps.values()][0]!;
    c.cap = 10;
    p.trai = [20_800, CONFIG.camp.fullPerDay];
    const a = stand(r, p, near([c.x, c.z], 3), 500_000);
    r.march(p.id, 0, { muc: c.id }, NOON);
    r.advance(arrivalTime(a));
    while (a.f) r.advance(r.nextEvent()!);
    expect(r.reports.get(p.id)![0]!.thang).toBe(true);
    expect(p.vo.manh).toEqual({});
  });
  it("thưởng lớn của Kỳ Nhân kèm 5 mảnh, có báo cáo; việc thường thì không", () => {
    const p = add(r, "An");
    for (let i = 0; i < 10; i++) {
      p.eco.viec.dang = { loai: "do_tham", can: 1 };
      p.eco.viec.tienDo = 1;
      p.eco.viec.luot = 5;
      const big = isBigQuest(p.eco);
      expect(r.claim(p.id, NOON)).toBeNull();
      expect(Object.values(p.vo.manh)).toEqual(big ? [5] : []);
    }
    expect(r.reports.get(p.id)).toMatchObject([{ loai: "su_kien", manh: { so: 5 } }]);
    p.eco.viec.tienDo = 0;
    expect(r.claim(p.id, NOON)).toBe("viec_chua_xong");
  });
  it("danh sơn và bí kíp mùa gọi thẳng: bí kíp cho đủ mảnh Tuyệt học", () => {
    const p = add(r, "An");
    expect(r.fragments(p.id, "danh_son")).toMatchObject({ so: 3 });
    const m = r.fragments(p.id, "bi_kip", 1)!;
    expect(MARTIALS[m.mon].bac).toBe(3);
    expect(r.learn(p.id, m.mon, NOON)).toBeNull();
  });
});

describe("luận võ giữa trận", () => {
  /** An 600 quân đi đánh Bình 500 quân đang đứng yên: Bình yếu hơn */
  const clash = (na = 600, nb = 500) => {
    const a = add(r, "An", "thieu_lam", 1), b = add(r, "Bình", "thieu_lam", 2);
    const A = stand(r, a, SPOT, na), B = stand(r, b, near(SPOT, 6), nb);
    r.march(a.id, 0, { muc: B.id }, NOON);
    const t = arrivalTime(A);
    r.advance(t);
    return { a, b, A, B, t };
  };

  it("trận nổ ra ngay, bên yếu được mời, hai bên cùng được báo", () => {
    const { a, b, A, B, t } = clash();
    expect([A.state, B.state]).toEqual(["danh", "danh"]);
    expect(r.duels).toMatchObject([{ ben: [{ id: B.id, the: null }, { id: A.id, the: null }], han: t + DUEL.pickMs, xong: null }]);
    expect([...r.news.luan].sort()).toEqual([a.id, b.id]);
    r.advance(t + 5000);
    expect(A.f!.n).toBeLessThan(600);
  });

  it("bên thắng mạnh thêm 5% công tới hết trận, báo cáo hai bên đều ghi", () => {
    const { a, b, A, B, t } = clash(), cong = [A.f!.cong, B.f!.cong];
    expect(r.pickStance(b.id, 0, NNN, t + 1000)).toBeNull();
    expect(r.pickStance(b.id, 0, CCC, t + 1000)).toBe("da_chon");
    expect(r.pickStance(b.id, 1, CCC, t + 1000)).toBe("khong_trong_luan_vo");
    expect(B.f!.cong).toBe(cong[1]);
    expect(r.pickStance(a.id, 0, CCC, t + 2000)).toBeNull();
    expect([A.f!.cong, B.f!.cong]).toEqual([cong[0], cong[1]! * 1.05]);
    run(r, NOON + HOUR);
    expect(r.duels).toEqual([]);
    expect(r.reports.get(b.id)![0]!.luan).toEqual({ thang: true, ta: NNN, dich: CCC });
    expect(r.reports.get(a.id)![0]!.luan).toEqual({ thang: false, ta: CCC, dich: NNN });
  });

  it("đã thách mà bên kia không chọn thì hết giờ hệ thống chọn thay; không ai thách thì bỏ qua", () => {
    const { a, b, A, t } = clash();
    r.pickStance(b.id, 0, NNN, t + 1000);
    r.advance(t + DUEL.pickMs);
    expect(r.duels[0]).toMatchObject({ xong: t + DUEL.pickMs, ben: [{ may: false }, { id: A.id, may: true }] });
    expect(r.pickStance(a.id, 0, NNN, t + DUEL.pickMs)).toBe("het_gio");
    r = new Realm();
    r.start(NOON, 42, 77);
    const k = clash(), cong = [k.A.f!.cong, k.B.f!.cong];
    r.pickStance(k.a.id, 0, NNN, k.t + 1000);
    r.advance(k.t + DUEL.pickMs);
    expect(r.duels).toEqual([]);
    expect([k.A.f!.cong, k.B.f!.cong]).toEqual(cong);
    run(r, NOON + HOUR);
    expect(r.reports.get(k.a.id)![0]).not.toHaveProperty("luan");
  });

  it("mỗi đạo quân chỉ một lần trong một trận, và rút quân thì lời mời hết hiệu lực", () => {
    const { b, B, t } = clash();
    const c = add(r, "Cúc", "thieu_lam", 3), C = stand(r, c, near(B.path[0]!, 4), 700, t), first = r.duels[0]!;
    expect(r.march(c.id, 0, { muc: B.id }, t)).toBeNull();
    r.advance(arrivalTime(C));
    expect(C.state).toBe("danh");
    expect(r.duels).toEqual([first]);
    r.advance(t + DUEL.pickMs);
    expect(r.duels).toEqual([]);

    r = new Realm();
    r.start(NOON, 42, 77);
    const k = clash();
    expect(r.recall(k.b.id, 0, k.t + 3000)).toBeNull();
    expect(r.duels).toEqual([]);
    expect(b.id).toBe(k.b.id);
  });

  it("đánh trại hay công nhà thì không có luận võ", () => {
    const p = add(r, "An"), c = [...r.camps.values()].find((x) => x.cap === 1)!;
    const a = stand(r, p, near([c.x, c.z], 3), 600);
    r.march(p.id, 0, { muc: c.id }, NOON);
    r.advance(arrivalTime(a));
    expect([r.fighting, r.duels]).toEqual([true, []]);
  });
});

it("ngủ hay thức cũng ra kết quả giống hệt, kể cả khi đang chờ chọn thế", () => {
  const play = (sleepy: boolean, cat: number) => {
    let w = new Realm();
    w.start(NOON, 42, 77);
    r = w;
    const a = master(add(w, "An", "thieu_lam", 1), "hieu_chung", "tao_diep", "da_vu"), b = add(w, "Bình", "thieu_lam", 2);
    a.vo.o.thach_tam = ["hieu_chung", "tao_diep", "da_vu", null];
    const A = stand(w, a, SPOT, 600), B = stand(w, b, near(SPOT, 6), 500);
    w.march(a.id, 0, { muc: B.id }, NOON);
    const t = arrivalTime(A);
    w.advance(t + 2000);
    w.pickStance(b.id, 0, NNN, t + 2000);
    if (!sleepy) for (let s = t + 2000; s < t + 30 * MIN; s += 700) w.advance(s);
    else { w.advance(t + cat); w = reload(w); }
    w.advance(t + 30 * MIN);
    return rows(w);
  };
  const awake = play(false, 0), rng = createRng(5);
  expect(awake.join()).toContain('"luan":{"thang"');
  for (let i = 0; i < 6; i++) expect(play(true, 2000 + rng() * 60_000)).toEqual(awake);
});

it("bản lưu cũ chưa có võ học, kinh mạch, luận võ thì tự khởi tạo", () => {
  const p = add(r, "An");
  stand(r, p, near(p.base, 6), 300);
  const old = reload(r, (s) => {
    const o = JSON.parse(s);
    for (const x of o.nguoi ?? []) { delete x.vo; delete x.mach; delete x.eco.tocChua; }
    for (const x of o.quan ?? []) for (const f of x.phan) delete f.tauHoa;
    delete o.bi; delete o.luan;
    return JSON.stringify(o);
  });
  const q = old.players.get(p.id)!;
  expect([q.vo, q.mach, q.eco.tocChua, old.duels]).toEqual([{ hoc: [], manh: {}, o: {} }, newMeridians(), 1, []]);
  expect(old.recall(p.id, 0, NOON)).toBeNull();
  old.advance(NOON + HOUR);
  expect(countTroops(q.eco.quan)).toBe(300);
});
