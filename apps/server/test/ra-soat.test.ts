/**
 * RÀ SOÁT BẢO MẬT phần máy chủ. Mỗi bài chứng minh một lỗi ĐANG CÓ: bài xanh nghĩa là khai thác được.
 * Sửa xong lỗi nào thì bài đó đỏ, khi ấy đổi các dòng có chữ "SAI" thành kết quả đúng ghi ngay bên cạnh.
 * Lớp World chạy thật, chỉ thay ổ đĩa, báo thức và ổ cắm mạng của Cloudflare bằng đồ giả ở dưới.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGuild, type Player, type Point, type Realm } from "@giang-ho/core";
import { PROTOCOL_VERSION } from "@giang-ho/protocol";
import { CONFIRM_TEXT } from "../src/admin";
import { FREE_WRITES, savePeriod } from "../src/guard";

vi.mock("cloudflare:workers", () => ({ DurableObject: class { constructor(readonly ctx: unknown, readonly env: unknown) {} } }));
const { World } = await import("../src/world");

const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN;
const NOON = Date.UTC(2026, 11, 16, 5); // 12:00 giờ Việt Nam
const KEY = "khoa-thu-nghiem-0123456789", INVITE = "moi-ban-choi";
/** Giới hạn thật của Durable Object: một chuỗi hay một dòng tối đa 2 MB */
const MAX_ROW = 2 * 1024 * 1024;

class Socket {
  readyState = 1;
  got: { t: string; ma?: string }[] = [];
  private note: string | null = null;
  send(text: string): void { if (this.readyState !== 1) throw new Error("đã đóng"); this.got.push(JSON.parse(text)); }
  close(): void { this.readyState = 3; }
  serializeAttachment(v: unknown): void { this.note = JSON.stringify(v); }
  deserializeAttachment(): unknown { return this.note === null ? null : JSON.parse(this.note); }
}

/** Ổ đĩa sống lâu hơn World: tắt máy rồi dựng World mới trên cùng Disk là đúng cảnh máy chủ ngủ dậy. */
class Disk {
  rows = new Map<number, string>();
  alarm: number | null = null;
  /** Số dòng đã ghi vì lưu, và số lần đặt báo thức (mỗi lần cũng tính một dòng) */
  written = 0;
  alarms = 0;
  sockets: Socket[] = [];
  ready: Promise<unknown> = Promise.resolve();
  ctx() {
    const exec = (q: string, id?: number, data?: string) => {
      if (q.startsWith("SELECT")) return [...this.rows].sort(([a], [b]) => a - b).map(([k, d]) => ({ id: k, data: d }));
      if (q.startsWith("DELETE")) this.rows.clear();
      if (q.startsWith("INSERT")) {
        if (new TextEncoder().encode(data).length > MAX_ROW) throw new Error("string or blob too big: SQLITE_TOOBIG");
        this.rows.set(id!, data!);
        this.written++;
      }
      return [];
    };
    return {
      setWebSocketAutoResponse() {},
      acceptWebSocket: (ws: Socket) => void this.sockets.push(ws),
      getWebSockets: () => this.sockets.filter((s) => s.readyState === 1),
      blockConcurrencyWhile: (f: () => Promise<unknown>) => (this.ready = f()),
      storage: {
        sql: { exec },
        transactionSync: (f: () => void) => { const old = new Map(this.rows); try { f(); } catch (e) { this.rows = old; throw e; } },
        getAlarm: async () => this.alarm,
        setAlarm: async (t: number) => { this.alarm = t; this.alarms++; },
      },
    };
  }
}
type Live = Pick<InstanceType<typeof World>, "fetch" | "webSocketMessage" | "alarm"> & { realm: Realm; meta: { khoa?: number[]; ghi?: { ngay: number; dong: number } }; saveTimer: unknown };

