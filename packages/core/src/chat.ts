import { CHAT } from "./guild-config";

export const CHAT_CHANNELS = ["the_gioi", "bang"] as const;
export type ChatChannel = (typeof CHAT_CHANNELS)[number];

export interface ChatLine {
  /** Tăng dần trên cả hai kênh, dùng để biết tin nào chưa đọc */
  id: number;
  at: number;
  from: number;
  name: string;
  text: string;
}

export interface ChatState {
  next: number;
  world: ChatLine[];
  guilds: Record<number, ChatLine[]>;
  /** Mấy tin gần đây của từng người, để giới hạn nhịp nói và chặn tin lặp */
  recent: Record<number, { at: number; text: string }[]>;
}

export type ChatError = "tin_trong" | "tin_qua_dai" | "noi_qua_nhanh" | "tin_lap" | "chua_co_bang";

export const newChat = (): ChatState => ({ next: 1, world: [], guilds: {}, recent: {} });

/**
 * Tin về dạng chữ thuần trên một dòng: bỏ ký tự điều khiển, ký tự đảo chiều, ký tự ẩn, dấu chồng quá hai tầng, rồi gộp dấu kiểu NFC.
 * Không đụng tới < > &: nơi hiển thị luôn chèn như chữ, không bao giờ chèn như HTML.
 */
export function cleanChat(raw: string): string {
  return raw
    .replace(/[\p{Cf}\p{Co}\p{Cs}\u034f\u115f\u1160\u3164\uffa0]/gu, "")
    .replace(/\s+/g, " ")
    .replace(/\p{Cc}/gu, "")
    .replace(/(\p{M}{2})\p{M}+/gu, "$1")
    .normalize("NFC")
    .replace(/ +/g, " ")
    .trim();
}

/** Số byte khi lưu dạng UTF-8. */
const bytesOf = (text: string): number => [...text].reduce((n, c) => { const k = c.codePointAt(0)!; return n + (k < 0x80 ? 1 : k < 0x800 ? 2 : k < 0x10000 ? 3 : 4); }, 0);

/** Mọi kênh bang gộp lại quá dài thì bỏ câu cũ nhất của kênh dài nhất, nên một bang nói nhiều không đẩy mất lời của bang khác. */
export function trimChat(s: ChatState): void {
  const all = Object.values(s.guilds);
  for (let n = all.reduce((sum, l) => sum + l.length, 0); n > CHAT.keepAll; n--) all.reduce((a, b) => (b.length > a.length ? b : a)).shift();
}

/** Nói một câu. guild là bang của người nói, chỉ cần cho kênh bang. */
export function say(s: ChatState, from: { id: number; name: string }, channel: ChatChannel, guild: number | null, raw: string, now: number): ChatError | null {
  if (channel === "bang" && guild === null) return "chua_co_bang";
  // Cắt trước khi lọc để tin dài bất thường không tốn công xử lý
  const text = cleanChat(raw.slice(0, CHAT.maxChars * 10));
  if (!text) return "tin_trong";
  if ([...text].length > CHAT.maxChars || bytesOf(text) > CHAT.maxBytes) return "tin_qua_dai";
  for (const id in s.recent) {
    const left = s.recent[id]!.filter((r) => now - r.at < CHAT.repeatMs);
    if (left.length) s.recent[id] = left; else delete s.recent[id];
  }
  const mine = s.recent[from.id] ?? [], same = text.toLocaleLowerCase("vi");
  if (mine.filter((r) => now - r.at < CHAT.burstMs).length >= CHAT.burst) return "noi_qua_nhanh";
  if (mine.at(-1)?.text === same) return "tin_lap";
  // Chỉ cần so với câu cuối, nên những câu trước chỉ giữ giờ
  s.recent[from.id] = [...mine.map((r) => ({ at: r.at, text: "" })), { at: now, text: same }];
  const list = channel === "bang" ? (s.guilds[guild!] ??= []) : s.world;
  list.push({ id: s.next++, at: now, from: from.id, name: from.name, text });
  if (list.length > CHAT.keep) list.splice(0, list.length - CHAT.keep);
  if (channel === "bang") trimChat(s);
  return null;
}

/** Tin một người được đọc. */
export const chatFor = (s: ChatState, guild: number | null): Record<ChatChannel, readonly ChatLine[]> => ({
  the_gioi: s.world,
  bang: guild === null ? [] : s.guilds[guild] ?? [],
});

/** Bang giải tán thì bỏ kênh của bang. */
export function dropGuildChat(s: ChatState, guild: number): void {
  delete s.guilds[guild];
}
