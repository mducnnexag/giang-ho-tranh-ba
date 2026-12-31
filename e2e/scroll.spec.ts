import { createHash } from "node:crypto";
import type { Army, Point } from "@giang-ho/core";
import { PROTOCOL_VERSION, type ServerMessage } from "@giang-ho/protocol";
import { expect, test } from "@playwright/test";
import { Bot } from "./bot";
import { visit } from "./helpers";
import { TestServer } from "./server";

type Book = ServerMessage & { t: "biKip" };
const KEY = "khoa-kiem-thu-bi-kip";

/** Từ tổng đàn tới trung tâm mất hơn 3 phút. Sửa bản sao lưu để quân đã đi gần tới nơi, rồi nạp lại qua trang quản trị. */
async function almostThere(port: number, army: number, at: Point): Promise<void> {
  const url = `http://localhost:${port}/quan-tri`, headers = { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
  const saved = (await (await fetch(`${url}/sao-luu`, { headers })).json()) as { kiemTra: string; dong: { id: number; data: string }[] };
  for (const row of saved.dong) {
    const v = JSON.parse(row.data) as { quan?: Army[] }, a = v.quan?.find((q) => q.id === army);
    if (!a) continue;
    a.path = [[at[0] + 1, at[1]], at];
    a.t0 = Date.now();
    row.data = JSON.stringify(v);
  }
  saved.kiemTra = createHash("sha256").update(JSON.stringify(saved.dong)).digest("hex");
  expect(await (await fetch(`${url}/nap`, { method: "POST", headers, body: JSON.stringify({ xacNhan: "GHI ĐÈ", saoLuu: saved }) })).json()).toMatchObject({ xong: true });
}

/** Máy chủ riêng, mở sách ngay và có mười môn phái máy, nên không đụng tới các bài kiểm thử khác. */
test("bí kíp: hiện ra, đứng yên thì nhặt được, và cả thế giới thấy người mang", async ({ page }) => {
  test.setTimeout(170_000);
  const s = new TestServer(8900, "bi-kip", { NHIP_LUU: "1", BAO_HO_GIO: "0", GIOI_HAN_IP: "99", BI_KIP_NGAY: "1", KHOA_QUAN_TRI: KEY });
  await s.start();
  try {
    const { bot: first, hi, ma } = await Bot.player(s.port, "con_lon"), army = hi.toi!.id * 8;
    expect(hi.gioChien).toEqual([0, 24]);
    const seen = (await first.until((m) => m.t === "biKip" && m.sach.phase === "dat", 0, 15_000)) as Book, at = seen.sach.place!;
    // Khóa của môn phái máy không dùng để đăng nhập được
    const thief = await Bot.open(s.port);
    thief.raw(JSON.stringify({ t: "hello", n: 1, phienBan: PROTOCOL_VERSION, ma: "bot:1" }));
    expect(await thief.until((m) => m.t === "loi" || m.t === "chao")).toMatchObject({ t: "loi", ma: "sai_dinh_dang" });

    // Người khác mở trang thật: mở được bảng bí kíp và thấy dấu trên bản đồ
    await visit(page, s.port);
    await page.getByLabel("Tên chưởng môn").fill("Khách Xem Sách");
    await page.getByRole("button", { name: "Lập phái", exact: true }).click();
    await page.getByRole("button", { name: "Tôi đã ghi ra giấy" }).click();
    await page.getByRole("button", { name: "Vào giang hồ" }).click();
    await page.getByRole("button", { name: /^Bí kíp, / }).click();
    await expect(page.locator(".scroll-head")).toContainText("Bí kíp");
    await page.getByRole("button", { name: "Xem trên bản đồ" }).click();
    await expect(page.locator(".label.scroll.on")).toContainText("Bí kíp");

    expect(await first.ask({ t: "hanhQuan", doi: 0, dich: at })).toMatchObject({ t: "xong" });
    await almostThere(s.port, army, at);
    const a = await Bot.open(s.port);
    await a.hello(ma);
    await a.until((m) => m.t === "biKip" && m.sach.grab?.owner === hi.toi!.id, 0, 15_000);
    const got = (await a.until((m) => m.t === "biKip" && m.moi.some((e) => e.type === "nhat"), 0, 75_000)) as Book;
    expect(got).toMatchObject({ sach: { phase: "mang", army, owner: hi.toi!.id }, ten: { [hi.toi!.id]: hi.toi!.name } });
    await page.getByRole("button", { name: /^Bí kíp, / }).click();
    await expect(page.locator(".scroll-status")).toContainText(`${hi.toi!.name} đang mang bí kíp`);
    await page.getByRole("button", { name: "Đóng" }).click();
    await expect(page.locator(".label.scroll")).toContainText(`${hi.toi!.name} mang bí kíp`);
    // Người xem ở xa vẫn nhận được đạo quân đang mang sách
    await expect.poll(() => page.evaluate((id) => (window as any).game.armies.get(id)?.owner, army)).toBe(hi.toi!.id);

    // Mất điện ngay sau khi sách đổi chủ: bật lại vẫn đúng người đó cầm
    await s.kill();
    await s.start();
    const back = await Bot.open(s.port);
    await back.hello(ma);
    expect(((await back.until((m) => m.t === "biKip")) as Book).sach).toMatchObject({ phase: "mang", owner: hi.toi!.id });
  } finally {
    await s.kill();
  }
});
