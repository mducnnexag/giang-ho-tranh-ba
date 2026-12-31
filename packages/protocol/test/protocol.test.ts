import { MAP, Realm, armyInArea, type Player, type Point } from "@giang-ho/core";
import { describe, expect, it } from "vitest";
import { MAX_MESSAGE_CHARS, PROTOCOL_VERSION, applyOrder, normalizeCode, parseClientMessage, roughly, snapshot, updates } from "../src";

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
  { t: "hocVo", n: 11, id: "da_vu" },
  { t: "lapVo", n: 12, hk: "to_diep", o: 2, id: "da_vu" },
  { t: "thaoVo", n: 13, hk: "to_diep", o: 0 },
  { t: "kinhMach", n: 14, nhanh: "cong", so: 3 },
  { t: "tayTuy", n: 15 },
  { t: "chonThe", n: 16, doi: 0, the: ["cuong", "nhu", "xao"] },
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
  ["võ học lạ", '{"t":"hocVo","n":1,"id":"toString"}'],
  ["ô võ học lạ", '{"t":"thaoVo","n":1,"hk":"to_diep","o":4}'],
  ["dồn điểm âm", '{"t":"kinhMach","n":1,"nhanh":"cong","so":-3}'],
  ["thiếu thế", '{"t":"chonThe","n":1,"doi":0,"the":["cuong","nhu"]}'],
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

  it("luận võ: thế đã chốt không lộ cho ai trước khi ngã ngũ, và người ngoài không hay biết", () => {
    const play = (the: ["cuong" | "nhu" | "xao", "nhu", "xao"]) => {
      const { r, a, b } = world(), c = r.join("Cúc", "thieu_lam", "bí-mật-c", 0, 3) as Player;
      r.march(b.id, 0, [b.base[0] + 5, b.base[1]], 0);
      r.march(a.id, 0, { muc: b.id * 8 }, 0);
      for (let t = 0; t < 1e6 && !r.fighting; t += 1000) r.advance(t);
      const now = r.duels[0]!.han - 15_000, yeu = Math.floor(r.duels[0]!.ben[0].id / 8), manh = yeu === a.id ? b.id : a.id;
      r.advance(now);
      r.news.clear();
      expect(applyOrder(r, yeu, { t: "chonThe", n: 1, doi: 0, the }, now)).toBeNull();
      const all = (id: number) => [snapshot(r, id, WHOLE), ...updates(r, id, WHOLE)];
      return { r, yeu, manh, c, now, all };
    };
    const [x, y] = [play(["cuong", "nhu", "xao"]), play(["nhu", "nhu", "xao"])];
    expect(JSON.stringify(x.all(x.manh))).toBe(JSON.stringify(y.all(y.manh)));
    expect(JSON.stringify(x.all(x.manh))).not.toMatch(/"hat"|"bi"/);
    expect(x.all(x.manh).at(-1)).toMatchObject({ t: "luanVo", luan: [{ doi: 0, view: { ben: [{ id: x.manh * 8, daChon: false }, { id: x.yeu * 8, daChon: true, the: null }], ket: null } }] });
    expect(x.all(x.yeu).at(-1)).toMatchObject({ t: "luanVo", luan: [{ view: { ben: [{ the: ["cuong", "nhu", "xao"] }, { daChon: false }] } }] });
    // Bên kia chọn xong thì cả hai cùng thấy hết, còn người đứng xem thì vẫn không nhận tin nào
    expect(applyOrder(x.r, x.manh, { t: "chonThe", n: 2, doi: 0, the: ["nhu", "nhu", "xao"] }, x.now)).toBeNull();
    expect(x.all(x.manh).at(-1)).toMatchObject({ t: "luanVo", luan: [{ view: { ben: [{}, { the: ["cuong", "nhu", "xao"] }], ket: { thang: x.manh * 8, diem: [1, 0] } } }] });
    expect(x.all(x.c.id).some((m) => m.t === "luanVo")).toBe(false);
    expect(applyOrder(x.r, x.c.id, { t: "chonThe", n: 1, doi: 0, the: ["nhu", "nhu", "xao"] }, x.now)).toBe("khong_trong_luan_vo");
  });

  it("võ học và kinh mạch chỉ mình mình thấy", () => {
    const { r, a, b } = world();
    b.vo.manh.da_vu = 3;
    r.march(b.id, 0, [128, 128], 0);
    expect(applyOrder(r, b.id, { t: "kinhMach", n: 1, nhanh: "cong", so: 1 }, 0)).toBeNull();
    expect(JSON.stringify([snapshot(r, a.id, WHOLE), ...updates(r, a.id, WHOLE).filter((m) => m.t !== "toi")])).not.toMatch(/"manh"|"mach"/);
    expect(updates(r, b.id, WHOLE).find((m) => m.t === "toi")).toMatchObject({ toi: { vo: { manh: { da_vu: 3 } }, mach: { cong: 1 } } });
  });
});
