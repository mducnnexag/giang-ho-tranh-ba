import type { Camp, Report } from "@giang-ho/core";
import { CODE_ALPHABET, CODE_LENGTH, PROTOCOL_VERSION, type ArmyView, type ServerMessage, type TrapView } from "@giang-ho/protocol";
import { INVITE, PORT } from "./server";

type Hi = Extract<ServerMessage, { t: "chao" }>;
export const code = () => Array.from(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)), (b) => CODE_ALPHABET[b & 31]).join("");
let serial = 0;
export const uniqueName = () => `T${process.pid.toString(36)}${Date.now().toString(36).slice(-4)}${(serial++).toString(36)}`;

/** Người chơi không có giao diện: nói thẳng giao thức với máy chủ. */
export class Bot {
  readonly got: ServerMessage[] = [];
  readonly armies = new Map<number, ArmyView>();
  /** Trại sơn tặc đang thấy */
  camps: Camp[] = [];
  traps: TrapView[] = [];
  private n = 0;
  private constructor(readonly ws: WebSocket) {
    ws.addEventListener("message", (e) => {
      const s = String(e.data);
      if (s === "pong") return void this.got.push({ t: "pong" } as never);
      const m = JSON.parse(s) as ServerMessage;
      this.got.push(m);
      if (m.t === "khuVuc") { this.armies.clear(); m.quan.forEach((a) => this.armies.set(a.id, a)); this.camps = m.trai; this.traps = m.bay; }
      if (m.t === "thayDoi") { m.quan?.forEach((a) => this.armies.set(a.id, a)); m.xoa?.forEach((id) => this.armies.delete(id)); if (m.bay) this.traps = m.bay; }
    });
  }
  /** headers: để giả làm máy ở mạng khác */
  static async open(port = PORT, headers: Record<string, string> = {}): Promise<Bot> {
    const ws = new WebSocket(`ws://localhost:${port}/ws`, { headers });
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("không nối được")); });
    return new Bot(ws);
  }
  raw(s: string): void { this.ws.send(s); }
  close(): void { this.ws.close(); }
  /** Gửi lệnh rồi chờ câu trả lời có cùng số thứ tự. */
  async ask(m: Record<string, unknown>, n = ++this.n): Promise<ServerMessage> {
    const from = this.got.length;
    this.raw(JSON.stringify({ ...m, n }));
    return this.until((r) => "n" in r && r.n === n, from);
  }
  async until(ok: (m: ServerMessage) => boolean, from = 0, ms = 8000): Promise<ServerMessage> {
    for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 15))) {
      const m = this.got.slice(from).find(ok);
      if (m) return m;
    }
    throw new Error(`không nhận được, chỉ có ${JSON.stringify(this.got.slice(from)).slice(0, 400)}`);
  }
  /** Báo cáo mới nhất, chờ tới khi có. */
  async report(ok: (r: Report) => boolean, ms = 30_000): Promise<Report> {
    const m = await this.until((m) => m.t === "baoCao" && m.bao.some(ok), 0, ms);
    return (m as { bao: Report[] }).bao.find(ok)!;
  }
  hello(ma?: string, phien = "phienthu1"): Promise<ServerMessage> {
    return this.ask({ t: "hello", phienBan: PROTOCOL_VERSION, phien, ...(ma && { ma }) });
  }
  join(ma: string, ten = uniqueName(), phai = "thieu_lam", maMoi = INVITE): Promise<ServerMessage> {
    return this.ask({ t: "lapPhai", ten, phai, maMoi, ma });
  }
  /** Lập phái, nhìn cả bản đồ, và trả về lời chào. */
  static async player(port = PORT, phai = "thieu_lam"): Promise<{ bot: Bot; ma: string; hi: Hi }> {
    const bot = await Bot.open(port), ma = code();
    await bot.hello();
    const hi = (await bot.join(ma, uniqueName(), phai)) as Hi;
    if (hi.t !== "chao" || !hi.toi) throw new Error(`không vào được: ${JSON.stringify(hi)}`);
    const from = bot.got.length;
    bot.raw(JSON.stringify({ t: "xem", n: ++bot.n, o: [0, 0, 8, 8] }));
    await bot.until((m) => m.t === "khuVuc", from);
    return { bot, ma, hi };
  }
}
