import { NO_MODS, type Mods } from "./combat";

export const MERIDIAN_IDS = ["cong", "thu", "hanh"] as const;
export type MeridianId = (typeof MERIDIAN_IDS)[number];

/** Tác dụng riêng, không quy về Mods được. Đều là tỷ lệ, mặc định 0. */
export interface MeridianPerks {
  /** Y Quán chữa nhanh hơn: thời gian chữa chia cho (1 + chuaThuong) */
  chuaThuong: number;
  /** Trúng bẫy mất ít quân hơn: phần quân mất vì bẫy nhân với (1 - giamBay) */
  giamBay: number;
}

export interface Acupoint {
  ten: string;
  /** Số điểm để đầy. Huyệt trước đầy thì huyệt sau mới mở */
  toiDa: number;
  /** Phần cộng cho mỗi điểm */
  mods: Readonly<Partial<Mods>>;
  perks?: Readonly<Partial<MeridianPerks>>;
}

/** Tên huyệt có thật trong y học cổ truyền. Tác dụng trong game thì tự đặt. */
export const MERIDIANS: Record<MeridianId, { ten: string; moTa: string; huyet: readonly Acupoint[] }> = {
  cong: {
    ten: "Công", moTa: "Đánh mạnh, tuyệt kỹ tới sớm.",
    huyet: [
      { ten: "Lao Cung", toiDa: 3, mods: { cong: 0.006 } },
      { ten: "Hợp Cốc", toiDa: 3, mods: { noiLuc: 0.03 } },
      { ten: "Khúc Trì", toiDa: 3, mods: { cong: 0.006 } },
      { ten: "Kiên Tỉnh", toiDa: 2, mods: { tuyetKy: 0.05 } },
      { ten: "Bách Hội", toiDa: 1, mods: { cong: 0.012 } },
    ],
  },
  thu: {
    ten: "Thủ", moTa: "Đứng vững, người bị thương mau lành.",
    huyet: [
      { ten: "Quan Nguyên", toiDa: 3, mods: { mau: 0.006 } },
      { ten: "Khí Hải", toiDa: 3, mods: { thu: 0.006 } },
      { ten: "Chiên Trung", toiDa: 3, mods: { mau: 0.006 } },
      { ten: "Đại Chùy", toiDa: 2, mods: { giam: 0.006 } },
      { ten: "Thần Khuyết", toiDa: 1, mods: { thu: 0.006 }, perks: { chuaThuong: 0.2 } },
    ],
  },
  hanh: {
    ten: "Hành", moTa: "Đi nhanh, tránh được bẫy.",
    huyet: [
      { ten: "Dũng Tuyền", toiDa: 3, mods: { toc: 0.012 } },
      { ten: "Thái Xung", toiDa: 3, mods: { noiLuc: 0.03 } },
      { ten: "Túc Tam Lý", toiDa: 3, mods: { toc: 0.012, mau: 0.003 } },
      { ten: "Phong Trì", toiDa: 2, mods: { cong: 0.006 } },
      { ten: "Ủy Trung", toiDa: 1, mods: { toc: 0.02 }, perks: { giamBay: 0.5 } },
    ],
  },
};

export const MERIDIAN = {
  /** Nhiều nhất chừng này điểm: đầy một nhánh và hơn nửa nhánh nữa */
  points: 20,
  /** Tẩy điểm miễn phí, hai lần cách nhau ít nhất chừng này */
  resetMs: 7 * 24 * 3_600_000,
} as const;

/** Số điểm đã dồn vào mỗi nhánh. Huyệt mở tuần tự nên chỉ cần nhớ tổng của nhánh. */
export type MeridianPoints = Record<MeridianId, number>;
export interface MeridianState extends MeridianPoints {
  /** Giờ tẩy điểm lần gần nhất, null = chưa tẩy lần nào */
  tay: number | null;
}
export const newMeridians = (): MeridianState => ({ cong: 0, thu: 0, hanh: 0, tay: null });

export type MeridianError = "sai_nhanh" | "sai_so_diem" | "nhanh_day" | "het_diem" | "chua_dung_diem" | "chua_toi_han_tay";

/** Mỗi cấp Tổng Đàn và mỗi cấp Tàng Kinh Các cho một điểm. */
export const meridianPoints = (capTongDan: number, capTangKinh: number): number => Math.min(MERIDIAN.points, capTongDan + capTangKinh);
export const branchMax = (n: MeridianId): number => MERIDIANS[n].huyet.reduce((s, h) => s + h.toiDa, 0);
export const usedPoints = (st: Readonly<MeridianPoints>): number => st.cong + st.thu + st.hanh;

/** Từng huyệt của một nhánh đang có mấy điểm, đã mở chưa. */
export function acupoints(n: MeridianId, diem: number): { huyet: Acupoint; diem: number; mo: boolean }[] {
  let con = diem, mo = true;
  return MERIDIANS[n].huyet.map((huyet) => {
    const r = { huyet, diem: Math.min(huyet.toiDa, con), mo };
    con -= r.diem;
    mo = r.diem === huyet.toiDa;
    return r;
  });
}

/** Dồn thêm điểm vào một nhánh. tongDiem lấy từ meridianPoints. */
export function addMeridian(st: MeridianState, nhanh: string, so: number, tongDiem: number): MeridianError | null {
  const n = MERIDIAN_IDS.find((k) => k === nhanh);
  if (!n) return "sai_nhanh";
  if (!Number.isInteger(so) || so < 1) return "sai_so_diem";
  if (st[n] + so > branchMax(n)) return "nhanh_day";
  if (usedPoints(st) + so > tongDiem) return "het_diem";
  st[n] += so;
  return null;
}

/** Từ giờ nào thì được tẩy điểm. 0 = được ngay. */
export const nextFreeReset = (st: MeridianState): number => (st.tay === null ? 0 : st.tay + MERIDIAN.resetMs);

export function resetMeridians(st: MeridianState, now: number): MeridianError | null {
  if (!usedPoints(st)) return "chua_dung_diem";
  if (now < nextFreeReset(st)) return "chua_toi_han_tay";
  st.cong = st.thu = st.hanh = 0;
  st.tay = now;
  return null;
}

export function meridianEffect(st: Readonly<MeridianPoints>): { mods: Mods; perks: MeridianPerks } {
  const mods: Mods = { ...NO_MODS }, perks: MeridianPerks = { chuaThuong: 0, giamBay: 0 };
  for (const n of MERIDIAN_IDS) for (const { huyet, diem } of acupoints(n, st[n])) {
    for (const k in huyet.mods) mods[k as keyof Mods] += huyet.mods[k as keyof Mods]! * diem;
    for (const k in huyet.perks) perks[k as keyof MeridianPerks] += huyet.perks[k as keyof MeridianPerks]! * diem;
  }
  return { mods, perks };
}
