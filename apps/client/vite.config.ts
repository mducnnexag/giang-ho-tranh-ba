import preact from "@preact/preset-vite";
import { defineConfig } from "vite";

/** Mô tả cho bản xem thử đăng riêng, không có máy chủ (npm run build:preview). */
const PREVIEW_ABOUT =
  "Bản xem thử bản đồ 3D của game chiến thuật võ lâm Giang Hồ Tranh Bá, kiểu Rise of Kingdoms. " +
  "Kéo và phóng to bản đồ low-poly theo phong cách tranh sơn thủy với 10 vùng, 15 cửa ải, 7 danh sơn, " +
  "chạm vào địa danh để xem thông tin, và đo tốc độ khung hình trên máy đang dùng.";

export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [
    preact(),
    {
      name: "preview-about",
      transformIndexHtml: (html) => (mode === "preview" ? html.replace("</title>", `</title>\n    <meta name="claude:search" content="Bản chơi thử game chiến thuật võ lâm Giang Hồ Tranh Bá, kiểu Rise of Kingdoms. Lập phái, xây tổng đàn, luyện đệ tử, chiêu mộ hiệp khách, ghép võ học, điều quân theo thời gian thực trên bản đồ 3D, dẹp trại sơn tặc, đánh với 24 môn phái do máy điều khiển và luận võ ba hiệp. Chạy ngay trên trình duyệt, không cần tài khoản." />`) : html),
    },
  ],
  build: { target: "es2022", chunkSizeWarningLimit: 900 },
  server: {
    host: true,
    proxy: { "/ws": { target: "ws://localhost:8787", ws: true, rewriteWsOrigin: true } },
  },
}));
