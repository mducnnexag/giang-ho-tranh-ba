import { GUILD } from "./guild-config";
import { nextVnHour } from "./hours";
import { cleanName } from "./realm";

export const GUILD_ROLES = ["bang_chung", "duong_chu", "pho_bang", "bang_chu"] as const;
/** Xếp từ thấp lên cao */
export type GuildRole = (typeof GUILD_ROLES)[number];
export const ROLE_NAMES: Record<GuildRole, string> = { bang_chung: "Bang chúng", duong_chu: "Đường chủ", pho_bang: "Phó bang chủ", bang_chu: "Bang chủ" };

/** duyet = duyệt đơn và mời người; duoi, chuc = đuổi và thăng giáng người dưới mình; muc_thu = chỉnh mức thu danh sơn */
export type GuildPower = "duyet" | "duoi" | "chuc" | "muc_thu" | "nhuong" | "giai_tan";
const POWERS: Record<GuildRole, readonly GuildPower[]> = {
  bang_chung: [],
  duong_chu: ["duyet"],
  pho_bang: ["duyet", "duoi", "chuc"],
  bang_chu: ["duyet", "duoi", "chuc", "muc_thu", "nhuong", "giai_tan"],
};
export const roleCan = (role: GuildRole, power: GuildPower): boolean => POWERS[role].includes(power);
export const roleRank = (role: GuildRole): number => GUILD_ROLES.indexOf(role);

/** Cùng hình dạng với tài nguyên bên kinh tế */
export interface GuildHaul { luong: number; go: number; sat: number }

export interface GuildMember {
  id: number;
  role: GuildRole;
  joined: number;
  /** Lần gần nhất thấy vào chơi */
  seen: number;
}

export interface Guild {
  id: number;
  name: string;
  tag: string;
  created: number;
  members: GuildMember[];
  requests: { id: number; at: number }[];
  invites: { id: number; by: number; at: number }[];
  kho: GuildHaul;
  /** Giờ chia kho sắp tới. null = kho chưa có gì để chia */
  chia: number | null;
}

/** Một việc xây đang nhờ giúp. */
export interface HelpJob {
  id: number;
  guild: number;
  player: number;
  /** Mã việc do bên kinh tế đặt, ví dụ mã công trình */
  viec: string;
  /** Tổng thời gian của việc, mili giây */
  total: number;
  /** Giờ xong, đã trừ những lượt giúp */
  end: number;
  by: number[];
}

export interface GuildState {
  next: number;
  guilds: Record<number, Guild>;
  /** Người chơi đang ở bang nào */
  of: Record<number, number>;
  help: HelpJob[];
}

export type GuildError =
  | "chua_co_bang" | "da_co_bang" | "khong_co_bang"
  | "ten_khong_hop_le" | "trung_ten" | "ten_tat_khong_hop_le" | "trung_ten_tat"
  | "bang_day" | "da_xin" | "da_moi" | "khong_co_don" | "khong_co_loi_moi"
  | "khong_du_quyen" | "khong_cung_bang" | "du_pho_bang"
  | "da_nho" | "viec_sap_xong" | "khong_co_viec" | "viec_cua_minh" | "da_giup" | "du_luot";

/** Mùa mới: người và chức giữ nguyên, kho bang về không, việc nhờ giúp bỏ hết. */
export function clearGuildWork(s: GuildState): void {
  s.help = [];
  for (const id in s.guilds) Object.assign(s.guilds[id]!, { kho: { luong: 0, go: 0, sat: 0 }, chia: null });
}

/** chia = chuyển phần này vào kho người chơi. doi_chu = bang chủ vắng lâu, chức đã tự chuyển. */
export type GuildEvent =
  | { type: "chia"; at: number; guild: number; player: number; loot: GuildHaul }
  | { type: "doi_chu"; at: number; guild: number; from: number; to: number };

export interface HelpGiven {
  player: number;
  viec: string;
  /** Bớt chừng này mili giây cho việc đó */
  ms: number;
}

