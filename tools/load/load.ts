/**
 * Thử tải: nhiều người chơi giả cùng vào một máy chủ, chơi như người thật, rồi đo.
 *
 *   npm run load -- --nguoi 50 --phut 30
 *   npm run load -- --nguoi 20 --phut 63 --mua 672     # trọn một mùa 4 tuần nén còn 1 giờ, chơi đủ bang hội, chọn phe, Nam - Bắc, đánh nhau
 *
 * Tự bật một máy chủ riêng (dữ liệu trắng, cổng 8797) và tự tắt khi xong. Không đụng tới thế giới đang chơi.
 */
import { spawn, execFileSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BASE_ID, BUILDING_IDS, SEASON_RULE_IDS, STANCE_IDS, TROOP_IDS, checkTrain, checkUpgrade, trainBatch, type Camp, type Economy, type GuildBrief, type Point, type ScrollView, type SeasonView } from "@giang-ho/core";
import { CODE_ALPHABET, CODE_LENGTH, PING, PONG, PROTOCOL_VERSION, type GuildView, type ServerMessage } from "@giang-ho/protocol";

const arg = (name: string, or: number) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : Number(process.argv[i + 1]); };
const PEOPLE = arg("nguoi", 50), MINUTES = arg("phut", 30), PORT = arg("cong", 8797), SPEED = arg("mua", 0);
const ROOT = resolve(process.env.GOC ?? "."), STORE = resolve(ROOT, "apps/server/.wrangler/load"), KEY = "khoa-thu-tai-0123456789";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)), (b) => CODE_ALPHABET[b & 31]).join("");
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const pct = (list: number[], p: number) => { const s = [...list].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0; };

const total = { nhan: 0, byte: 0, gui: 0, loi: {} as Record<string, number>, rot: 0, tre: [] as number[], ping: [] as number[], tran: 0 };
/** Mỗi lần sang tuần mới: "mùa.tuần" và giờ đầu tiên có người được báo */
const weeks = new Map<string, number>();

class Player {
  private ws!: WebSocket;
  private n = 0;
  private readonly wait = new Map<number, { t: number; done: (m: ServerMessage) => void }>();
  private pinged = 0;
  private readonly ma = code();
  me: { id: number; base: Point; eco: Economy } | null = null;
  camps: Camp[] = [];
  private foes: number[] = [];
  private guilds: GuildBrief[] = [];
  private guild: GuildView["bang"] = null;
  private season: SeasonView | null = null;
  private scroll: ScrollView | null = null;
  alive = true;
  private readonly duels = new Set<number>();

  constructor(private readonly i: number) {}

  async start(): Promise<void> {
    await this.open();
    const m = await this.ask({ t: "lapPhai", ten: `Tải ${this.i}`, phai: pick(["thieu_lam", "duong_mon", "con_lon"]), maMoi: "thu-tai", ma: this.ma });
    if (m.t !== "chao" || !m.toi) throw new Error(JSON.stringify(m));
    await this.look();
  }

  private async open(): Promise<void> {
    this.ws = new WebSocket(`ws://localhost:${PORT}/ws`);
    await new Promise<void>((ok, no) => { this.ws.onopen = () => ok(); this.ws.onerror = () => no(new Error("không nối được")); });
    this.ws.onmessage = (e) => this.hear(String(e.data));
    this.ws.onclose = () => { if (this.alive) { total.rot++; void this.again(); } };
    await this.ask({ t: "hello", phienBan: PROTOCOL_VERSION, phien: `tai${this.i}xxxx`, ...(this.me && { ma: this.ma }) });
  }
  private async again(): Promise<void> {
    await sleep(500 + Math.random() * 1500);
    await this.open().then(() => this.look()).catch(() => { if (this.alive) void this.again(); });
  }

  private hear(s: string): void {
    total.nhan++; total.byte += s.length;
    if (s === PONG) return void total.ping.push(performance.now() - this.pinged);
    const m = JSON.parse(s) as ServerMessage;
    if ("n" in m && m.n !== null && this.wait.has(m.n)) {
      const w = this.wait.get(m.n)!;
      this.wait.delete(m.n);
      total.tre.push(performance.now() - w.t);
      w.done(m);
    }
    if (m.t === "loi") total.loi[m.ma] = (total.loi[m.ma] ?? 0) + 1;
    if (m.t === "chao" && m.toi) this.me = m.toi;
    if (m.t === "khuVuc") { this.camps = m.trai; this.foes = m.nha.map((b) => b.id).filter((id) => id !== this.me?.id); }
    if (m.t === "dsBang") this.guilds = m.ds;
    if (m.t === "bang") this.guild = m.bang;
    if (m.t === "biKip") this.scroll = m.sach;
    if (m.t === "mua") { this.season = m.mua; const k = `${m.mua.so}.${m.mua.pha.tuan || "nghỉ"}`; if (!weeks.has(k)) weeks.set(k, Date.now()); }
    if (m.t === "luanVo") for (const l of m.luan) if (!this.duels.has(l.doi)) { this.duels.add(l.doi); setTimeout(() => this.duels.delete(l.doi), 20_000); void this.ask({ t: "chonThe", doi: l.doi, the: [pick(STANCE_IDS), pick(STANCE_IDS), pick(STANCE_IDS)] }); }
    if (m.t === "thayDoi" && m.tran?.length) total.tran++;
    if ("toi" in m && m.toi && m.t !== "chao") this.me = { ...this.me!, ...(m.toi as object) };
  }

