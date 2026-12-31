import { CONFIG, SECTS, TROOPS, TROOP_IDS, type SectId, type TroopId } from "./config";

/**
 * Phần cộng thêm từ hiệp khách, võ học, kinh mạch, danh sơn... Mọi thứ làm quân mạnh lên đều quy về dạng này,
 * nên trận đánh không cần biết nó tới từ đâu. Đều là tỷ lệ: 0.05 = +5%. Mặc định 0.
 */
export interface Mods {
  cong: number;
  thu: number;
  mau: number;
  /** Tốc độ hành quân */
  toc: number;
  /** Giảm sát thương nhận vào */
  giam: number;
  /** Tốc độ tích nội lực */
  noiLuc: number;
  /** Sát thương tuyệt kỹ */
  tuyetKy: number;
}
export const NO_MODS: Readonly<Mods> = Object.freeze({ cong: 0, thu: 0, mau: 0, toc: 0, giam: 0, noiLuc: 0, tuyetKy: 0 });

export function addMods(...list: Readonly<Mods>[]): Mods {
  const s: Mods = { ...NO_MODS };
  for (const m of list) for (const k in s) s[k as keyof Mods] += m[k as keyof Mods];
  return s;
}

/** Số quân của một hệ theo 3 bậc: Ngoại môn, Nội môn, Chân truyền */
export type Tiers = [number, number, number];
/** Quân theo hệ và bậc, luôn là số nguyên không âm */
export type Troops = Record<TroopId, Tiers>;

export const noTroops = (): Troops => ({ quyen: [0, 0, 0], khinh: [0, 0, 0], am: [0, 0, 0] });
export const troopsOf = (he: TroopId, so: Readonly<Tiers>): Troops => ({ ...noTroops(), [he]: [...so] });
export const countTroops = (q: Troops): number => TROOP_IDS.reduce((s, h) => s + q[h][0] + q[h][1] + q[h][2], 0);
/** Cộng (hoặc trừ, với k = -1) b vào a. Không để số âm. */
export function addTroops(a: Troops, b: Troops, k = 1): void {
  for (const h of TROOP_IDS) for (let i = 0; i < 3; i++) a[h][i] = Math.max(0, a[h][i]! + k * b[h][i]!);
}

/** Tuyệt kỹ của hiệp khách, tung cùng lúc với tuyệt kỹ của phái. */
export interface Spell {
  /** Thêm chừng này nhịp đánh thường */
  danh: number;
  /** Kéo lại đội chừng này phần số quân đã mất */
  hoi: number;
  /** Cộng cho mình và cho địch (số âm là trừ) trong `giay` nhịp. Chỉ tính cong, thu, giam */
  minh: Partial<Mods>;
  dich: Partial<Mods>;
  giay: number;
}

/** Một nhóm quân của một người. Quân hội từ nhiều người thì có nhiều phần, phần đầu là người dẫn quân. */
export interface Part {
  sect: SectId | null;
  quan: Troops;
  mods: Readonly<Mods>;
  /** Tuyệt kỹ hiệp khách. Chỉ người dẫn quân được dùng */
  chieu?: readonly Spell[];
  /** Tẩu hỏa nhập ma: mỗi lần tung tuyệt kỹ có thể tự mất quân */
  tauHoa?: boolean;
}

/** Hiệu ứng tạm thời, còn chừng này nhịp */
export interface Effect {
  con: number;
  cong: number;
  thu: number;
  giam: number;
}

/** Trạng thái chiến đấu của một bên. Chỉ số đã gộp sẵn, vì thương vong chia đều nên tỷ lệ các bậc không đổi suốt trận. */
export interface Fighter {
  /** Số quân lúc vào trận */
  n0: number;
  /** Số quân còn lại, số thực */
  n: number;
  /** Nội lực, đủ 1000 thì tung tuyệt kỹ */
  noi: number;
  cong: number;
  thu: number;
  mau: number;
  /** Tỷ lệ quân của từng hệ, theo thứ tự TROOP_IDS */
  he: [number, number, number];
  giam: number;
  /** Kim Cang: mức giảm sát thương tối đa khi đã mất nhiều quân */
  kim: number;
  /** Tuyệt kỹ bằng bao nhiêu nhịp đánh thường */
  tk: number;
  /** Nội lực thêm mỗi nhịp */
  toc: number;
  /** Quân mất vì sơn tặc, vì giao tranh giữa đường, vì công thủ. Mỗi loại có tỷ lệ thương vong riêng */
  mat: [number, number, number];
  chieu: readonly Spell[];
  tauHoa: boolean;
  hieu: Effect[];
}

