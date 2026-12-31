import { describe, expect, it } from "vitest";
import {
  DAY_MS, GUILD, advanceGuilds, answerInvite, answerRequest, askHelp, cancelRequest, cleanTag, createGuild, depositGuild, disbandGuild, dropHelp, giveHelp, guildList, guildOf,
  guildSeen, helpAll, helpable, invitePlayer, kickMember, leaderOf, leaveGuild, memberOf, newGuilds, nextGuildEvent, requestJoin, roleCan, sameGuild, setRole, transferLeader,
  type GuildEvent, type GuildPower, type GuildRole, type GuildState,
} from "../src";

const MIN = 60_000;
const at = (iso: string) => Date.parse(`${iso}+07:00`);
const T0 = at("2027-01-05T12:00:00");
const clone = <T>(s: T): T => JSON.parse(JSON.stringify(s)) as T;

/** Bang số 1: 1 là bang chủ, 2 phó bang, 3 đường chủ, 4 và 5 bang chúng */
function setup(size = 5, now = T0): GuildState {
  const s = newGuilds();
  expect(createGuild(s, 1, "Thiên Long", "tl", now)).toBeNull();
  for (let id = 2; id <= size; id++) {
    expect(requestJoin(s, id, 1, now)).toBeNull();
    expect(answerRequest(s, 1, id, true, now)).toBeNull();
  }
  if (size >= 3) { setRole(s, 1, 2, "pho_bang"); setRole(s, 1, 3, "duong_chu"); }
  return s;
}
const role = (s: GuildState, id: number) => memberOf(s, id)?.role;

describe("lập bang", () => {
  it("người lập là bang chủ, tên tắt viết hoa", () => {
    const s = setup(1);
    expect(guildOf(s, 1)).toMatchObject({ id: 1, name: "Thiên Long", tag: "TL" });
    expect(role(s, 1)).toBe("bang_chu");
  });
  it("báo đúng lỗi", () => {
    const s = setup(1);
    expect(createGuild(s, 1, "Khác", "KH", T0)).toBe("da_co_bang");
    expect(createGuild(s, 9, "<b>", "KH", T0)).toBe("ten_khong_hop_le");
    expect(createGuild(s, 9, "Khác", "K", T0)).toBe("ten_tat_khong_hop_le");
    expect(createGuild(s, 9, "thiên long", "KH", T0)).toBe("trung_ten");
    expect(createGuild(s, 9, "Khác", "tl", T0)).toBe("trung_ten_tat");
    expect(guildOf(s, 9)).toBeNull();
  });
  it.each([["đb", "ĐB"], [" 5th ", "5TH"], ["ab".normalize("NFD"), "AB"]])("tên tắt %j", (raw, want) => expect(cleanTag(raw)).toBe(want));
  it.each(["a", "abcde", "12", "a b", "a<", "a\u202Eb"])("tên tắt sai %j", (raw) => expect(cleanTag(raw)).toBeNull());
});

