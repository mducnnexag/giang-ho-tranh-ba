import { BASE_ID, MAX_SLOTS, arenaView, armyInArea, carriesScroll, chatFor, countTroops, duelView, guildList, guildOf, kindOf, memberOf, nightView, pointInArea, ralliesOf, roleCan, scrollView, seasonView, troopsOf, type Area, type ArenaViewData, type Army, type ArmyState, type Camp, type ChatLine, type CostumeId, type DuelView, type Economy, type Guild, type GuildBrief, type HelpJob, type HeroId, type MartialState, type MeridianState, type NightView, type Point, type Rally, type Realm, type Report, type Scout, type ScrollEvent, type ScrollView, type SeasonView, type SectId, type SitesState, type Tiers, type TroopId } from "@giang-ho/core";
import type { ErrorCode } from "./index";

/** Chọn ra đúng những gì một người được thấy. Dùng chung cho máy chủ thật và bản chơi thử. */

export interface Me {
  id: number;
  name: string;
  sect: SectId;
  base: Point;
  eco: Economy;
  /** Tổng đàn được bảo hộ tới giờ này, và bảo hộ người mới (cả quân lẫn nhà) */
  bao: number;
  moi: number;
  /** Bẫy đã nổ, tới những giờ này mới đặt được cái thay thế */
  nap: number[];
  /** Thám tử đang đi */
  tham: Scout[];
  /** Võ học và kinh mạch */
  vo: MartialState;
  mach: MeridianState;
}

export interface BaseView {
  id: number;
  name: string;
  sect: SectId;
  x: number;
  z: number;
  cap: number;
  /** Không ai đánh được tới giờ này. 0 = không */
  bao: number;
  /** Trang phục mùa đang mặc. Không mặc thì không gửi */
  mac?: CostumeId;
}

export interface ArmyView {
  id: number;
  owner: number;
  slot: number;
  name: string;
  sect: SectId;
  state: ArmyState;
  path: Point[];
  t0: number;
  speed: number;
  he: TroopId;
  /** Đang đuổi hoặc đang đánh ai */
  muc: number | null;
  thua: boolean;
  /** Chủ tướng, để vẽ */
  tuong: HeroId | null;
  /** Trang phục mùa của chủ quân. Không mặc thì không gửi */
  mac?: CostumeId;
  /** Quân người khác: chỉ biết khoảng */
  khoang?: [number, number];
  /** Quân của mình: con số chính xác theo bậc, và người đồng hành */
  quan?: Tiers;
  dong?: HeroId | null;
  /** Hội quân có phần của mình: ai góp đạo quân số mấy, và hiệp khách nào của mình đang đi trong đó */
  doi?: [owner: number, slot: number][];
  ban?: HeroId[];
  /** Quân của mình đi lấy tàn quyển: 0 = đang trên đường, còn lại = giờ lấy xong */
  lay?: number;
}

/** Danh bạ: tên, phái, chỗ ở và bang của mọi người. Chỉ gồm thứ ai phóng nhỏ bản đồ cũng thấy */
export type PersonView = [id: number, name: string, sect: SectId, x: number, z: number, bang: number | null];

/** Phần bang hội của riêng một người. bang = null là chưa vào bang nào */
export interface GuildView {
  /** Đơn xin và lời mời chỉ gửi cho người có quyền duyệt */
  bang: Guild | null;
  nho: HelpJob[];
  hoi: Rally[];
  /** Người cùng bang đang online. Người ngoài bang thì không cho biết */
  online: number[];
}

export interface TrapView { id: number; x: number; z: number; het: number; cuaToi: boolean }

/** Một lần luận võ, nhìn từ đạo quân số `doi` của mình. Thế của địch bị giấu tới khi ngã ngũ */
export interface LuanView { doi: number; ten: string; view: DuelView }

/** Một bên trong trận đánh: mã, đang đánh ai, còn bao nhiêu phần quân (0-1), nội lực (0-1), vừa tung tuyệt kỹ */
export type BattleView = [id: number, muc: number | null, con: number, noi: number, chieu: 0 | 1];

