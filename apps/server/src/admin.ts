import { ADMIN_PAGE } from "./admin-page";

/** Trang quản trị. Không biết gì về Durable Object: mọi việc đụng tới thế giới đều qua AdminHost. */

export interface AdminRow { id: number; data: string }

export interface AdminStats {
  online: number;
  /** Số dòng đã ghi trong ngày (giờ UTC) và hạn mức mỗi ngày */
  daGhi: number;
  hanMuc: number;
  /** Máy chủ thức dậy lần gần nhất lúc nào */
  thucTu: number;
  /** Chỉ những gì cần để tìm và khóa. Không kèm bản băm mã khôi phục */
  nguoi: { id: number; ten: string; khoa: boolean }[];
}

export interface AdminHost {
  exportRows(): AdminRow[];
  /** Thay toàn bộ dữ liệu. Phải đọc thử hết các dòng rồi mới ghi, có dòng hỏng thì ném lỗi */
  importRows(rows: AdminRow[]): void;
  stats(): AdminStats;
  /** Trả về false nếu không có người này */
  ban(id: number, khoa: boolean): boolean;
  announce(text: string): void;
}

export const ADMIN_PATH = "/quan-tri";
export const isAdminPath = (path: string): boolean => path === ADMIN_PATH || path.startsWith(`${ADMIN_PATH}/`);

/** Gõ đúng chữ này mới được ghi đè */
export const CONFIRM_TEXT = "GHI ĐÈ";
const FORMAT = "giang-ho-sao-luu", FORMAT_VERSION = 1;
const MAX_BODY = 20_000_000, MAX_ROWS = 1000;
/** SQLite của Durable Object chỉ nhận tối đa 2 MB mỗi dòng */
const MAX_ROW_BYTES = 2_000_000;
const MAX_ANNOUNCE = 200;

/** Sai chừng này lần trong 15 phút thì IP đó phải chờ */
const MAX_WRONG = 5, WINDOW_MS = 15 * 60_000;
/** Nhớ tối đa chừng này IP, để kẻ phá không làm đầy bộ nhớ */
const MAX_IPS = 2000;

/** Khóa ngắn hoặc có dấu thì coi như chưa đặt: khóa ngắn dễ dò, còn header không gửi được chữ có dấu. */
const usable = (key: string | undefined): key is string => !!key && /^[\x21-\x7e]{16,200}$/.test(key);

const SECURITY = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Cross-Origin-Opener-Policy": "same-origin",
  "X-Robots-Tag": "noindex, nofollow",
} as const;
const LOCKED_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

const json = (body: unknown, status = 200, extra: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...SECURITY, "Content-Security-Policy": LOCKED_CSP, "Content-Type": "application/json; charset=utf-8", ...extra } });
const fail = (status: number, loi: string, extra?: Record<string, string>): Response => json({ loi }, status, extra);

/** Chưa đặt khóa thì trả lời y như một địa chỉ không tồn tại. */
const nothing = (): Response => new Response("Not found", { status: 404, headers: { ...SECURITY, "Content-Security-Policy": LOCKED_CSP } });

function page(): Response {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  return new Response(ADMIN_PAGE.replaceAll("{{nonce}}", nonce).replaceAll("{{xacNhan}}", CONFIRM_TEXT), {
    headers: {
      ...SECURITY,
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    },
  });
}

/**
 * Phần không cần tới thế giới, chạy ngay ở Worker để người lạ gõ bừa không đánh thức Durable Object.
 * Trả về null nghĩa là cần chuyển tiếp.
 */
export function adminDoor(request: Request, key: string | undefined): Response | null {
  if (!usable(key)) return nothing();
  if (new URL(request.url).pathname === ADMIN_PATH) return request.method === "GET" ? page() : fail(405, "Chỉ nhận GET", { Allow: "GET" });
  return givenKey(request) ? null : fail(401, "Thiếu khóa quản trị.");
}

const givenKey = (request: Request): string | undefined => /^Bearer ([\x21-\x7e]{1,200})$/.exec(request.headers.get("Authorization") ?? "")?.[1];

