import { MAP, Realm, SCROLL, armyInArea, type Player, type Point } from "@giang-ho/core";
import { describe, expect, it } from "vitest";
import { MAX_MESSAGE_CHARS, PROTOCOL_VERSION, applyOrder, normalizeCode, parseClientMessage, roughly, scrollMessage, snapshot, updates } from "../src";

const MA = "0123456789ABCDEFGHJKMNPQRS";

it.each([
  { t: "hello", n: 1, phienBan: PROTOCOL_VERSION },
  { t: "hello", n: 1, phienBan: PROTOCOL_VERSION, phien: "abcd1234", ma: MA },
  { t: "lapPhai", n: 2, ten: "Trương Tam", phai: "con_lon", maMoi: "abc", ma: MA },
  { t: "xem", n: 3, o: [0, 0, 8, 8] },
  { t: "hanhQuan", n: 4, doi: 0, dich: [12.5, 200] },
  { t: "hanhQuan", n: 4, doi: 2, dich: { muc: 20_003 }, quan: { he: "am", quan: [100, 0, 5], tuong: ["bach_lo", null] } },
  { t: "rutQuan", n: 5, doi: 0 },
  { t: "datBay", n: 6, dich: [1, 2] },
  { t: "doTham", n: 7, dich: { muc: 10_001 } },
  { t: "xay", n: 8, ct: "tong_dan" },
  { t: "luyen", n: 9, he: "quyen", bac: 0, so: 50 },
  { t: "chieuMo", n: 10, id: "to_diep" },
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
  ["đạo quân chưa mở", '{"t":"hanhQuan","n":1,"doi":8,"dich":[4,4]}'],
  ["số quân âm", '{"t":"hanhQuan","n":1,"doi":0,"dich":[4,4],"quan":{"he":"am","quan":[-5,0,0],"tuong":[null,null]}}'],
  ["số quân lẻ", '{"t":"luyen","n":1,"he":"am","bac":0,"so":1.5}'],
  ["công trình lạ", '{"t":"xay","n":1,"ct":"__proto__"}'],
  ["hiệp khách lạ", '{"t":"chieuMo","n":1,"id":"constructor"}'],
  ["phái không có", `{"t":"lapPhai","n":1,"ten":"An","phai":"minh_giao","maMoi":"","ma":"${MA}"}`],
  ["mã quá ngắn", '{"t":"lapPhai","n":1,"ten":"An","phai":"con_lon","maMoi":"","ma":"123"}'],
])("từ chối: %s", (_, data) => expect(parseClientMessage(data)).toBeNull());

it("mã gõ tay có gạch, chữ thường, nhầm O với 0 vẫn nhận", () => {
  expect(normalizeCode(" o1l3-4567-89ab-cdef-ghjk-mnpq-rs ")).toBe("0113456789ABCDEFGHJKMNPQRS");
  expect(normalizeCode("ABC")).toBeNull();
});

