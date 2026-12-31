import { advanceArena, arenaJoin, arenaLeave, arenaOrder, createArena, drainArena, nextArenaEvent, openArena, type ArenaError, type ArenaOrder, type ArenaState } from "./arena";
import { addBots, botPlay, isBot, nextBotTurn } from "./bots";
import { campCount, campTroops, placeCamp } from "./camps";
import { dropGuildChat, newChat, say, type ChatChannel, type ChatError, type ChatLine, type ChatState } from "./chat";
import { addMods, addTroops, casualties, counter, countTroops, defeated, makeFighter, NO_MODS, noTroops, share, tick, troopsOf, type Casualties, type Fighter, type Ground, type Mods, type Part, type Tiers, type Troops } from "./combat";
import { CONFIG, marchSpeed, SECTS, TROOPS, type SectId, type TroopId } from "./config";
import { advanceDuel, duelMods, duelNote, duelPower, duelResult, pickStances, startDuel, type Duel, type DuelError } from "./duel";
import { addWounded, advanceEconomy, armyCapacity, armySlots, claimQuest, grant, isBigQuest, loseTroops, newEconomy, nextEconomyEvent, noteQuest, plannedLevel, plunder, resourcesAt, returnTroops, setBuildSpeed, setHealSpeed, setYield, speedUp, storage, takeTroops, type EconomyError, type QuestEvent } from "./economy";
import { banditReward, type BuildingId } from "./economy-config";
import { advanceGuilds, askHelp, clearGuildWork, dropHelp, giveHelp, guildSeen, helpAll, invitePlayer, leaderOf, newGuilds, nextGuildEvent, sameGuild, type Guild, type GuildError, type GuildEvent, type GuildState } from "./guild";
import { SITE } from "./guild-config";
import { heroSpells, type HeroId, type OwnedHero } from "./heroes";
import { DAY_MS, inWarHours, vnDay } from "./hours";
import { MAP, cellAt } from "./map";
import { addFragments, dropFragments, endMartialSeason, equipMartial, learnMartial, newMartialState, unequipMartial, type Fragments, type FragmentSource, type MartialError } from "./martial";
import { autoMuster, autoTroop, leadPower, type Muster } from "./muster";
import { advanceNight, bookOf, isNightTarget, newNight, nextNightEvent, nightArrive, nightBeaten, nightGentle, nightHome, nightLeave, nightPickup, type NightError, type NightEvent, type NightState } from "./night";
import { advanceRallies, cancelRally, joinRally, leaveRally, newRallies, nextRallyEvent, rallyWith, startRally, type Rally, type RallyError, type RallyEvent, type RallyState } from "./rally";
import { attackProblem, captured, collect, guardsAt, guardsLeft, holdHours, guildMods, guildYield, newSites, nextHoldCount, PEAK, passSpeed, releaseSites, setSiteRate, siteGuardMods, siteInfo, sitesOf, type SiteError, type SitesState } from "./sites";
import { addMeridian, meridianEffect, meridianPoints, newMeridians, resetMeridians, type MeridianError } from "./meridians";
import { arrivalTime, contactTime, pathLength, positionAt, restOfPath, travelTime } from "./march";
import { findPath, nearestWalkable, shorten, type Point } from "./path";
import { createRng, hash2 } from "./rng";
import { SCROLL, SCROLL_BOOKS, advanceScroll, carriesScroll, holdsScroll, newScroll, nextScrollEvent, scrollArrive, scrollBeaten, scrollExposed, scrollHome, scrollLeave, scrollMods, scrollSacked, scrollSwitch, scrollView, type ScrollEvent, type ScrollState, type ScrollUnit } from "./scroll";
import {
  advanceSeason, catchUp, changeSide, chooseRule, chooseSide, createSeason, drainSeason, endSeason, holdPeak, medianLevel, nextSeasonEvent, seasonEvent, seasonGuildEvent, seasonJoin,
  seasonMidnight, seasonPhase, seasonRules, sideHeal, sideMods, softened, wear, type SeasonError, type SeasonEvent, type SeasonNews, type SeasonPhase, type SeasonState,
} from "./season";
import { ARENA, ARENA_SIDES, NORMAL_RULES, SEASON, SEASON_RULES, SEASON_TITLES, SIDES, type CostumeId, type GuildDeedId, type SeasonRuleId, type SeasonRuleValues, type SideId, type TitleId } from "./season-config";
import { pickBase } from "./spawn";
import { BASE_ID, CAMP_ID, MAX_SLOTS, POST_ID, kindOf, type Army, type ArmyPart, type Camp, type Enemy, type Ledger, type Loot, type Next, type Player, type Report, type ReportKind, type Scout, type Stand, type Trap } from "./state";

/** Vùng nhìn, tính bằng mảnh 32 ô: từ mảnh (x0, z0) tới trước mảnh (x1, z1). */
export type Area = [x0: number, z0: number, x1: number, z1: number];
export const CHUNK = 32;

export type RealmError =
  | "ten_khong_hop_le" | "trung_ten" | "het_cho"
  | "khong_toi_duoc" | "da_o_do" | "khong_co_quan" | "dang_bai_tran" | "het_dao_quan" | "so_quan_sai" | "khong_du_quan" | "hiep_khach_ban" | "dang_bi_cong"
  | "muc_tieu_mat" | "quan_minh" | "dang_bao_ho" | "vua_thoat" | "ngoai_gio" | "khong_duoi_kip"
  | "phai_khong_co_bay" | "het_bay" | "bay_dang_nap" | "bay_qua_xa" | "bay_qua_gan"
  | "het_tham_tu"
  | "tuan_dau" | "vung_dong" | "danh_son_chua_mo"
  | "hoi_quan_dang_danh" | "hiep_khach_di_vang" | "cung_bang" | "dang_giu_noi" | "dang_giu_tran" | "du_quan_giu" | "dao_quan_ban" | "khong_co_nguoi_nay" | "la_may"
  | GuildError | SiteError | NightError | RallyError | ChatError;

/** Nơi tới: một điểm trên bản đồ, hoặc một mục tiêu để đánh. lay = tới tổng đàn đó lấy tàn quyển, không đánh */
export type Destination = Point | { muc: number; lay?: boolean };

const PLAYER_ROWS = 16, ARMY_ROWS = 4, REPORT_ROWS = 8;
const ARMY_ROW = PLAYER_ROWS, REPORT_ROW = ARMY_ROW + ARMY_ROWS, CAMP_ROW = REPORT_ROW + REPORT_ROWS, WORLD_ROW = CAMP_ROW + 1;
/** Dòng 30 là của máy chủ (muối băm mã, hạn mức ghi). Realm không đụng tới. */
export const META_ROW = WORLD_ROW + 1;
const SEASON_ROW = META_ROW + 1, ARENA_ROW = SEASON_ROW + 1, GUILD_ROW = ARENA_ROW + 1, CHAT_ROW = GUILD_ROW + 1, SITE_ROW = CHAT_ROW + 1, NIGHT_ROW = SITE_ROW + 1, SCROLL_ROW = NIGHT_ROW + 1;
/** Số dòng lưu trữ: 0-15 người chơi, 16-19 hành quân, 20-27 báo cáo, 28 trại, 29 việc chung, 30 máy chủ, 31 mùa giải, 32 chiến trường, 33 bang và hội quân, 34 chat, 35 danh sơn, 36 Đạo Kinh Đêm, 37 bí kíp */
export const REALM_ROWS = SCROLL_ROW + 1;
/** Mỗi người nhớ chừng này phiên gần nhất */
const KEEP_SESSIONS = 4;
/** Mục tiêu cứ đổi hướng liên tục thì những kẻ đuổi chỉ tính lại đường chừng này một lần. Càng đông kẻ đuổi thì càng thưa */
const RECHASE_MS = 3000, RECHASE_EACH_MS = 100;

export interface RealmOptions {
  /**
   * Có mùa giải. Bỏ trống thì thế giới không có mùa: không khóa theo tuần và không bao giờ làm lại từ đầu.
   * tocDo: tua nhanh gấp mấy lần. tuan: mùa nào cũng bắt đầu từ tuần này, 3 là mở hết mọi thứ ngay.
   */
  mua?: { tocDo?: number; tuan?: number };
}
/** Khi không có mùa thì mọi thứ đều mở. */
const ALL_OPEN: SeasonPhase["co"] = { danhTongDan: true, vungTrong: true, biKip: true, danhSon: true, chinhTa: true, luanKiem: false };

interface PlayerRow { nguoi: Player[] }
interface ArmyRow { quan: Army[]; lenh: [player: number, session: string, n: number][] }
interface ReportRow { bao: [player: number, Report[]][] }
interface GuildRow { bang: GuildState; hoi: RallyState }
interface WorldRow { hat: number; stt: number; tran: number | null; dung: Stand[]; bay: Trap[]; tham: Scout[]; bi: number; luan: Duel[] }

/** Ký tự không hiện ra màn hình: dấu nối ẩn, dấu chọn kiểu chữ, ô trống Hangul. Để lọt thì hai tên khác nhau mà nhìn y hệt */
export const HIDDEN = /\p{Default_Ignorable_Code_Point}/u;

/**
 * Tên gồm chữ, số và dấu cách, 2-16 ký tự. Trả về tên đã chuẩn hóa, hoặc null.
 * NFKC đưa chữ rộng, chữ kiểu cách về chữ thường và gộp dấu tiếng Việt y như NFC. Dấu lạ chồng quá hai tầng thì không nhận.
 */
export function cleanName(raw: string): string | null {
  const s = raw.normalize("NFKC").trim().replace(/\s+/g, " ");
  const len = [...s].length;
  return !HIDDEN.test(raw) && len >= 2 && len <= 16 && /^[\p{L}\p{M}\p{N} ]+$/u.test(s) && /\p{L}/u.test(s) && !/^\p{M}|\p{M}{3}/u.test(s) ? s : null;
}

/** Hai tên trùng nhau khi giống nhau sau bước này. */
export const nameKey = (name: string): string => name.normalize("NFKC").toLocaleLowerCase("vi");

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

/** Dấu của một đạo quân, để biết ai đã có thể thấy nó: đường đi, những người luôn thấy, và có mang bí kíp (ai cũng thấy) không. */
export interface Trace { path: Point[]; ai: number[]; sach: boolean }

/** Những gì thay đổi từ lần báo tin trước. Máy chủ đọc rồi gọi clear(). */
export class News {
  readonly quan = new Set<number>();
  /** Mọi dấu của mỗi đạo quân từ lần gửi trước tới giờ. Nhớ theo đạo quân chứ không nhớ theo người xem */
  readonly dau = new Map<number, Trace[]>();
  /** Tổng đàn vừa dời, và chỗ cũ */
  readonly doi: [player: number, cu: Point][] = [];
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
  /** Tình hình bí kíp vừa đổi, và những chuyện vừa xảy ra với nó */
  sach = false;
  readonly suSach: ScrollEvent[] = [];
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
  /** Người có phần mùa giải vừa đổi, và mùa giải đổi cho cả thế giới (sang tuần, truy nã, Minh Chủ) */
  readonly mua = new Set<number>();
  muaChung = false;
  /** Người có phần chiến trường vừa đổi, trận vừa mở hay vừa xong, và trận vừa qua một nhịp */
  readonly san = new Set<number>();
  sanChung = false;
  sanNhip = false;
  /** Lời báo hiện ngay trên màn hình. null = cho mọi người */
  readonly loa: [player: number | null, chu: string][] = [];
  /** Thế giới vừa làm lại từ đầu: gửi lại toàn bộ */
  lai = false;
  private get seasonal(): boolean {
    return !!this.mua.size || this.muaChung || !!this.san.size || this.sanChung || this.sanNhip || !!this.loa.length || this.lai;
  }
  get empty(): boolean {
    return !this.seasonal && !this.nhip && !this.dem && !this.sach && !this.baoCao.length && !this.tin.length && [this.quan, this.nha, this.trai, this.toi, this.bay, this.bang, this.dsBang, this.doiBang, this.diem, this.luan].every((s) => !s.size);
  }
  clear(): void {
    for (const id of this.quan) {
      const last = this.dau.get(id)?.at(-1);
      if (last?.path.length) this.dau.set(id, [last]); else this.dau.delete(id); // đường rỗng: đạo quân không còn
    }
    for (const s of [this.quan, this.nha, this.trai, this.toi, this.chieu, this.bay, this.bang, this.dsBang, this.doiBang, this.diem, this.luan, this.mua, this.san]) s.clear();
    this.baoCao.length = this.tin.length = this.loa.length = this.doi.length = this.suSach.length = 0;
    this.nhip = this.dem = this.sach = this.muaChung = this.sanChung = this.sanNhip = this.lai = false;
  }
}