const digest = async (text: string): Promise<Uint8Array> => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
const hex = (b: Uint8Array): string => Array.from(b, (v) => v.toString(16).padStart(2, "0")).join("");

/** So hai khóa qua bản băm và luôn đi hết 32 byte, nên thời gian trả lời không cho biết đúng tới đâu. */
async function sameKey(given: string, wanted: string): Promise<boolean> {
  const [a, b] = await Promise.all([digest(given), digest(wanted)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

/** Một nhà mạng cấp cho mỗi khách cả dải IPv6 /64, nên đếm theo dải chứ không theo từng địa chỉ. */
function network(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [head = "", tail] = ip.toLowerCase().split("::"), left = head ? head.split(":") : [], right = tail ? tail.split(":") : [];
  return [...left, ...Array<string>(tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length)).fill("0"), ...right].slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

/** Đếm số lần thử sai. Chỉ giữ trong bộ nhớ, máy chủ ngủ dậy thì đếm lại, vì vậy khóa phải đủ dài. */
class Attempts {
  private readonly seen = new Map<string, { wrong: number; until: number }>();

  /** Tính trước một lần thử, trả về số giây phải chờ nếu đã quá số lần. Tính trước thì gửi dồn cùng lúc cũng không lách được. */
  start(ip: string, now: number): number {
    let s = this.seen.get(ip);
    if (!s || s.until <= now) {
      if (this.seen.size >= MAX_IPS) for (const [k, v] of this.seen) if (v.until <= now || this.seen.size >= MAX_IPS) this.seen.delete(k);
      this.seen.set(ip, (s = { wrong: 0, until: now + WINDOW_MS }));
    }
    if (s.wrong >= MAX_WRONG) return Math.ceil((s.until - now) / 1000);
    s.wrong++;
    return 0;
  }
  ok(ip: string): void {
    this.seen.delete(ip);
  }
}

export interface Backup {
  loai: typeof FORMAT;
  phienBan: number;
  luc: string;
  luuY: string;
  /** SHA-256 của phần dong, để nhận ra tệp bị cắt cụt hoặc sửa tay */
  kiemTra: string;
  dong: AdminRow[];
}

async function backup(rows: AdminRow[]): Promise<Backup> {
  const dong = rows.map(({ id, data }) => ({ id, data })).sort((a, b) => a.id - b.id);
  return {
    loai: FORMAT, phienBan: FORMAT_VERSION, luc: new Date().toISOString(),
    luuY: "Giữ kín tệp này. Bên trong có bản băm mã khôi phục của mọi người chơi.",
    kiemTra: hex(await digest(JSON.stringify(dong))), dong,
  };
}

/** Đọc tệp sao lưu. Trả về danh sách dòng, hoặc câu báo lỗi. */
async function readBackup(raw: unknown): Promise<AdminRow[] | string> {
  const b = raw as Partial<Backup> | null;
  if (typeof b !== "object" || b === null || b.loai !== FORMAT) return "Đây không phải tệp sao lưu của game.";
  if (b.phienBan !== FORMAT_VERSION) return "Tệp sao lưu thuộc phiên bản khác.";
  if (!Array.isArray(b.dong) || !b.dong.length || b.dong.length > MAX_ROWS) return "Tệp sao lưu không có dòng dữ liệu hợp lệ.";
  const ids = new Set<number>(), rows: AdminRow[] = [];
  for (const r of b.dong as (Partial<AdminRow> | null)[]) {
    if (!Number.isSafeInteger(r?.id) || r!.id! < 0 || typeof r!.data !== "string" || ids.has(r!.id!)) return "Tệp sao lưu có dòng sai định dạng.";
    if (new TextEncoder().encode(r!.data).length > MAX_ROW_BYTES) return `Dòng ${r!.id} quá lớn.`;
    try {
      const v: unknown = JSON.parse(r!.data);
      if (typeof v !== "object" || v === null) throw new Error();
    } catch {
      return `Dòng ${r!.id} bị hỏng.`;
    }
    ids.add(r!.id!);
    rows.push({ id: r!.id!, data: r!.data });
  }
  if (b.kiemTra !== hex(await digest(JSON.stringify(rows)))) return "Tệp sao lưu bị thiếu hoặc đã bị sửa.";
  return rows;
}

async function readBody(request: Request): Promise<Record<string, unknown> | Response> {
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY) return fail(413, "Tệp quá lớn.");
  const text = await request.text();
  if (text.length > MAX_BODY) return fail(413, "Tệp quá lớn.");
  try {
    const v: unknown = JSON.parse(text);
    if (typeof v === "object" && v !== null && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch { /* báo lỗi ở dưới */ }
  return fail(400, "Nội dung không phải JSON hợp lệ.");
}

/** Tạo phần xử lý trang quản trị cho một thế giới. Khóa đọc lại ở mỗi yêu cầu, nên đổi biến bí mật là có tác dụng ngay. */
export function createAdmin(host: AdminHost): (request: Request, key: string | undefined) => Promise<Response> {
  const attempts = new Attempts();

  const restore = (rows: AdminRow[]): Response => {
    const before = host.exportRows();
    try {
      host.importRows(rows);
    } catch (e) {
      console.error("Nạp dữ liệu thất bại", e);
      // Đang ghi dở mà hỏng thì trả lại như cũ
      try {
        if (JSON.stringify(host.exportRows()) !== JSON.stringify(before)) host.importRows(before);
      } catch (again) {
        console.error("Trả lại dữ liệu cũ cũng thất bại", again);
        return fail(500, "Nạp thất bại và chưa trả lại được như cũ. Hãy nạp lại tệp sao lưu vừa tự tải về.");
      }
      return fail(422, "Dữ liệu trong tệp không dùng được. Thế giới vẫn giữ nguyên như cũ.");
    }
    return json({ xong: true, soDong: rows.length });
  };

  return async (request, key) => {
    const door = adminDoor(request, key);
    if (door) return door;
    const ip = network(request.headers.get("CF-Connecting-IP") ?? "");
    const wait = attempts.start(ip, Date.now());
    if (wait) return fail(429, `Sai khóa quá nhiều lần. Thử lại sau ${Math.ceil(wait / 60)} phút.`, { "Retry-After": String(wait) });
    if (!(await sameKey(givenKey(request)!, key!))) return fail(401, "Sai khóa quản trị.");
    attempts.ok(ip);

    const action = `${request.method} ${new URL(request.url).pathname.slice(ADMIN_PATH.length)}`;
    if (action === "GET /so-lieu") return json(host.stats());
    if (action === "GET /sao-luu") return json(await backup(host.exportRows()));
    if (action !== "POST /nap" && action !== "POST /khoa" && action !== "POST /thong-bao") return fail(404, "Không có việc này.");

    const body = await readBody(request);
    if (body instanceof Response) return body;
    if (action === "POST /nap") {
      if (body.xacNhan !== CONFIRM_TEXT) return fail(400, `Phải gõ đúng chữ ${CONFIRM_TEXT} để xác nhận.`);
      const rows = await readBackup(body.saoLuu);
      return typeof rows === "string" ? fail(422, `${rows} Thế giới vẫn giữ nguyên như cũ.`) : restore(rows);
    }
    if (action === "POST /khoa") {
      if (!Number.isSafeInteger(body.id) || typeof body.khoa !== "boolean") return fail(400, "Thiếu mã người chơi.");
      return host.ban(body.id as number, body.khoa) ? json({ xong: true }) : fail(404, "Không có người chơi này.");
    }
    // Chỉ là chữ thuần, một dòng. Bỏ ký tự điều khiển và ký tự đảo chiều chữ
    const text = typeof body.noiDung === "string" ? body.noiDung.normalize("NFC").replace(/[\s\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]+/gu, " ").trim() : "";
    if (!text || [...text].length > MAX_ANNOUNCE) return fail(400, `Thông báo dài từ 1 tới ${MAX_ANNOUNCE} chữ.`);
    host.announce(text);
    return json({ xong: true });
  };
}
