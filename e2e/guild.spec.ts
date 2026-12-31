import { expect, test, type Page } from "@playwright/test";
import { Bot, uniqueName } from "./bot";
import { open } from "./helpers";

test.describe.configure({ timeout: 240_000 });

const panel = async (page: Page, tab?: string) => {
  await page.getByRole("button", { name: /^Bang hội/ }).click();
  const p = page.locator(".guild");
  if (tab) await p.getByRole("button", { name: new RegExp(`^${tab}`) }).click();
  return p;
};
const close = (page: Page) => page.locator(".guild").getByRole("button", { name: "Đóng", exact: true }).click();
const chat = async (page: Page, channel: "Bang" | "Thế giới") => {
  await page.locator(".chat-pill, .chat").first().waitFor(); // vừa vào thì phải chờ tin tới
  if (await page.locator(".chat-pill").isVisible()) await page.locator(".chat-pill").click();
  await page.locator(".chat .tabs").getByRole("button", { name: new RegExp(`^${channel}`) }).click();
  return page.locator(".chat");
};
const buildEnd = (page: Page) => page.evaluate(() => (window as any).game.me.eco.xay[0]?.t1 as number | undefined);

test("lập bang, xin vào, duyệt, nói chuyện riêng trong bang, nhờ giúp xây và giúp", async ({ page: a, browser }) => {
  const b = await (await browser.newContext()).newPage(), out = await Bot.player();
  const [tenA, tenB] = [uniqueName(), uniqueName()], bang = `B ${tenA.slice(-8)}`;
  await open(a, "thieu_lam", tenA);
  await open(b, "con_lon", tenB);

  // A lập bang
  let p = await panel(a);
  const form = p.getByRole("form", { name: "Lập bang" });
  await form.locator("input").nth(0).fill(bang);
  await form.locator("input").nth(1).fill(`A${tenA.slice(-3)}`); // luôn có một chữ, toàn số thì bị từ chối
  await form.getByRole("button", { name: "Lập bang" }).click();
  await expect(a.getByRole("region", { name: `Bang ${bang}` })).toBeVisible();

  // B tìm thấy và xin vào, A nhận
  p = await panel(b);
  await p.getByLabel("Tìm bang").fill(bang);
  await p.getByRole("button", { name: "Xin vào" }).click();
  await expect(p.getByRole("button", { name: "Rút đơn" })).toBeVisible();
  await expect(a.locator(".guild")).toContainText(tenB);
  await a.locator(".guild").getByRole("button", { name: "Nhận", exact: true }).click();
  await expect(b.getByRole("region", { name: `Bang ${bang}` })).toContainText(tenA);
  await expect(a.locator(".guild header")).toContainText("2/25");
  await close(a);
  await close(b);

  // Kênh bang: người cùng bang thấy, người ngoài không nhận được gì. Mã HTML chỉ là chữ
  const secret = "<b>Tối nay</b> hội quân nhé", hello = `Chào cả thế giới ${tenA}`;
  let c = await chat(a, "Bang");
  await c.locator("input").fill(secret);
  await c.getByRole("button", { name: "Gửi" }).click();
  await expect(c.locator(".log")).toContainText(secret);
  await expect((await chat(b, "Bang")).locator(".log")).toContainText(secret);
  c = await chat(a, "Thế giới");
  await c.locator("input").fill(hello);
  await c.getByRole("button", { name: "Gửi" }).click();
  await out.bot.until((m) => m.t === "tin" && !!m.theGioi?.some((l) => l.text === hello));
  expect(JSON.stringify(out.bot.got)).not.toContain("hội quân nhé");
  await expect(c.locator(".log p", { hasText: hello })).toHaveCount(1); // tin tới hai lần nhưng chỉ hiện một

  // A nhờ giúp xây, B giúp một chạm, việc của A xong sớm hơn
  expect(await a.evaluate(() => (window as any).net.order({ t: "xay", ct: "tong_dan" }))).toBeNull();
  await expect.poll(() => buildEnd(a)).toBeTruthy();
  const before = (await buildEnd(a))!;
  await (await panel(a, "Giúp nhau")).getByRole("button", { name: "Nhờ giúp" }).click();
  await expect(a.locator(".guild")).toContainText("Đang nhờ");
  await expect(b.getByRole("button", { name: /^Bang hội/ })).toContainText("1");
  await (await panel(b, "Giúp nhau")).getByRole("button", { name: /^Giúp tất cả/ }).click();
  await expect(a.locator(".guild")).toContainText("1/10");
  await expect.poll(async () => before - ((await buildEnd(a)) ?? 0)).toBeGreaterThanOrEqual(60_000);

  // Tải lại trang thì vẫn còn bang và lời đã nói
  await a.reload();
  await expect(a.locator("body[data-ready]")).toBeVisible({ timeout: 20_000 });
  await expect((await chat(a, "Bang")).locator(".log")).toContainText(secret);
  await b.context().close();
  out.bot.close();
});
