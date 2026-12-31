import { CAMP_SLOTS, campTroops, placeCamp } from "./camps";
import { addBots, botPlay, isBot, nextBotTurn } from "./bots";
import { NO_MODS, addMods, casualties, countTroops, defeated, makeFighter, share, tick, troopsOf, type Fighter, type Ground, type Mods, type Part, type Tiers, type Troops } from "./combat";
import { CONFIG, SECTS, TROOPS, marchSpeed, type SectId } from "./config";
import { addWounded, advanceEconomy, armyCapacity, armySlots, grant, loseTroops, newEconomy, noteQuest, plunder, resourcesAt, returnTroops, takeTroops, type EconomyError, type QuestEvent } from "./economy";
import { banditReward } from "./economy-config";
import { heroMods, heroSpells, type HeroId, type OwnedHero } from "./heroes";
import { inWarHours, vnDay } from "./hours";
import { autoMuster, autoTroop, type Muster } from "./muster";
import { MAP, cellAt } from "./map";
import { arrivalTime, contactTime, pathLength, positionAt, restOfPath, travelTime } from "./march";
import { findPath, nearestWalkable, shorten, type Point } from "./path";
import { createRng, hash2 } from "./rng";
import { SCROLL, SCROLL_BOOKS, advanceScroll, carriesScroll, holdsScroll, newScroll, nextScrollEvent, scrollArrive, scrollBeaten, scrollExposed, scrollHome, scrollLeave, scrollMods, scrollSacked, scrollView, type ScrollEvent, type ScrollState, type ScrollUnit } from "./scroll";
import { pickBase } from "./spawn";
import { BASE_ID, CAMP_ID, MAX_SLOTS, POST_ID, kindOf, type Army, type ArmyPart, type Camp, type Enemy, type Ledger, type Loot, type Next, type Player, type Report, type ReportKind, type Scout, type Stand, type Trap } from "./state";

/** Vùng nhìn, tính bằng mảnh 32 ô: từ mảnh (x0, z0) tới trước mảnh (x1, z1). */
export type Area = [x0: number, z0: number, x1: number, z1: number];
export const CHUNK = 32;

export type RealmError =
  | "ten_khong_hop_le" | "trung_ten" | "het_cho"
  | "khong_toi_duoc" | "da_o_do" | "khong_co_quan" | "dang_bai_tran" | "het_dao_quan" | "so_quan_sai" | "khong_du_quan" | "hiep_khach_ban" | "dang_bi_cong"
  | "muc_tieu_mat" | "quan_minh" | "dang_bao_ho" | "vua_thoat" | "ngoai_gio" | "khong_duoi_kip"
  | "phai_khong_co_bay" | "het_bay" | "bay_qua_xa" | "bay_qua_gan"
  | "het_tham_tu";

/** Nơi tới: một điểm trên bản đồ, hoặc một mục tiêu để đánh */
export type Destination = Point | { muc: number };

const PLAYER_ROWS = 16, ARMY_ROWS = 4, REPORT_ROWS = 8;
const ARMY_ROW = PLAYER_ROWS, REPORT_ROW = ARMY_ROW + ARMY_ROWS, CAMP_ROW = REPORT_ROW + REPORT_ROWS, WORLD_ROW = CAMP_ROW + 1;
/** Dòng của riêng máy chủ. Bản lưu cũ đã đặt nó ở đây nên các dòng thêm sau phải nằm phía sau */
export const SERVER_ROW = WORLD_ROW + 1;
const SCROLL_ROW = 40;
/** Số dòng lưu trữ: 0-15 người chơi, 16-19 hành quân, 20-27 báo cáo, 28 trại, 29 việc chung, 30 của máy chủ, 40 bí kíp */
export const REALM_ROWS = SCROLL_ROW + 1;

interface PlayerRow { nguoi: Player[] }
interface ArmyRow { quan: Army[]; lenh: [player: number, session: string, n: number][] }
interface ReportRow { bao: [player: number, Report[]][] }
interface WorldRow { hat: number; stt: number; tran: number | null; dung: Stand[]; bay: Trap[]; tham: Scout[] }

/** Tên gồm chữ, số và dấu cách, 2-16 ký tự. Trả về tên đã chuẩn hóa, hoặc null. */
export function cleanName(raw: string): string | null {
  const s = raw.normalize("NFC").trim().replace(/\s+/g, " ");
  const len = [...s].length;
  return len >= 2 && len <= 16 && /^[\p{L}\p{M}\p{N} ]+$/u.test(s) && /\p{L}/u.test(s) ? s : null;
}

/** Đoạn thẳng có cắt hình chữ nhật không (thuật toán Liang-Barsky). */
function crosses([ax, az]: Point, [bx, bz]: Point, x0: number, z0: number, x1: number, z1: number): boolean {
  let lo = 0, hi = 1;
  const dx = bx - ax, dz = bz - az;
  for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dz, az - z0], [dz, z1 - az]] as const) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) lo = Math.max(lo, t); else hi = Math.min(hi, t);
    if (lo > hi) return false;
  }
  return true;
}

export const pointInArea = ([x, z]: Point, a: Area): boolean => x >= a[0] * CHUNK && x < a[2] * CHUNK && z >= a[1] * CHUNK && z < a[3] * CHUNK;

/**
 * Đường đi có chạm vùng nhìn không. Xét cả đường chứ không xét vị trí hiện tại, nên người xem biết trước
 * đạo quân sắp đi vào, và máy chủ không phải canh từng giây.
 */
export function armyInArea(m: Pick<Army, "path">, a: Area): boolean {
  if (m.path.length === 1) return pointInArea(m.path[0]!, a);
  return m.path.some((p, i) => i > 0 && crosses(m.path[i - 1]!, p, a[0] * CHUNK, a[1] * CHUNK, a[2] * CHUNK, a[3] * CHUNK));
}

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const isPoint = (d: Destination): d is Point => Array.isArray(d);
const partOf = (p: ArmyPart): Part => ({ sect: p.sect, quan: troopsOf(p.he, p.quan), mods: p.mods });

/** Những gì thay đổi từ lần báo tin trước. Máy chủ đọc rồi gọi clear(). */
export class News {
  readonly quan = new Set<number>();
  readonly nha = new Set<number>();
  readonly trai = new Set<number>();
  /** Người có tài nguyên, quân ở nhà hay bảo hộ vừa đổi */
  readonly toi = new Set<number>();
  /** Người có danh sách bẫy nhìn thấy vừa đổi. Người khác KHÔNG được báo, để không lộ là có bẫy vừa đặt */
  readonly bay = new Set<number>();
  readonly baoCao: [player: number, Report][] = [];
  /** Trận đánh vừa qua một nhịp */
  nhip = false;
  /** Bên vừa tung tuyệt kỹ */
  readonly chieu = new Set<number>();
  /** Tình hình bí kíp vừa đổi, và những chuyện vừa xảy ra với nó */
  sach = false;
  readonly suSach: ScrollEvent[] = [];
  get empty(): boolean {
    return !this.quan.size && !this.nha.size && !this.trai.size && !this.toi.size && !this.bay.size && !this.baoCao.length && !this.nhip && !this.sach;
  }
  clear(): void {
    for (const s of [this.quan, this.nha, this.trai, this.toi, this.chieu, this.bay]) s.clear();
    this.baoCao.length = this.suSach.length = 0;
    this.nhip = this.sach = false;
  }
}

type EventKind = "toi" | "bay" | "cham";
interface Event { t: number; kind: EventKind; trap?: number }

