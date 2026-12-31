import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

// Điện thoại không thấy chú thích khi rê chuột, còn hộp thoại và bong bóng báo lỗi của trình duyệt thì nói tiếng Anh.
const SRC = new URL("../src/", import.meta.url);
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));

/** Bỏ chú thích để chỉ xét mã thật, giữ nguyên số dòng */
const code = (f: string) => readFileSync(new URL(f, SRC), "utf8").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, "")).replace(/(^|\s)\/\/.*$/gm, "$1");
const find = (pattern: RegExp) => files.flatMap((f) => code(f).split("\n").flatMap((line, i) => (pattern.test(line) ? [`${f}:${i + 1} ${line.trim().slice(0, 90)}`] : [])));

describe("giao diện không mượn lời của trình duyệt", () => {
  it("đọc đủ tệp giao diện", () => expect(files.filter((f) => f.startsWith("ui")).length).toBeGreaterThan(20));

  it.each([
    ["title= trên nút hay chữ", /\stitle=[{"']|\.title\s*=[^=]/],
    ["required trên ô nhập", /\srequired(?=[\s/>={]|$)|\.required\s*=[^=]/],
    ["alert(, confirm(, prompt(", /(?<![\w.])(?:window\.)?(?:alert|confirm|prompt)\(/],
  ])("không còn %s", (_, pattern) => expect(find(pattern)).toEqual([]));
});