let disk: Disk;
async function boot(env: Record<string, string> = {}): Promise<Live> {
  const w = new (World as unknown as new (ctx: unknown, env: unknown) => Live)(disk.ctx(), { MA_MOI: INVITE, KHOA_QUAN_TRI: KEY, BAO_HO_GIO: "0", MUA_TOC_DO: "0", ...env });
  await disk.ready;
  return w;
}
async function plug(w: Live, ip: string): Promise<Socket | number> {
  const before = disk.sockets.length, r = await w.fetch(new Request("https://game.test/ws", { headers: { "CF-Connecting-IP": ip } }));
  return disk.sockets.length > before ? disk.sockets.at(-1)! : r.status;
}
let serial = 0;
const code = () => String(++serial).padStart(26, "0");
const say = (w: Live, ws: Socket, m: object) => w.webSocketMessage(ws as unknown as WebSocket, JSON.stringify(m));
const errors = (ws: Socket) => ws.got.filter((g) => g.t === "loi").map((g) => g.ma);
async function enroll(w: Live, name: string, ip: string, ma = code()): Promise<{ ws: Socket; p: Player; ma: string }> {
  const ws = (await plug(w, ip)) as Socket;
  await say(w, ws, { t: "lapPhai", n: 1, ten: name, phai: "thieu_lam", maMoi: INVITE, ma });
  return { ws, ma, p: [...w.realm.players.values()].find((p) => p.name === name)! };
}
const letters = (i: number) => String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26));
const near = ([x, z]: Point, d: number): Point => [x + (x > 128 ? -d : d), z];