/**
 * Toàn bộ trạng thái và luật của thế giới. Không biết gì về mạng, ổ đĩa hay đồng hồ: giờ luôn được truyền vào.
 * Mọi việc xảy ra vào một giờ xác định và được xử lý đúng thứ tự giờ, nên ngủ bao lâu rồi thức dậy
 * thì kết quả cũng giống như chưa từng ngủ.
 */
export class Realm {
  /** Người mới được bảo hộ bao lâu */
  newbieMs: number = CONFIG.world.newbieMs;
  /** Có môn phái máy không. Đặt trước khi gọi start() */
  botsOn = false;
  /** Đã cho bot chơi tới giờ này. Máy chủ ghi kèm mỗi lần lưu và đặt lại trước khi gọi start(). 0 = chưa có */
  botAt = 0;
  /** Để kiểm thử: thế giới vừa mở thì vài giây sau bí kíp hiện luôn */
  scrollNow = false;
  readonly players = new Map<number, Player>();
  readonly armies = new Map<number, Army>();
  readonly camps = new Map<number, Camp>();
  readonly reports = new Map<number, Report[]>();
  /** Trại, tổng đàn, danh sơn đang có trận */
  readonly stands = new Map<number, Stand>();
  traps: Trap[] = [];
  scouts: Scout[] = [];
  /** Bí kíp. start() mới dựng thật, trước đó thì không bao giờ tới giờ */
  scroll: ScrollState = { ...newScroll(1, 0), when: Infinity };
  /** Vừa có chuyện không được phép mất, như bí kíp đổi chủ: máy chủ nên ghi ngay rồi đặt lại false */
  urgent = false;
  /** Dòng lưu trữ cần ghi lại */
  readonly dirty = new Set<number>();
  readonly news = new News();
  private seed = 1;
  /** Số thứ tự dùng chung cho bẫy, thám tử, báo cáo */
  private serial = 1;
  /** Giờ của nhịp trận đánh kế tiếp, null khi không có trận nào */
  private beat: number | null = null;
  private readonly byKey = new Map<string, Player>();
  private readonly names = new Set<string>();
  private readonly lastCommand = new Map<number, [session: string, n: number]>();
  /** Việc sắp xảy ra với từng đạo quân đang đi. Suy ra được từ trạng thái nên không lưu */
  private readonly events = new Map<number, Event>();
  /** Lượt kế tiếp của từng bot. Suy ra được từ botAt nên không lưu */
  private readonly turns = new Map<number, number>();
  /** Đang tới lượt một bot: lệnh của nó không được gọi tới lượt bot khác */
  private botBusy = false;
  private hadScroll = false;
  /** Đang tính lại đường đuổi, để hai quân đuổi nhau không gọi qua gọi lại mãi */
  private chasing = false;

  // ---------------------------------------------------------------- Lưu trữ

  load(row: number, json: string): void {
    if (row < ARMY_ROW) for (const p of (JSON.parse(json) as PlayerRow).nguoi) this.index(p);
    else if (row < REPORT_ROW) {
      const r = JSON.parse(json) as ArmyRow;
      for (const a of r.quan) this.armies.set(a.id, a);
      for (const [id, session, n] of r.lenh) this.lastCommand.set(id, [session, n]);
    } else if (row < CAMP_ROW) for (const [id, list] of (JSON.parse(json) as ReportRow).bao) this.reports.set(id, list);
    else if (row === CAMP_ROW) for (const c of (JSON.parse(json) as { trai: Camp[] }).trai) this.camps.set(c.id, c);
    else if (row === WORLD_ROW) {
      const w = JSON.parse(json) as WorldRow;
      this.seed = w.hat;
      this.serial = w.stt;
      this.beat = w.tran;
      for (const s of w.dung) this.stands.set(s.id, s);
      this.traps = w.bay;
      this.scouts = w.tham;
    } else if (row === SCROLL_ROW) {
      this.scroll = JSON.parse(json) as ScrollState;
      this.hadScroll = true;
    }
  }

  row(row: number): string {
    if (row < ARMY_ROW) return JSON.stringify({ nguoi: [...this.players.values()].filter((p) => p.id % PLAYER_ROWS === row) } satisfies PlayerRow);
    if (row < REPORT_ROW) {
      const mine = (id: number) => ARMY_ROW + (id % ARMY_ROWS) === row;
      return JSON.stringify({
        quan: [...this.armies.values()].filter((a) => mine(a.owner)).sort((a, b) => a.id - b.id),
        lenh: [...this.lastCommand].filter(([id]) => mine(id)).map(([id, [s, n]]) => [id, s, n]),
      } satisfies ArmyRow);
    }
    if (row < CAMP_ROW) return JSON.stringify({ bao: [...this.reports].filter(([id]) => REPORT_ROW + (id % REPORT_ROWS) === row) } satisfies ReportRow);
    if (row === CAMP_ROW) return JSON.stringify({ trai: [...this.camps.values()] });
    if (row === SCROLL_ROW) return JSON.stringify(this.scroll);
    if (row !== WORLD_ROW) return "{}"; // dòng chừa cho máy chủ và cho phần khác
    return JSON.stringify({ hat: this.seed, stt: this.serial, tran: this.beat, dung: [...this.stands.values()].sort((a, b) => a.id - b.id), bay: this.traps, tham: this.scouts } satisfies WorldRow);
  }

  /** Gọi một lần sau khi đọc xong ổ đĩa. Thế giới mới thì dựng trại sơn tặc. */
  start(now: number, seed: number): void {
    if (!this.camps.size) {
      this.seed = seed;
      CAMP_SLOTS.forEach((_, i) => this.moveCamp(i, 0, now));
      this.dirty.add(WORLD_ROW);
    }
    for (const a of this.armies.values()) this.schedule(a);
    if (!this.hadScroll) { this.scroll = newScroll(this.seed, now); this.dirty.add(SCROLL_ROW); this.clearCampsNear(this.scroll.place, now); }
    if (this.scrollNow && this.scroll.phase === "cho") this.scroll.when = Math.min(this.scroll.when, now + 5000);
    this.botAt ||= now;
    for (const id of this.turns.keys()) this.turns.set(id, nextBotTurn(id, this.botAt));
    if (this.botsOn) addBots(this, now, this.seed);
  }

  private index(p: Player): void {
    this.players.set(p.id, p);
    this.byKey.set(p.key, p);
    if (isBot(p)) this.turns.set(p.id, nextBotTurn(p.id, this.botAt));
    this.names.add(p.name.toLocaleLowerCase("vi"));
  }

  private touchPlayer(p: Player): void {
    this.dirty.add(p.id % PLAYER_ROWS);
    this.news.toi.add(p.id);
  }

  /** Báo rằng đạo quân vừa đổi: ghi lại, báo tin, tính lại việc sắp tới. */
  private touch(a: Army): void {
    this.armies.set(a.id, a);
    this.news.quan.add(a.id);
    this.dirty.add(ARMY_ROW + (a.owner % ARMY_ROWS));
    this.schedule(a);
  }

  private remove(a: Army, t: number): void {
    this.armies.delete(a.id);
    this.events.delete(a.id);
    this.news.quan.add(a.id);
    this.dirty.add(ARMY_ROW + (a.owner % ARMY_ROWS));
    this.targetGone(a.id, t);
  }

  // ---------------------------------------------------------------- Người chơi

  findByKey(key: string): Player | undefined {
    return this.byKey.get(key);
  }

