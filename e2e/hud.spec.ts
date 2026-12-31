import { expect, test, type Page } from "@playwright/test";
import { open, view } from "./helpers";

// Đo màn chính bằng máy: bản đồ phải thoáng, chữ đọc được trên mọi nền, nút bấm trúng bằng ngón tay.
const SCREENS = [[844, 390], [390, 844], [1280, 720]] as const;

/** Điều một đạo quân đi xa cho góc phải có việc, rồi quay lại nhìn tổng đàn. */
async function ready(page: Page): Promise<void> {
  await open(page);
  const [x, z] = await page.evaluate(async () => {
    const w = window as any, [x, z] = w.game.me.base;
    const camp = [...w.game.camps.values()].filter((c: any) => c.tu <= w.now()).sort((a: any, b: any) => Math.hypot(b.x - x, b.z - z) - Math.hypot(a.x - x, a.z - z))[0];
    await w.net.order({ t: "hanhQuan", doi: 0, dich: { muc: camp.id } });
    return [x, z];
  });
  await view(page, x, z, 44);
  await expect(page.locator(".pill.army")).toHaveCount(1);
}

/** Dừng khung hình rồi thay cảnh 3D bằng ảnh đứng yên hoặc nền một màu, để hai lần chụp chỉ khác nhau phần đang đo. */
async function backdrop(page: Page, css: string): Promise<void> {
  await page.evaluate((css) => {
    window.requestAnimationFrame = () => 0;
    const e = document.getElementById("nen-do") ?? document.getElementById("scene")!.insertAdjacentElement("afterend", Object.assign(document.createElement("div"), { id: "nen-do" }))! as HTMLElement;
    e.style.cssText = `position:fixed;inset:0;background:${css}`;
  }, css);
}
const png = async (page: Page) => (await page.screenshot({ animations: "disabled" })).toString("base64");

/** Phần trăm điểm ảnh khác nhau quá 6% giữa hai ảnh: cả màn hình, và riêng ô giữa 60% x 60%. */
const covered = (page: Page, a: string, b: string) => page.evaluate(async ([a, b]) => {
  const read = async (s: string) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const g = new OffscreenCanvas(i.width, i.height).getContext("2d")!; g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
  const A = await read(a!), B = await read(b!), w = A.width, h = A.height;
  let all = 0, mid = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (Math.max(Math.abs(A.data[i]! - B.data[i]!), Math.abs(A.data[i + 1]! - B.data[i + 1]!), Math.abs(A.data[i + 2]! - B.data[i + 2]!)) <= 15.3) continue;
    all++;
    if (x >= w * 0.2 && x < w * 0.8 && y >= h * 0.2 && y < h * 0.8) mid++;
  }
  return { all: (100 * all) / (w * h), mid: (100 * mid) / (w * h * 0.36) };
}, [a, b]);

/** Dò từng ô 2 px xem chạm vào đó thì trúng nút nào. Vùng bị nút khác đè sẽ hụt đi. */
const touch = (page: Page) => page.evaluate(() => {
  const hit = new Map<Element, { x0: number; x1: number; y0: number; y1: number; n: number }>();
  for (let y = 1; y < innerHeight; y += 2) for (let x = 1; x < innerWidth; x += 2) {
    const e = document.elementFromPoint(x, y)?.closest("#hud button");
    if (!e) continue;
    const b = hit.get(e) ?? { x0: x, x1: x, y0: y, y1: y, n: 0 };
    b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); b.n++;
    hit.set(e, b);
  }
  const seen = [...document.querySelectorAll("#hud button")].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden");
  return seen.map((e) => { const b = hit.get(e); return { name: (e.getAttribute("aria-label") ?? e.textContent ?? "").slice(0, 40), w: b ? b.x1 - b.x0 + 2 : 0, h: b ? b.y1 - b.y0 + 2 : 0, area: b ? b.n * 4 : 0 }; });
});

