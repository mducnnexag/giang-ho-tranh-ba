import { NO_MODS, addMods, type Mods } from "./combat";
import { HOUR_MS, inWarHours, nextWarEnd, nextWarStart } from "./hours";
import { cellAt, MAP } from "./map";
import type { Point } from "./path";
import { createRng, hash2 } from "./rng";

const MINUTE = 60_000;

export const SCROLL = {
  /** Vùng trung tâm, nơi bí kíp xuất hiện */
  region: 10,
  /** Mỗi tối xuất hiện vào một trong các mốc 20:00, 20:05, ... 20:30 */
  appearStepMs: 5 * MINUTE,
  appearSteps: 7,
  /** Sách về trung tâm giữa buổi thì báo trước chừng này. Còn ít giờ hơn lastCallMs thì để tối mai */
  noticeMs: 5 * MINUTE,
  lastCallMs: 20 * MINUTE,
  /** Đứng yên chừng này thì nhặt được. Sách rơi giữa đường thì nhặt nhanh hơn */
  grabMs: MINUTE,
  fallenGrabMs: 15_000,
  /** Sách rơi mà không ai nhặt thì tự về trung tâm */
  fallenMs: 3 * MINUTE,
  /** Đứng cách sách chừng này là nhặt được */
  reach: 2.5,
  /** Đang mang sách: đi chậm hơn, đánh mạnh hơn */
  slow: 0.2,
  attack: 0.1,
  /** Giữ chừng này thì được 1 điểm */
  pointMs: MINUTE,
  /** Mỗi người giữ tối đa chừng này rồi sách về trung tâm, và người đó nghỉ tới tối hôm sau */
  maxKeepMs: 2 * HOUR_MS,
  /** Đủ chừng này điểm thì học xong. trial = ngưỡng dễ, chỉ dùng khi chơi thử */
  goal: { trial: 60, real: 480 },
} as const;

/** Võ công trong từng quyển, học được tới hết mùa. Ai học xong một quyển thì tối sau có quyển kế tiếp. */
export const SCROLL_BOOKS: readonly { name: string; mods: Partial<Mods>; text: string }[] = [
  { name: "Thiên Tâm Kiếm Phổ", mods: { cong: 0.04 }, text: "Công +4%" },
  { name: "Bàn Thạch Tâm Pháp", mods: { thu: 0.04 }, text: "Thủ +4%" },
  { name: "Truy Vân Bộ", mods: { toc: 0.06 }, text: "Hành quân nhanh hơn 6%" },
  { name: "Trường Xuân Quyết", mods: { mau: 0.04 }, text: "Máu +4%" },
];

/**
 * Một đạo quân tranh sách. side là phe được tính điểm, do Realm quyết định: có bang thì là mã bang,
 * không thì là số âm của mã người chơi, để không trùng mã bang nào.
 */
export interface ScrollUnit { army: number; owner: number; side: number }

export interface ScrollState {
  seed: number;
  /** cho = chưa xuất hiện, dat = nằm trên đất, mang = có đạo quân đang mang, giu = ở Tàng Kinh Các của một người */
  phase: "cho" | "dat" | "mang" | "giu";
  /** cho: lúc xuất hiện. dat: lúc biến mất nếu không ai nhặt. mang: lúc hết giờ. giu: không dùng */
  when: number;
  /** Chỗ sách nằm, hoặc sắp nằm */
  place: Point;
  /** Đang rơi giữa đường, không phải ở trung tâm */
  fallen: boolean;
  /** Xuất hiện ở trung tâm lần thứ mấy, và đang là quyển nào trong SCROLL_BOOKS */
  round: number;
  book: number;
  army: number | null;
  owner: number | null;
  side: number | null;
  /** Bắt đầu tính điểm từ giờ này. Ngoài khung giờ thì là 20:00 tối kế tiếp */
  since: number;
  /** Mỗi người đã giữ bao lâu từ lúc sách rời trung tâm, mili giây */
  kept: Record<number, number>;
  /** Ai đang đứng nhặt, tới lúc nào thì xong */
  grabs: (ScrollUnit & { done: number })[];
  /** Thời gian giữ của mỗi phe, mili giây. Dùng scrollPoints để đổi ra điểm */
  points: Record<number, number>;
  goal: number;
  /** Người vừa giữ đủ giờ, chưa được nhặt lại trước lúc này */
  rest: Record<number, number>;
  learned: { book: number; side: number; owner: number; at: number }[];
}

export type ScrollError = "khong_co_sach" | "qua_xa" | "dang_nghi";

