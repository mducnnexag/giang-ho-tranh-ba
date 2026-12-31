import { describe, expect, it } from "vitest";
import { NO_MODS, TROOP_IDS, addMods, casualties, countTroops, createRng, defeated, makeFighter, share, tick, troopsOf, type Fighter, type SectId, type TroopId, type Troops } from "../src";

const army = (n: number, he: TroopId, sect: SectId | null = null, mods = NO_MODS) => makeFighter([{ sect, quan: troopsOf(he, [n, 0, 0]), mods }]);

function fight(a: Fighter, b: Fighter) {
  const all = new Map([[1, a], [2, b]]);
  let t = 0;
  while (!defeated(a) && !defeated(b) && t < 3600) {
    tick(all, [{ from: 1, to: 2, ground: 1 }, { from: 2, to: 1, ground: 1 }]);
    t++;
  }
  return { t, a: a.n / a.n0, b: b.n / b.n0 };
}
const near = (x: number, want: number, by: number) => expect(Math.abs(x - want), `${x} so với ${want}`).toBeLessThanOrEqual(by);

describe("khớp bảng mô phỏng ở mục 3.5 của spec", () => {
  it.each([[1000, 75], [5000, 113], [20000, 161]])("%i quân ngang sức đánh %i giây", (n, s) => {
    const r = fight(army(n, "quyen"), army(n * 0.999, "quyen"));
    near(r.t, s, 1);
    expect(Math.max(r.a, r.b)).toBeLessThan(0.06);
  });
  it.each([[4000, 47, 0.51], [2500, 27, 0.81]])("5.000 gặp %i", (n, s, left) => {
    const r = fight(army(5000, "quyen"), army(n, "quyen"));
    near(r.t, s, 1);
    near(r.a, left, 0.01);
  });
  const TL = () => army(5000, "quyen", "thieu_lam"), CL = (n = 4600) => army(n, "khinh", "con_lon"), DM = () => army(5000, "am", "duong_mon");
  it("mỗi phái thắng một phái và thua một phái", () => {
    let r = fight(TL(), CL());
    near(r.t, 39, 1); near(r.a, 0.57, 0.01);
    r = fight(CL(), DM());
    near(r.t, 51, 1); near(r.a, 0.26, 0.01);
    r = fight(CL(4600 * 0.96), DM());
    near(r.t, 63, 1); near(r.a, 0.14 / 0.96, 0.02);
    r = fight(DM(), TL());
    near(r.t, 64, 1); near(r.a, 0.25, 0.01);
  });
});

describe("đánh hội đồng và phần cộng thêm", () => {
  it("người thứ ba nhảy vào thì bên bị hội đồng thua nhanh hơn", () => {
    const run = (helpers: number) => {
      const all = new Map([[1, army(3000, "quyen")], [2, army(3000, "quyen")], [3, army(3000, "quyen")]]);
      let t = 0;
      for (; !defeated(all.get(2)!) && !defeated(all.get(1)!) && t < 500; t++)
        tick(all, [{ from: 1, to: 2, ground: 1 }, { from: 2, to: 1, ground: 1 }, ...(helpers && t > 20 ? [{ from: 3, to: 2, ground: 1 as const }] : [])]);
      return { t, left: all.get(1)!.n };
    };
    expect(run(1).t).toBeLessThan(run(0).t * 0.75);
    expect(run(1).left).toBeGreaterThan(1200);
  });
  it("chỉ số cộng thêm có tác dụng, và giảm sát thương có trần", () => {
    const buff = { ...NO_MODS, cong: 0.1 };
    expect(fight(army(5000, "am", null, buff), army(5000, "am")).a).toBeGreaterThan(0.2);
    expect(addMods(buff, buff, { ...NO_MODS, toc: 0.3 })).toEqual({ ...NO_MODS, cong: 0.2, toc: 0.3 });
    const wall = (giam: number) => fight(army(1000, "quyen"), army(1000, "quyen", null, { ...NO_MODS, giam })).b;
    expect(wall(0.9)).toBe(wall(0.3));
  });
  it("bậc cao mạnh hơn hẳn", () => {
    const elite = makeFighter([{ sect: null, quan: troopsOf("am", [0, 0, 1000]), mods: NO_MODS }]);
    expect(fight(elite, army(1500, "am")).a).toBeGreaterThan(0.3);
  });
});