/** Tương phản của từng dòng chữ với phần nằm ngay sau nó (kể cả quầng mực), khi bản đồ trắng tinh. */
async function contrast(page: Page): Promise<{ text: string; ratio: number; size: number }[]> {
  await backdrop(page, "#fff");
  const style = await page.addStyleTag({ content: "#hud *, #labels * { -webkit-text-fill-color: transparent !important; }" });
  const shot = await png(page);
  const out = await page.evaluate(async (shot) => {
    const i = new Image(); i.src = `data:image/png;base64,${shot}`; await i.decode();
    const g = new OffscreenCanvas(i.width, i.height).getContext("2d", { willReadFrequently: true })!; g.drawImage(i, 0, 0);
    const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), light = (r: number, x: number, b: number) => 0.2126 * f(r) + 0.7152 * f(x) + 0.0722 * f(b);
    const k = i.width / innerWidth, out: { text: string; ratio: number; size: number }[] = [];
    for (const e of document.querySelectorAll("#hud *, #labels .label.on, #labels .label.on *")) for (const n of e.childNodes) {
      if (n.nodeType !== 3 || !/[\p{L}\d]/u.test(n.textContent!) || e.closest(".sr, svg") || getComputedStyle(e).visibility === "hidden") continue;
      const r = document.createRange(); r.selectNodeContents(n);
      const q = r.getBoundingClientRect(), x = Math.max(0, q.left), w = Math.min(innerWidth, q.right) - x;
      if (w < 2 || q.height < 2 || q.top < 0 || q.bottom > innerHeight) continue;
      const d = g.getImageData(x * k, (q.top + q.height * 0.225) * k, w * k, q.height * 0.55 * k).data;
      let t = 0; for (let j = 0; j < d.length; j += 4) t += light(d[j]!, d[j + 1]!, d[j + 2]!);
      t /= d.length / 4;
      const c = getComputedStyle(e).color.match(/[\d.]+/g)!.map(Number), l = light(c[0]!, c[1]!, c[2]!);
      out.push({ text: n.textContent!.trim().slice(0, 30), ratio: (Math.max(l, t) + 0.05) / (Math.min(l, t) + 0.05), size: parseFloat(getComputedStyle(e).fontSize) });
    }
    return out;
  }, shot);
  await style.evaluate((e) => (e as Element).remove());
  return out;
}

