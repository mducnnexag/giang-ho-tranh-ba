// Mở máy chủ Vite của client và một trình duyệt không cửa sổ, để ảnh duyệt dùng đúng code của game.
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "../../../..");
const need = createRequire(path.join(ROOT, "package.json"));
const { chromium } = need("@playwright/test");
const { createServer } = await import(need.resolve("vite", { paths: [path.join(ROOT, "apps/client")] }));

export async function open(entry, html, viewport) {
  const page_ = { name: "trang-duyet", configureServer: (s) => { s.middlewares.use("/duyet", (_, res) => { res.setHeader("content-type", "text/html; charset=utf-8"); res.end(html(`/@fs${path.join(HERE, entry)}`)); }); } };
  const server = await createServer({ root: path.join(ROOT, "apps/client"), configFile: path.join(ROOT, "apps/client/vite.config.ts"), logLevel: "error", cacheDir: path.join(ROOT, "node_modules/.vite-duyet"),
    // Khai trước để Vite không gói three thành hai bản khác nhau
    optimizeDeps: { include: ["three", "three/examples/jsm/loaders/GLTFLoader.js", "three/examples/jsm/utils/SkeletonUtils.js", "three/examples/jsm/utils/BufferGeometryUtils.js", "three/examples/jsm/controls/MapControls.js"] },
    plugins: [page_], server: { port: 0, host: "127.0.0.1", hmr: false, watch: null } });
  await server.listen();
  const local = "/opt/pw-browsers/chromium";
  const browser = await chromium.launch({ executablePath: existsSync(local) ? local : undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage({ viewport });
  page.on("console", (m) => m.type() === "error" && console.error("trình duyệt:", m.text()));
  page.on("pageerror", (e) => console.error("trình duyệt:", e.message));
  await page.goto(`http://127.0.0.1:${server.config.server.port || server.httpServer.address().port}/duyet`);
  return { page, close: async () => { await browser.close(); await server.close(); } };
}
