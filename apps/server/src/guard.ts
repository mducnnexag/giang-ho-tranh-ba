import type { RealmOptions } from "@giang-ho/core";

/** Các rào chắn chống phá: nhịp lệnh, số tài khoản mỗi IP, số lần đoán mã mời. */

/** Bị từ chối vì gửi quá nhanh quá chừng này lần thì ngắt kết nối. Mỗi lần được nhận thì tha bớt 5 lần */
export const MAX_STRIKES = 40, FORGIVE = 5;

/** Xô thẻ: trung bình rate lệnh mỗi giây, cho dồn tối đa burst lệnh. */
export class Bucket {
  private strikes = 0;
  private tokens: number;
  private at: number;
  constructor(private readonly rate: number, private readonly burst: number, now: number) {
    this.tokens = burst;
    this.at = now;
  }
  take(now: number): boolean {
    this.tokens = Math.min(this.burst, this.tokens + (Math.max(0, now - this.at) / 1000) * this.rate);
    this.at = now;
    if (this.tokens < 1) {
      this.strikes++;
      return false;
    }
    this.tokens--;
    this.strikes = Math.max(0, this.strikes - FORGIVE);
    return true;
  }
  /** Gửi dồn dập mãi không chịu chậm lại (đều đều hơn 30 lệnh mỗi giây): client thật không bao giờ như vậy */
  get flooding(): boolean {
    return this.strikes > MAX_STRIKES;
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

/** Nhớ tối đa chừng này mạng mỗi ngày, để kẻ phá dùng nhiều mạng không làm phình dòng lưu trữ */
export const MAX_COUNTED = 2000;

/** Đếm thêm một lần cho mạng này. Sổ đầy thì quên mạng ghi từ lâu nhất. */
export function bump(c: Record<string, number>, ip: string): void {
  if (c[ip] === undefined) {
    const old = Object.keys(c);
    if (old.length >= MAX_COUNTED) delete c[old[0]!];
  }
  c[ip] = (c[ip] ?? 0) + 1;
}

/** SQLite của Durable Object chỉ nhận tối đa 2 MB mỗi dòng */
export const MAX_ROW_BYTES = 2_000_000;
/** Mỗi đơn vị của chuỗi dài nhiều nhất 3 byte, nên chuỗi ngắn thì khỏi đếm. */
export const tooBig = (data: string): boolean => data.length * 3 > MAX_ROW_BYTES && new TextEncoder().encode(data).length > MAX_ROW_BYTES;

/** Hạn mức ghi mỗi ngày của gói miễn phí. Vượt quá thì Cloudflare từ chối mọi lần ghi tới nửa đêm UTC */
export const FREE_WRITES = 100_000;
/** Phần chừa lại cho những lần ghi không chờ được: danh sơn đổi chủ, tài khoản mới, khóa người */
export const URGENT_WRITES = 5_000;
/** Phần cuối cùng, chỉ để đặt báo thức sang ngày mới */
export const LAST_WRITES = 100;

export const midnight = (now: number): number => (dayOf(now) + 1) * 86_400_000;

/**
 * Bao nhiêu giây ghi một lần. `rows` là số dòng của mỗi lần ghi. Dùng chưa tới 30% hạn mức thì cứ nhịp thường,
 * quá rồi thì lấy số dòng còn lại chia đều cho thời gian còn lại trong ngày. Hết phần thì đợi tới nửa đêm UTC.
 */
export function savePeriod(base: number, writtenToday: number, rows: number, now: number): number {
  const left = FREE_WRITES - URGENT_WRITES - writtenToday, rest = Math.ceil((midnight(now) - now) / 1000);
  if (left < rows) return rest + 1;
  return writtenToday < FREE_WRITES * 0.3 ? base : Math.min(rest + 1, Math.max(base, Math.ceil((rows * rest) / left)));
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

/**
 * Mạng của một địa chỉ. Một nhà dùng IPv6 có cả một dải /64 nên đổi địa chỉ thoải mái:
 * phải đếm theo dải, nếu không thì hạn mức tài khoản và số lần đoán mã mời là vô nghĩa.
 */
export function netOf(ip: string): string {
  if (!ip.includes(":")) return ip;
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1]!;
  const [head = "", tail] = ip.toLowerCase().split("%")[0]!.split("::");
  const a = head ? head.split(":") : [], b = tail ? tail.split(":") : [];
  const full = tail === undefined ? a : [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}

/** Chạy trên chính máy mình (wrangler dev, thử tải, e2e): không đếm kết nối theo mạng. Trên Cloudflare không bao giờ có địa chỉ này. */
export const isLocal = (ip: string): boolean => ["", "127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ip);

export const MAX_SOCKETS = 400;
/** Số kết nối cùng lúc tối đa từ một mạng: đủ cho cả nhóm bạn dùng chung mạng di động (chung một IPv4), không đủ để chiếm hết chỗ */
export const MAX_PER_NET = 40;
/** Nối vào mà chưa đăng nhập hay lập phái quá chừng này thì phải nhường chỗ khi hết chỗ */
export const IDLE_MS = 2 * 60_000;

/** Một kết nối đang mở: từ mạng nào, của ai (chưa vào thì chưa có), nối từ lúc nào. */
export interface Seat { ip: string; id?: number; luc: number }

/**
 * Có thêm một kết nối thì xếp chỗ thế nào: số thứ tự kết nối phải nhường chỗ, null nếu còn chỗ, hoặc mã HTTP để từ chối.
 * Kết nối treo không tốn gì khi máy chủ ngủ, nên không hẹn giờ đi dọn: chỉ khi hết chỗ mới mời người treo lâu nhất ra.
 */
export function findSeat(seats: readonly Seat[], ip: string, local: boolean, now: number): { nhuong: number | null } | { tuChoi: 429 | 503 } {
  const crowded = !local && seats.filter((s) => s.ip === ip).length >= MAX_PER_NET;
  if (!crowded && seats.length < MAX_SOCKETS) return { nhuong: null };
  let out = -1;
  seats.forEach((s, i) => { if (s.id === undefined && now - s.luc >= IDLE_MS && (!crowded || s.ip === ip) && (out < 0 || s.luc < seats[out]!.luc)) out = i; });
  return out < 0 ? { tuChoi: crowded ? 429 : 503 } : { nhuong: out };
}