describe("vào bang", () => {
  it("xin, rút đơn, từ chối, duyệt", () => {
    const s = setup(3);
    expect(requestJoin(s, 9, 7, T0)).toBe("khong_co_bang");
    expect(requestJoin(s, 1, 1, T0)).toBe("da_co_bang");
    expect(requestJoin(s, 9, 1, T0)).toBeNull();
    expect(requestJoin(s, 9, 1, T0)).toBe("da_xin");
    expect(cancelRequest(s, 9, 1)).toBeNull();
    expect(cancelRequest(s, 9, 1)).toBe("khong_co_don");
    expect(answerRequest(s, 1, 9, true, T0)).toBe("khong_co_don");
    requestJoin(s, 9, 1, T0);
    expect(answerRequest(s, 3, 9, false, T0)).toBeNull();
    expect(guildOf(s, 9)).toBeNull();
    requestJoin(s, 9, 1, T0);
    expect(answerRequest(s, 3, 9, true, T0)).toBeNull();
    expect(role(s, 9)).toBe("bang_chung");
  });
  it("mời rồi nhận hoặc từ chối", () => {
    const s = setup(2);
    expect(invitePlayer(s, 1, 2, T0)).toBe("da_co_bang");
    expect(invitePlayer(s, 1, 9, T0)).toBeNull();
    expect(invitePlayer(s, 1, 9, T0)).toBe("da_moi");
    expect(guildList(s, 9)).toEqual([{ id: 1, name: "Thiên Long", tag: "TL", leader: 1, count: 2, asked: false, invited: true }]);
    expect(answerInvite(s, 9, 1, false, T0)).toBeNull();
    expect(answerInvite(s, 9, 1, true, T0)).toBe("khong_co_loi_moi");
    invitePlayer(s, 1, 9, T0);
    expect(answerInvite(s, 9, 1, true, T0)).toBeNull();
    expect(guildOf(s, 9)?.id).toBe(1);
  });
  it("vừa xin vừa được mời thì vào luôn, và mọi đơn ở bang khác bị gỡ", () => {
    const s = setup(1);
    createGuild(s, 2, "Hắc Phong", "HP", T0);
    requestJoin(s, 9, 1, T0);
    requestJoin(s, 9, 2, T0);
    expect(invitePlayer(s, 2, 9, T0)).toBeNull();
    expect(guildOf(s, 9)?.id).toBe(2);
    expect(s.guilds[1]!.requests).toEqual([]);
    invitePlayer(s, 1, 8, T0);
    expect(requestJoin(s, 8, 1, T0)).toBeNull();
    expect(guildOf(s, 8)?.id).toBe(1);
  });
  it("tối đa 25 người", () => {
    const s = setup(24);
    requestJoin(s, 98, 1, T0);
    requestJoin(s, 99, 1, T0);
    invitePlayer(s, 1, 97, T0);
    expect(answerRequest(s, 1, 98, true, T0)).toBeNull();
    expect(guildOf(s, 98)!.members).toHaveLength(GUILD.maxMembers);
    expect(answerRequest(s, 1, 99, true, T0)).toBe("bang_day");
    expect(answerInvite(s, 97, 1, true, T0)).toBe("bang_day");
    expect(requestJoin(s, 96, 1, T0)).toBe("bang_day");
    expect(invitePlayer(s, 1, 96, T0)).toBe("bang_day");
  });
});

