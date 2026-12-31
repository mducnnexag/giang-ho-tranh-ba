import { NIGHT } from "./guild-config";
import type { GuildState } from "./guild";
import { DAY_MS, nextVnHour, vnDay, vnWeekday } from "./hours";
import type { Point } from "./path";
import { hash2 } from "./rng";

/**
 * Đạo Kinh Đêm. Trên giá sách của mỗi thành viên bang mục tiêu có một "tàn quyển".
 * Người ngoài đem quân tới tổng đàn đó, chờ hết giờ lấy, rồi mang về nhà. Bị hạ thì sách rơi tại chỗ, ai tới trước thì nhặt.
 * Người bang mục tiêu không được đi trộm, chỉ được hạ kẻ trộm và nhặt sách bang mình về giá.
 */
export interface NightBook {
  /** Cũng là mã người chủ giá sách */
  id: number;
  guild: number;
  /** gia = còn trên giá, mang = có đạo quân đang mang, roi = nằm giữa đường, mat = đã bị mang về nhà người khác */
  at: "gia" | "mang" | "roi" | "mat";
  /** Đạo quân đang mang, và chủ của nó */
  army: number | null;
  owner: number | null;
  /** Chỗ rơi, và lúc sách tự về giá nếu không ai nhặt */
  fallen: { x: number; z: number; until: number } | null;
}

/** Một đạo quân, theo mã của Realm. */
export interface NightUnit { army: number; owner: number }

export interface NightResult {
  start: number;
  targets: { guild: number; total: number; lost: number }[];
  /** Điểm và Danh Vọng nhận được, cao xếp trước */
  scores: { player: number; points: number; fame: number }[];
}

export interface NightState {
  seed: number;
  /** cho = chưa tới giờ báo, bao = đã công bố mục tiêu, dien = đang diễn ra */
  phase: "cho" | "bao" | "dien";
  /** Giờ mở màn của đêm sắp tới hoặc đang diễn ra */
  start: number;
  /** Bang mục tiêu. Rỗng khi chưa công bố */
  targets: number[];
  /** Người bang mục tiêu lúc mở màn. Vào hay rời bang giữa chừng cũng không đổi phe */
  defenders: Record<number, number>;
  books: NightBook[];
  /** Ai đang lấy sách ở đâu, tới lúc nào thì lấy xong */
  grabs: (NightUnit & { book: number; done: number })[];
  points: Record<number, number>;
  /** "người hạ:kẻ trộm" và "người nhặt:sách" đã tính điểm mấy lần */
  beats: Record<string, number>;
  /** Mỗi bang đã làm mục tiêu mấy lần, lần gần nhất vào ngày nào, để luân phiên */
  turns: Record<number, { n: number; day: number }>;
  last: NightResult | null;
}

export type NightError = "chua_mo_man" | "khong_co_sach" | "chi_phong_thu" | "dang_mang_sach";

export type NightEvent =
  | { type: "cong_bo"; at: number; start: number; targets: number[] }
  | { type: "bat_dau"; at: number; end: number; targets: number[] }
  | { type: "lay_sach"; at: number; army: number; owner: number; book: number }
  | { type: "ve_gia"; at: number; book: number }
  | { type: "ket_thuc"; at: number; result: NightResult };

/** Phần gửi cho người chơi. Không gửi hạt giống, và không lộ ai đang lấy sách ở đâu. */
export type NightView = Pick<NightState, "phase" | "start" | "targets" | "books" | "points" | "last">;
export const nightView = ({ phase, start, targets, books, points, last }: NightState): NightView => ({ phase, start, targets, books, points, last });

/** Đêm kế tiếp mở màn lúc nào, luôn sau `now`. */
export function nextNightStart(now: number): number {
  let t = nextVnHour(now, NIGHT.hour);
  while (!(NIGHT.weekdays as readonly number[]).includes(vnWeekday(t))) t += DAY_MS;
  return t;
}

export const newNight = (now: number, seed: number): NightState =>
  ({ seed, phase: "cho", start: nextNightStart(now), targets: [], defenders: {}, books: [], grabs: [], points: {}, beats: {}, turns: {}, last: null });

/**
 * Bang ít bị chọn nhất, rồi lâu chưa bị chọn nhất thì tới lượt. Bằng nhau thì bốc thăm theo hạt giống.
 * Bang mới tính như bang ít lượt nhất, nên không phải chịu bù những đêm trước khi lập bang.
 */
