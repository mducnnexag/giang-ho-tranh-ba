import { REALM_ROWS, Realm } from "@giang-ho/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONFIRM_TEXT, adminDoor, createAdmin, isAdminPath, type AdminHost, type AdminRow, type Backup } from "../src/admin";

const KEY = "khoa-thu-nghiem-0123456789";

/** Thế giới thật (Realm) nhưng không có ổ đĩa, đủ để thử xuất và nạp. */
class FakeWorld implements AdminHost {
  realm = new Realm();
  meta = '{"muoi":"abc"}';
  said: string[] = [];
  banned = new Set<number>();
  exportRows = (): AdminRow[] => [...Array.from({ length: REALM_ROWS }, (_, id) => ({ id, data: this.realm.row(id) })), { id: REALM_ROWS, data: this.meta }];
  importRows(rows: AdminRow[]): void {
    const next = new Realm();
    for (const r of rows) if (r.id !== REALM_ROWS) next.load(r.id, r.data);
    this.realm = next;
    this.meta = rows.find((r) => r.id === REALM_ROWS)!.data;
  }
  stats = () => ({ online: 1, daGhi: 1234, hanMuc: 100_000, thucTu: 5, nguoi: [...this.realm.players.values()].map((p) => ({ id: p.id, ten: p.name, khoa: this.banned.has(p.id) })) });
  ban(id: number, khoa: boolean): boolean {
    if (!this.realm.players.has(id)) return false;
    if (khoa) this.banned.add(id); else this.banned.delete(id);
    return true;
  }
  announce = (text: string): void => void this.said.push(text);
}

let world: FakeWorld, admin: ReturnType<typeof createAdmin>;
beforeEach(() => {
  world = new FakeWorld();
  for (const [i, name] of ["Lý Tầm Vân", "Đỗ Quyên", "Hắc Phong"].entries()) world.realm.join(name, "thieu_lam", `bam-ma-khoi-phuc-${i}`, 1000 + i, 77 + i);
  world.realm.march(1, 0, world.realm.players.get(2)!.base, 5000);
  world.realm.markDone(1, "phienthu1", 9);
  admin = createAdmin(world);
});
afterEach(() => void vi.useRealTimers());

interface Ask { key?: string | null; ip?: string; body?: unknown; raw?: string; method?: string; secret?: string }
function ask(path: string, { key = KEY, ip = "203.0.113.7", body, raw, method, secret = KEY }: Ask = {}): Promise<Response> {
  const text = raw ?? (body === undefined ? undefined : JSON.stringify(body));
  return admin(new Request(`https://game.test/quan-tri${path}`, { method: method ?? (text === undefined ? "GET" : "POST"), body: text, headers: { "CF-Connecting-IP": ip, ...(key && { Authorization: `Bearer ${key}` }) } }), secret);
}
const save = async (): Promise<Backup> => (await ask("/sao-luu")).json() as Promise<Backup>;
const load = (saoLuu: unknown, xacNhan = CONFIRM_TEXT) => ask("/nap", { body: { xacNhan, saoLuu } });

