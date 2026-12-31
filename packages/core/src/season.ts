import { NO_MODS, countTroops, share, troopsOf, type Casualties, type Mods, type Troops } from "./combat";
import { TROOP_IDS } from "./config";
import { vnDay } from "./hours";
import { hash2 } from "./rng";
import {
  SEASON_DEEDS, SEASON_GUILD_DEEDS, NORMAL_RULES, SEASON, SEASON_RULES, SEASON_RULE_IDS, SIDES, SEASON_TITLES,
  type CostumeId, type DeedId, type GuildDeedId, type SeasonRuleId, type SeasonRuleValues, type SideId, type SideSkill, type TitleId,
} from "./season-config";

const DAY = 86_400_000, VN = 7 * 3_600_000;

export interface SeasonMember {
  bang: number | null;
  phe: SideId | null;
  /** Danh tiếng: dương nghiêng về Chính, âm nghiêng về Tà */
  nghieng: number;
  diem: number;
  /** Kỹ năng phe bị khóa tới giờ này, vì mới phản phái */
  khoa: number;
  phan: number;
  /** Giờ của những lần cướp gần đây */
  cuop: number[];
  /** Người bị truy nã đã hạ trong mùa, mỗi người một mục */
  san: number[];
  /** Ngày mùa đang đếm, và số lần mỗi việc trong ngày đó */
  ngay: number;
  dem: Partial<Record<DeedId, number>>;
  /** Trong ngày đó: mỗi việc đã làm với mỗi đối thủ mấy lần, và đã nhận bao nhiêu Danh Vọng truy nã */
  gap?: Record<string, number>;
  thuong?: number;
  /** Vào bang đang ở từ lúc nào. Những bang vừa rời, và rời lúc nào */
  vao?: number;
  cu?: [bang: number, luc: number][];
  /** Điểm chiến trường Nam - Bắc */
  tran: number;
}

export interface SeasonGuild {
  phe: SideId | null;
  diem: number;
  phan: number;
  /** Những danh sơn đã có điểm chiếm trong tối gần nhất */
  chiem?: { ngay: number; noi: number[] };
}

export interface SeasonBounty {
  nguoi: number;
  thuong: number;
  den: number;
  /** Số lần cướp khiến bị treo thưởng */
  lan: number;
}

export interface SeasonTitle { ma: TitleId; mua: number }

/** Phần giữ qua các mùa của một người. */
export interface SeasonProfile {
  danhHieu: SeasonTitle[];
  trangPhuc: CostumeId[];
  /** Trang phục đang mặc, danh hiệu đang đeo */
  mac: CostumeId | null;
  deo: TitleId | null;
}

/** Tin để máy chủ xử lý: trả Danh Vọng, báo cho người chơi, chuyển mùa. Nằm trong trạng thái nên ngủ giữa chừng cũng không mất. */
export type SeasonNews =
  | { loai: "tuan"; tuan: number }
  | { loai: "danh_vong"; nguoi: number; so: number; ke: number }
  | { loai: "truy_na"; nguoi: number; thuong: number }
  | { loai: "go_truy_na"; nguoi: number; boi: number | null }
  | { loai: "chon_phe"; nguoi: number | null; bang: number | null; phe: SideId; tuDong: boolean }
  | { loai: "phan_phai"; nguoi: number | null; bang: number | null; phe: SideId }
  | { loai: "luan_kiem"; mo: boolean }
  | { loai: "minh_chu"; nguoi: number }
  | { loai: "danh_hieu"; nguoi: number; ma: TitleId }
  | { loai: "luat"; luat: SeasonRuleId; boi: number | null }
  | { loai: "het_mua" };

export interface SeasonState {
  so: number;
  batDau: number;
  tocDo: number;
  luat: SeasonRuleId | null;
  /** Số mốc lịch đã qua */
  moc: number;
  nguoi: Record<number, SeasonMember>;
  bang: Record<number, SeasonGuild>;
  /** Điểm mỗi phe kiếm được từ khi chọn phe */
  diemPhe: Record<SideId, number>;
  truyNa: SeasonBounty[];
  /** Danh sơn trung tâm: ai giữ ("b3" là bang 3, "n7" là người 7), từ lúc nào, và tổng thời gian giữ trong trận luận kiếm */
  dinh: { ai: string | null; tu: number; tich: Record<string, number> };
  minhChu: number | null;
  luatSau: SeasonRuleId | null;
  hoSo: Record<number, SeasonProfile>;
  tin: SeasonNews[];
}

export type SeasonError = "chua_toi_tuan" | "da_chon_phe" | "chua_chon_phe" | "theo_bang" | "het_luot_phan_phai" | "khong_phai_minh_chu" | "luat_khong_hop_le" | "het_han" | "khong_co";