const HAUL = ["luong", "go", "sat"] as const satisfies readonly (keyof GuildHaul)[];

export const newGuilds = (): GuildState => ({ next: 1, guilds: {}, of: {}, help: [] });
export const guildOf = (s: GuildState, player: number): Guild | null => s.guilds[s.of[player] ?? 0] ?? null;
export const memberOf = (s: GuildState, player: number): GuildMember | null => guildOf(s, player)?.members.find((m) => m.id === player) ?? null;
export const leaderOf = (g: Guild): GuildMember => g.members.find((m) => m.role === "bang_chu")!;
/** Cùng bang thì không đánh nhau. Chính mình cũng tính là cùng bang. */
export const sameGuild = (s: GuildState, a: number, b: number): boolean => a === b || (s.of[a] !== undefined && s.of[a] === s.of[b]);

/** Một dòng trong danh sách bang, theo mắt một người chơi. */
export interface GuildBrief {
  id: number;
  name: string;
  tag: string;
  leader: number;
  count: number;
  /** Đã gửi đơn xin vào */
  asked: boolean;
  /** Bang này đang mời mình */
  invited: boolean;
}
/** Mọi bang, đông người xếp trước. */
export const guildList = (s: GuildState, player: number): GuildBrief[] =>
  Object.values(s.guilds)
    .map((g) => ({
      id: g.id, name: g.name, tag: g.tag, leader: leaderOf(g).id, count: g.members.length,
      asked: g.requests.some((r) => r.id === player), invited: g.invites.some((r) => r.id === player),
    }))
    .sort((a, b) => b.count - a.count || a.id - b.id);

/** Tên tắt gồm 2-4 chữ hoặc số, có ít nhất một chữ, luôn viết hoa. */
export function cleanTag(raw: string): string | null {
  const t = raw.normalize("NFC").trim().toLocaleUpperCase("vi");
  return /^[\p{L}\p{N}]{2,4}$/u.test(t) && /\p{L}/u.test(t) ? t : null;
}

function add(s: GuildState, g: Guild, player: number, role: GuildRole, now: number): void {
  g.members.push({ id: player, role, joined: now, seen: now });
  s.of[player] = g.id;
  for (const k of Object.values(s.guilds)) {
    k.requests = k.requests.filter((r) => r.id !== player);
    k.invites = k.invites.filter((r) => r.id !== player);
  }
}

function remove(s: GuildState, g: Guild, player: number): void {
  g.members = g.members.filter((m) => m.id !== player);
  delete s.of[player];
  s.help = s.help.filter((h) => h.player !== player);
}

const join = (s: GuildState, g: Guild, player: number, now: number): GuildError | null => {
  if (g.members.length >= GUILD.maxMembers) return "bang_day";
  add(s, g, player, "bang_chung", now);
  return null;
};

/** Người có quyền trong bang, hoặc mã lỗi. */
function officer(s: GuildState, actor: number, power: GuildPower): { g: Guild; me: GuildMember } | GuildError {
  const g = guildOf(s, actor), me = memberOf(s, actor);
  if (!g || !me) return "chua_co_bang";
  return roleCan(me.role, power) ? { g, me } : "khong_du_quyen";
}

/** Như trên, và người bị tác động phải cùng bang, chức thấp hơn. */
function above(s: GuildState, actor: number, target: number, power: GuildPower): { g: Guild; me: GuildMember; you: GuildMember } | GuildError {
  const r = officer(s, actor, power);
  if (typeof r === "string") return r;
  const you = r.g.members.find((m) => m.id === target);
  if (!you) return "khong_cung_bang";
  return roleRank(you.role) < roleRank(r.me.role) ? { ...r, you } : "khong_du_quyen";
}