  /** Lập phái mới. Gọi lại với cùng một mã thì trả về đúng người cũ, nên gửi lại không tạo hai tài khoản. */
  join(rawName: string, sect: SectId, key: string, now: number, seed: number): Player | RealmError {
    const old = this.byKey.get(key);
    if (old) return old;
    this.advance(now);
    const name = cleanName(rawName);
    if (!name) return "ten_khong_hop_le";
    if (this.names.has(name.toLocaleLowerCase("vi"))) return "trung_ten";
    const base = this.players.size < CONFIG.world.maxPlayers ? pickBase(this.bases(), seed) : null;
    if (!base) return "het_cho";
    const p: Player = { id: Math.max(0, ...this.players.keys()) + 1, name, sect, base, key, created: now, eco: newEconomy(sect, now, seed), bao: 0, moi: now + this.newbieMs, trai: [0, 0], thay: [] };
    this.index(p);
    this.touchPlayer(p);
    this.news.nha.add(p.id);
    this.clearCampsNear(base, now);
    return p;
  }

  private bases(except?: number): Point[] {
    return [...this.players.values()].filter((p) => p.id !== except).map((p) => p.base);
  }

  /** Đã làm lệnh này chưa? Client gửi lại sau khi mất mạng thì không làm lần hai. */
  isRepeat(player: number, session: string, n: number): boolean {
    const last = this.lastCommand.get(player);
    return !!last && last[0] === session && n <= last[1];
  }

  markDone(player: number, session: string, n: number): void {
    this.lastCommand.set(player, [session, n]);
    this.dirty.add(ARMY_ROW + (player % ARMY_ROWS));
  }

  /** Kinh tế của một người, đã tính tới giờ này. */
  eco(p: Player, now: number): Player["eco"] {
    advanceEconomy(p.eco, now);
    return p.eco;
  }

  /** Lệnh kinh tế: chạy trên kinh tế của người này rồi báo có thay đổi. */
  manage(owner: number, now: number, f: (e: Player["eco"]) => EconomyError | null): EconomyError | null {
    this.advance(now);
    const p = this.players.get(owner)!, error = f(this.eco(p, now));
    this.touchPlayer(p);
    return error;
  }

  private quest(owner: number, e: QuestEvent, now: number): void {
    const p = this.players.get(owner)!;
    noteQuest(this.eco(p, now), e);
    this.touchPlayer(p);
  }

  // ---------------------------------------------------------------- Lệnh hành quân

  armyOf(owner: number, slot: number): Army | undefined {
    return this.armies.get(owner * MAX_SLOTS + slot);
  }

  /** Điều quân tới một điểm, hoặc đi đánh một mục tiêu. Đang ở ngoài thì đổi hướng từ chỗ đang đứng. */
  march(owner: number, slot: number, to: Destination, now: number, muster?: Muster): RealmError | null {
    this.advance(now);
    const p = this.players.get(owner)!, cur = this.armyOf(owner, slot);
    if (cur?.thua) return "dang_bai_tran";
    if (isPoint(to) && dist(p.base, to) < CONFIG.base.radius) return this.recall(owner, slot, now);
    if (!isPoint(to)) {
      const e = this.denied(owner, to.muc, now, true);
      if (e) return e;
    }
    const at: Point = cur ? this.at(cur, now) : p.base;
    // Tính đường trước khi trừ quân, để lệnh hỏng thì không mất gì
    const he = cur ? cur.phan[0]!.he : (muster?.he ?? autoTroop(p.eco)), straight = SECTS[p.sect].crossesMountains && !(cur && carriesScroll(this.scroll, cur.id));
    let path: Point[] | null;
    if (isPoint(to)) {
      path = findPath(at, to, straight);
      const host = path && [...this.players.values()].find((q) => dist(q.base, to) < CONFIG.base.radius);
      if (path && host) path = shorten(path, CONFIG.base.stop);
      if (!path) return "khong_toi_duoc";
      if (pathLength(path) < CONFIG.march.minDistance) return "da_o_do";
    } else {
      path = this.approach(at, cur ? this.speedOf(cur, now) : marchSpeed(he), straight, to.muc, now);
      if (!path) return kindOf(to.muc) === "quan" ? "khong_duoi_kip" : "khong_toi_duoc";
      this.breakPeace(p, to.muc);
    }
    let a: Army;
    if (cur) {
      if (cur.f) this.escape(cur, now);
      a = cur;
    } else {
      const made = this.raise(p, slot, muster, now);
      if (typeof made === "string") return made;
      a = made;
    }
    a.tiep = isPoint(to) ? null : "ve";
    this.go(a, path, isPoint(to) ? null : to.muc, now);
    this.quest(owner, { loai: "hanh_quan" }, now);
    return null;
  }

  recall(owner: number, slot: number, now: number): RealmError | null {
    this.advance(now);
    const a = this.armyOf(owner, slot);
    if (!a) return "khong_co_quan";
    if (a.state === "ve") return null;
    if (a.f) this.escape(a, now);
    this.goHome(a, now);
    return null;
  }

  private at(a: Army, now: number): Point {
    const p = positionAt(a, now);
    return [p.x, p.z];
  }

  private muster(p: Player): Muster {
    return autoMuster(p.eco, (id) => this.heroBusy(p.id, id));
  }

  private heroBusy(owner: number, id: HeroId): boolean {
    for (const a of this.armies.values()) for (const part of a.phan) if (part.owner === owner && part.tuong.includes(id)) return true;
    return false;
  }

  /** Gọi quân ở nhà thành một đạo quân, đứng ngay ở tổng đàn. */
  private raise(p: Player, slot: number, muster: Muster | undefined, now: number): Army | RealmError {
    const e = this.eco(p, now);
    if (slot >= armySlots(e)) return "het_dao_quan";
    if (this.stands.has(BASE_ID + p.id)) return "dang_bi_cong";
    const m = muster ?? this.muster(p), total = m.quan[0] + m.quan[1] + m.quan[2];
    if (!total) return "khong_du_quan";
    if (total > armyCapacity(e)) return "so_quan_sai";
    const heroes = m.tuong.map((id) => e.hiepKhach.find((h) => h.id === id) ?? null) as [OwnedHero | null, OwnedHero | null];
    if (m.tuong.some((id, i) => id !== null && (!heroes[i] || this.heroBusy(p.id, id))) || (m.tuong[0] !== null && m.tuong[0] === m.tuong[1])) return "hiep_khach_ban";
    if (takeTroops(e, troopsOf(m.he, m.quan))) return "khong_du_quan";
    this.touchPlayer(p);
    const part: ArmyPart = { owner: p.id, sect: p.sect, slot, he: m.he, quan: [...m.quan], tuong: [...m.tuong], mods: this.modsOf(p, heroes, now) };
    return { id: p.id * MAX_SLOTS + slot, owner: p.id, slot, state: "dung", path: [p.base], t0: now, speed: 0, phan: [part], muc: null, f: null, so: null, tiep: null, cham: 0, mien: 0, thua: false };
  }

  /** Gộp mọi phần cộng thêm của một đạo quân lúc xuất phát. */
  private modsOf(p: Player, heroes: [OwnedHero | null, OwnedHero | null], _now: number): Mods {
    return addMods(heroMods(...heroes), scrollMods(this.scroll, this.scrollSide(p.id)));
  }

  // ---------------------------------------------------------------- Di chuyển

  private speedOf(a: Army, t: number): number {
    const toc = Math.min(...a.phan.map((p) => TROOPS[p.he].speed * (1 + p.mods.toc)));
    return CONFIG.march.speed * toc * (a.cham > t ? 1 - CONFIG.trap.slow : 1) * (carriesScroll(this.scroll, a.id) ? 1 - SCROLL.slow : 1);
  }

