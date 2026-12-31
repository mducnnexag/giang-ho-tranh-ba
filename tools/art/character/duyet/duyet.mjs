// Chụp các bảng duyệt cho chủ dự án. Chạy sau build_character.py:
//   node tools/art/character/duyet/duyet.mjs                      mọi bảng, ra tools/art/character/duyet/*.png
//   node tools/art/character/duyet/duyet.mjs con-lon nha          vài bảng
//   node tools/art/character/duyet/duyet.mjs --ra /thu/muc/gd5-   đổi nơi ghi và tiền tố tên tệp
import { readFileSync } from "node:fs";
import path from "node:path";
import { HERE, open } from "./may-chup.mjs";

const ALL = ["thieu-lam", "duong-mon", "con-lon", "giang-ho", "nha"];
const args = process.argv.slice(2), at = args.indexOf("--ra");
const prefix = at < 0 ? path.join(HERE, path.sep) : args.splice(at, 2)[1];
const pages = args.length ? args : ALL;
const art = path.resolve(HERE, "..");
const ketQua = JSON.parse(readFileSync(path.join(art, "ho-so/ket-qua.json"), "utf8"));
for (const name of pages) {
  if (!ALL.includes(name)) throw new Error(`Không có bảng ${name}. Có: ${ALL.join(", ")}`);
  const info = JSON.stringify({ ketQua, art: `/@fs${art}`, bang: name });
  const { page, close } = await open(name === "nha" ? "trang-nha.ts" : "trang.ts", (src) => `<!doctype html><html lang="vi"><head><link rel="icon" href="data:,"></head><body><script>window.info = ${info}</script><script type="module" src="${src}"></script></body></html>`, { width: 1600, height: 1000 });
  try {
    await page.waitForFunction("window.xong", null, { timeout: 60_000 });
    await page.evaluate("window.xong");
    const out = `${prefix}${name}.png`;
    await page.screenshot({ path: out, fullPage: true });
    console.log("Đã chụp", out);
  } finally {
    await close();
  }
}