export function createGuild(s: GuildState, player: number, rawName: string, rawTag: string, now: number): GuildError | null {
  if (guildOf(s, player)) return "da_co_bang";
  const name = cleanName(rawName), tag = cleanTag(rawTag), low = (t: string) => t.toLocaleLowerCase("vi"), all = Object.values(s.guilds);
  if (!name) return "ten_khong_hop_le";
  if (!tag) return "ten_tat_khong_hop_le";
  if (all.some((g) => low(g.name) === low(name))) return "trung_ten";
  if (all.some((g) => g.tag === tag)) return "trung_ten_tat";
  const g: Guild = { id: s.next++, name, tag, created: now, members: [], requests: [], invites: [], kho: { luong: 0, go: 0, sat: 0 }, chia: null };
  s.guilds[g.id] = g;
  add(s, g, player, "bang_chu", now);
  return null;
}

/** Xin vào bang. Bang đã mời sẵn thì vào luôn. */
export function requestJoin(s: GuildState, player: number, guild: number, now: number): GuildError | null {
  const g = s.guilds[guild];
  if (guildOf(s, player)) return "da_co_bang";
  if (!g) return "khong_co_bang";
  if (g.invites.some((i) => i.id === player)) return join(s, g, player, now);
  if (g.members.length >= GUILD.maxMembers) return "bang_day";
  if (g.requests.some((r) => r.id === player)) return "da_xin";
  g.requests.push({ id: player, at: now });
  return null;
}

export function cancelRequest(s: GuildState, player: number, guild: number): GuildError | null {
  const g = s.guilds[guild];
  if (!g?.requests.some((r) => r.id === player)) return "khong_co_don";
  g.requests = g.requests.filter((r) => r.id !== player);
  return null;
}

export function answerRequest(s: GuildState, actor: number, player: number, accept: boolean, now: number): GuildError | null {
  const r = officer(s, actor, "duyet");
  if (typeof r === "string") return r;
  if (!r.g.requests.some((q) => q.id === player)) return "khong_co_don";
  if (accept) return join(s, r.g, player, now);
  return cancelRequest(s, player, r.g.id);
}

/** Mời một người. Người đó đang xin vào thì nhận luôn. Người gọi phải tự kiểm tra người được mời có thật. */
export function invitePlayer(s: GuildState, actor: number, player: number, now: number): GuildError | null {
  const r = officer(s, actor, "duyet");
  if (typeof r === "string") return r;
  const { g } = r;
  if (guildOf(s, player)) return "da_co_bang";
  if (g.requests.some((q) => q.id === player)) return join(s, g, player, now);
  if (g.members.length >= GUILD.maxMembers) return "bang_day";
  if (g.invites.some((i) => i.id === player)) return "da_moi";
  g.invites.push({ id: player, by: actor, at: now });
  return null;
}

export function answerInvite(s: GuildState, player: number, guild: number, accept: boolean, now: number): GuildError | null {
  const g = s.guilds[guild];
  if (!g?.invites.some((i) => i.id === player)) return "khong_co_loi_moi";
  if (accept) return guildOf(s, player) ? "da_co_bang" : join(s, g, player, now);
  g.invites = g.invites.filter((i) => i.id !== player);
  return null;
}

/** Chức cao trước, rồi người vào sớm, rồi mã nhỏ. */
const heir = (list: readonly GuildMember[]): GuildMember | undefined =>
  [...list].sort((a, b) => roleRank(b.role) - roleRank(a.role) || a.joined - b.joined || a.id - b.id)[0];

/** Rời bang. Bang chủ rời thì người kế tự lên, ưu tiên người còn chơi. Người cuối cùng rời thì bang tan: guilds[id] không còn. */
export function leaveGuild(s: GuildState, player: number, now: number): GuildError | null {
  const g = guildOf(s, player), me = memberOf(s, player);
  if (!g || !me) return "chua_co_bang";
  remove(s, g, player);
  if (!g.members.length) dissolve(s, g);
  else if (me.role === "bang_chu") (heir(g.members.filter((m) => m.seen + GUILD.leaderAwayMs > now)) ?? heir(g.members)!).role = "bang_chu";
  return null;
}