/** Vì sao sách về trung tâm. du_diem = môn phái máy giữ đủ điểm, mà máy thì không học được */
export type ScrollBack = "het_gio" | "du_gio" | "du_diem" | "khong_ai_nhat";
export type ScrollEvent =
  | { type: "hien"; at: number; place: Point }
  | { type: "nhat"; at: number; unit: ScrollUnit }
  /** Thua trận nên mất sách. unit = null thì sách rơi tại chỗ */
  | { type: "mat"; at: number; from: number; place: Point; unit: ScrollUnit | null }
  | { type: "ve_nha"; at: number; owner: number; side: number }
  /** 22:00, sách ở Tàng Kinh Các được bảo hộ và ngừng tính điểm tới tối mai */
  | { type: "tam_dung"; at: number; owner: number }
  | { type: "ve_trung_tam"; at: number; why: ScrollBack; from: number | null; when: number }
  | { type: "hoc_duoc"; at: number; book: number; side: number; owner: number };

let spots: Point[] | null = null;
/** Chỗ trống ở vùng trung tâm, xa danh sơn và cửa ải. */
function centerSpots(): Point[] {
  if (spots) return spots;
  spots = [];
  for (let z = 4; z < MAP.size - 4; z += 2)
    for (let x = 4; x < MAP.size - 4; x += 2) {
      if (![[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].every(([a, b]) => cellAt(x + a!, z + b!) === SCROLL.region)) continue;
      if ([...MAP.passes, ...MAP.sites].every((p) => Math.hypot(p.x - x, p.z - z) >= 8)) spots.push([x, z]);
    }
  return spots;
}

/** Hẹn lần xuất hiện kế tiếp: còn đủ giờ thì trong tối nay, không thì tối mai. */
function sendBack(s: ScrollState, t: number): void {
  s.round++;
  const soon = inWarHours(t) && nextWarEnd(t) - t >= SCROLL.lastCallMs;
  s.phase = "cho";
  s.when = soon ? t + SCROLL.noticeMs : nextWarStart(t) + Math.floor(hash2(s.round, 1, s.seed) * SCROLL.appearSteps) * SCROLL.appearStepMs;
  const all = centerSpots();
  s.place = [...all[Math.floor(createRng(s.seed ^ Math.imul(s.round, 7919))() * all.length)]!];
  s.fallen = false;
  s.army = s.owner = s.side = null;
  s.kept = {};
  s.grabs = [];
  for (const id in s.rest) if (s.rest[id]! <= t) delete s.rest[id];
}

export function newScroll(seed: number, now: number, goal: number = SCROLL.goal.real): ScrollState {
  const s: ScrollState = { seed, phase: "cho", when: 0, place: [0, 0], fallen: false, round: 0, book: 0, army: null, owner: null, side: null, since: 0, kept: {}, grabs: [], points: {}, goal, rest: {}, learned: [] };
  sendBack(s, now);
  return s;
}

// ---------------------------------------------------------------- Hỏi

/** Đạo quân này có đang mang sách không. Có thì đi chậm SCROLL.slow, công thêm SCROLL.attack, và Côn Lôn phải đi đường thường. */
export const carriesScroll = (s: Pick<ScrollState, "phase" | "army">, army: number): boolean => s.phase === "mang" && s.army === army;
/** Người này đang mang hoặc đang giữ sách: không bật được bảo hộ nào. */
export const holdsScroll = (s: Pick<ScrollState, "owner">, owner: number): boolean => s.owner === owner;
/** Tổng đàn đang giữ sách, trong khung giờ thì ai cũng công được, kể cả khi đang có bảo hộ. */
export const scrollExposed = (s: Pick<ScrollState, "phase" | "owner">, owner: number, now: number): boolean => s.phase === "giu" && s.owner === owner && inWarHours(now);

/** Đang giữ thì được thêm bao nhiêu mili giây từ lần chốt sổ gần nhất. */
const running = (s: Pick<ScrollState, "phase" | "since">, now: number): number => (s.phase === "giu" ? Math.max(0, now - s.since) : 0);
/** Điểm của một phe lúc này, tính cả phần đang giữ. */
export const scrollPoints = (s: Pick<ScrollState, "phase" | "since" | "side" | "points">, side: number, now: number): number =>
  Math.floor(((s.points[side] ?? 0) + (s.side === side ? running(s, now) : 0)) / SCROLL.pointMs);

/** Phần cộng thêm từ những quyển các phe này đã học. Mỗi quyển chỉ tính một lần, để người tối nào cũng giữ được sách không mạnh lên mãi. */
export const scrollMods = (s: Pick<ScrollState, "learned">, ...sides: number[]): Mods =>
  SCROLL_BOOKS.filter((_, i) => s.learned.some((l) => sides.includes(l.side) && l.book === i)).reduce((m, b) => addMods(m, { ...NO_MODS, ...b.mods }), { ...NO_MODS });

/** Phần gửi cho mọi người. Người giữ sách bị lộ với cả thế giới, nên Realm phải gửi kèm đạo quân `army` cho ai cũng thấy. */
export interface ScrollView {
  phase: ScrollState["phase"];
  /** Giờ của sự kiện gần nhất: xuất hiện, biến mất, hết giờ, hay giữ đủ */
  when: number;
  /** null khi đang có người mang hoặc giữ: vị trí lấy từ đạo quân hoặc tổng đàn */
  place: Point | null;
  fallen: boolean;
  book: number;
  army: number | null;
  owner: number | null;
  side: number | null;
  since: number;
  /** Người giữ hiện tại đã giữ bao lâu lúc `since`, mili giây */
  kept: number;
  /** Người đang đứng nhặt sắp xong nhất */
  grab: { owner: number; done: number } | null;
  points: Record<number, number>;
  goal: number;
  learned: ScrollState["learned"];
}
export function scrollView(s: ScrollState): ScrollView {
  const { phase, fallen, book, army, owner, side, since, points, goal, learned } = s;
  const first = s.grabs.reduce<ScrollState["grabs"][number] | null>((b, g) => (!b || g.done < b.done ? g : b), null);
  return {
    phase, when: nextScrollEvent({ ...s, grabs: [] }), place: phase === "cho" || phase === "dat" ? s.place : null, fallen, book, army, owner, side, since,
    kept: owner === null ? 0 : (s.kept[owner] ?? 0), grab: first && { owner: first.owner, done: first.done }, points, goal, learned,
  };
}

// ---------------------------------------------------------------- Sự kiện vào. Luôn gọi advanceScroll tới giờ này trước.

/** Quân vừa dừng lại ở `at`. Đứng cạnh sách thì bắt đầu đếm giờ nhặt. Đang đánh nhau thì không tính là đứng yên. */
export function scrollArrive(s: ScrollState, u: ScrollUnit, at: Point, now: number): ScrollError | null {
  if (s.phase !== "dat") return "khong_co_sach";
  if (Math.hypot(at[0] - s.place[0], at[1] - s.place[1]) > SCROLL.reach) return "qua_xa";
  if ((s.rest[u.owner] ?? 0) > now) return "dang_nghi";
  if (!s.grabs.some((g) => g.army === u.army)) s.grabs.push({ ...pick(u), done: now + (s.fallen ? SCROLL.fallenGrabMs : SCROLL.grabMs) });
  return null;
}

/** Quân rời chỗ, hoặc bắt đầu đánh nhau: thôi nhặt. Đánh xong còn đứng đó thì gọi scrollArrive lại, đếm từ đầu. */
export function scrollLeave(s: ScrollState, army: number): void {
  s.grabs = s.grabs.filter((g) => g.army !== army);
}

const pick = ({ army, owner, side }: ScrollUnit): ScrollUnit => ({ army, owner, side });
function hand(s: ScrollState, u: ScrollUnit, t: number): void {
  s.phase = "mang";
  s.when = nextWarEnd(t);
  s.fallen = false;
  s.grabs = [];
  s.army = u.army;
  s.owner = u.owner;
  s.side = u.side;
}

/** Sách đổi chủ sau một trận: bên thắng nhặt ngay. Không có người thắng, hoặc người thắng đang phải nghỉ, thì rơi tại chỗ. */
function lose(s: ScrollState, by: ScrollUnit | null, at: Point, now: number): ScrollEvent {
  const from = s.owner!, unit = by && (s.rest[by.owner] ?? 0) <= now ? pick(by) : null;
  if (unit) hand(s, unit, now);
  else {
    s.phase = "dat";
    s.place = [at[0], at[1]];
    s.fallen = true;
    s.when = Math.min(now + SCROLL.fallenMs, nextWarEnd(now));
    s.army = s.owner = s.side = null;
  }
  return { type: "mat", at: now, from, place: [at[0], at[1]], unit };
}

/** Đạo quân này vừa bại trận ở `at`. `by` là đạo quân thắng, null nếu là sơn tặc hay lính gác. */
export function scrollBeaten(s: ScrollState, army: number, by: ScrollUnit | null, at: Point, now: number): ScrollEvent | null {
  scrollLeave(s, army);
  return carriesScroll(s, army) ? lose(s, by, at, now) : null;
}

/** Tổng đàn của người này vừa bị phá. `by` là đạo quân thắng, sách theo về tay họ. Sau 22:00 sách được bảo hộ nên vẫn ở lại. */
export function scrollSacked(s: ScrollState, owner: number, by: ScrollUnit | null, at: Point, now: number): ScrollEvent | null {
  if (!scrollExposed(s, owner, now)) return null;
  settle(s, now);
  return lose(s, by, at, now);
}

/** Quân về tới nhà. Có mang sách thì cất vào Tàng Kinh Các và bắt đầu tính điểm. */
export function scrollHome(s: ScrollState, army: number, now: number): ScrollEvent | null {
  scrollLeave(s, army);
  if (!carriesScroll(s, army)) return null;
  s.phase = "giu";
  s.army = null;
  s.since = inWarHours(now) ? now : nextWarStart(now);
  return { type: "ve_nha", at: now, owner: s.owner!, side: s.side! };
}

// ---------------------------------------------------------------- Dòng thời gian

/** Chốt sổ: cộng thời gian giữ từ lần chốt trước. */
function settle(s: ScrollState, t: number): void {
  const ms = running(s, t), owner = s.owner!, side = s.side!;
  if (!ms) return;
  s.points[side] = (s.points[side] ?? 0) + ms;
  s.kept[owner] = (s.kept[owner] ?? 0) + ms;
  s.since = t;
}

/** Người này vừa đổi phe. Phần đã giữ tính cho phe cũ, từ giờ tính cho phe mới. Trả về true nếu họ đang mang, giữ hay nhặt sách. */
export function scrollSwitch(s: ScrollState, owner: number, side: number, now: number): boolean {
  const mine = s.owner === owner && s.side !== side, grabs = s.grabs.filter((g) => g.owner === owner);
  if (mine) {
    settle(s, now);
    s.side = side;
  }
  for (const g of grabs) g.side = side;
  return mine || grabs.length > 0;
}

/** Giờ của sự kiện gần nhất, để đặt báo thức. */
export function nextScrollEvent(s: ScrollState): number {
  if (s.phase !== "giu") return Math.min(s.when, ...s.grabs.map((g) => g.done));
  return Math.min(nextWarEnd(s.since), s.since + SCROLL.maxKeepMs - (s.kept[s.owner!] ?? 0), s.since + s.goal * SCROLL.pointMs - (s.points[s.side!] ?? 0));
}

/**
 * Xử lý mọi việc đã tới giờ, đúng thứ tự. Gọi trước mỗi sự kiện và mỗi lần thức dậy. Sách chưa về tới nhà lúc 22:00 thì trở lại trung tâm.
 * learns: người này có học được sách không. Môn phái máy thì không: giữ đủ điểm là mất hết điểm và nhả sách ra cho người khác tranh.
 */
export function advanceScroll(s: ScrollState, now: number, learns: (owner: number) => boolean = () => true): ScrollEvent[] {
  const out: ScrollEvent[] = [];
  const back = (at: number, why: ScrollBack) => {
    const from = s.owner;
    sendBack(s, at);
    out.push({ type: "ve_trung_tam", at, why, from, when: s.when });
  };
  for (let t = nextScrollEvent(s); t <= now; t = nextScrollEvent(s)) {
    if (s.phase === "cho") {
      s.phase = "dat";
      s.when = nextWarEnd(t);
      out.push({ type: "hien", at: t, place: [...s.place] });
    } else if (s.phase === "dat") {
      if (s.when <= t) { back(t, inWarHours(t) ? "khong_ai_nhat" : "het_gio"); continue; }
      // Xong cùng lúc thì ai tới trước được trước
      const g = s.grabs.find((k) => k.done <= t)!;
      hand(s, g, t);
      out.push({ type: "nhat", at: t, unit: pick(g) });
    } else if (s.phase === "mang") back(t, "het_gio");
    else {
      const owner = s.owner!, side = s.side!;
      settle(s, t);
      const full = s.points[side]! >= s.goal * SCROLL.pointMs;
      if (full && !learns(owner)) {
        delete s.points[side];
        s.rest[owner] = nextWarStart(t);
        back(t, "du_diem");
      } else if (full) {
        const book = s.book;
        s.learned.push({ book, side, owner, at: t });
        out.push({ type: "hoc_duoc", at: t, book, side, owner });
        s.book = (book + 1) % SCROLL_BOOKS.length;
        s.points = {};
        s.rest = {};
        // Quyển mới để tối hôm sau, tối nay nghỉ
        sendBack(s, Math.max(t, nextWarEnd(t - 1)));
      } else if (s.kept[owner]! >= SCROLL.maxKeepMs) {
        s.rest[owner] = nextWarStart(t);
        back(t, "du_gio");
      } else {
        s.since = nextWarStart(t);
        out.push({ type: "tam_dung", at: t, owner });
      }
    }
  }
  return out;
}