/** Các mốc lịch, tính bằng giờ mùa từ lúc bắt đầu. */
const MARKS = [
  { at: SEASON.week, id: "tuan" },
  { at: 2 * SEASON.week, id: "tuan" },
  { at: 2 * SEASON.week + SEASON.pickSide, id: "chon_phe" },
  { at: 3 * SEASON.week, id: "tuan" },
  { at: SEASON.finalOpen, id: "mo_luan_kiem" },
  { at: SEASON.finalClose, id: "dong_luan_kiem" },
  { at: SEASON.weeks * SEASON.week, id: "trao_giai" },
  { at: SEASON.pickRule, id: "chon_luat" },
  { at: SEASON.weeks * SEASON.week + SEASON.rest, id: "het_mua" },
] as const;
const AUTO_SIDE = 3, FINAL_OPEN = 5, FINAL_CLOSE = 6, AWARDED = 7, RULE_DONE = 8;

type Clock = Pick<SeasonState, "batDau" | "tocDo">;
/** Đổi giờ mùa ra giờ thật. */
export const seasonTime = (s: Clock, offset: number): number => s.batDau + Math.round(offset / s.tocDo);
const elapsed = (s: Clock, now: number): number => (now - s.batDau) * s.tocDo;
const clean = (n: number | undefined, max: number): number => (n !== undefined && Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : n === undefined ? Math.min(1, max) : 0);

/** Nửa đêm giờ Việt Nam gần nhất đã qua. Mùa nên bắt đầu ở đây để trận luận kiếm rơi đúng 20:00-22:00. */
export const seasonMidnight = (now: number): number => Math.floor((now + VN) / DAY) * DAY - VN;

export function createSeason(start: number, o: { so?: number; tocDo?: number; luat?: SeasonRuleId | null; hoSo?: Record<number, SeasonProfile> } = {}): SeasonState {
  return {
    so: o.so ?? 1, batDau: start, tocDo: o.tocDo ?? 1, luat: o.luat ?? null, moc: 0, nguoi: {}, bang: {}, diemPhe: { chinh: 0, ta: 0 },
    truyNa: [], dinh: { ai: null, tu: start, tich: {} }, minhChu: null, luatSau: null, hoSo: o.hoSo ?? {}, tin: [],
  };
}

export const seasonRules = (luat: SeasonRuleId | null): SeasonRuleValues => ({ ...NORMAL_RULES, ...(luat ? SEASON_RULES[luat].set : {}) });

export interface SeasonPhase {
  /** 1-4, hoặc 0 khi nghỉ giữa hai mùa */
  tuan: number;
  ten: string;
  tu: number;
  den: number;
  co: {
    /** Được đánh tổng đàn người khác */
    danhTongDan: boolean;
    vungTrong: boolean;
    biKip: boolean;
    danhSon: boolean;
    /** Đã tới lúc chọn Chính hay Tà */
    chinhTa: boolean;
    /** Trận luận kiếm đang diễn ra */
    luanKiem: boolean;
  };
}
export const SEASON_WEEKS = [
  { name: "Lập phái", about: "Xây tổng đàn, dẹp sơn tặc. Chưa ai được đánh tổng đàn người khác." },
  { name: "Đoạt bảo", about: "Mở cửa ải vùng trong. Tranh bí kíp và danh sơn." },
  { name: "Chính Tà", about: "Mỗi bang chọn Chính hoặc Tà. Hai phe tranh cửa ải trung tâm." },
  { name: "Luận kiếm", about: "Tối cuối mùa, ai giữ danh sơn trung tâm lâu nhất thì thành Võ Lâm Minh Chủ." },
] as const;

export function seasonPhase(s: Clock & Pick<SeasonState, "luat">, now: number): SeasonPhase {
  const t = Math.max(0, elapsed(s, now)), i = Math.floor(t / SEASON.week), playing = i < SEASON.weeks;
  const inner = playing && i + 1 >= seasonRules(s.luat).tuanMo;
  const end = SEASON.weeks * SEASON.week;
  return {
    tuan: playing ? i + 1 : 0,
    ten: playing ? SEASON_WEEKS[i]!.name : "Nghỉ giữa mùa",
    tu: seasonTime(s, playing ? i * SEASON.week : end),
    den: seasonTime(s, playing ? (i + 1) * SEASON.week : end + SEASON.rest),
    co: { danhTongDan: playing && i >= 1, vungTrong: inner, biKip: inner, danhSon: inner, chinhTa: playing && i >= 2, luanKiem: t >= SEASON.finalOpen && t < SEASON.finalClose },
  };
}

/** Giờ của việc gần nhất sắp tới, để đặt báo thức. */
export function nextSeasonEvent(s: SeasonState): number | null {
  const mark = MARKS[s.moc];
  const t = Math.min(mark ? seasonTime(s, mark.at) : Infinity, ...s.truyNa.map((b) => b.den));
  return t === Infinity ? null : t;
}

