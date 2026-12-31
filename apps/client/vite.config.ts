import { globSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import preact from "@preact/preset-vite";
import { defineConfig, type Plugin } from "vite";

/** Mô tả cho bản chơi thử, không có máy chủ (npm run build:preview). */
const PREVIEW_ABOUT =
  "Bản chơi thử game chiến thuật võ lâm Giang Hồ Tranh Bá, kiểu Rise of Kingdoms. Lập phái, xây tổng đàn, luyện đệ tử, " +
  "chiêu mộ hiệp khách, ghép võ học, điều quân theo thời gian thực trên bản đồ 3D, dẹp trại sơn tặc, " +
  "đánh với 24 môn phái do máy điều khiển và luận võ ba hiệp. Chạy ngay trên trình duyệt, không cần tài khoản.";

/**
 * Nơi đặt bản chơi thử không cho người xem tải tệp .bin và .glb, nên các tệp đó phải nằm luôn trong mã.
 * Bản chạy thật vẫn tải từng tệp như thường, vì nhẹ hơn và lưu đệm được.
 */
function preview(on: boolean): Plugin {
  const dir = resolve(import.meta.dirname, "public"), id = "\0kem-tep", list = on ? globSync("**/*.{bin,glb}", { cwd: dir }) : [];
  let out = "";
  return {
    name: "ban-choi-thu",
    configResolved: (c) => void (out = resolve(c.root, c.build.outDir)),
    resolveId: (s) => (s === "virtual:kem-tep" ? id : null),
    load: (s) => (s === id ? `export default ${JSON.stringify(Object.fromEntries(list.map((f) => [f.replaceAll("\\", "/"), readFileSync(resolve(dir, f)).toString("base64")])))}` : null),
    transformIndexHtml: (html) => (on ? html.replace("</title>", `</title>\n    <meta name="claude:search" content="${PREVIEW_ABOUT}" />`) : html),
    closeBundle: () => { for (const f of list) rmSync(resolve(out, f), { force: true }); },
  };
}

export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [preact(), preview(mode === "preview")],
  build: { target: "es2022", chunkSizeWarningLimit: mode === "preview" ? 5000 : 900 },
  server: {
    host: true,
    proxy: { "/ws": { target: "ws://localhost:8787", ws: true, rewriteWsOrigin: true } },
  },
}));
