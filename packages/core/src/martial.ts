import { NO_MODS, addMods, type Mods } from "./combat";
import { CONFIG, SECTS, SECT_IDS, type SectId } from "./config";
import { createRng } from "./rng";

/** Nội công 1 ô, chiêu thức 2 ô, khinh công 1 ô. */
export type MartialKind = "noi" | "chieu" | "khinh";
export type MartialNature = "am" | "duong" | "hoa";
export type MartialTier = 1 | 2 | 3;

export const KIND_NAMES: Record<MartialKind, string> = { noi: "Nội công", chieu: "Chiêu thức", khinh: "Khinh công" };
export const NATURE_NAMES: Record<MartialNature, string> = { am: "Âm", duong: "Dương", hoa: "Hòa" };

/** Số mảnh để học, và cấp Tàng Kinh Các cần có. Tuyệt học do cướp được sách mới có, nên không đòi cấp. */
export const MARTIAL_TIERS: Record<MartialTier, { ten: string; manh: number; tangKinh: number }> = {
  1: { ten: "Nhập môn", manh: 10, tangKinh: 2 },
  2: { ten: "Thượng thừa", manh: 25, tangKinh: 5 },
  3: { ten: "Tuyệt học", manh: 30, tangKinh: 1 },
};

export const MARTIAL = {
  /** Số món cùng phái để cộng hưởng, và phần sát thương tuyệt kỹ được thêm */
  resonanceCount: 3,
  resonance: 0.3,
  /** Nội công Âm hoặc Dương đi với hai chiêu cùng tính */
  harmony: 0.08,
  /** Người đồng hành cho chừng này phần võ học, giống bị động của hiệp khách */
  companion: 0.5,
  /** Trại từ cấp này mới có mảnh, từ cấp campLevelHigh có cả mảnh Thượng thừa */
  campLevel: 6,
  campLevelHigh: 8,
  /** Khả năng trại rơi mảnh ở cấp campLevel, và mỗi cấp thêm */
  campChance: 0.3,
  campChancePerLevel: 0.1,
  /** Số mảnh mỗi lần nhận */
  fragments: { trai: 1, danh_son: 3, ky_nhan: 5 },
} as const;

export interface MartialInfo {
  ten: string;
  loai: MartialKind;
  /** null = tự do, không tính vào cộng hưởng */
  phai: SectId | null;
  tinh: MartialNature;
  bac: MartialTier;
  /** Một câu tả */
  moTa: string;
  mods: Readonly<Partial<Mods>>;
}

export const MARTIAL_IDS = [
  "hieu_chung", "de_dang", "truc_anh", "co_tam", "han_tung", "noan_nhat", "thao_duong", "huyen_mac",
  "dam_thuy", "dong_tru", "tao_diep", "da_vu", "hoi_thoa", "hoa_dien", "suong_nhan", "van_van", "pha_bang", "kinh_trap",
  "thien_giai", "mieu_anh", "co_nhan", "tra_ma", "lo_hoa", "nguyet_ha",
] as const;
export type MartialId = (typeof MARTIAL_IDS)[number];

/**
 * 24 món, tên tự đặt. Khinh công đều mang tính Hòa, vì luật thuận nghịch chỉ xét nội công với chiêu thức.
 * Sửa số ở đây thì chạy lại tools/sim/martial.ts.
 */