for (const [width, height] of SCREENS) {
  test.describe(`màn chính ${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test("bản đồ thoáng, chữ rõ, nút vừa ngón tay", async ({ page }) => {
      await ready(page);
      const hide = await page.addStyleTag({ content: "#labels, #hud > * { display: none !important; }" });
      await backdrop(page, `url(data:image/png;base64,${await png(page)}) 0 0 / 100% 100%`);
      const bare = await png(page);
      await hide.evaluate((e) => (e as Element).textContent = "#labels { display: none !important; }");
      if (process.env.ANH) await page.screenshot({ path: `${process.env.ANH}/do-${width}x${height}.png` });
      const cover = await covered(page, await png(page), bare);
      const icons = await page.evaluate(() => (100 * [...document.querySelectorAll(".man-chinh img[src*='/icon/'], .man-chinh img[src*='/assets/']")].reduce((s, e) => { const r = e.getBoundingClientRect(); return getComputedStyle(e).visibility === "hidden" ? s : s + r.width * r.height; }, 0)) / (innerWidth * innerHeight));
      console.log(`${width}x${height}: HUD che ${cover.all.toFixed(1)}%, ô giữa ${cover.mid.toFixed(2)}%, icon ${icons.toFixed(2)}%`);
      expect.soft(cover.all, "HUD che bản đồ").toBeLessThanOrEqual(15);
      expect.soft(cover.mid, "ô giữa 60% x 60% phải trống").toBe(0);
      expect.soft(icons, "tổng diện tích icon").toBeLessThanOrEqual(4);
      expect.soft((await touch(page)).filter((b) => b.w < 44 || b.h < 44 || b.area < 44 * 44 * 0.9), "nút quá nhỏ hoặc bị nút khác đè").toEqual([]);
      await hide.evaluate((e) => (e as Element).remove());
      const text = await contrast(page);
      expect(text.length).toBeGreaterThan(12);
      console.log(`${width}x${height}: chữ mờ nhất trên nền trắng ${Math.min(...text.map((t) => t.ratio)).toFixed(1)}:1`);
      expect.soft(text.filter((t) => t.ratio < 4.5), "chữ khó đọc trên nền trắng").toEqual([]);
      expect.soft(text.filter((t) => t.size < 12), "chữ nhỏ hơn 12 px").toEqual([]);
    });

    test("thẻ và nút của mục tiêu luôn nằm trong màn hình, không đè góc nào", async ({ page }) => {
      await ready(page);
      const [x, z] = await page.evaluate(() => (window as any).game.me.base);
      const base = await page.evaluate(() => { const w = window as any, c = [...w.game.camps.values()].filter((c: any) => c.tu <= w.now()).sort((a: any, b: any) => Math.hypot(a.x - w.game.me.base[0], a.z - w.game.me.base[1]) - Math.hypot(b.x - w.game.me.base[0], b.z - w.game.me.base[1]))[0]; w.world.pick({ type: "camp", id: c.id }); return [c.x, c.z]; });
      await expect(page.locator(".card")).toContainText("Trại sơn tặc");
      for (const s of [".viec", ".su-kien", ".chat-pill"]) await expect(page.locator(s)).toBeHidden();
      // Kéo bản đồ cho mục tiêu chạy khắp màn hình, cả ra ngoài mép
      for (const [dx, dz] of [[0, 0], [14, 0], [-14, 0], [0, 9], [0, -14], [30, 20], [-30, -30]]) {
        await view(page, base[0]! + dx!, base[1]! + dz!, 44);
        await page.waitForTimeout(350); // thẻ dò lại các món ở mép mỗi 15 khung hình
        const bad = await page.evaluate(() => {
          const box = (q: string) => [...document.querySelectorAll(q)].map((e) => ({ q, r: e.getBoundingClientRect() })).filter((b) => b.r.width), out: string[] = [];
          const mine = [...box(".card"), ...box(".card .ten"), ...box(".dong-the"), ...box(".chi-tiet"), ...box(".vong-nut .hd")];
          for (const { q, r } of mine) if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(`${q} ra ngoài ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
          for (const a of mine) for (const b of [...box(".top"), ...box(".tai-nguyen dl"), ...box(".zoom .flip"), ...box(".dock > .tron")]) if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 1) out.push(`${a.q} đè ${b.q}`);
          return out;
        });
        expect.soft(bad, `bản đồ lệch ${dx}, ${dz}`).toEqual([]);
      }
      await view(page, x!, z!, 44);
      expect.soft((await touch(page)).filter((b) => b.w < 44 || b.h < 44), "nút quá nhỏ hoặc bị nút khác đè").toEqual([]);
      await page.locator(".card").getByRole("button", { name: "Đóng" }).click();
      await expect(page.locator(".card")).toHaveCount(0);
      await expect(page.locator(".viec")).toBeVisible();
    });
  });
}

test("menu gập lại được và nhớ cho lần sau", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("button", { name: /^Bang hội/ })).toBeVisible();
  await page.getByRole("button", { name: "Gập menu" }).click();
  await expect(page.getByRole("button", { name: /^Bang hội/ })).toBeHidden();
  await page.reload();
  await expect(page.locator(".zoom")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Bang hội/ })).toBeHidden();
  await page.getByRole("button", { name: /^Mở menu/ }).click();
  await expect(page.getByRole("button", { name: /^Bang hội/ })).toBeVisible();
});
