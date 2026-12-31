/** Một ô chữ nhật trên màn hình, tính bằng điểm ảnh. */
export interface Box { x: number; y: number; w: number; h: number }
/** Mục tiêu đang chọn: chân ở đâu, vòng tròn quanh chân rộng bao nhiêu, đỉnh cao tới đâu. */
export interface Spot { x: number; y: number; r: number; top: number }
export type Side = "right" | "left" | "above" | "below";

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), v));
const inside = (b: Box, v: Box): Box => ({ ...b, x: clamp(b.x, v.x, v.x + v.w - b.w), y: clamp(b.y, v.y, v.y + v.h - b.h) });
export const overlap = (a: Box, b: Box): number => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
/** Vòng chọn dẹt vì bản đồ nhìn nghiêng */
export const FLAT = 0.67;

/** Chỗ gần nhất mà không đè lên món nào ở mép màn hình. Không có chỗ trống hẳn thì lấy chỗ đè ít nhất. */
function clear(want: Box, avoid: Box[], view: Box): Box {
  const moves = avoid.flatMap((k) => [{ y: k.y - want.h - 4 }, { x: k.x + k.w + 4 }, { x: k.x - want.w - 4 }, { y: k.y + k.h + 4 }]);
  const cost = (b: Box) => (want.h ? avoid.reduce((s, k) => s + overlap(b, k) * 20, 0) : 0) + Math.hypot(b.x - want.x, b.y - want.y);
  let best = inside(want, view), least = cost(best);
  if (want.h && avoid.some((k) => overlap(best, k))) for (const m of moves) { const b = inside({ ...want, ...m }, view), c = cost(b); if (c < least) { least = c; best = b; } }
  return best;
}

/**
 * Xếp thẻ và vòng nút quanh mục tiêu. Nút nằm dưới chân, thẻ nằm bên nào thoáng nhất.
 * Cả hai không bao giờ ra khỏi view, kể cả khi mục tiêu đã trôi khỏi màn hình.
 * last = bên đang đứng, chỉ đổi khi bên khác thoáng hơn hẳn, để thẻ khỏi nhảy qua nhảy lại.
 */
export function around(t: Spot, view: Box, card: { w: number; h: number }, ring: { w: number; h: number }, avoid: Box[], last: Side | null = null): { card: Box; ring: Box; side: Side } {
  const wide = view.w > view.h, disc: Box = { x: t.x - t.r, y: Math.min(t.top, t.y - t.r * FLAT), w: t.r * 2, h: 0 };
  disc.h = t.y + t.r * FLAT - disc.y;
  const arc = clear({ x: t.x - ring.w / 2, y: t.y + t.r * FLAT + 8, ...ring }, avoid, view);
  const spots: [Side, number, number][] = [
    ["right", t.x + t.r + 20, t.y + 24 - card.h], ["left", t.x - t.r - 20 - card.w, t.y + 24 - card.h],
    ["above", t.x - card.w / 2, disc.y - card.h - 10], ["below", t.x - card.w / 2, arc.y + arc.h + 10],
  ];
  if (!wide) spots.push(...spots.splice(0, 2));
  let best: { card: Box; side: Side } | null = null, least = Infinity;
  const weigh = (b: Box, side: Side, x: number, y: number, i: number) => {
    const cost = overlap(b, arc) * 3 + overlap(b, disc) + avoid.reduce((s, k) => s + overlap(b, k) * 2, 0) + Math.hypot(b.x - x, b.y - y) * 4 + i * 120 + (last && side !== last ? 1500 : 0);
    if (cost < least) { least = cost; best = { card: b, side }; }
  };
  spots.forEach(([side, x, y], i) => {
    const want = { x, y, ...card };
    let b = inside(want, view);
    // Vướng vòng nút thì né sang bên cho hết vướng, nếu còn chỗ
    if (overlap(b, arc)) {
      const dodge = side === "right" ? inside({ ...b, x: arc.x + arc.w + 6 }, view) : side === "left" ? inside({ ...b, x: arc.x - card.w - 6 }, view) : b;
      if (overlap(dodge, arc) < overlap(b, arc)) b = dodge;
    }
    weigh(b, side, x, y, i);
    // Đè lên món ở mép màn hình thì thử trượt ra khỏi món đó
    for (const k of avoid) if (overlap(b, k)) for (const move of [{ y: k.y + k.h }, { y: k.y - card.h }, { x: k.x + k.w }, { x: k.x - card.w }]) weigh(inside({ ...b, ...move }, view), side, x, y, i);
  });
  return { ...best!, ring: arc };
}
