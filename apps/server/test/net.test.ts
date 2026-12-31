import { describe, expect, it } from "vitest";
import { IDLE_MS, MAX_PER_NET, MAX_SOCKETS, findSeat, isLocal, netOf, type Seat } from "../src/guard";

describe("đếm theo mạng", () => {
  it("IPv4 giữ nguyên, kể cả khi viết kiểu IPv6", () => {
    expect(netOf("203.0.113.7")).toBe("203.0.113.7");
    expect(netOf("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });
  it("IPv6 cùng dải /64 là một mạng, khác dải là mạng khác", () => {
    const a = netOf("2001:db8:1:2:3:4:5:6");
    expect(netOf("2001:db8:1:2::9")).toBe(a);
    expect(netOf("2001:0DB8:0001:0002:ffff::1")).toBe(a);
    expect(netOf("2001:db8:1:3::9")).not.toBe(a);
  });
  it("không có địa chỉ cũng không hỏng", () => {
    expect(netOf("")).toBe("");
    expect(netOf("::1")).toBe("0:0:0:0::/64");
  });
  it("chỉ chính máy đang chạy mới được miễn, máy khác trong nhà thì không", () => {
    expect(["", "127.0.0.1", "::1", "::ffff:127.0.0.1"].every(isLocal)).toBe(true);
    expect(["192.168.1.5", "::2", "2001:db8::1", "127.0.0.10"].some(isLocal)).toBe(false);
  });
});

describe("xếp chỗ cho kết nối mới", () => {
  const NOW = 10 * IDLE_MS;
  const seats = (n: number, ip: string | ((i: number) => string), more: Partial<Seat> = {}): Seat[] => Array.from({ length: n }, (_, i) => ({ ip: typeof ip === "string" ? ip : ip(i), luc: NOW, ...more }));

  it("một mạng mở tối đa 40 kết nối, mạng khác không bị ảnh hưởng, máy mình thì không đếm", () => {
    expect(findSeat(seats(MAX_PER_NET - 1, "a"), "a", false, NOW)).toEqual({ nhuong: null });
    expect(findSeat(seats(MAX_PER_NET, "a"), "a", false, NOW)).toEqual({ tuChoi: 429 });
    expect(findSeat(seats(MAX_PER_NET, "a"), "b", false, NOW)).toEqual({ nhuong: null });
    expect(findSeat(seats(MAX_PER_NET * 5, "a"), "a", true, NOW)).toEqual({ nhuong: null });
  });
  it("còn chỗ thì không đuổi ai, dù có người treo cả ngày", () => {
    expect(findSeat(seats(10, "a", { luc: 0 }), "a", false, NOW)).toEqual({ nhuong: null });
  });
  it("hết chỗ thì người chưa vào mà treo lâu nhất nhường, người đang chơi không bao giờ bị đuổi", () => {
    const net = seats(MAX_PER_NET, "a", { id: 1, luc: 0 }), old = NOW - IDLE_MS;
    expect(findSeat(net, "a", false, NOW)).toEqual({ tuChoi: 429 });
    net[5] = { ip: "a", luc: old };
    net[9] = { ip: "a", luc: old - 1 };
    expect(findSeat(net, "a", false, NOW)).toEqual({ nhuong: 9 });
    net[9] = { ip: "a", luc: old + 1 };
    net[5] = { ip: "a", luc: old + 1 };
    expect(findSeat(net, "a", false, NOW)).toEqual({ tuChoi: 429 });
  });
  it("mạng đã đủ 40 thì chỉ được đuổi người của chính mạng đó", () => {
    expect(findSeat([...seats(3, "b", { luc: 0 }), ...seats(MAX_PER_NET, "a", { id: 1 })], "a", false, NOW)).toEqual({ tuChoi: 429 });
  });
  it("cả máy chủ đầy thì báo đầy, có người treo lâu thì họ nhường chỗ cho người mới", () => {
    const all = seats(MAX_SOCKETS, (i) => `m${i}`, { id: 1 });
    expect(findSeat(all, "moi", false, NOW)).toEqual({ tuChoi: 503 });
    all[77] = { ip: "m77", luc: 0 };
    expect(findSeat(all, "moi", false, NOW)).toEqual({ nhuong: 77 });
  });
});
