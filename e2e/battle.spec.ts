import { CONFIG, findPath, pathLength, type Point } from "@giang-ho/core";
import type { BattleView } from "@giang-ho/protocol";
import { expect, test } from "@playwright/test";
import { Bot } from "./bot";
import { open, view } from "./helpers";

test.describe.configure({ timeout: 120_000 });
type Player = Awaited<ReturnType<typeof Bot.player>>;
const walk = (a: Point, b: Point) => { const p = findPath(a, b, false); return p ? pathLength(p) : Infinity; };

/** Lập phái liên tục tới khi có chừng này người ở gần nhau, để khỏi phải chờ đi đường lâu. */
async function neighbours(n: number, reach: number, sects = ["thieu_lam"]): Promise<Player[]> {
  const all: Player[] = [];
  for (let i = 0; i < 70; i++) {
    all.push(await Bot.player(undefined, sects[i % sects.length]));
    for (const c of all) {
      const near = all.filter((p) => p === c || walk(p.hi.toi!.base, c.hi.toi!.base) < reach);
      const pick = sects.map((s) => near.find((p) => p.hi.toi!.sect === s)).filter((p) => p !== undefined);
      const out = [...new Set([...(sects.length > 1 ? pick : []), ...near])].slice(0, n);
      if (out.length === n && (sects.length === 1 || pick.length === sects.length)) {
        for (const p of all) if (!out.includes(p)) p.bot.close();
        return out;
      }
    }
  }
  throw new Error("không tìm được người ở gần nhau");
}
const army = (p: Player) => p.hi.toi!.id * 8;
const fights = (p: Player): BattleView[] => { const m = p.bot.got.findLast((m) => (m.t === "thayDoi" || m.t === "khuVuc") && m.tran); return m && "tran" in m ? m.tran ?? [] : []; };

test("hai người đánh nhau, người thứ ba nhảy vào, ai cũng thấy và đều có báo cáo", async () => {
  const [a, b, c] = await neighbours(3, 24) as [Player, Player, Player];
  const spot = b.hi.toi!.base;
  // B ra đứng cạnh nhà mình, A và C tới đánh
  expect(await b.bot.ask({ t: "hanhQuan", doi: 0, dich: [spot[0] + 5, spot[1] + 1] })).toMatchObject({ t: "xong" });
  expect(await a.bot.ask({ t: "hanhQuan", doi: 0, dich: { muc: army(b) } })).toMatchObject({ t: "xong" });
  expect(await c.bot.ask({ t: "hanhQuan", doi: 0, dich: { muc: army(b) } })).toMatchObject({ t: "xong" });
  // Cả ba, và một người ngoài cuộc, cùng thấy ba bên đang đánh
  const watcher = await Bot.player();
  for (const p of [a, b, c, watcher]) await expect.poll(() => fights(p).filter((f) => [a, b, c].some((q) => army(q) === f[0])).length, { timeout: 70_000 }).toBeGreaterThanOrEqual(2);
  const [ra, rb, rc] = await Promise.all([a, b, c].map((p) => p.bot.report((r) => r.loai === "giao_tranh", 90_000)));
  expect(rb!.thang).toBe(false);
  expect(rb!.doi!.length).toBeGreaterThanOrEqual(1);
  expect([ra!.thang, rc!.thang]).toContain(true);
  for (const r of [ra!, rb!, rc!]) expect(r.ta!.con + r.ta!.nang + r.ta!.chet).toBe(r.ta!.n0);
  // Quân người khác chỉ lộ khoảng
  expect(watcher.bot.got.flatMap((m) => (m.t === "thayDoi" ? m.quan ?? [] : [])).filter((q) => q.owner === a.hi.toi!.id).every((q) => q.khoang && !q.quan)).toBe(true);
});

/** Điểm trên đường đi, cách đích chừng này ô. */
function back(path: Point[], far: number): Point {
  let [x, z] = path.at(-1)!;
  for (const [px, pz] of path.slice(0, -1).reverse()) {
    const len = Math.hypot(px - x, pz - z);
    if (far <= len) return [x + ((px - x) * far) / len, z + ((pz - z) * far) / len];
    far -= len; x = px; z = pz;
  }
  return path[0]!;
}