export const MARTIALS: Record<MartialId, MartialInfo> = {
  hieu_chung: { ten: "Hiểu Chung Tâm Pháp", loai: "noi", phai: "thieu_lam", tinh: "duong", bac: 1, moTa: "Thở theo tiếng chuông sớm, da thịt chắc dần.", mods: { giam: 0.05 } },
  de_dang: { ten: "Đề Đăng Thiền Công", loai: "noi", phai: "thieu_lam", tinh: "hoa", bac: 2, moTa: "Ngồi giữ một ngọn đèn không tắt.", mods: { mau: 0.05, thu: 0.05 } },
  truc_anh: { ten: "Trúc Ảnh Tâm Quyết", loai: "noi", phai: "duong_mon", tinh: "am", bac: 1, moTa: "Nín hơi như bóng trúc, dồn lực cho đòn sau.", mods: { cong: 0.01, noiLuc: 0.15 } },
  co_tam: { ten: "Cơ Tâm Quyết", loai: "noi", phai: "duong_mon", tinh: "hoa", bac: 2, moTa: "Lòng lặng như máy đã lên dây.", mods: { cong: 0.07, tuyetKy: 0.3 } },
  han_tung: { ten: "Hàn Tùng Tâm Pháp", loai: "noi", phai: "con_lon", tinh: "am", bac: 1, moTa: "Đứng như cây thông giữa gió tuyết.", mods: { thu: 0.05 } },
  noan_nhat: { ten: "Noãn Nhật Tâm Pháp", loai: "noi", phai: "con_lon", tinh: "duong", bac: 2, moTa: "Giữ chút nắng ấm trong lồng ngực.", mods: { cong: 0.03, noiLuc: 0.1 } },
  thao_duong: { ten: "Thảo Đường Dưỡng Khí", loai: "noi", phai: null, tinh: "hoa", bac: 1, moTa: "Phép dưỡng sinh nơi nhà cỏ, ai tập cũng được.", mods: { mau: 0.09 } },
  huyen_mac: { ten: "Huyền Mặc Tàn Kinh", loai: "noi", phai: null, tinh: "am", bac: 3, moTa: "Cuốn kinh mực đen rách nửa, đọc trong tối mới hiểu.", mods: { cong: 0.04, mau: 0.035 } },

  dam_thuy: { ten: "Đảm Thủy Quyền", loai: "chieu", phai: "thieu_lam", tinh: "duong", bac: 1, moTa: "Quyền của người gánh nước lên chùa.", mods: { mau: 0.045 } },
  dong_tru: { ten: "Đồng Trụ Chưởng", loai: "chieu", phai: "thieu_lam", tinh: "duong", bac: 2, moTa: "Một chưởng, một bước, như dựng cột đồng.", mods: { cong: 0.025, thu: 0.025 } },
  tao_diep: { ten: "Tảo Diệp Côn", loai: "chieu", phai: "thieu_lam", tinh: "am", bac: 1, moTa: "Côn quét lá sân chùa, thủ nhiều hơn công.", mods: { thu: 0.045 } },
  da_vu: { ten: "Dạ Vũ Ngân Châm", loai: "chieu", phai: "duong_mon", tinh: "am", bac: 1, moTa: "Kim bạc rơi như mưa đêm.", mods: { cong: 0.02, tuyetKy: 0.3 } },
  hoi_thoa: { ten: "Hồi Phong Thoa", loai: "chieu", phai: "duong_mon", tinh: "am", bac: 2, moTa: "Con thoi thép bay đi rồi vòng lại.", mods: { cong: 0.035, tuyetKy: 0.17 } },
  hoa_dien: { ten: "Hỏa Diên Tiêu", loai: "chieu", phai: "duong_mon", tinh: "duong", bac: 1, moTa: "Tiêu gắn thuốc nổ, thả lên như diều.", mods: { cong: 0.045 } },
  suong_nhan: { ten: "Sương Nhận Kiếm", loai: "chieu", phai: "con_lon", tinh: "am", bac: 1, moTa: "Lưỡi kiếm mỏng như sương sớm.", mods: { cong: 0.03, noiLuc: 0.055 } },
  van_van: { ten: "Vấn Vân Kiếm", loai: "chieu", phai: "con_lon", tinh: "hoa", bac: 1, moTa: "Kiếm hỏi mây, không vội trả lời.", mods: { giam: 0.04, noiLuc: 0.1 } },
  pha_bang: { ten: "Phá Băng Kiếm", loai: "chieu", phai: "con_lon", tinh: "duong", bac: 2, moTa: "Nhát kiếm mở đường qua sông đóng băng.", mods: { cong: 0.022, noiLuc: 0.1 } },
  kinh_trap: { ten: "Kinh Trập Nhất Thức", loai: "chieu", phai: null, tinh: "duong", bac: 3, moTa: "Một chiêu như tiếng sấm đầu xuân.", mods: { cong: 0.035, tuyetKy: 0.28 } },

  thien_giai: { ten: "Thiên Giai Bộ", loai: "khinh", phai: "thieu_lam", tinh: "hoa", bac: 1, moTa: "Bước vững trên nghìn bậc đá.", mods: { toc: 0.04, thu: 0.045 } },
  mieu_anh: { ten: "Miêu Ảnh Bộ", loai: "khinh", phai: "duong_mon", tinh: "hoa", bac: 1, moTa: "Nhẹ như bóng mèo trên mái.", mods: { toc: 0.05, cong: 0.04 } },
  co_nhan: { ten: "Cô Nhạn Bộ", loai: "khinh", phai: "con_lon", tinh: "hoa", bac: 1, moTa: "Lướt đi như cánh nhạn lẻ đàn.", mods: { toc: 0.1, noiLuc: 0.09 } },
  tra_ma: { ten: "Trà Mã Hành Bộ", loai: "khinh", phai: null, tinh: "hoa", bac: 1, moTa: "Lối đi của phu trà đường núi, nhanh nhất giang hồ.", mods: { toc: 0.15 } },
  lo_hoa: { ten: "Lô Hoa Bộ", loai: "khinh", phai: null, tinh: "hoa", bac: 2, moTa: "Bay là là như bông lau, khó đánh trúng.", mods: { toc: 0.07, giam: 0.045 } },
  nguyet_ha: { ten: "Nguyệt Hạ Vô Thanh", loai: "khinh", phai: null, tinh: "hoa", bac: 3, moTa: "Đi dưới trăng không để lại tiếng.", mods: { toc: 0.1, mau: 0.045 } },
};

