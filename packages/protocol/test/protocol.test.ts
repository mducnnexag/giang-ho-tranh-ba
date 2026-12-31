import { Realm, type Player } from "@giang-ho/core";
import { describe, expect, it } from "vitest";
import { MAX_MESSAGE_CHARS, PROTOCOL_VERSION, difference, normalizeCode, parseClientMessage, snapshot } from "../src";

const MA = "0123456789ABCDEFGHJKMNPQRS";

it.each([
  { t: "hello", n: 1, phienBan: PROTOCOL_VERSION },
  { t: "hello", n: 1, phienBan: PROTOCOL_VERSION, phien: "abcd1234", ma: MA },
  { t: "lapPhai", n: 2, ten: "Trương Tam", phai: "con_lon", maMoi: "abc", ma: MA },
  { t: "xem", n: 3, o: [0, 0, 8, 8] },
  { t: "hanhQuan", n: 4, doi: 0, dich: [12.5, 200] },
  { t: "rutQuan", n: 5, doi: 0 },
])("nhận lệnh đúng: $t", (m) => expect(parseClientMessage(JSON.stringify(m))).toEqual(m));

it.each([
  ["không phải JSON", "xin chào"],
  ["lệnh lạ", '{"t":"hack","n":1}'],
  ["thiếu số thứ tự", '{"t":"hello","phienBan":1}'],
  ["số thứ tự âm", '{"t":"hello","n":-1,"phienBan":1}'],
  ["dữ liệu nhị phân", new ArrayBuffer(4)],
  ["quá dài", `{"t":"hello","n":1,"phienBan":1,"x":"${"a".repeat(MAX_MESSAGE_CHARS)}"}`],
  ["tọa độ ngoài bản đồ", '{"t":"hanhQuan","n":1,"doi":0,"dich":[1e9,4]}'],
  ["tọa độ không phải số", '{"t":"hanhQuan","n":1,"doi":0,"dich":[null,4]}'],
  ["đạo quân chưa mở", '{"t":"hanhQuan","n":1,"doi":3,"dich":[4,4]}'],
  ["phái không có", `{"t":"lapPhai","n":1,"ten":"An","phai":"minh_giao","maMoi":"","ma":"${MA}"}`],
  ["mã quá ngắn", '{"t":"lapPhai","n":1,"ten":"An","phai":"con_lon","maMoi":"","ma":"123"}'],
])("từ chối: %s", (_, data) => expect(parseClientMessage(data)).toBeNull());

it("mã gõ tay có gạch, chữ thường, nhầm O với 0 vẫn nhận", () => {
  expect(normalizeCode(" o1l3-4567-89ab-cdef-ghjk-mnpq-rs ")).toBe("0113456789ABCDEFGHJKMNPQRS");
  expect(normalizeCode("ABC")).toBeNull();
});

describe("chỉ gửi thứ người chơi được thấy", () => {
  const r = new Realm();
  const a = r.join("An", "con_lon", "bí-mật-a", 0, 1) as Player, b = r.join("Bình", "duong_mon", "bí-mật-b", 0, 2) as Player;
  r.march(b.id, 0, [128, 128], 0);

  it("không bao giờ lộ khóa tài khoản", () => {
    expect(JSON.stringify([snapshot(r, a.id, [0, 0, 8, 8]), difference(r, a.id, [0, 0, 8, 8], r.armies.keys(), r.players.keys())])).not.toContain("bí-mật");
  });
  it("ngoài vùng nhìn thì không có, của mình thì luôn có", () => {
    expect(snapshot(r, a.id, null)).toMatchObject({ nha: [{ id: a.id }], quan: [] });
    expect(snapshot(r, b.id, null)).toMatchObject({ nha: [{ id: b.id }], quan: [{ owner: b.id }] });
    expect(snapshot(r, a.id, [0, 0, 8, 8])).toMatchObject({ nha: [{}, {}], quan: [{ owner: b.id, name: "Bình" }] });
  });
  it("quân rời vùng nhìn hay đã về nhà thì báo xóa", () => {
    const id = [...r.armies.keys()][0]!;
    expect(difference(r, a.id, [0, 0, 1, 1], [id, 999], [])).toEqual({ t: "thayDoi", xoa: [id, 999] });
    expect(difference(r, a.id, null, [], [b.id])).toBeNull();
  });
});