  /** Côn Lôn vượt được núi, trừ khi đang mang bí kíp. */
  private straight(a: Army): boolean {
    return SECTS[this.players.get(a.owner)!.sect].crossesMountains && !carriesScroll(this.scroll, a.id);
  }

  private go(a: Army, path: Point[], muc: number | null, t: number, state: "di" | "ve" = "di"): void {
    a.state = state;
    a.path = path;
    a.t0 = t;
    a.speed = this.speedOf(a, t);
    a.muc = muc;
    this.stopGrab(a.id);
    this.touch(a);
    this.rechase(a.id, t);
  }

  private halt(a: Army, t: number): void {
    a.path = [this.at(a, t)];
    a.t0 = t;
    a.state = "dung";
    a.muc = null;
    this.touch(a);
    this.rechase(a.id, t);
    this.grab(a, t);
  }

  private goHome(a: Army, t: number): void {
    this.split(a, t);
    const p = this.players.get(a.owner)!;
    const path = findPath(this.at(a, t), p.base, this.straight(a)) ?? [this.at(a, t), p.base];
    a.tiep = null;
    if (!a.phan[0]!.quan.some((n) => n > 0) || pathLength(path) < 0.05) this.home(a, t);
    else this.go(a, path, null, t, "ve");
  }

  private home(a: Army, t: number): void {
    for (const part of a.phan) {
      const p = this.players.get(part.owner)!;
      returnTroops(this.eco(p, t), troopsOf(part.he, part.quan));
      this.touchPlayer(p);
    }
    this.scrollDid(t, (s) => scrollHome(s, a.id, t));
    this.remove(a, t);
  }

  /** Hội quân đánh xong thì ai về nhà nấy. */
  private split(a: Army, t: number): void {
    for (const part of a.phan.splice(1)) {
      const b: Army = { ...a, id: part.owner * MAX_SLOTS + part.slot, owner: part.owner, slot: part.slot, phan: [part], path: [this.at(a, t)], t0: t, state: "dung", muc: null, f: null, so: null, tiep: null };
      this.armies.set(b.id, b);
      this.goHome(b, t);
    }
  }

  /** Đường tới sát một mục tiêu. Mục tiêu đang đi thì đón đầu. null nếu không tới hoặc không đuổi kịp. */
  private approach(from: Point, speed: number, straight: boolean, muc: number, t: number): Point[] | null {
    const reach = CONFIG.combat.reach * 0.9;
    if (kindOf(muc) !== "quan") {
      const at = this.placeOf(muc)!, path = findPath(from, at, straight);
      return path && shorten(path, kindOf(muc) === "nha" ? CONFIG.siege.reach * 0.9 : reach);
    }
    const target = this.armies.get(muc)!;
    const to = (p: Point) => { const path = findPath(from, p, straight); return path && shorten(path, reach); };
    if (target.state === "dung" || target.state === "danh") return to(this.at(target, t));
    const end = arrivalTime(target);
    const meet = (when: number) => { const path = to(this.at(target, when)); return path && t + travelTime(path, speed) <= when ? path : null; };
    // Tìm lúc sớm nhất mình tới kịp: dò thô rồi chia đôi
    let lo = t, hi = 0, best: Point[] | null = null;
    for (let i = 0; i <= 12 && !best; i++) {
      const when = t + ((end - t) * i) / 12;
      best = meet(when);
      if (best) hi = when; else lo = when;
    }
    // Không đón được giữa đường: tới chỗ nó sẽ dừng. Nó về nhà thì đành chịu
    if (!best) return target.state === "ve" ? null : to(target.path.at(-1)!);
    for (let i = 0; i < 6 && hi - lo > 200; i++) {
      const mid = (lo + hi) / 2, path = meet(mid);
      if (path) { best = path; hi = mid; } else lo = mid;
    }
    return best;
  }

  private placeOf(id: number): Point | null {
    switch (kindOf(id)) {
      case "quan": return null;
      case "nha": return this.players.get(id - BASE_ID)?.base ?? null;
      case "trai": { const c = this.camps.get(id); return c ? [c.x, c.z] : null; }
      case "diem": { const s = [...MAP.sites, ...MAP.passes].find((q) => q.id === id - POST_ID); return s ? [s.x, s.z] : null; }
    }
  }

  private pursue(a: Army, muc: number, t: number): void {
    const path = this.denied(a.owner, muc, t, true) ? null : this.approach(this.at(a, t), this.speedOf(a, t), this.straight(a), muc, t);
    if (path) this.go(a, path, muc, t); else this.goHome(a, t);
  }

  /** Mục tiêu đổi hướng thì những ai đang đuổi phải tính lại đường. */
  private rechase(id: number, t: number): void {
    if (this.chasing) return;
    this.chasing = true;
    for (const a of [...this.armies.values()]) if (a.muc === id && a.state === "di" && a.id !== id) this.pursue(a, id, t);
    this.chasing = false;
  }

  private targetGone(id: number, t: number): void {
    for (const a of [...this.armies.values()]) if (a.muc === id && a.state === "di") this.goHome(a, t);
  }

  // ---------------------------------------------------------------- Đánh nhau

  /** Vì sao người này không đánh được mục tiêu kia. ahead = mới ra lệnh, còn đi đường nên chưa xét chuyện vừa thoát trận. */
  denied(owner: number, muc: number, now: number, ahead = false): RealmError | null {
    switch (kindOf(muc)) {
      case "trai": {
        const c = this.camps.get(muc);
        return c && c.tu <= now ? null : "muc_tieu_mat";
      }
      case "quan": {
        const a = this.armies.get(muc);
        if (!a || a.thua) return "muc_tieu_mat";
        if (a.owner === owner) return "quan_minh";
        if (this.players.get(a.owner)!.moi > now) return "dang_bao_ho";
        return !ahead && a.mien > now ? "vua_thoat" : null;
      }
      case "nha": {
        const p = this.players.get(muc - BASE_ID);
        if (!p) return "muc_tieu_mat";
        if (p.id === owner) return "quan_minh";
        if ((p.moi > now || p.bao > now) && !scrollExposed(this.scroll, p.id, now)) return "dang_bao_ho";
        return inWarHours(now) ? null : "ngoai_gio";
      }
      case "diem": return "muc_tieu_mat";
    }
  }

  /** Tự đi đánh người khác thì hết được bảo hộ. */
  private breakPeace(p: Player, muc: number): void {
    const k = kindOf(muc);
    if (k === "quan" || k === "nha") this.endPeace(p);
  }

  private endPeace(p: Player): void {
    if (!p.moi && !p.bao) return;
    p.moi = p.bao = 0;
    this.touchPlayer(p);
    this.news.nha.add(p.id);
  }

  private fighterOf(id: number): Fighter | null {
    return (kindOf(id) === "quan" ? this.armies.get(id)?.f : this.stands.get(id)?.f) ?? null;
  }

  private sideOf(id: number): { muc: number | null; so: Ledger | null } {
    return kindOf(id) === "quan" ? this.armies.get(id)! : this.stands.get(id)!;
  }

  private nameOf(id: number): Omit<Enemy, "n0" | "n"> {
    switch (kindOf(id)) {
      case "quan": { const p = this.players.get(this.armies.get(id)!.owner)!; return { id, ten: p.name, phai: p.sect }; }
      case "nha": { const p = this.players.get(id - BASE_ID)!; return { id, ten: p.name, phai: p.sect }; }
      case "trai": return { id, ten: "Sơn tặc", phai: null, cap: this.camps.get(id)!.cap };
      case "diem": return { id, ten: [...MAP.sites, ...MAP.passes].find((q) => q.id === id - POST_ID)?.name ?? "", phai: null };
    }
  }