/** Bốn ô của một hiệp khách: nội công, chiêu một, chiêu hai, khinh công. */
export type MartialSlots = [noi: MartialId | null, chieu1: MartialId | null, chieu2: MartialId | null, khinh: MartialId | null];
export type SlotIndex = 0 | 1 | 2 | 3;
export const SLOT_KINDS: readonly [MartialKind, MartialKind, MartialKind, MartialKind] = ["noi", "chieu", "chieu", "khinh"];
const emptySlots = (): MartialSlots => [null, null, null, null];

export const martialMods = (id: MartialId): Mods => ({ ...NO_MODS, ...MARTIALS[id].mods });

export interface MartialEffect {
  mods: Mods;
  /** Phái đang cộng hưởng */
  congHuong: SectId | null;
  /** Nội công thuận tính với cả hai chiêu */
  thuanTinh: boolean;
  /** Nội công trái tính với cả hai chiêu: tẩu hỏa nhập ma. Đưa vào Part.tauHoa */
  tauHoa: boolean;
  /** Giải thích cho người chơi */
  ghiChu: string[];
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Gộp bốn ô thành phần cộng thêm, kèm các luật ghép. Ô trống không tính. */
export function martialEffect(slots: Readonly<MartialSlots>): MartialEffect {
  const ids = slots.filter((id) => id !== null);
  const mods = addMods(...ids.map(martialMods));
  const congHuong = SECT_IDS.find((s) => ids.filter((id) => MARTIALS[id].phai === s).length >= MARTIAL.resonanceCount) ?? null;
  const [noi, c1, c2] = slots.map((id) => id && MARTIALS[id].tinh);
  const lech = noi === "am" || noi === "duong" ? noi : null, trai = lech === "am" ? "duong" : "am";
  const thuanTinh = !!lech && c1 === lech && c2 === lech, tauHoa = !!lech && c1 === trai && c2 === trai;
  const ghiChu: string[] = [];
  if (tauHoa) {
    const b = CONFIG.combat.backfire;
    ghiChu.push(`Tẩu hỏa nhập ma: nội công ${NATURE_NAMES[lech]} trái với cả hai chiêu ${NATURE_NAMES[trai]}. Mỗi lần tung tuyệt kỹ có ${pct(b.chance)} khả năng tự mất ${pct(b.loss)} số quân lúc vào trận.`);
  }
  if (congHuong) {
    mods.tuyetKy += MARTIAL.resonance;
    ghiChu.push(`Cộng hưởng ${SECTS[congHuong].name}: tuyệt kỹ mạnh thêm ${pct(MARTIAL.resonance)}.`);
  }
  if (thuanTinh) {
    mods.cong += MARTIAL.harmony;
    ghiChu.push(`Thuận tính ${NATURE_NAMES[lech]}: công thêm ${pct(MARTIAL.harmony)}.`);
  }
  if (noi === "hoa") ghiChu.push("Nội công Hòa ghép được với mọi chiêu, không có thưởng thuộc tính.");
  return { mods, congHuong, thuanTinh, tauHoa, ghiChu };
}

/** Bốn ô sẽ ra sao nếu lắp (hoặc tháo, id = null) ở ô này. Giao diện dùng để báo trước. Món đang ở ô chiêu kia thì hai ô đổi chỗ. */
export function previewSlots(slots: Readonly<MartialSlots>, o: SlotIndex, id: MartialId | null): MartialSlots {
  const s: MartialSlots = [...slots], cu = id === null ? -1 : s.indexOf(id);
  if (cu >= 0) s[cu] = s[o];
  s[o] = id;
  return s;
}

/** Võ học của cả đạo quân: chủ tướng cho đủ, người đồng hành cho một nửa. Chỉ chủ tướng mới bị tẩu hỏa nhập ma. */
export function armyMartial(chuTuong: Readonly<MartialSlots> | null, dongHanh: Readonly<MartialSlots> | null): Pick<MartialEffect, "mods" | "tauHoa"> {
  const a = martialEffect(chuTuong ?? emptySlots()), b = martialEffect(dongHanh ?? emptySlots()).mods;
  for (const k in b) b[k as keyof Mods] *= MARTIAL.companion;
  return { mods: addMods(a.mods, b), tauHoa: a.tauHoa };
}

/** Võ học của một người chơi. */
export interface MartialState {
  hoc: MartialId[];
  /** Số mảnh đang có của món chưa học */
  manh: Partial<Record<MartialId, number>>;
  /** Ô của từng hiệp khách, theo mã hiệp khách. Chưa lắp gì thì không có tên */
  o: Record<string, MartialSlots>;
}
export const newMartialState = (): MartialState => ({ hoc: [], manh: {}, o: {} });
export const slotsOf = (st: MartialState, hiepKhach: string): MartialSlots => [...(st.o[hiepKhach] ?? emptySlots())];

export type MartialError =
  | "khong_co_mon"
  | "da_hoc"
  | "thieu_manh"
  | "tang_kinh_thap"
  | "chua_hoc"
  | "khong_co_hiep_khach"
  | "sai_o"
  | "sai_loai"
  | "dang_lap_noi_khac"
  | "o_trong";

export const isMartialId = (id: string): id is MartialId => Object.hasOwn(MARTIALS, id);
/** Hiệp khách nào đang dùng món này */
export const martialHolder = (st: MartialState, id: MartialId): string | null => Object.keys(st.o).find((h) => st.o[h]!.includes(id)) ?? null;

/** Học được chưa, chưa thì vì sao. */
export function learnError(st: MartialState, id: string, capTangKinh: number): MartialError | null {
  if (!isMartialId(id)) return "khong_co_mon";
  const b = MARTIAL_TIERS[MARTIALS[id].bac];
  if (st.hoc.includes(id)) return "da_hoc";
  if ((st.manh[id] ?? 0) < b.manh) return "thieu_manh";
  return capTangKinh < b.tangKinh ? "tang_kinh_thap" : null;
}

export function learnMartial(st: MartialState, id: string, capTangKinh: number): MartialError | null {
  const bad = learnError(st, id, capTangKinh);
  if (bad) return bad;
  st.hoc.push(id as MartialId);
  delete st.manh[id as MartialId];
  return null;
}

const isSlot = (o: number): o is SlotIndex => o === 0 || o === 1 || o === 2 || o === 3;

/** Lắp vào ô. hiepKhachCo: mã những hiệp khách người này đã mời về. Mỗi món chỉ một hiệp khách dùng tại một thời điểm. */
export function equipMartial(st: MartialState, hiepKhachCo: readonly string[], hiepKhach: string, o: number, id: string): MartialError | null {
  if (!isMartialId(id)) return "khong_co_mon";
  if (!hiepKhachCo.includes(hiepKhach)) return "khong_co_hiep_khach";
  if (!isSlot(o)) return "sai_o";
  if (!st.hoc.includes(id)) return "chua_hoc";
  if (MARTIALS[id].loai !== SLOT_KINDS[o]) return "sai_loai";
  if ((martialHolder(st, id) ?? hiepKhach) !== hiepKhach) return "dang_lap_noi_khac";
  st.o[hiepKhach] = previewSlots(slotsOf(st, hiepKhach), o, id);
  return null;
}

export function unequipMartial(st: MartialState, hiepKhach: string, o: number): MartialError | null {
  if (!isSlot(o)) return "sai_o";
  const s = slotsOf(st, hiepKhach);
  if (s[o] === null) return "o_trong";
  s[o] = null;
  if (s.some((x) => x !== null)) st.o[hiepKhach] = s; else delete st.o[hiepKhach];
  return null;
}

/** Nơi nhận mảnh: trại sơn tặc cấp cao, danh sơn, thưởng lớn của Kỳ Nhân, bí kíp mùa */
export type FragmentSource = "trai" | "danh_son" | "ky_nhan" | "bi_kip";
export interface Fragments { mon: MartialId; so: number }

const BOOKS = ["kinh_trap", "huyen_mac", "nguyet_ha"] as const satisfies readonly MartialId[];
/** Bí kíp của mùa này, đếm từ 0. Ba món Tuyệt học xoay vòng, và chỉ có qua đường này. */
export const seasonBook = (mua: number): MartialId => BOOKS[mua % BOOKS.length]!;

/**
 * Lần này được mảnh gì, null = không có gì. Chỉ rơi mảnh của món chưa đủ, nên không bao giờ thừa.
 * n: với "trai" là cấp trại, với "bi_kip" là số thứ tự mùa. Bí kíp cho đủ mảnh ngay.
 */
export function dropFragments(st: MartialState, nguon: FragmentSource, seed: number, n = 0): Fragments | null {
  const thieu = (id: MartialId) => (st.hoc.includes(id) ? 0 : MARTIAL_TIERS[MARTIALS[id].bac].manh - (st.manh[id] ?? 0));
  if (nguon === "bi_kip") {
    const mon = seasonBook(n), so = thieu(mon);
    return so > 0 ? { mon, so } : null;
  }
  const rng = createRng(seed);
  if (nguon === "trai" && (n < MARTIAL.campLevel || rng() >= MARTIAL.campChance + MARTIAL.campChancePerLevel * (n - MARTIAL.campLevel))) return null;
  const caoNhat = nguon === "trai" && n < MARTIAL.campLevelHigh ? 1 : 2;
  const chon = MARTIAL_IDS.filter((id) => MARTIALS[id].bac <= caoNhat && thieu(id) > 0);
  const mon = chon[Math.floor(rng() * chon.length)];
  return mon ? { mon, so: Math.min(thieu(mon), MARTIAL.fragments[nguon]) } : null;
}

/** Cất mảnh vào kho. Đủ rồi thì phần dư bỏ đi. */
export function addFragments(st: MartialState, { mon, so }: Fragments): void {
  if (!st.hoc.includes(mon)) st.manh[mon] = Math.min(MARTIAL_TIERS[MARTIALS[mon].bac].manh, (st.manh[mon] ?? 0) + so);
}

/** Hết mùa: Tuyệt học chỉ dùng tới hết mùa, các món khác giữ nguyên. */
export function endMartialSeason(st: MartialState): void {
  for (const id of BOOKS) {
    const h = martialHolder(st, id);
    if (h) unequipMartial(st, h, st.o[h]!.indexOf(id));
    delete st.manh[id];
  }
  st.hoc = st.hoc.filter((id) => MARTIALS[id].bac < 3);
}
