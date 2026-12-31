import { beforeEach, describe, expect, it } from "vitest";
import { BASE_ID, CAMP_ID, CONFIG, MAP, POST_ID, REALM_ROWS, Realm, SITE_LIST, advanceEconomy, arrivalTime, answerInvite, cellAt, countTroops, createGuild, createRng, isWalkable, leaveGuild, requestJoin, upgrade, positionAt, troopsOf, vnAt, STANCE_IDS, type Army, type Camp, type Player, type Point, type SectId } from "../src";

const MIN = 60_000, HOUR = 60 * MIN;
/** 12 giờ trưa giờ Việt Nam: ngoài khung giờ đánh tổng đàn */
const NOON = vnAt(20_800, 12);
const SECTS: SectId[] = ["thieu_lam", "duong_mon", "con_lon"];

const reload = (r: Realm) => {
  const copy = new Realm();
  for (let i = 0; i < REALM_ROWS; i++) copy.load(i, r.row(i));
  copy.start(0, 0);
  return copy;
};
const add = (r: Realm, name: string, sect: SectId = "thieu_lam", now = NOON, seed = 1) => {
  const p = r.join(name, sect, `khoa-${name}`, now, seed) as Player;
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
function stand(r: Realm, p: Player, at: Point, n: number, now: number): Army {
  p.eco.quan = troopsOf(p.sect === "thieu_lam" ? "quyen" : p.sect === "con_lon" ? "khinh" : "am", [Math.max(n, 600), 0, 0]);
  expect(r.march(p.id, 0, at, now)).toBeNull();
  const a = r.armyOf(p.id, 0)!;
  a.phan[0]!.quan = [n, 0, 0];
  a.path = [at]; a.t0 = now; a.state = "dung";
  return a;
}
const total = (p: Player) => countTroops(p.eco.quan) + countTroops(p.eco.thuong) + (p.eco.chua ? countTroops(p.eco.chua.quan) : 0);
const camp = (r: Realm, p: Player, cap: number): Camp => [...r.camps.values()].filter((c) => c.cap === cap && cellAt(c.x, c.z) === cellAt(...p.base)).sort((a, b) => Math.hypot(a.x - p.base[0], a.z - p.base[1]) - Math.hypot(b.x - p.base[0], b.z - p.base[1]))[0]!;
/** Chạy tới khi mọi việc lắng xuống */
const run = (r: Realm, until: number) => { for (let t = r.nextEvent(); t !== null && t <= until; t = r.nextEvent()) r.advance(t); };

let r: Realm;
beforeEach(() => { r = new Realm(); r.start(NOON, 42); });

describe("sơn tặc", () => {
  it("vùng nào cũng có trại, đứng chỗ trống, không dính tổng đàn", () => {
    expect(r.camps.size).toBe(6 * 13 + 3 * 10 + 8);
    for (const c of r.camps.values()) expect(isWalkable(c.x, c.z)).toBe(true);
    for (let i = 0; i < 30; i++) add(r, `Người ${i}`, SECTS[i % 3], NOON, i);
    for (const c of r.camps.values()) for (const p of r.players.values()) expect(Math.hypot(c.x - p.base[0], c.z - p.base[1])).toBeGreaterThanOrEqual(CONFIG.camp.spacing - 0.01);
  });

  it("dẹp trại cấp 1: thắng, có thưởng, không ai chết, rồi tự về nhà", () => {
    const p = add(r, "An"), c = camp(r, p, 1), before = total(p);
    expect(r.march(p.id, 0, { muc: c.id }, NOON)).toBeNull();
    run(r, NOON + HOUR);
    expect(r.armies.size).toBe(0);
    expect(total(p)).toBe(before);
    expect(countTroops(p.eco.thuong)).toBeGreaterThan(0);
    const bao = r.reports.get(p.id)![0]!;
    expect(bao).toMatchObject({ loai: "dep_trai", thang: true, ta: { n0: 600, chet: 0 }, doi: [{ ten: "Sơn tặc", cap: 1, n: 0 }] });
    expect(bao.thuong!.luong).toBeGreaterThan(0);
    expect(bao.ta!.con + bao.ta!.nang).toBe(600);
    expect(p.eco.danhVong).toBe(bao.thuong!.danhVong);
    // Trại mọc lại ở chỗ khác sau 10 phút
    const again = r.camps.get(c.id)!;
    expect(again.lan).toBe(1);
    expect(again.tu - bao.luc).toBe(CONFIG.camp.respawnMs);
    expect(r.march(p.id, 0, { muc: c.id }, bao.luc + MIN)).toBe("muc_tieu_mat");
    expect(r.march(p.id, 0, { muc: c.id }, again.tu)).toBeNull();
  });

  it("đánh trại quá sức thì thua, chạy về, không nhận thưởng", () => {
    const p = add(r, "An"), c = [...r.camps.values()].find((x) => x.cap === 5)!;
    const before = total(p);
    r.march(p.id, 0, { muc: c.id }, NOON);
    let routed = false;
    for (let t = NOON; t < NOON + HOUR; t += 1000) { r.advance(t); if (r.armyOf(p.id, 0)?.thua) routed = true; }
    expect(routed).toBe(true);
    expect(r.reports.get(p.id)![0]).toMatchObject({ thang: false });
    expect(r.reports.get(p.id)![0]!.thuong).toBeUndefined();
    expect(total(p)).toBe(before);
    expect(r.camps.get(c.id)!.lan).toBe(0);
    expect(r.stands.size).toBe(0);
  });

  it("từ trại thứ 21 trong ngày thì thưởng ít đi, sang ngày mới thì lại đủ", () => {
    const p = add(r, "An"), c = camp(r, p, 1);
    const gain = (now: number) => {
      p.eco.quan = troopsOf("quyen", [600, 0, 0]);
      expect(r.march(p.id, 0, { muc: c.id }, now)).toBeNull();
      run(r, now + HOUR / 2);
      return r.reports.get(p.id)![0]!.thuong!.luong;
    };
    const full = gain(NOON);
    p.trai[1] = CONFIG.camp.fullPerDay;
    expect(gain(NOON + HOUR)).toBe(Math.round(full * CONFIG.camp.afterThat));
    expect(gain(NOON + 13 * HOUR)).toBe(full);
  });
});

describe("hai người đánh nhau", () => {
  const setup = (d = 8) => {
    const a = add(r, "An", "thieu_lam", NOON, 1), b = add(r, "Bình", "con_lon", NOON, 2);
    const at = near(MAPSPOT, 0.01);
    const A = stand(r, a, at, 600, NOON), B = stand(r, b, near(at, d), 552, NOON);
    return { a, b, A, B };
  };
  const MAPSPOT: Point = (() => { const g = MAP.regions[0]!; return [g.x, g.z]; })();

  it("đuổi tới sát rồi đánh, bên thua chạy về, thương vong khớp", () => {
    const { a, b, A, B } = setup();
    const before = [total(a) + 600, total(b) + 552];
    expect(r.march(a.id, 0, { muc: B.id }, NOON)).toBeNull();
    r.advance(arrivalTime(A));
    expect([r.armyOf(a.id, 0)!.state, r.armyOf(b.id, 0)!.state]).toEqual(["danh", "danh"]);
    run(r, NOON + HOUR);
    expect(r.armies.size).toBe(0);
    const ra = r.reports.get(a.id)![0]!, rb = r.reports.get(b.id)![0]!;
    expect([ra.thang, rb.thang]).toEqual([true, false]);
    expect(ra.ta!.con + ra.ta!.nang + ra.ta!.chet).toBe(600);
    expect(rb.ta!.chet).toBe(Math.round(552 * 0.05));
    expect(total(a)).toBe(before[0]! - ra.ta!.chet);
    expect(total(b)).toBe(before[1]! - rb.ta!.chet);
    expect(ra.doi![0]).toMatchObject({ ten: "Bình", n0: 552, n: 0 });
    expect(rb.doi![0]).toMatchObject({ ten: "An", n0: 600, n: ra.ta!.con - ra.ta!.nhe });
  });

  it("chặn được quân đang đi đường, và người bị chặn thắng thì đi tiếp", () => {
    const { a, b, B } = setup(20);
    a.eco.quan = troopsOf("quyen", [600, 0, 0]);
    const goal = near([B.path[0]![0], B.path[0]![1]], 40, 3);
    r.armyOf(a.id, 0)!.phan[0]!.quan = [60, 0, 0];
    r.march(b.id, 0, goal, NOON);
    expect(r.march(a.id, 0, { muc: B.id }, NOON + 1000)).toBeNull();
    const meet = arrivalTime(r.armyOf(a.id, 0)!);
    r.advance(meet);
    const [x, y] = [a, b].map((p) => positionAt(r.armyOf(p.id, 0)!, meet));
    expect(Math.hypot(x!.x - y!.x, x!.z - y!.z)).toBeLessThan(CONFIG.combat.reach + 0.6);
    expect(r.armyOf(b.id, 0)!.state).toBe("danh");
    run(r, NOON + HOUR);
    const end = r.armyOf(b.id, 0)!;
    expect(end.state).toBe("dung");
    expect(Math.hypot(end.path[0]![0] - goal[0], end.path[0]![1] - goal[1])).toBeLessThan(1);
  });

  it("mục tiêu đổi hướng thì người đuổi đổi theo, mục tiêu về nhà kịp thì thôi đuổi", () => {
    const { a, b, B } = setup(25);
    r.march(b.id, 0, near(B.path[0]!, 30, 1), NOON);
    r.march(a.id, 0, { muc: B.id }, NOON);
    const first = JSON.stringify(r.armyOf(a.id, 0)!.path);
    r.march(b.id, 0, near(B.path[0]!, 30, 4), NOON + 5000);
    expect(JSON.stringify(r.armyOf(a.id, 0)!.path)).not.toBe(first);
    expect(r.armyOf(a.id, 0)!.muc).toBe(B.id);
    // Dịch nhà của B tới ngay cạnh nó
    b.base = near([positionAt(r.armyOf(b.id, 0)!, NOON + 6000).x, positionAt(r.armyOf(b.id, 0)!, NOON + 6000).z], 2);
    r.recall(b.id, 0, NOON + 6000);
    run(r, NOON + 30_000);
    expect(r.armyOf(b.id, 0)).toBeUndefined();
    expect(r.armyOf(a.id, 0)?.state ?? "ve").toBe("ve");
  });

  it("hai quân đuổi nhau thì gặp nhau, không lặp vô tận", () => {
    const { a, b, A, B } = setup(30);
    expect(r.march(a.id, 0, { muc: B.id }, NOON)).toBeNull();
    expect(r.march(b.id, 0, { muc: A.id }, NOON + 500)).toBeNull();
    let met = 0;
    for (let t = NOON + 1000; t < NOON + 3 * MIN && !met; t += 1000) { r.advance(t); if (r.armyOf(a.id, 0)?.state === "danh" && r.armyOf(b.id, 0)?.state === "danh") met = t; }
    expect(met).toBeGreaterThan(0);
    expect(met - NOON).toBeLessThan(30_000);
  });

  it("người thứ ba nhảy vào trận đang đánh, bên bị hội đồng quay sang đánh tiếp người còn lại", () => {
    const { a, b, B } = setup(5);
    const c = add(r, "Chi", "duong_mon", NOON, 3), C = stand(r, c, near(B.path[0]!, 6, 2), 600, NOON);
    r.march(a.id, 0, { muc: B.id }, NOON);
    r.advance(NOON + 12_000);
    expect(r.armyOf(b.id, 0)!.f).not.toBeNull();
    expect(r.march(c.id, 0, { muc: B.id }, NOON + 12_000)).toBeNull();
    r.advance(arrivalTime(C) + 1500);
    expect(r.battlers().map((x) => x.id)).toEqual([r.armyOf(a.id, 0)?.id, B.id, C.id].filter((x) => r.armies.get(x!)?.f));
    run(r, NOON + HOUR);
    const rb = r.reports.get(b.id)![0]!;
    expect(rb.doi!.map((d) => d.ten).sort()).toEqual(["An", "Chi"]);
    expect(r.reports.get(c.id)![0]!.doi!.map((d) => d.ten)).toEqual(["Bình"]);
    expect(r.fighting).toBe(false);
  });

  it("rút khỏi trận thì có 15 giây không bị chặn lại", () => {
    const { a, b, A, B } = setup(5);
    r.march(a.id, 0, { muc: B.id }, NOON);
    r.advance(arrivalTime(A) + 5000);
    const t = arrivalTime(A) + 5000;
    expect(r.recall(b.id, 0, t)).toBeNull();
    expect(r.armyOf(b.id, 0)).toMatchObject({ state: "ve", f: null, mien: t + CONFIG.combat.escapeMs });
    expect(r.reports.get(b.id)![0]!.thang).toBeNull();
    r.advance(t + 1000);
    expect(r.fighting).toBe(false);
    expect(r.denied(a.id, B.id, t + 1000)).toBe("vua_thoat");
    expect(r.denied(a.id, B.id, t + 16_000)).toBeNull();
  });

  it("không đánh được người mới, và người mới tự đi đánh thì hết được bảo hộ", () => {
    const { a, b, B } = setup();
    b.moi = NOON + HOUR;
    expect(r.march(a.id, 0, { muc: B.id }, NOON)).toBe("dang_bao_ho");
    expect(r.march(b.id, 0, { muc: r.armyOf(a.id, 0)!.id }, NOON)).toBeNull();
    expect(b.moi).toBe(0);
    expect(r.march(a.id, 0, { muc: r.armyOf(a.id, 0)!.id }, NOON)).toBe("quan_minh");
  });
});

describe("công tổng đàn", () => {
  const EVENING = vnAt(20_800, 20, 30);
  it("chỉ trong khung giờ, phá được thì cướp tài nguyên, nhà bị phá dời đi và được bảo hộ", () => {
    const a = add(r, "An", "thieu_lam", NOON, 1), b = add(r, "Bình", "con_lon", NOON, 2);
    a.eco.quan = troopsOf("quyen", [0, 0, 600]);
    b.eco.quan = troopsOf("khinh", [100, 0, 0]);
    b.eco.kho = { luong: 9000, go: 9000, sat: 9000 };
    expect(r.march(a.id, 0, { muc: BASE_ID + b.id }, NOON)).toBe("ngoai_gio");
    const old = b.base, region = cellAt(...old);
    expect(r.march(a.id, 0, { muc: BASE_ID + b.id }, EVENING)).toBeNull();
    r.advance(arrivalTime(r.armyOf(a.id, 0)!) + 1000);
    expect(r.march(b.id, 0, near(b.base, 10), arrivalTime(r.armyOf(a.id, 0)!) + 1000)).toBe("dang_bi_cong");
    run(r, EVENING + HOUR);
    expect(b.base).not.toEqual(old);
    expect(cellAt(...b.base)).toBe(region);
    const thu = r.reports.get(b.id)![0]!, cong = r.reports.get(a.id)![0]!;
    expect(thu).toMatchObject({ loai: "thu", thang: false });
    expect(cong).toMatchObject({ loai: "cong", thang: true });
    expect(cong.thuong).toEqual(thu.mat);
    expect(thu.mat!.luong).toBeGreaterThan(0);
    expect(thu.mat!.luong).toBeLessThanOrEqual(9000 * 0.25 + 50);
    expect(b.eco.cap.tong_dan).toBe(1);
    expect(r.denied(a.id, BASE_ID + b.id, thu.luc + 1000)).toBe("dang_bao_ho");
    expect(b.bao).toBe(thu.luc + CONFIG.siege.shieldMs);
  });
  it("giữ được nhà thì không mất gì ngoài quân", () => {
    const a = add(r, "An", "thieu_lam", NOON, 1), b = add(r, "Bình", "duong_mon", NOON, 2), old = b.base;
    a.eco.quan = troopsOf("quyen", [300, 0, 0]);
    r.march(a.id, 0, { muc: BASE_ID + b.id }, EVENING);
    run(r, EVENING + HOUR);
    expect(b.base).toEqual(old);
    expect(r.reports.get(b.id)![0]).toMatchObject({ loai: "thu", thang: true });
    expect(r.reports.get(b.id)![0]!.mat).toBeUndefined();
  });
});

describe("bẫy và do thám", () => {
  it("Đường Môn đặt tối đa 3 bẫy gần nhà, phái khác không đặt được", () => {
    const d = add(r, "Đường", "duong_mon", NOON, 1), t = add(r, "An", "thieu_lam", NOON, 2);
    expect(r.setTrap(t.id, t.base, NOON)).toBe("phai_khong_co_bay");
    expect(r.setTrap(d.id, [d.base[0] > 128 ? d.base[0] - 60 : d.base[0] + 60, d.base[1]], NOON)).toMatch(/bay_qua_xa|khong_toi_duoc/);
    for (let i = 0; i < 3; i++) expect(r.setTrap(d.id, near(d.base, 8, i * 2), NOON)).toBeNull();
    expect(r.setTrap(d.id, near(d.base, 8), NOON)).toBe("het_bay");
    r.advance(NOON + CONFIG.trap.lifeMs);
    expect(r.traps).toEqual([]);
  });

  it("đi qua bẫy thì mất 4% quân, chậm 30% trong 20 giây, bẫy mất; người đi không biết trước", () => {
    const d = add(r, "Đường", "duong_mon", NOON, 1), t = add(r, "An", "thieu_lam", NOON, 2);
    const from = near(d.base, 5), army = stand(r, t, from, 600, NOON);
    const goal = near(from, 18, 2), mid: Point = [(from[0] + goal[0]) / 2, (from[1] + goal[1]) / 2];
    expect(r.setTrap(d.id, mid, NOON - CONFIG.trap.armMs)).toBeNull();
    expect(r.visibleTraps(t.id)).toEqual([]);
    expect(r.visibleTraps(d.id)).toHaveLength(1);
    r.march(t.id, 0, goal, NOON);
    const plain = arrivalTime(army);
    r.advance(NOON + 17_000);
    expect(r.traps).toEqual([]);
    expect(army.phan[0]!.quan[0]).toBe(576);
    expect(army.speed).toBeCloseTo(0.35);
    expect(countTroops(t.eco.thuong) + countTroops(t.eco.quan)).toBe(24);
    r.advance(NOON + 45_000);
    expect(army.speed).toBe(0.5);
    // Chậm 30% trong 20 giây thì trễ đúng 6 giây
    run(r, NOON + HOUR);
    expect(army.t0 - plain).toBeGreaterThan(5900);
    expect(army.t0 - plain).toBeLessThan(6100);
    expect(r.reports.get(t.id)![0]!.loai).toBe("bay");
    expect(r.reports.get(d.id)![0]).toMatchObject({ loai: "bay", thang: true });
  });

  it("bẫy cần 30 giây mới có hiệu lực, nổ rồi phải chờ 10 phút mới đặt được cái thay thế", () => {
    const d = add(r, "Đường", "duong_mon", NOON, 1), t = add(r, "An", "thieu_lam", NOON, 2);
    const from = near(d.base, 5), army = stand(r, t, from, 600, NOON), goal = near(from, 18, 2), mid: Point = [(from[0] + goal[0]) / 2, (from[1] + goal[1]) / 2];
    // Đặt ngay trước mặt quân đang đi thì không kịp
    r.march(t.id, 0, goal, NOON);
    expect(r.setTrap(d.id, mid, NOON)).toBeNull();
    run(r, NOON + 5 * 60_000);
    expect([r.traps.length, army.phan[0]!.quan[0]]).toEqual([1, 600]);
    // Đi ngược lại thì trúng
    const back = NOON + 5 * 60_000;
    for (let i = 0; i < 2; i++) expect(r.setTrap(d.id, near(d.base, 8, 3 + i * 2), back)).toBeNull();
    r.march(t.id, 0, from, back);
    run(r, back + 60_000);
    expect([r.traps.length, army.phan[0]!.quan[0]]).toEqual([2, 576]);
    const boom = d.nap![0]! - CONFIG.trap.reloadMs;
    expect(boom).toBeGreaterThan(back);
    expect(r.setTrap(d.id, near(d.base, 8), back + 60_000)).toBe("bay_dang_nap");
    expect(r.setTrap(d.id, near(d.base, 8), boom + CONFIG.trap.reloadMs - 1)).toBe("bay_dang_nap");
    expect(r.setTrap(d.id, near(d.base, 8), boom + CONFIG.trap.reloadMs)).toBeNull();
    expect(r.setTrap(d.id, near(d.base, 8), boom + CONFIG.trap.reloadMs)).toBe("het_bay");
  });

  it("quân đang được bảo hộ đi qua bẫy thì không sao, tự bỏ bảo hộ giữa đường thì dính", () => {
    const d = add(r, "Đường", "duong_mon", NOON, 1), t = add(r, "An", "thieu_lam", NOON, 2), v = add(r, "Bình", "thieu_lam", NOON, 3);
    t.moi = NOON + HOUR;
    t.eco.cap.tong_dan = 8;
    const from = near(d.base, 5), army = stand(r, t, from, 600, NOON), goal = near(from, 18, 2), mid: Point = [(from[0] + goal[0]) / 2, (from[1] + goal[1]) / 2];
    r.setTrap(d.id, mid, NOON - CONFIG.trap.armMs);
    r.march(t.id, 0, goal, NOON);
    run(r, NOON + 60_000);
    expect([r.traps.length, army.phan[0]!.quan[0]]).toEqual([1, 600]);
    r.march(t.id, 0, from, NOON + 60_000);
    stand(r, v, near(v.base, 5), 100, NOON + 60_000);
    t.eco.quan = troopsOf("quyen", [10, 0, 0]);
    expect(r.march(t.id, 1, { muc: v.id * 8 }, NOON + 61_000)).toBeNull();
    expect(t.moi).toBe(0);
    r.advance(NOON + 2 * 60_000);
    expect([r.traps.length, army.phan[0]!.quan[0]]).toEqual([0, 576]);
  });

  it("do thám thấy bẫy, thấy quân ở nhà và tài nguyên", () => {
    const d = add(r, "Đường", "duong_mon", NOON, 1), t = add(r, "An", "thieu_lam", NOON, 2);
    r.setTrap(d.id, near(d.base, 6), NOON);
    expect(r.scout(t.id, { muc: BASE_ID + d.id }, NOON)).toBeNull();
    expect(r.scout(t.id, d.base, NOON)).toBeNull();
    expect(r.scout(t.id, d.base, NOON)).toBe("het_tham_tu");
    expect(r.visibleTraps(t.id)).toHaveLength(0);
    run(r, NOON + 10 * MIN);
    expect(r.visibleTraps(t.id)).toHaveLength(1);
    const bao = r.reports.get(t.id)!.find((x) => x.tham?.quan)!;
    expect(bao.tham).toMatchObject({ bay: 1, cap: 1 });
    expect(countTroops(bao.tham!.quan!)).toBe(600);
  });
});

it("ngủ bao lâu, thức lúc nào cũng ra kết quả giống hệt, kể cả đang giữa trận đánh, tranh danh sơn hay Đạo Kinh Đêm", { timeout: 60_000 }, () => {
  // Tối thứ ba, để vừa có khung giờ tranh đoạt vừa có Đạo Kinh Đêm
  const rng = createRng(11), luck = createRng(12), start = vnAt(20_802, 19, 40);
  const awake = new Realm();
  let sleepy = new Realm();
  const both = (f: (r: Realm) => unknown) => expect(f(sleepy)).toEqual(f(awake));
  both((r) => r.start(start, 7));
  for (let i = 1; i <= 18; i++) both((r) => { const p = add(r, `Người ${i}`, SECTS[i % 3], start, i); p.eco.quan = troopsOf("quyen", i % 3 ? [2000, 500, 100] : [60, 0, 0]); p.eco.cap.tong_dan = 3; return p.base; });
  // Bốn bang, mỗi bang bốn người. Hai người còn lại đứng ngoài
  for (let i = 1; i <= 16; i++) both((r) => (i <= 4 ? r.bang(start, (s) => createGuild(s, i, `Bang ${"ABCD"[i - 1]}`, `B${"ABCD"[i - 1]}`, start)) : r.invite(1 + ((i - 1) % 4), `Người ${i}`, start) ?? r.bang(start, (s) => answerInvite(s, i, 1 + ((i - 1) % 4), true, start))));
  const dump = (now: number) => (r: Realm) => {
    for (const p of r.players.values()) advanceEconomy(p.eco, now);
    return Array.from({ length: REALM_ROWS }, (_, i) => JSON.parse(r.row(i)));
  };
  const seen = new Set<string>();
  let now = start;
  for (let step = 0; step < 420; step++) {
    const until = now + Math.floor(rng() * 38_000);
    // Bản thức: chạy từng giây. Bản ngủ: chỉ dậy khi có lệnh, và mỗi lần dậy đều đọc lại từ ổ đĩa
    for (; now < until; now += 1000) awake.advance(now);
    now = until;
    sleepy = reload(sleepy);
    const id = 1 + Math.floor(rng() * 18), k = rng(), spot: Point = [rng() * MAP.size, rng() * MAP.size];
    const pick = <T,>(m: Iterable<T>) => { const l = [...m]; return l[Math.floor(rng() * l.length)]; };
    const foe = pick([...awake.armies.keys()].sort((a, b) => a - b)) ?? 9999;
    const target = k < 0.35 ? foe : k < 0.5 ? BASE_ID + 1 + Math.floor(rng() * 18) : CAMP_ID + Math.floor(rng() * 116);
    const post = POST_ID + SITE_LIST[Math.floor(rng() * SITE_LIST.length)]!.id, j = rng(), note = (what: string) => (e: string | null) => { seen.add(what + (e ?? "")); return e; };
    if (j < 0.4) both((r) => r.advance(now)); // mấy lệnh dưới đây đọc trạng thái trước khi ra lệnh
    if (j < 0.1) both((r) => note("diem")(r.march(id, 0, { muc: post }, now)));
    else if (j < 0.15) both((r) => note("hoi")(r.gather(id, 0, j < 0.13 ? post : CAMP_ID + Math.floor(j * 700), 3, now)));
    else if (j < 0.27) both((r) => { const l = r.rallies.list[0]; return l ? note("gop")(r.joinRally(1 + ((id * 4 + l.guild - 1) % 16), 0, l.id, now)) : null; });
    else if (j < 0.34) both((r) => { const b = r.night.books.filter((b) => b.at === "gia")[id % 3]; return b ? note("sach")(r.march(id, 0, { muc: BASE_ID + b.id, lay: true }, now)) : null; });
    else if (j < 0.4) both((r) => {
      r.manage(id, now, (e) => upgrade(e, "nong_trang", now));
      const g = r.guilds.guilds[r.guildId(id) ?? 0], friend = g?.members.find((m) => m.id !== id);
      return note("nho")(r.askHelp(id, "nong_trang", now)) ?? (friend && note("giup")(r.help(friend.id, null, now)));
    });
    else if (j < 0.42) both((r) => note("noi")(r.talk(id, j < 0.41 ? "bang" : "the_gioi", `Câu số ${step}`, now)));
    else if (j < 0.425) both((r) => note("roi")(r.bang(now, (s) => leaveGuild(s, id, now)) ?? r.bang(now, (s) => requestJoin(s, id, 1, now))));
    else if (k < 0.6) both((r) => { const e = r.march(id, 0, { muc: target }, now); seen.add(e ?? "danh"); return e; });
    else if (k < 0.75) both((r) => r.march(id, 0, spot, now));
    else if (k < 0.8) both((r) => { const e = r.recall(id, 0, now); seen.add(e ?? "rut"); return e; });
    else if (k < 0.93) both((r) => { const who = 1 + ((id * 3) % 18), [x, z] = r.players.get(who)!.base, e = r.setTrap(who, [x + Math.cos(until) * 7, z + Math.sin(until) * 7], now); seen.add(e ?? "bay"); return e; });
    else both((r) => r.scout(id, { muc: target }, now));
    // Có lời mời luận võ thì có lúc một bên chốt thế, có lúc cả hai, có lúc không ai
    for (const army of awake.duels.filter((d) => d.xong === null).flatMap((d) => d.ben.map((b) => b.id))) {
      const the = [0, 1, 2].map(() => STANCE_IDS[Math.floor(luck() * 3)]!);
      if (luck() < 0.7) both((r) => { const e = r.pickStance(Math.floor(army / 8), army % 8, the, now); seen.add(e ?? "chon_the"); return e; });
    }
    both(dump(now));
    for (const p of awake.players.values()) expect(countTroops(p.eco.quan)).toBeGreaterThanOrEqual(0);
    for (const list of awake.reports.values()) for (const b of list) { seen.add(b.loai + b.thang); if (b.luan) seen.add(`luan${b.luan.thang}`); }
  }
  for (const k of ["danh", "rut", "bay", "giao_tranhtrue", "giao_tranhfalse", "dep_traitrue", "congtrue", "thufalse", "baytrue", "do_thamnull", "chon_the", "luantrue", "diem", "hoi", "gop", "sach", "nho", "giup", "noi", "roi", "danh_sontrue", "danh_sonfalse", "su_kientrue"]) expect([...seen]).toContain(k);
});