export function kickMember(s: GuildState, actor: number, target: number): GuildError | null {
  const r = above(s, actor, target, "duoi");
  if (typeof r === "string") return r;
  remove(s, r.g, target);
  return null;
}

const deputies = (g: Guild): number => g.members.filter((m) => m.role === "pho_bang").length;

/** Thăng hoặc giáng chức người dưới mình, chỉ tới mức thấp hơn mình. Chức bang chủ thì dùng transferLeader. */
export function setRole(s: GuildState, actor: number, target: number, role: GuildRole): GuildError | null {
  const r = above(s, actor, target, "chuc");
  if (typeof r === "string") return r;
  if (roleRank(role) >= roleRank(r.me.role)) return "khong_du_quyen";
  if (role === "pho_bang" && r.you.role !== role && deputies(r.g) >= GUILD.maxDeputies) return "du_pho_bang";
  r.you.role = role;
  return null;
}

/** Nhường chức. Bang chủ cũ xuống phó bang, hết chỗ thì làm đường chủ. */
export function transferLeader(s: GuildState, actor: number, target: number): GuildError | null {
  const r = above(s, actor, target, "nhuong");
  if (typeof r === "string") return r;
  r.you.role = "bang_chu";
  r.me.role = deputies(r.g) < GUILD.maxDeputies ? "pho_bang" : "duong_chu";
  return null;
}

function dissolve(s: GuildState, g: Guild): void {
  for (const m of g.members) delete s.of[m.id];
  s.help = s.help.filter((h) => h.guild !== g.id);
  delete s.guilds[g.id];
}

/** Giải tán bang. Kho còn gì thì mất, nên giao diện phải hỏi lại. */
export function disbandGuild(s: GuildState, actor: number): GuildError | null {
  const r = officer(s, actor, "giai_tan");
  if (typeof r === "string") return r;
  dissolve(s, r.g);
  return null;
}

/** Báo người chơi vừa vào hoặc vừa ra lệnh. Trả về true khi có ghi lại, tức cần lưu. */
export function guildSeen(s: GuildState, player: number, now: number): boolean {
  const m = memberOf(s, player);
  if (!m || now - m.seen < GUILD.seenEveryMs) return false;
  m.seen = now;
  return true;
}

/* ---------- Giúp nhau ---------- */

export function askHelp(s: GuildState, player: number, viec: string, total: number, end: number, now: number, by: number[] = []): GuildError | null {
  const g = guildOf(s, player);
  if (!g) return "chua_co_bang";
  if (end <= now) return "viec_sap_xong";
  s.help = s.help.filter((h) => h.end > now);
  if (s.help.some((h) => h.player === player && h.viec === viec)) return "da_nho";
  s.help.push({ id: s.next++, guild: g.id, player, viec, total, end, by: [...by] });
  return null;
}

/** Việc đã xong sớm hoặc đã hủy thì gỡ lời nhờ, để lần sau nhờ lại được. */
export function dropHelp(s: GuildState, player: number, viec: string): void {
  s.help = s.help.filter((h) => h.player !== player || h.viec !== viec);
}

function helpProblem(s: GuildState, helper: number, h: HelpJob | undefined, now: number): GuildError | null {
  const g = guildOf(s, helper);
  if (!g) return "chua_co_bang";
  if (!h || h.guild !== g.id || h.end <= now) return "khong_co_viec";
  if (h.player === helper) return "viec_cua_minh";
  if (h.by.includes(helper)) return "da_giup";
  return h.by.length >= GUILD.help.max ? "du_luot" : null;
}

/** Những việc người này còn giúp được. */
export const helpable = (s: GuildState, helper: number, now: number): HelpJob[] => s.help.filter((h) => !helpProblem(s, helper, h, now));