/** Xử lý mọi mốc đã tới giờ, đúng thứ tự. Gọi thưa hay gọi dày đều ra cùng kết quả. */
export function advanceSeason(s: SeasonState, now: number): void {
  for (;;) {
    const t = nextSeasonEvent(s);
    if (t === null || t > now) return;
    const old = s.truyNa.find((b) => b.den <= t);
    if (old) {
      s.truyNa = s.truyNa.filter((b) => b !== old);
      s.tin.push({ loai: "go_truy_na", nguoi: old.nguoi, boi: null });
      continue;
    }
    const mark = MARKS[s.moc++]!;
    if (mark.id === "tuan") s.tin.push({ loai: "tuan", tuan: Math.round(mark.at / SEASON.week) + 1 });
    else if (mark.id === "chon_phe") pickForAll(s);
    else if (mark.id === "mo_luan_kiem") {
      s.dinh.tu = t;
      s.tin.push({ loai: "luan_kiem", mo: true });
    } else if (mark.id === "dong_luan_kiem") {
      countPeak(s, t);
      s.tin.push({ loai: "luan_kiem", mo: false });
      crown(s);
    } else if (mark.id === "trao_giai") award(s);
    else if (mark.id === "chon_luat") {
      if (!s.luatSau) setRule(s, SEASON_RULE_IDS.filter((r) => r !== s.luat)[Math.floor(hash2(s.so, s.minhChu ?? 0, 77) * (SEASON_RULE_IDS.length - (s.luat ? 1 : 0)))]!, null);
    } else s.tin.push({ loai: "het_mua" });
  }
}

/** Lấy các tin chưa xử lý và dọn hàng đợi. */
export function drainSeason(s: SeasonState): SeasonNews[] {
  return s.tin.splice(0);
}

const member = (s: SeasonState, id: number): SeasonMember =>
  (s.nguoi[id] ??= { bang: null, phe: null, nghieng: 0, diem: 0, khoa: 0, phan: 0, cuop: [], san: [], ngay: 0, dem: {}, tran: 0 });
const guild = (s: SeasonState, id: number): SeasonGuild => (s.bang[id] ??= { phe: null, diem: 0, phan: 0 });
const members = (s: SeasonState): [number, SeasonMember][] => Object.entries(s.nguoi).map(([id, m]) => [Number(id), m]);
const sideStarted = (s: SeasonState): boolean => s.moc >= 2 && s.moc < AWARDED;

/** Ghi danh một người, hoặc báo người đó vào bang, đổi bang, rời bang (null). Vào bang khác phe thì tính là phản phái. */
export function seasonJoin(s: SeasonState, id: number, bang: number | null, now: number): void {
  advanceSeason(s, now);
  const m = member(s, id);
  if (m.bang !== bang) {
    if (m.bang !== null) m.cu = [...(m.cu ?? []).filter(([g, luc]) => g !== m.bang && (now - luc) * s.tocDo < DAY), [m.bang, now]];
    m.vao = now;
  }
  m.bang = bang;
  if (bang !== null) {
    const g = guild(s, bang);
    if (g.phe && m.phe && m.phe !== g.phe) turn(s, m, g.phe, now);
    else if (g.phe) m.phe = g.phe;
    // Bang mới lập thì theo phe của người lập, nên không ai mượn việc lập bang để đổi phe
    else if (s.moc >= AUTO_SIDE || !members(s).some(([k, x]) => k !== id && x.bang === bang)) g.phe = m.phe;
  }
  if (s.moc >= AUTO_SIDE && s.moc < AWARDED && !m.phe) autoSide(s, bang === null ? { nguoi: id } : { bang });
}

/** Một người riêng lẻ, hoặc cả bang (máy chủ tự kiểm tra người ra lệnh có phải bang chủ không). */
export type SeasonWho = { nguoi: number } | { bang: number };

function setSide(s: SeasonState, ai: SeasonWho, phe: SideId, auto: boolean): void {
  if ("bang" in ai) {
    guild(s, ai.bang).phe = phe;
    for (const [, m] of members(s)) if (m.bang === ai.bang) m.phe = phe;
  } else member(s, ai.nguoi).phe = phe;
  s.tin.push({ loai: "chon_phe", nguoi: "nguoi" in ai ? ai.nguoi : null, bang: "bang" in ai ? ai.bang : null, phe, tuDong: auto });
}

/** Chọn thay: theo số đông trong bang, rồi theo danh tiếng, rồi về phe đang ít người hơn. */
function autoSide(s: SeasonState, ai: SeasonWho): void {
  const all = members(s), mine = all.filter(([id, m]) => ("bang" in ai ? m.bang === ai.bang : id === ai.nguoi)).map(([, m]) => m);
  if (!mine.length) return;
  const count = (l: SeasonMember[]) => l.reduce((n, m) => n + (m.phe === "chinh" ? 1 : m.phe === "ta" ? -1 : 0), 0);
  const lean = count(mine) || mine.reduce((n, m) => n + m.nghieng, 0) || -count(all.map(([, m]) => m));
  setSide(s, ai, lean >= 0 ? "chinh" : "ta", true);
}

