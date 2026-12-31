import { expect, test, type Page } from "@playwright/test";
import { ground, open, touchZones, view } from "./helpers";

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
  await frames(page);
}

/** Đợi theo khung hình chứ không theo giây: nhãn và thẻ dò lại các món ở mép mỗi 15 khung hình, máy chậm thì lâu hơn. */
const frames = (page: Page, n = 34) => page.evaluate((n) => new Promise<void>((ok) => { let k = 0; const f = (): unknown => (++k > n ? ok() : requestAnimationFrame(f)); f(); }), n);

/** Dừng hẳn trò chơi. Phải dừng trước khi ẩn HUD để đo, không thì nhãn dò lại HUD đúng lúc đang ẩn rồi hiện ra bên dưới các nút. */
const freeze = (page: Page) => page.evaluate(() => new Promise<void>((ok) => {
  const real = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = () => 0;
  real(() => real(() => ok())); // khung đã hẹn từ trước vẫn chạy nốt
}));

/** Thay cảnh 3D đã dừng bằng ảnh đứng yên hoặc nền một màu, để hai lần chụp chỉ khác nhau phần đang đo. */
async function backdrop(page: Page, css: string): Promise<void> {
  await page.evaluate((css) => {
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

/** Tương phản của từng dòng chữ với phần nằm ngay sau nó (kể cả quầng mực), khi bản đồ trắng tinh. */
async function contrast(page: Page): Promise<{ text: string; ratio: number; size: number; at: number[] }[]> {
  await backdrop(page, "#fff");
  const style = await page.addStyleTag({ content: "#hud *, #labels * { -webkit-text-fill-color: transparent !important; }" });
  const shot = await png(page);
  const out = await page.evaluate(async (shot) => {
    const i = new Image(); i.src = `data:image/png;base64,${shot}`; await i.decode();
    const g = new OffscreenCanvas(i.width, i.height).getContext("2d", { willReadFrequently: true })!; g.drawImage(i, 0, 0);
    const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), light = (r: number, x: number, b: number) => 0.2126 * f(r) + 0.7152 * f(x) + 0.0722 * f(b);
    const k = i.width / innerWidth, out: { text: string; ratio: number; size: number; at: number[] }[] = [];
    for (const e of document.querySelectorAll("#hud *, #labels .label.on, #labels .label.on *")) for (const n of e.childNodes) {
      if (n.nodeType !== 3 || !/[\p{L}\d]/u.test(n.textContent!) || e.closest(".sr, svg") || getComputedStyle(e).visibility === "hidden") continue;
      const r = document.createRange(); r.selectNodeContents(n);
      const q = r.getBoundingClientRect(), x = Math.max(0, q.left), w = Math.min(innerWidth, q.right) - x;
      if (w < 2 || q.height < 2 || q.top < 0 || q.bottom > innerHeight) continue;
      const d = g.getImageData(x * k, (q.top + q.height * 0.225) * k, w * k, q.height * 0.55 * k).data;
      let t = 0; for (let j = 0; j < d.length; j += 4) t += light(d[j]!, d[j + 1]!, d[j + 2]!);
      t /= d.length / 4;
      const c = getComputedStyle(e).color.match(/[\d.]+/g)!.map(Number), l = light(c[0]!, c[1]!, c[2]!);
      out.push({ text: n.textContent!.trim().slice(0, 30), ratio: (Math.max(l, t) + 0.05) / (Math.min(l, t) + 0.05), size: parseFloat(getComputedStyle(e).fontSize), at: [q.left, q.top].map(Math.round) });
    }
    return out;
  }, shot);
  await style.evaluate((e) => (e as Element).remove());
  return out;
}

/** Những món đè nhau, ra ngoài màn hình, hoặc bấm vào giữa mà không trúng. */
const clashes = (page: Page) => page.evaluate(() => {
  const seen = (e: Element) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden", say = (e: Element) => (e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 24) || e.className, out: string[] = [];
  const list = [...document.querySelectorAll(".card, .card .ten, .dong-the, .chi-tiet, .vong-nut .hd, .dock > .tron, .dock .mon, .zoom .flip, .muc-phong button, .where, .armies button, .top .cd, .top h1, .top .luc, .viec, .su-kien button, .chat-pill, .tai-nguyen dl, .alarm")].filter(seen).map((e) => ({ e, r: e.getBoundingClientRect() }));
  for (const { e, r } of list) if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(`${say(e)} ra ngoài màn hình ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
  list.forEach((a, i) => {
    for (const b of list.slice(i + 1)) {
      if (a.e.contains(b.e) || (a.e.closest(".card") && b.e.closest(".card"))) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w > 1 && h > 1) out.push(`${say(a.e)} đè ${say(b.e)} ${Math.round(w)}x${Math.round(h)}`);
    }
  });
  for (const e of document.querySelectorAll("#hud button")) {
    const r = e.getBoundingClientRect();
    if (seen(e) && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("button") !== e) out.push(`bấm giữa nút ${say(e)} không trúng`);
  }
  return out;
});

for (const [width, height] of SCREENS) {
  test.describe(`màn chính ${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test("bản đồ thoáng, chữ rõ, nút vừa ngón tay", async ({ page }) => {
      await ready(page);
      expect.soft(await clashes(page), "các món ở bốn góc").toEqual([]);
      await freeze(page);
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
      expect.soft((await touchZones(page)).filter((b) => !b.big), "nút quá nhỏ hoặc bị nút khác đè").toEqual([]);
      await hide.evaluate((e) => (e as Element).remove());
      const text = await contrast(page);
      expect(text.length).toBeGreaterThan(12);
      console.log(`${width}x${height}: chữ mờ nhất trên nền trắng ${Math.min(...text.map((t) => t.ratio)).toFixed(1)}:1`);
      expect.soft(text.filter((t) => t.ratio < 4.5), "chữ khó đọc trên nền trắng").toEqual([]);
      expect.soft(text.filter((t) => t.size < 12), "chữ nhỏ hơn 12 px").toEqual([]);
    });

    test("mục tiêu ở đâu thì thẻ, nút và menu cũng không đè nhau, nút nào cũng bấm trúng", async ({ page }) => {
      test.setTimeout(240_000); // 23 chỗ đứng, máy không có card đồ họa vẽ mỗi khung mất một lúc
      await ready(page);
      const camp = await page.evaluate(() => { const w = window as any, [x, z] = w.game.me.base, c = [...w.game.camps.values()].filter((c: any) => c.tu <= w.now()).sort((a: any, b: any) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]; return { id: c.id as number, x: c.x as number, z: c.z as number }; });
      const pick = (on: boolean) => page.evaluate(([id, on]) => (window as any).world.pick(on ? { type: "camp", id } : null), [camp.id, on] as const);
      /** Đặt camera sao cho trại nằm ở chỗ này của màn hình */
      const put = async (fx: number, fy: number) => {
        await view(page, camp.x, camp.z, 44);
        const g = await ground(page, width * fx, height * fy);
        await view(page, 2 * camp.x - g.x, 2 * camp.z - g.z, 44);
      };
      for (const fy of [0.06, 0.5, 0.94]) for (const fx of [0.06, 0.5, 0.94]) {
        // Chạm vào trại đang ở chỗ đó: bản đồ tự cuộn để cả trại, thẻ và nút đều thấy được
        await pick(false);
        await put(fx, fy);
        await pick(true);
        await expect(page.locator(".card")).toContainText("Trại sơn tặc");
        await page.waitForFunction(() => !(window as any).world.rig.flying);
        await frames(page, 18);
        expect.soft(await clashes(page), `chọn khi trại ở ${fx}, ${fy}`).toEqual([]);
        // Chọn rồi mới kéo bản đồ cho trại tới chỗ đó
        await put(fx, fy);
        await frames(page, 18);
        expect.soft(await clashes(page), `kéo trại tới ${fx}, ${fy}`).toEqual([]);
      }
      for (const [fx, fy] of [[1.6, 0.5], [-0.6, 0.5], [0.5, 1.5]] as const) {
        await put(fx, fy);
        await frames(page, 18);
        expect.soft(await clashes(page), `trại đã ra khỏi màn hình ở ${fx}, ${fy}`).toEqual([]);
      }
      for (const s of [".viec", ".su-kien", ".chat-pill"]) await expect(page.locator(s)).toBeHidden();
      await put(0.5, 0.5);
      await frames(page, 18);
      expect.soft((await touchZones(page)).filter((b) => !b.big), "nút quá nhỏ hoặc bị nút khác đè").toEqual([]);
      await page.getByRole("button", { name: "Chi tiết" }).click();
      if (width < height) {
        // Thẻ dài ra thì bản đồ cuộn xuống đúng phần bị che
        await page.waitForFunction(() => !(window as any).world.rig.flying);
        await frames(page, 18);
        const gap = await page.evaluate((id) => (window as any).world.spot({ type: "camp", id }).top - document.querySelector(".card")!.getBoundingClientRect().bottom, camp.id);
        expect.soft(gap, "thẻ mở rộng không che mục tiêu").toBeGreaterThanOrEqual(0);
        expect.soft(gap, "chỉ cuộn đúng phần bị che").toBeLessThan(40);
        expect.soft(await clashes(page), "mở phần chi tiết").toEqual([]);
      }
      for (const [fx, fy] of [[0.5, 0.5], [0.94, 0.5], [0.06, 0.94], [0.94, 0.06]] as const) {
        await put(fx, fy);
        await frames(page, 18);
        expect.soft(await clashes(page), `mở phần chi tiết khi trại ở ${fx}, ${fy}`).toEqual([]);
      }
      await page.getByRole("button", { name: "Thu gọn" }).click();
      await page.locator(".card").getByRole("button", { name: "Đóng" }).click();
      await expect(page.locator(".card")).toHaveCount(0);
      await expect(page.locator(".viec")).toBeVisible();
    });

    test("bị đánh thì dải báo động hiện rõ và không đè lên gì", async ({ page }) => {
      await ready(page);
      await page.evaluate(() => {
        const w = window as any, [x, z] = w.game.me.base, q = { id: 99999, owner: 9999, slot: 0, state: "di", path: [[x - 40, z], [x, z]], t0: w.now(), speed: 0.5, name: "Mười Sáu Chữ Cái", sect: "con_lon", he: "khinh", muc: -1, khoang: [200, 400], tuong: null };
        w.game.incoming = () => [q];
      });
      await expect(page.locator(".alarm")).toContainText(/Quân Mười Sáu Chữ Cái đang tới đánh bạn, còn \d:\d\d/);
      await frames(page);
      expect.soft(await clashes(page), "dải báo động").toEqual([]);
      await freeze(page);
      const text = (await contrast(page)).filter((t) => /Quân Mười|đang tới/.test(t.text));
      expect(text).toHaveLength(2);
      expect.soft(text.filter((t) => t.ratio < 4.5), "chữ khó đọc trên dải son").toEqual([]);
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

test.describe("thưởng bay về thanh tài nguyên", () => {
  test.use({ viewport: { width: 844, height: 390 } });
  /** Cho thưởng bay từ một chỗ giữa màn hình, trả về số icon của từng lần và đường đi đo được. */
  const reward = (page: Page, times: number) => page.evaluate(async (times) => {
    const w = window as any, from = { x: 300, y: 260 }, t0 = performance.now();
    const sent = Array.from({ length: times }, () => w.fly({ luong: 120, go: 80, sat: 40, danhVong: 3 }, from) as number), icons = [...document.querySelectorAll<HTMLElement>(".bay img")], box = (e: Element) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] as const; };
    const cells = [...document.querySelectorAll(".tai-nguyen [data-tn] img")].map(box), way = icons.map((e) => e.getAnimations()[0]!.effect!.getComputedTiming());
    // Tua từng icon tới giữa đường rồi tới cuối đường để đo, không phải canh giờ
    const at = icons.map((e, i) => { const a = e.getAnimations()[0]!; a.pause(); a.currentTime = way[i]!.delay! + (way[i]!.duration as number) / 2; const mid = box(e); a.currentTime = way[i]!.endTime as number - 0.01; const end = box(e); a.currentTime = 0; a.play(); return { mid, end }; });
    await Promise.all(icons.flatMap((e) => e.getAnimations()).map((a) => a.finished));
    // Trình duyệt báo bay xong ở khung hình kế tiếp, lúc đó icon mới được gỡ
    for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r));
    return {
      sent, icons: icons.length, left: document.querySelectorAll(".bay img").length, took: performance.now() - t0, longest: Math.max(...way.map((k) => k.endTime as number), 0), shortest: Math.min(...way.map((k) => k.duration as number)),
      miss: Math.max(...at.map(({ end }) => Math.min(...cells.map((c) => Math.hypot(c[0] - end[0], c[1] - end[1])))), 0),
      bend: Math.min(...at.map(({ mid, end }) => { const dx = end[0] - from.x, dy = end[1] - from.y; return Math.abs((mid[0] - from.x) * dy - (mid[1] - from.y) * dx) / Math.hypot(dx, dy); })),
    };
  }, times);

  test("icon bay cong về đúng ô, không quá 12 cái cùng lúc, bay xong thì dọn sạch", async ({ page }) => {
    await open(page);
    const one = await reward(page, 1);
    expect(one).toMatchObject({ sent: [8], icons: 8, left: 0 });
    expect(one.shortest).toBeGreaterThanOrEqual(600);
    expect(one.longest).toBeLessThanOrEqual(900);
    expect(one.miss, "tới đúng ô").toBeLessThan(2);
    expect(one.bend, "đường cong chứ không thẳng").toBeGreaterThan(20);
    expect(await reward(page, 3)).toMatchObject({ sent: [8, 4, 0], icons: 12, left: 0 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await page.evaluate(() => [(window as any).fly({ luong: 120 }, { x: 300, y: 260 }), document.querySelectorAll(".bay img").length])).toEqual([0, 0]);
  });
});
