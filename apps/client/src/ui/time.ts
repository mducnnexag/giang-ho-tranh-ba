import { vnDay, vnTime } from "@giang-ho/core";

/** Khoảng thời gian, hai đơn vị lớn nhất: "3 ngày 4 giờ", "12 phút 5 giây". */
export function span(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000)), units = [[86400, "ngày"], [3600, "giờ"], [60, "phút"], [1, "giây"]] as const;
  const i = Math.max(0, units.findIndex(([n]) => s >= n)), [n, name] = s ? units[i]! : units[3];
  const next = units[units.indexOf(units.find((u) => u[0] === n)!) + 1], rest = next ? Math.floor((s % n) / next[0]) : 0;
  return `${Math.floor(s / n)} ${name}${rest && next ? ` ${rest} ${next[1]}` : ""}`;
}

/** Đồng hồ đếm ngược dạng 12:05. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const WEEKDAYS = ["Chủ nhật", "thứ Hai", "thứ Ba", "thứ Tư", "thứ Năm", "thứ Sáu", "thứ Bảy"];
const hour = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });
const date = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "numeric", month: "numeric" });

/**
 * Buổi nào, nói như người Việt: "tối nay", "sáng mai", "tối thứ Bảy", "tối 12/1".
 * Từ 0 tới 4 giờ mà sắp tới thì là "khuya nay", dù lịch đã sang ngày khác.
 */
export function dayPart(at: number, now: number): string {
  const h = vnTime(at).hour, days = vnDay(at) - vnDay(now);
  if (h < 5 && at - now < 12 * 3_600_000) return "khuya nay";
  const part = h < 11 ? "sáng" : h < 14 ? "trưa" : h < 18 ? "chiều" : "tối";
  return `${part} ${days <= 0 ? "nay" : days === 1 ? "mai" : days < 7 ? WEEKDAYS[vnTime(at).weekday] : date.format(at)}`;
}

/** Hẹn giờ: "20:00 tối nay". */
export const appoint = (at: number, now: number): string => `${hour.format(at)} ${dayPart(at, now)}`;
