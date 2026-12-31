/**
 * Giờ Việt Nam (UTC+7, không có giờ mùa hè), tính bằng số học thuần để máy nào cũng ra cùng kết quả.
 * Mọi mốc giờ vào và ra đều là mili giây kiểu Date.now().
 */
export const HOUR_MS = 3_600_000, DAY_MS = 24 * HOUR_MS;
const SHIFT = 7 * HOUR_MS;

/**
 * Khung giờ tranh đoạt mỗi tối: bí kíp, danh sơn, cửa ải. Từ đúng 20:00:00 tới trước 22:00:00.
 * Chỉ máy chủ kiểm thử và bản chơi thử mới đổi, một lần lúc khởi động: 0 tới 24 là mở cả ngày.
 */
export const WAR_HOURS: { from: number; to: number } = { from: 20, to: 22 };

export interface VnTime {
  /** Số thứ tự ngày, đổi lúc 0:00 giờ Việt Nam */
  day: number;
  /** 0 = chủ nhật, 1 = thứ hai, ... 6 = thứ bảy */
  weekday: number;
  hour: number;
  minute: number;
  second: number;
}

/** Ngày thứ mấy theo giờ Việt Nam. Chỉ dùng để so sánh và lấy hiệu. */
export const vnDay = (now: number): number => Math.floor((now + SHIFT) / DAY_MS);

const weekdayOf = (day: number): number => (((day + 4) % 7) + 7) % 7;
/** 0 = chủ nhật, 1 = thứ hai, ... 6 = thứ bảy */
export const vnWeekday = (now: number): number => weekdayOf(vnDay(now));

/** Mốc giờ của một thời điểm trong ngày `day`, ví dụ vnAt(vnDay(now), 20) là 20:00 hôm nay. */
export const vnAt = (day: number, hour: number, minute = 0): number => day * DAY_MS - SHIFT + hour * HOUR_MS + minute * 60_000;

export function vnTime(now: number): VnTime {
  const day = vnDay(now), s = Math.floor((now - vnAt(day, 0)) / 1000);
  return { day, weekday: weekdayOf(day), hour: Math.floor(s / 3600), minute: Math.floor(s / 60) % 60, second: s % 60 };
}

/** Lần tới đồng hồ chỉ đúng giờ này, luôn sau `now` (đúng giờ đó thì tính sang hôm sau). */
export function nextVnHour(now: number, hour: number, minute = 0): number {
  const t = vnAt(vnDay(now), hour, minute);
  return t > now ? t : t + DAY_MS;
}

export function inWarHours(now: number): boolean {
  const { hour } = vnTime(now);
  return hour >= WAR_HOURS.from && hour < WAR_HOURS.to;
}

/** Lần mở khung tranh đoạt kế tiếp, luôn sau `now`. Đang trong khung thì trả về tối mai. */
export const nextWarStart = (now: number): number => nextVnHour(now, WAR_HOURS.from);
/** Lần đóng khung kế tiếp, luôn sau `now`. Đang trong khung thì là 22:00 tối nay. */
export const nextWarEnd = (now: number): number => nextVnHour(now, WAR_HOURS.to);