type EventKind = "toi" | "bay" | "cham";
interface Event { t: number; kind: EventKind; trap?: number }
/** Một việc sắp tới giờ. drop = lỡ có lỗi thì bỏ hẳn việc này thế nào, để không gặp lại nó nữa */
interface Due { what: string; t: number; run: () => void; drop?: () => void }

declare const console: { error(...what: unknown[]): void };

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
  /** Môn phái máy có vào bang được không. Chỉ bật ở bản chơi thử */
  botGuilds = false;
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
  /** Lệnh cuối của vài phiên gần nhất, phiên mới nhất nằm cuối: mở hai máy thì máy nào gửi lại cũng không bị làm hai lần */
  private readonly lastCommand = new Map<number, [session: string, n: number][]>();
  /** Việc sắp xảy ra với từng đạo quân đang đi. Suy ra được từ trạng thái nên không lưu */
  private readonly events = new Map<number, Event>();
  /** Lượt kế tiếp của từng bot. Suy ra được từ botAt nên không lưu */
  private readonly turns = new Map<number, number>();
  /** Đang tới lượt một bot: lệnh của nó không được gọi tới lượt bot khác */
  private botBusy = false;
  /** Đang tính lại đường đuổi, để hai quân đuổi nhau không gọi qua gọi lại mãi */
  private chasing = false;
  /** Loại việc từng bị lỗi, và giờ của lần lỗi gần nhất. Không lưu: khởi động lại thì thử lại một lần */
  private readonly broken = new Map<string, number>();
  /** Những việc gần đây bị bỏ qua vì lỗi, để trang quản trị báo ra. Không lưu */
  faults: string[] = [];
  /** Những dòng đã đọc từ ổ đĩa. Bản lưu cũ thiếu dòng nào thì phần đó bắt đầu mới */
  private readonly had = new Set<number>();
  /** null = thế giới này không có mùa */
  season: SeasonState | null = null;
  arena: ArenaState = createArena(0, 0);
  /** Ai đang nâng Tổng Đàn, và giờ của việc nhà kế tiếp của họ: lên cấp thì có điểm mùa. Suy ra được nên không lưu */
  private readonly halls = new Map<number, number>();
  /** Đã tính tới giờ này */
  luc = 0;

  constructor(private readonly o: RealmOptions = {}) {}

  // ---------------------------------------------------------------- Lưu trữ

  load(row: number, json: string): void {
    this.had.add(row);
    if (row < ARMY_ROW) for (const p of (JSON.parse(json) as PlayerRow).nguoi) this.index(p);
    else if (row < REPORT_ROW) {
      const r = JSON.parse(json) as ArmyRow;
      for (const a of r.quan) this.armies.set(a.id, a);
      for (const [id, session, n] of r.lenh) this.lastCommand.set(id, [...(this.lastCommand.get(id) ?? []), [session, n]]);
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
    else if (row === SEASON_ROW) this.season = (JSON.parse(json) as { mua: SeasonState | null }).mua;
    else if (row === ARENA_ROW) this.arena = (JSON.parse(json) as { san: ArenaState }).san;
    else if (row === SCROLL_ROW) this.scroll = JSON.parse(json) as ScrollState;
  }

  row(row: number): string {
    if (row < ARMY_ROW) return JSON.stringify({ nguoi: [...this.players.values()].filter((p) => p.id % PLAYER_ROWS === row) } satisfies PlayerRow);
    if (row < REPORT_ROW) {
      const mine = (id: number) => ARMY_ROW + (id % ARMY_ROWS) === row;
      return JSON.stringify({
        quan: [...this.armies.values()].filter((a) => mine(a.owner)).sort((a, b) => a.id - b.id),
        lenh: [...this.lastCommand].filter(([id]) => mine(id)).flatMap(([id, list]) => list.map(([s, n]): [number, string, number] => [id, s, n])),
      } satisfies ArmyRow);
    }
    if (row < CAMP_ROW) return JSON.stringify({ bao: [...this.reports].filter(([id]) => REPORT_ROW + (id % REPORT_ROWS) === row) } satisfies ReportRow);
    if (row === CAMP_ROW) return JSON.stringify({ trai: [...this.camps.values()] });
    if (row === META_ROW) return "{}"; // dòng này của máy chủ
    if (row === SEASON_ROW) return JSON.stringify({ mua: this.season });
    if (row === ARENA_ROW) return JSON.stringify({ san: this.arena });
    if (row === GUILD_ROW) return JSON.stringify({ bang: this.guilds, hoi: this.rallies } satisfies GuildRow);
    if (row > GUILD_ROW) return JSON.stringify(row === CHAT_ROW ? this.chat : row === SITE_ROW ? this.sites : row === NIGHT_ROW ? this.night : this.scroll);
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
      this.pitchCamps(now);
      this.dirty.add(WORLD_ROW);
    }
    if (!this.had.has(SITE_ROW)) { this.sites = newSites(now); this.dirty.add(SITE_ROW); }
    if (!this.had.has(NIGHT_ROW)) { this.night = newNight(now, this.secret); this.dirty.add(NIGHT_ROW); }
    // Bản lưu cũ bốc thăm bằng hạt giống mà ai cũng dò ra được từ chỗ mọc trại
    if (this.night.seed !== this.secret) { this.night.seed = this.secret; this.dirty.add(NIGHT_ROW); }
    if (this.arena.hat && this.arena.hat !== this.secret) { this.arena.hat = this.secret; this.dirty.add(ARENA_ROW); }
    for (const a of this.armies.values()) { this.schedule(a); this.trace(a); }
    this.startSeason(now);
    if (!this.had.has(SCROLL_ROW)) { this.scroll = this.freshScroll(now); this.dirty.add(SCROLL_ROW); this.clearCampsNear(this.scroll.place, now); }
    if (this.scroll.goal !== this.scrollGoal) { this.scroll.goal = this.scrollGoal; this.dirty.add(SCROLL_ROW); } // bản lưu hồi chưa có bang
    this.scrollSeason();
    if (this.scrollNow && this.scroll.phase === "cho") this.scroll.when = Math.min(this.scroll.when, now + 5000);
    this.botAt ||= now;
    for (const id of this.turns.keys()) this.turns.set(id, nextBotTurn(id, this.botAt));
    if (this.botsOn) addBots(this, now, this.seed);
  }

  private index(p: Player): void {
    // Bản lưu cũ chưa có võ học
    p.vo ??= newMartialState();
    p.mach ??= newMeridians();
    p.eco.tocChua ??= 1;
    this.players.set(p.id, p);
    this.byKey.set(p.key, p);
    if (isBot(p)) this.turns.set(p.id, nextBotTurn(p.id, this.botAt));
    this.names.add(nameKey(p.name));
  }

  private touchPlayer(p: Player): void {
    this.watchHall(p);
    this.dirty.add(p.id % PLAYER_ROWS);
    this.news.toi.add(p.id);
  }

  /** Báo rằng đạo quân vừa đổi: ghi lại, báo tin, tính lại việc sắp tới. */
  private touch(a: Army): void {
    this.armies.set(a.id, a);
    this.trace(a);
    this.news.quan.add(a.id);
    this.dirty.add(ARMY_ROW + (a.owner % ARMY_ROWS));
    this.schedule(a);
  }

  /** Ghi lại dấu mới nhất của đạo quân. gone = không còn đạo quân này nữa. */
  private trace(a: Army, gone = false): void {
    const now: Trace = gone ? { path: [], ai: [], sach: false } : { path: a.path, ai: [...a.phan.map((x) => x.owner), ...this.ownersOf(a.muc)], sach: carriesScroll(this.scroll, a.id) };
    this.news.dau.set(a.id, [...(this.news.dau.get(a.id) ?? []), now]);
  }

  /** Mục tiêu này là của những ai: chủ tổng đàn, mọi người góp quân, hoặc cả bang đang giữ nơi đó. */
  private ownersOf(muc: number | null): number[] {
    if (muc === null) return [];
    switch (kindOf(muc)) {
      case "nha": return [muc - BASE_ID];
      case "quan": return this.armies.get(muc)?.phan.map((x) => x.owner) ?? [];
      case "diem": return this.guilds.guilds[this.sites[muc - POST_ID]?.guild ?? 0]?.members.map((m) => m.id) ?? [];
      case "trai": return [];
    }
  }

  private remove(a: Army, t: number): void {
    this.armies.delete(a.id);
    this.trace(a, true);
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
    if (this.names.has(nameKey(name))) return "trung_ten";
    const base = this.players.size < CONFIG.world.maxPlayers ? pickBase(this.bases(), seed) : null;
    if (!base) return "het_cho";
    const p: Player = { id: Math.max(0, ...this.players.keys()) + 1, name, sect, base, key, created: now, eco: this.newEco(sect, now, seed), bao: 0, moi: now + this.shelter, trai: [0, 0], thay: [], vo: newMartialState(), mach: newMeridians() };
    this.index(p);
    if (this.season) this.guildSeason(p.id, null, now);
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
    const last = this.lastCommand.get(player)?.find(([s]) => s === session);
    return !!last && n <= last[1];
  }

  markDone(player: number, session: string, n: number): void {
    const others = (this.lastCommand.get(player) ?? []).filter(([s]) => s !== session);
    this.lastCommand.set(player, [...others.slice(1 - KEEP_SESSIONS), [session, n]]);
    this.dirty.add(ARMY_ROW + (player % ARMY_ROWS));
  }

  /** Kinh tế của một người, đã tính tới giờ này. */
  eco(p: Player, now: number): Player["eco"] {
    const before = p.eco.cap.tong_dan;
    advanceEconomy(p.eco, now);
    if (p.eco.cap.tong_dan > before && this.season) {
      this.touchPlayer(p);
      this.deed({ loai: "phat_trien", nguoi: p.id, so: p.eco.cap.tong_dan }, now);
    }
    return p.eco;
  }

  /** Lệnh kinh tế: chạy trên kinh tế của người này rồi báo có thay đổi. */
  manage(owner: number, now: number, f: (e: Player["eco"]) => EconomyError | null): EconomyError | null {
    this.advance(now);
    const p = this.players.get(owner)!, { tocXay } = p.eco;
    this.hurry(p, now);
    const error = f(this.eco(p, now));
    // Lệnh bị từ chối thì không có gì mới để ghi. Phần tính tới giờ này thì lúc nào tính lại cũng ra y như vậy
    if (!error || p.eco.tocXay !== tocXay) this.touchPlayer(p);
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
    if (cur && cur.phan.length > 1 && !isPoint(to) && cur.muc === to.muc) return null; // hội quân đang tới đúng nơi đó rồi
    if (isPoint(to) && dist(p.base, to) < CONFIG.base.radius) return this.recall(owner, slot, now);
    if (!isPoint(to)) {
      const e = lay ? this.bookProblem(owner, to.muc) : this.denied(owner, to.muc, now, true);
      if (e) return e;
      if (cur && this.guarding(cur) && cur.muc === to.muc) return "da_o_do";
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
      if (this.closed(path)) return "vung_dong";
    } else {
      path = this.approach(at, cur ? this.speedOf(cur, now) : marchSpeed(he) * this.rules.hanhQuan, straight, to.muc, now);
      if (!path) return kindOf(to.muc) === "quan" ? "khong_duoi_kip" : "khong_toi_duoc";
      if (this.closed(path)) return "vung_dong";
      this.breakPeace(p, to.muc, now);
    }
    let a: Army;
    if (cur) {
      if (cur.f) this.escape(cur, now);
      // Quân góp chỉ theo tới mục tiêu đã rủ. Chủ xướng đi nơi khác thì phần của người khác tự về nhà
      for (const b of this.split(cur, now)) this.goHome(b, now);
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
    if (!a) return this.withdraw(owner, slot, now);
    if (this.pinned(a)) return "dang_giu_tran";
    if (a.state === "ve") return null;
    if (a.f) this.escape(a, now);
    this.goHome(a, now);
    return null;
  }

  /** Rút phần mình góp trong hội quân của người khác. Đang đánh thì phải đợi xong trận. */
  private withdraw(owner: number, slot: number, now: number): RealmError | null {
    const mine = (x: ArmyPart) => x.owner === owner && x.slot === slot, a = [...this.armies.values()].find((b) => b.phan.some(mine));
    if (!a) return "khong_co_quan";
    if (a.f) return "hoi_quan_dang_danh";
    this.pullOut(a, mine, now);
    return null;
  }

  /** Tách vài phần ra khỏi hội quân cho về nhà, phần còn lại đi tiếp. */
  private pullOut(a: Army, which: (x: ArmyPart) => boolean, t: number): void {
    const gone = this.split(a, t, which);
    if (!gone.length) return;
    a.path = restOfPath(a, t);
    a.t0 = t;
    a.speed = this.speedOf(a, t);
    this.touch(a);
    this.rechase(a.id, t);
    for (const b of gone) this.goHome(b, t);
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
    const part: ArmyPart = { owner: p.id, sect: p.sect, slot, he: m.he, quan: [...m.quan], tuong: [...m.tuong], mods: this.modsOf(p, heroes, now), tauHoa: leadPower(p, ...heroes).tauHoa };
    if (takeTroops(e, troopsOf(m.he, m.quan))) return "khong_du_quan";
    this.touchPlayer(p);
    return { id: p.id * MAX_SLOTS + slot, owner: p.id, slot, state: "dung", path: [p.base], t0: now, speed: 0, phan: [part], muc: null, f: null, so: null, tiep: null, cham: 0, mien: 0, thua: false };
  }

  /** Gộp mọi phần cộng thêm của một đạo quân lúc xuất phát. */
  private modsOf(p: Player, heroes: [OwnedHero | null, OwnedHero | null], now: number): Mods {
    return this.withSide(p.id, [scrollMods(this.scroll, this.scrollSide(p.id), -p.id), guildMods(this.sites, this.guildId(p.id))].reduce((m, x) => addMods(m, x), leadPower(p, ...heroes).mods), now);
  }

  // ---------------------------------------------------------------- Di chuyển

  private speedOf(a: Army, t: number): number {
    const toc = Math.min(...a.phan.map((p) => TROOPS[p.he].speed * (1 + p.mods.toc)));
    return CONFIG.march.speed * this.rules.hanhQuan * toc * (1 + (a.nhanh ?? 0)) * (a.cham > t ? 1 - CONFIG.trap.slow : 1) * (carriesScroll(this.scroll, a.id) ? 1 - SCROLL.slow : 1);
  }

  /** Côn Lôn vượt được núi, trừ khi đang mang bí kíp. */
  private straight(a: Army): boolean {
    return SECTS[this.players.get(a.owner)!.sect].crossesMountains && !carriesScroll(this.scroll, a.id);
  }

  private go(a: Army, path: Point[], muc: number | null, t: number, state: "di" | "ve" = "di"): void {
    a.state = state;
    a.path = path;
    a.t0 = t;
    a.nhanh = passSpeed(this.sites, this.guildId(a.owner), path);
    a.speed = this.speedOf(a, t);
    a.muc = muc;
    this.stopGrab(a.id);
    this.touch(a);
    this.rechase(a.id, t);
  }

  /** muc: đứng lại để giữ nơi này */
  private halt(a: Army, t: number, muc: number | null = null): void {
    a.path = [this.at(a, t)];
    a.t0 = t;
    a.state = "dung";
    a.muc = muc;
    this.touch(a);
    this.rechase(a.id, t);
    this.grab(a, t);
  }

  private goHome(a: Army, t: number): void {
    this.leaveBook(a);
    a.lay = false;
    for (const b of this.split(a, t)) this.goHome(b, t);
    const p = this.players.get(a.owner)!;
    const path = findPath(this.at(a, t), p.base, this.straight(a)) ?? [this.at(a, t), p.base];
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
    this.scrollDid(t, (s) => scrollHome(s, a.id, t));
    // Trả quân xong phải xóa đạo quân ngay. Chen việc khác vào giữa mà việc đó bị lỗi thì quân thành có ở cả hai nơi
    for (const part of a.phan) {
      const p = this.players.get(part.owner)!;
      this.touchPlayer(p);
      returnTroops(this.eco(p, t), troopsOf(part.he, part.quan));
    }
    this.remove(a, t);
  }

  /** Hội quân đánh xong thì tách ra, mỗi người lại có đạo quân riêng. Trả về các đạo vừa tách. Phần của người dẫn quân luôn ở lại. */
  private split(a: Army, t: number, which: (x: ArmyPart) => boolean = () => true): Army[] {
    const out = a.phan.slice(1).filter(which);
    a.phan = a.phan.filter((x) => !out.includes(x));
    return out.map((part) => {
      const b: Army = { ...a, id: part.owner * MAX_SLOTS + part.slot, owner: part.owner, slot: part.slot, phan: [part], path: [this.at(a, t)], t0: t, state: "dung", muc: null, f: null, so: null, tiep: null, lay: false };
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
    // Đi thẳng còn không kịp thì khỏi tìm đường. 0.6 là phần nhích ra khi điểm đến nằm sát mép núi
    const hopeless = (p: Point, when: number) => dist(from, p) - reach - 0.6 > (speed * (when - t)) / 1000;
    if (target.state === "dung" || target.state === "danh") return to(this.at(target, t));
    const end = arrivalTime(target);
    const meet = (when: number) => { const p = this.at(target, when), path = hopeless(p, when) ? null : to(p); return path && t + travelTime(path, speed) <= when ? path : null; };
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
    const bad = a.lay ? this.bookProblem(a.owner, muc) : this.denied(a.owner, muc, t, true), path = bad ? null : this.approach(this.at(a, t), this.speedOf(a, t), this.straight(a), muc, t);
    if (path) this.go(a, path, muc, t); else this.goHome(a, t);
  }

  /** Mục tiêu đổi hướng thì những ai đang đuổi phải tính lại đường. Vừa tính xong mà nó lại đổi nữa thì đợi vài giây rồi tính một lần. */
  private rechase(id: number, t: number): void {
    if (this.chasing) return;
    const foes = [...this.armies.values()].filter((a) => a.muc === id && a.state === "di" && a.id !== id), b = this.armies.get(id);
    if (!foes.length) return;
    if (b) {
      const wait = !!b.ne && t < b.ne.luc;
      b.ne = wait ? { luc: b.ne!.luc, cho: true } : { luc: t + Math.max(RECHASE_MS, foes.length * RECHASE_EACH_MS), cho: false };
      this.dirty.add(ARMY_ROW + (b.owner % ARMY_ROWS));
      if (wait) return;
    }
    this.chasing = true;
    try {
      for (const a of foes) if (a.muc === id && a.state === "di") this.pursue(a, id, t);
    } finally {
      this.chasing = false;
    }
  }

  /** Tới giờ tính bù lần đổi hướng đã hoãn. */
  private rechaseLate(b: Army): void {
    const { luc } = b.ne!;
    delete b.ne;
    this.dirty.add(ARMY_ROW + (b.owner % ARMY_ROWS));
    this.rechase(b.id, luc);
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
        return !ahead && a.thoat?.some(([id, den]) => id === owner && den > now) ? "vua_thoat" : null;
      }
      case "nha": {
        const p = this.players.get(muc - BASE_ID);
        if (!p) return "muc_tieu_mat";
        if (p.id === owner) return "quan_minh";
        if (sameGuild(this.guilds, owner, p.id)) return "cung_bang";
        if (scrollExposed(this.scroll, p.id, now)) return null; // đang giữ bí kíp trong khung giờ thì không gì che được
        if (!this.open(now).danhTongDan) return "tuan_dau";
        if (p.moi > now || p.bao > now) return "dang_bao_ho";
        return inWarHours(now) ? null : "ngoai_gio";
      }
      case "diem": {
        // Nơi bang mình giữ thì tới để giữ thêm, lúc nào cũng được
        if (this.holds(owner, muc)) return this.guardsOf(muc).length < SITE.maxGuards ? null : "du_quan_giu";
        return this.open(now).danhSon ? attackProblem(this.sites, muc - POST_ID, this.guildId(owner), now) : "danh_son_chua_mo";
      }
    }
  }

  /** Tự đi đánh người khác, hay tới tranh giữ danh sơn, cửa ải thì hết được bảo hộ. Chỉ dẹp trại là không sao. */
  private breakPeace(p: Player, muc: number, t: number): void {
    if (kindOf(muc) !== "trai") this.endPeace(p, t);
  }

  private endPeace(p: Player, t: number): void {
    if (!p.moi && !p.bao) return;
    p.moi = p.bao = 0;
    this.touchPlayer(p);
    for (const a of this.armies.values()) if (a.phan.some((x) => x.owner === p.id)) this.replan(a, t); // từ giờ dính bẫy được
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
      // Mã đạo quân suy ra được chủ, nên quân đã về nhà vẫn biết tên
      case "quan": { const p = this.players.get(Math.floor(id / MAX_SLOTS)); return { id, ten: p?.name ?? "Quân lạ", phai: p?.sect ?? null }; }
      case "nha": { const p = this.players.get(id - BASE_ID); return { id, ten: p?.name ?? "Tổng đàn lạ", phai: p?.sect ?? null }; }
      case "trai": { const c = this.camps.get(id); return { id, ten: "Sơn tặc", phai: null, ...(c && { cap: c.cap }) }; }
      case "diem": {
        const g = this.guilds.guilds[this.sites[id - POST_ID]?.guild ?? 0];
        return { id, ten: `${siteInfo(id - POST_ID)?.name ?? "Nơi lạ"}${g ? ` của bang ${g.name}` : ""}`, phai: null };
      }
    }
  }

  /** Hai bên bắt đầu đánh, hoặc một bên nhảy thêm vào trận đang có. */
  private engage(a: Army, muc: number, t: number, late = false): void {
    const e = this.denied(a.owner, muc, t);
    if (e && !(late && e === "ngoai_gio")) return e === "vua_thoat" ? this.halt(a, t) : this.goHome(a, t);
    const kind = kindOf(muc);
    if (kind === "diem" && this.holds(a.owner, muc)) {
      // Nơi bang mình giữ đang bị đánh thì đánh vào kẻ đang đánh, xong rồi mới vào giữ
      const foe = this.stands.get(muc)?.muc ?? this.besiegers(muc)[0]?.id;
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
    return { quan, parts: [{ sect: p.sect, quan, mods: this.modsOf(p, free, t), chieu: heroSpells(...free), tauHoa: leadPower(p, ...free).tauHoa }] };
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
      const [first, ...rest] = a.phan.map(partOf).map((x) => (carriesScroll(this.scroll, a.id) ? { ...x, mods: { ...x.mods, cong: x.mods.cong + SCROLL.attack } } : x));
      a.f = makeFighter([{ ...first!, chieu: this.spellsOf(a) }, ...rest]);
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
      const a = this.armies.get(id);
      if (!a?.f || !a.so) continue; // đã rời trận
      a.f.cong *= 1 + duelMods(d, id).cong;
      a.so.luan = duelNote(d, id);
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
    for (const b of tick(fighters, pairs, (id) => hash2(id, t / 1000, this.secret))) if (b.skill) this.news.chieu.add(b.from);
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
    // Từ đây người này không còn đánh ai, để khỏi bị tính là đối thủ hay viện binh nữa
    if (kindOf(id) === "quan") this.armies.get(id)!.muc = null;
    for (const b of all) {
      if (b.muc !== id || b.id === id) continue;
      const other = all.find((c) => c.muc === b.id && c.id !== id && this.fighterOf(c.id));
      if (other) {
        this.sideOf(b.id).muc = other.id;
        this.meet(b.id, other.id);
        if (kindOf(b.id) === "quan") this.touch(this.armies.get(b.id)!);
      } else if (kindOf(b.id) === "quan") {
        const a = this.armies.get(b.id)!;
        if (this.takeOver(a, t)) continue;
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
    const weights = a.phan.map(menOf);
    for (const [i, part] of a.phan.entries()) {
      const lost = troopsOf(part.he, part.quan), c = book.nhe ? onlyLight(lost, f) : this.mercy(casualties(lost, f), part.owner, won === true, t), p = this.players.get(part.owner)!;
      const n0 = weights[i]!, con = countTroops(c.con);
      part.quan = c.con[part.he];
      const e = this.eco(p, t);
      addWounded(e, c.nang);
      const cut = (l: Loot | undefined): Loot | undefined => l && (a.phan.length === 1 ? l : (Object.fromEntries(Object.entries(l).map(([k, v]) => [k, share(v, book.chia ?? weights)[i]!])) as unknown as Loot));
      const thuong = cut(book.thuong);
      if (thuong) grant(e, { ...thuong, hiepKhach: part.tuong.filter((h) => h !== null) }, t);
      this.touchPlayer(p);
      const manh = book.manh?.find(([id]) => id === part.owner)?.[1];
      this.report(part.owner, { luc: t, loai: book.loai, o: a.path[0]!, thang: won, ta: { n0, con, nhe: c.nhe, nang: countTroops(c.nang), chet: countTroops(c.chet), giay: Math.round((t - book.tu) / 1000) }, doi: book.doi, ...(thuong && { thuong }), ...(book.luan && { luan: book.luan }), ...(manh && { manh }), ...(book.chu && { chu: book.chu }) });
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
    if (n === "ve" || (n && "nui" in n) || (n === null && a.lay && !this.grabbing(a))) return this.goHome(a, t);
    if (n === null) return this.halt(a, t);
    if ("muc" in n) { a.tiep = "ve"; return this.pursue(a, n.muc, t); }
    const path = findPath(this.at(a, t), n.dich, this.straight(a));
    if (path) this.go(a, path, null, t); else this.halt(a, t);
  }

  private routed(a: Army, t: number): void {
    this.dropBook(a, t);
    this.beaten(a, t);
    // Sách sang tay bên thắng trước, rồi bên thắng mới lên đường về
    this.scrollDid(t, (s) => scrollBeaten(s, a.id, this.strongest((b) => b.muc === a.id || a.muc === b.id), a.path[0]!, t));
    this.release(a.id, t, true);
    this.settle(a, t, false);
    a.thua = true;
    this.goHome(a, t);
  }

  /** Tự rút khỏi trận. Trong chốc lát những người vừa đánh nhau với mình chưa chặn lại được, để còn đường thoát. Người khác thì vẫn đánh được. */
  private escape(a: Army, t: number): void {
    const foes = new Set([...this.armies.values()].filter((b) => b.f && (b.muc === a.id || a.muc === b.id)).flatMap((b) => b.phan.map((x) => x.owner)));
    this.release(a.id, t, null);
    this.settle(a, t, null);
    a.mien = t + CONFIG.combat.escapeMs;
    a.thoat = [...(a.thoat ?? []).filter(([id, den]) => den > t && !foes.has(id)), ...[...foes].sort((x, y) => x - y).map((id): [number, number] => [id, a.mien])];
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
    const p = this.players.get(s.id - BASE_ID)!, c = this.mercy(casualties(s.quan, s.f), p.id, won, t);
    loseTroops(this.eco(p, t), c.nang, c.chet);
    this.touchPlayer(p);
    this.report(p.id, { luc: t, loai: "thu", o: p.base, thang: won, ta: { n0: countTroops(s.quan), con: countTroops(c.con), nhe: c.nhe, nang: countTroops(c.nang), chet: countTroops(c.chet), giay: Math.round((t - s.so.tu) / 1000) }, doi: s.so.doi, ...(s.so.mat && { mat: s.so.mat }), ...(s.so.chu && { chu: s.so.chu }) });
  }

  /** Trại, tổng đàn hay danh sơn bị hạ. */
  private fallen(s: Stand, t: number): void {
    const winners = [...this.armies.values()].filter((a) => a.f && a.muc === s.id).sort((a, b) => a.id - b.id);
    const kind = kindOf(s.id);
    if (kind === "trai") this.campLoot(this.camps.get(s.id)!, winners, t);
    let hurt = false;
    if (kind === "nha") {
      hurt = this.sack(s, winners, t);
      this.scrollDid(t, (x) => scrollSacked(x, s.id - BASE_ID, this.strongest((a) => a.muc === s.id), this.placeOf(s.id)!, t));
    }
    if (kind === "diem") {
      const aid = this.rescuers(s.id);
      if (!aid.length) this.seize(s, winners, t);
      // Viện binh của bang giữ núi còn đang đánh ở đây: hạ nốt họ thì núi mới đổi chủ
      else for (const a of winners) {
        a.tiep = { nui: s.id };
        a.muc = (aid.find((b) => b.muc === a.id) ?? aid[0]!).id;
        this.meet(a.id, a.muc);
        this.touch(a);
      }
    }
    this.release(s.id, t, true);
    this.closeStand(s, t, false);
    if (kind === "trai") this.moveCamp(s.id - CAMP_ID, this.camps.get(s.id)!.lan + 1, t + CONFIG.camp.respawnMs);
    if (hurt) this.relocate(this.players.get(s.id - BASE_ID)!, t);
  }

  /** Những người góp đủ quân trong các đạo này để được tính công. Mỗi người một lần, dù có mấy đạo. */
  private worthy(list: Army[]): number[] {
    const men = new Map<number, number>();
    for (const a of list) for (const x of a.phan) men.set(x.owner, (men.get(x.owner) ?? 0) + menOf(x));
    const all = [...men.values()].reduce((n, k) => n + k, 0);
    return [...men].filter(([, n]) => n >= all * CONFIG.combat.realShare).map(([id]) => id);
  }

  private campLoot(c: Camp, winners: Army[], t: number): void {
    const full = banditReward(c.cap), weights = winners.map((a) => a.f!.n), day = vnDay(t), owners = [...new Set(winners.flatMap((a) => a.phan.map((x) => x.owner)))], worthy = this.worthy(winners);
    // Một trại chỉ là một lượt của mỗi người, dù người đó góp mấy đạo
    for (const id of owners) {
      const p = this.players.get(id)!;
      p.trai = [day, (p.trai[0] === day ? p.trai[1] : 0) + 1];
      this.touchPlayer(p);
      if (!worthy.includes(id)) continue;
      this.quest(id, { loai: "dep_trai", cap: c.cap }, t);
      this.deed({ loai: "dep_trai", nguoi: id, so: c.cap }, t);
      const manh = p.trai[1] <= CONFIG.camp.fullPerDay ? this.fragments(id, "trai", c.cap) : null;
      if (manh) (winners.find((a) => a.phan.some((x) => x.owner === id))!.so!.manh ??= []).push([id, manh]);
    }
    winners.forEach((a, i) => {
      // Ai đã dẹp quá nhiều trại trong ngày thì chỉ phần của người đó bị giảm
      const men = a.phan.map(menOf), chia = a.phan.map((x, k) => men[k]! * (this.players.get(x.owner)!.trai[1] > CONFIG.camp.fullPerDay ? CONFIG.camp.afterThat : 1));
      const k = chia.reduce((n, x) => n + x, 0) / Math.max(1, men.reduce((n, x) => n + x, 0));
      a.so!.chia = chia;
      a.so!.thuong = Object.fromEntries(Object.entries(full).map(([key, v]) => [key, Math.round(share(v, weights)[i]! * k)])) as unknown as Loot;
      const tithe = collect(this.sites, this.guilds, [c.x, c.z], a.so!.thuong, t);
      if (tithe) this.guildNews(tithe.guild);
    });
  }

  /** Tổng số quân còn khỏe của một người, ở nhà lẫn ở ngoài. */
  private menAll(p: Player, t: number): number {
    return [...this.armies.values()].flatMap((a) => a.phan).filter((x) => x.owner === p.id).reduce((n, x) => n + menOf(x), countTroops(this.eco(p, t).quan));
  }

  /**
   * Phá được một tổng đàn. Trả về true nếu chủ nhà mất thật: có đủ quân giữ mà thua, hoặc đã mất nhiều tài nguyên trong ngày.
   * Chưa mất thật thì không tính là cướp, không dời nhà, không có khiên, để không ai nhờ người quen vào nhà trống lấy khiên.
   */
  private sack(s: Stand, winners: Army[], t: number): boolean {
    const p = this.players.get(s.id - BASE_ID)!, e = this.eco(p, t), day = vnDay(t), manned = s.f.n0 >= Math.max(CONFIG.combat.realMen, this.menAll(p, t) * CONFIG.siege.realGuard), book = holdsScroll(this.scroll, p.id);
    const note = (chu: string) => { for (const so of [s.so, ...winners.map((a) => a.so!)]) so.chu = chu; };
    if (!book && winners.flatMap((a) => a.phan).reduce((n, x) => n + menOf(x), 0) < CONFIG.combat.realMen) {
      note("Quân tới quá ít nên không lấy được gì.");
      return false;
    }
    const loot: Loot = plunder(e, t, CONFIG.siege.plunder * this.rules.cuop), room = storage(e);
    s.so.mat = loot;
    const lost = (p.mat?.[0] === day ? p.mat[1] : 0) + loot.luong + loot.go + loot.sat, hurt = manned || book || lost >= (room.luong + room.go + room.sat) * CONFIG.siege.realLoss;
    if (hurt) delete p.mat; else p.mat = [day, lost];
    if (hurt) for (const id of this.worthy(winners)) this.deed({ loai: "cuop", nguoi: id, nan: p.id, ...(!manned && { vang: true }) }, t);
    else note("Nhà gần như trống, mất chưa đáng kể nên chưa dời nhà và chưa có khiên.");
    const weights = winners.map((a) => a.f!.n);
    winners.forEach((a, i) => { a.so!.thuong = Object.fromEntries(Object.entries(loot).map(([k, v]) => [k, share(v, weights)[i]!])) as unknown as Loot; });
    return hurt;
  }

  /** Tổng đàn bị phá thì dời đi chỗ khác trong cùng vùng và được bảo hộ. Công trình không tụt cấp. */
  private relocate(p: Player, t: number): void {
    const to = pickBase(this.bases(p.id), hash2(p.id, t / 1000, this.seed) * 2 ** 31, cellAt(...p.base)) ?? pickBase(this.bases(p.id), t % 2 ** 31);
    if (to) { this.news.doi.push([p.id, p.base]); p.base = to; }
    p.bao = t + CONFIG.siege.shieldMs;
    this.touchPlayer(p);
    this.news.nha.add(p.id);
    if (holdsScroll(this.scroll, p.id)) this.scrollChanged();
    this.clearCampsNear(p.base, t);
    this.targetGone(BASE_ID + p.id, t);
    // Tổng đàn dời đi thì người đang đứng chờ lấy sách ở chỗ cũ phải về
    for (const g of this.night.grabs.filter((k) => k.book === p.id)) { const a = this.armies.get(g.army); if (a?.state === "dung") this.goHome(a, t); }
    for (const a of [...this.armies.values()]) if (a.owner === p.id && a.state === "ve") this.goHome(a, t);
  }

  // ---------------------------------------------------------------- Mùa giải

  /** Luật của mùa này. */
  get rules(): Readonly<SeasonRuleValues> {
    return this.season ? seasonRules(this.season.luat) : NORMAL_RULES;
  }

  /** Tuần này đã mở những gì. */
  open(now: number): SeasonPhase["co"] {
    return this.season ? seasonPhase(this.season, now).co : ALL_OPEN;
  }

  /** Nơi tới nằm sau những cửa ải chưa mở. */
  private closed(path: Point[], t = this.luc): boolean {
    const ring = MAP.regions.find((r) => r.id === cellAt(...path.at(-1)!))?.ring;
    return ring !== undefined && ring !== "outer" && !this.open(t).vungTrong;
  }

  private get shelter(): number {
    return Math.round(this.newbieMs / (this.season?.tocDo ?? 1));
  }

  private startSeason(now: number): void {
    const o = this.o.mua, tocDo = o?.tocDo ?? 1;
    if (!this.arena.hat) this.arena = createArena(now, this.secret || 1); // bản lưu cũ chưa có
    if (!o) return;
    if (!this.season) {
      // Tua nhanh thì tính từ lúc này, vì nửa đêm hôm nay có khi đã cách cả một mùa
      const from = tocDo === 1 ? seasonMidnight(now) : now;
      this.season = createSeason(this.seasonStart(from), { tocDo });
      for (const p of this.players.values()) if (this.ranked(p.id)) seasonJoin(this.season, p.id, this.rankedGuild(this.guildId(p.id)), now);
      this.skipPast(now);
      if (this.sites[PEAK]!.guild !== null) this.peakHeld(now);
      this.dirty.add(SEASON_ROW);
    } else if (this.season.tocDo !== tocDo) {
      // Người quản trị vừa đổi tốc độ tua: giữ nguyên chỗ đang đứng trong mùa
      this.season.batDau = now - Math.round(((now - this.season.batDau) * this.season.tocDo) / tocDo);
      this.season.tocDo = tocDo;
      this.dirty.add(SEASON_ROW);
    }
    for (const p of this.players.values()) this.watchHall(p);
  }

  /** Mùa bắt đầu từ giữa chừng thì các mốc đã qua không báo tin nữa. */
  private skipPast(now: number): void {
    advanceSeason(this.season!, now);
    drainSeason(this.season!);
  }

  private seasonStart(t: number): number {
    return t - Math.round((((this.o.mua?.tuan ?? 1) - 1) * SEASON.week) / (this.o.mua?.tocDo ?? 1));
  }

  private newEco(sect: SectId, now: number, seed: number): Player["eco"] {
    const e = newEconomy(sect, now, seed), { sanLuong, giaHiepKhach, tocLuyen, kinhNghiem } = this.rules;
    if (this.season?.luat) e.luat = { sanLuong, giaHiepKhach, tocLuyen, kinhNghiem };
    return e;
  }

  /** Người vào trễ xây nhanh hơn, tới khi bằng mức chung của server. Tính lại mỗi khi người đó vào tổng đàn làm việc. */
  private hurry(p: Player, now: number): void {
    if (this.season) setBuildSpeed(this.eco(p, now), catchUp(p.eco.cap.tong_dan, medianLevel([...this.players.values()].map((q) => this.eco(q, now).cap.tong_dan))), now);
  }

  private watchHall(p: Player): void {
    const next = this.season && plannedLevel(p.eco, "tong_dan") > p.eco.cap.tong_dan ? nextEconomyEvent(p.eco) : null;
    if (next === null) this.halls.delete(p.id); else this.halls.set(p.id, next);
  }

  private withSide(id: number, m: Mods, now: number): Mods {
    return this.season ? addMods(m, sideMods(this.season, id, now)) : m;
  }

  /** Thương vong sau khi tính luật mùa và kỹ năng phe. */
  private mercy(c: Casualties, id: number, won: boolean, t: number): Casualties {
    return this.season ? softened(c, this.rules.tyLeChet, sideHeal(this.season, id, won, t)) : c;
  }

  /** Đạo quân này vừa bị đánh bại: ai đang đánh nó thì được ghi công. Gọi trước khi các bên rời trận. */
  private beaten(a: Army, t: number): void {
    if (!this.season || a.f!.n0 < CONFIG.combat.realMen) return; // vài người ra cho đánh thì không phải là trận
    const by = this.worthy([...this.armies.values()].filter((b) => b.f && b.muc === a.id).sort((x, y) => x.id - y.id));
    for (const nguoi of by) this.deed({ loai: "ha_quan", nguoi, nan: a.owner }, t);
    if (a.muc === null) return;
    // Kẻ này đang công nơi bang mình giữ, hay đang đánh người cùng bang, thì hạ nó là cứu viện
    const n = a.tiep, site = n && n !== "ve" && "nui" in n ? n.nui : kindOf(a.muc) === "diem" ? a.muc : null;
    const saved = kindOf(a.muc) === "quan" ? (this.armies.get(a.muc)?.phan ?? []).map((x) => x.owner) : [a.muc - BASE_ID];
    for (const owner of by) {
      const helped = site !== null ? this.holds(owner, site) : !saved.includes(owner) && saved.some((id) => sameGuild(this.guilds, id, owner));
      if (helped) this.deed({ loai: "cuu_vien", nguoi: owner, nan: a.owner }, t);
    }
    if (kindOf(a.muc) !== "nha") return;
    for (const part of a.phan) this.deed({ loai: "thua_cong", nguoi: part.owner, nan: a.muc - BASE_ID }, t);
    // Đạo cuối cùng bị đẩy lui thì nhà mới coi là giữ được
    if (![...this.armies.values()].some((b) => b.f && b.id !== a.id && b.muc === a.muc)) this.deed({ loai: "thu_thang", nguoi: a.muc - BASE_ID, nan: a.owner }, t);
  }

  /** Người này có tên trong mùa giải không. Môn phái máy thì không: không xếp hạng, không danh hiệu, không phe, không bị truy nã. */
  private ranked(id: number): boolean {
    return !isBot(this.players.get(id)!);
  }

  /** Bang do máy đứng đầu cũng không có tên trong mùa giải. Người thật ở trong đó thì tính như người không có bang. */
  private rankedGuild(bang: number | null): number | null {
    const g = this.guilds.guilds[bang ?? 0];
    return g && this.ranked(leaderOf(g).id) ? g.id : null;
  }

  /** Ghi một việc của một người vào mùa giải: điểm, danh tiếng, truy nã. */
  deed(e: SeasonEvent, now: number): void {
    if (!this.season || !this.ranked(e.nguoi)) return;
    seasonEvent(this.season, e, now);
    this.news.mua.add(e.nguoi);
    this.seasonNews(now);
  }

  /** Việc của cả bang: chiếm và giữ danh sơn, giữ cửa ải, luyện thành bí kíp. */
  guildDeed(loai: GuildDeedId, bang: number, now: number, so = 1, noi?: number): void {
    if (!this.season || this.rankedGuild(bang) === null) return;
    seasonGuildEvent(this.season, { loai, bang, so, noi }, now);
    this.seasonNews(now);
  }

  /** Người này vừa vào bang, đổi bang, hay rời bang (null). */
  guildSeason(id: number, bang: number | null, now: number): void {
    if (!this.season || !this.ranked(id)) return;
    seasonJoin(this.season, id, this.rankedGuild(bang), now);
    this.news.mua.add(id);
    this.seasonNews(now);
  }

  /** Danh sơn trung tâm vừa về tay người này. null = không ai giữ. */
  peak(id: number | null, now: number): void {
    if (!this.season) return;
    holdPeak(this.season, id !== null && this.ranked(id) ? id : null, now);
    this.news.muaChung = true;
    this.seasonNews(now);
  }

  private inSeason(id: number, now: number, f: (s: SeasonState) => SeasonError | null): SeasonError | null {
    this.advance(now);
    if (!this.season) return "chua_toi_tuan";
    const e = f(this.season);
    if (e && !this.season.tin.length) return e;
    this.news.mua.add(id);
    this.seasonNews(now);
    return e;
  }

  /** Chọn Chính hay Tà. Bang chủ thì chọn thay cho cả bang, người trong bang thì phải theo bang. */
  chooseSide(id: number, phe: SideId, now: number, bang: number | null = this.leads(id)): SeasonError | null {
    return this.inSeason(id, now, (s) => chooseSide(s, bang === null ? { nguoi: id } : { bang }, phe, now));
  }

  changeSide(id: number, now: number, bang: number | null = this.leads(id)): SeasonError | null {
    return this.inSeason(id, now, (s) => changeSide(s, bang === null ? { nguoi: id } : { bang }, now));
  }

  chooseRule(id: number, luat: SeasonRuleId, now: number): SeasonError | null {
    return this.inSeason(id, now, (s) => chooseRule(s, id, luat, now));
  }

  wear(id: number, o: { mac?: CostumeId | null; deo?: TitleId | null }, now: number): SeasonError | null {
    const e = this.inSeason(id, now, (s) => wear(s, id, o));
    // Màu mái nhà và màu áo quân đổi theo, nên ai đang nhìn thấy cũng phải biết
    if (!e && o.mac !== undefined) {
      this.news.nha.add(id);
      for (const a of this.armies.values()) if (a.owner === id) this.news.quan.add(a.id);
    }
    return e;
  }

  private nameBy(id: number | null): string {
    return (id !== null && this.players.get(id)?.name) || "một người";
  }

  /** Làm theo các tin của mùa giải: trả thưởng, báo cho mọi người, khép mùa. */
  private seasonNews(t: number): void {
    const s = this.season!, titles = new Map<number, string[]>();
    this.dirty.add(SEASON_ROW);
    const all = (chu: string) => { this.news.loa.push([null, chu]); this.news.muaChung = true; };
    for (const n of drainSeason(s)) this.oneNews(n, t, all, titles);
    for (const [id, list] of titles) {
      this.news.mua.add(id);
      this.tell(id, `Mùa ${s.so} khép lại. Bạn nhận danh hiệu ${list.join(", ")}.`, t);
    }
  }

  private oneNews(n: SeasonNews, t: number, all: (chu: string) => void, titles: Map<number, string[]>): void {
    switch (n.loai) {
      case "tuan": return all(n.tuan === 2 ? "Tuần 2: mở vùng trong. Từ nay công được tổng đàn người khác." : n.tuan === 3 ? "Tuần 3: đã tới lúc chọn Chính hay Tà." : "Tuần 4: tuần cuối. Tối cuối mùa sẽ luận kiếm ở danh sơn trung tâm.");
      case "truy_na": return all(`${this.nameBy(n.nguoi)} bị truy nã, thưởng ${n.thuong} Danh Vọng cho ai hạ được.`);
      case "go_truy_na": return void (this.news.muaChung = true);
      case "danh_vong": {
        const p = this.players.get(n.nguoi)!;
        grant(this.eco(p, t), { danhVong: n.so }, t);
        this.touchPlayer(p);
        return this.tell(p.id, `Hạ được ${this.nameBy(n.ke)} đang bị truy nã, nhận ${n.so} Danh Vọng.`, t);
      }
      case "chon_phe": case "phan_phai": {
        this.news.muaChung = true;
        if (n.nguoi !== null) this.news.loa.push([n.nguoi, n.loai === "phan_phai" ? `Đã phản phái, theo ${SIDES[n.phe].name}. Kỹ năng phe bị khóa một ngày.` : `Bạn theo phe ${SIDES[n.phe].name}.`]);
        return;
      }
      case "luan_kiem": return all(n.mo ? "Luận kiếm bắt đầu. Giữ danh sơn trung tâm lâu nhất thì thành Võ Lâm Minh Chủ." : "Luận kiếm kết thúc.");
      case "minh_chu": return all(`${this.nameBy(n.nguoi)} lên ngôi Võ Lâm Minh Chủ.`);
      case "danh_hieu": return void titles.set(n.nguoi, [...(titles.get(n.nguoi) ?? []), SEASON_TITLES[n.ma].name]);
      case "luat": return all(`Luật mùa sau: ${SEASON_RULES[n.luat].name}. ${SEASON_RULES[n.luat].about}`);
      case "het_mua": return this.newSeason(t);
    }
  }

  private tell(id: number, chu: string, t: number): void {
    this.report(id, { luc: t, loai: "su_kien", o: this.players.get(id)!.base, thang: null, chu });
  }

  /**
   * Mùa mới: xóa công trình, quân, tài nguyên, Danh Vọng, trận đánh, bẫy, trại, bí kíp. Giữ tài khoản, tên, phái, danh hiệu, trang phục,
   * võ học đã học trừ Tuyệt học, còn hiệp khách thì về cấp 1, kinh mạch tẩy sạch. Ai cũng lập lại tổng đàn ở chỗ mới và được bảo hộ như người mới.
   * Bang giữ nguyên người và chức. Danh sơn, cửa ải về tay lính gác, còn kho bang, hội quân, việc nhờ giúp và Đạo Kinh Đêm thì làm lại.
   */
  private newSeason(t: number): void {
    const old = this.season!;
    this.season = endSeason(old, t, this.seasonStart(t)).muaSau;
    this.skipPast(t);
    this.seed = Math.floor(hash2(old.so, this.seed, 5) * 2 ** 31);
    this.armies.clear();
    this.news.dau.clear();
    this.events.clear();
    this.stands.clear();
    this.camps.clear();
    this.traps = [];
    this.scouts = [];
    this.duels = [];
    this.beat = null;
    const taken: Point[] = [];
    for (const p of [...this.players.values()].sort((a, b) => a.id - b.id)) {
      const seed = Math.floor(hash2(p.id, old.so, this.seed) * 2 ** 31), heroes = p.eco.hiepKhach;
      p.base = pickBase(taken, seed) ?? p.base;
      taken.push(p.base);
      p.eco = this.newEco(p.sect, t, seed);
      p.eco.hiepKhach = heroes.map((h) => ({ id: h.id, cap: 1, kinhNghiem: 0 }));
      Object.assign(p, { bao: 0, moi: t + this.shelter, trai: [0, 0], thay: [], nap: [], mat: undefined, mach: newMeridians() });
      endMartialSeason(p.vo);
      this.touchPlayer(p);
    }
    this.scroll = this.freshScroll(t);
    this.scrollSeason();
    this.pitchCamps(t);
    this.sites = newSites(t);
    this.night = newNight(t, this.secret);
    this.rallies = newRallies();
    clearGuildWork(this.guilds);
    for (let i = 0; i < REALM_ROWS; i++) if (i !== META_ROW) this.dirty.add(i);
    this.news.lai = this.news.muaChung = true;
    this.news.loa.push([null, `Mùa ${this.season.so} bắt đầu. Ai cũng lập lại tổng đàn từ đầu.`]);
    this.seasonNews(t);
  }

  // ---------------------------------------------------------------- Chiến trường Nam - Bắc

  arenaJoin(id: number, he: TroopId, now: number): ArenaError | null {
    return this.inArena(id, now, () => arenaJoin(this.arena, { id, ten: this.players.get(id)!.name, he }, now));
  }

  arenaLeave(id: number, now: number): null {
    return this.inArena(id, now, () => { arenaLeave(this.arena, id, now); return null; });
  }

  arenaOrder(id: number, o: ArenaOrder, now: number): ArenaError | null {
    return this.inArena(id, now, () => arenaOrder(this.arena, id, o, now));
  }

  /** Mở trận ngay, không chờ giờ. Chỉ dùng ở bản chơi thử và kiểm thử. */
  openArena(now: number): void {
    this.advance(now);
    openArena(this.arena, now);
    this.arenaNews(now);
  }

  private inArena<E>(id: number, now: number, f: () => E): E {
    this.advance(now);
    const e = f();
    if (typeof e === "string") return e; // bị từ chối
    this.news.san.add(id);
    this.dirty.add(ARENA_ROW);
    return e;
  }

  private arenaNews(t: number): void {
    this.dirty.add(ARENA_ROW);
    for (const n of drainArena(this.arena)) {
      this.news.sanChung = true;
      if (n.loai === "mo_tran") {
        for (const id of this.players.keys()) this.news.loa.push([id, n.nguoi.includes(id) ? "Trận Nam - Bắc của bạn đã mở. Vào trận thôi." : "Chiến trường Nam - Bắc vừa mở, vẫn còn chỗ."]);
        continue;
      }
      const { hang, thang } = n.ketQua;
      for (const r of hang) {
        const p = r.nguoi === null ? undefined : this.players.get(r.nguoi);
        if (!p) continue;
        grant(this.eco(p, t), { danhVong: r.danhVong }, t);
        this.touchPlayer(p);
        this.tell(p.id, `Nam - Bắc: phe ${ARENA_SIDES[r.phe].name} ${thang === null ? "hòa" : thang === r.phe ? "thắng" : "thua"}, bạn nhận ${r.danhVong} Danh Vọng.`, t);
        this.deed({ loai: "nam_bac", nguoi: p.id, so: thang === r.phe ? 2 : 1 }, t);
      }
    }
  }

  // ---------------------------------------------------------------- Lịch: mốc mùa, lên cấp Tổng Đàn, mở và khép trận Nam - Bắc

  /** Mốc lịch gần nhất. Từng nhịp của trận Nam - Bắc không tính, vì chỉ lúc khép trận mới có thưởng. */
  private nextMark(): number {
    const a = this.arena;
    let t = Math.min(this.seasonMark(), a.tran ? a.tran.t0 + ARENA.minutes * 60_000 : nextArenaEvent(a) ?? Infinity);
    for (const h of this.halls.values()) t = Math.min(t, h);
    return t;
  }

  private seasonMark(): number {
    const t = this.season ? nextSeasonEvent(this.season) ?? Infinity : Infinity;
    return this.isBroken("mua", t) ? Infinity : t;
  }

  private mark(t: number): void {
    if (this.season && this.seasonMark() <= t) {
      this.attempt("mua", t, () => { advanceSeason(this.season!, t); this.seasonNews(t); });
      return;
    }
    for (const [id, h] of [...this.halls].sort((x, y) => x[0] - y[0])) if (h <= t) {
      this.halls.delete(id);
      this.attempt("len_cap", t, () => { const p = this.players.get(id)!; this.eco(p, t); this.watchHall(p); });
    }
    if (!this.attempt("nam_bac", t, () => { advanceArena(this.arena, t); if (this.arena.tin.length) this.arenaNews(t); })) this.resetArena(t);
  }

  /** Trận Nam - Bắc bị lỗi: bỏ trận này, mở lại sổ ghi danh cho trận sau. Giữ thành tích. */
  private resetArena(t: number): void {
    this.arena = { ...createArena(t, this.secret || 1), so: this.arena.so, thanhTich: this.arena.thanhTich };
    this.dirty.add(ARENA_ROW);
  }

  /** Chạy nốt những nhịp chưa tới hồi kết của trận Nam - Bắc, để người xem thấy. */
  private playArena(now: number): void {
    const before = this.arena.tran?.nhip;
    advanceArena(this.arena, now);
    if (this.arena.tran && this.arena.tran.nhip !== before) this.news.sanNhip = true;
    this.luc = Math.max(this.luc, now);
  }

  // ---------------------------------------------------------------- Trại sơn tặc

  private pitchCamps(t: number): void {
    for (let i = 0; i < campCount(this.rules.soTrai); i++) this.moveCamp(i, 0, t);
  }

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
    return this.guildId(owner) ?? -owner;
  }

  /** Tên hiện trên bảng điểm giữ sách. */
  scrollSideName(side: number): string {
    return side > 0 ? (this.guilds.guilds[side]?.name ?? "Bang đã tan") : (this.players.get(-side)?.name ?? "");
  }

  private get scrollGoal(): number {
    return (this.scrollNow ? SCROLL.goal.trial : SCROLL.goal.real) / this.rules.soBiKip;
  }

  private freshScroll(t: number): ScrollState {
    return newScroll(this.seed, t, this.scrollGoal);
  }

  /** Đang mang hay đang giữ sách mà vào bang, rời bang: từ lúc này điểm tính cho phe mới. */
  private scrollSwitch(id: number, t: number): void {
    if (scrollSwitch(this.scroll, id, this.scrollSide(id), t)) this.scrollChanged();
  }

  /** Luyện xong một quyển: cả bang cùng học, và ai chưa có Tuyệt học của mùa này thì được đủ mảnh. */
  private scrollLearned(e: ScrollEvent & { type: "hoc_duoc" }, t: number): void {
    const book = SCROLL_BOOKS[e.book]!, bang = this.guilds.guilds[e.side];
    if (bang) this.guildDeed("hoc_bi_kip", bang.id, t);
    for (const id of bang ? bang.members.map((m) => m.id) : [e.owner]) {
      const manh = this.fragments(id, "bi_kip", (this.season?.so ?? 1) - 1);
      this.report(id, { luc: t, loai: "su_kien", o: this.players.get(id)!.base, thang: true, ...(manh && { manh }), chu: `${bang ? "Bang bạn đã" : "Đã"} lĩnh hội trọn bộ ${book.name}. ${book.text} tới hết mùa, tính từ lần xuất quân sau.` });
    }
  }

  /** Mùa giải chưa mở bí kíp thì dời sang tối đầu tiên được mở. Hết mùa thì dời qua khỏi kỳ nghỉ, vì sang mùa mới sẽ có sách khác. */
  private scrollSeason(): void {
    const s = this.scroll;
    if (!this.season || this.scrollNow || s.phase !== "cho") return;
    const before = s.when;
    for (;;) {
      const p = seasonPhase(this.season, s.when);
      if (p.co.biKip || (!p.tuan && s.when >= p.den)) break;
      s.when = p.tuan ? s.when + DAY_MS : p.den + 3 * DAY_MS;
    }
    if (s.when !== before) this.scrollChanged();
  }

  private unit(a: Army): ScrollUnit {
    return { army: a.id, owner: a.owner, side: this.scrollSide(a.owner) };
  }

  private scrollChanged(): void {
    this.dirty.add(SCROLL_ROW);
    this.news.sach = true;
  }

  /** Quân đứng yên cạnh sách thì bắt đầu nhặt. Quân đang giữ núi hay chờ lấy tàn quyển thì không. */
  private grab(a: Army, t: number): void {
    if (a.state === "dung" && !a.thua && a.muc === null && !a.lay && scrollArrive(this.scroll, this.unit(a), a.path[0]!, t) === null) this.scrollChanged();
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
    this.scrollSeason();
    for (const e of events) if (e.type === "ve_nha") this.deed({ loai: "bi_kip", nguoi: e.owner }, t); else if (e.type === "hoc_duoc") this.scrollLearned(e, t);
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
        this.endPeace(this.players.get(got.owner)!, t);
        if (got.state !== "di" && got.state !== "ve") got.speed = this.speedOf(got, t); // đang đứng: để máy người chơi tính đúng giờ về
        this.touch(got);
      }
    }
    // Chỗ sách ra phải trống, đừng để nằm giữa trại sơn tặc
    if (s.phase === "cho" || events.some((e) => e.type === "hien")) this.clearCampsNear(s.place, t);
    if (s.phase === "dat") for (const a of [...this.armies.values()].sort((x, y) => x.id - y.id)) this.grab(a, t);
  }

  // ---------------------------------------------------------------- Bang hội

  guildId(player: number): number | null {
    return this.guilds.of[player] ?? null;
  }

  /** Bang mà người này đang làm bang chủ. */
  leads(player: number): number | null {
    const g = this.guilds.guilds[this.guildId(player) ?? 0];
    return g && leaderOf(g).id === player ? g.id : null;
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
      if (a && b && leaderOf(a).id !== leaderOf(b).id) for (const g of [a, b]) this.news.mua.add(leaderOf(g).id);
      if (face(a) !== face(b)) for (const p of this.players.keys()) this.news.dsBang.add(p);
      if (b) continue;
      // Bang tan
      for (const k of sitesOf(this.sites, id)) this.siteNews(k);
      const top = this.sites[PEAK]?.guild === id;
      releaseSites(this.sites, id, t);
      if (top) this.peakHeld(t);
      dropGuildChat(this.chat, id);
      if (this.scroll.points[id]) { delete this.scroll.points[id]; this.scrollChanged(); }
      this.dirty.add(CHAT_ROW);
    }
    const moved = [...this.players.keys()].filter((p) => old.of[p] !== s.of[p]);
    for (const p of moved) { this.news.bang.add(p); this.news.doiBang.add(p); this.guildSeason(p, s.of[p] ?? null, t); this.scrollSwitch(p, t); }
    if (moved.length) this.sidesChanged(t);
    // Hội quân đang đi mà không còn cùng bang với chủ xướng thì phần đó về nhà
    for (const a of [...this.armies.values()]) if (!a.f) this.pullOut(a, (x) => !sameGuild(this.guilds, a.owner, x.owner), t);
  }

  /** Ai theo bang nào, bang nào giữ gì vừa đổi: tính lại sản lượng, quân đang giữ, hội quân, và ai dính bẫy của ai. */
  private sidesChanged(t: number): void {
    for (const p of this.players.values()) if (setYield(p.eco, guildYield(this.sites, this.guildId(p.id)), t)) this.touchPlayer(p);
    for (const a of [...this.armies.values()]) if (a.state === "dung" && this.guarding(a) && !this.holds(a.owner, a.muc!)) this.goHome(a, t);
    // Nơi đang bị đánh vừa về tay bang mình thì từ giờ mình thấy kẻ tới đánh, nên phải báo lại
    for (const a of [...this.armies.values()]) if (a.muc !== null && kindOf(a.muc) === "diem") this.touch(a); else this.replan(a, t);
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
        for (const m of this.guilds.guilds[e.guild]?.members ?? []) this.news.mua.add(m.id);
        this.report(p.id, { luc: e.at, loai: "su_kien", o: p.base, thang: null, chu: "Bang chủ vắng mặt 7 ngày. Bạn lên làm bang chủ." });
      }
    }
  }

  /** Mời theo tên. Người đó đang xin vào thì nhận luôn. */
  invite(owner: number, name: string, now: number): RealmError | null {
    const want = nameKey(cleanName(name) ?? ""), p = [...this.players.values()].find((q) => nameKey(q.name) === want);
    if (p && isBot(p) && !this.botGuilds) return "la_may";
    return p ? this.bang(now, (s) => invitePlayer(s, owner, p.id, now)) : "khong_co_nguoi_nay";
  }

  /** Nhờ cả bang giúp một việc đang xây. */
  askHelp(owner: number, ct: BuildingId, now: number): RealmError | EconomyError | null {
    this.advance(now);
    const j = this.eco(this.players.get(owner)!, now).xay.find((k) => k.ct === ct);
    if (!j) return "khong_co_viec_xay";
    const e = askHelp(this.guilds, owner, ct, j.t1 - j.t0, j.t1, now, j.giup);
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
      (e.xay[i]!.giup ??= []).push(owner);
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
    // Đang mang sách thì đem về nhà, không đứng giữ
    if (this.guardsOf(muc).length < SITE.maxGuards && !carriesScroll(this.scroll, a.id) && !bookOf(this.night, a.id)) this.halt(a, t, muc);
    else this.goHome(a, t);
    for (const b of rest) this.guard(b, muc, t);
  }

  /** Những đạo đã hạ hết quân giữ nơi này, đang đánh nốt viện binh. */
  private besiegers(muc: number): Army[] {
    return [...this.armies.values()].filter((a) => a.f && !defeated(a.f) && a.tiep && a.tiep !== "ve" && "nui" in a.tiep && a.tiep.nui === muc).sort((a, b) => a.id - b.id);
  }

  /** Quân của bang giữ nơi này đang đánh với kẻ tới công. */
  private rescuers(muc: number): Army[] {
    const foes = new Set([...[...this.armies.values()].filter((a) => a.f && a.muc === muc), ...this.besiegers(muc)].map((a) => a.id));
    return [...this.armies.values()].filter((a) => a.f && !defeated(a.f) && a.muc !== null && foes.has(a.muc) && this.holds(a.owner, muc)).sort((a, b) => a.id - b.id);
  }

  /** Viện binh cũng thua rồi thì quay lại chiếm nơi đó, vẫn tính là trận cũ. Quá 22:00 vẫn được, vì trận mở từ trước. */
  private takeOver(a: Army, t: number): boolean {
    if (!a.tiep || a.tiep === "ve" || !("nui" in a.tiep)) return false;
    const { nui } = a.tiep, e = this.denied(a.owner, nui, t), mine = this.holds(a.owner, nui);
    a.tiep = mine ? { muc: nui } : "ve";
    if (mine || (e && e !== "ngoai_gio")) return false;
    this.engage(a, nui, t, true);
    return true;
  }

  /** Quân giữ và viện binh đã bị hạ hết: bang có nhiều quân nhất còn đứng đó thì chiếm được và ở lại giữ. */
  private seize(s: Stand, last: Army[], t: number): void {
    const winners = [...new Set([...last, ...this.besiegers(s.id)])].sort((a, b) => a.id - b.id), id = s.id - POST_ID, big = siteInfo(id)!.kind === "danh_son";
    const men = new Map<number, number>();
    for (const a of winners) { const g = this.guildId(a.owner); if (g !== null) men.set(g, (men.get(g) ?? 0) + a.f!.n); }
    const best = [...men].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
    if (best === undefined) return;
    this.countHold(id, t);
    captured(this.sites, id, best, t);
    if (big) this.guildDeed("chiem_danh_son", best, t, 1, id);
    if (id === PEAK) this.peakHeld(t);
    for (const a of winners) a.tiep = this.guildId(a.owner) === best ? { muc: s.id } : "ve";
    // Ai có quân trong trận chiếm danh sơn thì nhặt được mảnh võ học, mỗi người mỗi ngày một lần
    if (big) for (const a of winners) if (a.tiep !== "ve") for (const { owner } of a.phan) {
      const p = this.players.get(owner)!, day = vnDay(t);
      if (p.son === day) continue;
      p.son = day;
      this.touchPlayer(p);
      const manh = this.fragments(owner, "danh_son");
      if (manh) (a.so!.manh ??= []).push([owner, manh]);
    }
    this.siteNews(id);
    this.urgent = true;
    this.sidesChanged(t);
  }

  /** Cộng điểm mùa cho số giờ bang đã giữ nơi này, tính từ lần cộng trước. Cửa ải thì chỉ tính những cửa vào trung tâm. */
  private countHold(id: number, t: number): void {
    const { guild } = this.sites[id]!, hours = holdHours(this.sites, id, t), { kind, ring } = siteInfo(id)!;
    this.dirty.add(SITE_ROW);
    if (guild !== null && hours && (kind === "danh_son" || ring === "center")) this.guildDeed(kind === "danh_son" ? "giu_danh_son" : "giu_cua_ai", guild, t, hours);
  }

  /** Báo cho mùa giải biết danh sơn trung tâm đang về tay ai. */
  private peakHeld(t: number): void {
    const g = this.guilds.guilds[this.sites[PEAK]!.guild ?? 0];
    this.peak(g ? leaderOf(g).id : null, t);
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
    if (this.closed([this.placeOf(muc)!], now + minutes * 60_000)) return "vung_dong";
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
      if (e.type !== "xuat_phat" || this.attempt("xuat_phat", e.at, () => this.launch(e.rally, e.at))) continue;
      const lead = e.rally.members[0]!;
      this.stray(lead.id * MAX_SLOTS + lead.slot, e.at);
      this.tidy(e.at);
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
    if (this.closed(path, t)) return fail("vùng đó tuần này chưa mở.");
    const a = this.raise(lead, r.members[0]!.slot, undefined, t);
    if (typeof a === "string") return fail("chủ xướng không còn quân để đi.");
    this.armies.set(a.id, a); // ghi vào ngay, lỡ đoạn dưới bị lỗi thì quân đã rời nhà vẫn còn đó mà gọi về
    for (const m of r.members.slice(1)) {
      const b = this.raise(this.players.get(m.id)!, m.slot, undefined, t);
      if (typeof b === "string") tell(m.id, `Hội quân tới ${ten} đã đi. Quân của bạn ở lại, vì ở nhà hết quân hoặc đang bị công.`);
      else a.phan.push(...b.phan);
    }
    for (const x of a.phan) {
      this.breakPeace(this.players.get(x.owner)!, r.muc, t);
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
    this.news.dem = true; // tối nào ít bang quá thì không có tin gì, nhưng giờ mở đêm sau vẫn đổi
    for (const e of list) {
      const tell = (id: number, chu: string, thang: boolean | null = null) => this.report(id, { luc: e.at, loai: "su_kien", o: this.players.get(id)!.base, thang, chu });
      if (e.type === "cong_bo") for (const g of e.targets) for (const m of this.guilds.guilds[g]?.members ?? []) tell(m.id, "Đạo Kinh Đêm lúc 21:00 tối nay nhắm vào bang bạn. Hãy giữ quân ở gần nhà để chặn kẻ trộm sách.");
      if (e.type === "lay_sach") {
        const a = this.armies.get(e.army), o = this.players.get(e.owner)!;
        if (!a) continue;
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
    p.nap = (p.nap ?? []).filter((den) => den > now);
    const set = this.traps.filter((b) => b.owner === owner).length;
    if (set + p.nap.length >= SECTS[p.sect].traps) return p.nap.length ? "bay_dang_nap" : "het_bay";
    if (!nearestWalkable(...at) || !cellAt(...at)) return "khong_toi_duoc";
    const close = dist(p.base, at) <= C.fromBase || [...this.armies.values()].some((a) => a.owner === owner && dist(this.at(a, now), at) <= C.fromArmy);
    if (!close) return "bay_qua_xa";
    if (this.bases(owner).some((b) => dist(b, at) < C.fromOthers)) return "bay_qua_gan";
    const trap: Trap = { id: this.serial++, owner, x: at[0], z: at[1], tu: now + C.armMs, het: now + C.lifeMs };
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
    const at = this.at(a, t), victim = this.players.get(a.owner)!, boss = this.players.get(trap.owner)!;
    boss.nap = [...(boss.nap ?? []).filter((den) => den > t), t + CONFIG.trap.reloadMs];
    this.touchPlayer(boss);
    let lost = 0;
    for (const part of a.phan) {
      if (this.players.get(part.owner)!.moi > t) continue; // góp quân mà còn được bảo hộ thì phần đó không sao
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
    this.quest(s.owner, { loai: "do_tham" }, t);
    // Quân đã về nhà hay đã tan trước khi thám tử tới nơi
    if (!army && s.muc !== null && kindOf(s.muc) === "quan") {
      return this.report(s.owner, { luc: t, loai: "do_tham", o: at, thang: null, chu: `Mục tiêu đã đi mất.${found.length ? ` Tìm ra ${found.length} cái bẫy quanh đó.` : ""}` });
    }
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
      if (t !== null && a.phan.every((x) => this.players.get(x.owner)!.moi > t)) continue; // cả đạo còn được bảo hộ
      if (t !== null && t >= b.tu && t < b.het && t >= a.cham && t < e.t) e = { t, kind: "bay", trap: b.id }; // đang chậm vì một cái bẫy thì cái khác không nổ thêm
    }
    this.events.set(a.id, e);
  }

  /** Vừa đổi chuyện ai dính bẫy của ai: tính lại từ chỗ đang đứng, đừng để dính bẫy đã đi qua từ trước. */
  private replan(a: Army, t: number): void {
    this.schedule(a);
    if ((this.events.get(a.id)?.t ?? t) >= t) return;
    a.path = restOfPath(a, t);
    a.t0 = t;
    this.touch(a);
  }

  /** Giờ của sự kiện gần nhất sắp xảy ra, để đặt báo thức. */
  nextEvent(): number | null {
    let t = this.nextMark();
    // Chưa có bang nào thì Đạo Kinh Đêm không có gì để làm, khỏi đánh thức máy chủ
    const night = Object.keys(this.guilds.guilds).length > 0;
    for (const d of this.agenda()) if (d.t < t && (night || d.what !== "dem")) t = d.t;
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
    try {
      // Đang phải nghỉ tranh sách thì tối nay ở nhà, ra cũng không nhặt được
      botPlay(this, id, t, createRng(hash2(id, t / 1000, this.seed) * 2 ** 32), (this.scroll.rest[id] ?? 0) > t ? null : scrollView(this.scroll));
    } finally {
      this.botBusy = false;
    }
  }

  /** Việc gần nhất của từng loại. Cùng giờ thì việc đứng trước làm trước, cho nên đừng đổi thứ tự. */
  private agenda(): Due[] {
    const list: Due[] = [];
    const add = (what: string, t: number | null | undefined, run: () => void, drop?: () => void) => { if (t !== null && t !== undefined && t !== Infinity && !this.isBroken(what, t)) list.push({ what, t, run, drop }); };
    const scroll = nextScrollEvent(this.scroll);
    add("bi_kip", scroll, () => this.scrollDid(scroll, (x) => advanceScroll(x, scroll, (id) => this.ranked(id))), () => { this.scroll = { ...this.freshScroll(scroll), learned: this.scroll.learned, points: this.scroll.points, book: this.scroll.book }; this.scrollChanged(); });
    let who = -1, soon = Infinity;
    for (const [id, e] of this.events) if (e.t < soon || (e.t === soon && id < who)) { soon = e.t; who = id; }
    let prey: Army | null = null;
    for (const a of this.armies.values()) if (a.ne?.cho && (!prey || a.ne.luc < prey.ne!.luc || (a.ne.luc === prey.ne!.luc && a.id < prey.id))) prey = a;
    add("duoi", prey?.ne!.luc, () => this.rechaseLate(prey!), () => { delete prey!.ne; });
    add("quan", soon, () => this.happen(this.armies.get(who)!, this.events.get(who)!, soon), () => this.stray(who, soon));
    const s = this.scouts.reduce<Scout | null>((b, x) => (!b || x.den < b.den || (x.den === b.den && x.id < b.id) ? x : b), null);
    add("tham_tu", s?.den, () => this.scouted(s!, s!.den), () => { this.scouts = this.scouts.filter((x) => x !== s); this.dirty.add(WORLD_ROW); });
    const late = this.duels.reduce<Duel | null>((b, x) => (x.xong === null && x.han < (b?.han ?? Infinity) ? x : b), null);
    add("luan_vo", late?.han, () => { advanceDuel(late!, late!.han); this.judged(late!); }, () => this.dropDuel(late!));
    const beat = this.beat;
    add("tran", beat, () => this.fight(beat!), () => this.breakUp(beat!));
    const guild = nextGuildEvent(this.guilds), rally = nextRallyEvent(this.rallies), hold = nextHoldCount(this.sites), night = nextNightEvent(this.night), bot = this.nextBot();
    add("bang", guild, () => this.guildEvents(advanceGuilds(this.guilds, guild!)));
    add("hoi_quan", rally, () => this.rallyEvents(advanceRallies(this.rallies, this.guilds, rally!)), () => { this.rallies = newRallies(); this.dirty.add(GUILD_ROW); });
    add("giu_nui", hold, () => { for (const id in this.sites) if (this.sites[id]!.guild !== null) this.countHold(Number(id), hold!); });
    add("dem", night, () => this.nightEvents(advanceNight(this.night, this.guilds, night), night), () => { this.night = { ...newNight(night, this.secret), turns: this.night.turns }; this.nightChanged(); });
    add("bot", bot?.[1], () => this.playBot(bot![0], bot![1]), () => {}); // lượt sau đã hẹn từ trước khi chơi
    return list;
  }

  /** Xử lý mọi sự kiện đã tới giờ, đúng thứ tự thời gian. Cùng giờ thì mốc của mùa giải và chiến trường đi trước, rồi theo thứ tự trong agenda(). */
  advance(now: number): void {
    for (;;) {
      const next = this.agenda().reduce<Due | null>((b, d) => (!b || d.t < b.t ? d : b), null), mark = this.nextMark();
      if (Math.min(mark, next?.t ?? Infinity) > now) break;
      if (!next || mark <= next.t) {
        this.luc = Math.max(this.luc, mark);
        this.mark(mark);
        continue;
      }
      this.luc = Math.max(this.luc, next.t); // không đặt thẳng tới now, để lượt bot giữa chừng thấy đúng tuần lúc đó
      if (this.attempt(next.what, next.t, next.run)) continue;
      if (next.drop && this.attempt(next.what, next.t, next.drop)) this.broken.delete(next.what);
      this.tidy(next.t);
    }
    this.luc = Math.max(this.luc, now);
    this.botAt = Math.max(this.botAt, now);
    const old = this.traps.filter((b) => b.het <= now);
    if (old.length) {
      this.traps = this.traps.filter((b) => b.het > now);
      this.trapsChanged(old);
    }
    if (!this.attempt("nam_bac", now, () => this.playArena(now))) this.resetArena(now);
  }

  // ---------------------------------------------------------------- Gặp lỗi thì bỏ đúng việc đó

  /**
   * Làm một việc. Có lỗi thì ghi lại, bỏ việc đó rồi chạy tiếp, để một sự kiện hỏng không làm đứng cả thế giới.
   * Bỏ hẳn được thì thôi, không thì mọi việc cùng loại có giờ không muộn hơn lần lỗi đều bị bỏ qua, nên không bao giờ lặp mãi.
   */
  private attempt(what: string, t: number, f: () => void): boolean {
    try {
      f();
      return true;
    } catch (e) {
      console.error(`Bỏ qua một việc bị lỗi: ${what}, lúc ${t}`, e);
      this.broken.set(what, t);
      this.faults = [...this.faults, `${what} ${t}: ${e instanceof Error ? e.message : String(e)}`].slice(-20);
      return false;
    }
  }

  private isBroken(what: string, t: number): boolean {
    return t <= (this.broken.get(what) ?? -Infinity);
  }

  /** Việc của đạo quân này bị lỗi: gỡ khỏi trận và gọi về. Không về được thì đứng yên, chủ quân ra lệnh lại sau. */
  private stray(id: number, t: number): void {
    this.events.delete(id);
    const a = this.armies.get(id);
    if (!a) return;
    const at = this.at(a, t), back = a.state === "ve";
    Object.assign(a, { path: [at], t0: t, state: "dung", muc: null, tiep: null, f: null, so: null, lay: false, cham: 0 } satisfies Partial<Army>);
    this.touch(a);
    if (!back) this.attempt("goi_ve", t, () => this.goHome(a, t));
  }

  /** Sau một việc bị lỗi giữa chừng: ai còn trong trận mà không còn đối thủ thì cho ra, đang đi mà chưa hẹn giờ tới thì hẹn lại, để không ai bị kẹt mãi. */
  tidy(t: number): void {
    const all = this.battlers();
    for (const b of all) {
      if (all.some((c) => c.id === b.muc || c.muc === b.id)) continue;
      const a = this.armies.get(b.id), s = this.stands.get(b.id);
      if (this.attempt("go_tran", t, () => { if (a) { this.settle(a, t, null); this.next(a, t); } else if (s) this.closeStand(s, t, true); })) continue;
      if (a) this.stray(b.id, t); else this.stands.delete(b.id);
    }
    if (this.battlers().length) this.beat ??= (Math.floor(t / CONFIG.combat.tickMs) + 1) * CONFIG.combat.tickMs;
    for (const a of [...this.armies.values()]) if ((a.state === "di" || a.state === "ve") && !this.events.has(a.id)) this.attempt("hen_gio", t, () => this.schedule(a));
    this.dirty.add(WORLD_ROW);
  }

  /** Một nhịp đánh bị lỗi: dẹp mọi trận, ai còn bao nhiêu quân thì mang về bấy nhiêu. */
  private breakUp(t: number): void {
    this.beat = null;
    this.stands.clear();
    this.duels = [];
    this.dirty.add(WORLD_ROW);
    const all = [...this.armies.values()].filter((a) => a.f || a.state === "danh");
    for (const a of all) a.f = a.so = null;
    for (const a of all) this.stray(a.id, t);
  }

  private happen(a: Army, e: Event, t: number): void {
    if (e.kind === "bay") {
      const trap = this.traps.find((b) => b.id === e.trap);
      return trap ? this.sprung(a, trap, t) : this.schedule(a);
    }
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
      const path = this.approach(this.at(a, t), a.speed, this.straight(a), muc, t);
      if (path && pathLength(path) > 0.1) return this.go(a, path, muc, t);
      if (dist(this.at(a, t), this.at(foe, t)) > CONFIG.combat.reach + 2) return this.goHome(a, t);
    }
    this.engage(a, muc, t);
  }
}

const menOf = (x: ArmyPart): number => x.quan[0] + x.quan[1] + x.quan[2];

/** Trận của Đạo Kinh Đêm: ai mất sức cũng chỉ bị thương nhẹ, hết trận thì đủ quân như cũ. */
function onlyLight(quan: Troops, f: Fighter): Casualties {
  const c = casualties(quan, f);
  return { con: structuredCloneTroops(quan), nang: noTroops(), chet: noTroops(), nhe: c.nhe + countTroops(c.nang) + countTroops(c.chet) };
}

const structuredCloneTroops = (q: Troops): Troops => ({ quyen: [...q.quyen], khinh: [...q.khinh], am: [...q.am] });
/** Báo cáo chụp lại lúc viết, không để trận sau sửa vào báo cáo trước. */
const structuredCloneReport = (r: Report): Report => JSON.parse(JSON.stringify(r)) as Report;
