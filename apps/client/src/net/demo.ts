import { answerInvite, answerRequest, BASE_ID, captured, CONFIG, createGuild, guildOf, inWarHours, isNightTarget, leaderOf, MAP, MAX_SLOTS, PEAK, POST_ID, Realm, requestJoin, SECT_IDS, SITE_LIST, STANCE_IDS, upgrade, type Area, type Point, type SectId } from "@giang-ho/core";
import { applyOrder, meView, snapshot, updates, welcome, type ErrorCode, type OrderMessage, type ServerMessage } from "@giang-ho/protocol";
import type { Net, NetEvents, Order } from "./net";

const WHOLE: Area = [0, 0, 8, 8];
const BOTS = 24;
/** Bang do máy lập sẵn: mỗi bang 6 người liền nhau, 6 máy cuối để trống cho người chơi rủ */
const GUILDS: [name: string, tag: string, sites: number[]][] = [["Thanh Long Hội", "TL", [201, 101, 104]], ["Huyết Nguyệt Hội", "HN", [203, 107]], ["Tiêu Dao Môn", "TD", [205, 111, 114]]];
const PER_GUILD = 6;
const WORLD_TALK = ["Ai chỉ tôi cách đánh trại cấp 3 với?", "Bang nào còn chỗ không?", "Tối nay ai đi Hoa Sơn không?", "Cẩn thận bẫy gần Lạc Dương nhé.", "Kỵ binh gặp thương binh là thua đấy."];
const GUILD_TALK = ["Anh em nhờ giúp xây thì bấm nhé.", "Tối nay 20 giờ hội quân.", "Tôi vừa dọn xong một trại.", "Ai rảnh giữ cửa ải với tôi không?"];
const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

/**
 * Bản chơi thử không có máy chủ: chạy thẳng luật chơi (Realm) trong trình duyệt, với vài môn phái do máy điều khiển.
 * Không lưu gì cả. Tải lại trang là chơi lại từ đầu.
 */
export class DemoNet implements Net {
  /** Bắt đầu từ tuần 3 để thử được mọi thứ ngay */
  private readonly realm = new Realm({ mua: { tuan: 3 } });
  private me = 0;
  private readonly online = new Set(Array.from({ length: BOTS }, (_, i) => i + 1).filter((i) => i % 3));
  private arena = false;

  constructor(private readonly on: NetEvents) {
    const now = Date.now();
    this.realm.start(now, now % 2 ** 31);
    for (let i = 1; i <= BOTS; i++) {
      const p = this.realm.join(`Máy ${i}`, SECT_IDS[i % 3]!, `may-${i}`, now, i * 97);
      if (typeof p !== "string") p.moi = 0;
    }
    GUILDS.forEach(([name, tag, sites], g) => {
      const lead = g * PER_GUILD + 1;
      this.realm.bang(now, (s) => createGuild(s, lead, name, tag, now));
      const id = this.realm.guildId(lead)!;
      for (let i = lead + 1; i < lead + PER_GUILD; i++) this.realm.bang(now, (s) => requestJoin(s, i, id, now) ?? answerRequest(s, lead, i, true, now));
      for (const k of sites) {
        captured(this.realm.sites, k, id, now - 3_600_000);
        if (k > 200) this.realm.guildDeed("chiem_danh_son", id, now, 1, k);
        if (k === PEAK) this.realm.peak(lead, now);
      }
      this.realm.talk(lead + 1, "the_gioi", WORLD_TALK[g]!, now);
      this.realm.talk(lead, "bang", GUILD_TALK[g]!, now);
    });
    for (let i = 1; i <= BOTS; i += 2) this.botMove(i);
    this.gossip(now);
    this.realm.news.clear();
    on.state({ status: "demo" });
    setInterval(() => this.tick(), 500);
  }

  now(): number {
    return Date.now();
  }

  async join(ten: string, phai: SectId): Promise<ErrorCode | null> {
    const p = this.realm.join(ten, phai, "toi", Date.now(), Math.floor(Math.random() * 2 ** 31));
    if (typeof p === "string") return p;
    this.me = p.id;
    // Chơi thử thì tặng sẵn vài món võ học để lắp thử, ngoài đời phải nhặt từng mảnh
    p.vo.hoc = ["hieu_chung", "truc_anh", "dam_thuy", "da_vu", "hoi_thoa", "hoa_dien", "tra_ma"];
    p.vo.manh = { thao_duong: 10, suong_nhan: 6, lo_hoa: 12 };
    this.online.add(p.id);
    this.tell([{ t: "chao", n: 0, gioMayChu: Date.now(), phienBan: 0, online: 1, thucTu: 0, toi: meView(this.realm, p.id) }, ...welcome(this.realm, p.id, this.online), snapshot(this.realm, p.id, WHOLE)]);
    this.realm.news.clear();
    return null;
  }

  async login(): Promise<ErrorCode | null> {
    return "sai_ma";
  }

  async order(o: Order): Promise<ErrorCode | null> {
    const e = applyOrder(this.realm, this.me, { ...o, n: 0 } as OrderMessage, Date.now());
    this.push();
    return e;
  }

  look(): void {}

  /** Gửi bản sao, như đi qua mạng thật: giao diện không được cầm chung dữ liệu với luật chơi. */
  private tell(list: ServerMessage[]): void {
    for (const m of list) this.on.message(structuredClone(m));
  }

  askSeason(): void {
    this.realm.news.mua.add(this.me);
    this.push();
  }

