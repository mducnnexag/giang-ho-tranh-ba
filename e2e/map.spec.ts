import { expect, test } from "@playwright/test";
import { ground, level, open, view, visit } from "./helpers";

test("ba mức zoom và mọi góc nhìn đều trong giới hạn vẽ", async ({ page }) => {
  let bytes = 0;
  page.on("response", async (r) => (bytes += (await r.body().catch(() => Buffer.alloc(0))).length));
  await page.setViewportSize({ width: 1600, height: 740 });
  await visit(page);
  expect(bytes, "tải lần đầu tối đa 8 MB").toBeLessThan(8 * 1024 * 1024);
  // Lúc đông nhất: 200 tổng đàn và 150 đạo quân cùng hành quân
  await page.evaluate(() => {
    const { world, game, net } = window as any, sects = ["thieu_lam", "duong_mon", "con_lon"];
    let s = 7;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 1; i <= 200; i++) game.bases.set(i, { id: i, name: `Người ${i}`, sect: sects[i % 3], x: 20 + rnd() * 216, z: 20 + rnd() * 216 });
    for (let i = 1; i <= 150; i++) {
      const a = game.bases.get(i), b = game.bases.get(1 + Math.floor(rnd() * 200));
      game.armies.set(i, { id: i, owner: i, slot: 0, state: "di", path: [[a.x, a.z], [b.x + 1, b.z]], t0: net.now() - rnd() * 60000, speed: 0.5, name: a.name, sect: a.sect });
    }
    game.version++;
    world.onArea = () => {};
  });
  const spots: [number, number][] = [[128, 128], [50, 50], [200, 60], [60, 200], [200, 200]];
  for (const d of [30, 77, 119, 149, 151, 220, Infinity])
    for (const [x, z] of d === Infinity ? spots.slice(0, 1) : spots) {
      await view(page, x, z, d);
      const r = await page.evaluate(() => ({ ...(window as any).world.renderer.info.render }));
      expect(r.calls, `lệnh vẽ tại ${x},${z} cách ${d}`).toBeLessThanOrEqual(150);
      expect(r.triangles, `tam giác tại ${x},${z} cách ${d}`).toBeLessThanOrEqual(300_000);
    }
});

test("nút Gần, Vừa, Xa đổi mức zoom", async ({ page }) => {
  await open(page);
  for (const [name, want] of [["Vừa", "mid"], ["Xa", "far"], ["Gần", "near"]] as const) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect.poll(() => level(page)).toBe(want);
    await expect(page.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
  }
});

test("kéo thì mặt đất bám theo con trỏ", async ({ page }) => {
  await open(page);
  for (const d of [40, 120]) {
    await view(page, 128, 128, d);
    const grabbed = await ground(page, 480, 270);
    await page.mouse.move(480, 270);
    await page.mouse.down();
    await page.mouse.move(600, 350, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(1500);
    const now = await ground(page, 600, 350);
    expect(Math.hypot(now.x - grabbed.x, now.z - grabbed.z), `lệch khi cách ${d}`).toBeLessThan(d * 0.05);
  }
});

test("không kéo ra ngoài bản đồ được", async ({ page }) => {
  await open(page);
  await view(page, 20, 20, 40);
  for (let i = 0; i < 3; i++) {
    await page.mouse.move(200, 100);
    await page.mouse.down();
    await page.mouse.move(900, 500, { steps: 5 });
    await page.mouse.up();
  }
  await page.waitForTimeout(800);
  const t = await page.evaluate(() => (window as any).world.rig.target.toArray());
  expect(t[0]).toBeGreaterThanOrEqual(9.9);
  expect(t[2]).toBeGreaterThanOrEqual(9.9);
});

test("chạm danh sơn thì hiện thẻ, bấm tên vùng thì sang vùng đó", async ({ page }) => {
  await open(page);
  await view(page, 128, 128, 120);
  const box = (await page.locator(".label.site.on", { hasText: "Thiên Trụ Phong" }).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const card = page.locator(".card");
  await expect(card.getByRole("heading")).toHaveText("Thiên Trụ Phong");
  await expect.poll(() => level(page)).toBe("near");
  await card.getByRole("button", { name: "Thiên Tâm" }).click();
  await expect(card.getByRole("heading")).toHaveText("Thiên Tâm");
  await card.getByRole("button", { name: "Đóng" }).click();
  await expect(card).toHaveCount(0);
});

test.describe("điện thoại", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test("một ngón để kéo, hai ngón để zoom", async ({ page }) => {
    await open(page);
    await view(page, 128, 128, 120);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, pts: [number, number][]) => cdp.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });

    const grabbed = await ground(page, 400, 200);
    await touch("touchStart", [[400, 200]]);
    for (let i = 1; i <= 6; i++) await touch("touchMove", [[400 + i * 15, 200 + i * 8]]);
    await touch("touchEnd", []);
    await page.waitForTimeout(1200);
    const now = await ground(page, 490, 248);
    // Bài này từng trượt một lần trên GitHub mà không tái hiện được, nên ghi lại camera để lần sau biết vì sao
    const cam = await page.evaluate(() => { const { rig } = (window as any).world, g = (window as any).game; return { dich: rig.target.toArray(), xa: rig.distance, bay: rig.flight, nha: g.me?.base }; });
    expect(Math.hypot(now.x - grabbed.x, now.z - grabbed.z), JSON.stringify({ grabbed, now, cam })).toBeLessThan(7);

    const before = await page.evaluate(() => (window as any).world.rig.distance);
    await touch("touchStart", [[380, 200], [460, 200]]);
    for (let i = 1; i <= 8; i++) await touch("touchMove", [[380 - i * 14, 200], [460 + i * 14, 200]]);
    await touch("touchEnd", []);
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => (window as any).world.rig.distance)).toBeLessThan(before * 0.7);
  });

  test("nút bấm đủ lớn và không tràn màn hình", async ({ page }) => {
    await open(page);
    for (const b of await page.locator("#hud button").all()) {
      const r = (await b.boundingBox())!;
      expect(Math.round(r.height)).toBeGreaterThanOrEqual(44);
      expect(r.x >= 0 && r.y >= 0 && r.x + r.width <= 844 && r.y + r.height <= 390).toBe(true);
    }
  });
});
