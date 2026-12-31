import { arrivalTime } from "@giang-ho/core";
import { expect, test } from "@playwright/test";
import { Bot, code } from "./bot";
import { TestServer } from "./server";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Mỗi tiến trình kiểm thử dùng một cổng và một kho dữ liệu riêng */
const server = (port: number, store: string, vars: Record<string, string>) => new TestServer(port + test.info().parallelIndex * 10, `${store}-${test.info().parallelIndex}`, { BOT: "0", ...vars });

/**
 * Điều quân tới một chỗ mất khoảng minMs tới maxMs mới tới. Thử nhiều hướng,
 * vì điểm ở gần mà bên kia núi thì phải đi vòng rất xa.
 */
async function marchFor(p: Awaited<ReturnType<typeof Bot.player>>, minMs: number, maxMs: number): Promise<void> {
  const [x, z] = p.hi.toi!.base, d = (minMs + maxMs) / 4000;
  for (let a = 0; a < 12; a++) {
    await wait(220); // không vượt giới hạn 5 lệnh mỗi giây
    await p.bot.ask({ t: "hanhQuan", doi: 0, dich: [x + Math.cos(a * 0.55) * d, z + Math.sin(a * 0.55) * d] });
    const m = p.bot.armies.get(p.hi.toi!.id * 8);
    const left = m ? arrivalTime(m) - Date.now() : 0;
    if (left > minMs && left < maxMs) return;
  }
  throw new Error("không có chỗ đi");
}

test("máy chủ ngủ rồi thức: người đang nối vẫn được báo, quân vẫn đúng chỗ", async () => {
  test.setTimeout(75_000);
  const s = server(8801, "ngu", { NHIP_LUU: "1" });
  await s.start();
  try {
    const a = await Bot.player(s.port), id = a.hi.toi!.id * 8;
    await marchFor(a, 20_000, 32_000); // đủ lâu để máy chủ ngủ giữa đường
    const sent = a.bot.armies.get(id)!;
    // Báo thức phải tự đánh thức máy chủ khi quân tới nơi, dù không ai gửi gì
    await expect.poll(() => a.bot.armies.get(id)?.state, { timeout: 40_000, intervals: [100] }).toBe("dung");
    const heard = Date.now();
    const there = a.bot.armies.get(id)!;
    expect(there.path).toEqual([sent.path.at(-1)]);
    const again = await Bot.open(s.port);
    const hi = await again.hello(a.ma);
    expect((hi as { thucTu: number }).thucTu, "máy chủ phải thực sự đã ngủ").toBeGreaterThan(sent.t0 + 5000);
    expect(there.t0).toBe(arrivalTime(sent));
    console.log(`báo thức trễ ${heard - there.t0} ms`);
    expect(heard - there.t0, "tới nơi thì phải được báo ngay").toBeLessThan(3000);
  } finally {
    await s.kill();
  }
});

test("mất điện đột ngột: bật lại thì không mất gì, quân vẫn đang đi đúng đường", async () => {
  const s = server(8802, "mat-dien", { NHIP_LUU: "1", GIOI_HAN_IP: "3" });
  await s.start();
  try {
    const a = await Bot.player(s.port), b = await Bot.player(s.port, "con_lon");
    await a.bot.ask({ t: "hanhQuan", doi: 0, dich: [128, 128] });
    await b.bot.ask({ t: "hanhQuan", doi: 0, dich: [128, 128] });
    await expect.poll(() => a.bot.armies.size).toBe(2);
    const before = [...a.bot.armies.values()];

    // Đếm người online: hai người, rồi một người thoát
    await expect.poll(() => a.bot.got.findLast((m) => m.t === "online")).toMatchObject({ online: 2 });
    b.bot.close();
    await expect.poll(() => a.bot.got.findLast((m) => m.t === "online")).toMatchObject({ online: 1 });

    await wait(1500); // qua nhịp ghi
    await s.kill();
    await s.start();
    const back = await Bot.open(s.port);
    expect(await back.hello(a.ma)).toMatchObject({ t: "chao", toi: { id: a.hi.toi!.id, name: a.hi.toi!.name, base: a.hi.toi!.base, eco: { quan: { quyen: [0, 0, 0] } } } });
    back.raw(JSON.stringify({ t: "xem", n: 50, o: [0, 0, 8, 8] }));
    await expect.poll(() => [...back.armies.values()]).toEqual(before);

    // Giới hạn tài khoản mỗi IP cũng phải sống sót qua lần khởi động lại
    const c = await Bot.open(s.port);
    await c.hello();
    expect(await c.join(code())).toMatchObject({ t: "chao" });
    expect(await c.join(code())).toMatchObject({ ma: "qua_nhieu_tai_khoan" });
  } finally {
    await s.kill();
  }
});
