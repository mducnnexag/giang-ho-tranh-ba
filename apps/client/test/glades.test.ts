import { beforeEach, describe, expect, it } from "vitest";
import { GLADES, env } from "../src/scene/atmosphere";
import { Glades, opening } from "../src/scene/scatter";

const list = () => env.uGlades.value.slice(0, env.uGladeCount.value).map((g) => ({ x: g.x, z: g.y, r: g.z, mo: g.w }));

describe("khoảng rừng mở quanh quân", () => {
  let g: Glades;
  beforeEach(() => { g = new Glades(); g.update(0); });
  /** Chạy bấy nhiêu giây, 60 khung hình mỗi giây */
  const run = (sec: number, want: () => void = () => {}) => { for (let i = 0; i < sec * 60; i++) { want(); g.update(1 / 60); } };

  it("mở ra từ từ, quân đi rồi thì khép lại và không còn tốn gì", () => {
    run(0.1, () => g.want(1, 50, 60, 0));
    expect(list()[0]!.mo).toBeGreaterThan(0);
    expect(list()[0]!.mo).toBeLessThan(0.5);
    run(1, () => g.want(1, 50, 60, 0));
    expect(list()).toMatchObject([{ x: 50, mo: 1 }]);
    run(0.3);
    expect(list()[0]!.mo).toBeLessThan(1);
    run(1);
    expect(list()).toEqual([]);
  });

  it("lấn về phía nam nhiều hơn phía bắc, vì camera nhìn từ phía nam", () => {
    const c = opening(50, 60, 4, 2);
    expect(60 - (c.z - c.r)).toBeCloseTo(4);
    expect(c.z + c.r - 60).toBeCloseTo(6);
  });

  it("quân nhích đi thì khoảng trống trôi theo, không nhảy", () => {
    run(1, () => g.want(1, 50, 60, 0));
    g.want(1, 53, 60, 0);
    g.update(1 / 60);
    expect(list()[0]!.x).toBeGreaterThan(50);
    expect(list()[0]!.x).toBeLessThan(51);
    run(2, () => g.want(1, 53, 60, 0));
    expect(list()[0]!.x).toBeCloseTo(53, 1);
  });

  it("quá nhiều quân thì ưu tiên những đạo gần tâm nhìn", () => {
    run(1, () => { for (let i = 0; i < GLADES + 10; i++) g.want(i, i, 0, 1000 - i); });
    expect(list().length).toBe(GLADES);
    expect(Math.min(...list().map((c) => c.x))).toBe(10);
  });
});
