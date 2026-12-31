import { describe, expect, it } from "vitest";
import { CHAT, chatFor, cleanChat, dropGuildChat, newChat, say, type ChatState } from "../src";

const an = { id: 1, name: "An" }, binh = { id: 2, name: "Bình" };
const texts = (s: ChatState, guild: number | null = null) => chatFor(s, guild).the_gioi.map((l) => l.text);

describe("làm sạch tin", () => {
  it.each([
    ["mã HTML giữ nguyên là chữ", "<img src=x onerror=alert(1)> & \"x\"", "<img src=x onerror=alert(1)> & \"x\""],
    ["ký tự đảo chiều bị bỏ", "an\u202Egnod\u202C \u2066x\u2069\u200F", "angnod x"],
    ["ký tự ẩn bị bỏ", "a\u200Bb\uFEFFc\u00ADd", "abcd"],
    ["ký tự điều khiển bị bỏ, xuống dòng thành dấu cách", "a\u0000\u0007b\r\n\tc\u2028d", "ab c d"],
    ["gộp dấu tiếng Việt", "Nguyễn Huệ".normalize("NFD"), "Nguyễn Huệ"],
    ["ký tự ẩn chen giữa chữ và dấu", "a\u200B\u0301", "á"],
    ["dấu chồng nhiều tầng bị cắt", `a${"\u0316".repeat(40)}`, "a\u0316\u0316"],
    ["nửa cặp thay thế bị bỏ", "a\uD83Db", "ab"],
  ])("%s", (_, raw, want) => expect(cleanChat(raw)).toBe(want));
  it("làm sạch hai lần không đổi", () => {
    const once = cleanChat("  a\u200B\u0301 \u202E b\n\nc ");
    expect(cleanChat(once)).toBe(once);
  });
});

describe("nói", () => {
  it("hai kênh tách nhau", () => {
    const s = newChat();
    expect(say(s, an, "the_gioi", null, "chào", 0)).toBeNull();
    expect(say(s, an, "bang", null, "ê", 0)).toBe("chua_co_bang");
    expect(say(s, an, "bang", 7, "họp bang", 0)).toBeNull();
    expect(chatFor(s, 7).bang).toEqual([{ id: 2, at: 0, from: 1, name: "An", text: "họp bang" }]);
    expect(chatFor(s, 8).bang).toEqual([]);
    expect(chatFor(s, null).bang).toEqual([]);
    dropGuildChat(s, 7);
    expect(chatFor(s, 7).bang).toEqual([]);
  });
  it("tin trống và tin dài", () => {
    const s = newChat();
    expect(say(s, an, "the_gioi", null, " \u202E\n ", 0)).toBe("tin_trong");
    expect(say(s, an, "the_gioi", null, "ộ".repeat(CHAT.maxChars + 1), 0)).toBe("tin_qua_dai");
    expect(say(s, an, "the_gioi", null, "x".repeat(1_000_000), 0)).toBe("tin_qua_dai");
    expect(say(s, an, "the_gioi", null, "ộ".normalize("NFD").repeat(CHAT.maxChars), 0)).toBeNull();
  });
  it("5 tin mỗi 20 giây, mỗi người một nhịp riêng", () => {
    const s = newChat();
    for (let i = 0; i < 5; i++) expect(say(s, an, "the_gioi", null, `câu ${i}`, i * 1000)).toBeNull();
    expect(say(s, an, "the_gioi", null, "nữa", 19_999)).toBe("noi_qua_nhanh");
    expect(say(s, binh, "the_gioi", null, "tôi", 19_999)).toBeNull();
    expect(say(s, an, "the_gioi", null, "nữa", 20_000)).toBeNull();
    expect(say(s, an, "the_gioi", null, "thêm", 20_500)).toBe("noi_qua_nhanh");
  });
  it("chặn tin lặp, kể cả đổi hoa thường hay chen ký tự ẩn", () => {
    const s = newChat();
    say(s, an, "the_gioi", null, "Mua sắt", 0);
    expect(say(s, an, "the_gioi", null, "mua  SẮT\u200B", 30_000)).toBe("tin_lap");
    expect(say(s, binh, "the_gioi", null, "Mua sắt", 30_000)).toBeNull();
    expect(say(s, an, "the_gioi", null, "Mua sắt", CHAT.repeatMs)).toBeNull();
  });
  it("giữ 50 tin gần nhất, sổ nhịp nói không phình ra", () => {
    let s = newChat();
    for (let i = 0; i < 80; i++) {
      say(s, { id: i, name: "x" }, "the_gioi", null, `tin ${i}`, i * 30_000);
      s = JSON.parse(JSON.stringify(s)) as ChatState;
    }
    expect(texts(s)).toHaveLength(CHAT.keep);
    expect(texts(s).at(0)).toBe("tin 30");
    expect(texts(s).at(-1)).toBe("tin 79");
    expect(Object.keys(s.recent)).toHaveLength(2);
  });
});
