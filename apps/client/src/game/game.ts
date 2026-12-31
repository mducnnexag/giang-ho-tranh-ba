import { BASE_ID, CHAT, CONFIG, MAP, NO_MODS, POST_ID, SECTS, SIDES, WAR_HOURS, addMods, advanceEconomy, armySlots, arrivalTime, carriesScroll, cellAt, findPath, guildMods, kindOf, leadPower, marchSpeed, nextArenaTime, passSpeed, pathLength, positionAt, roleCan, seasonRules, shorten, travelTime, type ArenaViewData, type Camp, type ChatChannel, type ChatLine, type Economy, type GuildPower, type HeroId, type Mods, type Muster, type NightView, type Point, type Report, type SeasonView, type SitesState } from "@giang-ho/core";
import type { ArmyView, BaseView, BattleView, GuildView, LuanView, Me, PersonView, ServerMessage, TrapView } from "@giang-ho/protocol";

export interface Plan {
  /** Điểm sẽ gửi lên máy chủ */
  to: Point;
  path: Point[];
  ms: number;
}

/** Những gì trình duyệt này biết về thế giới. Vị trí quân luôn tính từ giờ máy chủ, không tự đoán. */
export class Game {
  me: Me | null = null;
  readonly bases = new Map<number, BaseView>();
  readonly armies = new Map<number, ArmyView>();
  readonly camps = new Map<number, Camp>();
  readonly battles = new Map<number, BattleView>();
  /** Đổi mỗi khi có thêm một nhịp đánh */
  battleBeat: unknown = null;
  traps: TrapView[] = [];
  /** Các lần luận võ mình đang có phần */
  luan: LuanView[] = [];
  /** Mới nhất đứng đầu */
  reports: Report[] = [];
  /** Báo cáo có mã lớn hơn số này là chưa đọc */
  readUpTo = 0;
  /** Tình hình bí kíp, null khi máy chủ chưa báo */
  scroll: (ServerMessage & { t: "biKip" }) | null = null;
  /** Danh bạ mọi người chơi */
  readonly people = new Map<number, PersonView>();
  /** Bang của mình, việc nhờ giúp, hội quân, ai cùng bang đang online */
  guild: GuildView = { bang: null, nho: [], hoi: [], online: [] };
  guilds: (ServerMessage & { t: "dsBang" })["ds"] = [];
  /** null = máy chủ chưa gửi */
  chat: Record<ChatChannel, readonly ChatLine[]> | null = null;
  sites: SitesState = {};
  night: NightView | null = null;
  /** null = thế giới này không có mùa */
  season: SeasonView | null = null;
  arena: ArenaViewData | null = null;
  /** Tổng đàn của những người đang bị truy nã */
  wantedAt = new Map<number, Point>();
  /** Tăng mỗi khi danh sách thay đổi, để phần vẽ biết lúc nào cần dựng lại */
  version = 0;
  /** Trại đổi thì hiếm, tách riêng để khỏi dựng lại cây cối mỗi giây */
  campVersion = 0;

