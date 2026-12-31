import { addMods, countTroops, defeated, makeFighter, tick, type Ground, type Part, type Tiers } from "./combat";
import { SECTS, TROOP_IDS, type TroopId } from "./config";
import { armyCapacity, type Economy } from "./economy";
import { heroMods, heroSpells, type Fielded, type HeroId } from "./heroes";
import { armyMartial, type MartialState } from "./martial";
import { meridianEffect, type MeridianState } from "./meridians";

/** Chọn quân cho một chuyến đi: một hệ, số người mỗi bậc, chủ tướng và người đồng hành. */
export interface Muster { he: TroopId; quan: Tiers; tuong: [HeroId | null, HeroId | null] }

/** Hệ đông người nhất ở nhà. Bằng nhau thì lấy hệ của phái mình. */
export function autoTroop(e: Economy): TroopId {
  const n = (h: TroopId) => e.quan[h].reduce((s, x) => s + x, 0);
  return [SECTS[e.phai].troop, ...TROOP_IDS].reduce((best, h) => (n(h) > n(best) ? h : best));
}

/** Người chơi không chọn thì lấy hệ đông nhất, bậc cao trước, và những hiệp khách mạnh nhất đang rảnh. */
export function autoMuster(e: Economy, busy: (id: HeroId) => boolean, he: TroopId = autoTroop(e)): Muster {
  let room = armyCapacity(e);
  const quan: Tiers = [0, 0, 0];
  for (const i of [2, 1, 0] as const) { quan[i] = Math.min(room, e.quan[he][i]); room -= quan[i]; }
  const free = e.hiepKhach.filter((x) => !busy(x.id)).sort((a, b) => b.cap - a.cap).map((x) => x.id);
  return { he, quan, tuong: [free[0] ?? null, free[1] ?? null] };
}

/** Phần mạnh thêm khi cặp này dẫn quân: hiệp khách, võ học của họ và kinh mạch. Trình duyệt cũng dùng để đánh thử cho đúng số. */
export function leadPower(p: { vo: MartialState; mach: MeridianState }, chu: Fielded | null, dong: Fielded | null): Required<Pick<Part, "mods" | "chieu" | "tauHoa">> {
  const vo = armyMartial((chu && p.vo.o[chu.id]) ?? null, (dong && p.vo.o[dong.id]) ?? null);
  return { mods: addMods(heroMods(chu, dong), vo.mods, meridianEffect(p.mach).mods), chieu: heroSpells(chu, dong), tauHoa: vo.tauHoa };
}

/** Đánh thử một trận một chọi một. Trả về bên a có thắng không và còn bao nhiêu phần quân (tính cả người chỉ bị thương nhẹ thì còn cao hơn). */
export function forecast(a: Part, b: Part, ground: Ground = 0): { thang: boolean; con: number } {
  if (!countTroops(a.quan)) return { thang: false, con: 0 };
  const fighters = new Map([[1, makeFighter([a])], [2, makeFighter([b])]]), pairs = [{ from: 1, to: 2, ground }, { from: 2, to: 1, ground }];
  const [x, y] = [fighters.get(1)!, fighters.get(2)!];
  for (let i = 0; i < 3600 && !defeated(x) && !defeated(y); i++) tick(fighters, pairs);
  return { thang: !defeated(x), con: Math.max(0, x.n / x.n0) };
}
