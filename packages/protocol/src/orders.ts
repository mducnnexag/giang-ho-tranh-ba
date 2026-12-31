import { answerInvite, answerRequest, cancelRequest, cancelUpgrade, createGuild, disbandGuild, heal, kickMember, leaveGuild, recruit, requestJoin, setRole, swapQuest, train, transferLeader, upgrade, type BuildingId, type CostumeId, type HeroId, type Muster, type Realm, type SeasonRuleId, type TitleId } from "@giang-ho/core";
import type { ErrorCode, OrderMessage } from "./index";

/** Thi hành một lệnh. Dùng chung cho máy chủ thật và bản chơi thử, nên hai bên luôn cùng một luật. */
export function applyOrder(r: Realm, me: number, m: OrderMessage, now: number): ErrorCode | null {
  r.seen(me, now);
  switch (m.t) {
    case "hanhQuan": return r.march(me, m.doi, m.dich, now, m.quan as Muster | undefined);
    case "rutQuan": return r.recall(me, m.doi, now);
    case "datBay": return r.setTrap(me, m.dich, now);
    case "doTham": return r.scout(me, m.dich, now);
    case "xay": return r.manage(me, now, (e) => upgrade(e, m.ct as BuildingId, now));
    case "huyXay": return r.manage(me, now, (e) => cancelUpgrade(e, m.ct as BuildingId, now));
    case "luyen": return r.manage(me, now, (e) => train(e, m.he, m.bac, m.so, now));
    case "chua": return r.manage(me, now, (e) => heal(e, m.so, now));
    case "nhanThuong": return r.claim(me, now);
    case "doiViec": return r.manage(me, now, (e) => swapQuest(e, now));
    case "chonPhe": return r.chooseSide(me, m.phe, now);
    case "phanPhai": return r.changeSide(me, now);
    case "chonLuat": return r.chooseRule(me, m.luat as SeasonRuleId, now);
    case "deoDanhHieu": return r.wear(me, { ...(m.mac !== undefined && { mac: m.mac as CostumeId | null }), ...(m.deo !== undefined && { deo: m.deo as TitleId | null }) }, now);
    case "namBac": return m.viec.loai === "vao" ? r.arenaJoin(me, m.viec.he, now) : m.viec.loai === "roi" ? r.arenaLeave(me, now) : r.arenaOrder(me, m.viec, now);
    case "chieuMo": return r.manage(me, now, (e) => recruit(e, m.id as HeroId, now));
    case "hocVo": return r.learn(me, m.id, now);
    case "lapVo": return r.equip(me, m.hk as HeroId, m.o, m.id, now);
    case "thaoVo": return r.equip(me, m.hk as HeroId, m.o, null, now);
    case "kinhMach": return r.meridian(me, m.nhanh, m.so, now);
    case "tayTuy": return r.meridian(me, null, 0, now);
    case "chonThe": return r.pickStance(me, m.doi, m.the, now);
    case "lapBang": return r.bang(now, (s) => createGuild(s, me, m.ten, m.tat, now));
    case "xinBang": return r.bang(now, (s) => requestJoin(s, me, m.bang, now));
    case "huyXin": return r.bang(now, (s) => cancelRequest(s, me, m.bang));
    case "traLoiMoi": return r.bang(now, (s) => answerInvite(s, me, m.bang, m.nhan, now));
    case "duyetDon": return r.bang(now, (s) => answerRequest(s, me, m.ai, m.nhan, now));
    case "moiVao": return r.invite(me, m.ten, now);
    case "datChuc": return r.bang(now, (s) => setRole(s, me, m.ai, m.chuc));
    case "nhuongChuc": return r.bang(now, (s) => transferLeader(s, me, m.ai));
    case "duoi": return r.bang(now, (s) => kickMember(s, me, m.ai));
    case "roiBang": return r.bang(now, (s) => leaveGuild(s, me, now));
    case "tanBang": return r.bang(now, (s) => disbandGuild(s, me));
    case "nhoGiup": return r.askHelp(me, m.ct as BuildingId, now);
    case "giup": return r.help(me, m.viec, now);
    case "noi": return r.talk(me, m.kenh, m.chu, now);
    case "hoiQuan": return r.gather(me, m.doi, m.muc, m.phut, now);
    case "gopQuan": return r.joinRally(me, m.doi, m.id, now);
    case "rutHoi": return r.quitRally(me, m.id, now);
    case "mucThu": return r.setRate(me, m.diem, m.phan, now);
  }
}
