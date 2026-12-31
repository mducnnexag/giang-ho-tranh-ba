import { describe, expect, it } from "vitest";
import {
  advanceRallies, answerRequest, cancelRally, createGuild, joinRally, leaveGuild, leaveRally, newGuilds, newRallies, nextRallyEvent, ralliesOf, rallyLeader, rallyWith, requestJoin, startRally,
  type GuildState, type RallyEvent,
} from "../src";

const MIN = 60_000;
function guild(): GuildState {
  const s = newGuilds();
  createGuild(s, 1, "Thiên Long", "TL", 0);
  for (let id = 2; id <= 8; id++) { requestJoin(s, id, 1, 0); answerRequest(s, 1, id, true, 0); }
  createGuild(s, 20, "Hắc Phong", "HP", 0);
  return s;
}

describe("hội quân", () => {
  it("mở hội: báo đúng lỗi", () => {
    const g = guild(), s = newRallies();
    expect(startRally(s, g, 99, 0, 10_020, 3, 0)).toBe("chua_co_bang");
    expect(startRally(s, g, 1, 0, 10_020, 4, 0)).toBe("gio_cho_sai");
    expect(startRally(s, g, 1, 0, 10_020, 3, 0)).toBeNull();
    expect(startRally(s, g, 1, 0, 10_020, 5, 0)).toBe("dang_hoi_quan");
    expect(startRally(s, g, 1, 1, 30_201, 10, 0)).toBeNull();
    expect(ralliesOf(s, 1).map((r) => r.depart)).toEqual([3 * MIN, 10 * MIN]);
    expect(ralliesOf(s, null)).toEqual([]);
    expect(rallyLeader(s.list[0]!)).toBe(1);
  });
  it("tham gia và rút: báo đúng lỗi", () => {
    const g = guild(), s = newRallies();
    startRally(s, g, 1, 0, 10_020, 3, 0);
    startRally(s, g, 2, 0, 30_201, 3, 0);
    const id = s.list[0]!.id;
    expect(joinRally(s, g, 99, 0, id, 1)).toBe("chua_co_bang");
    expect(joinRally(s, g, 20, 0, id, 1)).toBe("khong_co_hoi_quan");
    expect(joinRally(s, g, 3, 0, 77, 1)).toBe("khong_co_hoi_quan");
    expect(joinRally(s, g, 1, 1, id, 1)).toBe("da_tham_gia");
    expect(joinRally(s, g, 2, 0, id, 1)).toBe("dang_hoi_quan");
    expect(joinRally(s, g, 2, 1, id, 1)).toBeNull();
    expect(joinRally(s, g, 3, 0, id, 3 * MIN)).toBe("khong_co_hoi_quan");
    expect(rallyWith(s, 2, 1)?.id).toBe(id);
    expect(leaveRally(s, 3, id)).toBe("khong_co_hoi_quan");
    expect(leaveRally(s, 1, id)).toBe("la_chu_xuong");
    expect(leaveRally(s, 2, id)).toBeNull();
    expect(rallyWith(s, 2, 1)).toBeNull();
    expect(cancelRally(s, 2, id)).toBe("khong_phai_chu_xuong");
    expect(cancelRally(s, 1, id)).toBeNull();
    expect(cancelRally(s, 1, id)).toBe("khong_co_hoi_quan");
  });
  it("đủ 5 đạo thì đi ngay", () => {
    const g = guild(), s = newRallies();
    startRally(s, g, 1, 0, 30_201, 10, 0);
    for (let p = 2; p <= 5; p++) expect(joinRally(s, g, p, 0, 1, p * 1000)).toBeNull();
    expect(joinRally(s, g, 6, 0, 1, 5000)).toBe("du_quan");
    expect(nextRallyEvent(s)).toBe(5000);
    expect(advanceRallies(s, g, 5000)).toMatchObject([{ type: "xuat_phat", at: 5000, rally: { muc: 30_201, members: [1, 2, 3, 4, 5].map((id) => ({ id })) } }]);
    expect(nextRallyEvent(s)).toBeNull();
  });
  it("rời bang thì bị gạch tên, chủ xướng rời thì hủy", () => {
    const g = guild(), s = newRallies();
    startRally(s, g, 2, 0, 30_201, 5, 0);
    joinRally(s, g, 3, 1, 1, 0);
    leaveGuild(g, 3, 0);
    expect(advanceRallies(s, g, 1)).toMatchObject([{ type: "roi", player: 3, slot: 1 }]);
    expect(s.list[0]!.members).toHaveLength(1);
    leaveGuild(g, 2, 0);
    expect(advanceRallies(s, g, 2)).toMatchObject([{ type: "huy", rally: { id: 1 } }]);
    expect(s.list).toEqual([]);
  });
  it("thức từng giây và ngủ rồi thức ra kết quả giống hệt", () => {
    const play = (tick: number | null) => {
      const g = guild(), log: RallyEvent[] = [];
      let s = newRallies(), t = 0;
      const steps: [number, () => void][] = [
        [0, () => { startRally(s, g, 1, 0, 30_201, 5, 0); startRally(s, g, 2, 0, 30_202, 3, 0); }],
        [30_500, () => joinRally(s, g, 3, 0, 1, 30_500)],
        [170_000, () => joinRally(s, g, 4, 0, 2, 170_000)],
        [15 * MIN, () => undefined],
      ];
      for (const [when, act] of steps) {
        if (tick) for (; t < when; t += tick) { log.push(...advanceRallies(s, g, t)); s = JSON.parse(JSON.stringify(s)); }
        log.push(...advanceRallies(s, g, when));
        act();
        s = JSON.parse(JSON.stringify(s));
      }
      return { s, log };
    };
    expect(play(1000)).toEqual(play(null));
    expect(play(null).log.map((e) => [e.type, e.at])).toEqual([["xuat_phat", 3 * MIN], ["xuat_phat", 5 * MIN]]);
  });
});
