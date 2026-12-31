import { expect, type Page } from "@playwright/test";
import { uniqueName } from "./bot";
import { INVITE, PORT } from "./server";

/** Mở game và chờ bản đồ. #do để lộ biến world, game, net cho kiểm thử. */
export async function visit(page: Page, port = PORT): Promise<void> {
  await page.goto(`http://localhost:${port}/#do&moi=${INVITE}`);
  await expect(page.locator("body[data-ready]")).toBeVisible({ timeout: 20_000 });
}

/** Mở game rồi lập phái qua giao diện như người chơi thật. */
export async function open(page: Page, sect = "thieu_lam", name = uniqueName()): Promise<string> {
  await visit(page);
  await page.getByLabel("Tên chưởng môn").fill(name);
  await page.locator(`input[value=${sect}]`).check();
  await page.getByRole("button", { name: "Lập phái", exact: true }).click();
  await page.getByRole("button", { name: "Tôi đã ghi ra giấy" }).click();
  await page.getByRole("button", { name: "Vào giang hồ" }).click();
  await expect(page.locator(".zoom")).toBeVisible();
  await expect.poll(() => level(page)).toBe("near");
  return name;
}

/** Đặt camera ngay lập tức. dist = Infinity là nhìn toàn bản đồ. */
export async function view(page: Page, x: number, z: number, dist: number): Promise<void> {
  await page.evaluate(([x, z, d]) => {
    const w = (window as any).world;
    w.rig.flight = null;
    w.rig.place(w.rig.target.clone().set(x, 0, z), Math.min(d!, w.rig.maxDist));
  }, [x, z, Math.min(dist, 1e6)]);
  await page.waitForTimeout(350);
  // Máy chậm có thể chưa vẽ khung nào sau 350 ms, mà mọi phép đo vị trí đều dựa vào khung vừa vẽ
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** Điểm trên mặt đất nằm dưới một điểm màn hình. */
export function ground(page: Page, sx: number, sy: number): Promise<{ x: number; z: number }> {
  return page.evaluate(([sx, sy]) => {
    const w = (window as any).world, c = w.rig.camera, el = w.canvas;
    const v = c.position.clone().set((sx! / el.clientWidth) * 2 - 1, 1 - (sy! / el.clientHeight) * 2, 0.5).unproject(c).sub(c.position);
    const t = -c.position.y / v.y;
    return { x: c.position.x + v.x * t, z: c.position.z + v.z * t };
  }, [sx, sy]);
}

/** Điểm màn hình ứng với một điểm trên mặt đất. */
export function screen(page: Page, x: number, z: number): Promise<{ x: number; y: number }> {
  return page.evaluate(([x, z]) => {
    const w = (window as any).world, v = w.rig.target.clone().set(x, w.ground.at(x, z), z).project(w.rig.camera);
    return { x: ((v.x + 1) / 2) * w.canvas.clientWidth, y: ((1 - v.y) / 2) * w.canvas.clientHeight };
  }, [x, z]);
}

/** Vị trí một đạo quân đang được vẽ trên trang này, kèm giờ máy chủ mà trang này đang nghĩ. */
export const drawn = (page: Page, id: number) =>
  page.evaluate((id) => {
    const w = (window as any), p = w.world.armyPosition(id);
    return p ? { x: p.x as number, z: p.z as number, now: w.now() as number } : null;
  }, id);

export const level = (page: Page) => page.evaluate(() => (window as any).world.rig.level as string);
export const base = (page: Page) => page.evaluate(() => (window as any).game.me.base as [number, number]);
/**
 * Chỗ đất trống cách tổng đàn chừng d ô mà người chơi chạm vào được: không bị nút, nhãn, công trình hay núi che.
 * Gọi sau khi đã đặt camera. away = tránh xa điểm này.
 */
export const spotNear = (page: Page, d: number, away?: { x: number; z: number }) =>
  page.evaluate(([d, away]) => {
    const { game, net, world } = window as any, [bx, bz] = game.me.base, el = world.canvas as HTMLCanvasElement;
    const why: Record<string, number> = {}, skip = (ly: string) => void (why[ly] = (why[ly] ?? 0) + 1);
    // Vòng đầu kín chỗ thì tìm ra xa hơn, rồi mới tìm gần lại
    for (const r of [d, d + 2, d + 4, d - 2])
      for (let a = 0; a < 40; a++) {
        const p: [number, number] = [bx + Math.cos(a) * r, bz + Math.sin(a) * r];
        if (away && Math.hypot(p[0] - away.x, p[1] - away.z) < d) { skip("gần quân"); continue; }
        const v = world.rig.target.clone().set(p[0], world.ground.at(...p), p[1]).project(world.rig.camera);
        const sx = ((v.x + 1) / 2) * el.clientWidth, sy = ((1 - v.y) / 2) * el.clientHeight;
        if (document.elementFromPoint(sx, sy) !== el || world.labels.at(sx, sy)) { skip("nút hoặc nhãn che"); continue; }
        // Núi đứng chắn phía trước thì cú chạm trúng sườn núi, quân sẽ tới chỗ khác
        const hit = world.touch(sx, sy);
        if (!hit || Math.hypot(hit.x - p[0], hit.z - p[1]) > 0.3) { skip("núi che"); continue; }
        if (world.find(hit.x, hit.z)?.type !== "ground") { skip("có công trình hoặc quân"); continue; }
        const plan = game.plan(p, 0, net.now());
        // Đường thẳng, để thời gian đi biết trước được
        if (plan?.path.length === 2 && Math.hypot(plan.to[0] - p[0], plan.to[1] - p[1]) < 0.1) return p;
        skip("đường không thẳng");
      }
    throw new Error(`không có chỗ trống quanh ${bx},${bz}: ${JSON.stringify(why)}`);
  }, [d, away] as const);

/** Dò từng ô 2 px xem chạm vào đó thì trúng nút nào. Vùng bị nút khác đè sẽ hụt đi. */
export const touchZones = (page: Page) => page.evaluate(() => {
  const hit = new Map<Element, { x0: number; x1: number; y0: number; y1: number; n: number }>();
  for (let y = 1; y < innerHeight; y += 2) for (let x = 1; x < innerWidth; x += 2) {
    const e = document.elementFromPoint(x, y)?.closest("#hud button");
    if (!e) continue;
    const b = hit.get(e) ?? { x0: x, x1: x, y0: y, y1: y, n: 0 };
    b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); b.n++;
    hit.set(e, b);
  }
  const seen = [...document.querySelectorAll("#hud button")].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden");
  return seen.map((e) => { const b = hit.get(e); return { name: (e.getAttribute("aria-label") ?? e.textContent ?? "").slice(0, 40), w: b ? b.x1 - b.x0 + 2 : 0, h: b ? b.y1 - b.y0 + 2 : 0, area: b ? b.n * 4 : 0, big: !!b && b.x1 - b.x0 >= 42 && b.y1 - b.y0 >= 42 && b.n * 4 >= 44 * 44 * 0.9 }; });
});
