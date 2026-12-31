import { NO_MODS, type Mods, type Tiers, type Troops } from "./combat";
import { SITE, SITE_BONUS } from "./guild-config";
import { depositGuild, guildOf, memberOf, roleCan, type GuildHaul, type GuildState } from "./guild";
import { HOUR_MS, inWarHours, nextVnHour, vnDay } from "./hours";
import { MAP, regionAt, regionById, type Ring } from "./map";
import type { Point } from "./path";

/** Một nơi bang chiếm được: 7 danh sơn (mã 201-207) và 15 cửa ải (mã 101-115), lấy từ bản đồ. */
export interface SiteInfo {
  id: number;
  kind: "danh_son" | "cua_ai";
  name: string;
  x: number;
  z: number;
  /** Cửa ải lấy theo vùng sâu hơn trong hai vùng nó nối */
  ring: Ring;
}

const DEPTH: Record<Ring, number> = { outer: 0, inner: 1, center: 2 };
const ringOf = (region: number): Ring => regionById(region)!.ring;

export const SITE_LIST: readonly SiteInfo[] = [
  ...MAP.sites.map((s): SiteInfo => ({ id: s.id, kind: "danh_son", name: s.name, x: s.x, z: s.z, ring: ringOf(s.region) })),
  ...MAP.passes.map((p): SiteInfo => {
    const [a, b] = [ringOf(p.links[0]), ringOf(p.links[1])];
    return { id: p.id, kind: "cua_ai", name: p.name, x: p.x, z: p.z, ring: DEPTH[a] > DEPTH[b] ? a : b };
  }),
];
/** Danh sơn trung tâm, nơi luận kiếm cuối mùa. */
export const PEAK = SITE_LIST.find((s) => s.kind === "danh_son" && s.ring === "center")!.id;
const INFO = new Map(SITE_LIST.map((s) => [s.id, s]));
export const siteInfo = (id: number): SiteInfo | null => INFO.get(id) ?? null;

export interface SiteHold {
  /** Bang đang giữ. null = lính gác trung lập */
  guild: number | null;
  since: number;
  /** Không ai đánh được tới giờ này */
  shield: number;
  /** Mức thu, phần trăm. Chỉ có ý nghĩa với danh sơn */
  rate: number;
  /** Lính gác trung lập còn lại sau trận hụt, và ngày của con số đó. null = còn đủ */
  guards: { left: Troops; day: number } | null;
  /** Giờ giữ đã được tính điểm mùa tới lúc này. Bỏ trống = chưa tính lần nào */
  counted?: number;
}
export type SitesState = Record<number, SiteHold>;

export type SiteError = "khong_co_noi_nay" | "chua_co_bang" | "ngoai_gio" | "dang_mien_chien" | "dang_giu" | "khong_du_quyen" | "muc_thu_sai";

const neutral = (now: number): SiteHold => ({ guild: null, since: now, shield: 0, rate: SITE.minRate, guards: null });
export const newSites = (now: number): SitesState => Object.fromEntries(SITE_LIST.map((s) => [s.id, neutral(now)]));

/** Danh sơn và cửa ải chỉ đánh được trong khung 20:00-22:00. Trận mở trước 22:00 thì cứ đánh cho xong. */
export const siteOpen = (siteId: number, now: number): boolean => INFO.has(siteId) && inWarHours(now);

/** Vì sao người của bang này chưa đánh được nơi này. null = đánh được. Hỏi lúc quân tới nơi, trước khi mở trận. */
export function attackProblem(s: SitesState, siteId: number, guildId: number | null, now: number): SiteError | null {
  const h = s[siteId];
  if (!h) return "khong_co_noi_nay";
  if (guildId === null) return "chua_co_bang";
  if (h.guild === guildId) return "dang_giu";
  if (!siteOpen(siteId, now)) return "ngoai_gio";
  return now < h.shield ? "dang_mien_chien" : null;
}

