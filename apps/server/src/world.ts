import { DurableObject } from "cloudflare:workers";
import { META_ROW, WAR_HOURS, nextArenaEvent, Realm, type Area } from "@giang-ho/core";
import { PING, PONG, PROTOCOL_VERSION, applyOrder, arenaMessage, guildmatesOnline, meView, parseClientMessage, seasonMessage, snapshot, updates, welcome, type ClientMessage, type ErrorCode, type OrderMessage, type ServerMessage } from "@giang-ho/protocol";
import { createAdmin, isAdminPath, type AdminHost } from "./admin";
import { Bucket, FREE_WRITES, LAST_WRITES, URGENT_WRITES, bump, findSeat, isLocal, midnight, netOf, quietAlarm, savePeriod, seasonOptions, today, tooBig, type DayCount, type Seat } from "./guard";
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
/** Việc gần hơn mức này thì máy chủ cũng chưa kịp ngủ, nên hẹn giờ trong bộ nhớ, còn báo thức chỉ để phòng khi bị đẩy khỏi bộ nhớ */
const AWAKE_MS = 10_000;
/** Báo thức để phòng thì đặt xa chừng này, và chỉ dời sớm lên khi chênh quá mức này */
const ALARM_MS = 30_000;
/** Báo thức đúng giờ chỉ dời sớm lên khi chênh hơn mức này. Chênh ít hơn thì hẹn giờ trong bộ nhớ lo */
const ALARM_SLACK_MS = 2_000;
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
  /** Nhịp lệnh: người đã vào thì tính theo người, mở bao nhiêu cửa sổ cũng chung một xô. Chưa vào thì tính theo kết nối */
  private readonly buckets = new WeakMap<WebSocket, Bucket>();
  private readonly playerBuckets = new Map<number, Bucket>();
  /** Những ai online trong lần báo trước. Lúc máy chủ ngủ không ai vào ra được, nên thức dậy thì tính lại từ các kết nối còn đó */
  private lastOnline = this.onlineKey();
  private onlineAt = 0;
  private onlineTimer: ReturnType<typeof setTimeout> | undefined;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private castTimer: ReturnType<typeof setTimeout> | undefined;
  private beatTimer: ReturnType<typeof setTimeout> | undefined;
  private beatAt = 0;
  /** Mỗi lần đặt báo thức tốn một dòng ghi. Hết lượt đặt đúng giờ thì chuyển sang báo thức để phòng, máy chủ chịu khó thức */
  private readonly alarmBucket = new Bucket(1 / 20, 10, Date.now());
  private lastCast = 0;
  /** Lần ghi gần nhất tốn bao nhiêu dòng, để chia hạn mức còn lại */
  private lastRows = 0;
  private readonly bigRows = new Set<number>();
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
    if (ws.readyState !== WebSocket.OPEN) return; // đã ngắt mà tin gửi từ trước mới tới
    const now = Date.now(), s = ws.deserializeAttachment() as Session, bucket = this.bucketOf(ws, s.id, now);
    if (s.id !== undefined && this.meta.khoa?.includes(s.id)) {
      this.fail(ws, null, "bi_khoa");
      return ws.close(1008, "bi khoa");
    }
    if (!bucket.take(now)) {
      // Trả lời vài chục lần cho client thật biết mà chậm lại, còn cứ gửi mãi thì ngắt
      if (!bucket.flooding) return this.fail(ws, parseClientMessage(data)?.n ?? null, "qua_nhanh");
      if (ws.readyState === WebSocket.OPEN) ws.close(1008, "gui qua nhanh");
      return;
    }
    const m = parseClientMessage(data);
    if (!m) return this.fail(ws, null, "sai_dinh_dang");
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

  private bucketOf(ws: WebSocket, id: number | undefined, now: number): Bucket {
    let b = id === undefined ? this.buckets.get(ws) : this.playerBuckets.get(id);
    if (b) return b;
    b = new Bucket(5, 15, now);
    if (id === undefined) this.buckets.set(ws, b); else this.playerBuckets.set(id, b);
    return b;
  }

  /** Làm một lệnh. Luật chơi có lỗi thì người đó nhận câu báo lỗi, còn máy chủ vẫn chạy. */
  private order(id: number, m: OrderMessage, now: number): ErrorCode | null {
    try {
      return applyOrder(this.realm, id, m, now);
    } catch (e) {
      console.error(`Lệnh ${m.t} của người ${id} bị lỗi`, e);
      this.realm.tidy(now);
      return "loi_may_chu";
    }
  }

  private blank(): Realm {
    const r = new Realm(seasonOptions(this.env.MUA_TOC_DO || (this.env.BI_KIP_NGAY === "1" ? "0" : "")));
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
      this.save(true);
      const rows = new Map([...this.ctx.storage.sql.exec<{ id: number; data: string }>("SELECT id, data FROM kho ORDER BY id")].map((r) => [r.id, r.data]));
      // Phần chưa ghi xuống được, vì hết hạn mức chẳng hạn, thì lấy từ bộ nhớ
      if (!this.broken) for (const r of this.realm.dirty) { const data = this.rowData(r); if (data !== null) rows.set(r, data); }
      return [...rows].map(([id, data]) => ({ id, data })).sort((a, b) => a.id - b.id);
    },
    importRows: (rows) => {
      // Đọc thử hết vào một thế giới mới, có dòng hỏng thì dừng ở đây và chưa đụng gì tới dữ liệu cũ
      const next = this.blank();
      for (const r of rows) if (r.id !== META_ROW) next.load(r.id, r.data);
      const row = rows.find((r) => r.id === META_ROW), saved = row && (JSON.parse(row.data) as Meta), ghi = this.written();
      next.botAt = saved ? this.botFrom(saved) : 0;
      const [seed, secret] = crypto.getRandomValues(new Uint32Array(2));
      next.start(Date.now(), seed!, secret!);
      next.advance(Date.now());
      // Ai đang bị khóa ở bản này hay bản kia đều vẫn bị khóa. Tìm theo mã khôi phục, vì cùng một số thứ tự có thể là người khác
      const khoa = new Set(saved?.khoa);
      for (const id of this.meta.khoa ?? []) {
        const p = this.realm.players.get(id), same = p ? next.findByKey(p.key) : next.players.get(id);
        if (same) khoa.add(same.id);
      }
      // Hạn mức ghi và số lần đoán mã tính theo hôm nay chứ không theo ngày sao lưu
      const meta: Meta = { ...this.meta, bot: saved?.bot, khoa: [...khoa], ghi: { ...ghi, dong: ghi.dong + rows.length * 2 } };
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
      this.bigRows.clear();
      this.playerBuckets.clear();
      // Mọi người đang cầm dữ liệu cũ. Đóng kết nối thì client tự nối lại và nhận bản mới
      for (const ws of this.ctx.getWebSockets()) ws.close(1012, "nap lai");
      this.settle();
    },
    stats: () => ({
      online: this.online().size, daGhi: this.written().dong, hanMuc: FREE_WRITES, thucTu: this.born, hong: this.broken, quaLon: [...this.bigRows], viecLoi: this.realm.faults,
      nguoi: [...this.realm.players.values()].map((p) => ({ id: p.id, ten: p.name, khoa: !!this.meta.khoa?.includes(p.id) })),
    }),
    ban: (id, khoa) => {
      if (!this.realm.players.has(id)) return false;
      this.meta.khoa = [...(this.meta.khoa ?? []).filter((k) => k !== id), ...(khoa ? [id] : [])];
      this.metaDirty = true;
      this.save(true);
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
        bump(count.sai, s.ip);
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
      bump(this.meta.dem!.tao, s.ip);
      this.metaDirty = true;
      this.save(true); // tài khoản mới thì ghi ngay, không chờ nhịp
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
    if ((this.alarmAt ?? Infinity) - Date.now() > this.savePeriod() * 1000) this.save();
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
    this.saveUrgent();
    if (!this.realm.news.empty && !this.castTimer) {
      const wait = Math.max(0, this.lastCast + BROADCAST_MS - Date.now());
      if (wait) this.castTimer = setTimeout(() => this.cast(), wait);
      else this.cast();
    }
    this.saveUrgent();
    this.armSave();
    const now = Date.now(), watched = this.online().size > 0, period = this.savePeriod();
    let next = this.realm.nextEvent();
    const arena = this.arenaWatched() ? nextArenaEvent(this.realm.arena) : null;
    if (arena !== null) next = Math.min(next ?? Infinity, arena);
    if (next === null) return;
    // Đặt báo thức cũng tính là một dòng ghi. Sắp hết hạn mức thì reo thưa, kết quả vẫn đúng vì tính theo giờ
    let at = watched ? Math.max(next, now + ALARM_MS) : quietAlarm(next, now), slack = ALARM_MS;
    if (watched && period <= this.period && next - now >= AWAKE_MS && (this.alarmAt ?? Infinity) - next > ALARM_SLACK_MS && this.alarmBucket.take(now)) {
      at = next;
      slack = ALARM_SLACK_MS;
    }
    if (period > this.period) at = Math.max(at, now + period * 1000);
    if (this.written().dong >= FREE_WRITES - LAST_WRITES) at = Math.max(at, midnight(now) + 1000);
    // Báo thức đặt sớm hơn thì cứ để nó reo, thức dậy không có gì làm cũng rẻ hơn một lần ghi
    if (this.alarmAt === null || this.alarmAt - at > slack) {
      this.alarmAt = at;
      this.written().dong++;
      void this.ctx.storage.setAlarm(at);
    }
    if (!watched || next >= this.alarmAt || (this.beatTimer && this.beatAt <= next)) return;
    clearTimeout(this.beatTimer ?? null);
    this.beatAt = next;
    this.beatTimer = setTimeout(() => this.beat(), Math.max(0, next - now));
  }

  /** Vừa có chuyện không được phép mất thì ghi ngay, không chờ nhịp. */
  private saveUrgent(): void {
    if (!this.realm.urgent) return;
    this.realm.urgent = false;
    this.save(true);
  }

  private armSave(): void {
    if ((this.realm.dirty.size || this.metaDirty) && !this.saveTimer) this.saveTimer = setTimeout(() => this.save(), this.savePeriod() * 1000);
  }

  private savePeriod(): number {
    return savePeriod(this.period, this.written().dong, Math.max(this.lastRows, this.realm.dirty.size) + 2, Date.now());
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

  /** Nội dung một dòng để ghi. null = dòng bị lỗi hoặc quá lớn: bỏ qua riêng dòng đó, đừng làm hỏng những dòng khác. */
  private rowData(row: number): string | null {
    try {
      const data = this.realm.row(row);
      if (!tooBig(data)) {
        this.bigRows.delete(row);
        return data;
      }
      console.error(`Dòng ${row} quá lớn, chưa ghi được: ${data.length} ký tự`);
    } catch (e) {
      console.error(`Không dựng được dòng ${row}`, e);
    }
    this.bigRows.add(row);
    return null;
  }

  /** Ghi mọi dòng có thay đổi trong cùng một giao dịch, nên dữ liệu không bao giờ lệch nhau. urgent = không chờ được, dùng cả phần chừa lại. */
  private save(urgent = false): void {
    clearTimeout(this.saveTimer ?? null);
    this.saveTimer = undefined;
    if (this.broken || (!this.realm.dirty.size && !this.metaDirty)) return;
    const used = this.written(), rows: [number, string][] = [];
    // Hết phần ghi của hôm nay thì giữ trong bộ nhớ, sang ngày mới ghi tiếp
    if (used.dong + this.realm.dirty.size + 1 > FREE_WRITES - (urgent ? LAST_WRITES : URGENT_WRITES)) return this.armSave();
    for (const r of this.realm.dirty) { const data = this.rowData(r); if (data !== null) rows.push([r, data]); }
    if (!rows.length && !this.metaDirty) return;
    used.dong += rows.length + 1;
    this.meta.bot = this.realm.botAt;
    try {
      this.ctx.storage.transactionSync(() => {
        for (const [id, data] of [...rows, [META_ROW, JSON.stringify(this.meta)] as const]) this.ctx.storage.sql.exec("INSERT INTO kho (id, data) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data", id, data);
      });
    } catch (e) {
      console.error("Ghi ổ đĩa thất bại, sẽ thử lại", e);
      return this.armSave();
    }
    this.lastRows = rows.length;
    for (const [r] of rows) this.realm.dirty.delete(r);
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

  private onlineKey(leaving?: WebSocket): string {
    return [...this.online(leaving)].sort((a, b) => a - b).join();
  }

  private castOnline(except?: WebSocket): void {
    // Người vừa vào vẫn được tính, người vừa rời thì không
    const leaving = except?.readyState === WebSocket.OPEN ? undefined : except, online = this.online(leaving);
    // Khách ghé xem, chào lại hay mở thêm cửa sổ thì vẫn những người đó, khỏi báo cho mọi người. Người vừa vào đã có số trong lời chào
    const who = this.onlineKey(leaving), wait = this.onlineAt + BROADCAST_MS - Date.now();
    if (who === this.lastOnline) return;
    // Ra vào liên tục thì mỗi giây báo một lần, không để một người chào qua chào lại mà làm cả máy chủ gửi tin
    if (wait > 0) {
      this.onlineTimer ??= setTimeout(() => { this.onlineTimer = undefined; this.castOnline(); }, wait);
      return;
    }
    this.onlineAt = Date.now();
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