  watchArena(on: boolean): void {
    this.arena = on;
    if (on) this.realm.news.san.add(this.me);
    this.push();
  }

  openArena(): void {
    this.realm.openArena(Date.now());
    this.push();
  }

  /** Giang hồ có sẵn chuyện để xem: bảng điểm, phe phái, vài người đang bị truy nã. */
  private gossip(now: number): void {
    for (let i = 1; i <= BOTS; i++) {
      for (let k = 0; k < 2 + ((i * 7) % 9); k++) this.realm.deed({ loai: "dep_trai", nguoi: i, so: 1 + ((i + k) % 6) }, now);
      if (i % 8 === 3) for (let k = 0; k < 3 + (i % 4); k++) this.realm.deed({ loai: "cuop", nguoi: i }, now);
      this.realm.chooseSide(i, (i >> 1) % 2 ? "ta" : "chinh", now);
    }
  }

  private botMove(id: number): void {
    const p = this.realm.players.get(id)!, b = p.base, now = Date.now(), k = Math.random();
    const camp = pick([...this.realm.camps.values()].filter((c) => c.cap <= 2 && c.tu <= now && Math.hypot(c.x - b[0], c.z - b[1]) < 45));
    const night = this.realm.night, books = night.phase === "dien" && !isNightTarget(night, id) ? night.books.filter((x) => x.at === "gia") : [];
    if (books.length && k < 0.5) { this.realm.march(id, 0, { muc: BASE_ID + pick(books).id, lay: true }, now); return; }
    if (inWarHours(now) && this.realm.guildId(id) !== null && k < 0.35) {
      const [site] = [...SITE_LIST].sort((p, q) => Math.hypot(p.x - b[0], p.z - b[1]) - Math.hypot(q.x - b[0], q.z - b[1]));
      this.realm.march(id, 0, { muc: POST_ID + site!.id }, now);
      return;
    }
    if (k < 0.6 && camp) { this.realm.march(id, 0, { muc: camp.id }, now); return; }
    const r = pick(MAP.regions), clamp = (v: number) => Math.min(Math.max(v, 0), MAP.size);
    const to: Point = k > 0.9 ? [r.x, r.z] : [b[0] + (Math.random() - 0.5) * 50, b[1] + (Math.random() - 0.5) * 50];
    this.realm.march(id, 0, [clamp(to[0]), clamp(to[1])], now);
  }

  private tick(): void {
    this.realm.advance(Date.now());
    if (Math.random() < 0.15) {
      const id = 1 + Math.floor(Math.random() * BOTS), a = this.realm.armyOf(id, 0);
      if (!a) this.botMove(id);
      else if (a.state === "dung" && a.muc === null && Date.now() - a.t0 > CONFIG.combat.escapeMs) this.realm.recall(id, 0, Date.now());
    }
    if (Math.random() < 0.12) this.botGuild(1 + Math.floor(Math.random() * BOTS));
    this.botStances(Date.now());
    this.push();
  }

  /** Máy sinh hoạt bang hội: trả lời đơn và lời mời, giúp xây, góp quân, nói chuyện. */
  private botGuild(id: number): void {
    const r = this.realm, now = Date.now(), g = guildOf(r.guilds, id), k = Math.random();
    if (!g) {
      const invite = Object.values(r.guilds.guilds).find((x) => x.invites.some((i) => i.id === id)), mine = this.me ? guildOf(r.guilds, this.me) : null;
      if (invite) r.bang(now, (s) => answerInvite(s, id, invite.id, true, now));
      else if (mine && leaderOf(mine).id === this.me && k < 0.4) r.bang(now, (s) => requestJoin(s, id, mine.id, now));
      return;
    }
    const lead = leaderOf(g).id;
    if (g.requests.length && lead !== this.me) r.bang(now, (s) => answerRequest(s, lead, g.requests[0]!.id, true, now));
    r.help(id, null, now);
    const rally = r.rallies.list.find((x) => x.guild === g.id && !x.members.some((m) => m.id === id));
    if (rally && k < 0.4) r.joinRally(id, 0, rally.id, now);
    else if (!rally && k < 0.06 && !r.armyOf(id, 0)) {
      const b = r.players.get(id)!.base, camp = pick([...r.camps.values()].filter((c) => c.cap === 3 && c.tu <= now && Math.hypot(c.x - b[0], c.z - b[1]) < 80));
      if (camp) r.gather(id, 0, camp.id, 5, now);
    } else if (k > 0.94) r.talk(id, "the_gioi", pick(WORLD_TALK), now);
    else if (k > 0.86) r.talk(id, "bang", pick(GUILD_TALK), now);
    else if (k > 0.7 && !r.manage(id, now, (e) => upgrade(e, "nong_trang", now))) r.askHelp(id, "nong_trang", now);
  }

  /** Máy cũng biết luận võ: ra thế ngẫu nhiên sau vài giây. */
  private botStances(now: number): void {
    for (const d of this.realm.duels) for (const { id, the } of d.ben) {
      const owner = Math.floor(id / MAX_SLOTS);
      if (the || d.xong !== null || owner === this.me || now < d.han - 12_000 || Math.random() > 0.2) continue;
      this.realm.pickStance(owner, id % MAX_SLOTS, [0, 1, 2].map(() => STANCE_IDS[Math.floor(Math.random() * 3)]!), now);
    }
  }

  private push(): void {
    if (this.realm.news.empty) return;
    if (this.me) this.tell(updates(this.realm, this.me, WHOLE, this.online, this.arena));
    this.realm.news.clear();
  }
}