beforeEach(() => {
  vi.useFakeTimers({ now: NOON, toFake: ["Date", "setTimeout", "clearTimeout"] });
  disk = new Disk();
  serial = 0;
  let seed = 7;
  vi.spyOn(crypto, "getRandomValues").mockImplementation((a) => { if (a instanceof Uint32Array) a.forEach((_, i) => (a[i] = (seed = (seed * 48271) % 2147483647))); return a; });
  vi.stubGlobal("WebSocketRequestResponsePair", class {});
  vi.stubGlobal("WebSocketPair", class { 0 = new Socket(); 1 = new Socket(); });
  // Response của Node không cho mã 101
  const Real = Response;
  vi.stubGlobal("Response", class extends Real { constructor(b?: BodyInit | null, i?: ResponseInit) { super(b, i?.status === 101 ? { ...i, status: 200 } : i); } });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("sập, nghẽn", () => {
  it("M1 thám tử tới nơi thì quân đã về nhà: máy chủ ngủ dậy vẫn chạy, chủ thám tử được báo mục tiêu đã đi mất", async () => {
    const w = await boot(), complaints = vi.spyOn(console, "error");
    const all = [];
    for (let i = 0; i < 6; i++) all.push(await enroll(w, `Phái ${letters(i)}`, `203.0.113.${i}`));
    const a = all[0]!, b = all.slice(1).sort((x, y) => Math.hypot(y.p.base[0] - a.p.base[0], y.p.base[1] - a.p.base[1]) - Math.hypot(x.p.base[0] - a.p.base[0], x.p.base[1] - a.p.base[1]))[0]!;
    await say(w, b.ws, { t: "hanhQuan", n: 2, doi: 0, dich: near(b.p.base, 7) });
    expect(w.realm.armyOf(b.p.id, 0)).toBeTruthy();
    vi.advanceTimersByTime(2 * SEC);
    await say(w, a.ws, { t: "doTham", n: 2, dich: { muc: b.p.id * 8 } });
    const { den } = w.realm.scouts[0]!;
    await say(w, b.ws, { t: "rutQuan", n: 3, doi: 0 });
    while (Date.now() < den - 5 * SEC) { // máy chủ chạy bình thường, báo thức reo đúng giờ, nhịp ghi đĩa 15 giây
      vi.advanceTimersByTime(SEC);
      if (disk.alarm !== null && disk.alarm <= Date.now()) { disk.alarm = null; await w.alarm(); }
    }
    expect(w.realm.armyOf(b.p.id, 0)).toBeUndefined();
    expect(errors(a.ws).concat(errors(b.ws))).toEqual([]);

    // Máy chủ bị đẩy khỏi bộ nhớ (ngủ, hoặc Cloudflare dời máy), rồi báo thức đánh thức dậy
    for (const wait of [10 * SEC, HOUR, 24 * HOUR]) {
      vi.setSystemTime(den + wait);
      const again = await boot();
      expect(again.realm.scouts).toEqual([]);
      expect(again.realm.reports.get(a.p.id)![0]!.chu).toBe("Mục tiêu đã đi mất.");
    }
    expect(complaints).not.toHaveBeenCalled();
  });

  it("dữ liệu hỏng tới mức không mở được thì vẫn vào trang quản trị tải về và nạp bản sao lưu được, không ghi đè lên bản cũ", async () => {
    let w = await boot();
    const { p, ma } = await enroll(w, "An", "203.0.113.1");
    const admin = (path: string, body?: object) => w.fetch(new Request(`https://game.test/quan-tri${path}`, { method: body ? "POST" : "GET", body: body && JSON.stringify(body), headers: { "CF-Connecting-IP": "203.0.113.99", Authorization: `Bearer ${KEY}` } }));
    const saoLuu = await (await admin("/sao-luu")).json();
    vi.spyOn(console, "error").mockImplementation(() => {});
    disk.rows.set(p.id, '{"nguoi":[{"id":1}]}');
    const bad = new Map(disk.rows);
    w = await boot();
    expect(await plug(w, "203.0.113.1")).toBe(503);
    vi.advanceTimersByTime(MIN);
    await w.alarm();
    expect(disk.rows).toEqual(bad);
    expect(await (await admin("/so-lieu")).json()).toMatchObject({ hong: true });
    expect(((await (await admin("/sao-luu")).json()) as { dong: { id: number; data: string }[] }).dong.find((r) => r.id === p.id)!.data).toBe(bad.get(p.id));
    expect((await admin("/nap", { xacNhan: CONFIRM_TEXT, saoLuu })).status).toBe(200);
    expect(await (await admin("/so-lieu")).json()).toMatchObject({ hong: false });
    const ws = (await plug(w, "203.0.113.1")) as Socket;
    await say(w, ws, { t: "hello", n: 1, phienBan: PROTOCOL_VERSION, ma });
    expect(ws.got[0]).toMatchObject({ t: "chao", toi: { id: p.id } });
  });

  it("một lệnh hay một tin bị lỗi chỉ hỏng phần của người đó", async () => {
    const w = await boot(), a = await enroll(w, "An", "203.0.113.1"), b = await enroll(w, "Bình", "203.0.113.2"), { mach } = a.p;
    vi.advanceTimersByTime(2 * SEC);
    const complaints = vi.spyOn(console, "error").mockImplementation(() => {});
    Object.defineProperty(a.p, "mach", { get() { throw new Error("hỏng"); }, configurable: true, enumerable: true });
    await say(w, a.ws, { t: "tayTuy", n: 5 });
    expect(errors(a.ws)).toEqual(["loi_may_chu"]);
    w.realm.news.toi.add(a.p.id).add(b.p.id);
    b.ws.got.length = 0;
    await say(w, b.ws, { t: "xay", n: 5, ct: "tong_dan" });
    vi.advanceTimersByTime(2 * SEC);
    expect(b.ws.got.map((g) => g.t)).toEqual(expect.arrayContaining(["xong", "toi"]));
    expect(w.realm.news.empty).toBe(true);
    expect(complaints).toHaveBeenCalled();
    Object.defineProperty(a.p, "mach", { value: mach, configurable: true, enumerable: true, writable: true });
    await say(w, a.ws, { t: "xay", n: 6, ct: "tong_dan" });
    expect(a.ws.got).toContainEqual({ t: "xong", n: 6 });
  });

  it("M2 400 kết nối trống từ một máy, không cần mã mời, khóa cửa máy chủ vô thời hạn", async () => {
    const w = await boot();
    for (let i = 0; i < 400; i++) expect(await plug(w, "198.51.100.1")).toBeInstanceOf(Socket); // SAI. Đúng: mỗi IP vài kết nối, ví dụ 10
    vi.advanceTimersByTime(24 * HOUR);
    expect(await plug(w, "203.0.113.9")).toBe(503); // SAI. Đúng: kết nối chưa vào phái sau 1-2 phút thì đóng, nhường chỗ
  });

  it("M3 gửi quá nhịp không bao giờ bị ngắt: một kết nối chưa có tài khoản đốt hết 100.000 yêu cầu/ngày", async () => {
    const w = await boot(), ws = (await plug(w, "198.51.100.1")) as Socket;
    for (let i = 0; i < 3000; i++) await say(w, ws, { t: "xemMua", n: i });
    expect(errors(ws).filter((e) => e === "qua_nhanh").length).toBeGreaterThan(2900);
    expect(ws.readyState).toBe(1); // SAI. Đúng: đóng sau chừng 50 tin quá nhịp liên tiếp
    // 20 tin là một yêu cầu: 3.000 tin này đã là 150 yêu cầu, 2 triệu tin là hết phần của cả ngày
  });

  it("M4 nhịp lệnh tính theo kết nối chứ không theo người: 10 cửa sổ cùng mã là 10 lần nhịp", async () => {
    const w = await boot(), { ws, p, ma } = await enroll(w, "An", "203.0.113.1");
    const tabs = [ws];
    for (let i = 0; i < 9; i++) { const t = (await plug(w, "203.0.113.1")) as Socket; await say(w, t, { t: "hello", n: 1, phienBan: PROTOCOL_VERSION, ma }); tabs.push(t); }
    let done = 0;
    for (const [k, t] of tabs.entries()) for (let i = 0; i < 14; i++) { await say(w, t, { t: "hanhQuan", n: 10 + i, doi: 0, dich: near(p.base, 6 + k * 1.5 + (i % 2) * 4) }); }
    for (const t of tabs) done += t.got.filter((g) => g.t === "xong").length;
    expect(done).toBeGreaterThan(100); // SAI. Đúng: SPEC "5 lệnh mỗi giây mỗi người", tức chừng 15 lệnh trong cùng một khắc
  });

  it("M5 mỗi tin hello làm máy chủ gửi lại số người online cho mọi kết nối, dù không ai vào ra", async () => {
    const w = await boot(), others: Socket[] = [];
    for (let i = 0; i < 100; i++) others.push((await plug(w, "203.0.113.1")) as Socket);
    const bad = (await plug(w, "198.51.100.1")) as Socket;
    for (let i = 0; i < 15; i++) await say(w, bad, { t: "hello", n: i, phienBan: PROTOCOL_VERSION });
    expect(others.reduce((s, o) => s + o.got.length, 0)).toBe(1500); // SAI. Đúng: 0, vì tập người online không đổi
  });
});

describe("hạn mức và ổ đĩa", () => {
  it("M6 50 bang chat đầy biểu tượng: mọi lần ghi đĩa đều hỏng từ đó, máy chủ ngủ là mất sạch những gì đã chơi", async () => {
    const w = await boot();
    const { ws, p } = await enroll(w, "Người Thường", "203.0.113.250");
    // Mỗi tài khoản phụ lập một bang rồi nói 50 câu, cách nhau 5 giây. Gọi thẳng luật cho nhanh, không vượt luật nào
    const alts = Array.from({ length: 50 }, (_, i) => w.realm.join(`Phụ ${letters(i)}`, "thieu_lam", `k${i}`, Date.now(), i) as Player);
    for (const a of alts) expect(w.realm.bang(Date.now(), (s) => createGuild(s, a.id, `Bang ${a.name}`, a.name.slice(-2), Date.now()))).toBeNull();
    for (let k = 0; k < 50; k++) { vi.setSystemTime(Date.now() + 5 * SEC); for (const a of alts) expect(w.realm.talk(a.id, "bang", "🐉".repeat(196) + String(k).padStart(4, "0"), Date.now())).toBeNull(); }
    const before = disk.rows.get(p.id);
    await say(w, ws, { t: "xay", n: 5, ct: "tong_dan" });
    expect(errors(ws)).toEqual([]);
    for (let i = 0; i < 3; i++) {
      expect(() => vi.advanceTimersByTime(20 * SEC)).toThrow("TOOBIG"); // SAI. Đúng: dòng chat luôn có trần byte
      await say(w, ws, { t: "luyen", n: 6 + i, he: "quyen", bac: 0, so: 1 });
    }
    expect(disk.rows.get(p.id)).toBe(before); // SAI. Việc xây của Người Thường không bao giờ xuống đĩa
    const again = await boot();
    expect(again.realm.players.get(p.id)!.eco.xay).toEqual([]); // ngủ dậy là mất
  });

  it("M7 đặt lại báo thức sớm dần từng chút: một kết nối 5 lệnh/giây ghi hơn 250 dòng mỗi phút, 4-5 giờ là vào chế độ tiết kiệm", async () => {
    const w = await boot(), { ws, p } = await enroll(w, "An", "203.0.113.1");
    const from = disk.written + disk.alarms, t0 = Date.now(), dir = p.base[0] > 128 ? -1 : 1;
    let n = 10, goal = 0;
    while (Date.now() < t0 + MIN) {
      const now = Date.now(), a = w.realm.armyOf(p.id, 0);
      if (disk.alarm !== null && disk.alarm <= now) { disk.alarm = null; await w.alarm(); }
      // Muốn đạo quân tới nơi sớm hơn lần trước 5 phần nghìn giây: chọn điểm đến gần lại đúng bấy nhiêu
      if (goal - now < 1.5 * SEC) goal = now + 20 * SEC;
      goal -= 30;
      const speed = a?.speed || 1, at = a ? where(w, p, now) : p.base, d = (speed * (goal - now)) / 1000;
      const side = Math.abs(at[0] - p.base[0]) > 12 ? -Math.sign(at[0] - p.base[0]) : dir;
      await say(w, ws, { t: "hanhQuan", n: n++, doi: 0, dich: [at[0] + side * d, at[1]] });
      vi.advanceTimersByTime(200);
    }
    const perMinute = disk.written + disk.alarms - from;
    expect(perMinute).toBeGreaterThan(250); // SAI. Đúng: ví dụ báo thức chỉ được dời sớm lên khi chênh hơn vài giây, tức vài chục dòng mỗi phút
    expect((FREE_WRITES * 0.7) / perMinute / 60).toBeLessThan(5); // giờ, rồi cả máy chủ ghi thưa 30 giây và báo thức reo trễ
  });

  it("M8 hạn mức không có trần cứng: 16 tài khoản làm bẩn gần hết các dòng, ghi thưa dần mà cả ngày vẫn quá 100.000", async () => {
    const w = await boot(), us: { ws: Socket; p: Player }[] = [];
    for (let i = 0; i < 16; i++) us.push(await enroll(w, `Phái ${letters(i)}`, `203.0.113.${i}`));
    let n = 10;
    const round = async () => {
      for (const { ws, p } of us) for (const m of [
        { t: "doTham", dich: near(p.base, 1) }, { t: "hanhQuan", doi: 0, dich: near(p.base, 6 + (n % 2) * 3) },
        // Ba lệnh này đều bị từ chối, vậy mà vẫn làm bẩn dòng
        { t: "xay", ct: "luyen_vo" }, { t: "chonLuat", luat: "khai_quan" }, { t: "namBac", viec: { loai: "he", he: "am" } },
      ]) await say(w, ws, { n: n++, ...m });
      await say(w, us[n % 16]!.ws, { t: "noi", n: n++, kenh: "the_gioi", chu: `câu ${n}` });
    };
    const each: number[] = [];
    for (let k = 0; k < 8; k++) {
      const from = disk.written;
      for (let s = 0; s < 15; s++) { if (s === 0 || s === 7) await round(); vi.advanceTimersByTime(SEC); if (disk.alarm !== null && disk.alarm <= Date.now()) { disk.alarm = null; await w.alarm(); } }
      each.push(disk.written - from);
    }
    const rows = Math.min(...each);
    expect(rows).toBeGreaterThan(30); // trên tổng 38 dòng, mỗi 15 giây
    expect(us.flatMap(({ ws }) => errors(ws)).filter((e) => e === "qua_nhanh")).toEqual([]);

    // Chạy tiếp cho hết ngày bằng chính savePeriod của máy chủ
    const day = (alarmsPerSecond: number) => {
      let total = 0;
      for (let t = 0; t < 86_400;) { const step = savePeriod(15, total); total += rows + (step === 15 ? alarmsPerSecond * step : 1); t += step; }
      return total;
    };
    expect(day(0)).toBeGreaterThan(FREE_WRITES); // SAI. Đúng: không bao giờ vượt, vì quá hạn mức là Cloudflare từ chối mọi lần ghi tới nửa đêm UTC
    expect(day(4.5)).toBeGreaterThan(FREE_WRITES * 1.15); // SAI. Thêm trò dời báo thức ở bài M7
  });

  it("M9 lệnh bị từ chối vẫn làm bẩn dòng, tức vẫn tốn lần ghi đĩa", async () => {
    const w = await boot(), { ws } = await enroll(w, "An", "203.0.113.1");
    vi.advanceTimersByTime(20 * SEC);
    expect(w.realm.dirty.size).toBe(0);
    for (const [i, m] of [{ t: "xay", ct: "luyen_vo" }, { t: "chonLuat", luat: "khai_quan" }, { t: "namBac", viec: { loai: "he", he: "am" } }].entries()) await say(w, ws, { n: 10 + i, ...m });
    expect(errors(ws).length).toBe(3); // cả ba đều bị từ chối
    expect([...w.realm.dirty].length).toBeGreaterThanOrEqual(3); // SAI. Đúng: 0. Dòng người chơi, dòng mùa, dòng chiến trường
  });
});

describe("tài khoản và quản trị", () => {
  it("M10 đổi địa chỉ trong cùng một mạng IPv6 /64 là lách được cả giới hạn đoán mã mời lẫn 5 tài khoản mỗi ngày", async () => {
    const w = await boot(), ip = (i: number) => `2001:db8:1:1::${(i + 1).toString(16)}`;
    for (let i = 0; i < 60; i++) {
      const ws = (await plug(w, ip(i))) as Socket;
      await say(w, ws, { t: "lapPhai", n: 1, ten: `Dò ${letters(i)}`, phai: "thieu_lam", maMoi: `sai-${i}`, ma: code() });
      expect(errors(ws)).toEqual(["sai_ma_moi"]); // SAI. Đúng: từ lần 21 trở đi là "qua_nhieu_tai_khoan"
    }
    for (let i = 0; i < 20; i++) await enroll(w, `Phụ ${letters(i)}`, ip(i));
    expect(w.realm.players.size).toBe(20); // SAI. Đúng: 5. Trang quản trị đã gom /64 bằng network() trong admin.ts, dùng lại hàm đó
  });

  it("M11 nạp bản sao lưu cũ thì người bị khóa sau lúc sao lưu được mở khóa mà không ai biết", async () => {
    const w = await boot(), a = await enroll(w, "Kẻ Một", "203.0.113.1"), b = await enroll(w, "Kẻ Hai", "203.0.113.2");
    const admin = (path: string, body?: object) => w.fetch(new Request(`https://game.test/quan-tri${path}`, { method: body ? "POST" : "GET", body: body && JSON.stringify(body), headers: { "CF-Connecting-IP": "203.0.113.99", Authorization: `Bearer ${KEY}` } }));
    expect((await admin("/khoa", { id: a.p.id, khoa: true })).status).toBe(200);
    const saoLuu = await (await admin("/sao-luu")).json();
    expect((await admin("/khoa", { id: b.p.id, khoa: true })).status).toBe(200);
    expect(w.meta.khoa).toEqual([a.p.id, b.p.id]);
    expect((await admin("/nap", { xacNhan: CONFIRM_TEXT, saoLuu })).status).toBe(200);
    expect(w.meta.khoa).toEqual([a.p.id]); // SAI. Đúng: gộp cả hai danh sách
    const ws = (await plug(w, "203.0.113.2")) as Socket;
    await say(w, ws, { t: "hello", n: 1, phienBan: PROTOCOL_VERSION, ma: b.ma });
    expect(errors(ws)).toEqual([]); // vào lại được
  });
});

describe("đã thử mà ổn", () => {
  it("O1 số lẻ, số âm, số khổng lồ, NaN, chữ thay số, tọa độ ngoài bản đồ đều bị chặn trước khi tới luật chơi", async () => {
    const w = await boot(), { ws, p } = await enroll(w, "An", "203.0.113.1"), before = JSON.stringify(p);
    const bad = [
      ...["1.5", "-1", "1e999", "1000001", '"5"', "null", "NaN", "[1]"].map((v) => `{"t":"luyen","n":9,"he":"quyen","bac":0,"so":${v}}`),
      ...["[1e999,5]", "[-1,5]", "[257,5]", "[null,5]", '{"muc":1.5}', '{"muc":-8}', '{"muc":100000}', '{"muc":8,"lay":false}'].map((v) => `{"t":"hanhQuan","n":9,"doi":0,"dich":${v}}`),
      ...["8", "-1", "0.5"].map((v) => `{"t":"rutQuan","n":9,"doi":${v}}`),
      '{"t":"hanhQuan","n":9,"doi":0,"dich":[50,50],"quan":{"he":"quyen","quan":[-5,0,0],"tuong":[null,null]}}', '{"t":"__proto__","n":9}', `{"t":"noi","n":9,"kenh":"the_gioi","chu":"${"a".repeat(5000)}"}`, "[".repeat(4000),
    ];
    for (const raw of bad) { vi.advanceTimersByTime(300); await w.webSocketMessage(ws as unknown as WebSocket, raw); }
    expect(errors(ws)).toEqual(bad.map(() => "sai_dinh_dang"));
    expect(JSON.stringify(p)).toBe(before);
  });

  it("O2 người ngoài không nhận được bẫy, chat bang, mã khôi phục, tài nguyên của người khác, kể cả khi xin xem cả bản đồ", async () => {
    const w = await boot(), a = await enroll(w, "An", "203.0.113.1"), b = await enroll(w, "Bình", "203.0.113.2");
    a.p.sect = "duong_mon";
    await say(w, b.ws, { t: "xem", n: 2, o: [0, 0, 16, 16] });
    expect(w.realm.bang(Date.now(), (s) => createGuild(s, a.p.id, "Hoa Khai", "HK", Date.now()))).toBeNull();
    await say(w, a.ws, { t: "noi", n: 3, kenh: "bang", chu: "mật khẩu bí mật" });
    await say(w, a.ws, { t: "datBay", n: 4, dich: near(a.p.base, 4) });
    vi.advanceTimersByTime(2 * SEC);
    await say(w, b.ws, { t: "xem", n: 5, o: [0, 0, 16, 16] });
    await say(w, b.ws, { t: "hello", n: 6, phienBan: PROTOCOL_VERSION, ma: b.ma });
    expect(errors(a.ws)).toEqual([]);
    expect(w.realm.traps.length).toBe(1);
    const all = JSON.stringify(b.ws.got), key = (w.realm.row(a.p.id).match(/"key":"([^"]+)"/) ?? [])[1];
    expect(all).toContain("Hoa Khai"); // vẫn nhận tin chung
    expect(key).toBeTruthy();
    for (const secret of ["mật khẩu bí mật", key!, a.ma, '"cuaToi":false']) expect(all).not.toContain(secret);
    expect(b.ws.got.filter((g) => g.t === "toi").every((g) => (g as unknown as { toi: { id: number } }).toi.id === b.p.id)).toBe(true);
    expect(JSON.stringify(a.ws.got)).not.toContain(key!); // chính chủ cũng không nhận bản băm
  });

  it("O3 gửi trùng lệnh chỉ làm một lần, hủy hai lần chỉ hoàn một lần", async () => {
    const w = await boot(), { ws, p, ma } = await enroll(w, "An", "203.0.113.1");
    await say(w, ws, { t: "hello", n: 1, phienBan: PROTOCOL_VERSION, phien: "phienthu01", ma });
    p.eco.kho = { luong: 5000, go: 5000, sat: 5000 };
    for (let i = 0; i < 4; i++) await say(w, ws, { t: "xay", n: 5, ct: "tong_dan" });
    expect([p.eco.xay.length, p.eco.cho.length, errors(ws).length]).toEqual([1, 0, 0]);
    const kho = { ...p.eco.kho };
    await say(w, ws, { t: "xay", n: 6, ct: "luyen_vo" }); // phải chờ tổng đàn xong nên nằm hàng chờ, hủy được
    expect(p.eco.kho.luong).toBeLessThan(kho.luong);
    for (const n of [7, 7, 8, 9]) await say(w, ws, { t: "huyXay", n, ct: "luyen_vo" });
    expect(errors(ws)).toEqual(["khong_co_viec_xay", "khong_co_viec_xay"]);
    expect(p.eco.kho).toEqual(kho);
  });
});
const where = (w: Live, p: Player, now: number): Point => (w.realm as unknown as { at(a: unknown, t: number): Point }).at(w.realm.armyOf(p.id, 0), now);
