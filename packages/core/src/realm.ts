import { CAMP_SLOTS, campTroops, placeCamp } from "./camps";
import { dropGuildChat, newChat, say, type ChatChannel, type ChatError, type ChatLine, type ChatState } from "./chat";
import { NO_MODS, addMods, addTroops, casualties, countTroops, defeated, makeFighter, noTroops, share, tick, troopsOf, counter, type Casualties, type Fighter, type Ground, type Mods, type Part, type Tiers, type Troops } from "./combat";
import { CONFIG, SECTS, TROOPS, marchSpeed, type SectId } from "./config";
import { addWounded, advanceEconomy, armyCapacity, armySlots, grant, loseTroops, newEconomy, noteQuest, plunder, resourcesAt, returnTroops, setYield, speedUp, takeTroops, claimQuest, isBigQuest, setHealSpeed, type EconomyError, type QuestEvent } from "./economy";
import { banditReward, type BuildingId } from "./economy-config";
import { advanceGuilds, askHelp, dropHelp, giveHelp, guildSeen, helpAll, invitePlayer, leaderOf, newGuilds, nextGuildEvent, sameGuild, type Guild, type GuildError, type GuildEvent, type GuildState } from "./guild";
import { SITE } from "./guild-config";
import { heroSpells, type HeroId, type OwnedHero } from "./heroes";
import { inWarHours, vnDay } from "./hours";
import { autoMuster, autoTroop, leadPower, type Muster } from "./muster";
import { cellAt } from "./map";
import { advanceNight, isNightTarget, newNight, nextNightEvent, nightArrive, nightBeaten, nightGentle, nightHome, nightLeave, nightPickup, type NightError, type NightEvent, type NightState } from "./night";
import { advanceRallies, cancelRally, joinRally, leaveRally, newRallies, nextRallyEvent, rallyWith, startRally, type Rally, type RallyError, type RallyEvent, type RallyState } from "./rally";
import { attackProblem, captured, collect, guardsAt, guardsLeft, guildMods, guildYield, newSites, passSpeed, releaseSites, setSiteRate, siteGuardMods, siteInfo, sitesOf, type SiteError, type SitesState } from "./sites";
import { duelMods, duelNextEvent, duelNote, duelPower, duelResult, advanceDuel, pickStances, startDuel, type Duel, type DuelError } from "./duel";
import { addFragments, dropFragments, equipMartial, learnMartial, newMartialState, unequipMartial, type Fragments, type FragmentSource, type MartialError } from "./martial";
import { addMeridian, meridianEffect, meridianPoints, newMeridians, resetMeridians, type MeridianError } from "./meridians";
import { arrivalTime, contactTime, pathLength, positionAt, restOfPath, travelTime } from "./march";
import { findPath, nearestWalkable, shorten, type Point } from "./path";
import { hash2 } from "./rng";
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
  | "het_tham_tu"
  | "hiep_khach_di_vang" | "cung_bang" | "dang_giu_noi" | "dang_giu_tran" | "du_quan_giu" | "dao_quan_ban" | "khong_co_nguoi_nay"
  | GuildError | SiteError | NightError | RallyError | ChatError;

/** Nơi tới: một điểm trên bản đồ, hoặc một mục tiêu để đánh. lay = tới tổng đàn đó lấy tàn quyển, không đánh */
export type Destination = Point | { muc: number; lay?: boolean };

const PLAYER_ROWS = 16, ARMY_ROWS = 4, REPORT_ROWS = 8;
const ARMY_ROW = PLAYER_ROWS, REPORT_ROW = ARMY_ROW + ARMY_ROWS, CAMP_ROW = REPORT_ROW + REPORT_ROWS, WORLD_ROW = CAMP_ROW + 1;
/** Dòng của riêng máy chủ. Bản lưu cũ đã đặt nó ở đây nên các dòng thêm sau phải nằm phía sau */
export const SERVER_ROW = WORLD_ROW + 1;
const GUILD_ROW = SERVER_ROW + 1, CHAT_ROW = GUILD_ROW + 1, SITE_ROW = CHAT_ROW + 1, NIGHT_ROW = SITE_ROW + 1;
/** Số dòng lưu trữ: 0-15 người chơi, 16-19 hành quân, 20-27 báo cáo, 28 trại, 29 việc chung, 30 của máy chủ, 31 bang và hội quân, 32 chat, 33 danh sơn, 34 Đạo Kinh Đêm */
export const REALM_ROWS = NIGHT_ROW + 1;

interface PlayerRow { nguoi: Player[] }
interface ArmyRow { quan: Army[]; lenh: [player: number, session: string, n: number][] }
interface ReportRow { bao: [player: number, Report[]][] }
interface GuildRow { bang: GuildState; hoi: RallyState }
interface WorldRow { hat: number; stt: number; tran: number | null; dung: Stand[]; bay: Trap[]; tham: Scout[]; bi: number; luan: Duel[] }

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

