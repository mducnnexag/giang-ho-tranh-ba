import { describe, expect, it } from "vitest";
import { around, overlap, type Box, type Side } from "../src/ui/around";
import { short } from "../src/ui/economy-text";

const inside = (b: Box, v: Box) => b.x >= v.x && b.y >= v.y && b.x + b.w <= v.x + v.w && b.y + b.h <= v.y + v.h;

describe("số gọn trên dải tài nguyên", () => {
  it.each([[0, "0"], [9860, "9.860"], [9999, "9.999"], [12_400, "12,4k"], [1_234_567, "1,2tr"]])("%i thành %s", (n, s) => expect(short(n)).toBe(s));
});

describe("xếp thẻ và nút quanh mục tiêu", () => {
  const ring = { w: 204, h: 86 }, card = { w: 246, h: 240 };
  // Các món ở mép: chân dung, tài nguyên, bản đồ nhỏ, chong chóng
  const land: Box = { x: 0, y: 0, w: 832, h: 378 }, port: Box = { x: 0, y: 0, w: 378, h: 832 };
  const edge = (v: Box): Box[] => [{ x: 2, y: 0, w: 168, h: 56 }, { x: v.w - 240, y: 2, w: 236, h: 24 }, { x: 4, y: v.h - 48, w: 44, h: 44 }, { x: v.w - 48, y: v.h - 50, w: 44, h: 46 }];

  it.each([["ngang", land], ["dọc", port]] as const)("màn %s: mục tiêu ở đâu, kể cả ngoài màn hình, thẻ và nút vẫn nằm trong, không đè nhau", (_, view) => {
    for (let x = -200; x <= view.w + 200; x += 50) for (let y = -200; y <= view.h + 200; y += 50) {
      const p = around({ x, y, r: 45, top: y - 60 }, view, card, ring, edge(view));
      expect(inside(p.card, view) && inside(p.ring, view), `${x},${y}`).toBe(true);
      expect(overlap(p.card, p.ring), `thẻ đè nút ở ${x},${y}`).toBe(0);
      for (const e of edge(view)) expect(overlap(p.card, e) + overlap(p.ring, e), `đè góc ở ${x},${y}`).toBe(0);
    }
  });

  it("mục tiêu giữa màn hình thì thẻ không che mục tiêu, không đè nút và các góc", () => {
    for (const view of [land, port]) {
      const t = { x: view.w / 2, y: view.h * 0.42, r: 45, top: view.h * 0.42 - 60 }, p = around(t, view, card, ring, edge(view));
      const disc: Box = { x: t.x - t.r, y: t.top, w: t.r * 2, h: 90 };
      expect(overlap(p.card, p.ring)).toBe(0);
      expect(overlap(p.card, disc)).toBe(0);
      expect(overlap(p.ring, disc)).toBe(0);
      for (const e of edge(view)) expect(overlap(p.card, e) + overlap(p.ring, e)).toBe(0);
    }
  });

  it("kéo bản đồ từng chút một thì thẻ không nhảy qua nhảy lại", () => {
    let side: Side | null = null, jumps = 0;
    for (let i = 0; i < 200; i++) {
      const x = 420 + Math.sin(i) * 6, p = around({ x, y: 170, r: 45, top: 110 }, land, card, ring, edge(land), side);
      if (side && p.side !== side) jumps++;
      side = p.side;
    }
    expect(jumps).toBe(0);
  });

  it("không có nút nào thì vẫn xếp được thẻ", () => expect(inside(around({ x: 400, y: 190, r: 20, top: 160 }, land, card, { w: 0, h: 0 }, edge(land)).card, land)).toBe(true));
});