const triple = (t: Readonly<Tiers>): Troops => ({ quyen: [...t], khinh: [...t], am: [...t] });
const copy = (q: Troops): Troops => ({ quyen: [...q.quyen], khinh: [...q.khinh], am: [...q.am] });
/** Lính gác trung lập đang có. Mỗi ngày hồi đủ. Nơi có bang giữ thì không còn lính gác: quân giữ do người chơi đóng. */
export function guardsAt(s: SitesState, siteId: number, now: number): Troops | null {
  const h = s[siteId], i = INFO.get(siteId);
  if (!h || !i || h.guild !== null) return null;
  return h.guards?.day === vnDay(now) ? copy(h.guards.left) : triple(SITE.guards[i.kind === "danh_son" ? "site" : "pass"][i.ring]);
}
/** Đánh hụt: ghi lại lính gác còn sống. Trong ngày hôm đó người sau đánh tiếp. */
export function guardsLeft(s: SitesState, siteId: number, left: Troops, now: number): void {
  const h = s[siteId];
  if (h && h.guild === null) h.guards = { left: copy(left), day: vnDay(now) };
}

/** Bang này vừa hạ hết quân giữ. Không xét lại khung giờ, vì trận mở trước 22:00 có thể xong muộn hơn một chút. */
export function captured(s: SitesState, siteId: number, guildId: number, now: number): SiteError | null {
  const h = s[siteId];
  if (!h) return "khong_co_noi_nay";
  if (h.guild === guildId) return "dang_giu";
  s[siteId] = { guild: guildId, since: now, shield: now + SITE.shieldMs, rate: SITE.minRate, guards: null };
  return null;
}

/** Bang tan: mọi nơi bang đang giữ trở lại cho lính gác trung lập. */
export function releaseSites(s: SitesState, guildId: number, now: number): void {
  for (const id of sitesOf(s, guildId)) s[id] = neutral(now);
}

/** Số giờ tròn bang đã giữ nơi này từ lần tính trước. Gọi lúc nửa đêm và ngay trước khi đổi chủ. */
export function holdHours(s: SitesState, siteId: number, now: number): number {
  const h = s[siteId]!;
  if (h.guild === null) return 0;
  const hours = Math.floor((now - (h.counted ?? h.since)) / HOUR_MS);
  h.counted = now;
  return hours;
}

/** Nửa đêm kế tiếp phải tính giờ giữ. null = chưa bang nào giữ gì */
export function nextHoldCount(s: SitesState): number | null {
  let t = Infinity;
  for (const id in s) if (s[id]!.guild !== null) t = Math.min(t, nextVnHour(s[id]!.counted ?? s[id]!.since, 0));
  return t === Infinity ? null : t;
}

export const sitesOf = (s: SitesState, guildId: number): number[] => SITE_LIST.filter((i) => s[i.id]?.guild === guildId).map((i) => i.id);

const held = (s: SitesState, guildId: number | null) => (guildId === null ? [] : sitesOf(s, guildId).flatMap((id) => SITE_BONUS[id] ?? []));

/** Thưởng của mọi danh sơn đang giữ, cho quân của cả bang. Cửa ải không nằm trong đây. */
export function guildMods(s: SitesState, guildId: number | null): Mods {
  const out: Mods = { ...NO_MODS };
  for (const { mods } of held(s, guildId)) for (const k in mods) out[k as keyof Mods] += mods[k as keyof Mods]!;
  for (const k in out) out[k as keyof Mods] = Math.min(SITE.bonusCap, out[k as keyof Mods]);
  return out;
}

/** Phần cộng cho sản lượng mọi nhà của người trong bang, 0.08 = +8%. */
export const guildYield = (s: SitesState, guildId: number | null): number =>
  Math.min(SITE.bonusCap, held(s, guildId).reduce((a, b) => a + (b.sanLuong ?? 0), 0));