describe("quyền từng chức", () => {
  const want: Record<GuildRole, GuildPower[]> = {
    bang_chu: ["duyet", "duoi", "chuc", "muc_thu", "nhuong", "giai_tan"], pho_bang: ["duyet", "duoi", "chuc"], duong_chu: ["duyet"], bang_chung: [],
  };
  it.each(Object.entries(want) as [GuildRole, GuildPower[]][])("%s", (r, powers) => {
    for (const p of want.bang_chu) expect(roleCan(r, p)).toBe(powers.includes(p));
  });
  it("chỉ duyệt và mời được từ đường chủ trở lên", () => {
    const s = setup();
    requestJoin(s, 9, 1, T0);
    expect(answerRequest(s, 4, 9, true, T0)).toBe("khong_du_quyen");
    expect(invitePlayer(s, 4, 8, T0)).toBe("khong_du_quyen");
    expect(answerRequest(s, 9, 9, true, T0)).toBe("chua_co_bang");
    expect(invitePlayer(s, 2, 8, T0)).toBeNull();
    expect(invitePlayer(s, 3, 7, T0)).toBeNull();
  });
  it("đuổi được người chức thấp hơn mình", () => {
    const s = setup();
    expect(kickMember(s, 3, 4)).toBe("khong_du_quyen");
    expect(kickMember(s, 4, 5)).toBe("khong_du_quyen");
    expect(kickMember(s, 2, 1)).toBe("khong_du_quyen");
    expect(kickMember(s, 1, 1)).toBe("khong_du_quyen");
    expect(kickMember(s, 1, 77)).toBe("khong_cung_bang");
    expect(kickMember(s, 77, 1)).toBe("chua_co_bang");
    expect(kickMember(s, 2, 3)).toBeNull();
    expect(kickMember(s, 1, 2)).toBeNull();
    expect(guildOf(s, 1)!.members.map((m) => m.id)).toEqual([1, 4, 5]);
    expect(guildOf(s, 2)).toBeNull();
  });
  it("thăng giáng chức chỉ tới mức thấp hơn mình", () => {
    const s = setup(7);
    expect(setRole(s, 2, 4, "pho_bang")).toBe("khong_du_quyen");
    expect(setRole(s, 2, 1, "bang_chung")).toBe("khong_du_quyen");
    expect(setRole(s, 1, 4, "bang_chu")).toBe("khong_du_quyen");
    expect(setRole(s, 3, 4, "duong_chu")).toBe("khong_du_quyen");
    expect(setRole(s, 1, 77, "duong_chu")).toBe("khong_cung_bang");
    expect(setRole(s, 2, 4, "duong_chu")).toBeNull();
    expect(setRole(s, 2, 3, "bang_chung")).toBeNull();
    expect(role(s, 3)).toBe("bang_chung");
  });
  it("tối đa 3 phó bang", () => {
    const s = setup(7);
    expect(setRole(s, 1, 4, "pho_bang")).toBeNull();
    expect(setRole(s, 1, 5, "pho_bang")).toBeNull();
    expect(setRole(s, 1, 6, "pho_bang")).toBe("du_pho_bang");
    expect(setRole(s, 1, 5, "pho_bang")).toBeNull();
    expect(setRole(s, 1, 5, "bang_chung")).toBeNull();
    expect(setRole(s, 1, 6, "pho_bang")).toBeNull();
  });
  it("nhường chức: luôn có đúng một bang chủ và không quá 3 phó", () => {
    const s = setup(7);
    expect(transferLeader(s, 2, 3)).toBe("khong_du_quyen");
    expect(transferLeader(s, 1, 1)).toBe("khong_du_quyen");
    expect(transferLeader(s, 1, 2)).toBeNull();
    expect([role(s, 1), role(s, 2)]).toEqual(["pho_bang", "bang_chu"]);
    setRole(s, 2, 4, "pho_bang");
    setRole(s, 2, 5, "pho_bang");
    expect(transferLeader(s, 2, 6)).toBeNull();
    expect([role(s, 2), role(s, 6)]).toEqual(["duong_chu", "bang_chu"]);
  });
  it("chỉ bang chủ giải tán được", () => {
    const s = setup();
    expect(disbandGuild(s, 2)).toBe("khong_du_quyen");
    expect(disbandGuild(s, 99)).toBe("chua_co_bang");
    askHelp(s, 4, "a", MIN, T0 + MIN, T0);
    expect(disbandGuild(s, 1)).toBeNull();
    expect(s).toMatchObject({ guilds: {}, of: {}, help: [] });
  });
});

describe("rời bang", () => {
  it("bang chủ rời thì phó bang lên, ưu tiên người còn chơi", () => {
    const s = setup();
    expect(leaveGuild(s, 99, T0)).toBe("chua_co_bang");
    expect(leaveGuild(s, 1, T0)).toBeNull();
    expect(role(s, 2)).toBe("bang_chu");
    guildSeen(s, 4, T0 + 8 * DAY_MS);
    leaveGuild(s, 2, T0 + 8 * DAY_MS);
    expect(role(s, 4)).toBe("bang_chu");
  });
  it("người cuối cùng rời thì bang tan", () => {
    const s = setup(1);
    leaveGuild(s, 1, T0);
    expect(s.guilds).toEqual({});
  });
  it("cùng bang", () => {
    const s = setup(2);
    createGuild(s, 8, "Hắc Phong", "HP", T0);
    expect(sameGuild(s, 1, 2)).toBe(true);
    expect(sameGuild(s, 1, 8)).toBe(false);
    expect(sameGuild(s, 9, 9)).toBe(true);
    expect(sameGuild(s, 9, 10)).toBe(false);
  });
});