function pickForAll(s: SeasonState): void {
  for (const [id, g] of Object.entries(s.bang)) if (!g.phe) autoSide(s, { bang: Number(id) });
  for (const [id, m] of members(s)) if (!m.phe) autoSide(s, m.bang === null ? { nguoi: id } : { bang: m.bang });
}

/** Chọn phe lần đầu, từ tuần 3. Người trong bang theo bang. */
export function chooseSide(s: SeasonState, ai: SeasonWho, phe: SideId, now: number): SeasonError | null {
  advanceSeason(s, now);
  if (!sideStarted(s)) return "chua_toi_tuan";
  if ("nguoi" in ai && member(s, ai.nguoi).bang !== null) return "theo_bang";
  if ("bang" in ai ? guild(s, ai.bang).phe : member(s, ai.nguoi).phe) return "da_chon_phe";
  setSide(s, ai, phe, false);
  return null;
}

/** Giá của phản phái: mất một phần điểm mùa, danh tiếng về 0 nên đóng lại kỹ năng 2 và 3, mọi kỹ năng phe bị khóa một ngày. */
function turn(s: SeasonState, m: SeasonMember, phe: SideId, now: number): void {
  m.phe = phe;
  m.nghieng = 0;
  m.diem = Math.floor(m.diem * (1 - SEASON.defect.points));
  m.khoa = now + Math.round(SEASON.defect.lock / s.tocDo);
  m.phan++;
}

export function changeSide(s: SeasonState, ai: SeasonWho, now: number): SeasonError | null {
  advanceSeason(s, now);
  if (!sideStarted(s)) return "chua_toi_tuan";
  if ("nguoi" in ai && member(s, ai.nguoi).bang !== null) return "theo_bang";
  const it = "bang" in ai ? guild(s, ai.bang) : member(s, ai.nguoi);
  if (!it.phe) return "chua_chon_phe";
  if (it.phan >= SEASON.defect.times) return "het_luot_phan_phai";
  const phe: SideId = it.phe === "chinh" ? "ta" : "chinh";
  if ("bang" in ai) {
    const g = it as SeasonGuild;
    g.phe = phe;
    g.phan++;
    g.diem = Math.floor(g.diem * (1 - SEASON.defect.points));
    for (const [, m] of members(s)) if (m.bang === ai.bang) turn(s, m, phe, now);
  } else turn(s, it as SeasonMember, phe, now);
  s.tin.push({ loai: "phan_phai", nguoi: "nguoi" in ai ? ai.nguoi : null, bang: "bang" in ai ? ai.bang : null, phe });
  return null;
}

/** Kỹ năng phe đang mở của một người. Chỉ có tác dụng trong tuần 3 và 4. */
export function sideSkills(s: SeasonState, id: number, now: number): SideSkill[] {
  const m = s.nguoi[id];
  if (!m?.phe || now < m.khoa || !seasonPhase(s, now).co.chinhTa) return [];
  const lean = m.phe === "chinh" ? m.nghieng : -m.nghieng;
  return SIDES[m.phe].skills.filter((_, i) => i === 0 || lean >= SEASON.skillAt[i]!);
}

export function sideMods(s: SeasonState, id: number, now: number): Mods {
  const out: Mods = { ...NO_MODS };
  for (const k of sideSkills(s, id, now)) for (const [key, v] of Object.entries(k.mods)) out[key as keyof Mods] += v;
  return out;
}

/** Phần quân trọng thương được tính lại thành bị thương nhẹ sau một trận. */
export const sideHeal = (s: SeasonState, id: number, won: boolean, now: number): number => sideSkills(s, id, now).reduce((n, k) => n + k.heal[won ? 0 : 1], 0);

/** Thương vong sau khi tính luật mùa và kỹ năng phe: bớt người chết thành trọng thương, bớt trọng thương thành bị nhẹ. */
export function softened(c: Casualties, tyLeChet: number, heal: number): Casualties {
  if (tyLeChet === 1 && !heal) return c;
  const move = (from: Troops, to: Troops, part: number): [Troops, Troops] => {
    const cells = TROOP_IDS.flatMap((h) => from[h]), n = share(Math.round(countTroops(from) * Math.min(1, Math.max(0, part))), cells);
    const map = (q: Troops, sign: number): Troops => {
      const out = troopsOf("quyen", [0, 0, 0]);
      TROOP_IDS.forEach((h, i) => q[h].forEach((v, k) => (out[h][k] = v + sign * n[i * 3 + k]!)));
      return out;
    };
    return [map(from, -1), map(to, 1)];
  };
  const [chet, more] = move(c.chet, c.nang, 1 - tyLeChet), [nang, con] = move(more, c.con, heal);
  return { con, nang, chet, nhe: c.nhe + countTroops(more) - countTroops(nang) };
}

