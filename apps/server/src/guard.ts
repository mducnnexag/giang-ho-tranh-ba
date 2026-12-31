import type { RealmOptions } from "@giang-ho/core";

/** Các rào chắn chống phá: nhịp lệnh, số tài khoản mỗi IP, số lần đoán mã mời. */

/** Xô thẻ: trung bình rate lệnh mỗi giây, cho dồn tối đa burst lệnh. */
export class Bucket {
  private tokens: number;
  private at: number;
  constructor(private readonly rate: number, private readonly burst: number, now: number) {
    this.tokens = burst;
    this.at = now;
  }
  take(now: number): boolean {
    this.tokens = Math.min(this.burst, this.tokens + (Math.max(0, now - this.at) / 1000) * this.rate);
    this.at = now;
    if (this.tokens < 1) return false;
    this.tokens--;
    return true;
  }
}

export interface DayCount {
  ngay: number;
  tao: Record<string, number>;
  sai: Record<string, number>;
}

export const dayOf = (now: number): number => Math.floor(now / 86_400_000);

/** Đếm theo ngày UTC, sang ngày mới thì xóa sạch. */
export function today(c: DayCount | undefined, now: number): DayCount {
  return c?.ngay === dayOf(now) ? c : { ngay: dayOf(now), tao: {}, sai: {} };
}

/** Hạn mức ghi mỗi ngày của gói miễn phí */
export const FREE_WRITES = 100_000;

/** Đã ghi nhiều trong ngày thì ghi thưa lại, để không bao giờ chạm hạn mức. */
export function savePeriod(base: number, writtenToday: number): number {
  if (writtenToday > FREE_WRITES * 0.9) return Math.max(base, 60);
  if (writtenToday > FREE_WRITES * 0.7) return Math.max(base, 30);
  return base;
}

/** Không ai online thì gom mọi việc lại, cứ chừng này mới thức một lần. Kết quả vẫn đúng vì Realm tính bù theo giờ. */
export const QUIET_MS = 5 * 60_000;
/** Giờ báo thức lúc vắng người: không sớm hơn mốc 5 phút chẵn kế tiếp. */
export const quietAlarm = (next: number, now: number): number => Math.max(next, (Math.floor(now / QUIET_MS) + 1) * QUIET_MS);

/** MUA_TOC_DO: bỏ trống là mùa thật 4 tuần, 0 là mở hết ngay (bắt đầu từ tuần 3), 672 là nén 4 tuần còn 1 giờ. */
export function seasonOptions(text: string | undefined): RealmOptions {
  const n = Number(text?.trim() || 1);
  return { mua: n === 0 ? { tuan: 3 } : { tocDo: n >= 1 && n <= 5000 ? n : 1 } };
}