/** Tin máy chủ gửi xuống. */
export type ServerMessage =
  /** thucTu = máy chủ thức dậy lúc nào, để biết nó có ngủ giữa chừng không. gioChien chỉ có khi máy chủ mở khung tranh đoạt khác 20:00-22:00 */
  | { t: "chao"; n: number; gioMayChu: number; phienBan: number; online: number; thucTu: number; toi: Me | null; gioChien?: [from: number, to: number] }
  | { t: "online"; online: number; cungBang: number[] }
  /** Toàn bộ những gì có trong vùng đang nhìn, thay cho dữ liệu cũ. Đồ của mình thì luôn có */
  | { t: "khuVuc"; nha: BaseView[]; quan: ArmyView[]; trai: Camp[]; bay: TrapView[]; tran: BattleView[] }
  | { t: "thayDoi"; nha?: BaseView[]; quan?: ArmyView[]; trai?: Camp[]; bay?: TrapView[]; xoa?: number[]; tran?: BattleView[] }
  /** Kinh tế, bảo hộ của mình vừa đổi. Client tự chạy economy.ts để đếm giờ từ đây */
  | { t: "toi"; toi: Me }
  | { t: "baoCao"; bao: Report[] }
  /**
   * Tình hình bí kíp, gửi cho mọi người mỗi khi đổi. Người giữ thường ở ngoài vùng nhìn nên gửi kèm tên, và chỗ tổng đàn đang giữ.
   * phe = tên các phe trên bảng điểm, toi = phe của người nhận, moi = những chuyện vừa xảy ra
   */
  | { t: "biKip"; sach: ScrollView; ten: Record<number, string>; phe: Record<number, string>; toi: number; nha: Point | null; moi: ScrollEvent[] }
  /** Lời nhắn hiện ngay trên màn hình: của người quản trị, hoặc chuyện lớn trong giang hồ */
  | { t: "bao"; noiDung: string }
  /** Mùa giải nhìn từ phía mình. cho = tổng đàn của những người đang bị truy nã, để tìm trên bản đồ */
  | { t: "mua"; mua: SeasonView; cho: [player: number, x: number, z: number][] }
  /** Chiến trường Nam - Bắc. Đang có trận thì mỗi giây một tin, chỉ gửi cho người trong trận và người đang xem */
  | { t: "san"; san: ArenaViewData }
  /** Mọi lần luận võ mình đang có phần, thay cho danh sách cũ. Chỉ gửi cho hai bên */
  | { t: "luanVo"; luan: LuanView[] }
  | ({ t: "bang" } & GuildView)
  | { t: "dsBang"; ds: GuildBrief[] }
  /** Người mới, người vừa dời nhà hoặc vừa đổi bang */
  | { t: "nguoi"; ds: PersonView[] }
  /** Tin chat mới. moi = true thì thay hết những kênh có trong tin này */
  | { t: "tin"; theGioi?: readonly ChatLine[]; bang?: readonly ChatLine[]; moi?: true }
  /** Danh sơn, cửa ải vừa đổi */
  | { t: "diem"; diem: SitesState }
  | { t: "dem"; dem: NightView }
  | { t: "xong"; n: number }
  | { t: "loi"; n: number | null; ma: ErrorCode };

export const meView = (r: Realm, id: number): Me => {
  const { name, sect, base, eco, bao, moi, nap = [], vo, mach } = r.players.get(id)!;
  return { id, name, sect, base, eco, bao, moi, nap, tham: r.scouts.filter((s) => s.owner === id), vo, mach };
};

const costume = (r: Realm, id: number): { mac?: CostumeId } => {
  const mac = r.season?.hoSo[id]?.mac;
  return mac ? { mac } : {};
};

export const baseView = (r: Realm, id: number): BaseView => {
  const p = r.players.get(id)!;
  return { id, name: p.name, sect: p.sect, x: p.base[0], z: p.base[1], cap: p.eco.cap.tong_dan, bao: Math.max(p.bao, p.moi), ...costume(r, id) };
};

const STEPS = [0, 100, 250, 500, 1000, 2500, 5000, 10_000, 25_000, 50_000];
/** Chỉ cho đối thủ biết khoảng, muốn biết chính xác thì phải do thám. */
export const roughly = (n: number): [number, number] => {
  const i = STEPS.filter((s) => n >= s).length - 1;
  return [STEPS[i]!, STEPS[i + 1] ?? STEPS[i]! * 2];
};

