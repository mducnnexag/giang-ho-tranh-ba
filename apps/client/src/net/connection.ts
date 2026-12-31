import type { Area, SectId } from "@giang-ho/core";
import { PING, PONG, PROTOCOL_VERSION, type ClientMessage, type ErrorCode, type ServerMessage } from "@giang-ho/protocol";
import type { Net, NetEvents, NetState, Order } from "./net";

type Unsent<T> = T extends unknown ? Omit<T, "n"> : never;

const RETRY = [1, 2, 4, 8];
const PING_EVERY = 25_000;
const LOOK_EVERY = 1000;

const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

/** Giữ kết nối tới máy chủ, tự nối lại, gửi lại lệnh chưa được trả lời, và đo chênh lệch giờ. */
export class Connection implements Net {
  private state: NetState = { status: "connecting" };
  /** Giờ máy chủ trừ giờ máy này, mili giây */
  private clockOffset = 0;
  private ws: WebSocket | null = null;
  /** Đã được chào trên kết nối hiện tại */
  private greeted = false;
  private playing = false;
  private readonly phien = randomId();
  private tries = 0;
  private seq = 0;
  private pingAt = 0;
  private helloAt = 0;
  private helloN = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pinger: ReturnType<typeof setInterval> | undefined;
  private readonly waiting = new Map<number, { m: ClientMessage; done: (e: ErrorCode | null) => void }>();
  private onLogin: ((e: ErrorCode | null) => void) | null = null;
  private area: Area | null = null;
  private sentArea = "";
  private lookTimer: ReturnType<typeof setTimeout> | undefined;
  private lookedAt = 0;
  private arena = false;

  constructor(private readonly url: string, private ma: string | null, private readonly on: NetEvents) {
    addEventListener("online", () => this.state.status === "lost" && this.connect());
    this.connect();
  }

  now(): number {
    return Date.now() + this.clockOffset;
  }

  join(ten: string, phai: SectId, maMoi: string, ma: string): Promise<ErrorCode | null> {
    this.ma = ma;
    return this.request({ t: "lapPhai", ten, phai, maMoi, ma });
  }

  login(ma: string): Promise<ErrorCode | null> {
    this.ma = ma;
    return new Promise((done) => {
      this.onLogin = done;
      if (this.greeted) this.hello();
    });
  }

  order(o: Order): Promise<ErrorCode | null> {
    return this.request(o);
  }

  look(area: Area): void {
    this.area = area;
    if (this.lookTimer) return;
    this.lookTimer = setTimeout(() => {
      this.lookTimer = undefined;
      this.sendLook();
    }, Math.max(0, this.lookedAt + LOOK_EVERY - Date.now()));
  }

  askSeason(): void {
    if (this.playing && this.greeted) this.send({ t: "xemMua", n: ++this.seq });
  }

  watchArena(on: boolean): void {
    this.arena = on;
    if (this.playing && this.greeted) this.send({ t: "xemSan", n: ++this.seq, mo: on });
  }

  private sendLook(): void {
    const key = String(this.area);
    if (!this.area || !this.playing || !this.greeted || key === this.sentArea) return;
    this.sentArea = key;
    this.lookedAt = Date.now();
    this.send({ t: "xem", n: ++this.seq, o: this.area });
  }

  private request(m: Unsent<ClientMessage>): Promise<ErrorCode | null> {
    return new Promise((done) => {
      const full = { ...m, n: ++this.seq } as ClientMessage;
      this.waiting.set(full.n, { m: full, done });
      if (this.greeted) this.send(full);
    });
  }

  private settle(n: number, e: ErrorCode | null): void {
    const w = this.waiting.get(n);
    this.waiting.delete(n);
    w?.done(e);
  }

  private set(s: NetState): void {
    this.state = s;
    this.on.state(s);
  }

  private connect(): void {
    clearTimeout(this.timer);
    if (this.state.status !== "lost") this.set({ status: "connecting" });
    const ws = (this.ws = new WebSocket(this.url));
    ws.onopen = () => this.hello();
    ws.onmessage = (e) => this.ws === ws && this.receive(String(e.data));
    ws.onclose = () => this.ws === ws && this.lost();
  }

  private hello(): void {
    this.helloAt = Date.now();
    this.helloN = ++this.seq;
    this.send({ t: "hello", n: this.helloN, phienBan: PROTOCOL_VERSION, phien: this.phien, ...(this.ma && { ma: this.ma }) });
  }

  private send(m: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private ping(): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    // Lần trước chưa có trả lời: đường truyền đã chết dù trình duyệt chưa biết
    if (this.pingAt) return this.ws.close();
    this.pingAt = performance.now();
    this.ws.send(PING);
  }

  private receive(data: string): void {
    if (data === PONG) {
      const latency = Math.round(performance.now() - this.pingAt);
      this.pingAt = 0;
      if (this.state.status === "online") this.set({ ...this.state, latency });
      return;
    }
    const m = JSON.parse(data) as ServerMessage;
    switch (m.t) {
      case "chao":
        this.greet(m);
        break;
      case "online":
        this.on.message(m); // ai trong bang đang online
        if (this.state.status === "online") this.set({ ...this.state, online: m.online });
        break;
      case "xong":
        this.settle(m.n, null);
        break;
      case "loi":
        if (m.ma === "sai_phien_ban") {
          this.ws!.onclose = null;
          this.ws!.close();
          this.set({ status: "outdated" });
        } else if (m.ma === "bi_khoa") {
          this.ws!.onclose = null;
          this.ws!.close();
          this.set({ status: "locked" });
        } else if (m.ma === "sai_ma") {
          // Đang lập phái mà rớt mạng thì mã chưa có trên máy chủ là chuyện thường: lệnh lập phái sẽ được gửi lại
          this.ma = null;
          this.onLogin?.("sai_ma");
          this.onLogin = null;
        } else if (m.n !== null) this.settle(m.n, m.ma);
        break;
      default:
        this.on.message(m);
    }
  }

  private greet(m: ServerMessage & { t: "chao" }): void {
    if (m.n === this.helloN) {
      const rtt = Date.now() - this.helloAt;
      this.clockOffset = m.gioMayChu + rtt / 2 - Date.now();
    }
    const fresh = !this.greeted;
    this.greeted = true;
    this.playing = !!m.toi;
    this.tries = 0;
    this.on.message(m);
    const latency = this.state.status === "online" ? this.state.latency : null;
    this.set({ status: "online", latency, online: m.online });
    if (m.toi) {
      // Đã vào được thì lệnh lập phái (nếu còn chờ) coi như xong
      for (const [n, w] of this.waiting) if (w.m.t === "lapPhai") this.settle(n, null);
      this.onLogin?.(null);
      this.onLogin = null;
    }
    this.sentArea = "";
    this.sendLook();
    if (!fresh) return;
    if (this.arena) this.watchArena(true);
    for (const w of this.waiting.values()) {
      if (w.m.t === "lapPhai") this.ma = w.m.ma;
      this.send(w.m);
    }
    this.pingAt = 0;
    clearInterval(this.pinger);
    this.pinger = setInterval(() => this.ping(), PING_EVERY);
    this.ping();
  }

  private lost(): void {
    clearInterval(this.pinger);
    this.pingAt = 0;
    this.greeted = false;
    const retryIn = RETRY[Math.min(this.tries++, RETRY.length - 1)]!;
    this.set({ status: "lost", retryIn });
    this.timer = setTimeout(() => this.connect(), retryIn * 1000);
  }
}
