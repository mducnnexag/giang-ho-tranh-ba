import { describe, expect, it } from "vitest";
import {
  DUEL, NO_MODS, STANCE_IDS, advanceDuel, clash, defeated, duelMods, duelNextEvent, duelPower, duelResult, duelView, makeFighter, pickStances, startDuel, tick, troopsOf, type Challenger, type Duel, type Stances,
} from "../src";

const T = 1_000_000;
const start = (a: Partial<Challenger> = {}, b: Partial<Challenger> = {}, hat = 42) => startDuel({ id: 1, suc: 10, ...a }, { id: 2, suc: 20, ...b }, T, hat) as Duel;
const CCC: Stances = ["cuong", "cuong", "cuong"], NNN: Stances = ["nhu", "nhu", "nhu"], XNC: Stances = ["xao", "nhu", "cuong"];

describe("thách đấu", () => {
  it("bên mạnh hơn không được thách, ngang sức thì ai cũng được", () => {
    expect(startDuel({ id: 1, suc: 20 }, { id: 2, suc: 10 }, T, 1)).toBe("khong_yeu_hon");
    expect(startDuel({ id: 1, suc: 10 }, { id: 2, suc: 10 }, T, 1)).toMatchObject({ xong: null });
    expect(startDuel({ id: 1, suc: 10 }, { id: 1, suc: 20 }, T, 1)).toBe("tu_thach_minh");
    expect(start()).toEqual({ ben: [{ id: 1, the: null, may: false }, { id: 2, the: null, may: false }], han: T + 15_000, hat: 42, xong: null });
  });
  it("sức quân khớp với trận đánh thật: bằng sức thì gần như hòa", () => {
    const quan = (n: number, mods = NO_MODS) => makeFighter([{ sect: null, quan: troopsOf("am", [n, 0, 0]), mods }]);
    const manh = { ...NO_MODS, cong: 0.1, thu: 0.1, giam: 0.05 }, b = quan(5000);
    let n = 5000;
    while (duelPower(quan(n, manh)) > duelPower(b)) n--;
    const a = quan(n, manh), all = new Map([[1, a], [2, b]]);
    expect(n).toBeLessThan(4500);
    while (!defeated(a) && !defeated(b)) tick(all, [{ from: 1, to: 2, ground: 1 }, { from: 2, to: 1, ground: 1 }]);
    expect(Math.max(a.n, b.n)).toBeLessThan(5000 * 0.12);
  });
});

describe("chọn thế và phân thắng bại", () => {
  it("vòng khắc: mỗi thế thắng một, thua một", () => {
    expect([clash("nhu", "cuong"), clash("cuong", "xao"), clash("xao", "nhu")]).toEqual([1, 1, 1]);
    for (const a of STANCE_IDS) {
      expect(STANCE_IDS.map((b) => clash(a, b)).sort()).toEqual([-1, 0, 1]);
      for (const b of STANCE_IDS) expect(clash(a, b) + clash(b, a)).toBe(0);
    }
  });
  it("cả hai chốt thì xong ngay, bên thắng thêm 5% công", () => {
    const d = start();
    expect(pickStances(d, 1, NNN, T + 3000)).toBeNull();
    expect([d.xong, duelNextEvent(d), duelResult(d)]).toEqual([null, T + 15_000, null]);
    expect(duelMods(d, 1)).toEqual(NO_MODS);
    expect(pickStances(d, 2, CCC, T + 5000)).toBeNull();
    expect([d.xong, duelNextEvent(d)]).toEqual([T + 5000, null]);
    expect(duelResult(d)).toEqual({ hiep: [1, 1, 1], diem: [3, 0], thang: 1 });
    expect(duelMods(d, 1)).toEqual({ ...NO_MODS, cong: DUEL.attack });
    expect(duelMods(d, 2)).toEqual(NO_MODS);
  });
  it("thắng nhiều hiệp hơn thì thắng, bằng nhau thì hòa và không ai được thưởng", () => {
    const play = (a: Stances, b: Stances) => { const d = start(); pickStances(d, 1, a, T); pickStances(d, 2, b, T); return d; };
    expect(duelResult(play(XNC, CCC))).toEqual({ hiep: [-1, 1, 0], diem: [1, 1], thang: null });
    expect(duelMods(play(XNC, CCC), 1)).toEqual(NO_MODS);
    expect(duelResult(play(CCC, ["cuong", "nhu", "cuong"]))!.thang).toBe(2);
  });
  it("mọi lỗi khi chọn", () => {
    const d = start();
    expect(pickStances(d, 3, CCC, T)).toBe("khong_trong_luan_vo");
    for (const x of [null, "cuong", ["cuong"], ["cuong", "nhu", "la"], [...CCC, "nhu"]]) expect(pickStances(d, 1, x, T)).toBe("sai_the");
    expect(pickStances(d, 1, CCC, T)).toBeNull();
    expect(pickStances(d, 1, NNN, T)).toBe("da_chon");
    expect(d.ben[0].the).toEqual(CCC);
    expect(pickStances(d, 2, CCC, T + DUEL.pickMs)).toBe("het_gio");
    expect(d.xong).toBe(T + DUEL.pickMs);
  });
});

