import { describe, expect, it } from "vitest";
import { MERIDIAN, MERIDIAN_IDS, NO_MODS, acupoints, addMeridian, branchMax, meridianEffect, meridianPoints, newMeridians, nextFreeReset, resetMeridians, usedPoints } from "../src";

describe("kinh mạch", () => {
  it("điểm theo cấp Tổng Đàn và Tàng Kinh Các, nhiều nhất 20", () => {
    expect([meridianPoints(1, 0), meridianPoints(5, 4), meridianPoints(10, 10), meridianPoints(12, 12)]).toEqual([1, 9, 20, 20]);
    for (const n of MERIDIAN_IDS) expect(branchMax(n)).toBe(12);
  });
  it("huyệt mở lần lượt", () => {
    const at = (d: number) => acupoints("cong", d).map((h) => [h.diem, h.mo]);
    expect(at(0)).toEqual([[0, true], [0, false], [0, false], [0, false], [0, false]]);
    expect(at(2)).toEqual([[2, true], [0, false], [0, false], [0, false], [0, false]]);
    expect(at(3)).toEqual([[3, true], [0, true], [0, false], [0, false], [0, false]]);
    expect(at(12)).toEqual([[3, true], [3, true], [3, true], [2, true], [1, true]]);
  });
  it("dồn điểm và mọi lỗi", () => {
    const st = newMeridians();
    expect(addMeridian(st, "tay", 1, 20)).toBe("sai_nhanh");
    for (const so of [0, -1, 1.5, NaN]) expect(addMeridian(st, "cong", so, 20)).toBe("sai_so_diem");
    expect(addMeridian(st, "cong", 13, 20)).toBe("nhanh_day");
    expect(addMeridian(st, "cong", 4, 3)).toBe("het_diem");
    expect(usedPoints(st)).toBe(0);
    expect(addMeridian(st, "cong", 12, 20)).toBeNull();
    expect(addMeridian(st, "hanh", 8, 20)).toBeNull();
    expect(addMeridian(st, "thu", 1, 20)).toBe("het_diem");
    expect(st).toEqual({ cong: 12, thu: 0, hanh: 8, tay: null });
  });
  it("tẩy điểm miễn phí, 7 ngày một lần", () => {
    const st = newMeridians(), t = 1_000_000;
    expect(resetMeridians(st, t)).toBe("chua_dung_diem");
    addMeridian(st, "thu", 5, 5);
    expect(resetMeridians(st, t)).toBeNull();
    expect(st).toEqual({ cong: 0, thu: 0, hanh: 0, tay: t });
    addMeridian(st, "cong", 5, 5);
    expect(nextFreeReset(st)).toBe(t + 7 * 86_400_000);
    expect(resetMeridians(st, t + MERIDIAN.resetMs - 1)).toBe("chua_toi_han_tay");
    expect(resetMeridians(st, t + MERIDIAN.resetMs)).toBeNull();
  });
  it("tác dụng cộng theo điểm, huyệt cuối cho tác dụng riêng", () => {
    expect(meridianEffect(newMeridians())).toEqual({ mods: NO_MODS, perks: { chuaThuong: 0, giamBay: 0 } });
    const e = meridianEffect({ cong: 4, thu: 12, hanh: 11 });
    expect(e.mods.cong).toBeCloseTo(0.018 + 0.012, 10);
    expect(e.mods.noiLuc).toBeCloseTo(0.03 + 0.09, 10);
    expect(e.perks).toEqual({ chuaThuong: 0.2, giamBay: 0 });
    expect(meridianEffect({ cong: 0, thu: 0, hanh: 12 }).perks.giamBay).toBe(0.5);
  });
});