  apply(m: ServerMessage): void {
    switch (m.t) {
      case "chao":
        this.setMe(m.toi);
        if (m.gioChien) [WAR_HOURS.from, WAR_HOURS.to] = m.gioChien;
        this.luan = [];
        break;
      case "luanVo":
        this.luan = m.luan;
        break;
      case "toi":
        this.setMe(m.toi);
        break;
      case "khuVuc":
        this.bases.clear();
        this.armies.clear();
        this.camps.clear();
        this.campVersion++;
        m.nha.forEach((b) => this.bases.set(b.id, b));
        m.quan.forEach((a) => this.armies.set(a.id, a));
        m.trai.forEach((c) => this.camps.set(c.id, c));
        this.traps = m.bay;
        this.setBattles(m.tran);
        break;
      case "thayDoi":
        for (const id of m.xoa ?? []) if (kindOf(id) === "nha") this.bases.delete(id - BASE_ID); else this.armies.delete(id);
        m.nha?.forEach((b) => this.bases.set(b.id, b));
        m.quan?.forEach((a) => this.armies.set(a.id, a));
        if (m.trai) { m.trai.forEach((c) => this.camps.set(c.id, c)); this.campVersion++; }
        if (m.bay) this.traps = m.bay;
        if (m.tran) this.setBattles(m.tran);
        break;
      case "baoCao": {
        const known = new Set(this.reports.map((r) => r.id));
        this.reports = [...m.bao.filter((r) => !known.has(r.id)), ...this.reports].sort((a, b) => b.id - a.id).slice(0, CONFIG.report.keep);
        break;
      }
      case "biKip":
        this.scroll = m;
        break;
      case "bang":
        this.guild = m;
        break;
      case "online":
        this.guild = { ...this.guild, online: m.cungBang };
        break;
      case "dsBang":
        this.guilds = m.ds;
        break;
      case "nguoi":
        for (const p of m.ds) this.people.set(p[0], p);
        break;
      case "tin": {
        // Tin của mình tới hai lần: ngay lúc gửi, rồi thêm lần nữa trong nhịp gửi chung
        const merge = (old: readonly ChatLine[], more?: readonly ChatLine[]) =>
          !more ? old : m.moi ? more : [...old, ...more.filter((l) => !old.some((k) => k.id === l.id))].slice(-CHAT.keep);
        this.chat = { the_gioi: merge(this.chat?.the_gioi ?? [], m.theGioi), bang: merge(this.chat?.bang ?? [], m.bang) };
        break;
      }
      case "diem":
        this.sites = { ...this.sites, ...m.diem };
        break;
      case "dem":
        this.night = m.dem;
        break;
      case "mua":
        this.season = m.mua;
        this.wantedAt = new Map(m.cho.map(([id, x, z]) => [id, [x, z]]));
        break;
      // Trận đổi mỗi giây mà không dính gì tới bản đồ
      case "san": this.arena = m.san; return;
      default: return;
    }
    this.version++;
  }

  /** Sách đang ở đâu: chỗ nằm, đạo quân đang mang, hay tổng đàn đang giữ. */
  scrollAt(now: number): Point | null {
    if (!this.scrollSoon(now)) return null;
    const s = this.scroll?.sach, a = s?.phase === "mang" ? this.armies.get(s.army!) : undefined;
    if (a) { const p = positionAt(a, now); return [p.x, p.z]; }
    return s?.place ?? this.scroll?.nha ?? null;
  }

  /** Có gì để báo về bí kíp không. Còn lâu mới ra, như lúc mùa giải chưa mở, thì khỏi hiện. */
  scrollSoon(now: number): boolean {
    const s = this.scroll?.sach;
    return !!s && (s.phase !== "cho" || s.when - now < 2 * 86_400_000);
  }

  /** Tên người có dính tới bí kíp, kể cả người ở xa chưa thấy bao giờ. */
  scrollName(id: number): string {
    return this.scroll?.ten[id] ?? this.bases.get(id)?.name ?? "Một môn phái";
  }

  private setMe(me: Me | null): void {
    this.me = me;
    // Tin về mình không kèm trang phục, giữ cái đã biết từ bản đồ
    const mac = me && this.bases.get(me.id)?.mac;
    if (me) this.bases.set(me.id, { id: me.id, name: me.name, sect: me.sect, x: me.base[0], z: me.base[1], cap: me.eco.cap.tong_dan, bao: Math.max(me.bao, me.moi), ...(mac && { mac }) });
  }

  private setBattles(list: BattleView[]): void {
    this.battles.clear();
    this.battleBeat = list;
    for (const b of list) this.battles.set(b[0], b);
  }

  /** Kinh tế của mình tính tới giờ này. Chạy đúng luật của máy chủ nên không cần hỏi lại. */
  economy(now: number): Economy | null {
    if (!this.me) return null;
    advanceEconomy(this.me.eco, now);
    return this.me.eco;
  }