export interface SeasonEvent {
  loai: DeedId;
  nguoi: number;
  /** Người bị cướp, bị đánh bại */
  nan?: number;
  /** Nhà người bị cướp không đủ quân giữ, nên không tính là hạ được người đó */
  vang?: boolean;
  /** Cỡ việc: cấp trại, cấp tổng đàn mới; Nam - Bắc thì 2 là thắng, 1 là thua hoặc hòa. Bỏ trống là 1 */
  so?: number;
}

/** Ghi một việc vừa xảy ra: cộng điểm, nghiêng danh tiếng, treo hoặc trả thưởng truy nã. */
export function seasonEvent(s: SeasonState, e: SeasonEvent, now: number): void {
  advanceSeason(s, now);
  if (s.moc >= AWARDED) return;
  const d = SEASON_DEEDS[e.loai], m = member(s, e.nguoi), day = Math.floor(Math.max(0, elapsed(s, now)) / DAY);
  if (m.ngay !== day) { m.ngay = day; m.dem = {}; delete m.gap; delete m.thuong; }
  if (counts(m, e, d.daily)) {
    const points = Math.ceil(d.points * clean(e.so, d.max));
    lean(m, d.lean);
    if (e.loai === "nam_bac") m.tran += points;
    gain(s, m, points);
  }
  if (e.loai === "cuop") raid(s, e.nguoi, m, now);
  // Thắng quân, giữ được nhà hay phá được nhà của người bị truy nã đều tính là hạ được người đó
  if ((e.loai === "ha_quan" || e.loai === "thu_thang" || e.loai === "cuop") && e.nan !== undefined && !e.vang) hunt(s, e.nguoi, m, e.nan, now);
}

/** Việc này còn được tính không, hay hôm nay đã làm quá nhiều rồi. */
function counts(m: SeasonMember, e: SeasonEvent, daily: number): boolean {
  if (e.nan !== undefined) {
    const key = `${e.loai}:${e.nan}`, met = (m.gap ??= {})[key] ?? 0;
    if (met >= SEASON.sameFoe) return false;
    m.gap[key] = met + 1;
  }
  const n = m.dem[e.loai] ?? 0;
  if (n >= daily) return false;
  m.dem[e.loai] = n + 1;
  return true;
}

function lean(m: SeasonMember, by: number): void {
  m.nghieng = Math.max(-SEASON.lean, Math.min(SEASON.lean, Math.round((m.nghieng + by) * 1000) / 1000));
}

function gain(s: SeasonState, m: SeasonMember, points: number): void {
  m.diem += points;
  if (m.bang !== null) guild(s, m.bang).diem += points;
  if (m.phe) s.diemPhe[m.phe] += points;
}

/** Việc của cả bang: chiếm và giữ danh sơn, cửa ải, luyện thành bí kíp. Mỗi danh sơn (`noi`) mỗi tối chỉ cho một bang điểm chiếm một lần, để hai bang không nhường qua nhường lại. */
export function seasonGuildEvent(s: SeasonState, e: { loai: GuildDeedId; bang: number; so?: number; noi?: number }, now: number): void {
  advanceSeason(s, now);
  if (s.moc >= AWARDED) return;
  const d = SEASON_GUILD_DEEDS[e.loai], g = guild(s, e.bang), points = Math.round(d.points * clean(e.so, d.max));
  if (e.loai === "chiem_danh_son" && e.noi !== undefined) {
    const ngay = vnDay(now), noi = g.chiem?.ngay === ngay ? g.chiem.noi : [];
    if (noi.includes(e.noi)) return;
    g.chiem = { ngay, noi: [...noi, e.noi] };
  }
  g.diem += points;
  if (g.phe) s.diemPhe[g.phe] += points;
}

function raid(s: SeasonState, id: number, m: SeasonMember, now: number): void {
  const B = SEASON.bounty;
  m.cuop = [...m.cuop.filter((t) => (now - t) * s.tocDo < B.window), now].slice(-20);
  if (m.cuop.length < B.raids) return;
  const thuong = Math.round(Math.min(B.max, B.base + B.more * (m.cuop.length - B.raids)) * seasonRules(s.luat).thuongTruyNa);
  const den = now + Math.round(B.expire / s.tocDo), old = s.truyNa.find((b) => b.nguoi === id);
  if (old) Object.assign(old, { thuong: Math.max(old.thuong, thuong), den, lan: m.cuop.length });
  else s.truyNa.push({ nguoi: id, thuong, den, lan: m.cuop.length });
  s.tin.push({ loai: "truy_na", nguoi: id, thuong });
}

/** Những bang người này đã ở trong 24 giờ qua. */
const lately = (s: SeasonState, m: SeasonMember, now: number): number[] =>
  [...(m.bang === null ? [] : [m.bang]), ...(m.cu ?? []).filter(([, luc]) => (now - luc) * s.tocDo < DAY).map(([bang]) => bang)];