  /** Hai bên bắt đầu đánh, hoặc một bên nhảy thêm vào trận đang có. */
  private engage(a: Army, muc: number, t: number): void {
    const e = this.denied(a.owner, muc, t);
    if (e) return e === "vua_thoat" ? this.halt(a, t) : this.goHome(a, t);
    const kind = kindOf(muc);
    this.enter(a, muc, kind === "trai" ? "dep_trai" : kind === "nha" ? "cong" : kind === "diem" ? "danh_son" : "giao_tranh", t);
    if (kind === "quan") {
      const b = this.armies.get(muc)!;
      if (!b.f) {
        const doing: Next = b.state === "ve" ? "ve" : b.state === "dung" ? null : b.muc !== null ? { muc: b.muc } : { dich: b.path.at(-1)! };
        b.path = [this.at(b, t)];
        b.t0 = t;
        this.enter(b, a.id, "giao_tranh", t);
        b.tiep = doing;
      }
    } else if (!this.stands.has(muc)) {
      const { quan, parts } = this.garrison(muc, t);
      const f = makeFighter(parts);
      this.stands.set(muc, { id: muc, f, muc: a.id, so: { tu: t, loai: "thu", doi: [] }, quan });
      this.dirty.add(WORLD_ROW);
      if (defeated(f)) return this.fallen(this.stands.get(muc)!, t); // nhà trống
    }
    this.meet(a.id, muc);
    this.beat ??= (Math.floor(t / CONFIG.combat.tickMs) + 1) * CONFIG.combat.tickMs;
  }

  private garrison(muc: number, t: number): { quan: Troops; parts: Part[] } {
    if (kindOf(muc) === "trai") {
      const quan = campTroops(this.camps.get(muc)!);
      return { quan, parts: [{ sect: null, quan, mods: NO_MODS }] };
    }
    const p = this.players.get(muc - BASE_ID)!, quan = structuredCloneTroops(this.eco(p, t).quan);
    const free = this.muster(p).tuong.map((id) => p.eco.hiepKhach.find((h) => h.id === id) ?? null) as [OwnedHero | null, OwnedHero | null];
    return { quan, parts: [{ sect: p.sect, quan, mods: this.modsOf(p, free, t), chieu: heroSpells(...free) }] };
  }

  private enter(a: Army, muc: number, loai: ReportKind, t: number): void {
    a.state = "danh";
    a.muc = muc;
    if (!a.f) {
      const lead = a.phan[0]!, own = this.players.get(a.owner)!.eco.hiepKhach;
      const [first, ...rest] = a.phan.map(partOf).map((x) => (carriesScroll(this.scroll, a.id) ? { ...x, mods: { ...x.mods, cong: x.mods.cong + SCROLL.attack } } : x));
      a.f = makeFighter([{ ...first!, chieu: heroSpells(...(lead.tuong.map((id) => own.find((h) => h.id === id) ?? null) as [OwnedHero | null, OwnedHero | null])) }, ...rest]);
      a.so = { tu: t, loai, doi: [] };
    }
    this.stopGrab(a.id);
    this.touch(a);
    this.rechase(a.id, t);
  }

  /** Ghi vào sổ của hai bên rằng họ đã gặp nhau. */
  private meet(x: number, y: number): void {
    for (const [me, foe] of [[x, y], [y, x]] as const) {
      const book = this.sideOf(me).so!, f = this.fighterOf(foe)!;
      if (!book.doi.some((d) => d.id === foe) && book.doi.length < 8) book.doi.push({ ...this.nameOf(foe), n0: Math.round(f.n), n: Math.round(f.n) });
    }
  }

  get fighting(): boolean {
    return this.beat !== null;
  }

  /** Mọi bên đang đánh, theo thứ tự mã để máy nào tính cũng ra một kết quả. */
  battlers(): { id: number; f: Fighter; muc: number | null; at: Point }[] {
    const out = [...this.stands.values()].map((s) => ({ id: s.id, f: s.f, muc: s.muc, at: this.placeOf(s.id)! }));
    for (const a of this.armies.values()) if (a.f) out.push({ id: a.id, f: a.f, muc: a.muc, at: a.path[0]! });
    return out.sort((a, b) => a.id - b.id);
  }

  private fight(t: number): void {
    const all = this.battlers(), fighters = new Map(all.map((b) => [b.id, b.f]));
    const pairs = all.filter((b) => b.muc !== null && fighters.has(b.muc)).map((b) => ({ from: b.id, to: b.muc!, ground: this.ground(b.id, b.muc!) }));
    for (const b of tick(fighters, pairs, (id) => hash2(id, t / 1000, this.seed))) if (b.skill) this.news.chieu.add(b.from);
    this.news.nhip = true;
    for (const b of all) this.dirty.add(kindOf(b.id) === "quan" ? ARMY_ROW + (this.armies.get(b.id)!.owner % ARMY_ROWS) : WORLD_ROW);
    for (const b of all) {
      if (!defeated(b.f)) continue;
      const a = this.armies.get(b.id), s = this.stands.get(b.id);
      if (a?.f) this.routed(a, t); else if (s) this.fallen(s, t);
    }
    this.beat = this.stands.size || [...this.armies.values()].some((a) => a.f) ? t + CONFIG.combat.tickMs : null;
    this.dirty.add(WORLD_ROW);
  }

  private ground(from: number, to: number): Ground {
    const k = [kindOf(from), kindOf(to)];
    return k.includes("nha") || k.includes("diem") ? 2 : k.includes("trai") ? 0 : 1;
  }

  /** Người này rời trận: ai đang đánh họ thì quay sang đối thủ khác, hết đối thủ thì trận của người đó kết thúc. */
  private release(id: number, t: number, won: boolean | null): void {
    const all = this.battlers();
    for (const b of all) {
      const book = b.id === id ? null : this.sideOf(b.id).so, gone = book?.doi.find((d) => d.id === id), f = this.fighterOf(id);
      if (gone && f) gone.n = Math.max(0, Math.round(f.n));
    }
    for (const b of all) {
      if (b.muc !== id || b.id === id) continue;
      const other = all.find((c) => c.muc === b.id && c.id !== id && this.fighterOf(c.id));
      if (other) {
        this.sideOf(b.id).muc = other.id;
        this.meet(b.id, other.id);
        if (kindOf(b.id) === "quan") this.touch(this.armies.get(b.id)!);
      } else if (kindOf(b.id) === "quan") {
        const a = this.armies.get(b.id)!;
        this.settle(a, t, won);
        this.next(a, t);
      } else this.held(this.stands.get(b.id)!, t);
    }
  }

  /** Tính thương vong, trả thương binh về Y Quán, viết báo cáo, và đưa quân ra khỏi trận. */
  private settle(a: Army, t: number, won: boolean | null): void {
    const f = a.f!, book = a.so!;
    for (const d of book.doi) { const g = this.fighterOf(d.id); if (g) d.n = Math.max(0, Math.round(g.n)); }
    const weights = a.phan.map((p) => p.quan[0] + p.quan[1] + p.quan[2]);
    for (const [i, part] of a.phan.entries()) {
      const c = casualties(troopsOf(part.he, part.quan), f), p = this.players.get(part.owner)!;
      const n0 = weights[i]!, con = countTroops(c.con);
      part.quan = c.con[part.he];
      const e = this.eco(p, t);
      addWounded(e, c.nang);
      const cut = (l: Loot | undefined): Loot | undefined => l && (a.phan.length === 1 ? l : (Object.fromEntries(Object.entries(l).map(([k, v]) => [k, share(v, weights)[i]!])) as unknown as Loot));
      const thuong = cut(book.thuong);
      if (thuong) grant(e, { ...thuong, hiepKhach: part.tuong.filter((h) => h !== null) }, t);
      this.touchPlayer(p);
      this.report(part.owner, { luc: t, loai: book.loai, o: a.path[0]!, thang: won, ta: { n0, con, nhe: c.nhe, nang: countTroops(c.nang), chet: countTroops(c.chet), giay: Math.round((t - book.tu) / 1000) }, doi: book.doi, ...(thuong && { thuong }) });
    }
    a.f = null;
    a.so = null;
    a.muc = null;
  }

