import { NO_MODS, type Fighter, type Mods } from "./combat";
import { CONFIG } from "./config";
import { createRng } from "./rng";

export const STANCE_IDS = ["cuong", "nhu", "xao"] as const;
export type StanceId = (typeof STANCE_IDS)[number];
export type Stances = [StanceId, StanceId, StanceId];

/** Cương phá Xảo, Xảo lừa Nhu, Nhu hóa Cương. */
export const STANCES: Record<StanceId, { ten: string; khac: StanceId; moTa: string }> = {
  cuong: { ten: "Cương", khac: "xao", moTa: "Sức mạnh phá mưu mẹo" },
  nhu: { ten: "Nhu", khac: "cuong", moTa: "Mềm mại hóa sức mạnh" },
  xao: { ten: "Xảo", khac: "nhu", moTa: "Mưu mẹo lừa mềm mại" },
};

export const DUEL = {
  /** Thời gian chọn thế */
  pickMs: 15_000,
  /** Người thắng được thêm chừng này công cho trận đó */
  attack: 0.05,
} as const;

export interface DuelSide {
  id: number;
  the: Stances | null;
  /** Hệ thống chọn thay */
  may: boolean;
}

/**
 * Một lần luận võ, mở ra lúc hai quân bắt đầu đánh nhau. Trận không chờ: quân vẫn đánh trong lúc hai bên chọn thế.
 * Bên đầu là bên yếu hơn, được mời thách đấu: chốt ba thế là thách, hết giờ mà không chốt thì bỏ qua.
 */
export interface Duel {
  ben: [DuelSide, DuelSide];
  /** Hạn chọn thế. Đã có lời thách mà bên kia chưa chọn thì hệ thống chọn thay */
  han: number;
  /** Hạt giống của máy chủ. Lộ ra thì đoán được lựa chọn thay, nên không bao giờ gửi cho ai */
  hat: number;
  /** Giờ kết thúc, null = đang chọn. Kết thúc mà bên yếu chưa có thế nào tức là không thách */
  xong: number | null;
}

export type DuelError = "tu_thach_minh" | "khong_yeu_hon" | "khong_trong_luan_vo" | "sai_the" | "da_chon" | "het_gio";

export interface Challenger {
  id: number;
  /** Sức quân, lấy từ duelPower */
  suc: number;
}

/** Sức một đạo quân, để so ai yếu hơn. Suy từ công thức trận đánh: hai bên bằng số này thì đánh nhau gần như hòa. */
export const duelPower = (f: Fighter): number =>
  (f.n * Math.sqrt(f.n) * Math.sqrt(Math.sqrt(f.n)) * f.cong * f.thu * f.mau * (1 + (f.tk * f.toc) / CONFIG.combat.rageFull)) / (1 - Math.min(CONFIG.combat.maxReduction, f.giam));

export function startDuel(thach: Challenger, nhan: Challenger, now: number, hat: number): Duel | DuelError {
  if (thach.id === nhan.id) return "tu_thach_minh";
  if (!(thach.suc <= nhan.suc)) return "khong_yeu_hon";
  return { ben: [{ id: thach.id, the: null, may: false }, { id: nhan.id, the: null, may: false }], han: now + DUEL.pickMs, hat, xong: null };
}

/** Chạy tới giờ now. Trả về true nếu vừa kết thúc, có luận võ hay bỏ qua thì xem duelResult. Ngủ bao lâu rồi thức dậy kết quả cũng như nhau. */
export function advanceDuel(d: Duel, now: number): boolean {
  if (d.xong !== null || now < d.han) return false;
  const [thach, nhan] = d.ben;
  if (thach.the && !nhan.the) {
    const rng = createRng(d.hat), the = () => STANCE_IDS[Math.floor(rng() * 3)]!;
    nhan.the = [the(), the(), the()];
    nhan.may = true;
  }
  d.xong = d.han;
  return true;
}

/** Giờ cần đánh thức máy chủ, null nếu đã xong. */
export const duelNextEvent = (d: Duel): number | null => (d.xong === null ? d.han : null);