/** Hạ người bị truy nã thì nhận thưởng. Người đang hoặc vừa cùng bang trong 24 giờ không được nhận, để khỏi tự dàn cảnh. */
function hunt(s: SeasonState, id: number, m: SeasonMember, target: number, now: number): void {
  const b = s.truyNa.find((k) => k.nguoi === target), t = s.nguoi[target];
  if (!b || !t || target === id) return;
  const theirs = lately(s, t, now);
  if (lately(s, m, now).some((g) => theirs.includes(g))) return;
  const again = m.san.includes(target), got = m.thuong ?? 0, so = Math.min(SEASON.bounty.daily - got, Math.round(b.thuong * (again ? SEASON.bounty.again : 1)));
  if (!again) m.san.push(target);
  t.cuop = [];
  s.truyNa = s.truyNa.filter((k) => k !== b);
  if (so > 0) {
    m.thuong = got + so;
    lean(m, SEASON.bounty.lean);
    s.tin.push({ loai: "danh_vong", nguoi: id, so, ke: target });
  }
  s.tin.push({ loai: "go_truy_na", nguoi: target, boi: id });
}

/** Báo danh sơn trung tâm vừa đổi chủ. null = không ai giữ. Gọi cả trước giờ luận kiếm, để người đang giữ được tính ngay khi mở trận. */
export function holdPeak(s: SeasonState, id: number | null, now: number): void {
  advanceSeason(s, now);
  if (s.moc === FINAL_OPEN) countPeak(s, now);
  const bang = id === null ? null : member(s, id).bang;
  s.dinh.ai = id === null ? null : bang === null ? `n${id}` : `b${bang}`;
  s.dinh.tu = now;
}

function countPeak(s: SeasonState, now: number): void {
  const { ai, tu, tich } = s.dinh;
  if (ai) tich[ai] = (tich[ai] ?? 0) + Math.max(0, now - tu);
  s.dinh.tu = now;
}

const topOf = (list: [number, SeasonMember][], by: (m: SeasonMember) => number): number | null => {
  let best: number | null = null, most = 0;
  for (const [id, m] of list) if (by(m) > most) { most = by(m); best = id; }
  return best;
};

/** Bên giữ đỉnh lâu nhất thắng. Bang thắng thì người nhiều điểm mùa nhất trong bang lên ngôi, chỉ xét ai đã ở bang từ lúc mở luận kiếm. Không ai giữ thì lấy người đầu bảng. */
function crown(s: SeasonState): void {
  const all = members(s), open = seasonTime(s, SEASON.finalOpen);
  const pool = (key: string) => all.filter(([id, m]) => (key === `b${m.bang}` && (m.vao ?? 0) <= open) || key === `n${id}`);
  const score = (key: string) => (key[0] === "b" ? s.bang[Number(key.slice(1))]?.diem : s.nguoi[Number(key.slice(1))]?.diem) ?? 0;
  const ranked = Object.keys(s.dinh.tich).filter((k) => s.dinh.tich[k]! > 0 && pool(k).length).sort((a, b) => s.dinh.tich[b]! - s.dinh.tich[a]! || score(b) - score(a) || (a < b ? -1 : 1));
  const list = ranked.length ? pool(ranked[0]!) : all;
  s.minhChu = topOf(list, (m) => m.diem + 1);
  if (s.minhChu !== null) s.tin.push({ loai: "minh_chu", nguoi: s.minhChu });
}

export const seasonProfile = (s: SeasonState, id: number): SeasonProfile => s.hoSo[id] ?? { danhHieu: [], trangPhuc: [], mac: null, deo: null };

function award(s: SeasonState): void {
  const all = members(s).filter(([, m]) => m.diem >= SEASON.joined);
  const give = (id: number | null, ma: TitleId) => {
    if (id === null) return;
    const h = (s.hoSo[id] = seasonProfile(s, id)), costume = SEASON_TITLES[ma].costume;
    h.danhHieu.push({ ma, mua: s.so });
    h.deo ??= ma;
    if (costume && !h.trangPhuc.includes(costume)) h.trangPhuc.push(costume);
    s.tin.push({ loai: "danh_hieu", nguoi: id, ma });
  };
  give(s.minhChu, "minh_chu");
  seasonBoard(s, "nguoi").filter((r) => r.diem >= SEASON.joined).slice(0, 10).forEach((r) => give(r.id, r.hang === 1 ? "de_nhat" : "cao_thu"));
  const first = seasonBoard(s, "bang")[0];
  if (first && first.diem > 0) for (const [id, m] of all) if (m.bang === first.id) give(id, "bang_nhat");
  give(topOf(all, (m) => (m.phe === "chinh" ? m.nghieng : 0)), "dai_hiep");
  give(topOf(all, (m) => (m.phe === "ta" ? -m.nghieng : 0)), "ma_dau");
  give(topOf(all, (m) => m.san.length), "than_bo");
  give(topOf(all, (m) => m.tran), "chien_than");
  for (const [id] of all) give(id, "giang_ho");
}

