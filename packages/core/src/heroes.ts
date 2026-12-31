import type { SectId } from "./config";

/** Phần cộng thêm của một đạo quân, dạng tỷ lệ: 0.05 là thêm 5%. Không có gì thì bằng 0. */
export interface Mods {
  cong: number;
  thu: number;
  mau: number;
  /** Tốc độ hành quân */
  toc: number;
  /** Giảm sát thương nhận vào */
  giam: number;
  /** Nội lực đầy nhanh hơn */
  noiLuc: number;
  /** Sát thương tuyệt kỹ */
  tuyetKy: number;
}
export const MOD_IDS = ["cong", "thu", "mau", "toc", "giam", "noiLuc", "tuyetKy"] as const satisfies readonly (keyof Mods)[];
export const noMods = (): Mods => ({ cong: 0, thu: 0, mau: 0, toc: 0, giam: 0, noiLuc: 0, tuyetKy: 0 });

/** Tuyệt kỹ của hiệp khách, tung cùng lúc với tuyệt kỹ của phái khi nội lực đầy. Số ghi ở đây là của cấp 30. */
export interface HeroSkill {
  ten: string;
  moTa: string;
  /** Gây ngay sát thương bằng chừng này giây đánh thường */
  danh: number;
  /** Kéo lại đội chừng này phần số quân đã mất trong trận */
  hoi: number;
  /** Cộng tạm cho quân mình, trừ tạm của quân địch, trong `giay` giây */
  minh: Partial<Mods>;
  dich: Partial<Mods>;
  giay: number;
}

export interface Passive {
  ten: string;
  /** Mức ở cấp 30 */
  mods: Partial<Mods>;
}

export type HeroId = "thach_tam" | "moc_an" | "duong_lac_vu" | "duong_tieu_mach" | "bach_lo" | "han_phong" | "a_tuu" | "to_diep";

export interface HeroInfo {
  ten: string;
  /** null = khách tự do. Phái nào cũng mời được mọi người */
  phai: SectId | null;
  /** Hợp với việc gì, một câu */
  so: string;
  tuyetKy: HeroSkill;
  biDong: readonly [Passive, Passive];
}

const skill = (ten: string, moTa: string, s: Partial<HeroSkill>): HeroSkill => ({ ten, moTa, danh: 0, hoi: 0, minh: {}, dich: {}, giay: 0, ...s });

/** Tên tạm, tự đặt. Tra trùng lại trước khi công bố. */
export const HEROES: Record<HeroId, HeroInfo> = {
  thach_tam: {
    ten: "Thạch Tâm", phai: "thieu_lam", so: "Đứng mũi chịu sào, đánh lâu mới thấy lợi.",
    tuyetKy: skill("Chuông Đồng Hộ Thể", "Đánh một đòn và giảm sát thương nhận vào", { danh: 0.8, minh: { giam: 0.06 }, giay: 10 }),
    biDong: [{ ten: "Thân Đá", mods: { thu: 0.05 } }, { ten: "Tâm Lặng", mods: { giam: 0.03 } }],
  },
  moc_an: {
    ten: "Mộc An", phai: "thieu_lam", so: "Giữ người, hợp dẹp trại dài ngày.",
    tuyetKy: skill("Trà Thiền Hồi Khí", "Kéo người vừa ngã trở lại đội hình", { hoi: 0.02 }),
    biDong: [{ ten: "Gốc Rễ Bền", mods: { mau: 0.05 } }, { ten: "Hơi Thở Dài", mods: { noiLuc: 0.12 } }],
  },
  duong_lac_vu: {
    ten: "Đường Lạc Vũ", phai: "duong_mon", so: "Dồn sát thương vào một đòn lớn.",
    tuyetKy: skill("Mưa Kim Rơi", "Phóng một trận mưa ám khí", { danh: 2 }),
    biDong: [{ ten: "Tay Không Run", mods: { cong: 0.045 } }, { ten: "Kim Tẩm Dược", mods: { tuyetKy: 0.15 } }],
  },
  duong_tieu_mach: {
    ten: "Đường Tiểu Mạch", phai: "duong_mon", so: "Quấy rối, làm quân địch đánh trượt.",
    tuyetKy: skill("Khói Mù Giăng Lối", "Tung khói, quân địch đánh yếu đi", { danh: 0.6, dich: { cong: -0.06 }, giay: 10 }),
    biDong: [{ ten: "Túi Đồ Nghề", mods: { noiLuc: 0.12 } }, { ten: "Mắt Lanh", mods: { cong: 0.04 } }],
  },
  bach_lo: {
    ten: "Bạch Lộ", phai: "con_lon", so: "Đi nhanh nhất, hợp chặn đường và rút lui.",
    tuyetKy: skill("Cánh Cò Lướt Tuyết", "Lướt vào đánh nhanh rồi tản ra", { danh: 1.2, minh: { giam: 0.03 }, giay: 8 }),
    biDong: [{ ten: "Chân Không Dấu", mods: { toc: 0.12 } }, { ten: "Đón Gió", mods: { cong: 0.045 } }],
  },
  han_phong: {
    ten: "Hàn Phong", phai: "con_lon", so: "Phá giáp, mở đường cho cả đội.",
    tuyetKy: skill("Gió Buốt Ngàn Non", "Đánh một đòn và làm quân địch thủ kém đi", { danh: 0.8, dich: { thu: -0.05 }, giay: 10 }),
    biDong: [{ ten: "Lưỡi Băng", mods: { cong: 0.04 } }, { ten: "Áo Tuyết", mods: { thu: 0.03 } }],
  },
  a_tuu: {
    ten: "Lữ khách A Tửu", phai: null, so: "Dễ dùng, hợp với mọi đạo quân.",
    tuyetKy: skill("Say Quyền Vô Định", "Đánh loạn một hồi, không ai đoán được", { danh: 1.5 }),
    biDong: [{ ten: "Hơi Men", mods: { cong: 0.04 } }, { ten: "Đi Mãi Quen Chân", mods: { toc: 0.05, mau: 0.02 } }],
  },
  to_diep: {
    ten: "Nữ y Tô Diệp", phai: null, so: "Theo đội cứu người, đánh trận nào cũng đỡ hao.",
    tuyetKy: skill("Kim Châm Độ Mệnh", "Châm cứu ngay giữa trận, kéo người ngã trở lại", { hoi: 0.025 }),
    biDong: [{ ten: "Thuốc Lá Rừng", mods: { mau: 0.04 } }, { ten: "Băng Bó Sẵn", mods: { giam: 0.02 } }],
  },
};
export const HERO_IDS = Object.keys(HEROES) as HeroId[];