/** Nơi gây ra thương vong: trại sơn tặc, giữa đường, công thủ tổng đàn hay danh sơn */
export type Ground = 0 | 1 | 2;

export function makeFighter(parts: readonly Part[]): Fighter {
  const f: Fighter = { n0: 0, n: 0, noi: 0, cong: 0, thu: 0, mau: 0, he: [0, 0, 0], giam: 0, kim: 0, tk: 0, toc: 0, mat: [0, 0, 0], chieu: parts[0]?.chieu ?? [], tauHoa: !!parts[0]?.tauHoa, hieu: [] };
  const C = CONFIG.combat;
  for (const { sect, quan, mods } of parts) {
    TROOP_IDS.forEach((h, i) => {
      const t = TROOPS[h];
      quan[h].forEach((so, bac) => {
        const k = so * (1 + C.tierBonus * bac);
        f.n0 += so;
        f.he[i]! += so;
        f.cong += k * t.attack * (1 + mods.cong);
        f.thu += k * t.defense * (1 + mods.thu);
        f.mau += k * t.health * (1 + mods.mau);
        f.giam += so * mods.giam;
        f.toc += so * C.rage * (1 + mods.noiLuc);
        f.kim += so * (sect ? SECTS[sect].ironBody : 0);
        f.tk += so * (sect ? SECTS[sect].skill.power : C.banditSkill) * (1 + mods.tuyetKy);
      });
    });
  }
  f.n = f.n0;
  if (f.n0 > 0) {
    for (const k of ["cong", "thu", "mau", "giam", "toc", "kim", "tk"] as const) f[k] /= f.n0;
    for (let i = 0; i < 3; i++) f.he[i]! /= f.n0;
  }
  return f;
}

/** Hệ số khắc chế, tính trung bình theo tỷ lệ các hệ của hai bên. */
export function counter(a: Fighter, b: Fighter): number {
  let s = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const w = a.he[i]! * b.he[j]!;
    if (w) s += w * (TROOPS[TROOP_IDS[i]!].beats === TROOP_IDS[j] ? CONFIG.combat.advantage : TROOPS[TROOP_IDS[j]!].beats === TROOP_IDS[i] ? CONFIG.combat.disadvantage : 1);
  }
  return s;
}

const effect = (f: Fighter, k: "cong" | "thu" | "giam"): number => f.hieu.reduce((s, h) => s + h[k], 0);

/** Số quân bên b mất trong một nhịp đánh thường của a. Dùng căn bậc hai thay cho lũy thừa, để máy nào cũng ra đúng một số. */
export function hit(a: Fighter, b: Fighter): number {
  const p = Math.sqrt(a.n) * Math.sqrt(Math.sqrt(a.n));
  const iron = b.kim * Math.min(1, (1 - b.n / b.n0) / CONFIG.combat.ironBodyFull);
  const cong = a.cong * (1 + effect(a, "cong")), thu = b.thu * (1 + effect(b, "thu"));
  return CONFIG.combat.pace * p * (cong / thu) * (100 / b.mau) * counter(a, b) * (1 - iron) * (1 - Math.min(CONFIG.combat.maxReduction, b.giam + effect(b, "giam")));
}

export interface Blow {
  from: number;
  to: number;
  damage: number;
  /** Nhịp này có tung tuyệt kỹ */
  skill: boolean;
}

/**
 * Một nhịp của mọi trận đang diễn ra. Mọi đòn tính trên số quân ĐẦU nhịp rồi mới trừ, nên không ai được lợi vì ra tay trước.
 * pairs: ai đánh ai, mỗi bên ra tay đúng một lần. ground: quân bị mất tính vào loại thương vong nào.
 * roll: số ngẫu nhiên trong [0, 1) cho từng bên, chỉ dùng cho tẩu hỏa nhập ma.
 */
