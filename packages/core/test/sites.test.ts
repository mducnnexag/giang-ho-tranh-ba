import { describe, expect, it } from "vitest";
import {
  MAP, NO_MODS, SITE, SITE_BONUS, SITE_LIST, attackProblem, captured, collect, countTroops, createGuild, findPath, guardsAt, guardsLeft, guildMods, guildSight, guildYield, newGuilds, newSites,
  passSpeed, regionAt, releaseSites, setRole, setSiteRate, siteGuardMods, siteInfo, siteNear, siteOpen, sitesOf, requestJoin, answerRequest, troopsOf, type Point, type SitesState,
} from "../src";

const at = (iso: string) => Date.parse(`${iso}+07:00`);
const T = at("2027-01-05T20:30:00");
const site = (id: number) => MAP.sites.find((s) => s.id === id)!;
const pass = (id: number) => MAP.passes.find((p) => p.id === id)!;

describe("danh sơn và cửa ải", () => {
  it("đủ 7 danh sơn và 15 cửa ải, đúng vòng", () => {
    expect(SITE_LIST.filter((s) => s.kind === "danh_son")).toHaveLength(7);
    expect(SITE_LIST.filter((s) => s.kind === "cua_ai")).toHaveLength(15);
    expect(siteInfo(201)).toMatchObject({ name: "Thiên Trụ Phong", ring: "center" });
    expect(siteInfo(101)?.ring).toBe("outer");
    expect(siteInfo(107)?.ring).toBe("inner");
    expect(siteInfo(113)?.ring).toBe("center");
    expect(Object.keys(SITE_BONUS).map(Number)).toEqual(MAP.sites.map((s) => s.id));
  });
  it.each([["19:59:59", false], ["20:00:00", true], ["21:59:59", true], ["22:00:00", false]])("mở cửa lúc %s", (h, want) => {
    expect(siteOpen(201, at(`2027-01-05T${h}`))).toBe(want);
    expect(siteOpen(999, at(`2027-01-05T${h}`))).toBe(false);
  });
  it("lính gác mạnh dần vào trong, chia đều ba hệ", () => {
    const s = newSites(0), n = (id: number) => countTroops(guardsAt(s, id, T)!);
    expect(n(101)).toBeLessThan(n(107));
    expect(n(107)).toBeLessThan(n(113));
    expect(n(202)).toBeLessThan(n(201));
    const g = guardsAt(s, 201, T)!;
    expect(g.quyen).toEqual(g.khinh);
    expect(guardsAt(s, 999, T)).toBeNull();
  });
  it("đánh hụt thì lính gác chỉ còn phần sống sót tới hết ngày, hôm sau đủ lại", () => {
    const s = newSites(0), left = troopsOf("am", [5, 0, 0]);
    guardsLeft(s, 203, left, T);
    left.am[0] = 99;
    expect(countTroops(guardsAt(s, 203, T)!)).toBe(5);
    guardsAt(s, 203, T)!.am[0] = 77;
    expect(countTroops(guardsAt(s, 203, at("2027-01-05T23:59:59"))!)).toBe(5);
    expect(countTroops(guardsAt(s, 203, at("2027-01-06T00:00:00"))!)).toBe(3000);
  });
});

describe("đổi chủ", () => {
  it("chiếm được thì miễn chiến một lúc, rồi bang khác chiếm lại được trong cùng buổi tối", () => {
    const s = newSites(0);
    expect(attackProblem(s, 201, 1, T)).toBeNull();
    expect(captured(s, 201, 1, T)).toBeNull();
    expect(s[201]).toEqual({ guild: 1, since: T, shield: T + SITE.shieldMs, rate: SITE.minRate, guards: null });
    expect(guardsAt(s, 201, T)).toBeNull();
    expect(attackProblem(s, 201, 2, T + SITE.shieldMs - 1)).toBe("dang_mien_chien");
    expect(attackProblem(s, 201, 2, T + SITE.shieldMs)).toBeNull();
    expect(captured(s, 201, 2, T + SITE.shieldMs)).toBeNull();
    expect(sitesOf(s, 1)).toEqual([]);
    expect(sitesOf(s, 2)).toEqual([201]);
  });
  it("báo đúng lỗi", () => {
    const s = newSites(0);
    captured(s, 101, 1, T);
    expect(captured(s, 101, 1, T)).toBe("dang_giu");
    expect(captured(s, 999, 1, T)).toBe("khong_co_noi_nay");
    expect(attackProblem(s, 999, 1, T)).toBe("khong_co_noi_nay");
    expect(attackProblem(s, 102, null, T)).toBe("chua_co_bang");
    expect(attackProblem(s, 101, 1, T)).toBe("dang_giu");
    expect(attackProblem(s, 102, 1, at("2027-01-05T22:00:00"))).toBe("ngoai_gio");
  });
  it("bỏ một nơi, hay bang tan thì trả hết", () => {
    const s = newSites(0);
    for (const id of [101, 201, 202]) captured(s, id, 1, T);
    captured(s, 203, 2, T);
    releaseSites(s, 1, T, 201);
    expect(sitesOf(s, 1)).toEqual([202, 101]);
    releaseSites(s, 1, T);
    expect(sitesOf(s, 1)).toEqual([]);
    expect(sitesOf(s, 2)).toEqual([203]);
    expect(guardsAt(s, 201, T)).not.toBeNull();
  });
});