/** Tìm một người Đường Môn và một người ở gần, có chỗ đặt bẫy hợp luật trên đường giữa hai nhà. */
async function trapSpot(): Promise<{ d: Player; t: Player; at: Point; past: Point }> {
  const all: Player[] = [];
  for (let i = 0; i < 70; i++) {
    const p = await Bot.player(undefined, i % 2 ? "thieu_lam" : "duong_mon");
    all.push(p);
    const homes = p.bot.got.flatMap((m) => (m.t === "khuVuc" ? m.nha.map((h) => [h.x, h.z] as Point) : []));
    for (const d of all.filter((p) => p.hi.toi!.sect === "duong_mon")) for (const t of all.filter((p) => p.hi.toi!.sect !== "duong_mon")) {
      const home = d.hi.toi!.base, path = findPath(t.hi.toi!.base, home, false);
      if (!path || pathLength(path) > 24) continue;
      for (let far = 7; far < pathLength(path) - 7.5; far++) {
        const at = back(path, far), past = back(path, far - 2.5), way = findPath(t.hi.toi!.base, past, false);
        // Đường tới chỗ hẹn có thể rẽ khác đường về nhà, nên phải chắc nó đi qua đúng cái bẫy
        if (!way || Array.from({ length: 400 }, (_, i) => back(way, i / 10)).every((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) > 1)) continue;
        if (homes.some((h) => (h[0] !== home[0] || h[1] !== home[1]) && Math.hypot(h[0] - at[0], h[1] - at[1]) < 7.5)) continue;
        for (const p of all) if (p !== d && p !== t) p.bot.close();
        return { d, t, at, past };
      }
    }
  }
  throw new Error("không tìm được chỗ đặt bẫy");
}

test("đặt bẫy thì không ai khác nhận được dấu hiệu gì, tới khi có người đi vào", async () => {
  test.setTimeout(180_000);
  const { d, t, at, past } = await trapSpot(), heard = t.bot.got.length;
  expect(await d.bot.ask({ t: "datBay", dich: at })).toMatchObject({ t: "xong" });
  expect(d.bot.traps).toMatchObject([{ cuaToi: true }]);
  // Bẫy cần một lúc mới có hiệu lực
  await new Promise((r) => setTimeout(r, CONFIG.trap.armMs + 1000));
  const news = JSON.stringify(t.bot.got.slice(heard));
  expect(news).not.toContain('"bay"');
  expect(news).not.toContain('"cuaToi"');
  expect(await t.bot.ask({ t: "hanhQuan", doi: 0, dich: past })).toMatchObject({ t: "xong" });
  expect(await t.bot.report((r) => r.loai === "bay", 60_000)).toMatchObject({ thang: false });
  expect(await d.bot.report((r) => r.loai === "bay", 5000)).toMatchObject({ thang: true });
  expect(d.bot.traps).toEqual([]);
});

test("chơi bằng giao diện: dẹp trại, đọc báo cáo, nâng tổng đàn, luyện quân", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page);
  const camp = await page.evaluate(() => {
    const { game, net, world } = window as any;
    // Gần theo đường đi thật: trại ngay bên kia núi thì đi vòng có khi mất mấy phút
    const far = (c: any): number => game.plan([c.x, c.z], 0, net.now())?.ms ?? Infinity;
    const [ms, c] = [...game.camps.values()].filter((c: any) => c.cap === 1 && c.tu < Date.now()).map((c: any): [number, any] => [far(c), c]).sort((a, b) => a[0] - b[0])[0]!;
    world.pick({ type: "camp", id: c.id });
    return { x: c.x as number, z: c.z as number, ms };
  });
  await view(page, camp.x, camp.z, 44);
  await expect(page.locator(".card")).toContainText(/Dự đoán: Thắng/);
  await page.getByRole("button", { name: /Dẹp trại này/ }).click();
  await expect(page.locator(".toast")).toContainText("lên đường");

  // Trong lúc quân đi, lo việc nhà
  await page.getByRole("button", { name: "Tổng đàn", exact: true }).click();
  await page.getByRole("button", { name: /Nâng lên cấp 2/ }).first().click();
  await expect(page.locator(".sect-panel")).toContainText("Tổng Đàn", { timeout: 5000 });
  await expect.poll(() => page.evaluate(() => (window as any).game.me.eco.xay.length)).toBe(1);
  await page.locator(".sect-panel nav").getByRole("button", { name: "Luyện quân" }).click();
  await page.locator(".sect-panel").getByRole("button", { name: /^Luyện [\d.]+ đệ tử/ }).click();
  await expect.poll(() => page.evaluate(() => !!(window as any).game.me.eco.luyen)).toBe(true);
  await page.locator(".sect-panel .close").click();
  await page.evaluate(() => {
    const seen = new Set<Node>();
    Object.assign(window, { bay: seen });
    new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => (n as Element).closest?.(".bay > img") && seen.add(n)))).observe(document.body, { childList: true, subtree: true });
  });

  await expect(page.getByRole("button", { name: /Báo cáo/ })).toContainText("1", { timeout: camp.ms + 60_000 });
  // Thắng trận thì thưởng bay về thanh tài nguyên rồi tự dọn
  await expect.poll(() => page.evaluate(() => (window as any).bay.size)).toBe(8);
  await expect(page.locator(".bay img")).toHaveCount(0);
  await page.getByRole("button", { name: /Báo cáo/ }).click();
  await expect(page.locator(".reports")).toContainText("Dẹp xong trại cấp 1");
  await expect(page.locator(".reports")).toContainText("Danh Vọng");
});