export const isStances = (x: unknown): x is Stances => Array.isArray(x) && x.length === 3 && x.every((s) => STANCE_IDS.includes(s));

/** Chốt ba thế, chốt rồi không đổi được. Cả hai cùng chốt thì phân thắng bại ngay. */
export function pickStances(d: Duel, id: number, the: unknown, now: number): DuelError | null {
  const b = d.ben.find((s) => s.id === id);
  if (!b) return "khong_trong_luan_vo";
  if (!isStances(the)) return "sai_the";
  advanceDuel(d, now);
  if (b.the && !b.may) return "da_chon";
  if (d.xong !== null) return "het_gio";
  b.the = [...the];
  if (d.ben.every((s) => s.the)) d.xong = now;
  return null;
}

export type Clash = 1 | 0 | -1;
/** Một hiệp, nhìn từ bên a: 1 thắng, -1 thua, 0 hòa. */
export const clash = (a: StanceId, b: StanceId): Clash => (a === b ? 0 : STANCES[a].khac === b ? 1 : -1);

export interface DuelResult {
  /** Ba hiệp, nhìn từ bên đầu */
  hiep: [Clash, Clash, Clash];
  /** Số hiệp thắng của mỗi bên */
  diem: [number, number];
  /** Ai thắng nhiều hiệp hơn thì thắng. Bằng nhau là hòa (null), không ai được thưởng */
  thang: number | null;
}

function judge([a, b]: Duel["ben"]): DuelResult {
  const hiep = a.the!.map((t, i) => clash(t, b.the![i]!)) as DuelResult["hiep"];
  const diem: [number, number] = [hiep.filter((h) => h > 0).length, hiep.filter((h) => h < 0).length];
  return { hiep, diem, thang: diem[0] === diem[1] ? null : diem[0] > diem[1] ? a.id : b.id };
}

/** Kết quả, null nếu chưa xong hoặc không ai thách. */
export const duelResult = (d: Duel): DuelResult | null => (d.xong === null || !d.ben[0].the ? null : judge(d.ben));

/** Phần thưởng của người này cho trận đang đánh. */
export const duelMods = (d: Duel, id: number): Mods => ({ ...NO_MODS, cong: duelResult(d)?.thang === id ? DUEL.attack : 0 });

/** Kết quả nhìn từ một bên, để ghi vào báo cáo trận. */
export interface DuelNote { thang: boolean | null; ta: Stances; dich: Stances }
export function duelNote(d: Duel, id: number): DuelNote | null {
  const r = duelResult(d), [a, b] = d.ben[0].id === id ? d.ben : [d.ben[1], d.ben[0]];
  return r && { thang: r.thang === null ? null : r.thang === id, ta: a.the!, dich: b.the! };
}

export interface DuelSideView {
  id: number;
  /** Đã chốt chưa. Chọn gì thì giấu tới khi xong */
  daChon: boolean;
  the: Stances | null;
  may: boolean;
}
/** Phần được gửi cho một người. Người trong cuộc luôn thấy mình ở bên đầu. */
export interface DuelView {
  /** Bên được mời thách đấu */
  thach: number;
  ben: [DuelSideView, DuelSideView];
  han: number;
  xong: number | null;
  ket: DuelResult | null;
}

/** Đúng những gì người này được thấy: thế của mình, còn thế của người khác thì đợi tới khi xong. */
export function duelView(d: Duel, viewerId: number): DuelView {
  const ben: Duel["ben"] = d.ben[1].id === viewerId ? [d.ben[1], d.ben[0]] : d.ben;
  const view = (b: DuelSide): DuelSideView => {
    const lo = d.xong !== null || b.id === viewerId;
    return { id: b.id, daChon: !!b.the, the: lo && b.the ? [...b.the] : null, may: lo && b.may };
  };
  return { thach: d.ben[0].id, ben: [view(ben[0]), view(ben[1])], han: d.han, xong: d.xong, ket: duelResult(d) && judge(ben) };
}