function pickTargets(s: NightState, guilds: GuildState): number[] {
  const day = vnDay(s.start), ok = Object.values(guilds.guilds).filter((g) => g.members.length >= NIGHT.minMembers).map((g) => g.id);
  for (const id in s.turns) if (!ok.includes(Number(id))) delete s.turns[id];
  const least = Math.min(...Object.values(s.turns).map((t) => t.n)), first = least === Infinity ? 0 : least;
  for (const id of ok) s.turns[id] ??= { n: first, day: 0 };
  ok.sort((a, b) => s.turns[a]!.n - s.turns[b]!.n || s.turns[a]!.day - s.turns[b]!.day || hash2(a, day, s.seed) - hash2(b, day, s.seed) || a - b);
  const chosen = ok.slice(0, ok.length >= NIGHT.minForTwo ? 2 : 1).sort((a, b) => a - b);
  for (const id of chosen) s.turns[id] = { n: s.turns[id]!.n + 1, day };
  return chosen;
}

export const nightEnd = (s: Pick<NightState, "start">): number => s.start + NIGHT.lengthMs;
export const isNightTarget = (s: NightState, player: number): boolean => s.phase === "dien" && s.defenders[player] !== undefined;
/** Sách mà đạo quân này đang mang. */
export const bookOf = (s: NightState, army: number): NightBook | null => s.books.find((b) => b.at === "mang" && b.army === army) ?? null;
const grabOf = (s: NightState, army: number) => s.grabs.find((g) => g.army === army);

/**
 * Trận giữa hai đạo quân này có thuộc sự kiện không. Có thì mọi thương vong chỉ là bị thương nhẹ.
 * Chỉ dùng cho giao tranh ngoài bản đồ. Đánh phá tổng đàn vẫn theo luật thường.
 */
export function nightGentle(s: NightState, a: NightUnit, b: NightUnit): boolean {
  const thief = (u: NightUnit) => !!bookOf(s, u.army) || !!grabOf(s, u.army);
  return s.phase === "dien" && (isNightTarget(s, a.owner) !== isNightTarget(s, b.owner) || thief(a) || thief(b));
}

const score = (s: NightState, player: number, n: number): void => { s.points[player] = (s.points[player] ?? 0) + n; };
function shelve(b: NightBook): void {
  b.at = "gia";
  b.army = b.owner = b.fallen = null;
}
function hand(b: NightBook, u: NightUnit): void {
  b.at = "mang";
  b.army = u.army;
  b.owner = u.owner;
  b.fallen = null;
}

/** Quân đã tới tổng đàn `base` để lấy sách: bắt đầu đếm ngược. Đang đánh nhau vẫn đếm, thua thì rơi sách tại chỗ. */
export function nightArrive(s: NightState, u: NightUnit, base: number, now: number): NightError | null {
  if (s.phase !== "dien") return "chua_mo_man";
  if (isNightTarget(s, u.owner)) return "chi_phong_thu";
  if (bookOf(s, u.army)) return "dang_mang_sach";
  if (s.books.find((b) => b.id === base)?.at !== "gia") return "khong_co_sach";
  if (grabOf(s, u.army)?.book === base) return null;
  nightLeave(s, u.army);
  s.grabs.push({ army: u.army, owner: u.owner, book: base, done: now + NIGHT.grabMs });
  return null;
}

/** Quân rời chỗ lấy sách, tức vừa nhận lệnh đi nơi khác: bỏ đếm ngược. */
export function nightLeave(s: NightState, army: number): void {
  s.grabs = s.grabs.filter((g) => g.army !== army);
}

/** Đạo quân này vừa bại trận ở `at`. `by` là người thắng. Trả về sách bị rơi, nếu có. */
export function nightBeaten(s: NightState, u: NightUnit, by: number | null, [x, z]: Point, now: number): number | null {
  if (s.phase !== "dien") return null;
  const b = bookOf(s, u.army), thief = !!b || !!grabOf(s, u.army);
  nightLeave(s, u.army);
  if (thief && by !== null && isNightTarget(s, by)) {
    const key = `${by}:${u.owner}`, n = s.beats[key] ?? 0;
    if (n < NIGHT.beatPerThief) { s.beats[key] = n + 1; score(s, by, NIGHT.points.beat); }
  }
  if (!b) return null;
  b.at = "roi";
  b.army = b.owner = null;
  b.fallen = { x, z, until: now + NIGHT.dropMs };
  return b.id;
}

