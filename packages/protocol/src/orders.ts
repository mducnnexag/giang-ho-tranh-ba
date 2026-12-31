import { cancelUpgrade, heal, recruit, swapQuest, train, upgrade, type BuildingId, type CostumeId, type HeroId, type Muster, type Realm, type SeasonRuleId, type TitleId } from "@giang-ho/core";
import type { ErrorCode, OrderMessage } from "./index";

/** Thi hành một lệnh. Dùng chung cho máy chủ thật và bản chơi thử, nên hai bên luôn cùng một luật. */
export function applyOrder(r: Realm, me: number, m: OrderMessage, now: number): ErrorCode | null {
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
  }
}