describe("bang chủ vắng 7 ngày", () => {
  it("tự chuyển cho người chức cao nhất còn chơi", () => {
    const s = setup();
    guildSeen(s, 4, T0 + 2 * DAY_MS);
    guildSeen(s, 3, T0 + 3 * DAY_MS);
    expect(nextGuildEvent(s)).toBe(T0 + 7 * DAY_MS);
    expect(advanceGuilds(s, T0 + 7 * DAY_MS - 1)).toEqual([]);
    expect(advanceGuilds(s, T0 + 7 * DAY_MS)).toEqual([{ type: "doi_chu", at: T0 + 7 * DAY_MS, guild: 1, from: 1, to: 3 }]);
    expect([role(s, 1), role(s, 3)]).toEqual(["duong_chu", "bang_chu"]);
  });
  it("không ai chơi thì giữ nguyên, người quay lại đầu tiên nhận chức", () => {
    const s = setup();
    expect(nextGuildEvent(s)).toBeNull();
    expect(advanceGuilds(s, T0 + 30 * DAY_MS)).toEqual([]);
    guildSeen(s, 5, T0 + 30 * DAY_MS);
    expect(advanceGuilds(s, T0 + 31 * DAY_MS)).toMatchObject([{ at: T0 + 30 * DAY_MS, from: 1, to: 5 }]);
  });
  it("ghi lần gặp thưa thớt", () => {
    const s = setup(1);
    expect(guildSeen(s, 1, T0 + MIN)).toBe(false);
    expect(guildSeen(s, 1, T0 + 10 * MIN)).toBe(true);
    expect(guildSeen(s, 77, T0)).toBe(false);
  });
});

describe("giúp nhau", () => {
  it("mỗi lượt bớt 1%, ít nhất 1 phút", () => {
    const s = setup();
    askHelp(s, 1, "tong_dan", 500 * MIN, T0 + 500 * MIN, T0);
    askHelp(s, 1, "mo_sat", 10 * MIN, T0 + 10 * MIN, T0);
    expect(helpAll(s, 2, T0)).toEqual([{ player: 1, viec: "tong_dan", ms: 5 * MIN }, { player: 1, viec: "mo_sat", ms: MIN }]);
    expect(s.help.map((h) => h.end)).toEqual([T0 + 495 * MIN, T0 + 9 * MIN]);
    expect(helpAll(s, 2, T0)).toEqual([]);
  });
  it("không bớt quá phần còn lại", () => {
    const s = setup();
    askHelp(s, 1, "a", 100 * MIN, T0 + 20_000, T0);
    expect(giveHelp(s, 2, s.help[0]!.id, T0)).toMatchObject({ ms: 20_000 });
    expect(giveHelp(s, 3, s.help[0]!.id, T0)).toBe("khong_co_viec");
  });
  it("báo đúng lỗi, tối đa 10 lượt", () => {
    const s = setup(13);
    createGuild(s, 50, "Hắc Phong", "HP", T0);
    expect(askHelp(s, 99, "a", MIN, T0 + MIN, T0)).toBe("chua_co_bang");
    expect(askHelp(s, 1, "a", MIN, T0, T0)).toBe("viec_sap_xong");
    askHelp(s, 1, "a", 1000 * MIN, T0 + 1000 * MIN, T0);
    expect(askHelp(s, 1, "a", MIN, T0 + MIN, T0)).toBe("da_nho");
    const id = s.help[0]!.id;
    expect(giveHelp(s, 99, id, T0)).toBe("chua_co_bang");
    expect(giveHelp(s, 50, id, T0)).toBe("khong_co_viec");
    expect(giveHelp(s, 2, 12345, T0)).toBe("khong_co_viec");
    expect(giveHelp(s, 1, id, T0)).toBe("viec_cua_minh");
    for (let p = 2; p <= 11; p++) expect(giveHelp(s, p, id, T0)).toMatchObject({ ms: 10 * MIN });
    expect(giveHelp(s, 2, id, T0)).toBe("da_giup");
    expect(giveHelp(s, 12, id, T0)).toBe("du_luot");
    expect(helpable(s, 12, T0)).toEqual([]);
    dropHelp(s, 1, "a");
    expect(askHelp(s, 1, "a", MIN, T0 + MIN, T0)).toBeNull();
    leaveGuild(s, 1, T0);
    expect(s.help).toEqual([]);
  });
});

