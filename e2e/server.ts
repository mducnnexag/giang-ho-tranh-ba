import { spawn, type ChildProcess } from "node:child_process";
import { rmSync } from "node:fs";
import { resolve } from "node:path";

export const PORT = Number(process.env.E2E_PORT ?? 8791);
export const INVITE = "ma-moi-thu";

const dir = (name: string) => resolve(import.meta.dirname, "../apps/server/.wrangler", name);
const args = (port: number, store: string, vars: Record<string, string>) =>
  ["dev", "-c", resolve(import.meta.dirname, "../apps/server/wrangler.jsonc"), "--port", String(port), "--inspector-port", String(port + 1000), "--persist-to", dir(store), ...Object.entries({ MA_MOI: INVITE, MUA_TOC_DO: "0", ...vars }).flatMap(([k, v]) => ["--var", `${k}:${v}`])];

/** Xóa dữ liệu cũ nằm trong chính lệnh khởi động, vì mỗi tiến trình kiểm thử đều nạp lại tệp cấu hình này. */
export const serverCommand = (port: number, store: string, vars: Record<string, string>): string => {
  const clean = `require("fs").rmSync(${JSON.stringify(dir(store))}, { recursive: true, force: true })`;
  return `node -e '${clean}' && npx wrangler ${args(port, store, vars).map((a) => JSON.stringify(a)).join(" ")}`;
};

/** Máy chủ tự bật, tự giết được, cho các bài kiểm thử về ngủ và sự cố. */
export class TestServer {
  private child: ChildProcess | null = null;
  constructor(readonly port: number, private readonly store: string, private readonly vars: Record<string, string>) {
    rmSync(dir(store), { recursive: true, force: true });
  }
  async start(): Promise<void> {
    this.child = spawn("npx", ["wrangler", ...args(this.port, this.store, this.vars)], { stdio: "ignore", detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
    for (let i = 0; i < 80; i++) {
      if (await fetch(`http://localhost:${this.port}/`).then((r) => r.ok, () => false)) return;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error("máy chủ không lên");
  }
  /** Giết cả nhóm tiến trình ngay lập tức, như mất điện. */
  async kill(): Promise<void> {
    const c = this.child;
    if (!c?.pid) return;
    this.child = null;
    const gone = new Promise((r) => c.once("exit", r));
    process.kill(-c.pid, "SIGKILL");
    await gone;
    for (let i = 0; i < 40 && (await fetch(`http://localhost:${this.port}/`).then(() => true, () => false)); i++) await new Promise((r) => setTimeout(r, 100));
  }
}