/** Quân giữ danh sơn được cộng thủ: thu càng nhẹ, dân trong vùng càng giúp nhiều. */
export function siteGuardMods(s: SitesState, siteId: number): Mods {
  const h = s[siteId], k = h && h.guild !== null && SITE_BONUS[siteId] ? (SITE.maxRate - h.rate) / (SITE.maxRate - SITE.minRate) : 0;
  return { ...NO_MODS, thu: SITE.guardBonus * k };
}

/** Bang chủ chỉnh mức thu, số nguyên từ 5 tới 15 (phần trăm). */
export function setSiteRate(s: SitesState, guilds: GuildState, actor: number, siteId: number, rate: number): SiteError | null {
  const me = memberOf(guilds, actor), g = guildOf(guilds, actor), h = s[siteId];
  if (!me || !g) return "chua_co_bang";
  if (!h || !SITE_BONUS[siteId]) return "khong_co_noi_nay";
  if (h.guild !== g.id || !roleCan(me.role, "muc_thu")) return "khong_du_quyen";
  if (!Number.isInteger(rate) || rate < SITE.minRate || rate > SITE.maxRate) return "muc_thu_sai";
  h.rate = rate;
  return null;
}

/** Trại ở đây thuộc phần thu của danh sơn nào: danh sơn gần nhất trong cùng vùng. Vùng ngoài không có danh sơn nên không ai thu. */
export function siteNear([x, z]: Point): number | null {
  const region = regionAt(x, z)?.id;
  const near = MAP.sites.filter((k) => k.region === region).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z) || a.id - b.id);
  return near[0]?.id ?? null;
}

/**
 * Có người vừa dẹp trại ở `at` và nhận `loot`. Bang giữ danh sơn gần đó được thêm một phần vào kho.
 * Phần này do hệ thống tạo ra: người dẹp trại vẫn nhận đủ, không mất gì.
 */
export function collect(s: SitesState, guilds: GuildState, at: Point, loot: GuildHaul, now: number): { site: number; guild: number; loot: GuildHaul } | null {
  const site = siteNear(at), h = site === null ? null : s[site];
  if (site === null || !h || h.guild === null || !guilds.guilds[h.guild]) return null;
  const cut = (n: number) => Math.floor((Math.max(0, n) * h.rate) / 100);
  const part: GuildHaul = { luong: cut(loot.luong), go: cut(loot.go), sat: cut(loot.sat) };
  if (!part.luong && !part.go && !part.sat) return null;
  depositGuild(guilds, h.guild, part, now);
  return { site, guild: h.guild, loot: part };
}

/** Khoảng cách từ một điểm tới đoạn thẳng. */
function gap(x: number, z: number, [ax, az]: Point, [bx, bz]: Point): number {
  const dx = bx - ax, dz = bz - az, d = dx * dx + dz * dz;
  const t = d ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / d)) : 0;
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

/**
 * Cửa ải KHÔNG khóa đường của ai, để không ai bị nhốt trong vùng của mình.
 * Người của bang giữ cửa chỉ được đi nhanh hơn 10% khi lộ trình qua cửa đó. Qua nhiều cửa vẫn chỉ tính một lần.
 * Trả về phần cộng vào tốc độ của cả chuyến, tính một lần lúc xuất phát.
 */
export function passSpeed(s: SitesState, guildId: number | null, path: readonly Point[]): number {
  if (guildId === null) return 0;
  const through = MAP.passes.some((p) => s[p.id]?.guild === guildId && path.some((q, i) => i > 0 && gap(p.x, p.z, path[i - 1]!, q) < SITE.passReach));
  return through ? SITE.passSpeed : 0;
}

/** Những vòng tròn cả bang nhìn thấy nhờ nơi đang giữ. */
export const guildSight = (s: SitesState, guildId: number | null): { x: number; z: number; r: number }[] =>
  guildId === null ? [] : sitesOf(s, guildId).map((id) => {
    const i = INFO.get(id)!;
    return { x: i.x, z: i.z, r: i.kind === "cua_ai" ? SITE.passSight : SITE.siteSight };
  });