export const HERO_MAX_LEVEL = 30;
/** Người đồng hành cho chừng này phần bị động, còn tuyệt kỹ thì cho đủ. */
export const COMPANION_SHARE = 0.5;
/** Cấp 1 có chừng này phần sức của cấp 30, rồi tăng đều. */
const FIRST_LEVEL = 0.4;

/** Hiệp khách đã mời về. kinhNghiem: phần đã có của cấp đang đứng. */
export interface OwnedHero {
  id: HeroId;
  cap: number;
  kinhNghiem: number;
}

/** Phần sức so với cấp 30: cấp 1 là 0,4, cấp 30 là 1. */
export const heroScale = (cap: number): number =>
  FIRST_LEVEL + ((1 - FIRST_LEVEL) * (Math.min(HERO_MAX_LEVEL, Math.max(1, cap)) - 1)) / (HERO_MAX_LEVEL - 1);

/** Kinh nghiệm cần để từ cấp này lên cấp sau. */
export const expToNext = (cap: number): number => cap * (25 + cap);

/** Cộng kinh nghiệm, lên cấp nếu đủ. Tới cấp 30 thì phần dư bỏ đi. */
export function addExp(h: OwnedHero, amount: number): void {
  h.kinhNghiem += amount;
  while (h.cap < HERO_MAX_LEVEL && h.kinhNghiem >= expToNext(h.cap)) h.kinhNghiem -= expToNext(h.cap++);
  if (h.cap >= HERO_MAX_LEVEL) h.kinhNghiem = 0;
}

const scaled = (m: Partial<Mods>, k: number): Mods => {
  const out = noMods();
  for (const id of MOD_IDS) out[id] = (m[id] ?? 0) * k;
  return out;
};

export const addMods = (a: Mods, b: Partial<Mods>): Mods => {
  const out = noMods();
  for (const id of MOD_IDS) out[id] = a[id] + (b[id] ?? 0);
  return out;
};

type Fielded = Pick<OwnedHero, "id" | "cap">;

/** Một bị động ở cấp hiện tại, cho giao diện. */
export const passiveMods = (h: Fielded, which: 0 | 1): Mods => scaled(HEROES[h.id].biDong[which].mods, heroScale(h.cap));

/** Bị động của cả đạo quân: chủ tướng cho đủ, người đồng hành cho một nửa. */
export function heroMods(chuTuong: Fielded | null, dongHanh: Fielded | null): Mods {
  let out = noMods();
  for (const [h, share] of [[chuTuong, 1], [dongHanh, COMPANION_SHARE]] as const) {
    if (h) for (const p of HEROES[h.id].biDong) out = addMods(out, scaled(p.mods, heroScale(h.cap) * share));
  }
  return out;
}

/** Tuyệt kỹ ở cấp hiện tại. */
export function heroSkill(h: Fielded): HeroSkill {
  const s = HEROES[h.id].tuyetKy, k = heroScale(h.cap);
  return { ...s, danh: s.danh * k, hoi: s.hoi * k, minh: scaled(s.minh, k), dich: scaled(s.dich, k) };
}

/** Tuyệt kỹ của cả hai người, đều đủ 100%. Cùng một người thì chỉ tính một lần. */
export const heroSkills = (chuTuong: Fielded | null, dongHanh: Fielded | null): HeroSkill[] =>
  [chuTuong, dongHanh?.id === chuTuong?.id ? null : dongHanh].filter((h) => h !== null).map(heroSkill);
