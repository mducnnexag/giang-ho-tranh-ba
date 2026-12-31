import { expect, test } from "@playwright/test";
import { ground, level, open, touchZones, view, visit } from "./helpers";

test("ba mức zoom và mọi góc nhìn đều trong giới hạn vẽ", async ({ page }) => {
  let bytes = 0;
  page.on("response", async (r) => (bytes += (await r.body().catch(() => Buffer.alloc(0))).length));
  await page.setViewportSize({ width: 1600, height: 740 });
  await visit(page);
  expect(bytes, "tải lần đầu tối đa 8 MB").toBeLessThan(8 * 1024 * 1024);
  // Lúc đông nhất: 200 tổng đàn đều cấp 10 và 150 đạo quân cùng hành quân, đạo nào cũng có hiệp khách
  await page.evaluate(() => {
    const { world, game, net } = window as any, sects = ["thieu_lam", "duong_mon", "con_lon"], heroes = ["thach_tam", "moc_an", "duong_lac_vu", "duong_tieu_mach", "bach_lo", "han_phong", "a_tuu", "to_diep"];
    let s = 7;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 1; i <= 200; i++) game.bases.set(i, { id: i, name: `Người ${i}`, sect: sects[i % 3], x: 20 + rnd() * 216, z: 20 + rnd() * 216, cap: 10 });
    for (let i = 1; i <= 150; i++) {
      const a = game.bases.get(i), b = game.bases.get(1 + Math.floor(rnd() * 200));
      game.armies.set(i, { id: i, owner: i, slot: 0, state: "di", path: [[a.x, a.z], [b.x + 1, b.z]], t0: net.now() - rnd() * 60000, speed: 0.5, name: a.name, sect: a.sect, he: "quyen", muc: null, tuong: heroes[i % 8] });
    }
    // Thêm đủ dấu hiệu bang hội: 24 người cùng bang, nơi nào cũng có chủ, đang Đạo Kinh Đêm
    game.isMate = (id: number) => id > 1 && id <= 25;
    for (const id of [101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 201, 202, 203, 204, 205, 206, 207]) game.sites[id] = { guild: 1 + (id % 5), since: 0, shield: 0, rate: 5, guards: null };
    const book = (id: number) => (id % 3 === 0 ? { at: "gia", army: null, owner: null, fallen: null } : id % 3 === 1 ? { at: "mang", army: 100 + id, owner: 100 + id, fallen: null } : { at: "roi", army: null, owner: null, fallen: { x: 20 + rnd() * 216, z: 20 + rnd() * 216, until: 0 } });
    game.night = { phase: "dien", start: 0, targets: [1, 2], points: {}, last: null, books: Array.from({ length: 50 }, (_, i) => ({ id: i + 1, guild: 1, ...book(i + 1) })) };
    game.version++;
    world.onArea = () => {};
  });
  const top = { calls: 0, triangles: 0 };
  const spots: [number, number][] = [[128, 128], [50, 50], [200, 60], [60, 200], [200, 200]];
  for (const d of [30, 49, 57, 77, 119, 149, 151, 220, Infinity])
    for (const [x, z] of d === Infinity ? spots.slice(0, 1) : spots) {
      await view(page, x, z, d);
      const r = await page.evaluate(() => ({ ...(window as any).world.renderer.info.render }));
      expect(r.calls, `lệnh vẽ tại ${x},${z} cách ${d}`).toBeLessThanOrEqual(150);
      expect(r.triangles, `tam giác tại ${x},${z} cách ${d}`).toBeLessThanOrEqual(300_000);
      top.calls = Math.max(top.calls, r.calls);
      top.triangles = Math.max(top.triangles, r.triangles);
    }
  console.log(`Đông nhất: ${top.calls} lệnh vẽ, ${top.triangles} tam giác`);
});

test("nút Gần, Vừa, Xa đổi mức zoom", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /Mở hồ sơ và cài đặt$/ }).click();
  for (const [name, want] of [["Vừa", "mid"], ["Xa", "far"], ["Gần", "near"]] as const) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect.poll(() => level(page)).toBe(want);
    await expect(page.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
  }
  await page.getByRole("button", { name: "Đóng" }).click();
  // Ngoài màn chính: bản đồ nhỏ đổi qua lại xa gần, máy tính có thêm nút cộng trừ
  await page.getByRole("button", { name: "Toàn cảnh" }).click();
  await expect.poll(() => level(page)).toBe("far");
  await page.getByRole("button", { name: "Lại gần" }).click();
  await expect.poll(() => level(page)).toBe("near");
  const far = () => page.evaluate(() => (window as any).world.rig.distance as number);
  const before = await far();
  await page.getByRole("button", { name: "Thu nhỏ" }).click();
  await expect.poll(far).toBeGreaterThan(before * 1.3);
  await page.getByRole("button", { name: "Phóng to" }).click();
  await expect.poll(far).toBeLessThan(before * 1.1);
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
  // Chỗ bí kíp sắp ra là ngẫu nhiên, có hôm rơi đúng chân núi này: tên núi vẫn phải đọc được và chạm được
  await page.evaluate(() => Object.assign((window as any).game.scroll.sach, { phase: "cho", place: [128, 130] }));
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
    expect(Math.hypot(now.x - grabbed.x, now.z - grabbed.z)).toBeLessThan(7);

    const before = await page.evaluate(() => (window as any).world.rig.distance);
    await touch("touchStart", [[380, 200], [460, 200]]);
    for (let i = 1; i <= 8; i++) await touch("touchMove", [[380 - i * 14, 200], [460 + i * 14, 200]]);
    await touch("touchEnd", []);
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => (window as any).world.rig.distance)).toBeLessThan(before * 0.7);
  });

  test("nút bấm đủ lớn và không tràn màn hình", async ({ page }) => {
    await open(page);
    // Hình có thể nhỏ hơn 44 px nhưng vùng nhận chạm thì không. Dò từng điểm nên cũng bắt được nút đè lên nhau
    for (const z of await touchZones(page)) expect(z, z.name).toMatchObject({ big: true });
    for (const b of await page.locator("#hud button:visible").all()) {
      const r = (await b.boundingBox())!;
      expect(r.x >= 0 && r.y >= 0 && r.x + r.width <= 844 && r.y + r.height <= 390).toBe(true);
    }
  });
});