describe("cửa vào", () => {
  it("chưa đặt khóa, hoặc khóa quá ngắn, thì cả trang như không tồn tại", async () => {
    for (const secret of ["", "ngan", "khóa có dấu tiếng Việt rất dài"])
      for (const path of ["", "/so-lieu", "/sao-luu", "/la"]) {
        const r = await ask(path, { secret, key: secret === "ngan" ? secret : KEY });
        expect(r.status).toBe(404);
        expect(await r.text()).toBe("Not found");
      }
    expect(adminDoor(new Request("https://game.test/quan-tri"), undefined)!.status).toBe(404);
  });

  it("trang có header bảo mật chặt và không lộ khóa", async () => {
    const a = await ask("", { key: null }), b = await ask("", { key: null });
    const csp = a.headers.get("Content-Security-Policy")!, html = await a.text();
    expect(a.status).toBe(200);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/unsafe|\*/);
    expect(b.headers.get("Content-Security-Policy")).not.toBe(csp);
    expect(html).toContain(`nonce="${/nonce-([^']+)/.exec(csp)![1]}"`);
    expect(html).not.toMatch(/\{\{|khoa-thu-nghiem/);
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(10);
    expect(ids, "hai phần tử trùng tên thì nút bấm lấy nhầm ô").toEqual([...new Set(ids)]);
    for (const r of [a, await ask("/so-lieu"), await ask("/so-lieu", { key: null })]) {
      expect(r.headers.get("Cache-Control")).toBe("no-store");
      expect(r.headers.get("X-Frame-Options")).toBe("DENY");
      expect(r.headers.get("Set-Cookie")).toBeNull();
    }
  });

  it("thiếu khóa hay sai khóa đều bị từ chối, không chạm tới thế giới", async () => {
    const touched = vi.spyOn(world, "exportRows");
    expect((await ask("/sao-luu", { key: null })).status).toBe(401);
    expect((await ask(`/sao-luu?khoa=${KEY}`, { key: null })).status).toBe(401);
    for (const key of ["sai", KEY.slice(0, -1), `${KEY}x`]) expect((await ask("/sao-luu", { key })).status).toBe(401);
    expect(touched).not.toHaveBeenCalled();
    expect((await ask("/sao-luu")).status).toBe(200);
  });

  it("sai 5 lần thì IP đó phải chờ 15 phút, kể cả khi nhập đúng", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: 1_000_000 });
    for (let i = 0; i < 5; i++) expect((await ask("/so-lieu", { key: `sai${i}` })).status).toBe(401);
    const r = await ask("/so-lieu");
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("Retry-After"))).toBe(900);
    expect((await ask("/so-lieu", { ip: "198.51.100.1" })).status).toBe(200);
    vi.setSystemTime(1_000_000 + 15 * 60_000);
    expect((await ask("/so-lieu")).status).toBe(200);
  });

  it("gửi dồn cùng lúc cũng chỉ được thử 5 lần, và cả dải IPv6 /64 tính là một", async () => {
    const tries = await Promise.all(Array.from({ length: 40 }, (_, i) => ask("/so-lieu", { key: `sai${i}`, ip: `2001:db8:0:7::${i.toString(16)}` })));
    expect(tries.filter((r) => r.status === 401)).toHaveLength(5);
    expect((await ask("/so-lieu", { ip: "2001:db8::7:1:2:3:4" })).status).toBe(429);
    expect((await ask("/so-lieu", { ip: "2001:db8:0:8::1" })).status).toBe(200);
  });

  it("nhận ra đường dẫn quản trị", () => {
    expect(["/quan-tri", "/quan-tri/nap", "/quan-tri-khac", "/ws"].map(isAdminPath)).toEqual([true, true, false, false]);
  });
});

