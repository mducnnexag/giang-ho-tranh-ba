import { CODE_ALPHABET, CODE_LENGTH } from "@giang-ho/protocol";

/** localStorage có thể bị chặn (chế độ ẩn danh, khung nhúng). Khi đó chỉ nhớ trong lần mở này. */
const memory = new Map<string, string>();
const read = (k: string): string | null => {
  try { return localStorage.getItem(k) ?? memory.get(k) ?? null; } catch { return memory.get(k) ?? null; }
};
const write = (k: string, v: string | null): void => {
  if (v === null) memory.delete(k); else memory.set(k, v);
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* đã nhớ trong bộ nhớ */ }
};

export const account = {
  get code(): string | null { return read("giang-ho.ma"); },
  set code(v: string | null) { write("giang-ho.ma", v); },
  /** Người chơi đã chép hoặc lưu mã ra ngoài chưa */
  get saved(): boolean { return read("giang-ho.da-luu") === "1"; },
  set saved(v: boolean) { write("giang-ho.da-luu", v ? "1" : null); },
};

/** 130 bit ngẫu nhiên. Tạo ngay trên máy người chơi, máy chủ chỉ giữ bản băm. */
export function newCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)), (b) => CODE_ALPHABET[b & 31]).join("");
}

export const prettyCode = (c: string): string => c.replace(/(.{4})(?=.)/g, "$1-");