function armyView(r: Realm, a: Army, me: number): ArmyView {
  const lead = a.phan[0]!, p = r.players.get(a.owner)!, mine = a.phan.some((x) => x.owner === me);
  const base = { id: a.id, owner: a.owner, slot: a.slot, name: p.name, sect: p.sect, state: a.state, path: a.path, t0: a.t0, speed: a.speed, he: lead.he, muc: a.muc, thua: a.thua, tuong: lead.tuong[0], ...costume(r, a.owner) };
  if (mine) return { ...base, quan: a.phan.reduce<Tiers>((s, x) => [s[0] + x.quan[0], s[1] + x.quan[1], s[2] + x.quan[2]], [0, 0, 0]), dong: lead.tuong[1],
    ...(a.phan.length > 1 && { doi: a.phan.map((x): [number, number] => [x.owner, x.slot]), ban: a.phan.find((x) => x.owner === me)!.tuong.filter((h) => h !== null) }), ...(a.lay && { lay: r.night.grabs.find((g) => g.army === a.id)?.done ?? 0 }) };
  return { ...base, khoang: roughly(a.phan.reduce((s, x) => s + countTroops(troopsOf(x.he, x.quan)), 0)) };
}

/** Mục tiêu này là của mình: tổng đàn mình, quân có phần mình, hoặc danh sơn bang mình giữ */
const isMine = (r: Realm, me: number, id: number | null): boolean =>
  id !== null && (id === BASE_ID + me || (kindOf(id) === "quan" && !!r.armies.get(id)?.phan.some((p) => p.owner === me)) || r.holds(me, id));

/** Thấy quân trong vùng nhìn, quân mình ở bất cứ đâu, quân đang kéo tới đánh mình, và đạo quân mang bí kíp. */
const seesArmy = (r: Realm, a: Army, me: number, area: Area | null): boolean =>
  a.phan.some((p) => p.owner === me) || isMine(r, me, a.muc) || carriesScroll(r.scroll, a.id) || (!!area && armyInArea(a, area));

/**
 * Người này có thể đang thấy đạo quân vừa đi khuất hay vừa biến mất không. Chỉ khi đó mới báo xóa, nếu không thì ai cũng
 * biết quân ở xa vừa động. Chưa có dấu nào (máy chủ vừa thức) thì cứ báo cho chắc.
 */
const sawArmy = (r: Realm, id: number, me: number, area: Area | null): boolean =>
  r.news.dau.get(id)?.some((d) => d.sach || d.ai.includes(me) || (!!area && armyInArea(d, area))) ?? true;

const trapViews = (r: Realm, me: number): TrapView[] => r.visibleTraps(me).map(({ id, x, z, het, owner }) => ({ id, x, z, het, cuaToi: owner === me }));

const round = (x: number) => Math.round(x * 1000) / 1000;
function battleViews(r: Realm, me: number, area: Area | null): BattleView[] {
  if (!r.fighting) return [];
  const all = r.battlers(), mine = all.filter((b) => isMine(r, me, b.id)), foes = new Set(mine.map((b) => b.muc));
  return all.filter((b) => mine.includes(b) || foes.has(b.id) || isMine(r, me, b.muc) || (area && pointInArea(b.at, area)))
    .map((b) => [b.id, b.muc, round(b.f.n / b.f.n0), round(Math.min(1, b.f.noi / 1000)), r.news.chieu.has(b.id) ? 1 : 0]);
}

export const seasonMessage = (r: Realm, me: number, now: number): ServerMessage[] =>
  r.season ? [{ t: "mua", mua: seasonView(r.season, { id: me, bangChu: r.leads(me) !== null }, { nguoi: (id) => r.players.get(id)?.name ?? "", bang: (id) => r.guilds.guilds[id]?.name ?? "" }, now), cho: r.season.truyNa.map((b) => [b.nguoi, ...r.players.get(b.nguoi)!.base]) }] : [];

/** Đang có trận thì bỏ kết quả trận trước cho nhẹ, vì tin này gửi mỗi giây. */
export function arenaMessage(r: Realm, me: number): ServerMessage {
  const san = arenaView(r.arena, me);
  return { t: "san", san: san.tran ? { ...san, ketQua: null } : san };
}

