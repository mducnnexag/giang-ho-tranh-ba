import {
  CONFIG, MARTIALS, MARTIAL_IDS, MERIDIAN, MERIDIAN_IDS, NO_MODS, branchMax, createRng, defeated, makeFighter, martialEffect, tick, troopsOf,
  type MartialKind, type MartialSlots, type MeridianPoints, type Mods, type SectId, type TroopId,
} from "../../packages/core/src";

/** Phần dùng chung của mô phỏng cân bằng và bài kiểm thử. */

const HE: Record<SectId, TroopId> = { thieu_lam: "quyen", duong_mon: "am", con_lon: "khinh" };

/** Mọi cách ghép đủ 4 ô. Đổi chỗ hai chiêu không tính là cách mới. */
export function allBuilds(): MartialSlots[] {
  const of = (k: MartialKind) => MARTIAL_IDS.filter((id) => MARTIALS[id].loai === k), chieu = of("chieu");
  return of("noi").flatMap((n) => chieu.flatMap((a, i) => chieu.slice(i + 1).flatMap((b) => of("khinh").map((k): MartialSlots => [n, a, b, k]))));
}

/** Mọi cách rải hết 20 điểm kinh mạch. */
export function allMeridians(): MeridianPoints[] {
  const out: MeridianPoints[] = [];
  for (let cong = 0; cong <= branchMax("cong"); cong++) for (let thu = 0; thu <= branchMax("thu"); thu++) {
    const hanh = MERIDIAN.points - cong - thu;
    if (hanh >= 0 && hanh <= branchMax("hanh")) out.push({ cong, thu, hanh });
  }
  return out;
}

export interface Power { mods: Mods; tauHoa: boolean }
export const powerOf = (s: MartialSlots): Power => martialEffect(s);

export function meanMods(list: readonly Mods[]): Mods {
  const m: Mods = { ...NO_MODS };
  for (const x of list) for (const k in m) m[k as keyof Mods] += x[k as keyof Mods] / list.length;
  return m;
}

const PAIRS = [{ from: 1, to: 2, ground: 1 }, { from: 2, to: 1, ground: 1 }] as const;
/** Quân mất tỷ lệ với (quân địch)^0,75, nên trong một trận hiệu của (quân)^1,75 hai bên gần như không đổi */
const mu = (n: number) => Math.max(0, n) ** 1.75, can = (x: number) => x ** (1 / 1.75);

/** Một trận tới cùng. Trả về số quân còn lại của hai bên. */
export function battle(sect: SectId, na: number, a: Power, nb: number, b: Mods, seed: number): [number, number] {
  const f = makeFighter([{ sect, quan: troopsOf(HE[sect], [na, 0, 0]), ...a }]), g = makeFighter([{ sect, quan: troopsOf(HE[sect], [nb, 0, 0]), mods: b }]);
  const all = new Map([[1, f], [2, g]]), rng = createRng(seed);
  for (let t = 0; t < 3600 && !defeated(f) && !defeated(g); t++) tick(all, PAIRS, rng);
  return [f.n, g.n];
}

/**
 * THƯỚC ĐO: hiệu quả = (quân của đối thủ) / (quân mình cần có để đánh hòa). 1,10 nghĩa là ít hơn khoảng 9% quân mà vẫn hòa.
 * Đối thủ có n quân, cùng phái, mang phần cộng `chuan`. Quân cần có tìm bằng cách đánh thử rồi sửa dần:
 * quân còn lại sau trận cho biết đang thừa hay thiếu bao nhiêu. Cách ghép tẩu hỏa nhập ma đánh nhiều lần rồi lấy trung bình.
 */
export function efficiency(sect: SectId, n: number, a: Power, chuan: Mods, { rounds = 3, seeds = 12 } = {}): number {
  let sum = 0;
  const times = a.tauHoa ? seeds : 1;
  for (let s = 0; s < times; s++) {
    let need = n;
    for (let r = 0; r < rounds; r++) {
      const [x, y] = battle(sect, need, a, n, chuan, s * 7919 + 1);
      need = x >= y ? can(mu(need) - mu(x)) : need * can(mu(n) / (mu(n) - mu(y)));
    }
    sum += n / need;
  }
  return sum / times;
}

/** Hiệu quả của từng cách so với mức trung bình của cả nhóm: 1 = đúng trung bình. */
export function relative(sect: SectId, n: number, list: readonly Power[], opt?: { rounds?: number; seeds?: number }): number[] {
  const chuan = meanMods(list.map((p) => p.mods)), e = list.map((p) => efficiency(sect, n, p, chuan, opt)), tb = e.reduce((s, x) => s + x, 0) / e.length;
  return e.map((x) => x / tb);
}

export const meridianName = (m: MeridianPoints): string => MERIDIAN_IDS.map((k) => m[k]).join("/");
export const backfireText = `${CONFIG.combat.backfire.chance * 100}% mất ${CONFIG.combat.backfire.loss * 100}% quân`;