  ask(m: Record<string, unknown>): Promise<ServerMessage> {
    const n = ++this.n;
    total.gui++;
    return new Promise((done) => {
      this.wait.set(n, { t: performance.now(), done });
      this.ws.send(JSON.stringify({ ...m, n }));
      setTimeout(() => { if (this.wait.delete(n)) { total.loi.khong_tra_loi = (total.loi.khong_tra_loi ?? 0) + 1; done({ t: "loi", n, ma: "khong_toi_duoc" }); } }, 10_000);
    });
  }

  /** Nhìn vùng quanh nhà hoặc lướt đi xem chỗ khác, như người kéo bản đồ. */
  look(at: Point = this.me!.base): Promise<void> | void {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    const c = at.map((v) => Math.floor(v / 32)) as Point, lo = (v: number) => Math.max(0, v - 1), hi = (v: number) => Math.min(8, v + 2);
    this.ws.send(JSON.stringify({ t: "xem", n: ++this.n, o: [lo(c[0]), lo(c[1]), hi(c[0]), hi(c[1])] }));
  }

  async play(until: number): Promise<void> {
    await sleep(Math.random() * 8000);
    while (Date.now() < until) {
      await this.turn().catch(() => {});
      await sleep(4000 + Math.random() * 14_000);
    }
    this.alive = false;
    this.ws.close();
  }

  private async turn(): Promise<void> {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    this.pinged = performance.now();
    this.ws.send(PING);
    if (SPEED && Math.random() < 0.4) return void (await this.social());
    const r = Math.random(), { base, eco } = this.me!, now = Date.now();
    if (r < 0.3) return void this.look([Math.random() * 256, Math.random() * 256]);
    if (r < 0.4) return void this.look();
    if (r < 0.55) {
      const camps = this.camps.filter((c) => c.cap <= 2 && c.tu <= now);
      if (camps.length) return void (await this.ask({ t: "hanhQuan", doi: 0, dich: { muc: pick(camps).id } }));
    }
    if (r < 0.75) return void (await this.ask({ t: "hanhQuan", doi: 0, dich: [base[0] + Math.random() * 30 - 15, base[1] + Math.random() * 30 - 15].map((v) => Math.min(250, Math.max(6, v))) }));
    if (r < 0.8) return void (await this.ask({ t: "rutQuan", doi: 0 }));
    if (r < 0.9) {
      const b = BUILDING_IDS.find((b) => !checkUpgrade(eco, b, now));
      if (b) await this.ask({ t: "xay", ct: b });
      return;
    }
    const he = pick(TROOP_IDS), n = Math.min(40, trainBatch(eco));
    if (!checkTrain(eco, he, 0, n, now)) await this.ask({ t: "luyen", he, bac: 0, so: n });
  }

  /** Những việc chỉ có trong một mùa thật: bang hội, phe, Nam - Bắc, đánh người khác, nói chuyện. Bị từ chối (chưa tới tuần, ngoài giờ) cũng là chuyện thường. */
  private async social(): Promise<unknown> {
    const v = this.season, lead = this.guild && this.guild.members.find((m) => m.id === this.me!.id)?.role === "bang_chu";
    const todo: (() => unknown)[] = [
      () => this.ws.send(JSON.stringify({ t: "xemMua", n: ++this.n })),
      () => this.ask({ t: "namBac", viec: { loai: "vao", he: pick(TROOP_IDS) } }),
      () => this.ask({ t: "noi", kenh: this.guild && Math.random() < 0.5 ? "bang" : "the_gioi", chu: `Tin thử số ${this.n}` }),
      () => this.ask({ t: "nhanThuong" }),
      () => this.ask({ t: "chua", so: 50 }),
    ];
    if (this.foes.length) todo.push(() => this.ask({ t: "hanhQuan", doi: 0, dich: { muc: BASE_ID + pick(this.foes) } }), () => this.ask({ t: "doTham", dich: { muc: BASE_ID + pick(this.foes) } }));
    if (!this.guild) todo.push(() => (this.i % 5 && this.guilds.length ? this.ask({ t: "xinBang", bang: pick(this.guilds).id }) : this.ask({ t: "lapBang", ten: `Bang Thử ${this.i}`, tat: `BT${this.i}` })));
    if (this.scroll?.place && this.scroll.phase === "dat") todo.push(() => this.ask({ t: "hanhQuan", doi: 0, dich: this.scroll!.place }));
    if (lead) for (const q of this.guild!.requests) todo.push(() => this.ask({ t: "duyetDon", ai: q.id, nhan: true }));
    if (v?.pha.co.chinhTa && v.toi && !v.toi.phe && v.toi.quyen) todo.push(() => this.ask({ t: "chonPhe", phe: pick(["chinh", "ta"]) }));
    if (v?.hanChonLuat && v.minhChu?.toi) todo.push(() => this.ask({ t: "chonLuat", luat: pick(SEASON_RULE_IDS.filter((id) => id !== v.luat)) }));
    return pick(todo)();
  }
}

