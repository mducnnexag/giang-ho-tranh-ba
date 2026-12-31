import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import { PORT, serverCommand } from "./e2e/server";

// Dùng trình duyệt cài sẵn trên máy làm việc nếu có, không thì dùng bản của Playwright
const local = "/opt/pw-browsers/chromium";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  workers: process.env.CI ? 2 : 3,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 960, height: 540 },
    screenshot: "only-on-failure",
    launchOptions: {
      executablePath: existsSync(local) ? local : undefined,
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
    },
  },
  // Máy chủ riêng cho kiểm thử, dữ liệu trắng, không đụng tới thế giới bạn đang chơi thử
  webServer: {
    command: serverCommand(PORT, "e2e", { NHIP_LUU: "2", GIOI_HAN_IP: "9999", BAO_HO_GIO: "0", BOT: "0" }),
    url: `http://localhost:${PORT}`,
    timeout: 60_000,
    env: { WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" },
  },
});