/** Minh Chủ chọn luật mùa sau. Không chọn lại đúng luật của mùa này. */
export function chooseRule(s: SeasonState, id: number, luat: SeasonRuleId, now: number): SeasonError | null {
  advanceSeason(s, now);
  if (s.minhChu === null || id !== s.minhChu) return "khong_phai_minh_chu";
  if (s.luatSau || s.moc >= RULE_DONE) return "het_han";
  if (!SEASON_RULE_IDS.includes(luat) || luat === s.luat) return "luat_khong_hop_le";
  setRule(s, luat, id);
  return null;
}

function setRule(s: SeasonState, luat: SeasonRuleId, boi: number | null): void {
  s.luatSau = luat;
  s.tin.push({ loai: "luat", luat, boi });
}

/** Đổi trang phục, danh hiệu đang đeo. null = cởi ra. Chỉ dùng được thứ mình có. */
export function wear(s: SeasonState, id: number, o: { mac?: CostumeId | null; deo?: TitleId | null }): SeasonError | null {
  const h = seasonProfile(s, id);
  if (o.mac && !h.trangPhuc.includes(o.mac)) return "khong_co";
  if (o.deo && !h.danhHieu.some((d) => d.ma === o.deo)) return "khong_co";
  s.hoSo[id] = { ...h, mac: o.mac === undefined ? h.mac : o.mac, deo: o.deo === undefined ? h.deo : o.deo };
  return null;
}

export interface SeasonRow { hang: number; id: number; diem: number; phe: SideId | null }

export function seasonBoard(s: SeasonState, loai: "nguoi" | "bang"): SeasonRow[] {
  const alive = new Set(Object.values(s.nguoi).map((m) => m.bang));
  const list = Object.entries(s[loai]).map(([id, x]) => ({ hang: 0, id: Number(id), diem: x.diem, phe: x.phe })).filter((r) => loai === "nguoi" || alive.has(r.id));
  list.sort((a, b) => b.diem - a.diem || a.id - b.id);
  list.forEach((r, i) => (r.hang = i + 1));
  return list;
}

export const SEASON_KEEPS = ["tai_khoan", "ten", "phai", "hiep_khach", "vo_hoc", "danh_hieu", "trang_phuc", "thanh_vien_bang", "bao_cao"] as const;
/** vo_hoc giữ lại, trừ Tuyệt học của mùa. Danh sơn và cửa ải trả về cho lính gác. */
export const SEASON_WIPES = ["cong_trinh", "quan", "thuong_binh", "tai_nguyen", "danh_vong", "nghien_cuu", "bay", "tuyet_hoc", "kinh_mach", "viec_ky_nhan", "bi_kip", "danh_son", "cua_ai"] as const;

/** Kế hoạch chuyển mùa. Máy chủ làm theo: xóa mọi thứ trong xoa, giữ mọi thứ trong giu, rồi thay trạng thái mùa bằng muaSau. */
export interface SeasonResetPlan {
  muaCu: number;
  giu: readonly (typeof SEASON_KEEPS)[number][];
  xoa: readonly (typeof SEASON_WIPES)[number][];
  /** Hiệp khách giữ lại nhưng về cấp này */
  capHiepKhach: 1;
  minhChu: number | null;
  /** Bảng cuối mùa, để ghi vào sử sách */
  hangNguoi: SeasonRow[];
  hangBang: SeasonRow[];
  /** Thành viên từng bang được giữ nguyên */
  bang: { id: number; nguoi: number[] }[];
  muaSau: SeasonState;
}

/** Khép lại một mùa. start là giờ bắt đầu mùa mới. Phe, danh tiếng, điểm và truy nã đều làm lại từ đầu. */
export function endSeason(s: SeasonState, now: number, start: number = now): SeasonResetPlan {
  advanceSeason(s, now);
  const all = members(s), next = createSeason(start, { so: s.so + 1, tocDo: s.tocDo, luat: s.luatSau, hoSo: structured(s.hoSo) });
  for (const [id, m] of all) seasonJoin(next, id, m.bang, start);
  return {
    muaCu: s.so, giu: SEASON_KEEPS, xoa: SEASON_WIPES, capHiepKhach: 1, minhChu: s.minhChu,
    hangNguoi: seasonBoard(s, "nguoi").slice(0, 20), hangBang: seasonBoard(s, "bang").slice(0, 10),
    bang: seasonBoard(s, "bang").map(({ id }) => ({ id, nguoi: all.filter(([, m]) => m.bang === id).map(([k]) => k) })),
    muaSau: next,
  };
}
const structured = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Người vào trễ xây nhanh hơn, từ 1 tới 3 lần, tới khi bằng mức trung vị của server. */
export function catchUp(capTongDan: number, trungVi: number): number {
  const { max, gap } = SEASON.catchUp, d = trungVi - capTongDan;
  return d > 0 ? 1 + (max - 1) * Math.min(1, d / gap) : 1;
}