describe("sao lưu", () => {
  it("xuất rồi nạp vào thế giới trống thì giống hệt", async () => {
    const before = world.exportRows(), file = JSON.stringify(await save());
    world = new FakeWorld();
    admin = createAdmin(world);
    expect(world.exportRows()).not.toEqual(before);
    expect(await (await load(JSON.parse(file))).json()).toEqual({ xong: true, soDong: before.length });
    expect(world.exportRows()).toEqual(before);
    expect(world.realm.findByKey("bam-ma-khoi-phuc-1")!.name).toBe("Đỗ Quyên");
    expect(world.realm.isRepeat(1, "phienthu1", 9)).toBe(true);
    expect((await save()).dong).toEqual((JSON.parse(file) as Backup).dong);
  });

  it("tệp hỏng bị từ chối, dữ liệu cũ còn nguyên", async () => {
    const before = world.exportRows(), good = await save(), copy = () => structuredClone(good);
    const edit = (f: (b: any) => void) => { const b = copy(); f(b); return b; };
    for (const bad of [
      null, [], "chữ", {}, edit((b) => (b.loai = "khac")), edit((b) => (b.phienBan = 2)), edit((b) => (b.dong = [])), edit((b) => delete b.kiemTra),
      edit((b) => b.dong.pop()),
      edit((b) => (b.dong[1].data = b.dong[1].data.replace("Lý", "Lê"))),
      edit((b) => (b.dong[1].data = b.dong[1].data.slice(0, -3))),
      edit((b) => (b.dong[1].id = 0)), edit((b) => (b.dong[1].id = 1.5)), edit((b) => (b.dong[1] = null)),
    ]) {
      expect((await load(bad)).status).toBe(422);
      expect(world.exportRows()).toEqual(before);
    }
    const cut = JSON.stringify({ xacNhan: CONFIRM_TEXT, saoLuu: good }).slice(0, 300);
    expect((await ask("/nap", { raw: cut })).status).toBe(400);
    expect(world.exportRows()).toEqual(before);
  });

  it("đúng định dạng nhưng nội dung không đọc được: cả khi đã ghi dở vẫn trả lại như cũ", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const before = world.exportRows();
    // Một thế giới khác ghi ra dòng mà bản này không hiểu. Mã kiểm tra vẫn đúng
    const other = new FakeWorld();
    other.exportRows = () => [{ id: 0, data: '{"nguoi":[]}' }, { id: 1, data: '{"la":1}' }, { id: REALM_ROWS, data: "{}" }];
    const mine = admin;
    admin = createAdmin(other);
    const file = await save();
    admin = mine;
    expect((await load(file)).status).toBe(422);
    expect(world.exportRows()).toEqual(before);

    const strict = world.importRows.bind(world);
    let first = true;
    world.importRows = (rows) => {
      if (first) { first = false; world.realm = new Realm(); throw new Error("mất điện giữa chừng"); }
      strict(rows);
    };
    expect((await load(await save())).status).toBe(422);
    expect(world.exportRows()).toEqual(before);
  });

  it("không gõ chữ xác nhận thì không ghi đè", async () => {
    const put = vi.spyOn(world, "importRows"), file = await save();
    for (const word of ["", "ghi đè", "GHI DE"]) expect((await load(file, word)).status).toBe(400);
    expect(put).not.toHaveBeenCalled();
  });
});

describe("việc hằng ngày", () => {
  it("số liệu không kèm bản băm mã khôi phục, tệp sao lưu thì có và ghi rõ phải giữ kín", async () => {
    const text = await (await ask("/so-lieu")).text();
    expect(text).toContain("Đỗ Quyên");
    expect(text).not.toContain("bam-ma");
    const file = await save();
    expect(JSON.stringify(file)).toContain("bam-ma");
    expect(file.luuY).toContain("Giữ kín");
  });

  it("khóa rồi mở một người, người không có thì báo", async () => {
    expect((await ask("/khoa", { body: { id: 2, khoa: true } })).status).toBe(200);
    expect([...world.banned]).toEqual([2]);
    await ask("/khoa", { body: { id: 2, khoa: false } });
    expect(world.banned.size).toBe(0);
    expect((await ask("/khoa", { body: { id: 99, khoa: true } })).status).toBe(404);
    expect((await ask("/khoa", { body: { id: "2", khoa: true } })).status).toBe(400);
  });

  it("thông báo là chữ thuần, có giới hạn độ dài", async () => {
    await ask("/thong-bao", { body: { noiDung: "  Tối nay\n 8 giờ\u202e bảo trì <b>nhé</b> " } });
    expect(world.said).toEqual(["Tối nay 8 giờ bảo trì <b>nhé</b>"]);
    for (const noiDung of ["", " \n ", "a".repeat(201), 5]) expect((await ask("/thong-bao", { body: { noiDung } })).status).toBe(400);
  });

  it("sai phương thức hay sai đường dẫn thì từ chối", async () => {
    expect((await ask("/nap")).status).toBe(404);
    expect((await ask("/so-lieu", { body: {} })).status).toBe(404);
    expect((await ask("", { method: "POST", body: {} })).status).toBe(405);
    expect((await ask("/khoa", { raw: "[1]" })).status).toBe(400);
  });
});