describe("kho bang", () => {
  const loot = { luong: 1001, go: 500, sat: 1 };
  it("chia đều lúc 22:00 cho người ở đủ một ngày, phần lẻ để lại", () => {
    const s = setup(3);
    const now = T0 + 2 * DAY_MS;
    requestJoin(s, 9, 1, now);
    answerRequest(s, 1, 9, true, now);
    depositGuild(s, 1, loot, now);
    const ten = at("2027-01-07T22:00:00");
    expect(nextGuildEvent(s)).toBe(ten);
    expect(advanceGuilds(s, ten)).toEqual([1, 2, 3].map((player) => ({ type: "chia", at: ten, guild: 1, player, loot: { luong: 333, go: 166, sat: 0 } })));
    expect(s.guilds[1]).toMatchObject({ kho: { luong: 2, go: 2, sat: 1 }, chia: null });
  });
  it("chưa ai ở đủ ngày thì dời sang hôm sau, không mất", () => {
    const s = setup(2);
    depositGuild(s, 1, loot, T0);
    expect(advanceGuilds(s, at("2027-01-05T22:00:00"))).toEqual([]);
    expect(advanceGuilds(s, at("2027-01-06T22:00:00"))).toHaveLength(2);
  });
  it("số âm hay bang lạ thì bỏ qua", () => {
    const s = setup(1);
    depositGuild(s, 1, { luong: -5, go: 0, sat: 0 }, T0);
    depositGuild(s, 9, loot, T0);
    expect(s.guilds[1]!.chia).toBeNull();
  });
});

describe("tính bù", () => {
  /** Kịch bản 10 ngày. tick = khoảng cách giữa hai lần thức; null = chỉ thức khi có lệnh */
  function play(tick: number | null) {
    let s = setup(5);
    const log: GuildEvent[] = [];
    const steps: [number, () => void][] = [
      [DAY_MS, () => depositGuild(s, 1, { luong: 777, go: 77, sat: 7 }, T0 + DAY_MS)],
      [2 * DAY_MS, () => guildSeen(s, 4, T0 + 2 * DAY_MS)],
      [3 * DAY_MS, () => { guildSeen(s, 2, T0 + 3 * DAY_MS); askHelp(s, 2, "a", 90 * MIN, T0 + 3 * DAY_MS + 90 * MIN, T0 + 3 * DAY_MS); }],
      [3 * DAY_MS + 5 * MIN, () => helpAll(s, 4, T0 + 3 * DAY_MS + 5 * MIN)],
      [6 * DAY_MS, () => depositGuild(s, 1, { luong: 10_000, go: 0, sat: 3 }, T0 + 6 * DAY_MS)],
      [9 * DAY_MS, () => guildSeen(s, 5, T0 + 9 * DAY_MS)],
      [10 * DAY_MS, () => undefined],
    ];
    let t = 0;
    for (const [when, act] of steps) {
      if (tick) for (; t < when; t += tick) { log.push(...advanceGuilds(s, T0 + t)); if (t % (tick * 97) === 0) s = clone(s); }
      s = clone(s);
      log.push(...advanceGuilds(s, T0 + when));
      act();
    }
    return { s, log };
  }
  it("thức từng 5 giây và ngủ cả ngày ra kết quả giống hệt", () => {
    const a = play(5000), b = play(null);
    expect(a.s).toEqual(b.s);
    expect(a.log).toEqual(b.log);
    expect(b.log.map((e) => e.type)).toContain("doi_chu");
    expect(b.log.filter((e) => e.type === "chia")).toHaveLength(10);
  });
  it("chức chuyển hai lần: người thứ hai cũng bỏ 7 ngày, và luôn có đúng một bang chủ", () => {
    const g = play(null).s.guilds[1]!;
    expect(leaderOf(g).id).toBe(5);
    expect(g.members.filter((m) => m.role === "bang_chu")).toHaveLength(1);
  });
});