/** Mùa giải và chiến trường: chỉ gửi khi có đổi, và chỉ cho người liên quan. */
function seasonUpdates(r: Realm, me: number, watching: boolean): ServerMessage[] {
  const n = r.news, out: ServerMessage[] = [];
  if (n.muaChung || n.mua.has(me)) out.push(...seasonMessage(r, me, r.luc));
  if (n.sanChung || n.san.has(me) || (n.sanNhip && (watching || r.arena.tran?.quan.some((u) => u.nguoi === me)))) out.push(arenaMessage(r, me));
  for (const [ai, noiDung] of n.loa) if (ai === null || ai === me) out.push({ t: "bao", noiDung });
  return out;
}

export function duelViews(r: Realm, me: number): LuanView[] {
  const owner = (army: number) => Math.floor(army / MAX_SLOTS);
  return r.duels.flatMap((d) => {
    const toi = d.ben.find((b) => owner(b.id) === me), dich = d.ben.find((b) => b !== toi)!;
    return toi ? [{ doi: toi.id % MAX_SLOTS, ten: r.players.get(owner(dich.id))!.name, view: duelView(d, toi.id) }] : [];
  });
}

export const personView = (r: Realm, id: number): PersonView => {
  const p = r.players.get(id)!;
  return [id, p.name, p.sect, p.base[0], p.base[1], r.guildId(id)];
};

export const guildmatesOnline = (r: Realm, me: number, online: ReadonlySet<number>): number[] => guildOf(r.guilds, me)?.members.filter((m) => online.has(m.id)).map((m) => m.id) ?? [];

export function guildView(r: Realm, me: number, online: ReadonlySet<number>): ServerMessage & { t: "bang" } {
  const g = guildOf(r.guilds, me), role = memberOf(r.guilds, me)?.role, open = !!role && roleCan(role, "duyet");
  return {
    t: "bang", bang: g && { ...g, requests: open ? g.requests : [], invites: open ? g.invites : [] },
    nho: g ? r.guilds.help.filter((h) => h.guild === g.id) : [], hoi: g ? ralliesOf(r.rallies, g.id) : [], online: guildmatesOnline(r, me, online),
  };
}

/** Mọi thứ không theo vùng nhìn, gửi một lần ngay sau lời chào. */
export function welcome(r: Realm, me: number, online: ReadonlySet<number>): ServerMessage[] {
  const guild = r.guildId(me);
  return [
    { t: "baoCao", bao: r.reports.get(me) ?? [] },
    ...seasonMessage(r, me, r.luc),
    arenaMessage(r, me),
    { t: "luanVo", luan: duelViews(r, me) },
    scrollMessage(r, me),
    { t: "nguoi", ds: [...r.players.keys()].map((id) => personView(r, id)) },
    guildView(r, me, online),
    { t: "dsBang", ds: guildList(r.guilds, me) },
    { t: "tin", moi: true, theGioi: chatFor(r.chat, null).the_gioi, bang: chatFor(r.chat, guild).bang },
    { t: "diem", diem: r.sites },
    { t: "dem", dem: nightView(r.night) },
  ];
}

export function snapshot(r: Realm, me: number, area: Area | null): ServerMessage {
  return {
    t: "khuVuc",
    nha: [...r.players.values()].filter((p) => p.id === me || (area && pointInArea(p.base, area))).map((p) => baseView(r, p.id)),
    quan: [...r.armies.values()].filter((a) => seesArmy(r, a, me, area)).map((a) => armyView(r, a, me)),
    trai: area ? [...r.camps.values()].filter((c) => pointInArea([c.x, c.z], area)) : [],
    bay: trapViews(r, me),
    tran: battleViews(r, me, area),
  };
}

export function scrollMessage(r: Realm, me: number, moi: ScrollEvent[] = []): ServerMessage {
  const sach = scrollView(r.scroll), who = [sach.owner, sach.grab?.owner, ...moi.flatMap((e) => ("owner" in e ? [e.owner] : "from" in e ? [e.from, "unit" in e ? e.unit?.owner : null] : "unit" in e ? [e.unit.owner] : []))];
  const sides = [...Object.keys(sach.points).map(Number), ...(sach.side === null ? [] : [sach.side]), ...sach.learned.map((l) => l.side)];
  return {
    t: "biKip", sach, moi, toi: r.scrollSide(me),
    ten: Object.fromEntries(who.flatMap((id) => { const p = r.players.get(id ?? -1); return p ? [[p.id, p.name]] : []; })),
    phe: Object.fromEntries(sides.map((s) => [s, r.scrollSideName(s)])),
    nha: sach.phase === "giu" ? r.players.get(sach.owner!)!.base : null,
  };
}

