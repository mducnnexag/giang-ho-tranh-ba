import { DUEL } from "@giang-ho/core";
import type { ServerMessage } from "@giang-ho/protocol";
import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test("mở Võ học từ tổng đàn, dồn điểm kinh mạch, tải lại vẫn còn", async ({ page }) => {
  await open(page);
  const show = async () => {
    await page.getByRole("button", { name: "Tổng đàn", exact: true }).click();
    await page.locator(".sect-panel").getByRole("button", { name: "Võ học", exact: true }).click();
  };
  await show();
  await expect(page.getByText("Chưa có hiệp khách nào")).toBeVisible();
  await page.getByRole("button", { name: "Kinh mạch" }).click();
  await expect(page.locator(".diem")).toContainText("2 điểm chưa dùng");
  await page.locator(".mot.cong .huyet").first().click();
  await page.getByRole("button", { name: "Dồn 1 điểm" }).click();
  await expect(page.locator(".diem")).toContainText("1 điểm chưa dùng");
  await page.locator(".vo .close").click();
  await expect(page.locator(".sect-panel")).toBeVisible();

  await page.waitForTimeout(2500); // qua nhịp ghi
  await page.reload();
  await page.waitForSelector("body[data-ready]", { timeout: 60_000 });
  await expect(page.locator(".zoom")).toBeVisible();
  await show();
  await page.getByRole("button", { name: "Kinh mạch" }).click();
  await expect(page.locator(".diem")).toContainText("1 điểm chưa dùng");
});

/** Người mới được bảo hộ nên chưa đánh nhau được. Phần luật đã có kiểm thử riêng, ở đây máy chủ giả gửi lời mời. */
test("có lời mời thì hộp luận võ tự bật, chốt thế thì gửi lệnh, có kết quả thì hiện từng hiệp", async ({ page }) => {
  let push: (m: ServerMessage) => void = () => {};
  const picked: unknown[] = [];
  const view = (the: ["nhu", "nhu", "xao"] | null, xong: number | null, han: number): ServerMessage => ({
    t: "luanVo",
    luan: [{ doi: 0, ten: "Lục Bình", view: {
      thach: 8, han, xong,
      ben: [{ id: 8, daChon: !!the, the, may: false }, { id: 16, daChon: !!xong, the: xong ? ["cuong", "xao", "xao"] : null, may: false }],
      ket: xong ? { hiep: [1, -1, 0], diem: [1, 1], thang: null } : null,
    } }],
  });
  let han = 0;
  await page.routeWebSocket("**/ws", (ws) => {
    const server = ws.connectToServer();
    push = (m) => ws.send(JSON.stringify(m));
    ws.onMessage((text) => {
      if (!String(text).includes('"chonThe"')) return server.send(text);
      const m = JSON.parse(String(text));
      picked.push(m);
      push({ t: "xong", n: m.n });
      push(view(m.the, null, han));
    });
    server.onMessage((m) => ws.send(m));
  });
  await open(page);
  han = Date.now() + DUEL.pickMs;
  push(view(null, null, han));
  const box = page.locator(".luan");
  await expect(box).toContainText("Quân bạn yếu hơn nên được thách đấu");
  for (const the of ["Nhu", "Nhu", "Xảo"]) await box.locator(".ba").getByRole("button", { name: new RegExp(`^${the}`) }).click();
  await box.getByRole("button", { name: "Chốt ba thế" }).click();
  await expect(box).toContainText("Đang chờ Lục Bình chọn");
  expect(picked).toMatchObject([{ t: "chonThe", doi: 0, the: ["nhu", "nhu", "xao"] }]);
  push(view(["nhu", "nhu", "xao"], Date.now(), han));
  await expect(box.locator(".tran li")).toHaveText([/Nhu.*Thắng.*Cương/, /Nhu.*Thua.*Xảo/, /Xảo.*Hòa.*Xảo/]);
  // Trận tàn thì máy chủ gửi danh sách rỗng, nhưng kết quả vẫn để yên tới khi đóng
  push({ t: "luanVo", luan: [] });
  await expect(box).toContainText("Hòa 1-1");
  await box.getByRole("button", { name: "Xem trận đánh" }).click();
  await expect(box).toHaveCount(0);

  // Lời mời hết hạn mà không chọn thì tự tắt
  push(view(null, null, han + 1));
  await expect(box).toBeVisible();
  push({ t: "luanVo", luan: [] });
  await expect(box).toHaveCount(0);
});