/** Quân đứng gần chỗ sách rơi chừng này thì nhặt được */
const PICK_REACH = CONFIG.combat.reach + 1;
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const isPoint = (d: Destination): d is Point => Array.isArray(d);
const partOf = (p: ArmyPart): Part => ({ sect: p.sect, quan: troopsOf(p.he, p.quan), mods: p.mods, tauHoa: p.tauHoa });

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
  /** Người có lần luận võ vừa mở, vừa có bên chốt thế, hoặc vừa xong */
  readonly luan = new Set<number>();
  /** Trận đánh vừa qua một nhịp */
  nhip = false;
  /** Bên vừa tung tuyệt kỹ */
  readonly chieu = new Set<number>();
  /** Người có phần bang của mình vừa đổi: thành viên, đơn xin, nhờ giúp, hội quân, kho */
  readonly bang = new Set<number>();
  /** Người có danh sách bang vừa đổi */
  readonly dsBang = new Set<number>();
  /** Người vừa vào hoặc vừa rời bang: kênh chat bang phải gửi lại từ đầu */
  readonly doiBang = new Set<number>();
  /** Tin chat mới. bang = null là kênh thế giới */
  readonly tin: { bang: number | null; dong: ChatLine }[] = [];
  /** Danh sơn, cửa ải vừa đổi */
  readonly diem = new Set<number>();
  /** Đạo Kinh Đêm vừa đổi */
  dem = false;
  get empty(): boolean {
    return !this.nhip && !this.dem && !this.baoCao.length && !this.tin.length && [this.quan, this.nha, this.trai, this.toi, this.bay, this.bang, this.dsBang, this.doiBang, this.diem, this.luan].every((s) => !s.size);
  }
  clear(): void {
    for (const s of [this.quan, this.nha, this.trai, this.toi, this.chieu, this.bay, this.bang, this.dsBang, this.doiBang, this.diem, this.luan]) s.clear();
    this.baoCao.length = this.tin.length = 0;
    this.nhip = this.dem = false;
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
  readonly players = new Map<number, Player>();
  readonly armies = new Map<number, Army>();
  readonly camps = new Map<number, Camp>();
  readonly reports = new Map<number, Report[]>();
  /** Trại, tổng đàn, danh sơn đang có trận */
  readonly stands = new Map<number, Stand>();
  traps: Trap[] = [];
  scouts: Scout[] = [];
  guilds: GuildState = newGuilds();
  rallies: RallyState = newRallies();
  chat: ChatState = newChat();
  sites: SitesState = newSites(0);
  night: NightState = newNight(0, 1);
  /** Các lần luận võ của những trận đang đánh. Mã mỗi bên là mã đạo quân */
  duels: Duel[] = [];
  /** Dòng lưu trữ cần ghi lại */
  readonly dirty = new Set<number>();
  /** Vừa có chuyện không được phép mất, như danh sơn đổi chủ: máy chủ nên ghi ngay rồi đặt lại false */
  urgent = false;
  readonly news = new News();
  private seed = 1;
  /** Hạt giống cho những thứ người chơi không được đoán trước. Chỗ mọc trại suy ra được `seed`, còn số này thì không */
  private secret = 0;
  /** Số thứ tự dùng chung cho bẫy, thám tử, báo cáo */
  private serial = 1;
  /** Giờ của nhịp trận đánh kế tiếp, null khi không có trận nào */
  private beat: number | null = null;
  private readonly byKey = new Map<string, Player>();
  private readonly names = new Set<string>();
  private readonly lastCommand = new Map<number, [session: string, n: number]>();
  /** Việc sắp xảy ra với từng đạo quân đang đi. Suy ra được từ trạng thái nên không lưu */
  private readonly events = new Map<number, Event>();
  /** Đang tính lại đường đuổi, để hai quân đuổi nhau không gọi qua gọi lại mãi */
  private chasing = false;
  /** Những dòng đã đọc từ ổ đĩa. Bản lưu cũ thiếu dòng nào thì phần đó bắt đầu mới */
  private readonly had = new Set<number>();

  // ---------------------------------------------------------------- Lưu trữ

  load(row: number, json: string): void {
    this.had.add(row);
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
      this.secret = w.bi ?? 0; // bản lưu cũ chưa có
      this.duels = w.luan ?? [];
    } else if (row === GUILD_ROW) {
      const g = JSON.parse(json) as GuildRow;
      this.guilds = g.bang;
      this.rallies = g.hoi;
    } else if (row === CHAT_ROW) this.chat = JSON.parse(json) as ChatState;
    else if (row === SITE_ROW) this.sites = JSON.parse(json) as SitesState;
    else if (row === NIGHT_ROW) this.night = JSON.parse(json) as NightState;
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
    if (row === SERVER_ROW) return "{}";
    if (row === GUILD_ROW) return JSON.stringify({ bang: this.guilds, hoi: this.rallies } satisfies GuildRow);
    if (row > GUILD_ROW) return JSON.stringify(row === CHAT_ROW ? this.chat : row === SITE_ROW ? this.sites : this.night);
    return JSON.stringify({ hat: this.seed, stt: this.serial, tran: this.beat, dung: [...this.stands.values()].sort((a, b) => a.id - b.id), bay: this.traps, tham: this.scouts, bi: this.secret, luan: this.duels } satisfies WorldRow);
  }

  /** Gọi một lần sau khi đọc xong ổ đĩa. Thế giới mới thì dựng trại sơn tặc. `secret` phải ngẫu nhiên thật và không gửi cho ai. */
  start(now: number, seed: number, secret = seed): void {
    if (!this.secret) {
      this.secret = secret;
      this.dirty.add(WORLD_ROW);
    }
    if (!this.camps.size) {
      this.seed = seed;
      CAMP_SLOTS.forEach((_, i) => this.moveCamp(i, 0, now));
      this.dirty.add(WORLD_ROW);
    }
    if (!this.had.has(SITE_ROW)) { this.sites = newSites(now); this.dirty.add(SITE_ROW); }
    if (!this.had.has(NIGHT_ROW)) { this.night = newNight(now, this.seed); this.dirty.add(NIGHT_ROW); }
    for (const a of this.armies.values()) this.schedule(a);
  }

  private index(p: Player): void {
    // Bản lưu cũ chưa có võ học
    p.vo ??= newMartialState();
    p.mach ??= newMeridians();
    p.eco.tocChua ??= 1;
    this.players.set(p.id, p);
    this.byKey.set(p.key, p);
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
    const p: Player = { id: Math.max(0, ...this.players.keys()) + 1, name, sect, base, key, created: now, eco: newEconomy(sect, now, seed), bao: 0, moi: now + this.newbieMs, trai: [0, 0], thay: [], vo: newMartialState(), mach: newMeridians() };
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

  // ---------------------------------------------------------------- Võ học và kinh mạch

  private practice<E>(owner: number, now: number, f: (p: Player) => E | null): E | null {
    this.advance(now);
    const p = this.players.get(owner)!;
    this.eco(p, now);
    const error = f(p);
    if (!error) this.touchPlayer(p);
    return error;
  }

  learn(owner: number, id: string, now: number): MartialError | null {
    return this.practice(owner, now, (p) => learnMartial(p.vo, id, p.eco.cap.tang_kinh));
  }

  /** Lắp võ học vào ô, id = null là tháo ra. Người đang đi cùng quân ở ngoài thì phải đợi về. */
  equip(owner: number, hero: HeroId, o: number, id: string | null, now: number): MartialError | RealmError | null {
    return this.practice<MartialError | RealmError>(owner, now, (p) =>
      this.heroBusy(owner, hero) ? "hiep_khach_di_vang" : id === null ? unequipMartial(p.vo, hero, o) : equipMartial(p.vo, p.eco.hiepKhach.map((h) => h.id), hero, o, id));
  }

  /** Dồn điểm kinh mạch, nhanh = null là tẩy hết. */
  meridian(owner: number, nhanh: string | null, so: number, now: number): MeridianError | null {
    return this.practice(owner, now, (p) => {
      const error = nhanh === null ? resetMeridians(p.mach, now) : addMeridian(p.mach, nhanh, so, meridianPoints(p.eco.cap.tong_dan, p.eco.cap.tang_kinh));
      if (!error) setHealSpeed(p.eco, 1 + meridianEffect(p.mach).perks.chuaThuong);
      return error;
    });
  }

  /** Cho mảnh võ học. Trại và Kỳ Nhân gọi trong này, danh sơn và bí kíp mùa thì gọi từ ngoài. null = lần này không được gì. */
  fragments(owner: number, nguon: FragmentSource, n = 0): Fragments | null {
    const p = this.players.get(owner)!, m = dropFragments(p.vo, nguon, hash2(this.serial++, owner, this.secret) * 2 ** 32, n);
    this.dirty.add(WORLD_ROW);
    if (!m) return null;
    addFragments(p.vo, m);
    this.touchPlayer(p);
    return m;
  }

  /** Nhận thưởng Kỳ Nhân. Thưởng lớn kèm mảnh võ học, viết vào báo cáo để biết là món gì. */
  claim(owner: number, now: number): EconomyError | null {
    let big = false;
    const error = this.manage(owner, now, (e) => { big = isBigQuest(e); return claimQuest(e, now); });
    const manh = !error && big ? this.fragments(owner, "ky_nhan") : null;
    if (manh) this.report(owner, { luc: now, loai: "su_kien", o: this.players.get(owner)!.base, thang: null, manh, chu: "Kỳ Nhân tặng mảnh võ học" });
    return error;
  }

  // ---------------------------------------------------------------- Lệnh hành quân

  armyOf(owner: number, slot: number): Army | undefined {
    return this.armies.get(owner * MAX_SLOTS + slot);
  }

  /** Điều quân tới một điểm, hoặc đi đánh một mục tiêu. Đang ở ngoài thì đổi hướng từ chỗ đang đứng. */
  march(owner: number, slot: number, to: Destination, now: number, muster?: Muster): RealmError | null {
    this.advance(now);
    const p = this.players.get(owner)!, cur = this.armyOf(owner, slot), lay = !isPoint(to) && !!to.lay;
    if (cur?.thua) return "dang_bai_tran";
    if (cur && this.pinned(cur)) return "dang_giu_tran";
    if (isPoint(to) && dist(p.base, to) < CONFIG.base.radius) return this.recall(owner, slot, now);
    if (!isPoint(to)) {
      const e = lay ? this.bookProblem(owner, to.muc) : this.denied(owner, to.muc, now, true);
      if (e) return e;
      if (cur && this.guarding(cur) && cur.muc === to.muc) return "da_o_do";
    }
    const at: Point = cur ? this.at(cur, now) : p.base;
    // Tính đường trước khi trừ quân, để lệnh hỏng thì không mất gì
    const he = cur ? cur.phan[0]!.he : (muster?.he ?? autoTroop(p.eco)), straight = SECTS[p.sect].crossesMountains;
    let path: Point[] | null;
    if (isPoint(to)) {
      path = findPath(at, to, straight);
      const host = path && [...this.players.values()].find((q) => dist(q.base, to) < CONFIG.base.radius);
      if (path && host) path = shorten(path, CONFIG.base.stop);
      if (!path) return "khong_toi_duoc";
      if (pathLength(path) < CONFIG.march.minDistance) return "da_o_do";
    } else {
      path = this.approach(at, cur?.speed ?? marchSpeed(he), straight, to.muc, now);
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
    this.leaveBook(a);
    a.lay = lay;
    this.go(a, path, isPoint(to) ? null : to.muc, now);
    this.quest(owner, { loai: "hanh_quan" }, now);
    return null;
  }

  recall(owner: number, slot: number, now: number): RealmError | null {
    this.advance(now);
    const a = this.armyOf(owner, slot);
    if (!a) return "khong_co_quan";
    if (this.pinned(a)) return "dang_giu_tran";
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

  /** Vì sao chưa dùng được đạo quân này: chưa mở, đang chờ hội quân, hoặc đang ở ngoài. */
  private slotProblem(p: Player, slot: number, now: number): RealmError | null {
    if (slot >= armySlots(this.eco(p, now))) return "het_dao_quan";
    if (rallyWith(this.rallies, p.id, slot)) return "dang_hoi_quan";
    for (const a of this.armies.values()) if (a.phan.some((x) => x.owner === p.id && x.slot === slot)) return "dao_quan_ban";
    return null;
  }

  /** Gọi quân ở nhà thành một đạo quân, đứng ngay ở tổng đàn. */
  private raise(p: Player, slot: number, muster: Muster | undefined, now: number): Army | RealmError {
    const e = this.eco(p, now), busy = this.slotProblem(p, slot, now);
    if (busy) return busy;
    if (this.stands.has(BASE_ID + p.id)) return "dang_bi_cong";
    const m = muster ?? this.muster(p), total = m.quan[0] + m.quan[1] + m.quan[2];
    if (!total) return "khong_du_quan";
    if (total > armyCapacity(e)) return "so_quan_sai";
    const heroes = m.tuong.map((id) => e.hiepKhach.find((h) => h.id === id) ?? null) as [OwnedHero | null, OwnedHero | null];
    if (m.tuong.some((id, i) => id !== null && (!heroes[i] || this.heroBusy(p.id, id))) || (m.tuong[0] !== null && m.tuong[0] === m.tuong[1])) return "hiep_khach_ban";
    if (takeTroops(e, troopsOf(m.he, m.quan))) return "khong_du_quan";
    this.touchPlayer(p);
    const part: ArmyPart = { owner: p.id, sect: p.sect, slot, he: m.he, quan: [...m.quan], tuong: [...m.tuong], mods: this.modsOf(p, heroes), tauHoa: leadPower(p, ...heroes).tauHoa };
    return { id: p.id * MAX_SLOTS + slot, owner: p.id, slot, state: "dung", path: [p.base], t0: now, speed: 0, phan: [part], muc: null, f: null, so: null, tiep: null, cham: 0, mien: 0, thua: false };
  }

  /** Gộp mọi phần cộng thêm của một đạo quân lúc xuất phát. */
  private modsOf(p: Player, heroes: [OwnedHero | null, OwnedHero | null]): Mods {
    return addMods(leadPower(p, ...heroes).mods, guildMods(this.sites, this.guildId(p.id)));
  }

  // ---------------------------------------------------------------- Di chuyển

  private speedOf(a: Army, t: number): number {
    const toc = Math.min(...a.phan.map((p) => TROOPS[p.he].speed * (1 + p.mods.toc)));
    return CONFIG.march.speed * toc * (1 + (a.nhanh ?? 0)) * (a.cham > t ? 1 - CONFIG.trap.slow : 1);
  }

  private go(a: Army, path: Point[], muc: number | null, t: number, state: "di" | "ve" = "di"): void {
    a.state = state;
    a.path = path;
    a.t0 = t;
    a.nhanh = passSpeed(this.sites, this.guildId(a.owner), path);
    a.speed = this.speedOf(a, t);
    a.muc = muc;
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
  }

  private goHome(a: Army, t: number): void {
    this.leaveBook(a);
    a.lay = false;
    for (const b of this.split(a, t)) this.goHome(b, t);
    const p = this.players.get(a.owner)!;
    const path = findPath(this.at(a, t), p.base, SECTS[p.sect].crossesMountains) ?? [this.at(a, t), p.base];
    a.tiep = null;
    if (!a.phan[0]!.quan.some((n) => n > 0) || pathLength(path) < 0.05) this.home(a, t);
    else this.go(a, path, null, t, "ve");
  }

  private home(a: Army, t: number): void {
    const book = nightHome(this.night, a.id);
    if (book !== null) {
      this.nightChanged();
      this.report(a.owner, { luc: t, loai: "su_kien", o: a.path[0]!, thang: true, chu: `Đã mang tàn quyển của ${this.players.get(book)!.name} về tới nhà.` });
    }
    for (const part of a.phan) {
      const p = this.players.get(part.owner)!;
      returnTroops(this.eco(p, t), troopsOf(part.he, part.quan));
      this.touchPlayer(p);
    }
    this.remove(a, t);
  }

  /** Hội quân đánh xong thì tách ra, mỗi người lại có đạo quân riêng. Trả về các đạo vừa tách. */
  private split(a: Army, t: number): Army[] {
    return a.phan.splice(1).map((part) => {
      const b: Army = { ...a, id: part.owner * MAX_SLOTS + part.slot, owner: part.owner, slot: part.slot, phan: [part], path: [this.at(a, t)], t0: t, state: "dung", muc: null, f: null, so: null, tiep: null };
      this.armies.set(b.id, b);
      return b;
    });
  }

  /** Đường tới sát một mục tiêu. Mục tiêu đang đi thì đón đầu. null nếu không tới hoặc không đuổi kịp. */
  private approach(from: Point, speed: number, straight: boolean, muc: number, t: number): Point[] | null {
    const reach = CONFIG.combat.reach * 0.9;
    if (kindOf(muc) !== "quan") {
      const at = this.placeOf(muc)!, path = findPath(from, at, straight);
      return path && shorten(path, kindOf(muc) === "nha" ? CONFIG.siege.reach * 0.9 : kindOf(muc) === "diem" ? SITE.standOff[siteInfo(muc - POST_ID)!.kind] : reach);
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
      case "diem": { const s = siteInfo(id - POST_ID); return s && [s.x, s.z]; }
    }
  }

  private pursue(a: Army, muc: number, t: number): void {
    const p = this.players.get(a.owner)!, bad = a.lay ? this.bookProblem(a.owner, muc) : this.denied(a.owner, muc, t, true), path = bad ? null : this.approach(this.at(a, t), this.speedOf(a, t), SECTS[p.sect].crossesMountains, muc, t);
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
        if (sameGuild(this.guilds, owner, a.owner)) return "cung_bang";
        if (this.guarding(a)) return "dang_giu_noi";
        if (this.players.get(a.owner)!.moi > now) return "dang_bao_ho";
        return !ahead && a.mien > now ? "vua_thoat" : null;
      }
      case "nha": {
        const p = this.players.get(muc - BASE_ID);
        if (!p) return "muc_tieu_mat";
        if (p.id === owner) return "quan_minh";
        if (sameGuild(this.guilds, owner, p.id)) return "cung_bang";
        if (p.moi > now || p.bao > now) return "dang_bao_ho";
        return inWarHours(now) ? null : "ngoai_gio";
      }
      case "diem": {
        // Nơi bang mình giữ thì tới để giữ thêm, lúc nào cũng được
        if (this.holds(owner, muc)) return this.guardsOf(muc).length < SITE.maxGuards ? null : "du_quan_giu";
        return attackProblem(this.sites, muc - POST_ID, this.guildId(owner), now);
      }
    }
  }

  /** Tự đi đánh người khác thì hết được bảo hộ. */
  private breakPeace(p: Player, muc: number): void {
    const k = kindOf(muc), held = k === "diem" && !this.holds(p.id, muc) && this.sites[muc - POST_ID]?.guild;
    if ((k !== "quan" && k !== "nha" && !held) || (!p.moi && !p.bao)) return;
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
      case "diem": {
        const g = this.guilds.guilds[this.sites[id - POST_ID]?.guild ?? 0];
        return { id, ten: `${siteInfo(id - POST_ID)!.name}${g ? ` của bang ${g.name}` : ""}`, phai: null };
      }
    }
  }

  /** Hai bên bắt đầu đánh, hoặc một bên nhảy thêm vào trận đang có. */
  private engage(a: Army, muc: number, t: number): void {
    const e = this.denied(a.owner, muc, t);
    if (e) return e === "vua_thoat" ? this.halt(a, t) : this.goHome(a, t);
    const kind = kindOf(muc);
    if (kind === "diem" && this.holds(a.owner, muc)) {
      // Nơi bang mình giữ đang bị đánh thì đánh vào kẻ đang đánh, xong rồi mới vào giữ
      const foe = this.stands.get(muc)?.muc;
      if (typeof foe !== "number") return this.guard(a, muc, t);
      a.tiep = { muc };
      return this.engage(a, foe, t);
    }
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
      if (nightGentle(this.night, { army: a.id, owner: a.owner }, { army: b.id, owner: b.owner })) a.so!.nhe = b.so!.nhe = true;
      this.challenge(a, b, t);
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
    if (kindOf(muc) === "diem") {
      const guards = this.guardsOf(muc), quan = guardsAt(this.sites, muc - POST_ID, t) ?? noTroops(), bonus = siteGuardMods(this.sites, muc - POST_ID);
      if (!guards.length) return { quan, parts: [{ sect: null, quan, mods: NO_MODS }] };
      const parts = guards.flatMap((a) => a.phan.map((x): Part => ({ ...partOf(x), mods: addMods(x.mods, bonus) })));
      for (const x of parts) addTroops(quan, x.quan);
      for (const a of guards) { a.state = "danh"; this.touch(a); }
      return { quan, parts: [{ ...parts[0]!, chieu: this.spellsOf(guards[0]!) }, ...parts.slice(1)] };
    }
    const p = this.players.get(muc - BASE_ID)!, quan = structuredCloneTroops(this.eco(p, t).quan);
    const free = this.muster(p).tuong.map((id) => p.eco.hiepKhach.find((h) => h.id === id) ?? null) as [OwnedHero | null, OwnedHero | null];
    return { quan, parts: [{ sect: p.sect, quan, mods: this.modsOf(p, free), chieu: heroSpells(...free), tauHoa: leadPower(p, ...free).tauHoa }] };
  }

  /** Tuyệt kỹ của hiệp khách đi cùng người dẫn quân. */
  private spellsOf(a: Army): ReturnType<typeof heroSpells> {
    const own = this.players.get(a.owner)!.eco.hiepKhach;
    return heroSpells(...(a.phan[0]!.tuong.map((id) => own.find((h) => h.id === id) ?? null) as [OwnedHero | null, OwnedHero | null]));
  }

  private enter(a: Army, muc: number, loai: ReportKind, t: number): void {
    a.state = "danh";
    a.muc = muc;
    if (!a.f) {
      const [first, ...rest] = a.phan.map(partOf);
      a.f = makeFighter([{ ...first!, chieu: this.spellsOf(a) }, ...rest]);
      a.so = { tu: t, loai, doi: [] };
    }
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

  // ---------------------------------------------------------------- Luận võ

  /** Hai đạo quân vừa chạm mặt thì mời bên yếu hơn thách đấu. Trận không chờ. Mỗi đạo quân chỉ luận võ một lần trong một trận. */
  private challenge(a: Army, b: Army, t: number): void {
    if (a.so!.luan !== undefined || b.so!.luan !== undefined) return;
    const x = { id: a.id, suc: duelPower(a.f!) * counter(a.f!, b.f!) }, y = { id: b.id, suc: duelPower(b.f!) * counter(b.f!, a.f!) };
    const [yeu, manh] = y.suc <= x.suc ? [y, x] : [x, y];
    const d = startDuel(yeu, manh, t, hash2(this.serial++, t / 1000, this.secret) * 2 ** 32);
    if (typeof d === "string") return;
    a.so!.luan = b.so!.luan = null;
    this.duels.push(d);
    this.duelChanged(d);
  }

  private duelChanged(d: Duel): void {
    for (const { id } of d.ben) this.news.luan.add(Math.floor(id / MAX_SLOTS));
    this.dirty.add(WORLD_ROW);
  }

  private dropDuel(d: Duel): void {
    this.duels = this.duels.filter((x) => x !== d);
    this.duelChanged(d);
  }

  /** Phân thắng bại: bên thắng mạnh thêm tới hết trận. Không ai thách thì bỏ luôn. */
  private judged(d: Duel): void {
    if (!duelResult(d)) return this.dropDuel(d);
    for (const { id } of d.ben) {
      const a = this.armies.get(id)!;
      a.f!.cong *= 1 + duelMods(d, id).cong;
      a.so!.luan = duelNote(d, id);
      this.dirty.add(ARMY_ROW + (a.owner % ARMY_ROWS));
    }
    this.duelChanged(d);
  }

  /** Người dẫn đạo quân này chốt ba thế. */
  pickStance(owner: number, slot: number, the: readonly string[], now: number): DuelError | null {
    this.advance(now);
    const id = owner * MAX_SLOTS + slot, d = this.duelOf(id);
    if (!d) return "khong_trong_luan_vo";
    const error = pickStances(d, id, the, now);
    if (error) return error;
    if (d.xong === null) this.duelChanged(d); else this.judged(d);
    return null;
  }

  duelOf(army: number): Duel | undefined {
    return this.duels.find((d) => d.ben.some((b) => b.id === army));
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
    // Đối thủ rời trận trước thì số quân của họ mất theo, nên ghi vào sổ của bên này ngay bây giờ
    for (const d of this.sideOf(id).so?.doi ?? []) { const g = this.fighterOf(d.id); if (g) d.n = Math.max(0, Math.round(g.n)); }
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
    const f = a.f!, book = a.so!, duel = this.duelOf(a.id);
    if (duel) this.dropDuel(duel);
    for (const d of book.doi) { const g = this.fighterOf(d.id); if (g) d.n = Math.max(0, Math.round(g.n)); }
    const weights = a.phan.map((p) => p.quan[0] + p.quan[1] + p.quan[2]);
    for (const [i, part] of a.phan.entries()) {
      const c = (book.nhe ? onlyLight : casualties)(troopsOf(part.he, part.quan), f), p = this.players.get(part.owner)!;
      const n0 = weights[i]!, con = countTroops(c.con);
      part.quan = c.con[part.he];
      const e = this.eco(p, t);
      addWounded(e, c.nang);
      const cut = (l: Loot | undefined): Loot | undefined => l && (a.phan.length === 1 ? l : (Object.fromEntries(Object.entries(l).map(([k, v]) => [k, share(v, weights)[i]!])) as unknown as Loot));
      const thuong = cut(book.thuong);
      if (thuong) grant(e, { ...thuong, hiepKhach: part.tuong.filter((h) => h !== null) }, t);
      this.touchPlayer(p);
      const manh = book.manh?.find(([id]) => id === part.owner)?.[1];
      this.report(part.owner, { luc: t, loai: book.loai, o: a.path[0]!, thang: won, ta: { n0, con, nhe: c.nhe, nang: countTroops(c.nang), chet: countTroops(c.chet), giay: Math.round((t - book.tu) / 1000) }, doi: book.doi, ...(thuong && { thuong }), ...(book.luan && { luan: book.luan }), ...(manh && { manh }) });
    }
    a.f = null;
    a.so = null;
    a.muc = null;
  }

  private next(a: Army, t: number): void {
    const n = a.tiep;
    a.tiep = null;
    if (this.pickBook(a, t)) return;
    // Đang chờ lấy sách mà trong lúc đánh nhau sách đã về tay người khác
    if (n === "ve" || (n === null && a.lay && !this.grabbing(a))) return this.goHome(a, t);
    if (n === null) return this.halt(a, t);
    if ("muc" in n) { a.tiep = "ve"; return this.pursue(a, n.muc, t); }
    const path = findPath(this.at(a, t), n.dich, SECTS[this.players.get(a.owner)!.sect].crossesMountains);
    if (path) this.go(a, path, null, t); else this.halt(a, t);
  }

  private routed(a: Army, t: number): void {
    this.dropBook(a, t);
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
    if (kindOf(s.id) === "diem") return this.siteFought(s, t, won);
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
    if (kind === "nha") this.sack(s, winners, t);
    if (kind === "diem") this.seize(s, winners, t);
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
        const manh = p.trai[1] <= CONFIG.camp.fullPerDay ? this.fragments(id, "trai", c.cap) : null;
        if (manh) (a.so!.manh ??= []).push([id, manh]);
      }
      a.so!.thuong = Object.fromEntries(Object.entries(full).map(([key, v]) => [key, Math.round(share(v, weights)[i]! * k)])) as unknown as Loot;
      const tithe = collect(this.sites, this.guilds, [c.x, c.z], a.so!.thuong, t);
      if (tithe) this.guildNews(tithe.guild);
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
    this.clearCampsNear(p.base, t);
    this.targetGone(BASE_ID + p.id, t);
    // Tổng đàn dời đi thì người đang đứng chờ lấy sách ở chỗ cũ phải về
    for (const g of this.night.grabs.filter((k) => k.book === p.id)) { const a = this.armies.get(g.army); if (a?.state === "dung") this.goHome(a, t); }
    for (const a of [...this.armies.values()]) if (a.owner === p.id && a.state === "ve") this.goHome(a, t);
  }

  // ---------------------------------------------------------------- Trại sơn tặc

  private moveCamp(slot: number, lan: number, tu: number): void {
    const others = [...this.camps.values()].filter((c) => c.id !== CAMP_ID + slot).map((c): Point => [c.x, c.z]);
    const c = placeCamp(slot, lan, tu, [...this.bases(), ...others], this.seed);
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

  // ---------------------------------------------------------------- Bang hội

  guildId(player: number): number | null {
    return this.guilds.of[player] ?? null;
  }

  /** Phần của bang này vừa đổi: ghi lại và báo cho cả bang. */
  private guildNews(guild: number | null): void {
    this.dirty.add(GUILD_ROW);
    for (const m of this.guilds.guilds[guild ?? 0]?.members ?? []) this.news.bang.add(m.id);
  }

  /** Báo người chơi vừa vào hoặc vừa ra lệnh, để biết bang chủ còn chơi không. */
  seen(player: number, now: number): void {
    this.advance(now);
    if (guildSeen(this.guilds, player, now)) this.dirty.add(GUILD_ROW);
  }

  /** Lệnh bang hội: chạy luật trong guild.ts, rồi lo mọi thứ ăn theo việc ai ở bang nào. */
  bang(now: number, f: (s: GuildState) => GuildError | null): GuildError | null {
    this.advance(now);
    const old = JSON.parse(JSON.stringify(this.guilds)) as GuildState, e = f(this.guilds);
    if (!e) this.guildsChanged(old, now);
    return e;
  }

  private guildsChanged(old: GuildState, t: number): void {
    const s = this.guilds, face = (g: Guild | undefined) => g && `${leaderOf(g).id},${g.members.length}`;
    this.dirty.add(GUILD_ROW);
    for (const id of new Set([...Object.keys(old.guilds), ...Object.keys(s.guilds)].map(Number))) {
      const a = old.guilds[id], b = s.guilds[id];
      if (JSON.stringify(a) === JSON.stringify(b)) continue;
      for (const g of [a, b]) {
        for (const m of g?.members ?? []) this.news.bang.add(m.id);
        for (const r of [...(g?.requests ?? []), ...(g?.invites ?? [])]) this.news.dsBang.add(r.id);
      }
      if (face(a) !== face(b)) for (const p of this.players.keys()) this.news.dsBang.add(p);
      if (b) continue;
      // Bang tan
      for (const k of sitesOf(this.sites, id)) this.siteNews(k);
      releaseSites(this.sites, id, t);
      dropGuildChat(this.chat, id);
      this.dirty.add(CHAT_ROW);
    }
    const moved = [...this.players.keys()].filter((p) => old.of[p] !== s.of[p]);
    for (const p of moved) { this.news.bang.add(p); this.news.doiBang.add(p); }
    if (moved.length) this.sidesChanged(t);
  }

  /** Ai theo bang nào, bang nào giữ gì vừa đổi: tính lại sản lượng, quân đang giữ, hội quân, và ai dính bẫy của ai. */
  private sidesChanged(t: number): void {
    for (const p of this.players.values()) if (setYield(p.eco, guildYield(this.sites, this.guildId(p.id)), t)) this.touchPlayer(p);
    for (const a of [...this.armies.values()]) if (a.state === "dung" && this.guarding(a) && !this.holds(a.owner, a.muc!)) this.goHome(a, t);
    for (const a of this.armies.values()) this.schedule(a);
    this.rallyEvents(advanceRallies(this.rallies, this.guilds, t));
  }

  private guildEvents(list: GuildEvent[]): void {
    this.dirty.add(GUILD_ROW);
    for (const e of list) {
      this.guildNews(e.guild);
      const p = this.players.get(e.type === "chia" ? e.player : e.to)!;
      if (e.type === "chia") {
        grant(this.eco(p, e.at), e.loot, e.at);
        this.touchPlayer(p);
        this.report(p.id, { luc: e.at, loai: "su_kien", o: p.base, thang: null, chu: "Kho bang chia phần thu từ danh sơn.", thuong: { ...e.loot } });
      } else {
        for (const id of this.players.keys()) this.news.dsBang.add(id);
        this.report(p.id, { luc: e.at, loai: "su_kien", o: p.base, thang: null, chu: "Bang chủ vắng mặt 7 ngày. Bạn lên làm bang chủ." });
      }
    }
  }

  /** Mời theo tên. Người đó đang xin vào thì nhận luôn. */
  invite(owner: number, name: string, now: number): RealmError | null {
    const low = (s: string) => s.toLocaleLowerCase("vi"), want = low(cleanName(name) ?? ""), p = [...this.players.values()].find((q) => low(q.name) === want);
    return p ? this.bang(now, (s) => invitePlayer(s, owner, p.id, now)) : "khong_co_nguoi_nay";
  }

  /** Nhờ cả bang giúp một việc đang xây. */
  askHelp(owner: number, ct: BuildingId, now: number): RealmError | EconomyError | null {
    this.advance(now);
    const j = this.eco(this.players.get(owner)!, now).xay.find((k) => k.ct === ct);
    if (!j) return "khong_co_viec_xay";
    const e = askHelp(this.guilds, owner, ct, j.t1 - j.t0, j.t1, now);
    if (!e) this.guildNews(this.guildId(owner));
    return e;
  }

  /** Giúp một việc, hoặc mọi việc giúp được nếu id = null. */
  help(owner: number, id: number | null, now: number): RealmError | null {
    this.advance(now);
    const one = id === null ? helpAll(this.guilds, owner, now) : giveHelp(this.guilds, owner, id, now);
    if (typeof one === "string") return one;
    const list = Array.isArray(one) ? one : [one];
    if (!list.length) return "khong_co_viec";
    for (const h of list) {
      const p = this.players.get(h.player)!, e = this.eco(p, now), i = e.xay.findIndex((j) => j.ct === h.viec);
      if (i < 0) { dropHelp(this.guilds, h.player, h.viec); continue; }
      speedUp(e, i, h.ms, now);
      this.touchPlayer(p);
    }
    this.guildNews(this.guildId(owner));
    return null;
  }

  talk(owner: number, channel: ChatChannel, text: string, now: number): RealmError | null {
    this.advance(now);
    const guild = this.guildId(owner), e = say(this.chat, this.players.get(owner)!, channel, guild, text, now);
    if (e) return e;
    this.dirty.add(CHAT_ROW);
    const bang = channel === "bang" ? guild! : null;
    this.news.tin.push({ bang, dong: (bang === null ? this.chat.world : this.chat.guilds[bang]!).at(-1)! });
    return null;
  }

  // ---------------------------------------------------------------- Danh sơn và cửa ải

  private siteNews(id: number): void {
    this.dirty.add(SITE_ROW);
    this.news.diem.add(id);
  }

  /** Bang của người này đang giữ nơi này. */
  holds(owner: number, muc: number): boolean {
    const g = this.guildId(owner);
    return kindOf(muc) === "diem" && g !== null && this.sites[muc - POST_ID]?.guild === g;
  }

  /** Đạo quân này đang đứng giữ một nơi. */
  private guarding(a: Army): boolean {
    return a.muc !== null && kindOf(a.muc) === "diem" && !a.f && (a.state === "dung" || a.state === "danh");
  }

  /** Đang giữ mà nơi đó bị đánh: đã góp vào quân thủ nên chưa đi đâu được. */
  private pinned(a: Army): boolean {
    return a.state === "danh" && !a.f;
  }

  guardsOf(muc: number): Army[] {
    return [...this.armies.values()].filter((a) => a.muc === muc && this.guarding(a)).sort((a, b) => a.id - b.id);
  }

  /** Vào giữ một nơi của bang mình. Hội quân thì mỗi người giữ bằng đạo quân của mình. Đủ chỗ rồi thì về. */
  private guard(a: Army, muc: number, t: number): void {
    const rest = this.split(a, t);
    a.tiep = null;
    if (this.guardsOf(muc).length < SITE.maxGuards) {
      this.halt(a, t);
      a.muc = muc;
    } else this.goHome(a, t);
    for (const b of rest) this.guard(b, muc, t);
  }

  /** Quân giữ đã bị hạ hết: bang có nhiều quân nhất còn đứng đó thì chiếm được và ở lại giữ. */
  private seize(s: Stand, winners: Army[], t: number): void {
    const men = new Map<number, number>();
    for (const a of winners) { const g = this.guildId(a.owner); if (g !== null) men.set(g, (men.get(g) ?? 0) + a.f!.n); }
    const best = [...men].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
    if (best === undefined) return;
    captured(this.sites, s.id - POST_ID, best, t);
    for (const a of winners) a.tiep = this.guildId(a.owner) === best ? { muc: s.id } : "ve";
    // Ai có quân trong trận chiếm danh sơn thì nhặt được mảnh võ học, mỗi người mỗi ngày một lần
    if (siteInfo(s.id - POST_ID)!.kind === "danh_son") for (const a of winners) if (a.tiep !== "ve") for (const { owner } of a.phan) {
      const p = this.players.get(owner)!, day = vnDay(t);
      if (p.son === day) continue;
      p.son = day;
      this.touchPlayer(p);
      const manh = this.fragments(owner, "danh_son");
      if (manh) (a.so!.manh ??= []).push([owner, manh]);
    }
    this.siteNews(s.id - POST_ID);
    this.urgent = true;
    this.sidesChanged(t);
  }

  /** Hết trận ở danh sơn: tính thương vong cho từng đạo quân giữ, hoặc ghi lại số lính gác còn sống. */
  private siteFought(s: Stand, t: number, won: boolean): void {
    const id = s.id - POST_ID, guards = this.guardsOf(s.id);
    if (!guards.length && won && this.sites[id]!.guild === null) {
      const k = Math.max(0, s.f.n) / Math.max(1, s.f.n0), left = structuredCloneTroops(s.quan);
      for (const he of [left.quyen, left.khinh, left.am]) he.forEach((n, i) => (he[i] = Math.ceil(n * k)));
      guardsLeft(this.sites, id, left, t);
      this.siteNews(id);
    }
    for (const a of guards) {
      a.f = s.f;
      a.so = { ...s.so, loai: "danh_son" };
      this.settle(a, t, won);
      if (won && this.holds(a.owner, s.id)) { this.guard(a, s.id, t); continue; }
      a.thua = !won;
      this.goHome(a, t);
    }
  }

  setRate(owner: number, site: number, rate: number, now: number): RealmError | null {
    this.advance(now);
    const e = setSiteRate(this.sites, this.guilds, owner, site, rate);
    if (!e) this.siteNews(site);
    return e;
  }

  // ---------------------------------------------------------------- Hội quân

  /** Rủ bang cùng đánh một nơi. Quân vẫn ở nhà, tới giờ mới đi. */
  gather(owner: number, slot: number, muc: number, minutes: number, now: number): RealmError | EconomyError | null {
    this.advance(now);
    if (kindOf(muc) === "quan" || !this.placeOf(muc)) return "khong_hop_le";
    if (this.guildId(owner) === null) return "chua_co_bang";
    if (this.holds(owner, muc)) return "dang_giu";
    // Xét theo giờ xuất phát, để có thể rủ nhau từ trước 20:00
    return this.denied(owner, muc, now + minutes * 60_000, true) ?? this.enlist(owner, slot, now, () => startRally(this.rallies, this.guilds, owner, slot, muc, minutes, now));
  }

  joinRally(owner: number, slot: number, id: number, now: number): RealmError | null {
    this.advance(now);
    const e = this.enlist(owner, slot, now, () => joinRally(this.rallies, this.guilds, owner, slot, id, now));
    this.advance(now); // đủ người thì đi luôn
    return e;
  }

  private enlist(owner: number, slot: number, now: number, f: () => RallyError | null): RealmError | null {
    const p = this.players.get(owner)!, m = this.muster(p);
    const e = this.slotProblem(p, slot, now) ?? (m.quan.some((n) => n > 0) ? f() : "khong_du_quan");
    if (!e) this.guildNews(this.guildId(owner));
    return e;
  }

  /** Rút tên khỏi hội quân, hoặc hủy cả hội quân nếu là chủ xướng. */
  quitRally(owner: number, id: number, now: number): RealmError | null {
    this.advance(now);
    const e = leaveRally(this.rallies, owner, id), last = e === "la_chu_xuong" ? cancelRally(this.rallies, owner, id) : e;
    if (!last) this.guildNews(this.guildId(owner));
    return last;
  }

  private rallyEvents(list: RallyEvent[]): void {
    for (const e of list) {
      this.guildNews(e.rally.guild);
      if (e.type === "xuat_phat") this.launch(e.rally, e.at);
    }
  }

  /** Tới giờ: gộp quân của mọi người thành một đạo, đi từ nhà chủ xướng. Ai không còn quân thì ở lại. */
  private launch(r: Rally, t: number): void {
    const lead = this.players.get(r.members[0]!.id)!, place = this.placeOf(r.muc)!, ten = this.nameOf(r.muc).ten;
    const tell = (id: number, chu: string) => this.report(id, { luc: t, loai: "su_kien", o: place, thang: null, chu });
    const fail = (why: string) => { for (const m of r.members) tell(m.id, `Hội quân tới ${ten} không đi được: ${why}`); };
    if (this.denied(lead.id, r.muc, t, true)) return fail("mục tiêu lúc này không đánh được.");
    const path = this.approach(lead.base, marchSpeed(autoTroop(lead.eco)), SECTS[lead.sect].crossesMountains, r.muc, t);
    if (!path) return fail("không có đường tới.");
    const a = this.raise(lead, r.members[0]!.slot, undefined, t);
    if (typeof a === "string") return fail("chủ xướng không còn quân để đi.");
    for (const m of r.members.slice(1)) {
      const b = this.raise(this.players.get(m.id)!, m.slot, undefined, t);
      if (typeof b === "string") tell(m.id, `Hội quân tới ${ten} đã đi. Quân của bạn ở lại, vì ở nhà hết quân hoặc đang bị công.`);
      else a.phan.push(...b.phan);
    }
    for (const x of a.phan) {
      this.breakPeace(this.players.get(x.owner)!, r.muc);
      this.quest(x.owner, { loai: "hanh_quan" }, t);
    }
    a.tiep = "ve";
    this.go(a, path, r.muc, t);
  }

  // ---------------------------------------------------------------- Đạo Kinh Đêm

  private nightChanged(): void {
    this.dirty.add(NIGHT_ROW);
    this.news.dem = true;
  }

  private grabbing(a: Army): boolean {
    return this.night.grabs.some((g) => g.army === a.id);
  }

  /** Vì sao người này không lấy được tàn quyển ở tổng đàn kia. */
  private bookProblem(owner: number, muc: number): RealmError | null {
    const id = muc - BASE_ID, n = this.night;
    if (kindOf(muc) !== "nha" || !this.players.has(id)) return "muc_tieu_mat";
    if (n.phase !== "dien") return "chua_mo_man";
    if (sameGuild(this.guilds, owner, id)) return "cung_bang";
    if (isNightTarget(n, owner)) return "chi_phong_thu";
    return n.books.some((b) => b.id === id && b.at === "gia") ? null : "khong_co_sach";
  }

  /** Tới nơi có sách: đứng chờ tới khi lấy xong. */
  private reachBook(a: Army, base: number, t: number): void {
    if (nightArrive(this.night, { army: a.id, owner: a.owner }, base, t)) return this.goHome(a, t);
    this.dirty.add(NIGHT_ROW);
    this.halt(a, t);
  }

  /** Quân đi nơi khác thì thôi lấy sách. */
  private leaveBook(a: Army): void {
    if (!this.grabbing(a)) return;
    nightLeave(this.night, a.id);
    this.dirty.add(NIGHT_ROW);
  }

  /** Vừa bại trận: đang mang sách thì rơi lại. Người bang mục tiêu hạ kẻ trộm thì có điểm. */
  private dropBook(a: Army, t: number): void {
    if (this.night.phase !== "dien") return;
    const foes = [...this.armies.values()].filter((b) => b.f && b.muc === a.id).sort((x, y) => Number(isNightTarget(this.night, y.owner)) - Number(isNightTarget(this.night, x.owner)) || x.id - y.id);
    nightBeaten(this.night, { army: a.id, owner: a.owner }, foes[0]?.owner ?? null, a.path[0]!, t);
    this.nightChanged();
  }

  /** Sách rơi ngay chỗ đang đứng thì nhặt. Trả về true nếu quân đã mang sách lên đường về. */
  private pickBook(a: Army, t: number): boolean {
    const at = this.at(a, t);
    for (const b of this.night.books) {
      if (!b.fallen || a.thua || dist([b.fallen.x, b.fallen.z], at) > PICK_REACH || nightPickup(this.night, { army: a.id, owner: a.owner }, b.id)) continue;
      this.nightChanged();
      const home = b.at === "gia";
      this.report(a.owner, { luc: t, loai: "su_kien", o: at, thang: true, chu: home ? "Đã nhặt lại tàn quyển của bang và đem về giá." : "Đã nhặt được tàn quyển rơi giữa đường. Mang về nhà thì ghi điểm." });
      if (home) continue;
      this.goHome(a, t);
      return true;
    }
    return false;
  }

  private nightEvents(list: NightEvent[], t: number): void {
    this.dirty.add(NIGHT_ROW);
    if (list.length) this.news.dem = true;
    for (const e of list) {
      const tell = (id: number, chu: string, thang: boolean | null = null) => this.report(id, { luc: e.at, loai: "su_kien", o: this.players.get(id)!.base, thang, chu });
      if (e.type === "cong_bo") for (const g of e.targets) for (const m of this.guilds.guilds[g]!.members) tell(m.id, "Đạo Kinh Đêm lúc 21:00 tối nay nhắm vào bang bạn. Hãy giữ quân ở gần nhà để chặn kẻ trộm sách.");
      if (e.type === "lay_sach") {
        const a = this.armies.get(e.army)!, o = this.players.get(e.owner)!;
        this.report(o.id, { luc: e.at, loai: "su_kien", o: this.at(a, e.at), thang: true, chu: `Đã lấy được tàn quyển ở tổng đàn ${this.players.get(e.book)!.name}. Mang về tới nhà mới tính điểm.` });
        tell(e.book, `Quân của ${o.name} vừa lấy mất tàn quyển ở tổng đàn bạn. Đuổi theo hạ được thì sách rơi lại.`, false);
        if (a.f) { a.tiep = "ve"; a.lay = false; this.touch(a); } else this.goHome(a, e.at);
      }
      if (e.type === "ket_thuc") for (const s of e.result.scores) {
        const p = this.players.get(s.player)!;
        grant(this.eco(p, e.at), { danhVong: s.fame }, e.at);
        this.touchPlayer(p);
        tell(p.id, `Đạo Kinh Đêm khép lại. Bạn được ${s.points} điểm, nhận ${s.fame} Danh Vọng.`, true);
      }
    }
    // Sách đã về tay người khác hoặc đã hết giờ thì khỏi chờ nữa
    for (const a of [...this.armies.values()]) if (a.lay && a.state === "dung" && !this.grabbing(a)) this.goHome(a, t);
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
      const n = part.quan[0] + part.quan[1] + part.quan[2], { giamBay } = meridianEffect(this.players.get(part.owner)!.mach).perks;
      const hurt = share(Math.round(n * CONFIG.trap.damage * (1 - giamBay)), part.quan) as Tiers;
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
    } else if (s.muc !== null) {
      const quan = guardsAt(this.sites, s.muc - POST_ID, t) ?? noTroops();
      for (const a of this.guardsOf(s.muc)) for (const x of a.phan) addTroops(quan, troopsOf(x.he, x.quan));
      tham = { ten: this.nameOf(s.muc).ten, phai: null, quan, bay: found.length };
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
      if (a.thua || sameGuild(this.guilds, b.owner, a.owner)) continue;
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
    for (const d of this.duels) t = Math.min(t, duelNextEvent(d) ?? Infinity);
    t = Math.min(t, nextGuildEvent(this.guilds) ?? Infinity, nextRallyEvent(this.rallies) ?? Infinity);
    // Chưa có bang nào thì Đạo Kinh Đêm không có gì để làm, khỏi đánh thức máy chủ
    if (Object.keys(this.guilds.guilds).length) t = Math.min(t, nextNightEvent(this.night));
    return t === Infinity ? null : t;
  }

  /** Xử lý mọi sự kiện đã tới giờ, đúng thứ tự thời gian. Cùng giờ thì: quân tới nơi, thám tử, luận võ hết giờ, nhịp đánh, bang hội, hội quân, rồi Đạo Kinh Đêm. */
  advance(now: number): void {
    for (;;) {
      let when = Infinity, who = -1;
      for (const [id, e] of this.events) if (e.t < when || (e.t === when && id < who)) { when = e.t; who = id; }
      const s = this.scouts.reduce<Scout | null>((b, x) => (!b || x.den < b.den || (x.den === b.den && x.id < b.id) ? x : b), null);
      let run = () => this.happen(this.armies.get(who)!, this.events.get(who)!, when);
      const sooner = (t: number | null | undefined, f: () => void) => { if (t !== null && t !== undefined && t < when) { when = t; run = f; } };
      sooner(s?.den, () => this.scouted(s!, when));
      const late = this.duels.reduce<Duel | null>((b, x) => (x.xong === null && x.han < (b?.han ?? Infinity) ? x : b), null);
      sooner(late?.han, () => { advanceDuel(late!, when); this.judged(late!); });
      sooner(this.beat, () => this.fight(when));
      sooner(nextGuildEvent(this.guilds), () => this.guildEvents(advanceGuilds(this.guilds, when)));
      sooner(nextRallyEvent(this.rallies), () => this.rallyEvents(advanceRallies(this.rallies, this.guilds, when)));
      sooner(nextNightEvent(this.night), () => this.nightEvents(advanceNight(this.night, this.guilds, when), when));
      if (when > now) break;
      run();
    }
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
    if (a.muc === null) { this.halt(a, t); this.pickBook(a, t); return; }
    if (a.lay) return this.reachBook(a, a.muc - BASE_ID, t);
    const muc = a.muc, foe = kindOf(muc) === "quan" ? this.armies.get(muc) : undefined;
    // Quân đuổi tới nơi mà mục tiêu đã đi khỏi chỗ hẹn thì đuổi tiếp
    if (foe && dist(this.at(a, t), this.at(foe, t)) > CONFIG.combat.reach + 0.6) {
      const path = this.approach(this.at(a, t), a.speed, SECTS[this.players.get(a.owner)!.sect].crossesMountains, muc, t);
      if (path && pathLength(path) > 0.1) return this.go(a, path, muc, t);
      if (dist(this.at(a, t), this.at(foe, t)) > CONFIG.combat.reach + 2) return this.goHome(a, t);
    }
    this.engage(a, muc, t);
  }
}

/** Trận của Đạo Kinh Đêm: ai mất sức cũng chỉ bị thương nhẹ, hết trận thì đủ quân như cũ. */
function onlyLight(quan: Troops, f: Fighter): Casualties {
  const c = casualties(quan, f);
  return { con: structuredCloneTroops(quan), nang: noTroops(), chet: noTroops(), nhe: c.nhe + countTroops(c.nang) + countTroops(c.chet) };
}

const structuredCloneTroops = (q: Troops): Troops => ({ quyen: [...q.quyen], khinh: [...q.khinh], am: [...q.am] });
/** Báo cáo chụp lại lúc viết, không để trận sau sửa vào báo cáo trước. */
const structuredCloneReport = (r: Report): Report => JSON.parse(JSON.stringify(r)) as Report;