/** Những tin một người cần nhận sau lần thay đổi vừa rồi. Rỗng nếu không có gì liên quan tới họ. watching = đang mở màn chiến trường. */
export function updates(r: Realm, me: number, area: Area | null, online: ReadonlySet<number> = new Set(), watching = false): ServerMessage[] {
  // Mùa mới: mọi thứ đều khác, gửi lại từ đầu
  if (r.news.lai) return [{ t: "toi", toi: meView(r, me) }, snapshot(r, me, area), ...welcome(r, me, online), ...r.news.loa.filter(([ai]) => ai === null || ai === me).map(([, noiDung]): ServerMessage => ({ t: "bao", noiDung }))];
  const news = r.news, out: ServerMessage[] = [], quan: ArmyView[] = [], xoa: number[] = [];
  for (const id of news.quan) {
    const a = r.armies.get(id);
    if (a && seesArmy(r, a, me, area)) quan.push(armyView(r, a, me));
    else if (sawArmy(r, id, me, area)) xoa.push(id);
  }
  const nha = [...news.nha].filter((id) => id === me || (area && pointInArea(r.players.get(id)!.base, area))).map((id) => baseView(r, id));
  // Tổng đàn dời khỏi vùng nhìn thì cũng phải báo, nếu không người xem còn thấy nhà cũ
  const moved = news.doi.filter(([id, cu]) => area && pointInArea(cu, area) && !nha.some((b) => b.id === id)).map(([id]) => BASE_ID + id);
  // Trại vừa dời: gửi cả khi chỗ mới nằm ngoài vùng nhìn, để trại cũ biến mất
  const trai = [...news.trai].map((id) => r.camps.get(id)!);
  const change = {
    ...(nha.length && { nha }), ...(quan.length && { quan }), ...(trai.length && { trai }),
    ...((xoa.length || moved.length) && { xoa: [...xoa, ...moved] }),
    ...(news.bay.has(me) && { bay: trapViews(r, me) }), ...(news.nhip && { tran: battleViews(r, me, area) }),
  };
  if (Object.keys(change).length) out.push({ t: "thayDoi", ...change });
  if (news.toi.has(me)) out.push({ t: "toi", toi: meView(r, me) });
  const bao = news.baoCao.filter(([id]) => id === me).map(([, b]) => b);
  if (bao.length) out.push({ t: "baoCao", bao });
  if (news.sach || news.doiBang.has(me)) out.push(scrollMessage(r, me, news.suSach)); // đổi bang là đổi phe giữ sách
  out.push(...seasonUpdates(r, me, watching));
  if (news.luan.has(me)) out.push({ t: "luanVo", luan: duelViews(r, me) });
  const people = new Set([...news.nha, ...news.doiBang]), guild = r.guildId(me);
  if (people.size) out.push({ t: "nguoi", ds: [...people].map((id) => personView(r, id)) });
  if (news.bang.has(me)) out.push(guildView(r, me, online));
  if (news.dsBang.has(me)) out.push({ t: "dsBang", ds: guildList(r.guilds, me) });
  // Vừa vào bang thì nhận cả kênh bang, vừa rời thì kênh bang trống
  const joined = news.doiBang.has(me);
  if (joined) out.push({ t: "tin", moi: true, bang: chatFor(r.chat, guild).bang });
  const theGioi = news.tin.filter((x) => x.bang === null).map((x) => x.dong), bang = joined || guild === null ? [] : news.tin.filter((x) => x.bang === guild).map((x) => x.dong);
  if (theGioi.length || bang.length) out.push({ t: "tin", ...(theGioi.length && { theGioi }), ...(bang.length && { bang }) });
  if (news.diem.size) out.push({ t: "diem", diem: Object.fromEntries([...news.diem].map((id) => [id, r.sites[id]!])) });
  if (news.dem) out.push({ t: "dem", dem: nightView(r.night) });
  return out;
}
