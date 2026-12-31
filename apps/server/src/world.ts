import { DurableObject } from "cloudflare:workers";
import { META_ROW, WAR_HOURS, nextArenaEvent, Realm, type Area } from "@giang-ho/core";
import { PING, PONG, PROTOCOL_VERSION, applyOrder, arenaMessage, guildmatesOnline, meView, parseClientMessage, seasonMessage, snapshot, updates, welcome, type ClientMessage, type ErrorCode, type OrderMessage, type ServerMessage } from "@giang-ho/protocol";
import { createAdmin, isAdminPath, type AdminHost } from "./admin";
import { Bucket, FREE_WRITES, findSeat, isLocal, netOf, quietAlarm, savePeriod, seasonOptions, today, type DayCount, type Seat } from "./guard";
import type { Env } from "./index";

/** Những gì nhớ theo từng kết nối. Nằm trong WebSocket nên máy chủ ngủ dậy vẫn còn. */
interface Session extends Seat {
  phien?: string;
  o?: Area;
  /** Đang mở màn chiến trường Nam - Bắc */
  san?: boolean;
}

interface Meta {
  muoi: string;
  dem?: DayCount;
  ghi?: { ngay: number; dong: number };
  /** Những người đang bị khóa */
  khoa?: number[];
  /** Lần ghi này bot đã chơi tới giờ nào */
  bot?: number;
}

const MAX_WRONG_INVITES = 20;
/** Gửi thay đổi cho mọi người tối đa mỗi giây một lần */
const BROADCAST_MS = 1000;
/** Đang có trận thì chạy bằng hẹn giờ mỗi giây. Báo thức này chỉ để phòng khi bị đẩy khỏi bộ nhớ giữa trận */
const BATTLE_ALARM_MS = 30_000;
/** Máy chủ tắt lâu quá thì chỉ tính bù cho bot chừng này, để lúc bật lại không phải tính cả tuần */
const BOT_CATCH_UP_MS = 6 * 3_600_000;

async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(d)));
}

/**
 * Thế giới duy nhất. Lớp này chỉ lo mạng, ổ đĩa và báo thức, mọi luật chơi nằm trong Realm.
 * Không ai ra lệnh thì máy chủ ngủ (Hibernation API) mà kết nối vẫn giữ.
 */
