import { expect, test } from "@playwright/test";
import { Bot } from "./bot";
import { TestServer } from "./server";

const closed = (b: Bot) => new Promise<number>((ok) => b.ws.addEventListener("close", (e) => ok(e.code)));
const count = (b: Bot, t: string, from = 0) => b.got.slice(from).filter((m) => m.t === t);

/** wrangler dev giữ nguyên địa chỉ gửi kèm nên giả làm máy ở mạng khác được. Trên Cloudflare thì địa chỉ do Cloudflare đặt. */
test("một mạng mở tối đa 40 kết nối, cả dải IPv6 tính là một; mạng khác và máy mình không bị ảnh hưởng", async () => {
  const from = (ip: string) => Bot.open(undefined, { "CF-Connecting-IP": ip }), ip = (i: number) => `2001:db8:77:1::${i.toString(16)}`;
  const house = await Promise.all(Array.from({ length: 40 }, (_, i) => from(ip(i + 1))));
  expect(await house[0]!.hello()).toMatchObject({ t: "chao" });
  await expect(from(ip(99))).rejects.toThrow("không nối được");
  const other = await from("2001:db8:77:2::1"), here = await Promise.all(Array.from({ length: 45 }, () => Bot.open()));
  expect(await other.hello()).toMatchObject({ t: "chao" });
  // Một người ra thì người khác cùng mạng vào được
  const gone = closed(house[3]!);
  house[3]!.close();
  expect(await gone).toBe(1000);
  let last: Bot | null = null;
  await expect.poll(async () => (last = await from(ip(99)).catch(() => null)) !== null).toBe(true);
  for (const b of [...house, ...here, other, last!]) b.close();
});

test("gửi dồn dập mãi thì bị ngắt, nối lại thì chơi tiếp được", async () => {
  const { bot, ma, hi } = await Bot.player(), code = closed(bot);
  for (let i = 0; i < 200; i++) bot.raw(JSON.stringify({ t: "rutQuan", n: 1000 + i, doi: 0 }));
  expect(await code).toBe(1008);
  expect(bot.got.filter((m) => m.t === "loi" && m.ma === "qua_nhanh").length).toBeLessThan(70);
  const again = await Bot.open();
  expect(await again.hello(ma)).toMatchObject({ t: "chao", toi: { id: hi.toi!.id } });
  again.close();
});

test("chỉ báo số người online khi con số đổi, người vừa vào có số đúng ngay trong lời chào", async () => {
  test.setTimeout(60_000);
  const s = new TestServer(8910, "online", { NHIP_LUU: "1", GIOI_HAN_IP: "99", BOT: "0" });
  await s.start();
  try {
    const { bot: an, hi } = await Bot.player(s.port);
    expect(hi.online).toBe(1);
    const start = an.got.length, online = () => count(an, "online", start).map((m) => (m as { online: number }).online);
    // Khách ghé xem rồi đi, chào đi chào lại: không ai bị làm phiền
    const guest = await Bot.open(s.port);
    for (let i = 0; i < 3; i++) expect(await guest.hello()).toMatchObject({ online: 1 });
    guest.close();
    const { bot: binh, ma, hi: hello } = await Bot.player(s.port);
    expect(hello.online).toBe(2);
    await expect.poll(online).toEqual([2]);
    // Bình mở thêm cửa sổ rồi đóng lại: vẫn hai người
    const second = await Bot.open(s.port);
    expect(await second.hello(ma)).toMatchObject({ online: 2 });
    second.close();
    binh.close();
    await expect.poll(online).toEqual([2, 1]);
    an.close();
  } finally {
    await s.kill();
  }
});