/** Quân đứng ngay chỗ sách rơi thì nhặt. Người bang có sách nhặt thì sách về giá ngay. */
export function nightPickup(s: NightState, u: NightUnit, book: number): NightError | null {
  if (s.phase !== "dien") return "chua_mo_man";
  const b = s.books.find((k) => k.id === book);
  if (b?.at !== "roi") return "khong_co_sach";
  if (isNightTarget(s, u.owner)) {
    if (s.defenders[u.owner] !== b.guild) return "chi_phong_thu";
    shelve(b);
    // Mỗi người nhặt lại một quyển chỉ có điểm một lần, để không nhờ người lấy ra rồi trả về mãi
    const key = `${u.owner}:sach${b.id}`;
    if (!s.beats[key]) { s.beats[key] = 1; score(s, u.owner, NIGHT.points.recover); }
    return null;
  }
  if (bookOf(s, u.army)) return "dang_mang_sach";
  nightLeave(s, u.army);
  hand(b, u);
  return null;
}

/** Quân về tới nhà. Có mang sách thì ghi điểm, trả về mã sách. */
export function nightHome(s: NightState, army: number): number | null {
  const b = s.phase === "dien" ? bookOf(s, army) : null;
  if (!b) return null;
  score(s, b.owner!, NIGHT.points.home);
  b.at = "mat";
  b.army = b.owner = null;
  return b.id;
}

/** Giờ của sự kiện gần nhất, để đặt báo thức. */
export function nextNightEvent(s: NightState): number {
  if (s.phase === "cho") return s.start - NIGHT.announceMs;
  if (s.phase === "bao") return s.start;
  return Math.min(nightEnd(s), ...s.grabs.map((g) => g.done), ...s.books.map((b) => b.fallen?.until ?? Infinity));
}

function rest(s: NightState): void {
  s.phase = "cho";
  s.start = nextNightStart(s.start);
  s.targets = [];
  s.defenders = {};
  s.books = [];
  s.grabs = [];
  s.points = {};
  s.beats = {};
}

function announce(s: NightState, guilds: GuildState, at: number): NightEvent[] {
  s.targets = pickTargets(s, guilds);
  if (!s.targets.length) { rest(s); return []; }
  s.phase = "bao";
  return [{ type: "cong_bo", at, start: s.start, targets: [...s.targets] }];
}

function open(s: NightState, guilds: GuildState): NightEvent[] {
  s.targets = s.targets.filter((id) => guilds.guilds[id]);
  if (!s.targets.length) { rest(s); return []; }
  s.phase = "dien";
  for (const guild of s.targets) for (const m of guilds.guilds[guild]!.members) {
    s.defenders[m.id] = guild;
    s.books.push({ id: m.id, guild, at: "gia", army: null, owner: null, fallen: null });
  }
  return [{ type: "bat_dau", at: s.start, end: nightEnd(s), targets: [...s.targets] }];
}

function close(s: NightState): NightEvent[] {
  for (const b of s.books) if (b.at === "gia") score(s, b.id, NIGHT.points.keep);
  const result: NightResult = {
    start: s.start,
    targets: s.targets.map((guild) => {
      const mine = s.books.filter((b) => b.guild === guild);
      return { guild, total: mine.length, lost: mine.filter((b) => b.at === "mat").length };
    }),
    scores: Object.entries(s.points).map(([id, points]) => ({ player: Number(id), points, fame: Math.min(NIGHT.maxFame, points) })).sort((a, b) => b.points - a.points || a.player - b.player),
  };
  s.last = result;
  const at = nightEnd(s);
  rest(s);
  return [{ type: "ket_thuc", at, result }];
}

/** Xử lý mọi việc đã tới giờ, đúng thứ tự. Gọi trước mỗi sự kiện và mỗi lần thức dậy. Sách chưa về tới nhà lúc hết giờ thì trở lại giá, không ai được điểm. */
export function advanceNight(s: NightState, guilds: GuildState, now: number): NightEvent[] {
  const out: NightEvent[] = [];
  for (let t = nextNightEvent(s); t <= now; t = nextNightEvent(s)) {
    if (s.phase === "cho") { out.push(...announce(s, guilds, t)); continue; }
    if (s.phase === "bao") { out.push(...open(s, guilds)); continue; }
    for (const g of [...s.grabs]) {
      if (g.done > t || !s.grabs.includes(g)) continue;
      // Ai tới trước thì được, người đang lấy cùng quyển đó phải thôi
      s.grabs = s.grabs.filter((k) => k.book !== g.book);
      hand(s.books.find((b) => b.id === g.book)!, g);
      out.push({ type: "lay_sach", at: t, army: g.army, owner: g.owner, book: g.book });
    }
    for (const b of s.books) if (b.fallen && b.fallen.until <= t) {
      shelve(b);
      out.push({ type: "ve_gia", at: t, book: b.id });
    }
    if (t === nightEnd(s)) out.push(...close(s));
  }
  return out;
}
