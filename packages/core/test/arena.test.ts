import { describe, expect, it } from "vitest";
import { ARENA, advanceArena, arenaJoin, arenaLeave, arenaOrder, arenaView, createArena, createRng, drainArena, nextArenaEvent, nextArenaTime, openArena, type ArenaState } from "../src";

const HOUR = 3_600_000, DAY = 24 * HOUR, FULL = ARENA.minutes * 60_000;
/** 12:00 giờ Việt Nam */
const NOON = Date.UTC(2027, 0, 5, 5);
const copy = (s: ArenaState) => JSON.parse(JSON.stringify(s)) as ArenaState;
const people = (s: ArenaState, n: number) => { for (let id = 1; id <= n; id++) arenaJoin(s, { id, ten: `Người ${id}`, he: "khinh" }, NOON); };

describe("lịch và đăng ký", () => {
  it("ba trận mỗi ngày, không trận nào chạm khung bí kíp 20:00-22:00", () => {
    let t = NOON;
    const hours = [];
    for (let i = 0; i < 4; i++) hours.push((((t = nextArenaTime(t)) + 7 * HOUR) % DAY) / HOUR);
    expect(hours).toEqual([12.25, 19.25, 22.25, 12.25]);
    for (const h of hours) expect(h + ARENA.minutes / 60 <= 20 || h >= 22).toBe(true);
  });
  it("không ai đăng ký thì không mở trận và không cần thức", () => {
    const s = createArena(NOON, 1);
    expect(nextArenaEvent(s)).toBeNull();
    advanceArena(s, NOON + 3 * DAY);
    expect(s).toMatchObject({ so: 0, tran: null, tiep: nextArenaTime(NOON + 3 * DAY) });
  });
  it("chia phe đều, bot lấp đủ 10 mỗi phe, dư người thì chờ trận sau", () => {
    for (const n of [1, 7, 23]) {
      const s = createArena(NOON, n);
      people(s, n);
      expect(nextArenaEvent(s)).toBe(s.tiep);
      advanceArena(s, s.tiep);
      const side = (p: number) => s.tran!.quan.filter((u) => u.phe === p), real = (p: number) => side(p).filter((u) => u.nguoi !== null).length;
      expect([side(0).length, side(1).length]).toEqual([10, 10]);
      expect(Math.abs(real(0) - real(1))).toBeLessThanOrEqual(1);
      expect(s.dangKy).toHaveLength(Math.max(0, n - 20));
    }
  });
  it("người mạnh được chia đều cho hai phe", () => {
    const s = createArena(NOON, 4);
    for (let id = 1; id <= 8; id++) s.thanhTich[id] = [1, id * 100];
    people(s, 8);
    advanceArena(s, s.tiep);
    const sum = (p: number) => s.tran!.quan.reduce((a, u) => a + (u.phe === p && u.nguoi ? u.nguoi : 0), 0);
    expect(sum(0)).toBe(sum(1));
  });
  it("đăng ký trùng, rời hàng chờ, vào thay bot giữa trận", () => {
    const s = createArena(NOON, 1);
    people(s, 2);
    expect(arenaJoin(s, { id: 1, ten: "A", he: "am" }, NOON)).toBe("da_dang_ky");
    arenaLeave(s, 2, NOON);
    const t0 = s.tiep;
    expect(arenaJoin(s, { id: 3, ten: "C", he: "am" }, t0 + 60_000)).toBeNull();
    expect(s.tran!.quan.filter((u) => u.nguoi !== null).map((u) => u.phe).sort()).toEqual([0, 1]);
    expect(arenaJoin(s, { id: 3, ten: "C", he: "am" }, t0 + 60_000)).toBe("dang_trong_tran");
    expect(arenaJoin(s, { id: 4, ten: "D", he: "am" }, t0 + FULL - 60_000)).toBeNull();
    expect(s.dangKy.map((p) => p.id)).toEqual([4]);
  });
});

