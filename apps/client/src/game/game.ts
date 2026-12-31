import { BASE_ID, CHAT, CONFIG, POST_ID, SECTS, addMods, advanceEconomy, armySlots, arrivalTime, findPath, guildMods, kindOf, marchSpeed, passSpeed, pathLength, positionAt, roleCan, shorten, travelTime, leadPower, type Camp, type ChatChannel, type ChatLine, type Economy, type GuildPower, type NightView, type Point, type HeroId, type Report, type SitesState, type Muster } from "@giang-ho/core";
import type { ArmyView, BaseView, BattleView, GuildView, Me, PersonView, ServerMessage, TrapView, LuanView } from "@giang-ho/protocol";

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
  /** Danh bạ mọi người chơi */
  readonly people = new Map<number, PersonView>();
  /** Bang của mình, việc nhờ giúp, hội quân, ai cùng bang đang online */
  guild: GuildView = { bang: null, nho: [], hoi: [], online: [] };
  guilds: (ServerMessage & { t: "dsBang" })["ds"] = [];
  /** null = máy chủ chưa gửi */
  chat: Record<ChatChannel, readonly ChatLine[]> | null = null;
  sites: SitesState = {};
  night: NightView | null = null;
  /** Tăng mỗi khi danh sách thay đổi, để phần vẽ biết lúc nào cần dựng lại */
  version = 0;
  /** Trại đổi thì hiếm, tách riêng để khỏi dựng lại cây cối mỗi giây */
  campVersion = 0;

  apply(m: ServerMessage): void {
    switch (m.t) {
      case "chao":
        this.setMe(m.toi);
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
      default: return;
    }
    this.version++;
  }

  private setMe(me: Me | null): void {
    this.me = me;
    if (me) this.bases.set(me.id, { id: me.id, name: me.name, sect: me.sect, x: me.base[0], z: me.base[1], cap: me.eco.cap.tong_dan, bao: Math.max(me.bao, me.moi) });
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

  /** Phần mạnh thêm nếu cặp này dẫn quân: hiệp khách, võ học, kinh mạch, danh sơn của bang. */
  power(tuong: readonly [HeroId | null, HeroId | null]): ReturnType<typeof leadPower> {
    const [chu, dong] = tuong.map((id) => this.me!.eco.hiepKhach.find((h) => h.id === id) ?? null);
    const p = leadPower(this.me!, chu!, dong!);
    return { ...p, mods: addMods(p.mods, guildMods(this.sites, this.guild.bang?.id ?? null)) };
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

  /** Đã về tới nhà mà máy chủ chưa kịp báo. */
  isHome(a: ArmyView, now: number): boolean {
    return a.state === "ve" && arrivalTime(a) <= now;
  }

  /** Tính trước đường đi và thời gian, bằng đúng luật của máy chủ. from = đạo quân đang ở ngoài, hoặc từ nhà. gap = dừng cách đích bao xa. */
  plan(target: Point, gap: number, now: number, from?: ArmyView, m?: Muster): Plan | null {
    if (!this.me) return null;
    const at = from && positionAt(from, now);
    let path = findPath(at ? [at.x, at.z] : this.me.base, target, SECTS[this.me.sect].crossesMountains);
    if (path && gap) path = shorten(path, gap);
    if (!path || pathLength(path) < CONFIG.march.minDistance) return null;
    const guild = this.guild.bang?.id ?? null, toc = m ? this.power(m.tuong).mods.toc : guildMods(this.sites, guild).toc;
    const speed = from?.speed || marchSpeed(from?.he ?? m?.he ?? SECTS[this.me.sect].troop) * (1 + toc) * (1 + passSpeed(this.sites, guild, path));
    return { to: path.at(-1)!, path, ms: travelTime(path, speed) };
  }
}