  private next(a: Army, t: number): void {
    const n = a.tiep;
    a.tiep = null;
    if (n === "ve") return this.goHome(a, t);
    if (n === null) return this.halt(a, t);
    if ("muc" in n) { a.tiep = "ve"; return this.pursue(a, n.muc, t); }
    const path = findPath(this.at(a, t), n.dich, this.straight(a));
    if (path) this.go(a, path, null, t); else this.halt(a, t);
  }

  private routed(a: Army, t: number): void {
    // Sách sang tay bên thắng trước, rồi bên thắng mới lên đường về
    this.scrollDid(t, (s) => scrollBeaten(s, a.id, this.strongest((b) => b.muc === a.id || a.muc === b.id), a.path[0]!, t));
    this.release(a.id, t, true);
    this.settle(a, t, false);
    a.thua = true;
    this.goHome(a, t);
  }

  /** Tự rút khỏi trận. Trong chốc lát chưa ai chặn lại được, để còn đường thoát. */
  private escape(a: Army, t: number): void {
    this.release(a.id, t, null);
    this.settle(a, t, null);
    a.mien = t + CONFIG.combat.escapeMs;
  }

  /** Bên thủ thắng, hoặc bên công bỏ đi. */
  private held(s: Stand, t: number): void {
    this.closeStand(s, t, true);
  }

  private closeStand(s: Stand, t: number, won: boolean): void {
    for (const d of s.so.doi) { const g = this.fighterOf(d.id); if (g) d.n = Math.max(0, Math.round(g.n)); }
    this.stands.delete(s.id);
    this.dirty.add(WORLD_ROW);
    if (kindOf(s.id) !== "nha") return;
    const p = this.players.get(s.id - BASE_ID)!, c = casualties(s.quan, s.f);
    loseTroops(this.eco(p, t), c.nang, c.chet);
    this.touchPlayer(p);
    this.report(p.id, { luc: t, loai: "thu", o: p.base, thang: won, ta: { n0: countTroops(s.quan), con: countTroops(c.con), nhe: c.nhe, nang: countTroops(c.nang), chet: countTroops(c.chet), giay: Math.round((t - s.so.tu) / 1000) }, doi: s.so.doi, ...(s.so.mat && { mat: s.so.mat }) });
  }

  /** Trại, tổng đàn hay danh sơn bị hạ. */
  private fallen(s: Stand, t: number): void {
    const winners = [...this.armies.values()].filter((a) => a.f && a.muc === s.id).sort((a, b) => a.id - b.id);
    const kind = kindOf(s.id);
    if (kind === "trai") this.campLoot(this.camps.get(s.id)!, winners, t);
    if (kind === "nha") {
      this.sack(s, winners, t);
      this.scrollDid(t, (x) => scrollSacked(x, s.id - BASE_ID, this.strongest((a) => a.muc === s.id), this.placeOf(s.id)!, t));
    }
    this.release(s.id, t, true);
    this.closeStand(s, t, false);
    if (kind === "trai") this.moveCamp(s.id - CAMP_ID, this.camps.get(s.id)!.lan + 1, t + CONFIG.camp.respawnMs);
    if (kind === "nha") this.relocate(this.players.get(s.id - BASE_ID)!, t);
  }

  private campLoot(c: Camp, winners: Army[], t: number): void {
    const full = banditReward(c.cap), weights = winners.map((a) => a.f!.n);
    winners.forEach((a, i) => {
      const owners = new Set(a.phan.map((p) => p.owner));
      let k = 1;
      for (const id of owners) {
        const p = this.players.get(id)!, day = vnDay(t);
        if (p.trai[0] !== day) p.trai = [day, 0];
        if (++p.trai[1] > CONFIG.camp.fullPerDay && id === a.owner) k = CONFIG.camp.afterThat;
        this.quest(id, { loai: "dep_trai", cap: c.cap }, t);
      }
      a.so!.thuong = Object.fromEntries(Object.entries(full).map(([key, v]) => [key, Math.round(share(v, weights)[i]! * k)])) as unknown as Loot;
    });
  }

  private sack(s: Stand, winners: Army[], t: number): void {
    const p = this.players.get(s.id - BASE_ID)!, loot: Loot = plunder(this.eco(p, t), t, CONFIG.siege.plunder);
    s.so.mat = loot;
    const weights = winners.map((a) => a.f!.n);
    winners.forEach((a, i) => { a.so!.thuong = Object.fromEntries(Object.entries(loot).map(([k, v]) => [k, share(v, weights)[i]!])) as unknown as Loot; });
  }

  /** Tổng đàn bị phá thì dời đi chỗ khác trong cùng vùng và được bảo hộ. Công trình không tụt cấp. */
  private relocate(p: Player, t: number): void {
    const to = pickBase(this.bases(p.id), hash2(p.id, t / 1000, this.seed) * 2 ** 31, cellAt(...p.base)) ?? pickBase(this.bases(p.id), t % 2 ** 31);
    if (to) p.base = to;
    p.bao = t + CONFIG.siege.shieldMs;
    this.touchPlayer(p);
    this.news.nha.add(p.id);
    if (holdsScroll(this.scroll, p.id)) this.scrollChanged();
    this.clearCampsNear(p.base, t);
    this.targetGone(BASE_ID + p.id, t);
    for (const a of [...this.armies.values()]) if (a.owner === p.id && a.state === "ve") this.goHome(a, t);
  }

  // ---------------------------------------------------------------- Trại sơn tặc

  private moveCamp(slot: number, lan: number, tu: number): void {
    const others = [...this.camps.values()].filter((c) => c.id !== CAMP_ID + slot).map((c): Point => [c.x, c.z]);
    const c = placeCamp(slot, lan, tu, [...this.bases(), ...others, this.scroll.place], this.seed);
    this.camps.set(c.id, c);
    this.news.trai.add(c.id);
    this.dirty.add(CAMP_ROW);
  }

  private clearCampsNear(at: Point, t: number): void {
    for (const c of [...this.camps.values()]) {
      if (dist([c.x, c.z], at) >= CONFIG.camp.spacing || this.stands.has(c.id)) continue;
      this.moveCamp(c.id - CAMP_ID, c.lan, Math.max(t, c.tu));
      this.targetGone(c.id, t);
    }
  }

  // ---------------------------------------------------------------- Bí kíp

  /** Phe được cộng điểm giữ sách. Có bang thì là mã bang, không thì mỗi người một phe mang số âm để không trùng mã bang nào. */
  scrollSide(owner: number): number {
    return -owner;
  }

  /** Tên hiện trên bảng điểm giữ sách. */
  scrollSideName(side: number): string {
    return this.players.get(-side)?.name ?? "";
  }

  private unit(a: Army): ScrollUnit {
    return { army: a.id, owner: a.owner, side: this.scrollSide(a.owner) };
  }