export function tick(fighters: ReadonlyMap<number, Fighter>, pairs: readonly { from: number; to: number; ground: Ground }[], roll: (id: number) => number = () => 1): Blow[] {
  const blows = pairs.map(({ from, to }) => {
    const a = fighters.get(from)!, one = hit(a, fighters.get(to)!);
    a.noi += a.toc;
    const skill = a.noi >= CONFIG.combat.rageFull;
    if (skill) a.noi -= CONFIG.combat.rageFull;
    return { from, to, damage: skill ? one * (1 + a.tk + a.chieu.reduce((s, c) => s + c.danh, 0)) : one, skill };
  });
  for (const f of fighters.values()) if (f.hieu.length) f.hieu = f.hieu.filter((h) => --h.con > 0);
  const lose = (f: Fighter, n: number, ground: Ground) => {
    const lost = Math.min(f.n, n);
    f.n -= lost;
    f.mat[ground] += lost;
  };
  blows.forEach(({ to, damage }, i) => lose(fighters.get(to)!, damage, pairs[i]!.ground));
  blows.forEach(({ from, to, skill }, i) => {
    const a = fighters.get(from)!, b = fighters.get(to)!;
    if (!skill || a.n < 1) return;
    for (const c of a.chieu) {
      if (c.hoi) {
        const back = (a.n0 - a.n) * c.hoi, all = a.n0 - a.n || 1;
        a.n += back;
        a.mat = a.mat.map((m) => m * (1 - back / all)) as Fighter["mat"];
      }
      const add = (f: Fighter, m: Partial<Mods>) => f.hieu.push({ con: c.giay, cong: m.cong ?? 0, thu: m.thu ?? 0, giam: m.giam ?? 0 });
      if (c.giay && Object.keys(c.minh).length) add(a, c.minh);
      if (c.giay && Object.keys(c.dich).length) add(b, c.dich);
    }
    if (a.tauHoa && roll(from) < CONFIG.combat.backfire.chance) lose(a, a.n0 * CONFIG.combat.backfire.loss, pairs[i]!.ground);
  });
  return blows;
}

export const defeated = (f: Fighter): boolean => f.n < 1;

/** Chia một số nguyên theo tỷ lệ, tổng luôn khớp (phần dư lớn nhất được làm tròn lên). */
export function share(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / sum), out = exact.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  for (const i of exact.map((_, i) => i).sort((a, b) => exact[b]! - out[b]! - (exact[a]! - out[a]!) || a - b)) {
    if (left <= 0) break;
    if (weights[i]! > 0) { out[i]!++; left--; }
  }
  return out;
}

export interface Casualties {
  /** Còn đứng, gồm cả bị thương nhẹ đã hồi lại */
  con: Troops;
  nhe: number;
  /** Trọng thương, đưa về Y Quán */
  nang: Troops;
  chet: Troops;
}

/** Hết trận: quân đã mất chia thành nhẹ, trọng thương và chết theo nơi đánh. Không ai biến mất: con + nang + chet = quân ban đầu. */
export function casualties(quan: Troops, f: Fighter): Casualties {
  const all = countTroops(quan), cells = TROOP_IDS.flatMap((h) => quan[h]);
  const lost = Math.min(all, Math.round((all * (f.n0 - Math.max(0, f.n))) / Math.max(1, f.n0)));
  const total = f.mat[0] + f.mat[1] + f.mat[2] || 1;
  let nang = 0, chet = 0;
  f.mat.forEach((m, g) => {
    nang += (lost * m * CONFIG.combat.wounds[g]!.nang) / total;
    chet += (lost * m * CONFIG.combat.wounds[g]!.chet) / total;
  });
  const back = (n: number[]): Troops => ({ quyen: [n[0]!, n[1]!, n[2]!], khinh: [n[3]!, n[4]!, n[5]!], am: [n[6]!, n[7]!, n[8]!] });
  const dead = share(Math.min(lost, Math.round(chet)), cells);
  const hurt = share(Math.min(lost - dead.reduce((a, b) => a + b, 0), Math.round(nang)), cells.map((c, i) => c - dead[i]!));
  const con = cells.map((c, i) => c - dead[i]! - hurt[i]!);
  return { con: back(con), nang: back(hurt), chet: back(dead), nhe: lost - [...dead, ...hurt].reduce((a, b) => a + b, 0) };
}
