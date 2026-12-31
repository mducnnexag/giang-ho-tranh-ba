import { ARENA, BUILDING_IDS, CHAT_CHANNELS, CHUNK, COSTUMES, GUILD_ROLES, HERO_IDS, MAP, MARTIAL_IDS, MAX_SLOTS, MERIDIAN, MERIDIAN_IDS, SEASON_RULE_IDS, SEASON_TITLES, SECT_IDS, SIDE_IDS, STANCE_IDS, TROOP_IDS, type ArenaError, type DuelError, type EconomyError, type MartialError, type MeridianError, type RealmError, type SeasonError } from "@giang-ho/core";
import { z } from "zod";
import type { ServerMessage as Message } from "./view";

/** Tăng lên mỗi khi đổi tin nhắn theo cách bản cũ không hiểu được. */
export const PROTOCOL_VERSION = 5;

/** Tin giữ kết nối. Máy chủ trả lời tự động, không bị đánh thức. */
export const PING = "ping";
export const PONG = "pong";

/** Tin dài hơn mức này bị từ chối ngay, chưa cần đọc. */
export const MAX_MESSAGE_CHARS = 4096;

/** Bảng chữ của mã khôi phục: bỏ I, L, O, U cho khỏi đọc nhầm. 26 ký tự = 130 bit. */
export const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const CODE_LENGTH = 26;

/** Đưa mã người chơi gõ tay về dạng chuẩn. null nếu không phải mã. */
export function normalizeCode(text: string): string | null {
  const s = text.toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/[IL]/g, "1").replace(/O/g, "0");
  return s.length === CODE_LENGTH && [...s].every((c) => CODE_ALPHABET.includes(c)) ? s : null;
}

const SIDE = MAP.size / CHUNK;
const n = z.int().nonnegative();
const code = z.string().length(CODE_LENGTH).refine((s) => normalizeCode(s) === s);
const coord = z.number().min(0).max(MAP.size);
const chunk = z.int().min(0).max(SIDE);
const slot = z.int().min(0).max(MAX_SLOTS - 1);
const count = z.int().min(0).max(1_000_000);
const hero = z.enum(HERO_IDS as [string, ...string[]]).nullable();
const muc = z.int().min(0).max(99_999), id = z.int().min(0).max(1e9);
/** Một điểm trên bản đồ, hoặc mã của thứ muốn đánh. lay = tới tổng đàn đó lấy tàn quyển chứ không đánh */
const target = z.union([z.tuple([coord, coord]), z.strictObject({ muc, lay: z.literal(true).optional() })]);
/** Chữ người chơi gõ. Chỉ chặn độ dài vô lý ở đây, luật chơi lọc và kiểm tra kỹ hơn */
const text = z.string().max(1000);
const building = z.enum(BUILDING_IDS as [string, ...string[]]);
const muster = z.strictObject({ he: z.enum(TROOP_IDS), quan: z.tuple([count, count, count]), tuong: z.tuple([hero, hero]) });

const names = (o: object) => z.enum(Object.keys(o) as [string, ...string[]]);
const spot = z.number().min(0).max(ARENA.size);
/** Việc ở chiến trường: vào trận với một hệ quân, rời hàng đợi, hoặc ra lệnh trong trận */
const arena = z.discriminatedUnion("loai", [
  z.strictObject({ loai: z.literal("vao"), he: z.enum(TROOP_IDS) }),
  z.strictObject({ loai: z.literal("roi") }),
  z.strictObject({ loai: z.literal("di"), x: spot, z: spot }),
  z.strictObject({ loai: z.literal("cu_diem"), id: z.int().min(0).max(ARENA.points.length - 1) }),
  z.strictObject({ loai: z.literal("danh"), id: z.int().min(0).max(ARENA.team * 2 - 1) }),
  z.strictObject({ loai: z.literal("he"), he: z.enum(TROOP_IDS) }),
]);