  private scrollChanged(): void {
    this.dirty.add(SCROLL_ROW);
    this.news.sach = true;
  }

  /** Quân đứng yên cạnh sách thì bắt đầu nhặt. */
  private grab(a: Army, t: number): void {
    if (a.state === "dung" && !a.thua && scrollArrive(this.scroll, this.unit(a), a.path[0]!, t) === null) this.scrollChanged();
  }

  private stopGrab(id: number): void {
    if (!this.scroll.grabs.some((g) => g.army === id)) return;
    scrollLeave(this.scroll, id);
    this.scrollChanged();
  }

  /** Đạo quân còn đông nhất trong những đạo quân đang đánh khớp điều kiện này: họ lấy được sách. */
  private strongest(f: (a: Army) => boolean): ScrollUnit | null {
    const a = [...this.armies.values()].filter((x) => x.f && f(x) && !defeated(x.f)).sort((x, y) => y.f!.n - x.f!.n || x.id - y.id)[0];
    return a ? this.unit(a) : null;
  }

  /** Cho bí kíp chạy một bước, rồi lo cho đạo quân vừa nhận hoặc vừa mất sách. */
  private scrollDid(t: number, f: (s: ScrollState) => ScrollEvent | ScrollEvent[] | null): void {
    const s = this.scroll, before = s.phase === "mang" ? s.army : null, did = f(s), events = did ? [did].flat() : [];
    if (!events.length) return;
    this.scrollChanged();
    this.news.suSach.push(...events);
    if (events.some((e) => e.type !== "hien")) this.urgent = true;
    for (const e of events) if (e.type === "hoc_duoc") this.report(e.owner, { luc: t, loai: "su_kien", o: this.players.get(e.owner)!.base, thang: true, chu: `Đã lĩnh hội trọn bộ ${SCROLL_BOOKS[e.book]!.name}. ${SCROLL_BOOKS[e.book]!.text} tới hết mùa, tính từ lần xuất quân sau.` });
    const after = s.phase === "mang" ? s.army : null;
    if (before !== after) {
      const lost = this.armies.get(before ?? -1), got = this.armies.get(after ?? -1);
      if (lost) {
        // Hết phải mang nặng thì đi nhanh lại từ chỗ đang đứng
        if (lost.state === "di" || lost.state === "ve") { lost.path = restOfPath(lost, t); lost.t0 = t; lost.speed = this.speedOf(lost, t); }
        this.touch(lost);
        this.rechase(lost.id, t);
      }
      if (got) {
        this.endPeace(this.players.get(got.owner)!);
        if (got.state !== "di" && got.state !== "ve") got.speed = this.speedOf(got, t); // đang đứng: để máy người chơi tính đúng giờ về
        this.touch(got);
      }
    }
    // Chỗ sách ra phải trống, đừng để nằm giữa trại sơn tặc
    if (s.phase === "cho" || events.some((e) => e.type === "hien")) this.clearCampsNear(s.place, t);
    if (s.phase === "dat") for (const a of [...this.armies.values()].sort((x, y) => x.id - y.id)) this.grab(a, t);
  }

  // ---------------------------------------------------------------- Bẫy và do thám

  setTrap(owner: number, at: Point, now: number): RealmError | null {
    this.advance(now);
    const p = this.players.get(owner)!, C = CONFIG.trap;
    if (!SECTS[p.sect].traps) return "phai_khong_co_bay";
    if (this.traps.filter((b) => b.owner === owner).length >= SECTS[p.sect].traps) return "het_bay";
    if (!nearestWalkable(...at) || !cellAt(...at)) return "khong_toi_duoc";
    const close = dist(p.base, at) <= C.fromBase || [...this.armies.values()].some((a) => a.owner === owner && dist(this.at(a, now), at) <= C.fromArmy);
    if (!close) return "bay_qua_xa";
    if (this.bases(owner).some((b) => dist(b, at) < C.fromOthers)) return "bay_qua_gan";
    const trap: Trap = { id: this.serial++, owner, x: at[0], z: at[1], tu: now, het: now + C.lifeMs };
    this.traps.push(trap);
    this.trapsChanged([trap]);
    return null;
  }

  private trapsChanged(which: Trap[]): void {
    this.dirty.add(WORLD_ROW);
    for (const b of which) for (const p of this.players.values()) if (b.owner === p.id || p.thay.includes(b.id)) this.news.bay.add(p.id);
    for (const a of this.armies.values()) this.schedule(a);
  }

  /** Bẫy người này được thấy: của mình, và của người khác đã do thám ra. */
  visibleTraps(owner: number): Trap[] {
    const seen = this.players.get(owner)!.thay;
    return this.traps.filter((b) => b.owner === owner || seen.includes(b.id));
  }

  private sprung(a: Army, trap: Trap, t: number): void {
    this.traps = this.traps.filter((b) => b.id !== trap.id);
    const at = this.at(a, t), victim = this.players.get(a.owner)!;
    let lost = 0;
    for (const part of a.phan) {
      const n = part.quan[0] + part.quan[1] + part.quan[2], hurt = share(Math.round(n * CONFIG.trap.damage), part.quan) as Tiers;
      part.quan = part.quan.map((q, i) => q - hurt[i]!) as Tiers;
      lost += hurt[0] + hurt[1] + hurt[2];
      const p = this.players.get(part.owner)!;
      addWounded(this.eco(p, t), troopsOf(part.he, hurt));
      this.touchPlayer(p);
    }
    a.cham = t + CONFIG.trap.slowMs;
    a.path = restOfPath(a, t);
    a.t0 = t;
    a.speed = this.speedOf(a, t);
    this.touch(a);
    this.rechase(a.id, t);
    this.trapsChanged([trap]);
    this.report(a.owner, { luc: t, loai: "bay", o: at, thang: false, chu: `Dính bẫy cơ quan, ${lost} đệ tử bị thương và cả đội đi chậm lại.` });
    this.report(trap.owner, { luc: t, loai: "bay", o: [trap.x, trap.z], thang: true, chu: `Quân của ${victim.name} dính bẫy, ${lost} đệ tử bị thương.` });
  }

  scout(owner: number, to: Destination, now: number): RealmError | null {
    this.advance(now);
    if (this.scouts.filter((s) => s.owner === owner).length >= CONFIG.scout.max) return "het_tham_tu";
    const muc = isPoint(to) ? null : to.muc;
    const army = muc !== null && kindOf(muc) === "quan" ? this.armies.get(muc) : undefined;
    const at = isPoint(to) ? to : army ? this.at(army, now) : this.placeOf(to.muc);
    if (!at) return "muc_tieu_mat";
    const p = this.players.get(owner)!;
    this.scouts.push({ id: this.serial++, owner, muc, dich: at, tu: now, den: now + Math.max(1000, Math.round((dist(p.base, at) / CONFIG.scout.speed) * 1000)) });
    this.dirty.add(WORLD_ROW);
    this.news.toi.add(owner);
    return null;
  }

