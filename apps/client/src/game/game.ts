import { BASE_ID, CONFIG, MAP, NO_MODS, SECTS, SIDES, WAR_HOURS, addMods, advanceEconomy, armySlots, arrivalTime, carriesScroll, cellAt, findPath, kindOf, leadPower, marchSpeed, nextArenaTime, pathLength, positionAt, seasonRules, shorten, travelTime, type ArenaViewData, type Camp, type Economy, type HeroId, type Mods, type Muster, type Point, type Report, type SeasonView } from "@giang-ho/core";
import type { ArmyView, BaseView, BattleView, LuanView, Me, ServerMessage, TrapView } from "@giang-ho/protocol";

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

  /** Các đạo quân của mình đang ở ngoài, theo thứ tự. */
  myArmies(now: number): ArmyView[] {
    return [...this.armies.values()].filter((a) => a.owner === this.me?.id && !this.isHome(a, now)).sort((a, b) => a.slot - b.slot);
  }

  /** Số đạo quân còn cho đi được: trống chỗ và có quân ở nhà. null = không còn */
  freeSlot(now: number): number | null {
    const e = this.economy(now);
    if (!e) return null;
    const busy = new Set(this.myArmies(now).map((a) => a.slot));
    for (let i = 0; i < armySlots(e); i++) if (!busy.has(i)) return i;
    return null;
  }

  /** Hiệp khách đang đi cùng quân ở ngoài. */
  busyHeroes(): Set<HeroId> {
    const out = new Set<HeroId>();
    for (const a of this.armies.values()) if (a.owner === this.me?.id) for (const id of [a.tuong, a.dong]) if (id) out.add(id);
    return out;
  }

  /** Phần mạnh thêm nếu cặp này dẫn quân: hiệp khách, võ học, kinh mạch, phe Chính Tà. */
  power(tuong: readonly [HeroId | null, HeroId | null]): ReturnType<typeof leadPower> {
    const [chu, dong] = tuong.map((id) => this.me!.eco.hiepKhach.find((h) => h.id === id) ?? null);
    const p = leadPower(this.me!, chu!, dong!);
    return { ...p, mods: addMods(p.mods, this.sideMods()) };
  }

  /** Quân địch đang kéo tới đánh mình. */
  incoming(): ArmyView[] {
    const me = this.me?.id;
    if (!me) return [];
    return [...this.armies.values()].filter((a) => a.owner !== me && a.muc !== null && (a.muc === BASE_ID + me || this.armies.get(a.muc)?.owner === me));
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

  /** Phần cộng thêm từ kỹ năng Chính, Tà của mình. */
  sideMods(): Mods {
    const me = this.season?.toi;
    return me?.phe ? addMods(...SIDES[me.phe].skills.slice(0, me.kyNang).map((k) => ({ ...NO_MODS, ...k.mods }))) : NO_MODS;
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
    return { to: path.at(-1)!, path, ms: travelTime(path, from?.speed || marchSpeed(from?.he ?? m?.he ?? SECTS[this.me.sect].troop) * seasonRules(this.season?.luat ?? null).hanhQuan * (m ? 1 + this.power(m.tuong).mods.toc : 1)) };
  }
}