describe("hết giờ, không thách, ngủ rồi thức", () => {
  it("ngủ bao lâu rồi thức cũng ra một kết quả", () => {
    const run = (times: number[]) => {
      const d = start();
      pickStances(d, 1, XNC, T + 2000);
      const vua = times.map((t) => advanceDuel(d, T + t));
      return { d, vua };
    };
    const a = run([1000, 14_999, 15_000, 16_000]), b = run([99_999_999]);
    expect(a.vua).toEqual([false, false, true, false]);
    expect(b.d).toEqual(a.d);
    expect(b.d.xong).toBe(T + 15_000);
    expect([a.d.ben[0].may, a.d.ben[1].may]).toEqual([false, true]);
    expect(a.d.ben[0].the).toEqual(XNC);
  });
  it("lưu ra JSON rồi đọc lại giữa chừng vẫn y nguyên", () => {
    const a = start(), b = JSON.parse(JSON.stringify(a)) as Duel;
    advanceDuel(a, T + 20_000);
    advanceDuel(b, T + 90_000);
    expect(b).toEqual(a);
  });
  it("bên yếu không thách thì bỏ qua: không ai được thưởng, bên kia chọn sẵn cũng vậy", () => {
    for (const san of [false, true]) {
      const d = start();
      if (san) pickStances(d, 2, CCC, T + 1);
      expect(advanceDuel(d, T + 60_000)).toBe(true);
      expect([d.xong, duelResult(d), d.ben[0].the, d.ben[1].may]).toEqual([T + 15_000, null, null, false]);
      expect([duelMods(d, 1), duelMods(d, 2)]).toEqual([NO_MODS, NO_MODS]);
      expect(pickStances(d, 1, NNN, T + 15_001)).toBe("het_gio");
      expect(duelView(d, 1)).toMatchObject({ thach: 1, ket: null, xong: T + 15_000 });
    }
  });
  it("chọn thay chia đều ba thế, hạt giống khác thì chọn khác", () => {
    const dem = { cuong: 0, nhu: 0, xao: 0 };
    let hoa = 0;
    for (let hat = 0; hat < 3000; hat++) {
      const d = start({}, {}, hat);
      pickStances(d, 1, XNC, T);
      advanceDuel(d, T + 15_000);
      for (const t of d.ben[1].the!) dem[t]++;
      if (duelResult(d)!.thang === null) hoa++;
    }
    for (const t of STANCE_IDS) expect(Math.abs(dem[t] / 9000 - 1 / 3)).toBeLessThan(0.02);
    expect(Math.abs(hoa / 3000 - 7 / 27)).toBeLessThan(0.03);
  });
});

describe("không lộ lựa chọn", () => {
  it("chưa xong thì đối thủ chọn gì cũng nhìn y như nhau, và không lộ hạt giống", () => {
    const seen = (the: Stances, viewer: number) => { const d = start(); pickStances(d, 2, the, T); return JSON.stringify(duelView(d, viewer)); };
    for (const viewer of [1, 99]) {
      expect(new Set(STANCE_IDS.flatMap((a) => STANCE_IDS.map((b) => seen([a, b, "nhu"], viewer)))).size).toBe(1);
      expect(seen(CCC, viewer)).not.toContain("hat");
    }
  });
  it("người trong cuộc thấy thế của mình và luôn đứng bên đầu", () => {
    const d = start();
    pickStances(d, 2, XNC, T);
    expect(duelView(d, 2).ben).toEqual([{ id: 2, daChon: true, the: XNC, may: false }, { id: 1, daChon: false, the: null, may: false }]);
  });
  it("xong rồi thì ai cũng thấy hết, kết quả tính theo bên đầu", () => {
    const d = start();
    pickStances(d, 1, NNN, T);
    advanceDuel(d, T + 15_000);
    d.ben[1].the = CCC;
    expect(duelView(d, 1).ket).toEqual({ hiep: [1, 1, 1], diem: [3, 0], thang: 1 });
    expect(duelView(d, 2).ket).toEqual({ hiep: [-1, -1, -1], diem: [0, 3], thang: 1 });
    expect(duelView(d, 99).ben.map((b) => [b.the, b.may])).toEqual([[NNN, false], [CCC, true]]);
  });
});
