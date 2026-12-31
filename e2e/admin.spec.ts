import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { Bot } from "./bot";
import { TestServer } from "./server";

const KEY = "khoa-kiem-thu-quan-tri";
const server = (port: number, store: string) => new TestServer(port + test.info().parallelIndex * 10, `${store}-${test.info().parallelIndex}`, { NHIP_LUU: "1", BOT: "0", GIOI_HAN_IP: "99", KHOA_QUAN_TRI: KEY });

async function enter(page: Page, port: number): Promise<void> {
  await page.goto(`http://localhost:${port}/quan-tri`);
  await page.getByLabel("Khóa quản trị").fill(KEY);
  await page.getByRole("button", { name: "Vào", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Số liệu" })).toBeVisible();
}

/** Bấm đúng các nút người mở máy chủ sẽ bấm, trên máy chủ thật: thông báo, khóa người, sao lưu, rồi cứu thế giới sang máy trắng. */
test("trang quản trị: gửi thông báo, khóa người chơi, sao lưu rồi dựng lại thế giới trên máy chủ trắng", async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => void d.accept());
  const old = server(8940, "quan-tri"), blank = server(8945, "quan-tri-trang");
  await old.start();
  try {
    const a = await Bot.player(old.port), b = await Bot.player(old.port, "con_lon"), id = a.hi.toi!.id;
    await enter(page, old.port);
    await expect(page.locator("#nguoi")).toHaveText("2");
    await expect(page.locator("#online")).toHaveText("2");

    await page.getByLabel("Nội dung").fill("Tối nay 8 giờ mở cửa ải nhé");
    await page.getByRole("button", { name: "Gửi thông báo" }).click();
    await expect(page.locator("#tin")).toHaveText("Đã gửi thông báo.");
    const heard = await b.bot.until((m) => JSON.stringify(m).includes("Tối nay 8 giờ mở cửa ải nhé"));
    expect(heard).toBeTruthy();

    // Khóa thì bị mời ra và không vào lại được, mở khóa thì vào được
    await page.getByRole("button", { name: `Khóa ${b.hi.toi!.name}` }).click();
    await expect(page.locator("#tin")).toHaveText(`Đã khóa ${b.hi.toi!.name}.`);
    const locked = await Bot.open(old.port);
    expect(await locked.hello(b.ma)).toMatchObject({ t: "loi" });
    await page.getByRole("button", { name: `Mở khóa ${b.hi.toi!.name}` }).click();
    await expect(page.locator("#tin")).toHaveText(`Đã mở khóa ${b.hi.toi!.name}.`);
    const back = await Bot.open(old.port);
    expect(await back.hello(b.ma)).toMatchObject({ t: "chao", toi: { id: b.hi.toi!.id } });

    // Quân đang đi thì tải bản sao lưu về
    await a.bot.ask({ t: "hanhQuan", doi: 0, dich: [128, 128] });
    await expect.poll(() => a.bot.armies.get(id * 8)?.state).toBe("di");
    const sent = a.bot.armies.get(id * 8)!;
    const wait = page.waitForEvent("download");
    await page.getByRole("button", { name: "Tải toàn bộ dữ liệu" }).click();
    const file = await wait, path = await file.path();
    expect(file.suggestedFilename()).toMatch(/^giang-ho-sao-luu-\d{4}-\d\d-\d\d.*\.json$/);
    // Tệp không được chứa mã khôi phục, chỉ có bản băm
    expect(readFileSync(path, "utf8")).not.toContain(a.ma);

    // Mất hẳn máy cũ. Máy mới trắng trơn, nạp tệp là chơi tiếp được
    await old.kill();
    await blank.start();
    await enter(page, blank.port);
    await expect(page.locator("#nguoi")).toHaveText("0");
    await page.getByLabel("Tệp sao lưu").setInputFiles(path);
    await expect(page.locator("#tom")).toContainText("Bản sao lưu lúc");
    const go = page.getByRole("button", { name: "Ghi đè thế giới" });
    await expect(go).toBeDisabled();
    await page.getByLabel(/để xác nhận/).fill("GHI ĐÈ");
    await go.click();
    await expect(page.locator("#tin")).toContainText("Đã nạp xong");
    await expect(page.locator("#nguoi")).toHaveText("2");
    const again = await Bot.open(blank.port);
    expect(await again.hello(a.ma)).toMatchObject({ t: "chao", toi: { id, name: a.hi.toi!.name, base: a.hi.toi!.base } });
    again.raw(JSON.stringify({ t: "xem", n: 50, o: [0, 0, 8, 8] }));
    await expect.poll(() => again.armies.get(id * 8)).toEqual(sent);
    expect(errors).toEqual([]);
  } finally {
    await old.kill();
    await blank.kill();
  }
});