export class World extends DurableObject<Env> {
  private realm = this.blank();
  private meta: Meta = { muoi: crypto.randomUUID() };
  private metaDirty = false;
  private readonly born = Date.now();
  private readonly buckets = new WeakMap<WebSocket, Bucket>();
  /** Những ai online trong lần báo trước. Máy chủ ngủ dậy thì quên, cùng lắm báo thừa một lần */
  private lastOnline: string | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private castTimer: ReturnType<typeof setTimeout> | undefined;
  private beatTimer: ReturnType<typeof setTimeout> | undefined;
  private lastCast = 0;
  private alarmAt: number | null = null;
  /** Không mở được dữ liệu đang lưu. Lúc này chỉ có trang quản trị chạy, và không ghi gì đè lên dữ liệu cũ */
  private broken = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    void ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS kho (id INTEGER PRIMARY KEY, data TEXT NOT NULL)");
      this.alarmAt = await ctx.storage.getAlarm();
      try {
        for (const { id, data } of ctx.storage.sql.exec<{ id: number; data: string }>("SELECT id, data FROM kho")) {
          if (id === META_ROW) this.meta = JSON.parse(data) as Meta;
          else this.realm.load(id, data);
        }
        this.realm.botAt = this.botFrom(this.meta);
        const [seed, secret] = crypto.getRandomValues(new Uint32Array(2));
        this.realm.start(Date.now(), seed!, secret!);
        this.realm.advance(Date.now());
      } catch (e) {
        console.error("Không mở được dữ liệu đang lưu, chỉ chạy trang quản trị", e);
        this.broken = true;
        this.realm = this.blank();
      }
      this.settle();
    });
  }

  override async fetch(request: Request): Promise<Response> {
    if (isAdminPath(new URL(request.url).pathname)) return this.admin(request, this.env.KHOA_QUAN_TRI);
    if (this.broken) return new Response("Máy chủ đang được sửa", { status: 503 });
    // Chỉ giữ bản băm có muối của mạng, đủ để đếm mà không biết IP thật
    const from = request.headers.get("CF-Connecting-IP") ?? "", ip = (await sha256(this.meta.muoi + netOf(from))).slice(0, 16), now = Date.now();
    const open = this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN);
    const seat = findSeat(open.map((ws) => ws.deserializeAttachment() as Session), ip, isLocal(from), now);
    if ("tuChoi" in seat) return new Response(seat.tuChoi === 429 ? "Mạng này đã mở quá nhiều kết nối" : "Máy chủ đã đầy", { status: seat.tuChoi });
    if (seat.nhuong !== null) open[seat.nhuong]!.close(1008, "treo lau");
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ ip, luc: now } satisfies Session);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (this.broken) return ws.close(1013, "dang sua");
    const now = Date.now();
    let bucket = this.buckets.get(ws);
    if (!bucket) this.buckets.set(ws, (bucket = new Bucket(5, 15, now)));
    if (!bucket.take(now)) {
      // Trả lời vài chục lần cho client thật biết mà chậm lại, còn cứ gửi mãi thì ngắt
      if (!bucket.flooding) return this.fail(ws, parseClientMessage(data)?.n ?? null, "qua_nhanh");
      if (ws.readyState === WebSocket.OPEN) ws.close(1008, "gui qua nhanh");
      return;
    }
    const m = parseClientMessage(data);
    if (!m) return this.fail(ws, null, "sai_dinh_dang");
    const s = ws.deserializeAttachment() as Session;
    if (m.t === "hello") return this.hello(ws, s, m);
    if (m.t === "lapPhai") return this.join(ws, s, m);
    if (s.id === undefined) return this.fail(ws, m.n, "chua_vao");
    if (m.t === "xem") {
      s.o = m.o;
      ws.serializeAttachment(s);
      this.realm.advance(now);
      this.send(ws, snapshot(this.realm, s.id, s.o));
      return this.settle();
    }
    if (m.t === "xemMua") {
      this.realm.advance(now);
      for (const u of seasonMessage(this.realm, s.id, now)) this.send(ws, u);
      return this.settle();
    }
    if (m.t === "xemSan") {
      s.san = m.mo;
      ws.serializeAttachment(s);
      this.realm.advance(now);
      if (m.mo) this.send(ws, arenaMessage(this.realm, s.id));
      return this.settle();
    }
    if (s.phien && this.realm.isRepeat(s.id, s.phien, m.n)) return this.send(ws, { t: "xong", n: m.n });
    const error = this.order(s.id, m, now);
    if (error) this.fail(ws, m.n, error);
    else {
      if (s.phien) this.realm.markDone(s.id, s.phien, m.n);
      // Người ra lệnh thấy quân mình đi ngay, không chờ nhịp gửi chung cho mọi người
      this.sendUpdates(ws, s.id, s, this.online());
      this.send(ws, { t: "xong", n: m.n });
    }
    this.settle();
  }

  /** Làm một lệnh. Luật chơi có lỗi thì người đó nhận câu báo lỗi, còn máy chủ vẫn chạy. */
  private order(id: number, m: OrderMessage, now: number): ErrorCode | null {
    try {
      return applyOrder(this.realm, id, m, now);
    } catch (e) {
      console.error(`Lệnh ${m.t} của người ${id} bị lỗi`, e);
      return "loi_may_chu";
    }
  }

  private blank(): Realm {
    const r = new Realm(seasonOptions(this.env.BI_KIP_NGAY === "1" ? "0" : this.env.MUA_TOC_DO));
    if (this.env.BAO_HO_GIO) r.newbieMs = Number(this.env.BAO_HO_GIO) * 3_600_000;
    r.botsOn = this.env.BOT !== "0";
    if (this.env.BI_KIP_NGAY === "1") { r.scrollNow = true; Object.assign(WAR_HOURS, { from: 0, to: 24 }); }
    return r;
  }

  /** Bot chơi tiếp từ giờ nào. 0 = từ bây giờ */
  private botFrom(m: Meta): number {
    return m.bot ? Math.max(m.bot, Date.now() - BOT_CATCH_UP_MS) : 0;
  }

  private readonly admin = createAdmin({
    exportRows: () => {
      try {
        this.save();
      } catch (e) {
        console.error("Chưa ghi được bản mới nhất, xuất bản đang có trên ổ đĩa", e);
      }
      return [...this.ctx.storage.sql.exec<{ id: number; data: string }>("SELECT id, data FROM kho ORDER BY id")];
    },
    importRows: (rows) => {
      // Đọc thử hết vào một thế giới mới, có dòng hỏng thì dừng ở đây và chưa đụng gì tới dữ liệu cũ
      const next = this.blank();
      for (const r of rows) if (r.id !== META_ROW) next.load(r.id, r.data);
      const saved = rows.find((r) => r.id === META_ROW), ghi = this.written();
      next.botAt = saved ? this.botFrom(JSON.parse(saved.data) as Meta) : 0;
      const [seed, secret] = crypto.getRandomValues(new Uint32Array(2));
      next.start(Date.now(), seed!, secret!);
      next.advance(Date.now());
      // Hạn mức ghi tính theo hôm nay chứ không theo ngày sao lưu
      const meta: Meta = { ...this.meta, ...(saved && (JSON.parse(saved.data) as Meta)), ghi: { ...ghi, dong: ghi.dong + rows.length * 2 } };
      this.ctx.storage.transactionSync(() => {
        this.ctx.storage.sql.exec("DELETE FROM kho");
        for (const r of rows) this.ctx.storage.sql.exec("INSERT INTO kho (id, data) VALUES (?, ?)", r.id, r.id === META_ROW ? JSON.stringify(meta) : r.data);
      });
      this.realm = next;
      this.meta = meta;
      this.broken = false;
      clearTimeout(this.saveTimer ?? null);
      clearTimeout(this.beatTimer ?? null);
      this.saveTimer = this.beatTimer = undefined;
      // Mọi người đang cầm dữ liệu cũ. Đóng kết nối thì client tự nối lại và nhận bản mới
      for (const ws of this.ctx.getWebSockets()) ws.close(1012, "nap lai");
      this.settle();
    },
    stats: () => ({
      online: this.online().size, daGhi: this.written().dong, hanMuc: FREE_WRITES, thucTu: this.born, hong: this.broken,
      nguoi: [...this.realm.players.values()].map((p) => ({ id: p.id, ten: p.name, khoa: !!this.meta.khoa?.includes(p.id) })),
    }),
    ban: (id, khoa) => {
      if (!this.realm.players.has(id)) return false;
      this.meta.khoa = [...(this.meta.khoa ?? []).filter((k) => k !== id), ...(khoa ? [id] : [])];
      this.metaDirty = true;
      this.save();
      if (khoa) for (const ws of this.ctx.getWebSockets()) if ((ws.deserializeAttachment() as Session | null)?.id === id) ws.close(1008, "bi khoa");
      return true;
    },
    announce: (text) => { for (const ws of this.ctx.getWebSockets()) this.send(ws, { t: "bao", noiDung: text }); },
  } satisfies AdminHost);

  private async hello(ws: WebSocket, s: Session, m: ClientMessage & { t: "hello" }): Promise<void> {
    if (m.phienBan !== PROTOCOL_VERSION) return this.fail(ws, m.n, "sai_phien_ban");
    const player = m.ma && this.realm.findByKey(await sha256(m.ma));
    if (m.ma && !player) this.fail(ws, m.n, "sai_ma");
    this.enter(ws, { ip: s.ip, luc: s.luc, phien: m.phien, id: player ? player.id : undefined }, m.n);
  }

  private async join(ws: WebSocket, s: Session, m: ClientMessage & { t: "lapPhai" }): Promise<void> {
    // Mọi việc phải chờ (băm) làm trước, phần sau chạy một mạch nên hai yêu cầu không chen nhau được
    const [key, given, wanted] = await Promise.all([sha256(m.ma), sha256(m.maMoi.trim()), sha256(this.env.MA_MOI ?? "")]);
    const now = Date.now();
    if (!this.realm.findByKey(key)) {
      if (!this.env.MA_MOI) return this.fail(ws, m.n, "chua_mo");
      const count = (this.meta.dem = today(this.meta.dem, now));
      if ((count.sai[s.ip] ?? 0) >= MAX_WRONG_INVITES) return this.fail(ws, m.n, "qua_nhieu_tai_khoan");
      if (given !== wanted) {
        count.sai[s.ip] = (count.sai[s.ip] ?? 0) + 1;
        this.metaDirty = true;
        this.settle();
        return this.fail(ws, m.n, "sai_ma_moi");
      }
      if ((count.tao[s.ip] ?? 0) >= Number(this.env.GIOI_HAN_IP ?? 5)) return this.fail(ws, m.n, "qua_nhieu_tai_khoan");
    }
    const before = this.realm.players.size;
    const p = this.realm.join(m.ten, m.phai, key, now, crypto.getRandomValues(new Uint32Array(1))[0]!);
    if (typeof p === "string") return this.fail(ws, m.n, p);
    if (this.realm.players.size > before) {
      this.meta.dem!.tao[s.ip] = (this.meta.dem!.tao[s.ip] ?? 0) + 1;
      this.metaDirty = true;
      this.save(); // tài khoản mới thì ghi ngay, không chờ nhịp
    }
    this.enter(ws, { ...s, id: p.id }, m.n);
  }

  /** Gắn kết nối với người chơi rồi chào. */
  private enter(ws: WebSocket, s: Session, n: number): void {
    if (s.id !== undefined && this.meta.khoa?.includes(s.id)) return this.fail(ws, n, "bi_khoa");
    ws.serializeAttachment(s);
    // Lúc vắng người thế giới chạy chậm hơn đồng hồ, có người vào thì tính bù ngay
    this.realm.advance(Date.now());
    if (s.id !== undefined) this.realm.seen(s.id, Date.now());
    const online = this.online();
    this.send(ws, { t: "chao", n, gioMayChu: Date.now(), phienBan: PROTOCOL_VERSION, online: online.size, thucTu: this.born, toi: s.id === undefined ? null : meView(this.realm, s.id), ...(this.env.BI_KIP_NGAY === "1" && { gioChien: [WAR_HOURS.from, WAR_HOURS.to] }) });
    if (s.id !== undefined) for (const m of welcome(this.realm, s.id, online)) this.send(ws, m);
    this.castOnline(ws);
    this.settle();
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    ws.close(1000); // chào lại một câu để máy bên kia đóng ngay, không phải chờ 10 giây
    this.castOnline(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.castOnline(ws);
  }

  /** Báo thức reo khi có việc tới giờ: quân tới nơi, thám tử về, trận đánh đang dở, lượt của bot. */
  override async alarm(): Promise<void> {
    this.alarmAt = null;
    if (this.broken) return;
    this.realm.advance(Date.now());
    this.settle();
    // Sắp tới chưa có việc gì thì ghi luôn rồi ngủ. Hẹn giờ ghi sẽ bắt máy chủ thức thêm 15 giây mỗi lần
    if ((this.alarmAt ?? Infinity) - Date.now() > savePeriod(this.period, this.written().dong) * 1000) this.save();
  }

  /** Một nhịp trận đánh. Có người đang xem thì chạy đều mỗi giây, không ai xem thì để báo thức tính bù. */
  private beat(): void {
    this.beatTimer = undefined;
    this.realm.advance(Date.now());
    this.settle();
  }

  /** Sau mỗi thay đổi: hẹn báo tin, hẹn ghi ổ đĩa, đặt lại báo thức. */
  private settle(): void {
    if (this.broken) return;
    if (this.realm.urgent) {
      this.realm.urgent = false;
      this.save();
    }
    if (!this.realm.news.empty && !this.castTimer) {
      const wait = Math.max(0, this.lastCast + BROADCAST_MS - Date.now());
      if (wait) this.castTimer = setTimeout(() => this.cast(), wait);
      else this.cast();
    }
    if (this.realm.urgent) {
      this.realm.urgent = false;
      this.save();
    }
    const base = this.period, period = savePeriod(base, this.written().dong);
    if ((this.realm.dirty.size || this.metaDirty) && !this.saveTimer) this.saveTimer = setTimeout(() => this.save(), period * 1000);
    let next = this.realm.nextEvent();
    const arena = this.arenaWatched() ? nextArenaEvent(this.realm.arena) : null;
    if (arena !== null) next = Math.min(next ?? Infinity, arena);
    if (this.realm.fighting || arena !== null) {
      if (!this.beatTimer && this.ctx.getWebSockets().length) this.beatTimer = setTimeout(() => this.beat(), Math.max(0, next! - Date.now()));
      next = Date.now() + BATTLE_ALARM_MS;
    }
    // Đặt báo thức cũng tính là một dòng ghi. Sắp hết hạn mức thì reo thưa, kết quả vẫn đúng vì tính theo giờ
    if (next !== null && period > base) next = Math.max(next, Date.now() + period * 1000);
    if (next !== null && !this.online().size) next = quietAlarm(next, Date.now());
    // Báo thức đặt sớm hơn thì cứ để nó reo, thức dậy không có gì làm cũng rẻ hơn một lần ghi
    if (next !== null && (this.alarmAt === null || next < this.alarmAt)) {
      this.alarmAt = next;
      this.written().dong++;
      void this.ctx.storage.setAlarm(next);
    }
  }

  /** Bao nhiêu giây ghi ổ đĩa một lần */
  private get period(): number {
    return Number(this.env.NHIP_LUU ?? 15);
  }

  /** Đang có trận Nam - Bắc mà có người trong trận hoặc người xem đang nối. Không ai xem thì để báo thức tính bù. */
  private arenaWatched(): boolean {
    const m = this.realm.arena.tran;
    return !!m && this.ctx.getWebSockets().some((ws) => {
      const s = ws.deserializeAttachment() as Session | null;
      return s?.id !== undefined && (s.san || m.quan.some((u) => u.nguoi === s.id));
    });
  }

  private written(): { ngay: number; dong: number } {
    const day = today(undefined, Date.now()).ngay;
    if (this.meta.ghi?.ngay !== day) this.meta.ghi = { ngay: day, dong: 0 };
    return this.meta.ghi!;
  }

  /** Ghi mọi dòng có thay đổi trong cùng một giao dịch, nên dữ liệu không bao giờ lệch nhau. */
  private save(): void {
    clearTimeout(this.saveTimer ?? null);
    this.saveTimer = undefined;
    const rows = [...this.realm.dirty];
    if (this.broken) return;
    if (!rows.length && !this.metaDirty) return;
    this.written().dong += rows.length + 1;
    this.meta.bot = this.realm.botAt;
    this.ctx.storage.transactionSync(() => {
      const put = (id: number, data: string) => this.ctx.storage.sql.exec("INSERT INTO kho (id, data) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data", id, data);
      for (const r of rows) put(r, this.realm.row(r));
      put(META_ROW, JSON.stringify(this.meta));
    });
    this.realm.dirty.clear();
    this.metaDirty = false;
  }

  /** Gửi cho mỗi người phần thay đổi nằm trong vùng họ đang nhìn. */
  private cast(): void {
    clearTimeout(this.castTimer ?? null);
    this.castTimer = undefined;
    if (this.realm.news.empty) return;
    this.lastCast = Date.now();
    const online = this.online();
    for (const ws of this.ctx.getWebSockets()) {
      const s = ws.deserializeAttachment() as Session | null;
      if (s?.id === undefined) continue;
      this.sendUpdates(ws, s.id, s, online);
    }
    this.realm.news.clear();
  }

  /** Không dựng được tin cho một người thì người khác vẫn phải nhận tin của họ. */
  private sendUpdates(ws: WebSocket, id: number, s: Session, online: Set<number>): void {
    try {
      for (const m of updates(this.realm, id, s.o ?? null, online, s.san)) this.send(ws, m);
    } catch (e) {
      console.error(`Không gửi được tin cho người ${id}`, e);
    }
  }

  /** Những người chơi đang online. Một người mở nhiều cửa sổ chỉ tính một. */
  private online(leaving?: WebSocket): Set<number> {
    const ids = new Set<number>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === leaving || ws.readyState !== WebSocket.OPEN) continue;
      const id = (ws.deserializeAttachment() as Session | null)?.id;
      if (id !== undefined) ids.add(id);
    }
    return ids;
  }

  private castOnline(except: WebSocket): void {
    // Người vừa vào vẫn được tính, người vừa rời thì không
    const online = this.online(except.readyState === WebSocket.OPEN ? undefined : except);
    // Khách ghé xem, chào lại hay mở thêm cửa sổ thì vẫn những người đó, khỏi báo cho mọi người. Người vừa vào đã có số trong lời chào
    const who = [...online].sort((a, b) => a - b).join();
    if (who === this.lastOnline) return;
    this.lastOnline = who;
    for (const ws of this.ctx.getWebSockets()) {
      const id = (ws.deserializeAttachment() as Session | null)?.id;
      if (ws !== except) this.send(ws, { t: "online", online: online.size, cungBang: id === undefined ? [] : guildmatesOnline(this.realm, id, online) });
    }
  }

  private fail(ws: WebSocket, n: number | null, ma: ErrorCode): void {
    this.send(ws, { t: "loi", n, ma });
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Kết nối vừa đóng. webSocketClose sẽ dọn.
    }
  }
}