describe("thưởng", () => {
  it("mỗi danh sơn một thưởng riêng, gộp hết không quá 12% ở một chỉ số", () => {
    const s = newSites(0);
    expect(new Set(Object.values(SITE_BONUS).map((b) => b.text)).size).toBe(7);
    expect(guildMods(s, 1)).toEqual(NO_MODS);
    captured(s, 202, 1, T);
    expect(guildMods(s, 1)).toEqual({ ...NO_MODS, cong: 0.05 });
    expect(guildMods(s, 2)).toEqual(NO_MODS);
    expect(guildMods(s, null)).toEqual(NO_MODS);
    for (const i of SITE_LIST) captured(s, i.id, 1, T);
    for (const v of Object.values(guildMods(s, 1))) expect(v).toBeLessThanOrEqual(SITE.bonusCap);
    expect(guildYield(s, 1)).toBeCloseTo(0.08);
    expect(guildYield(s, 2)).toBe(0);
  });
  it("cửa ải không khóa ai, chỉ giúp người của bang đi nhanh hơn, và không cộng dồn", () => {
    const s = newSites(0), p = pass(101), a: Point = [p.x - Math.cos(p.angle) * 14, p.z - Math.sin(p.angle) * 14], b: Point = [p.x + Math.cos(p.angle) * 14, p.z + Math.sin(p.angle) * 14];
    const path = findPath(a, b, false)!;
    expect(passSpeed(s, 1, path)).toBe(0);
    captured(s, 101, 1, T);
    expect(passSpeed(s, 1, path)).toBe(0.1);
    expect(passSpeed(s, 2, path)).toBe(0);
    expect(passSpeed(s, null, path)).toBe(0);
    expect(findPath(a, b, false)).toEqual(path);
    expect(passSpeed(s, 1, [a, [a[0] + 1, a[1]]])).toBe(0);
    for (const q of MAP.passes) captured(s, q.id, 1, T);
    expect(passSpeed(s, 1, [[31, 183], [31, 83], [159, 23]])).toBeLessThanOrEqual(0.1);
    expect(guildSight(s, 1)).toHaveLength(15);
    expect(guildSight(s, null)).toEqual([]);
  });
});

describe("thu ở danh sơn", () => {
  function world(): { s: SitesState; g: ReturnType<typeof newGuilds> } {
    const s = newSites(0), g = newGuilds();
    createGuild(g, 1, "Thiên Long", "TL", 0);
    for (const id of [2, 3]) { requestJoin(g, id, 1, 0); answerRequest(g, 1, id, true, 0); }
    setRole(g, 1, 2, "pho_bang");
    captured(s, 203, 1, T);
    return { s, g };
  }
  const near: Point = [site(203).x + 6, site(203).z];
  it("danh sơn gần nhất trong cùng vùng được thu, vùng ngoài thì không ai thu", () => {
    expect(siteNear(near)).toBe(203);
    expect(siteNear([site(202).x - 6, site(202).z])).toBe(202);
    const outer = MAP.regions.find((r) => r.ring === "outer")!;
    expect(regionAt(outer.x, outer.z)?.id).toBe(outer.id);
    expect(siteNear([outer.x, outer.z])).toBeNull();
    expect(siteNear([-5, 0])).toBeNull();
  });
  it("bang nhận thêm phần của mình, người dẹp trại không mất gì", () => {
    const { s, g } = world(), loot = { luong: 1000, go: 999, sat: 10 };
    expect(collect(s, g, near, loot, T)).toEqual({ site: 203, guild: 1, loot: { luong: 50, go: 49, sat: 0 } });
    expect(loot).toEqual({ luong: 1000, go: 999, sat: 10 });
    expect(setSiteRate(s, g, 1, 203, 15)).toBeNull();
    expect(collect(s, g, near, loot, T)?.loot).toEqual({ luong: 150, go: 149, sat: 1 });
    expect(g.guilds[1]!.kho).toEqual({ luong: 200, go: 198, sat: 1 });
    expect(g.guilds[1]!.chia).toBe(at("2027-01-05T22:00:00"));
    expect(collect(s, g, near, { luong: 1, go: 0, sat: 0 }, T)).toBeNull();
    expect(collect(newSites(0), g, near, loot, T)).toBeNull();
  });
  it("chỉ bang chủ chỉnh mức thu, 5 tới 15", () => {
    const { s, g } = world();
    expect(setSiteRate(s, g, 9, 203, 10)).toBe("chua_co_bang");
    expect(setSiteRate(s, g, 2, 203, 10)).toBe("khong_du_quyen");
    expect(setSiteRate(s, g, 1, 204, 10)).toBe("khong_du_quyen");
    expect(setSiteRate(s, g, 1, 101, 10)).toBe("khong_co_noi_nay");
    for (const bad of [4, 16, 7.5, NaN]) expect(setSiteRate(s, g, 1, 203, bad)).toBe("muc_thu_sai");
  });
  it("thu càng nhẹ thì quân giữ càng được giúp", () => {
    const { s, g } = world();
    expect(siteGuardMods(s, 203).thu).toBeCloseTo(0.05);
    setSiteRate(s, g, 1, 203, 10);
    expect(siteGuardMods(s, 203).thu).toBeCloseTo(0.025);
    setSiteRate(s, g, 1, 203, 15);
    expect(siteGuardMods(s, 203).thu).toBe(0);
    expect(siteGuardMods(s, 204).thu).toBe(0);
  });
});
