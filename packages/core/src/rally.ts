import { RALLY } from "./guild-config";
import { guildOf, type GuildState } from "./guild";

/** Hội quân: gom tối đa 5 đạo quân cùng bang rồi xuất phát một lượt. Ở đây chỉ giữ danh sách và giờ, việc gộp quân do Realm lo. */
export interface Rally {
  id: number;
  guild: number;
  /** Mã mục tiêu, cùng cách đánh số với lệnh đánh */
  muc: number;
  created: number;
  /** Giờ xuất phát. Đủ quân thì đi ngay */
  depart: number;
  /** Người đầu tiên là chủ xướng. slot = đạo quân số mấy của người đó */
  members: { id: number; slot: number; at: number }[];
}
export interface RallyState {
  next: number;
  list: Rally[];
}

export type RallyError = "chua_co_bang" | "gio_cho_sai" | "dang_hoi_quan" | "khong_co_hoi_quan" | "da_tham_gia" | "du_quan" | "khong_phai_chu_xuong" | "la_chu_xuong";

/** roi = một người không còn trong bang nên bị gạch tên. huy = chủ xướng không còn trong bang. Cả hai: trả quân về cho họ. */
export type RallyEvent =
  | { type: "xuat_phat"; at: number; rally: Rally }
  | { type: "huy"; at: number; rally: Rally }
  | { type: "roi"; at: number; rally: Rally; player: number; slot: number };

export const newRallies = (): RallyState => ({ next: 1, list: [] });
export const rallyLeader = (r: Rally): number => r.members[0]!.id;
export const ralliesOf = (s: RallyState, guild: number | null): Rally[] => s.list.filter((r) => r.guild === guild);
/** Đạo quân này đang chờ hội quân ở đâu. Đang chờ thì không nhận lệnh khác. */
export const rallyWith = (s: RallyState, player: number, slot: number): Rally | null => s.list.find((r) => r.members.some((m) => m.id === player && m.slot === slot)) ?? null;

/** Mở hội quân. Mục tiêu có thật và có được đánh không thì người gọi tự kiểm tra. */
export function startRally(s: RallyState, guilds: GuildState, player: number, slot: number, muc: number, minutes: number, now: number): RallyError | null {
  const g = guildOf(guilds, player);
  if (!g) return "chua_co_bang";
  if (!(RALLY.waits as readonly number[]).includes(minutes)) return "gio_cho_sai";
  if (rallyWith(s, player, slot)) return "dang_hoi_quan";
  s.list.push({ id: s.next++, guild: g.id, muc, created: now, depart: now + minutes * 60_000, members: [{ id: player, slot, at: now }] });
  return null;
}

/** Góp một đạo quân. Mỗi người góp một đạo, để nhiều người cùng có mặt. Đủ 5 thì xuất phát ở lần advanceRallies kế tiếp. */
export function joinRally(s: RallyState, guilds: GuildState, player: number, slot: number, id: number, now: number): RallyError | null {
  const g = guildOf(guilds, player), r = s.list.find((k) => k.id === id);
  if (!g) return "chua_co_bang";
  if (!r || r.guild !== g.id || (r.depart <= now && r.members.length < RALLY.maxArmies)) return "khong_co_hoi_quan";
  if (r.members.some((m) => m.id === player)) return "da_tham_gia";
  if (rallyWith(s, player, slot)) return "dang_hoi_quan";
  if (r.members.length >= RALLY.maxArmies) return "du_quan";
  r.members.push({ id: player, slot, at: now });
  if (r.members.length === RALLY.maxArmies) r.depart = now;
  return null;
}

export function leaveRally(s: RallyState, player: number, id: number): RallyError | null {
  const r = s.list.find((k) => k.id === id);
  if (!r?.members.some((m) => m.id === player)) return "khong_co_hoi_quan";
  if (rallyLeader(r) === player) return "la_chu_xuong";
  r.members = r.members.filter((m) => m.id !== player);
  return null;
}

export function cancelRally(s: RallyState, player: number, id: number): RallyError | null {
  const r = s.list.find((k) => k.id === id);
  if (!r) return "khong_co_hoi_quan";
  if (rallyLeader(r) !== player) return "khong_phai_chu_xuong";
  s.list = s.list.filter((k) => k !== r);
  return null;
}

export const nextRallyEvent = (s: RallyState): number | null => (s.list.length ? Math.min(...s.list.map((r) => r.depart)) : null);

/** Gạch người đã rời bang, rồi cho xuất phát những đội đã tới giờ. Gọi trước và sau mỗi lệnh, và mỗi lần thức dậy. */
export function advanceRallies(s: RallyState, guilds: GuildState, now: number): RallyEvent[] {
  const out: RallyEvent[] = [];
  for (const r of s.list) {
    const gone = r.members.filter((m) => guildOf(guilds, m.id)?.id !== r.guild);
    if (gone.some((m) => m.id === rallyLeader(r))) { out.push({ type: "huy", at: now, rally: r }); continue; }
    r.members = r.members.filter((m) => !gone.includes(m));
    out.push(...gone.map((m): RallyEvent => ({ type: "roi", at: now, rally: r, player: m.id, slot: m.slot })));
  }
  const over = out.flatMap((e) => (e.type === "huy" ? [e.rally] : []));
  const due = s.list.filter((r) => !over.includes(r) && r.depart <= now).sort((a, b) => a.depart - b.depart || a.id - b.id);
  s.list = s.list.filter((r) => !over.includes(r) && !due.includes(r));
  return [...out, ...due.map((rally): RallyEvent => ({ type: "xuat_phat", at: rally.depart, rally }))];
}