  private scouted(s: Scout, t: number): void {
    this.scouts = this.scouts.filter((x) => x.id !== s.id);
    this.dirty.add(WORLD_ROW);
    const p = this.players.get(s.owner)!, army = s.muc !== null && kindOf(s.muc) === "quan" ? this.armies.get(s.muc) : undefined;
    const at: Point = army ? this.at(army, t) : (s.muc !== null && this.placeOf(s.muc)) || s.dich;
    const found = this.traps.filter((b) => b.owner !== s.owner && dist([b.x, b.z], at) <= CONFIG.scout.radius);
    const alive = new Set(this.traps.map((b) => b.id));
    p.thay = [...new Set([...p.thay.filter((id) => alive.has(id)), ...found.map((b) => b.id)])];
    if (found.length) this.news.bay.add(p.id);
    this.dirty.add(p.id % PLAYER_ROWS);
    let tham: Report["tham"] = { ten: "", phai: null, quan: null, bay: found.length };
    if (army) {
      const o = this.players.get(army.owner)!, quan = troopsOf("quyen", [0, 0, 0]);
      for (const part of army.phan) part.quan.forEach((n, i) => (quan[part.he][i]! += n));
      tham = { ten: `Quân của ${o.name}`, phai: o.sect, quan, bay: found.length };
    } else if (s.muc !== null && kindOf(s.muc) === "nha") {
      const o = this.players.get(s.muc - BASE_ID)!, e = this.eco(o, t), kho = resourcesAt(e, t);
      tham = { ten: `Tổng đàn ${o.name}`, phai: o.sect, cap: e.cap.tong_dan, quan: structuredCloneTroops(e.quan), bay: found.length, taiNguyen: { luong: Math.floor(kho.luong), go: Math.floor(kho.go), sat: Math.floor(kho.sat) } };
    } else if (s.muc !== null && kindOf(s.muc) === "trai") {
      const c = this.camps.get(s.muc)!;
      tham = { ten: "Trại sơn tặc", phai: null, cap: c.cap, quan: campTroops(c), bay: found.length };
    }
    this.report(s.owner, { luc: t, loai: "do_tham", o: at, thang: null, tham });
    this.quest(s.owner, { loai: "do_tham" }, t);
  }

  private report(owner: number, r: Omit<Report, "id">): void {
    const full: Report = structuredCloneReport({ id: this.serial++, ...r });
    const list = [full, ...(this.reports.get(owner) ?? [])].slice(0, CONFIG.report.keep);
    this.reports.set(owner, list);
    this.dirty.add(REPORT_ROW + (owner % REPORT_ROWS));
    this.dirty.add(WORLD_ROW);
    this.news.baoCao.push([owner, full]);
  }

  // ---------------------------------------------------------------- Dòng thời gian

  /** Tính trước việc sắp xảy ra với một đạo quân đang đi: chạm bẫy, hết bị chậm, hay tới nơi. */
  private schedule(a: Army): void {
    if (a.state !== "di" && a.state !== "ve") { this.events.delete(a.id); return; }
    let e: Event = { t: arrivalTime(a), kind: "toi" };
    if (a.cham > a.t0 && a.cham < e.t) e = { t: a.cham, kind: "cham" };
    for (const b of this.traps) {
      if (b.owner === a.owner || a.thua) continue;
      const t = contactTime(a, [b.x, b.z], CONFIG.trap.radius);
      if (t !== null && t >= b.tu && t < b.het && t < e.t) e = { t, kind: "bay", trap: b.id };
    }
    this.events.set(a.id, e);
  }

  /** Giờ của sự kiện gần nhất sắp xảy ra, để đặt báo thức. */
  nextEvent(): number | null {
    let t = this.beat ?? Infinity;
    for (const e of this.events.values()) t = Math.min(t, e.t);
    for (const s of this.scouts) t = Math.min(t, s.den);
    t = Math.min(t, nextScrollEvent(this.scroll), this.nextBot()?.[1] ?? Infinity);
    return t === Infinity ? null : t;
  }

  /** Bot có lượt sớm nhất. Cùng giờ thì mã nhỏ đi trước. */
  private nextBot(): [id: number, at: number] | null {
    let best: [number, number] | null = null;
    if (this.botsOn && !this.botBusy) for (const [id, at] of this.turns) if (!best || at < best[1] || (at === best[1] && id < best[0])) best = [id, at];
    return best;
  }

  /** Một lượt của môn phái máy. Số ngẫu nhiên chỉ tùy thế giới, bot và giờ, nên ngủ rồi tính bù cũng ra đúng lượt đó. */
  private playBot(id: number, t: number): void {
    this.turns.set(id, nextBotTurn(id, t));
    this.botBusy = true;
    botPlay(this, id, t, createRng(hash2(id, t / 1000, this.seed) * 2 ** 32), scrollView(this.scroll));
    this.botBusy = false;
  }

  /** Xử lý mọi sự kiện đã tới giờ, đúng thứ tự thời gian. Cùng giờ thì: bí kíp, quân tới nơi, thám tử, nhịp đánh, rồi mới tới lượt bot. */
  advance(now: number): void {
    for (;;) {
      let when = Infinity, who = -1;
      for (const [id, e] of this.events) if (e.t < when || (e.t === when && id < who)) { when = e.t; who = id; }
      const s = this.scouts.reduce<Scout | null>((b, x) => (!b || x.den < b.den || (x.den === b.den && x.id < b.id) ? x : b), null);
      const spy = s && s.den < when ? s : null;
      if (spy) when = spy.den;
      const beat = this.beat !== null && this.beat < when;
      if (beat) when = this.beat!;
      const book = nextScrollEvent(this.scroll) <= when;
      if (book) when = nextScrollEvent(this.scroll);
      const bot = this.nextBot(), turn = bot && bot[1] < when ? bot[0] : null;
      if (turn !== null) when = bot![1];
      if (when > now) break;
      if (turn !== null) this.playBot(turn, when);
      else if (book) this.scrollDid(when, (s) => advanceScroll(s, when));
      else if (beat) this.fight(when);
      else if (spy) this.scouted(spy, when);
      else this.happen(this.armies.get(who)!, this.events.get(who)!, when);
    }
    this.botAt = Math.max(this.botAt, now);
    const old = this.traps.filter((b) => b.het <= now);
    if (old.length) {
      this.traps = this.traps.filter((b) => b.het > now);
      this.trapsChanged(old);
    }
  }

  private happen(a: Army, e: Event, t: number): void {
    if (e.kind === "bay") return this.sprung(a, this.traps.find((b) => b.id === e.trap)!, t);
    if (e.kind === "cham") {
      a.cham = 0;
      a.path = restOfPath(a, t);
      a.t0 = t;
      a.speed = this.speedOf(a, t);
      this.touch(a);
      return this.rechase(a.id, t);
    }
    // Tới nơi thì đứng đúng điểm cuối, không để sai số làm tròn giờ làm lệch chỗ
    a.path = [a.path.at(-1)!];
    a.t0 = t;
    if (a.state === "ve") return this.home(a, t);
    if (a.muc === null) return this.halt(a, t);
    const muc = a.muc, foe = kindOf(muc) === "quan" ? this.armies.get(muc) : undefined;
    // Quân đuổi tới nơi mà mục tiêu đã đi khỏi chỗ hẹn thì đuổi tiếp
    if (foe && dist(this.at(a, t), this.at(foe, t)) > CONFIG.combat.reach + 0.6) {
      const path = this.approach(this.at(a, t), a.speed, this.straight(a), muc, t);
      if (path && pathLength(path) > 0.1) return this.go(a, path, muc, t);
      if (dist(this.at(a, t), this.at(foe, t)) > CONFIG.combat.reach + 2) return this.goHome(a, t);
    }
    this.engage(a, muc, t);
  }
}

const structuredCloneTroops = (q: Troops): Troops => ({ quyen: [...q.quyen], khinh: [...q.khinh], am: [...q.am] });
/** Báo cáo chụp lại lúc viết, không để trận sau sửa vào báo cáo trước. */
const structuredCloneReport = (r: Report): Report => JSON.parse(JSON.stringify(r)) as Report;
