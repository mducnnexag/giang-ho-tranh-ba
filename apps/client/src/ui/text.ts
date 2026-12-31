import { BASE_ID, MAP, POST_ID, SECTS, TROOPS, arrivalTime, kindOf, siteInfo, type Tiers, type TroopId } from "@giang-ho/core";
import type { ArmyView } from "@giang-ho/protocol";
import type { Game } from "../game/game";
import { placeName } from "../scene/world";

const nf = new Intl.NumberFormat("vi-VN");
export const num = (n: number): string => nf.format(Math.floor(n));

export function duration(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60);
  if (h) return `${h} giờ ${m % 60} phút`;
  if (m) return `${m} phút ${s % 60} giây`;
  return `${s} giây`;
}

/** Giờ Việt Nam, vì mọi khung giờ trong game đều theo giờ này. */
const clock = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
export const timeOf = (ms: number): string => clock.format(ms);
export function ago(ms: number): string {
  const m = Math.floor(ms / 60_000);
  return m < 1 ? "vừa xong" : m < 60 ? `${m} phút trước` : m < 1440 ? `${Math.floor(m / 60)} giờ trước` : `${Math.floor(m / 1440)} ngày trước`;
}

export const where = (x: number, z: number): string => placeName(x, z) ?? "núi sông hiểm trở";
export const region = (id: number) => MAP.regions.find((r) => r.id === id)!;
export const sum = (t: Tiers): number => t[0] + t[1] + t[2];
export const range = ([a, b]: [number, number]): string => `${num(a)} đến ${num(b)}`;

/** Khắc chế giữa hai hệ, nói cho người ra lệnh. */
export function counterText(mine: TroopId, theirs: TroopId): string {
  if (TROOPS[mine].beats === theirs) return `${TROOPS[mine].name} khắc ${TROOPS[theirs].name}: bạn có lợi.`;
  if (TROOPS[theirs].beats === mine) return `${TROOPS[theirs].name} khắc ${TROOPS[mine].name}: bạn bất lợi.`;
  return "";
}

/** Đạo quân đang làm gì, một câu. */
export function armyText(g: Game, a: ArmyView, now: number): string {
  const end = a.path.at(-1)!, left = arrivalTime(a) - now, foe = a.muc === null ? null : targetName(g, a.muc);
  const site = a.muc !== null && kindOf(a.muc) === "diem" ? a.muc - POST_ID : null, held = site !== null && g.guildId(a.owner) !== null && g.sites[site]?.guild === g.guildId(a.owner);
  if (a.lay) return `Đang lấy tàn quyển, còn ${duration(a.lay - now)}`;
  if (held && (a.state === "dung" || a.state === "danh")) return `${a.state === "danh" ? "Đang chống giữ" : "Đang giữ"} ${foe}`;
  if (a.state === "danh") return `Đang đánh ${foe ?? "nhau"} ở ${where(...end)}`;
  if (a.state === "ve") return `${a.thua ? "Bại trận, đang chạy về" : "Đang về"}, còn ${duration(left)}`;
  if (a.state === "dung" || left <= 0) return `Đóng quân ở ${where(...end)}`;
  return `${foe ? `Đang tới ${held ? "giữ" : a.lay === 0 ? "lấy sách ở" : "đánh"} ${foe}` : `Đang tới ${where(...end)}`}, còn ${duration(left)}`;
}

export function targetName(g: Game, id: number): string | null {
  switch (kindOf(id)) {
    case "quan": { const a = g.armies.get(id); return a ? (g.slotOf(a) !== null ? "quân của bạn" : `quân ${a.name}`) : null; }
    case "nha": { const p = g.people.get(id - BASE_ID); return p ? (p[0] === g.me?.id ? "tổng đàn của bạn" : `tổng đàn ${p[1]}`) : null; }
    case "trai": { const c = g.camps.get(id); return c ? `trại cấp ${c.cap}` : "trại sơn tặc"; }
    case "diem": return siteInfo(id - POST_ID)?.name ?? null;
  }
}

export const sectName = (s: keyof typeof SECTS | null): string => (s ? SECTS[s].name : "Sơn tặc");