/** Giúp một việc: bớt 1% tổng thời gian, ít nhất 1 phút, không quá phần còn lại. */
export function giveHelp(s: GuildState, helper: number, id: number, now: number): HelpGiven | GuildError {
  const h = s.help.find((k) => k.id === id), bad = helpProblem(s, helper, h, now);
  if (bad) return bad;
  const ms = Math.min(Math.max(GUILD.help.minMs, Math.round(h!.total * GUILD.help.rate)), h!.end - now);
  h!.by.push(helper);
  h!.end -= ms;
  return { player: h!.player, viec: h!.viec, ms };
}

/** Giúp hết mọi việc giúp được bằng một chạm. */
export const helpAll = (s: GuildState, helper: number, now: number): HelpGiven[] =>
  helpable(s, helper, now).map((h) => giveHelp(s, helper, h.id, now) as HelpGiven);

/* ---------- Kho bang và việc theo giờ ---------- */

/** Bỏ thu nhập vào kho bang. Lần chia tới là 22:00 gần nhất. */
export function depositGuild(s: GuildState, guild: number, loot: GuildHaul, now: number): void {
  const g = s.guilds[guild];
  if (!g || !HAUL.some((k) => loot[k] > 0)) return;
  for (const k of HAUL) g.kho[k] += Math.floor(Math.max(0, loot[k]));
  g.chia ??= nextVnHour(now, GUILD.payHour);
}

/** Lúc nào bang chủ bị coi là bỏ bang: vắng đủ 7 ngày VÀ có người khác vào chơi sau người đó. */
function leaderExpiry(g: Guild): number | null {
  const boss = leaderOf(g), later = g.members.filter((m) => m.seen > boss.seen).map((m) => m.seen);
  return later.length ? Math.max(boss.seen + GUILD.leaderAwayMs, Math.min(...later)) : null;
}

/** Giờ của sự kiện bang gần nhất, để đặt báo thức. */
export function nextGuildEvent(s: GuildState): number | null {
  const t = Math.min(...Object.values(s.guilds).flatMap((g) => [g.chia ?? Infinity, leaderExpiry(g) ?? Infinity]));
  return t === Infinity ? null : t;
}

/** Chia đều cho người đã ở đủ một ngày. Phần lẻ để lại lần sau. Chưa ai đủ ngày thì dời sang hôm sau. */
function payOut(g: Guild, at: number): GuildEvent[] {
  const who = g.members.filter((m) => m.joined + GUILD.payStayMs <= at);
  g.chia = who.length ? null : nextVnHour(at, GUILD.payHour);
  if (!who.length) return [];
  const loot: GuildHaul = { luong: 0, go: 0, sat: 0 };
  for (const k of HAUL) {
    loot[k] = Math.floor(g.kho[k] / who.length);
    g.kho[k] -= loot[k] * who.length;
  }
  return HAUL.some((k) => loot[k] > 0) ? who.map((m) => ({ type: "chia", at, guild: g.id, player: m.id, loot: { ...loot } })) : [];
}

/** Xử lý mọi việc đã tới giờ, đúng thứ tự. Gọi trước mỗi lệnh và mỗi lần thức dậy, rồi áp các sự kiện trả về. */
export function advanceGuilds(s: GuildState, now: number): GuildEvent[] {
  const out: GuildEvent[] = [];
  for (let t = nextGuildEvent(s); t !== null && t <= now; t = nextGuildEvent(s)) {
    for (const g of Object.values(s.guilds)) {
      if (g.chia === t) out.push(...payOut(g, t));
      if (leaderExpiry(g) !== t) continue;
      const old = leaderOf(g), to = heir(g.members.filter((m) => m.seen <= t! && m.seen + GUILD.leaderAwayMs > t!))!;
      old.role = "duong_chu";
      to.role = "bang_chu";
      out.push({ type: "doi_chu", at: t, guild: g.id, from: old.id, to: to.id });
    }
  }
  s.help = s.help.filter((h) => h.end > now);
  return out;
}