/** Lệnh trong game. n là số thứ tự trong một phiên, để gửi lại không bị làm hai lần. */
export const orderMessage = z.discriminatedUnion("t", [
  /** Quân đang ở ngoài thì lệnh này là đổi hướng. Quân ở nhà mà không kèm `quan` thì máy chủ tự chọn */
  z.object({ t: z.literal("hanhQuan"), n, doi: slot, dich: target, quan: muster.optional() }),
  z.object({ t: z.literal("rutQuan"), n, doi: slot }),
  z.object({ t: z.literal("datBay"), n, dich: z.tuple([coord, coord]) }),
  z.object({ t: z.literal("doTham"), n, dich: target }),
  z.object({ t: z.literal("xay"), n, ct: building }),
  z.object({ t: z.literal("huyXay"), n, ct: building }),
  z.object({ t: z.literal("luyen"), n, he: z.enum(TROOP_IDS), bac: z.literal([0, 1, 2]), so: count }),
  z.object({ t: z.literal("chua"), n, so: count }),
  z.object({ t: z.literal("nhanThuong"), n }),
  z.object({ t: z.literal("doiViec"), n }),
  z.object({ t: z.literal("chieuMo"), n, id: z.enum(HERO_IDS as [string, ...string[]]) }),
  z.object({ t: z.literal("chonPhe"), n, phe: z.enum(SIDE_IDS) }),
  z.object({ t: z.literal("phanPhai"), n }),
  z.object({ t: z.literal("chonLuat"), n, luat: z.enum(SEASON_RULE_IDS as [string, ...string[]]) }),
  z.object({ t: z.literal("deoDanhHieu"), n, mac: names(COSTUMES).nullable().optional(), deo: names(SEASON_TITLES).nullable().optional() }),
  z.object({ t: z.literal("namBac"), n, viec: arena }),
  z.object({ t: z.literal("hocVo"), n, id: z.enum(MARTIAL_IDS) }),
  z.object({ t: z.literal("lapVo"), n, hk: z.enum(HERO_IDS as [string, ...string[]]), o: z.literal([0, 1, 2, 3]), id: z.enum(MARTIAL_IDS) }),
  z.object({ t: z.literal("thaoVo"), n, hk: z.enum(HERO_IDS as [string, ...string[]]), o: z.literal([0, 1, 2, 3]) }),
  z.object({ t: z.literal("kinhMach"), n, nhanh: z.enum(MERIDIAN_IDS), so: z.int().min(1).max(MERIDIAN.points) }),
  z.object({ t: z.literal("tayTuy"), n }),
  /** Luận võ: đạo quân `doi` của mình chốt ba thế */
  z.object({ t: z.literal("chonThe"), n, doi: slot, the: z.tuple([z.enum(STANCE_IDS), z.enum(STANCE_IDS), z.enum(STANCE_IDS)]) }),
  // Bang hội
  z.object({ t: z.literal("lapBang"), n, ten: text, tat: text }),
  z.object({ t: z.literal("xinBang"), n, bang: id }),
  z.object({ t: z.literal("huyXin"), n, bang: id }),
  z.object({ t: z.literal("traLoiMoi"), n, bang: id, nhan: z.boolean() }),
  z.object({ t: z.literal("duyetDon"), n, ai: id, nhan: z.boolean() }),
  z.object({ t: z.literal("moiVao"), n, ten: text }),
  z.object({ t: z.literal("datChuc"), n, ai: id, chuc: z.enum(GUILD_ROLES) }),
  z.object({ t: z.literal("nhuongChuc"), n, ai: id }),
  z.object({ t: z.literal("duoi"), n, ai: id }),
  z.object({ t: z.literal("roiBang"), n }),
  z.object({ t: z.literal("tanBang"), n }),
  z.object({ t: z.literal("nhoGiup"), n, ct: building }),
  /** viec = null là giúp hết mọi việc giúp được */
  z.object({ t: z.literal("giup"), n, viec: id.nullable() }),
  z.object({ t: z.literal("noi"), n, kenh: z.enum(CHAT_CHANNELS), chu: text }),
  z.object({ t: z.literal("hoiQuan"), n, doi: slot, muc, phut: z.int().min(1).max(60) }),
  z.object({ t: z.literal("gopQuan"), n, doi: slot, id }),
  /** Chủ xướng gửi thì hủy cả hội quân */
  z.object({ t: z.literal("rutHoi"), n, id }),
  z.object({ t: z.literal("mucThu"), n, diem: id, phan: z.int().min(0).max(100) }),
]);
export type OrderMessage = z.infer<typeof orderMessage>;

export const clientMessage = z.union([
  z.object({ t: z.literal("hello"), n, phienBan: z.int(), phien: z.string().regex(/^[0-9a-z]{8,32}$/).optional(), ma: code.optional() }),
  z.object({ t: z.literal("lapPhai"), n, ten: z.string().max(64), phai: z.enum(SECT_IDS), maMoi: z.string().max(64), ma: code }),
  z.object({ t: z.literal("xem"), n, o: z.tuple([chunk, chunk, chunk, chunk]) }),
  /** Xin bảng mùa giải mới nhất */
  z.object({ t: z.literal("xemMua"), n }),
  /** Mở hoặc đóng màn chiến trường: đang mở thì nhận từng giây của trận */
  z.object({ t: z.literal("xemSan"), n, mo: z.boolean() }),
  orderMessage,
]);
export type ClientMessage = z.infer<typeof clientMessage>;

export type ErrorCode =
  | RealmError
  | EconomyError
  | SeasonError
  | ArenaError
  | MartialError
  | MeridianError
  | DuelError
  | "sai_dinh_dang"
  | "sai_phien_ban"
  | "sai_ma"
  | "sai_ma_moi"
  | "chua_mo"
  | "chua_vao"
  | "qua_nhanh"
  | "qua_nhieu_tai_khoan"
  | "loi_may_chu"
  | "bi_khoa";

export type ServerMessage = Message;

export function parseClientMessage(data: unknown): ClientMessage | null {
  if (typeof data !== "string" || data.length > MAX_MESSAGE_CHARS) return null;
  try {
    const r = clientMessage.safeParse(JSON.parse(data));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}
export * from "./view";
export * from "./orders";