  /** Đạo quân này của mình là đạo số mấy. null = không phải quân mình. Hội quân thì tính theo phần mình góp. */
  slotOf(a: ArmyView): number | null {
    const me = this.me?.id;
    return a.owner === me ? a.slot : a.doi?.find(([owner]) => owner === me)?.[1] ?? null;
  }

  /** Các đạo quân của mình đang ở ngoài, theo thứ tự. */
  myArmies(now: number): ArmyView[] {
    return [...this.armies.values()].filter((a) => this.slotOf(a) !== null && !this.isHome(a, now)).sort((a, b) => this.slotOf(a)! - this.slotOf(b)!);
  }

  /** Quân mình ra lệnh được lúc này. Quân đi chung thì theo chủ xướng, quân giữ núi đang bị đánh thì phải đánh cho xong. */
  canOrder(a: ArmyView): boolean {
    return a.owner === this.me?.id && !a.thua && !(a.state === "danh" && a.muc !== null && kindOf(a.muc) === "diem" && !this.battles.has(a.id));
  }

  /** Những đạo quân còn ở nhà và chưa hẹn hội quân. */
  freeSlots(now: number): number[] {
    const e = this.economy(now), me = this.me?.id;
    if (!e) return [];
    const busy = new Set([...this.myArmies(now).map((a) => this.slotOf(a)), ...this.guild.hoi.flatMap((r) => r.members.filter((m) => m.id === me).map((m) => m.slot))]);
    return Array.from({ length: armySlots(e) }, (_, i) => i).filter((i) => !busy.has(i));
  }

  /** Đạo quân kế tiếp cho đi được. null = không còn */
  freeSlot(now: number): number | null {
    return this.freeSlots(now)[0] ?? null;
  }

  // ---------------------------------------------------------------- Bang hội

  guildId(player: number): number | null {
    return this.people.get(player)?.[5] ?? null;
  }

  /** Người khác nhưng cùng bang với mình. */
  isMate(player: number): boolean {
    const mine = this.guild.bang?.id;
    return mine !== undefined && player !== this.me?.id && this.guildId(player) === mine;
  }

  guildInfo(id: number | null): { id: number; name: string; tag: string } | null {
    return id === null ? null : this.guilds.find((g) => g.id === id) ?? null;
  }

  tagOf(player: number): string {
    const g = this.guildInfo(this.guildId(player));
    return g ? `[${g.tag}] ` : "";
  }

  can(power: GuildPower): boolean {
    const role = this.guild.bang?.members.find((m) => m.id === this.me?.id)?.role;
    return !!role && roleCan(role, power);
  }

  /** Quân đang đứng giữ một danh sơn hay cửa ải, trong những quân đang nhìn thấy. */
  guardsOf(site: number): ArmyView[] {
    return [...this.armies.values()].filter((a) => a.muc === POST_ID + site && (a.state === "dung" || (a.state === "danh" && !this.battles.has(a.id))));
  }

  /** Đạo quân này đang mang tàn quyển. */
  hasBook(army: number): boolean {
    return !!this.night?.books.some((b) => b.at === "mang" && b.army === army);
  }

  /** Nhà này còn tàn quyển, và mình được phép tới lấy. */
  canSteal(base: number): boolean {
    const n = this.night, me = this.me?.id;
    return !!n && !!me && n.phase === "dien" && base !== me && !this.isMate(base) && n.books.some((b) => b.id === base && b.at === "gia") && !this.isTarget(me);
  }

  /** Người này thuộc bang mục tiêu của Đạo Kinh Đêm đang diễn ra. */
  isTarget(player: number): boolean {
    return this.night?.phase === "dien" && this.night.books.some((b) => b.id === player);
  }

  /** Hiệp khách đang đi cùng quân ở ngoài. */
  busyHeroes(): Set<HeroId> {
    const out = new Set<HeroId>();
    for (const a of this.armies.values()) if (this.slotOf(a) !== null) for (const id of a.ban ?? [a.tuong, a.dong]) if (id) out.add(id);
    return out;
  }

