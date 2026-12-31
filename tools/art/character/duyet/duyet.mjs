// Chụp ảnh gộp cho chủ dự án duyệt: tools/art/character/duyet/thieu-lam.png
// Chạy sau build_character.py:  node tools/art/character/duyet/duyet.mjs
import { readFileSync } from "node:fs";
import path from "node:path";
import { HERE, open } from "./may-chup.mjs";

const art = path.resolve(HERE, "..");
const info = JSON.stringify({ ketQua: JSON.parse(readFileSync(path.join(art, "ho-so/ket-qua.json"), "utf8")), art: `/@fs${art}` });
const { page, close } = await open("trang.ts", (src) => `<!doctype html><html lang="vi"><head><link rel="icon" href="data:,"></head><body><script>window.info = ${info}</script><script type="module" src="${src}"></script></body></html>`, { width: 1600, height: 1000 });
try {
  await page.waitForFunction("window.xong", null, { timeout: 30_000 });
  await page.evaluate("window.xong");
  const out = path.join(HERE, "thieu-lam.png");
  await page.screenshot({ path: out, fullPage: true });
  console.log("Đã chụp", out);
} finally {
  await close();
}
