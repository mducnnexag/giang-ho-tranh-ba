import { CHUNK, MAP, SECT_IDS, type Army, type Point, type RealmError, type SectId } from "@giang-ho/core";
import { z } from "zod";

/** Tăng lên mỗi khi đổi tin nhắn theo cách bản cũ không hiểu được. */
export const PROTOCOL_VERSION = 2;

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
/** v1 chỉ có một đạo quân. Tổng đàn cấp 4 và 8 mở thêm ở giai đoạn 4 */
const slot = z.literal(0);

/** Lệnh client gửi lên. n là số thứ tự trong một phiên, để gửi lại không bị làm hai lần. */
export const clientMessage = z.discriminatedUnion("t", [
  z.object({ t: z.literal("hello"), n, phienBan: z.int(), phien: z.string().regex(/^[0-9a-z]{8,32}$/).optional(), ma: code.optional() }),
  z.object({ t: z.literal("lapPhai"), n, ten: z.string().max(64), phai: z.enum(SECT_IDS), maMoi: z.string().max(64), ma: code }),
  z.object({ t: z.literal("xem"), n, o: z.tuple([chunk, chunk, chunk, chunk]) }),
  /** Quân đang ở ngoài thì lệnh này là đổi hướng */
  z.object({ t: z.literal("hanhQuan"), n, doi: slot, dich: z.tuple([coord, coord]) }),
  z.object({ t: z.literal("rutQuan"), n, doi: slot }),
]);
export type ClientMessage = z.infer<typeof clientMessage>;

export type ErrorCode =
  | RealmError
  | "sai_dinh_dang"
  | "sai_phien_ban"
  | "sai_ma"
  | "sai_ma_moi"
  | "chua_mo"
  | "chua_vao"
  | "qua_nhanh"
  | "qua_nhieu_tai_khoan";

export interface Me {
  id: number;
  name: string;
  sect: SectId;
  base: Point;
}

export interface BaseView {
  id: number;
  name: string;
  sect: SectId;
  x: number;
  z: number;
}

/** Đạo quân kèm tên và phái của chủ, vì tổng đàn của họ có thể nằm ngoài vùng đang nhìn. */
export type ArmyView = Army & { name: string; sect: SectId };

/** Tin máy chủ gửi xuống. */
export type ServerMessage =
  /** thucTu = máy chủ thức dậy lúc nào, để biết nó có ngủ giữa chừng không */
  | { t: "chao"; n: number; gioMayChu: number; phienBan: number; online: number; thucTu: number; toi: Me | null }
  | { t: "online"; online: number }
  /** Toàn bộ những gì có trong vùng đang nhìn, thay cho dữ liệu cũ. Đồ của mình thì luôn có */
  | { t: "khuVuc"; nha: BaseView[]; quan: ArmyView[] }
  | { t: "thayDoi"; nha?: BaseView[]; quan?: ArmyView[]; xoa?: number[] }
  | { t: "xong"; n: number }
  | { t: "loi"; n: number | null; ma: ErrorCode };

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
