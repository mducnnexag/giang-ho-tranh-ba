import { expect, test, type Page } from "@playwright/test";
import { uniqueName } from "./bot";
import { base, drawn, open, screen, spotNear, view, visit } from "./helpers";
import { INVITE } from "./server";

const me = (page: Page) => page.evaluate(() => (window as any).game.me.id as number);
const army = (page: Page, owner: number) => page.evaluate((o) => (window as any).game.armies.get(o * 8) ?? null, owner);
/** Nút của đạo quân. Quân ở nhà hết thì không có nút nào. */
const armyPill = (page: Page) => page.locator(".pill.army").filter({ hasText: /^Đạo/ });
const pill = (page: Page) => armyPill(page).locator("small");

/** Chạm vào đất rồi bấm nút điều quân, y như người chơi. */
async function marchTo(page: Page, x: number, z: number): Promise<void> {
  const p = await screen(page, x, z);
  await page.mouse.click(p.x, p.y);
  await page.getByRole("button", { name: /tới đây/ }).click();
  await expect(page.locator(".toast")).toContainText("lên đường");
}

/** Hai trang phải vẽ đạo quân ở cùng một chỗ tại cùng một lúc. */
async function samePlace(a: Page, b: Page, id: number): Promise<void> {
  await expect.poll(() => drawn(b, id)).not.toBeNull();
  await a.waitForTimeout(400);
  const [p, q] = await Promise.all([drawn(a, id), drawn(b, id)]);
  // Quân đi 0,5 tới 0,6 ô mỗi giây. Hai ảnh chụp lệch nhau vài phần mười giây thì cho phép lệch đúng chừng đó
  const gap = Math.hypot(p!.x - q!.x, p!.z - q!.z);
  expect(gap).toBeLessThan(0.25 + (Math.abs(p!.now - q!.now) / 1000) * 0.6);
}

test("hai người thấy quân của nhau đi, đổi hướng và rút về", async ({ page: a, browser }) => {
  const b = await (await browser.newContext()).newPage();
  await Promise.all([open(a), open(b, "con_lon")]);
  const id = (await me(a)) * 8, home = await base(a);
  await view(a, ...home, 44);
  await view(b, ...home, 44);

  const [x, z] = await spotNear(a, 9);
  await marchTo(a, x, z);
  await expect(pill(a)).toContainText("Đang đi");
  await samePlace(a, b, id);
  const first = await army(b, id / 8);
  expect(first.path.at(-1)[0]).toBeCloseTo(x, 0);

  // Đổi hướng giữa đường: quân đi tiếp từ chỗ đang đứng, tức một điểm nằm giữa đường cũ (đường thẳng)
  const before = (await drawn(b, id))!;
  await marchTo(a, ...(await spotNear(a, 7, before)));
  await expect.poll(async () => (await army(b, id / 8)).t0).not.toBe(first.t0);
  const turned = await army(b, id / 8);
  const [from, to] = first.path as [number, number][], at = turned.path[0] as [number, number], gap = (p: number[], q: number[]) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!);
  expect(gap(from!, at) + gap(at, to!)).toBeCloseTo(gap(from!, to!), 1);
  expect(gap(from!, at)).toBeGreaterThan(gap(from!, [before.x, before.z]) - 0.5);
  await samePlace(a, b, id);

  await armyPill(a).click();
  await a.getByRole("button", { name: "Rút quân về tổng đàn" }).click();
  await expect.poll(async () => (await army(b, id / 8))?.state).toBe("ve");
  await expect(armyPill(a)).toHaveCount(0, { timeout: 15_000 }); // về tới nhà thì nút của đạo quân tự mất
  await expect.poll(() => army(b, id / 8), { timeout: 8000 }).toBeNull();
});

test("tải lại trang thì vẫn là mình và quân vẫn đang đi", async ({ page }) => {
  const name = await open(page);
  await view(page, ...(await base(page)), 44);
  const [x, z] = await spotNear(page, 10);
  await marchTo(page, x, z);
  const id = await me(page), sent = await army(page, id);
  await page.reload();
  await page.waitForSelector("body[data-ready]", { timeout: 60_000 });
  await expect(page.locator(".top h1")).toContainText(name);
  await expect(page.locator(".join")).toHaveCount(0);
  await expect.poll(() => army(page, id)).toEqual(sent);
});