/** Mức dùng CPU (giây) và bộ nhớ (MB) của các tiến trình máy chủ. */
function usage(pgid: number): { cpu: number; mb: number } {
  const out = execFileSync("ps", ["-eo", "pgid,cputimes,rss,comm"], { encoding: "utf8" });
  let cpu = 0, mb = 0;
  for (const line of out.split("\n").slice(1)) {
    const [g, c, r, name] = line.trim().split(/\s+/);
    if (Number(g) === pgid && name?.includes("workerd")) { cpu += Number(c); mb += Number(r) / 1024; }
  }
  return { cpu, mb };
}

async function main(): Promise<void> {
  rmSync(STORE, { recursive: true, force: true });
  const vars = { MA_MOI: "thu-tai", GIOI_HAN_IP: "9999", BAO_HO_GIO: "0", KHOA_QUAN_TRI: KEY, ...(SPEED && { MUA_TOC_DO: String(SPEED), BI_KIP_NGAY: "1" }) };
  const server = spawn("npx", ["wrangler", "dev", "-c", resolve(ROOT, "apps/server/wrangler.jsonc"), "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--persist-to", STORE, ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])], { cwd: ROOT, stdio: "ignore", detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
  const stop = () => { try { process.kill(-server.pid!, "SIGKILL"); } catch { /* đã tắt */ } };
  process.on("exit", stop);
  process.on("SIGINT", () => process.exit(1));
  for (let i = 0; i < 120 && !(await fetch(`http://localhost:${PORT}/`).then((r) => r.ok, () => false)); i++) await sleep(250);

  const people = Array.from({ length: PEOPLE }, (_, i) => new Player(i));
  for (const p of people) await p.start();
  const t0 = Date.now(), until = t0 + MINUTES * 60_000, before = usage(server.pid!);
  Object.assign(total, { nhan: 0, byte: 0, gui: 0, loi: {}, rot: 0, tre: [], ping: [], tran: 0 });
  const stats = () => fetch(`http://localhost:${PORT}/quan-tri/so-lieu`, { headers: { Authorization: `Bearer ${KEY}` } }).then((r) => r.json() as Promise<{ online: number; daGhi: number; hong: boolean; quaLon: number[]; viecLoi: string[] }>);
  const wrote = (await stats()).daGhi;
  console.log(`${PEOPLE} người đã vào. Chơi ${MINUTES} phút.`);

  const memory: number[] = [];
  const report = async () => {
    const s = (Date.now() - t0) / 1000, u = usage(server.pid!), st = await stats();
    memory.push(u.mb);
    return {
      phut: +(s / 60).toFixed(1), online: st.online, tinMoiGiayMoiNguoi: +(total.nhan / s / PEOPLE).toFixed(2), kbMoiGiayMoiNguoi: +(total.byte / 1024 / s / PEOPLE).toFixed(2),
      tre: { p50: Math.round(pct(total.tre, 0.5)), p95: Math.round(pct(total.tre, 0.95)), p99: Math.round(pct(total.tre, 0.99)), caoNhat: Math.round(Math.max(0, ...total.tre.slice(-5000))) },
      ping: { p50: Math.round(pct(total.ping, 0.5)), p95: Math.round(pct(total.ping, 0.95)) },
      cpuPhanTram: +(((u.cpu - before.cpu) / s) * 100).toFixed(1), boNhoMb: Math.round(u.mb), dongGhiMoiGio: Math.round(((st.daGhi - wrote) / s) * 3600), lenh: total.gui, rot: total.rot, loi: total.loi, tinTranDanh: total.tran, viecLoi: st.viecLoi, hong: st.hong, quaLon: st.quaLon,
      ...(SPEED && { mua: Object.fromEntries([...weeks].map(([k, t]) => [k, +((t - t0) / 60_000).toFixed(1)])) }),
    };
  };
  const all = Promise.all(people.map((p) => p.play(until)));
  while (Date.now() < until - 1000) {
    await sleep(Math.min(60_000, until - Date.now() - 500));
    console.log(JSON.stringify(await report()));
  }
  const last = await report();
  await all;
  const out = { nguoi: PEOPLE, giaoThuc: PROTOCOL_VERSION, ...last, boNhoDauCuoi: [Math.round(memory[0]!), Math.round(memory.at(-1)!)] };
  writeFileSync(resolve(ROOT, SPEED ? "tools/load/ket-qua-mua.json" : "tools/load/ket-qua.json"), JSON.stringify(out, null, 2) + "\n");
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}
void main();
