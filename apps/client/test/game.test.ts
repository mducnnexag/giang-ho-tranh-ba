import { Realm, troopsOf, type Player } from "@giang-ho/core";
import { meView, snapshot, updates } from "@giang-ho/protocol";
import { expect, it } from "vitest";
import { Game } from "../src/game/game";
import { robeColor, roofColor } from "../src/scene/houses";

it("tin về mình không làm mất màu trang phục trên tổng đàn", () => {
  const r = new Realm({ mua: { tuan: 3 } });
  r.start(0, 1);
  const p = r.join("An", "con_lon", "khoa-1", 0, 1) as Player, g = new Game();
  p.eco.quan = troopsOf("quyen", [100, 0, 0]);
  r.season!.hoSo[1] = { danhHieu: [], trangPhuc: ["kim_y"], mac: null, deo: null };
  g.apply(snapshot(r, 1, null));
  expect(g.bases.get(1)!.mac).toBeUndefined();
  r.news.clear();
  expect(r.wear(1, { mac: "kim_y" }, 10)).toBeNull();
  updates(r, 1, null).forEach((m) => g.apply(m));
  expect(g.bases.get(1)!.mac).toBe("kim_y");
  g.apply({ t: "toi", toi: meView(r, 1) });
  expect(g.bases.get(1)!.mac).toBe("kim_y");
  r.news.clear();
  r.wear(1, { mac: null }, 20);
  updates(r, 1, null).forEach((m) => g.apply(m));
  expect(g.bases.get(1)!.mac).toBeUndefined();
});

it("màu áo theo trang phục, không mặc thì theo phái", () => {
  expect(robeColor("con_lon", "kim_y")).toBe(0xe3c25a);
  expect(robeColor("con_lon", "kim_y")).not.toBe(robeColor("con_lon"));
  expect(roofColor("con_lon", "kim_y")).not.toBe(roofColor("con_lon"));
});