test("rớt mạng đúng lúc ra lệnh thì tự gửi lại, và chỉ làm một lần", async ({ page }) => {
  let conns = 0, orders = 0;
  await page.routeWebSocket("**/ws", (ws) => {
    const nth = ++conns, server = ws.connectToServer();
    ws.onMessage((m) => {
      server.send(m);
      if (!String(m).includes('"hanhQuan"')) return;
      orders++;
      // Lệnh đã tới máy chủ, nhưng câu trả lời không bao giờ về tới người chơi
      if (nth === 1) setTimeout(() => (server.close(), ws.close({ code: 1012 })), 60);
    });
    server.onMessage((m) => { if (!(nth === 1 && orders)) ws.send(m); });
  });
  await open(page);
  await view(page, ...(await base(page)), 44);
  const [x, z] = await spotNear(page, 10);
  await marchTo(page, x, z);
  expect([conns, orders]).toEqual([2, 2]);
  const a = await army(page, await me(page));
  // Làm lại lần hai thì đường đi sẽ bắt đầu từ giữa đường chứ không phải từ tổng đàn
  expect(a.path[0]).toEqual(await base(page));
});

test("lập phái qua giao diện: báo lỗi rõ, bắt lưu mã, rồi vào lại được ở máy khác", async ({ page, browser }) => {
  const name = uniqueName();
  await visit(page);
  const submit = page.getByRole("button", { name: "Lập phái", exact: true });
  // Bỏ trống thì game tự báo bằng tiếng Việt, không để trình duyệt hiện bong bóng của nó
  await submit.click();
  await expect(page.getByRole("alert")).toHaveText("Hãy đặt tên chưởng môn.");
  await expect(page.getByLabel("Tên chưởng môn")).toBeFocused();
  expect(await page.locator("input:invalid, input[required]").count()).toBe(0);
  await page.getByLabel("Tên chưởng môn").fill("<b>");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("2 đến 16 ký tự");
  await page.getByLabel("Tên chưởng môn").fill(name);
  await page.getByLabel("Mã mời").fill("sai bét");
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("Mã mời không đúng");
  await page.getByLabel("Mã mời").fill(INVITE);
  await page.locator("input[value=duong_mon]").check();
  await submit.click();

  const enter = page.getByRole("button", { name: "Vào giang hồ" });
  await expect(enter).toBeDisabled();
  const code = (await page.locator(".code.big").textContent())!;
  // Chưa lưu mã mà tải lại trang thì vẫn bị bắt lưu
  await page.reload();
  await page.waitForSelector("body[data-ready]", { timeout: 60_000 });
  await expect(page.locator(".code.big")).toHaveText(code);
  await expect(enter).toBeDisabled();
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Lưu thành tệp" }).click();
  expect((await file).suggestedFilename()).toBe("ma-khoi-phuc-giang-ho.txt");
  await enter.click();
  await expect(page.locator(".zoom")).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await visit(other);
  await other.getByRole("button", { name: "Tôi đã có môn phái" }).click();
  const box = other.getByRole("textbox", { name: "Mã khôi phục" });
  await box.pressSequentially("0000-0000-0000-0000-0000-0000-00");
  await other.getByRole("button", { name: "Vào game" }).click();
  await expect(other.getByRole("alert")).toContainText("Không có môn phái nào");
  await box.clear();
  await box.pressSequentially(code.toLowerCase().replaceAll("-", " "));
  await other.getByRole("button", { name: "Vào game" }).click();
  await expect(other.locator(".top h1")).toContainText(name);
});

test.describe("điện thoại", () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  test("lập phái và điều quân bằng ngón tay", async ({ page }) => {
    await open(page, "con_lon");
    await view(page, ...(await base(page)), 44);
    const [x, z] = await spotNear(page, 6), p = await screen(page, x, z);
    await page.touchscreen.tap(p.x, p.y);
    await page.getByRole("button", { name: /Điều quân tới đây/ }).tap();
    await expect(pill(page)).toContainText("Đang đi");
  });
});
