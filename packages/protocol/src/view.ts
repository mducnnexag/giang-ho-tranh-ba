import { armyInArea, pointInArea, type Area, type Realm } from "@giang-ho/core";
import type { ArmyView, BaseView, Me, ServerMessage } from "./index";

/** Chọn ra đúng những gì một người được thấy. Dùng chung cho máy chủ thật và bản xem thử. */
export const meView = (r: Realm, id: number): Me => {
  const { name, sect, base } = r.players.get(id)!;
  return { id, name, sect, base };
};

export const baseView = (r: Realm, id: number): BaseView => {
  const p = r.players.get(id)!;
  return { id, name: p.name, sect: p.sect, x: p.base[0], z: p.base[1] };
};

const armyView = (r: Realm, id: number): ArmyView => {
  const a = r.armies.get(id)!, p = r.players.get(a.owner)!;
  return { ...a, name: p.name, sect: p.sect };
};

export function snapshot(r: Realm, me: number, area: Area | null): ServerMessage {
  return {
    t: "khuVuc",
    nha: [...r.players.values()].filter((p) => p.id === me || (area && pointInArea(p.base, area))).map((p) => baseView(r, p.id)),
    quan: [...r.armies.values()].filter((a) => a.owner === me || (area && armyInArea(a, area))).map((a) => armyView(r, a.id)),
  };
}

/** Phần thay đổi mà người này cần biết, null nếu không có gì. */
export function difference(r: Realm, me: number, area: Area | null, armies: Iterable<number>, bases: Iterable<number>): ServerMessage | null {
  const quan: ArmyView[] = [], xoa: number[] = [], nha: BaseView[] = [];
  for (const id of armies) {
    const a = r.armies.get(id);
    if (a && (a.owner === me || (area && armyInArea(a, area)))) quan.push(armyView(r, id));
    else xoa.push(id);
  }
  for (const id of bases) if (area && pointInArea(r.players.get(id)!.base, area)) nha.push(baseView(r, id));
  if (!quan.length && !xoa.length && !nha.length) return null;
  return { t: "thayDoi", ...(nha.length && { nha }), ...(quan.length && { quan }), ...(xoa.length && { xoa }) };
}
