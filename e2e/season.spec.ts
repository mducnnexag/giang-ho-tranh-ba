import { BASE_ID } from "@giang-ho/core";
import type { ServerMessage } from "@giang-ho/protocol";
import { expect, test } from "@playwright/test";
import { Bot } from "./bot";
import { open } from "./helpers";
import { TestServer } from "./server";

const last = <T extends ServerMessage["t"]>(b: Bot, t: T) => b.got.findLast((m) => m.t === t) as Extract<ServerMessage, { t: T }>;

test("chọn phe và ghi tên trận Nam - Bắc trên màn hình, người khác thấy ngay", async ({ page }) => {
  const other = await Bot.player();
  await expect.poll(() => last(other.bot, "san")).toBeTruthy();
  await open(page);
  await page.getByRole("button", { name: "Mùa giải" }).click();
  const panel = page.locator(".season");
  await expect(panel.getByText("Tuần 3, Chính Tà.")).toBeVisible();
  await panel.getByRole("tab", { name: "Chính Tà" }).click();
  await panel.getByRole("button", { name: "Theo Tà" }).click();
  await expect(panel.getByRole("region", { name: "Phe Tà" })).toContainText("phe bạn");
  await panel.getByRole("button", { name: "Đóng" }).click();

  await page.getByRole("button", { name: "Nam - Bắc" }).click();
  await page.getByRole("button", { name: /^Khinh công/ }).click();
  await page.getByRole("button", { name: /^(Đăng ký|Vào trận ngay)$/ }).click();
  // Đang đúng giờ có trận thì vào thẳng sân, còn không thì tên nằm trong danh sách chờ
  const waiting = page.getByRole("button", { name: "Rút tên" });
  await expect(waiting.or(page.locator(".aboard"))).toBeVisible();
  if (await waiting.isVisible()) {
    await waiting.click();
    await expect(page.getByRole("button", { name: "Đăng ký" })).toBeVisible();
  }

  const id = await page.evaluate(() => (window as any).game.me.id as number);
  other.bot.raw(JSON.stringify({ t: "xemMua", n: 900 }));
  await expect.poll(() => last(other.bot, "mua").mua.phe.ta.nguoi).toBeGreaterThanOrEqual(1);
  expect(id).not.toBe(other.hi.toi!.id);
});

test("tuần đầu khóa đúng việc; tắt máy bật lại vẫn đúng mùa, vẫn còn tên trong trận", async () => {
  test.setTimeout(75_000);
  const s = new TestServer(8840 + test.info().parallelIndex * 10, `mua-${test.info().parallelIndex}`, { NHIP_LUU: "1", MUA_TOC_DO: "1", BAO_HO_GIO: "0" });
  await s.start();
  try {
    const a = await Bot.player(s.port), b = await Bot.player(s.port);
    await expect.poll(() => last(a.bot, "mua")).toBeTruthy();
    const before = last(a.bot, "mua").mua;
    expect(before.pha).toMatchObject({ tuan: 1, co: { danhTongDan: false, vungTrong: false, chinhTa: false } });
    expect(await a.bot.ask({ t: "chonPhe", phe: "ta" })).toMatchObject({ t: "loi", ma: "chua_toi_tuan" });
    expect(await a.bot.ask({ t: "hanhQuan", doi: 0, dich: { muc: BASE_ID + b.hi.toi!.id } })).toMatchObject({ t: "loi", ma: "tuan_dau" });
    expect(await a.bot.ask({ t: "hanhQuan", doi: 0, dich: [128, 128] })).toMatchObject({ t: "loi", ma: "vung_dong" });
    expect(await a.bot.ask({ t: "namBac", viec: { loai: "vao", he: "am" } })).toMatchObject({ t: "xong" });
    await new Promise((r) => setTimeout(r, 2500));
    await s.kill();
    await s.start();
    const again = await Bot.open(s.port);
    await again.hello(a.ma, "phienthu2");
    await expect.poll(() => last(again, "san")).toBeTruthy();
    const { san } = last(again, "san");
    expect(san.dangKy || san.tran?.toi, "vẫn còn tên trong trận").toBeTruthy();
    expect(last(again, "mua").mua).toMatchObject({ so: before.so, batDau: before.batDau });
  } finally {
    await s.kill();
  }
});