describe("chỉ gửi thứ người chơi được thấy", () => {
  const world = () => {
    const r = new Realm();
    r.start(0, 1);
    const a = r.join("An", "con_lon", "bí-mật-a", 0, 1) as Player, b = r.join("Bình", "duong_mon", "bí-mật-b", 0, 2) as Player;
    a.moi = b.moi = 0;
    return { r, a, b };
  };
  const WHOLE = [0, 0, 8, 8] as [number, number, number, number];

  it("không bao giờ lộ khóa tài khoản, và không ai thấy kinh tế của người khác", () => {
    const { r, a, b } = world();
    r.march(b.id, 0, [128, 128], 0);
    const all = JSON.stringify([snapshot(r, a.id, WHOLE), updates(r, a.id, WHOLE)]);
    expect(all).not.toContain("bí-mật");
    for (const m of updates(r, a.id, WHOLE)) if (m.t === "toi") expect(m.toi.id).toBe(a.id);
    expect(JSON.stringify(snapshot(r, a.id, WHOLE))).not.toContain('"kho"');
  });

  it("ngoài vùng nhìn thì không có, của mình thì luôn có", () => {
    const { r, a, b } = world();
    r.march(b.id, 0, [128, 128], 0);
    expect(snapshot(r, a.id, null)).toMatchObject({ nha: [{ id: a.id }], quan: [], trai: [] });
    expect(snapshot(r, b.id, null)).toMatchObject({ nha: [{ id: b.id }], quan: [{ owner: b.id }] });
    expect(snapshot(r, a.id, WHOLE)).toMatchObject({ nha: [{}, {}], quan: [{ owner: b.id, name: "Bình" }] });
  });

  it("quân người khác chỉ thấy khoảng, quân mình thấy đúng số", () => {
    const { r, a, b } = world();
    r.march(b.id, 0, [128, 128], 0);
    const seen = (id: number) => { const m = snapshot(r, id, WHOLE); return m.t === "khuVuc" ? m.quan[0]! : null; };
    expect(seen(b.id)).toMatchObject({ quan: [600, 0, 0] });
    expect(seen(a.id)).toMatchObject({ khoang: [500, 1000] });
    expect(seen(a.id)).not.toHaveProperty("quan");
    expect([roughly(0), roughly(99), roughly(100), roughly(60_000)]).toEqual([[0, 100], [0, 100], [100, 250], [50_000, 100_000]]);
  });

  it("đặt bẫy thì đối thủ không nhận được bất kỳ dấu hiệu nào", () => {
    const { r, a, b } = world();
    r.news.clear();
    const quiet = JSON.stringify(snapshot(r, a.id, WHOLE));
    expect(applyOrder(r, b.id, { t: "datBay", n: 1, dich: [b.base[0] + 3, b.base[1]] }, 1000)).toBeNull();
    expect(updates(r, a.id, WHOLE)).toEqual([]);
    expect(JSON.stringify(snapshot(r, a.id, WHOLE))).toBe(quiet);
    expect(updates(r, b.id, WHOLE)).toMatchObject([{ t: "thayDoi", bay: [{ cuaToi: true }] }]);
  });

  it("quân kéo tới đánh mình thì thấy được dù không nhìn vùng đó", () => {
    const { r, a, b } = world();
    r.march(b.id, 0, [128, 128], 0);
    expect(r.march(a.id, 0, { muc: b.id * 8 }, 0)).toBeNull();
    const m = snapshot(r, b.id, null);
    expect(m.t === "khuVuc" && m.quan.find((x) => x.owner === a.id)).toMatchObject({ muc: b.id * 8 });
  });

  it("quân rời vùng nhìn hay đã về nhà thì báo xóa", () => {
    const { r, a, b } = world();
    const far: Point = [MAP.size - b.base[0], MAP.size - b.base[1]];
    r.news.clear();
    r.march(b.id, 0, [b.base[0] + 5, b.base[1]], 0);
    const id = b.id * 8, corner: [number, number, number, number] = [Math.floor(far[0] / 32), Math.floor(far[1] / 32), Math.floor(far[0] / 32) + 1, Math.floor(far[1] / 32) + 1];
    expect(armyInArea(r.armies.get(id)!, corner)).toBe(false);
    expect(updates(r, a.id, corner)).toMatchObject([{ t: "thayDoi", xoa: [id] }]);
  });

  it("đang đánh nhau thì người xem thấy phần quân còn lại và nội lực", () => {
    const { r, a, b } = world();
    r.march(b.id, 0, [b.base[0] + 5, b.base[1]], 0);
    r.march(a.id, 0, { muc: b.id * 8 }, 0);
    for (let t = 0; t < 1e6 && !r.fighting; t += 1000) r.advance(t);
    r.advance(r.nextEvent()!);
    const m = snapshot(r, a.id, null);
    expect(m.t === "khuVuc" && m.tran.map((x) => x[0]).sort((x, y) => x - y)).toEqual([a.id * 8, b.id * 8]);
    expect(m.t === "khuVuc" && m.tran.every((x) => x[2] < 1 && x[3] > 0)).toBe(true);
  });

  it("bí kíp: ai cũng biết sách ở đâu, thấy đạo quân đang mang dù không nhìn vùng đó, và biết tên người mang", () => {
    const { r, a, b } = world(), t = r.scroll.when, id = b.id * 8, tinhLai = () => (r as unknown as { schedule(x: unknown): void }).schedule(army);
    r.march(b.id, 0, r.scroll.place, t - 10 * 60_000);
    const army = r.armies.get(id)!;
    army.path = [r.scroll.place]; army.t0 = t - 1000; army.state = "dung";
    tinhLai();
    r.news.clear();
    r.advance(t);
    // Vừa hiện ra: cả thế giới được báo, còn đạo quân của Bình thì An chưa thấy
    expect(updates(r, a.id, null)).toMatchObject([{ t: "biKip", sach: { phase: "dat", place: r.scroll.place, grab: { owner: b.id } }, ten: { [b.id]: "Bình" }, toi: -a.id, nha: null, moi: [{ type: "hien" }] }]);
    expect(snapshot(r, a.id, null)).toMatchObject({ quan: [] });
    r.news.clear();
    r.advance(t + SCROLL.grabMs);
    expect(updates(r, a.id, null)).toMatchObject([
      { t: "thayDoi", quan: [{ id, name: "Bình", khoang: [500, 1000] }] },
      { t: "biKip", sach: { phase: "mang", army: id, owner: b.id, place: null }, ten: { [b.id]: "Bình" }, moi: [{ type: "nhat" }] },
    ]);
    expect(snapshot(r, a.id, null)).toMatchObject({ quan: [{ id }] });
    // Về tới nhà: đạo quân biến mất khỏi máy người khác, thay bằng chỗ tổng đàn đang giữ
    r.news.clear();
    r.recall(b.id, 0, t + SCROLL.grabMs);
    army.path = [b.base, b.base]; army.t0 = t + SCROLL.grabMs;
    tinhLai();
    r.advance(t + SCROLL.grabMs);
    const home = updates(r, a.id, null);
    expect(home).toMatchObject([{ t: "thayDoi", xoa: [id] }, { t: "biKip", sach: { phase: "giu", owner: b.id, side: -b.id }, phe: { [-b.id]: "Bình" }, nha: b.base, moi: [{ type: "ve_nha" }] }]);
    expect(JSON.stringify(home)).not.toContain("bí-mật");
    r.news.clear();
    expect(scrollMessage(r, a.id)).toMatchObject({ moi: [], nha: b.base });
  });
});
