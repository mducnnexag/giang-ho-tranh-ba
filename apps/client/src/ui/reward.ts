import { iconUrl } from "./Icon";

// Thưởng bay từ chỗ nhận về đúng ô trên thanh tài nguyên. Chỉ là hình: số thật luôn do máy chủ báo.

export const RES_ICON = { luong: "res-luong", go: "res-go", sat: "res-sat", danhVong: "res-danh-vong" } as const;
export type ResId = keyof typeof RES_ICON;
export type Gain = Partial<Record<ResId, number>>;
export interface Spot2 { x: number; y: number }

/** Nhiều nhất chừng này icon cùng bay, dù thưởng tới dồn dập */
export const MAX_FLYING = 12;
export const calm = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Chia icon cho từng loại, lần lượt mỗi loại một cái: 5 tới 8 icon, ít hơn nếu trên trời đã đông. */
export function deal(kinds: readonly ResId[], free: number): ResId[] {
  const n = Math.min(Math.max(5, kinds.length * 2), 8, free);
  return kinds.length ? Array.from({ length: Math.max(0, n) }, (_, i) => kinds[i % kinds.length]!) : [];
}

/** Lúc rời chỗ và thời gian bay của icon thứ i, mili giây. Cái cuối tới nơi trước 0,9 giây. */
export const timing = (i: number): { delay: number; ms: number } => ({ delay: i * 20, ms: 610 + ((i * 53) % 130) });

/** Đường cong từ a tới b, k chạy từ 0 tới 1. Các icon vòng sang hai bên xen kẽ nhau. */
export function curve(a: Spot2, b: Spot2, i: number, k: number): Spot2 {
  const dx = b.x - a.x, dy = b.y - a.y, bend = (i % 2 ? 1 : -1) * (0.22 + 0.08 * (i % 3)), t = k * k * (3 - 2 * k), side = 2 * t * (1 - t) * bend;
  return { x: a.x + dx * t - dy * side, y: a.y + dy * t + dx * side };
}

/** Ô tài nguyên đợi icon tới nơi rồi mới chạy số: mốc giờ của từng ô, theo performance.now() */
const until: Gain = {};
export const waiting = (id: ResId): boolean => performance.now() < (until[id] ?? 0);
/** Sắp gửi lệnh nhận thưởng: giữ số lại cho tới khi biết thưởng bay hay không. Quá giờ thì tự thả. */
export function hold(): void {
  if (!calm()) for (const id of Object.keys(RES_ICON) as ResId[]) until[id] = performance.now() + 1500;
}
export const release = (): void => { for (const id of Object.keys(until) as ResId[]) until[id] = 0; };

let layer: HTMLElement | null = null, live = 0;

/** Cho thưởng bay từ một điểm trên màn hình. Trả về số icon đã bay. */
export function fly(gain: Gain, from: Spot2): number {
  release();
  if (calm() || document.hidden) return 0;
  const cells = (Object.keys(RES_ICON) as ResId[]).filter((id) => (gain[id] ?? 0) > 0).flatMap((id) => {
    const cell = document.querySelector<HTMLElement>(`.tai-nguyen [data-tn="${id}"]`), r = cell?.querySelector("img")?.getBoundingClientRect();
    return cell && r?.width ? [{ id, cell, x: r.x + r.width / 2, y: r.y + r.height / 2 }] : [];
  });
  const list = deal(cells.map((c) => c.id), MAX_FLYING - live), seen = new Set<ResId>();
  layer ??= document.body.appendChild(Object.assign(document.createElement("div"), { className: "tp bay" }));
  list.forEach((id, i) => {
    const to = cells.find((c) => c.id === id)!, { delay, ms } = timing(i), turn = i * 2.4, a = { x: from.x + Math.cos(turn) * 16, y: from.y + Math.sin(turn) * 12 };
    const img = layer!.appendChild(Object.assign(new Image(20, 20), { src: iconUrl(RES_ICON[id])!, alt: "", className: "i20" }));
    const steps = Array.from({ length: 13 }, (_, n) => n / 12);
    live++;
    const go = img.animate(steps.map((k) => {
      const p = curve(a, to, i, k);
      return { transform: `translate(${(p.x - 10).toFixed(1)}px, ${(p.y - 10).toFixed(1)}px) scale(${(k < 0.25 ? 0.5 + k * 3.2 : 1.3 - (k - 0.25) * 0.4).toFixed(2)})`, opacity: k === 0 ? 0 : 1 };
    }), { duration: ms, delay, fill: "both" });
    go.onfinish = go.oncancel = () => { img.remove(); live--; };
    if (seen.has(id)) return;
    seen.add(id);
    // Icon đầu tiên của mỗi loại chạm ô thì ô nảy lên và số bắt đầu chạy
    until[id] = performance.now() + delay + ms;
    to.cell.animate([{ transform: "none" }, { transform: "scale(1.16)" }, { transform: "none" }], { duration: 260, delay: delay + ms, easing: "ease-out" });
  });
  return list.length;
}

/** Tâm của món đầu tiên đang hiện trên màn hình. */
export function middle(...list: string[]): Spot2 | null {
  for (const q of list) for (const e of document.querySelectorAll(q)) {
    const r = e.getBoundingClientRect();
    if (r.width && getComputedStyle(e).visibility !== "hidden") return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }
  return null;
}