describe("tuyệt kỹ hiệp khách", () => {
  const none = { danh: 0, hoi: 0, minh: {}, dich: {}, giay: 0 };
  const withSpell = (chieu: object, tauHoa = false) => makeFighter([{ sect: null, quan: troopsOf("quyen", [5000, 0, 0]), mods: NO_MODS, chieu: [{ ...none, ...chieu }], tauHoa }]);
  it.each([["đánh thêm", { danh: 2 }], ["hồi quân", { hoi: 0.05 }], ["tăng thủ mình", { minh: { giam: 0.1 }, giay: 10 }], ["giảm công địch", { dich: { cong: -0.1 }, giay: 10 }]])("%s thì có lợi hơn", (_, chieu) => {
    const f = withSpell(chieu), r = fight(f, army(5000, "quyen"));
    expect(r.a).toBeGreaterThan(0.05); // không có tuyệt kỹ thì hai bên cùng gần về 0
    expect(f.mat[0] + f.mat[1] + f.mat[2]).toBeCloseTo(f.n0 - f.n, 6);
  });
  it("hiệu ứng hết đúng số nhịp", () => {
    const a = withSpell({ minh: { cong: 0.1 }, giay: 5 }), b = army(5000, "quyen"), all = new Map([[1, a], [2, b]]);
    a.noi = 990;
    const seen = Array.from({ length: 8 }, () => { tick(all, [{ from: 1, to: 2, ground: 1 }]); return a.hieu.length; });
    expect(seen).toEqual([1, 1, 1, 1, 1, 0, 0, 0]);
  });
  it("tẩu hỏa nhập ma chỉ mất quân khi xui, tính theo số quân lúc vào trận", () => {
    const run = (roll: number, n = 5000) => {
      const a = withSpell({}, true);
      a.noi = 990;
      a.n = n;
      tick(new Map([[1, a], [2, army(5000, "quyen")]]), [{ from: 1, to: 2, ground: 1 }], () => roll);
      return a.n;
    };
    expect([run(0.2), run(0.1), run(0.1, 1000), run(0.1, 100)]).toEqual([5000, 4850, 850, 0]);
  });
});

describe("thương vong", () => {
  it("không ai biến mất, và đúng tỷ lệ theo nơi đánh", () => {
    const rng = createRng(3);
    for (let i = 0; i < 500; i++) {
      const quan = Object.fromEntries(TROOP_IDS.map((h) => [h, [0, 1, 2].map(() => Math.floor(rng() * (rng() < 0.3 ? 0 : 900)))])) as unknown as Troops;
      const f = makeFighter([{ sect: null, quan, mods: NO_MODS }]);
      f.mat[Math.floor(rng() * 3)]! += f.n0 * rng();
      f.n = f.n0 - f.mat[0] - f.mat[1] - f.mat[2];
      const c = casualties(quan, f);
      for (const h of TROOP_IDS) for (const b of [0, 1, 2]) {
        expect(c.con[h][b]! + c.nang[h][b]! + c.chet[h][b]!).toBe(quan[h][b]);
        for (const part of [c.con, c.nang, c.chet]) expect(Number.isInteger(part[h][b]) && part[h][b]! >= 0).toBe(true);
      }
    }
  });
  it("dẹp sơn tặc thì không ai chết", () => {
    const quan = troopsOf("quyen", [1000, 0, 0]), f = makeFighter([{ sect: null, quan, mods: NO_MODS }]);
    f.n = 500; f.mat = [500, 0, 0];
    const c = casualties(quan, f);
    expect([countTroops(c.con), countTroops(c.nang), countTroops(c.chet), c.nhe]).toEqual([900, 100, 0, 400]);
    f.mat = [0, 0, 500];
    expect(countTroops(casualties(quan, f).chet)).toBe(50);
  });
  it("chia số nguyên luôn khớp tổng", () => {
    expect(share(10, [1, 1, 1])).toEqual([4, 3, 3]);
    expect(share(5, [0, 0])).toEqual([0, 0]);
    expect(share(1, [0, 5])).toEqual([0, 1]);
  });
});