  /** Phần mạnh thêm nếu cặp này dẫn quân: hiệp khách, võ học, kinh mạch, danh sơn của bang, phe Chính Tà. */
  power(tuong: readonly [HeroId | null, HeroId | null]): ReturnType<typeof leadPower> {
    const [chu, dong] = tuong.map((id) => this.me!.eco.hiepKhach.find((h) => h.id === id) ?? null);
    const p = leadPower(this.me!, chu!, dong!);
    return { ...p, mods: addMods(p.mods, this.sharedMods()) };
  }

  /** Quân địch đang kéo tới đánh mình. */
  incoming(): ArmyView[] {
    const me = this.me?.id;
    if (!me) return [];
    const mine = (muc: number) => {
      if (kindOf(muc) === "diem") return this.guardsOf(muc - POST_ID).some((g) => this.slotOf(g) !== null);
      const a = this.armies.get(muc);
      return muc === BASE_ID + me || (!!a && this.slotOf(a) !== null);
    };
    return [...this.armies.values()].filter((a) => this.slotOf(a) === null && !this.isMate(a.owner) && a.muc !== null && !a.thua && mine(a.muc));
  }

  /** Người này có đang bị truy nã không, thưởng bao nhiêu. */
  wanted(id: number): SeasonView["truyNa"][number] | undefined {
    return this.season?.truyNa.find((b) => b.nguoi === id);
  }

  /** Nơi này nằm sau những cửa ải chưa mở. */
  closed(x: number, z: number): boolean {
    const ring = MAP.regions.find((r) => r.id === cellAt(x, z))?.ring;
    return !!this.season && !this.season.pha.co.vungTrong && ring !== undefined && ring !== "outer";
  }

  /** Phần cộng thêm cho mọi đạo quân: danh sơn của bang, và kỹ năng Chính, Tà. */
  private sharedMods(): Mods {
    const me = this.season?.toi, guild = guildMods(this.sites, this.guild.bang?.id ?? null);
    return me?.phe ? addMods(guild, ...SIDES[me.phe].skills.slice(0, me.kyNang).map((k) => ({ ...NO_MODS, ...k.mods }))) : guild;
  }

  /** Chiến trường lúc này. Không ai đăng ký thì máy chủ không báo khi qua giờ mở, nên tự tính giờ kế tiếp. */
  arenaNow(now: number): ArenaViewData | null {
    const a = this.arena;
    return a && !a.tran && !a.soDangKy && a.tiep <= now ? { ...a, tiep: nextArenaTime(now) } : a;
  }

  /** Đã về tới nhà mà máy chủ chưa kịp báo. */
  isHome(a: ArmyView, now: number): boolean {
    return a.state === "ve" && arrivalTime(a) <= now;
  }

  /** Tính trước đường đi và thời gian, bằng đúng luật của máy chủ. from = đạo quân đang ở ngoài, hoặc từ nhà. gap = dừng cách đích bao xa. */
  plan(target: Point, gap: number, now: number, from?: ArmyView, m?: Muster): Plan | null {
    if (!this.me) return null;
    const at = from && positionAt(from, now);
    let path = findPath(at ? [at.x, at.z] : this.me.base, target, SECTS[this.me.sect].crossesMountains && !(from && this.scroll && carriesScroll(this.scroll.sach, from.id)));
    if (path && gap) path = shorten(path, gap);
    if (!path || pathLength(path) < CONFIG.march.minDistance) return null;
    const toc = m ? this.power(m.tuong).mods.toc : this.sharedMods().toc, fast = (1 + toc) * (1 + passSpeed(this.sites, this.guild.bang?.id ?? null, path));
    return { to: path.at(-1)!, path, ms: travelTime(path, from?.speed || marchSpeed(from?.he ?? m?.he ?? SECTS[this.me.sect].troop) * seasonRules(this.season?.luat ?? null).hanhQuan * fast) };
  }
}
