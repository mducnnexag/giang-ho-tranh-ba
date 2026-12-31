import type { Point } from "./path";

/** Một chuyến hành quân. Không lưu vị trí: ai cũng tự tính ra từ giờ, nên mọi máy thấy như nhau. */
export interface March {
  path: Point[];
  /** Giờ xuất phát, mili giây, theo đồng hồ máy chủ */
  t0: number;
  /** Ô mỗi giây */
  speed: number;
}

export function pathLength(path: Point[]): number {
  let s = 0;
  for (let i = 1; i < path.length; i++) s += Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]);
  return s;
}

/** Thời gian đi hết đường, mili giây. */
export const travelTime = (path: Point[], speed: number): number => Math.round((pathLength(path) / speed) * 1000);

export const arrivalTime = (m: March): number => m.t0 + travelTime(m.path, m.speed);

/** Vị trí và hướng đi (radian trên mặt phẳng x-z) tại một thời điểm. */
export function positionAt(m: March, now: number): { x: number; z: number; angle: number } {
  let left = (Math.max(0, now - m.t0) / 1000) * m.speed;
  const last = m.path.length - 1;
  for (let i = 1; i <= last; i++) {
    const [ax, az] = m.path[i - 1]!, [bx, bz] = m.path[i]!;
    const len = Math.hypot(bx - ax, bz - az);
    if (left < len || i === last) {
      const t = len ? Math.min(1, left / len) : 1;
      return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, angle: Math.atan2(bz - az, bx - ax) };
    }
    left -= len;
  }
  const [x, z] = m.path[0]!;
  return { x, z, angle: 0 };
}
