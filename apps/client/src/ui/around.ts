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

/** Mọi chỗ đáng thử cho một hình: chỗ muốn đứng, và các chỗ vừa khít cạnh từng món cần tránh. */
function places(want: Box, avoid: Box[], view: Box): Box[] {
  const first = inside(want, view);
  if (!avoid.some((k) => overlap(first, k))) return [first];
  const xs = [want.x, ...avoid.flatMap((k) => [k.x + k.w + 4, k.x - want.w - 4])], ys = [want.y, ...avoid.flatMap((k) => [k.y + k.h + 4, k.y - want.h - 4])];
  return xs.flatMap((x) => ys.map((y) => inside({ ...want, x, y }, view)));
}

/**
 * Xếp thẻ và vòng nút quanh mục tiêu. Nút nằm dưới chân, thẻ nằm bên nào thoáng nhất.
 * Cả hai không bao giờ ra khỏi view, kể cả khi mục tiêu đã trôi khỏi màn hình.
 * last = bên đang đứng, chỉ đổi khi bên khác thoáng hơn hẳn, để thẻ khỏi nhảy qua nhảy lại.
 */
export function around(t: Spot, view: Box, card: { w: number; h: number }, ring: { w: number; h: number }, avoid: Box[], last: Side | null = null): { card: Box; ring: Box; side: Side } {
  const wide = view.w > view.h, disc: Box = { x: t.x - t.r, y: Math.min(t.top, t.y - t.r * FLAT), w: t.r * 2, h: 0 };
  disc.h = t.y + t.r * FLAT - disc.y;
  const far = (b: Box, x: number, y: number) => Math.hypot(b.x - x, b.y - y), on = (b: Box, list: Box[]) => list.reduce((s, k) => s + overlap(b, k), 0);
  const x0 = t.x - ring.w / 2, y0 = t.y + t.r * FLAT + 8, at = { x: x0, y: y0, ...ring };
  let arc = inside(at, view), least = Infinity;
  if (ring.h) for (const b of places(at, avoid, view)) { const cost = on(b, avoid) * 20 + far(b, x0, y0); if (cost < least) { least = cost; arc = b; } }
  const spots: [Side, number, number][] = [
    ["right", t.x + t.r + 20, t.y + 24 - card.h], ["left", t.x - t.r - 20 - card.w, t.y + 24 - card.h],
    ["above", t.x - card.w / 2, disc.y - card.h - 10], ["below", t.x - card.w / 2, arc.y + arc.h + 10],
  ];
  if (!wide) spots.push(...spots.splice(0, 2));
  let best: { card: Box; side: Side } | null = null;
  least = Infinity;
  spots.forEach(([side, x, y], i) => {
    for (const b of places({ x, y, ...card }, ring.h ? [...avoid, arc] : avoid, view)) {
      const cost = overlap(b, arc) * 30 + on(b, avoid) * 20 + overlap(b, disc) + far(b, x, y) * 4 + i * 120 + (last && side !== last ? 1500 : 0);
      if (cost < least) { least = cost; best = { card: b, side }; }
    }
  });
  return { ...best!, ring: arc };
}