export function medianLevel(caps: readonly number[]): number {
  if (!caps.length) return 1;
  const a = [...caps].sort((x, y) => x - y), i = a.length >> 1;
  return a.length % 2 ? a[i]! : (a[i - 1]! + a[i]!) / 2;
}

export interface SeasonViewRow extends SeasonRow { ten: string; toi: boolean; deo: TitleId | null }

/** Những gì giao diện mùa giải cần, đã gồm tên. */
export interface SeasonView {
  so: number;
  batDau: number;
  tocDo: number;
  pha: SeasonPhase;
  luat: SeasonRuleId | null;
  luatSau: SeasonRuleId | null;
  toi: (Pick<SeasonMember, "phe" | "nghieng" | "diem" | "khoa" | "phan"> & SeasonProfile & {
    hang: number;
    bang: string | null;
    /** Được quyền chọn phe, phản phái: người riêng lẻ hoặc bang chủ */
    quyen: boolean;
    /** Lượt phản phái còn lại */
    conPhan: number;
    /** Số kỹ năng phe đang dùng được */
    kyNang: number;
  }) | null;
  phe: Record<SideId, { nguoi: number; diem: number }>;
  truyNa: (SeasonBounty & { ten: string; phe: SideId | null; toi: boolean })[];
  hangNguoi: SeasonViewRow[];
  hangBang: SeasonViewRow[];
  minhChu: { id: number; ten: string; toi: boolean } | null;
  /** Đang chờ Minh Chủ chọn luật tới giờ này */
  hanChonLuat: number | null;
  /** Trận luận kiếm: ai đã giữ đỉnh bao lâu, ai đang giữ */
  luanKiem: { ten: string; ms: number; giu: boolean }[];
}

export interface SeasonNames { nguoi: (id: number) => string; bang: (id: number) => string }

export function seasonView(s: SeasonState, viewer: { id: number | null; bangChu?: boolean }, ten: SeasonNames, now: number): SeasonView {
  const me = viewer.id === null ? undefined : s.nguoi[viewer.id], board = seasonBoard(s, "nguoi"), all = members(s);
  const row = (r: SeasonRow): SeasonViewRow => ({ ...r, ten: ten.nguoi(r.id), toi: r.id === viewer.id, deo: s.hoSo[r.id]?.deo ?? null });
  const mine = board.find((r) => r.id === viewer.id);
  const side = (p: SideId) => ({ nguoi: all.filter(([, m]) => m.phe === p).length, diem: s.diemPhe[p] });
  const top = board.slice(0, 20).map(row);
  if (mine && mine.hang > 20) top.push(row(mine));
  const peak = { ...s.dinh.tich };
  if (s.moc === FINAL_OPEN && s.dinh.ai) peak[s.dinh.ai] = (peak[s.dinh.ai] ?? 0) + Math.max(0, now - s.dinh.tu);
  const g = me && me.bang !== null ? s.bang[me.bang] : undefined;
  return {
    so: s.so, batDau: s.batDau, tocDo: s.tocDo, pha: seasonPhase(s, now), luat: s.luat, luatSau: s.luatSau,
    toi: me && viewer.id !== null ? {
      phe: me.phe, nghieng: me.nghieng, diem: me.diem, khoa: me.khoa, phan: me.phan, ...seasonProfile(s, viewer.id), hang: mine?.hang ?? 0,
      bang: me.bang === null ? null : ten.bang(me.bang), quyen: me.bang === null || !!viewer.bangChu, conPhan: Math.max(0, SEASON.defect.times - (g ?? me).phan), kyNang: sideSkills(s, viewer.id, now).length,
    } : null,
    phe: { chinh: side("chinh"), ta: side("ta") },
    truyNa: [...s.truyNa].sort((a, b) => b.thuong - a.thuong || a.nguoi - b.nguoi).map((b) => ({ ...b, ten: ten.nguoi(b.nguoi), phe: s.nguoi[b.nguoi]?.phe ?? null, toi: b.nguoi === viewer.id })),
    hangNguoi: top,
    hangBang: seasonBoard(s, "bang").slice(0, 10).map((r) => ({ ...r, ten: ten.bang(r.id), toi: r.id === me?.bang, deo: null })),
    minhChu: s.minhChu === null ? null : { id: s.minhChu, ten: ten.nguoi(s.minhChu), toi: s.minhChu === viewer.id },
    hanChonLuat: s.minhChu !== null && !s.luatSau && s.moc >= FINAL_CLOSE && s.moc < RULE_DONE ? seasonTime(s, SEASON.pickRule) : null,
    luanKiem: Object.entries(peak).map(([k, ms]) => ({ ten: (k[0] === "b" ? ten.bang : ten.nguoi)(Number(k.slice(1))), ms, giu: k === s.dinh.ai })).sort((a, b) => b.ms - a.ms),
  };
}