describe("điều quân", () => {
  const start = () => {
    const s = createArena(NOON, 5);
    people(s, 1);
    advanceArena(s, s.tiep);
    return { s, t0: s.tran!.t0, me: () => s.tran!.quan.find((u) => u.nguoi === 1)! };
  };
  it("đi thẳng tới chỗ được lệnh, chiếm cứ điểm thì phe có điểm mỗi giây", () => {
    const { s, t0, me } = start(), camp = me().phe === 0 ? 3 : 4;
    expect(arenaOrder(s, 1, { loai: "cu_diem", id: camp }, t0)).toBeNull();
    advanceArena(s, t0 + 40_000);
    expect(Math.hypot(me().x - ARENA.points[camp]!.x, me().z - ARENA.points[camp]!.z)).toBeLessThan(ARENA.capture);
    expect(s.tran!.cuDiem[camp]!.giu).toBe(me().phe);
    expect(s.tran!.diem[me().phe]).toBeGreaterThan(0);
  });
  it("bị hạ thì hồi sinh sau 20 giây ở doanh trại, đổi được hệ", () => {
    const { s, t0, me } = start();
    arenaOrder(s, 1, { loai: "he", he: "am" }, t0);
    me().n = 1;
    me().x = me().z = 48;
    s.tran!.quan.filter((u) => u.phe !== me().phe).forEach((u) => { u.x = 48; u.z = 49; });
    advanceArena(s, t0 + 1000);
    expect(me()).toMatchObject({ n: 0, thua: 1, song: 1 + ARENA.respawn, he: "khinh" });
    advanceArena(s, t0 + 20_000);
    expect(me().n).toBe(0);
    advanceArena(s, t0 + 21_000);
    expect(me()).toMatchObject({ n: ARENA.troops, he: "am" });
  });
  it("từ chối lệnh sai", () => {
    const { s, t0, me } = start(), friend = s.tran!.quan.findIndex((u) => u.phe === me().phe && u !== me());
    expect(arenaOrder(s, 9, { loai: "cu_diem", id: 0 }, t0)).toBe("khong_trong_tran");
    expect(arenaOrder(s, 1, { loai: "cu_diem", id: 9 }, t0)).toBe("lenh_sai");
    expect(arenaOrder(s, 1, { loai: "danh", id: friend }, t0)).toBe("lenh_sai");
    expect(arenaOrder(s, 1, { loai: "di", x: NaN, z: 3 }, t0)).toBe("lenh_sai");
    expect(arenaOrder(s, 1, { loai: "di", x: -50, z: 300 }, t0)).toBeNull();
    expect(me().lenh).toEqual({ loai: "di", x: 2, z: ARENA.size - 2 });
  });
  it("để yên lâu thì máy điều quân thay, ra lệnh là lấy lại quyền", () => {
    const { s, t0, me } = start();
    advanceArena(s, t0 + (ARENA.idle + 2) * 1000);
    expect(me()).toMatchObject({ tuDong: true, lenh: { loai: "cu_diem" } });
    arenaOrder(s, 1, { loai: "di", x: 40, z: 40 }, t0 + 40_000);
    expect(me()).toMatchObject({ tuDong: false, soLenh: 1 });
  });
});

describe("trọn một trận", () => {
  it("ngủ giữa trận rồi thức ra kết quả y hệt, kể cả khi lưu ra JSON", () => {
    const run = (gap: () => number, json: boolean) => {
      let s = createArena(NOON, 77);
      people(s, 6);
      const t0 = s.tiep, orders = createRng(3);
      for (let k = 0; k < 40; k++) {
        const at = t0 + k * 31_000;
        for (let t = k ? at - 31_000 : NOON; t < at; t += gap()) { advanceArena(s, t); if (json) s = copy(s); }
        arenaOrder(s, 1 + (k % 6), { loai: "cu_diem", id: Math.floor(orders() * 5) }, at);
      }
      advanceArena(s, t0 + FULL + DAY);
      return JSON.stringify(s);
    };
    const r = createRng(1), once = run(() => 1e9, false);
    expect(run(() => 1000, true)).toBe(once);
    expect(run(() => 1 + r() * 20_000, true)).toBe(once);
  });
  it("trả thưởng và ghi thành tích cho người, không cho bot", () => {
    const s = createArena(NOON, 8);
    people(s, 3);
    const t0 = s.tiep;
    for (let i = 0; i < 4; i++) arenaOrder(s, 1, { loai: "cu_diem", id: i }, t0 + i * 60_000);
    advanceArena(s, t0 + FULL);
    const [open, end] = drainArena(s);
    expect(open).toMatchObject({ loai: "mo_tran", nguoi: [1, 2, 3] });
    if (end?.loai !== "het_tran") throw new Error("Thiếu tin hết trận");
    const row = (id: number) => end.ketQua.hang.find((h) => h.nguoi === id)!;
    expect(row(1).danhVong).toBeGreaterThanOrEqual(ARENA.reward.lose);
    expect(row(2).danhVong).toBeLessThan(ARENA.reward.lose + 30);
    expect(end.ketQua.hang.filter((h) => h.nguoi === null).every((h) => h.danhVong === 0)).toBe(true);
    expect(Object.keys(s.thanhTich)).toEqual(["1", "2", "3"]);
    expect(arenaView(s, 2).ketQua!.toi).toBeGreaterThanOrEqual(0);
  });
  it("50 trận toàn bot chạy hết 20 phút: không phe nào thắng quá 65%, điểm không quá chênh", () => {
    const wins = [0, 0], gaps: number[] = [];
    for (let seed = 1; seed <= 50; seed++) {
      const s = createArena(0, seed);
      openArena(s, 0);
      for (let t = 0; t < FULL; t += 60_000) {
        advanceArena(s, t);
        for (const u of s.tran!.quan) {
          for (const v of [u.x, u.z, u.n, u.noi]) expect(Number.isFinite(v) && v >= 0).toBe(true);
          expect(u.n).toBeLessThanOrEqual(ARENA.troops);
        }
      }
      expect(JSON.stringify(s).length).toBeLessThan(9000);
      advanceArena(s, FULL);
      const { thang, diem: [a, b] } = s.ketQua!;
      if (thang !== null) wins[thang]!++;
      expect(a + b).toBeGreaterThan(3000);
      gaps.push(Math.abs(a - b) / (a + b));
    }
    expect(Math.max(...wins)).toBeLessThanOrEqual(32);
    gaps.sort((x, y) => x - y);
    expect(gaps[25]).toBeLessThan(0.2);
    expect(gaps[45]).toBeLessThan(0.4);
  }, 60_000);
});
