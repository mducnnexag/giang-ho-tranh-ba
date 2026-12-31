import { request as httpRequest } from "node:http";
import { expect, test } from "@playwright/test";
import { Bot, code, uniqueName } from "./bot";
import { PORT } from "./server";

test("máy chủ chào kèm giờ, và trả lời ping", async () => {
  const bot = await Bot.open();
  const hi = await bot.hello();
  expect(hi).toMatchObject({ t: "chao", toi: null });
  expect(Math.abs((hi as { gioMayChu: number }).gioMayChu - Date.now())).toBeLessThan(3000);
  bot.raw("ping");
  await bot.until((m) => (m.t as string) === "pong");
  bot.close();
});

test("từ chối tin rác, phiên bản lạ, và lệnh khi chưa vào", async () => {
  const bot = await Bot.open();
  bot.raw("xin chào");
  bot.raw('{"t":"xoa_het"}');
  await expect.poll(() => bot.got.filter((m) => m.t === "loi" && m.ma === "sai_dinh_dang").length).toBe(2);
  expect(await bot.ask({ t: "hello", phienBan: 999 })).toMatchObject({ ma: "sai_phien_ban" });
  expect(await bot.ask({ t: "hanhQuan", doi: 0, dich: [128, 128] })).toMatchObject({ ma: "chua_vao" });
  bot.close();
});

test("trang web khác không nối vào được", async () => {
  const status = (origin: string) => new Promise<number>((resolve, reject) => {
    const r = httpRequest(`http://localhost:${PORT}/ws`, { headers: { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==", Origin: origin } });
    r.on("upgrade", (res, socket) => { socket.destroy(); resolve(res.statusCode!); });
    r.on("response", (res) => { res.resume(); resolve(res.statusCode!); });
    r.on("error", reject);
    r.end();
  });
  expect(await status("https://trang-la.example")).toBe(403);
  expect(await status("null")).toBe(403);
  expect(await status(`http://localhost:${PORT}`)).toBe(101);
});

test("lập phái: sai mã mời, trùng tên, gửi lại, rồi vào lại bằng mã", async () => {
  const bot = await Bot.open(), ma = code(), ten = uniqueName();
  await bot.hello();
  expect(await bot.join(ma, ten, "con_lon", "sai")).toMatchObject({ ma: "sai_ma_moi" });
  const hi = await bot.join(ma, ten, "con_lon");
  expect(hi).toMatchObject({ t: "chao", toi: { name: ten, sect: "con_lon" } });
  expect(await bot.join(ma, "tên khác", "thieu_lam")).toMatchObject({ toi: (hi as { toi: object }).toi });
  expect(await bot.join(code(), ten.toUpperCase())).toMatchObject({ ma: "trung_ten" });
  const again = await Bot.open();
  expect(await again.hello(ma)).toMatchObject({ toi: { name: ten } });
  expect(await (await Bot.open()).hello(code())).toMatchObject({ t: "loi", ma: "sai_ma" });
});

test("không lộ mã hay bản băm của ai trong mọi tin gửi xuống", async () => {
  const a = await Bot.player(), b = await Bot.player();
  await a.bot.ask({ t: "hanhQuan", doi: 0, dich: [128, 128] });
  await expect.poll(() => b.bot.armies.has(a.hi.toi!.id * 8)).toBe(true);
  const all = JSON.stringify(b.bot.got);
  expect(all).not.toContain(a.ma);
  expect(all).not.toContain('"key"');
});

test("chỉ nhận dữ liệu trong vùng đang nhìn", async () => {
  const a = await Bot.player(), b = await Bot.player(), id = a.hi.toi!.id * 8;
  const [x] = a.hi.toi!.base, side = x < 128 ? [7, 0, 8, 1] : [0, 0, 1, 1];
  const from = b.bot.got.length;
  b.bot.raw(JSON.stringify({ t: "xem", n: 900, o: side }));
  await b.bot.until((m) => m.t === "khuVuc", from);
  await a.bot.ask({ t: "hanhQuan", doi: 0, dich: [128, 128] });
  await expect.poll(() => a.bot.armies.has(id)).toBe(true);
  await new Promise((r) => setTimeout(r, 1300));
  expect(b.bot.armies.has(id)).toBe(false);
});

test("người ra lệnh nhận đường đi của mình trước câu báo xong", async () => {
  const { bot, hi } = await Bot.player(), id = hi.toi!.id * 8;
  for (const dich of [[128, 128], [120, 130], [128, 128]]) {
    const old = bot.armies.get(id)?.t0;
    expect(await bot.ask({ t: "hanhQuan", doi: 0, dich })).toMatchObject({ t: "xong" });
    expect(bot.armies.get(id)?.t0).not.toBe(old);
  }
});

test("ra lệnh quá nhanh thì bị chặn, nghỉ một lát thì được", async () => {
  const { bot } = await Bot.player();
  const replies = await Promise.all(Array.from({ length: 40 }, () => bot.ask({ t: "rutQuan", doi: 0 })));
  const count = (ma: string) => replies.filter((m) => m.t === "loi" && m.ma === ma).length;
  expect(count("khong_co_quan")).toBeLessThanOrEqual(16);
  expect(count("qua_nhanh")).toBeGreaterThanOrEqual(24);
  await new Promise((r) => setTimeout(r, 1000));
  expect(await bot.ask({ t: "rutQuan", doi: 0 })).toMatchObject({ ma: "khong_co_quan" });
});
