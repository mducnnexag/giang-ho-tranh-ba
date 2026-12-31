import { BASE_ID, MAX_SLOTS, POST_ID, Realm, SCROLL, SITE_LIST, STANCE_IDS, WAR_HOURS, answerInvite, answerRequest, captured, createGuild, guildOf, isBot, isNightTarget, leaderOf, newScroll, requestJoin, upgrade, type Area, type Camp, type SectId } from "@giang-ho/core";
import { applyOrder, meView, snapshot, updates, welcome, type ErrorCode, type OrderMessage, type ServerMessage } from "@giang-ho/protocol";
import type { Net, NetEvents, Order } from "./net";

const WHOLE: Area = [0, 0, 8, 8];
/** Mười môn phái máy đã chơi trước chừng này, để người vào thử gặp một thế giới đang sống */
const HEAD_START_MS = 26 * 3_600_000;
/** Ba bang do máy lập sẵn, mỗi bang ba máy. Máy còn lại để trống cho người chơi rủ. Trên máy chủ thật thì máy không vào bang */
const GUILDS: [name: string, tag: string, sites: number[]][] = [["Thanh Long Hội", "TL", [201, 101, 104]], ["Huyết Nguyệt Hội", "HN", [203, 107]], ["Tiêu Dao Môn", "TD", [205, 111, 114]]];
const PER_GUILD = 3;
const WORLD_TALK = ["Ai chỉ tôi cách đánh trại cấp 3 với?", "Bang nào còn chỗ không?", "Tối nay ai đi Hoa Sơn không?", "Cẩn thận bẫy gần Lạc Dương nhé.", "Kỵ binh gặp thương binh là thua đấy."];
const GUILD_TALK = ["Anh em nhờ giúp xây thì bấm nhé.", "Tối nay 20 giờ hội quân.", "Tôi vừa dọn xong một trại.", "Ai rảnh giữ cửa ải với tôi không?"];
const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

/**
 * Bản chơi thử không có máy chủ: chạy thẳng luật chơi (Realm) trong trình duyệt, với mười môn phái máy như trên máy chủ thật,
 * thêm ba bang của máy để thử được chuyện bang hội.
 * Khung tranh đoạt mở cả ngày, để lúc nào vào thử cũng gặp bí kíp.
 * Không lưu gì cả. Tải lại trang là chơi lại từ đầu.
 */
export class DemoNet implements Net {
  /** Bắt đầu từ tuần 3 để thử được mọi thứ ngay */
  private readonly realm = new Realm({ mua: { tuan: 3 } });
  private me = 0;
  private readonly online = new Set<number>();
  private readonly bots: number[];
  private arena = false;

  constructor(private readonly on: NetEvents) {
    const now = Date.now();
    const r = this.realm;
    r.botsOn = r.botGuilds = true;
    r.start(now - HEAD_START_MS, now % 2 ** 31);
    r.advance(now);
    Object.assign(WAR_HOURS, { from: 0, to: 24 });
    // Bốn mươi giây đầu để người chơi dựng phái và nhìn quanh, rồi sách mới hiện. Ngưỡng điểm cũng thấp hơn máy chủ thật
    r.scroll = { ...newScroll(now, now, SCROLL.goal.trial), when: now + 40_000 };
    this.bots = [...r.players.values()].filter(isBot).map((p) => p.id);
    this.bots.filter((_, i) => i % 3).forEach((id) => this.online.add(id));
    GUILDS.forEach(([name, tag, sites], g) => {
      const [lead, ...rest] = this.bots.slice(g * PER_GUILD, (g + 1) * PER_GUILD);
      r.bang(now, (s) => createGuild(s, lead!, name, tag, now));
      const id = r.guildId(lead!)!;
      for (const i of rest) r.bang(now, (s) => requestJoin(s, i, id, now) ?? answerRequest(s, lead!, i, true, now));
      for (const k of sites) captured(r.sites, k, id, now - 3_600_000);
      r.talk(rest[0]!, "the_gioi", WORLD_TALK[g]!, now);
      r.talk(lead!, "bang", GUILD_TALK[g]!, now);
    });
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

  /** Lượt chơi thường ngày của máy (xây, dẹp trại, tranh sách) nằm trong Realm. Ở đây chỉ thêm việc của bang: lấy tàn quyển, đánh núi. */
  private botRaid(id: number): void {
    const r = this.realm, now = Date.now(), night = r.night;
    if (r.guildId(id) === null || r.armyOf(id, 0)) return;
    const books = night.phase === "dien" && !isNightTarget(night, id) ? night.books.filter((x) => x.at === "gia") : [], b = r.players.get(id)!.base;
    if (books.length) { r.march(id, 0, { muc: BASE_ID + pick(books).id, lay: true }, now); return; }
    const near = [...SITE_LIST].sort((p, q) => Math.hypot(p.x - b[0], p.z - b[1]) - Math.hypot(q.x - b[0], q.z - b[1])).slice(0, 3);
    r.march(id, 0, { muc: POST_ID + pick(near).id }, now);
  }

  private tick(): void {
    this.realm.advance(Date.now());
    if (Math.random() < 0.01) this.botRaid(pick(this.bots));
    if (Math.random() < 0.06) this.botGuild(pick(this.bots));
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
      const b = r.players.get(id)!.base, camp = pick<Camp | undefined>([...r.camps.values()].filter((c) => c.cap === 3 && c.tu <= now && Math.hypot(c.x - b[0], c.z - b[1]) < 80));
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
