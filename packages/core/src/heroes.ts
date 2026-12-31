import { NO_MODS, addMods, type Mods } from "./combat";
import type { SectId } from "./config";

export type HeroId = "thach_tam" | "moc_an" | "duong_lac_vu" | "duong_tieu_mach" | "bach_lo" | "han_phong" | "a_tuu" | "to_diep";

/** Một tuyệt kỹ hay bị động. `mods` là mức ở cấp 30. */
export interface HeroTrait {
  name: string;
  about: string;
  mods: Readonly<Partial<Mods>>;
}

export interface HeroInfo {
  name: string;
  /** null = khách tự do. Phái nào cũng mời được mọi người */
  sect: SectId | null;
  /** Hợp với việc gì, một câu */
  style: string;
  /** Tung cùng lúc với tuyệt kỹ của phái. Đã quy ra mức trung bình cả trận, nên trận đánh chỉ cần cộng Mods */
  skill: HeroTrait;
  passives: readonly [HeroTrait, HeroTrait];
}

/** Tên tạm, tự đặt. Tra trùng lại trước khi công bố. */
export const HEROES: Record<HeroId, HeroInfo> = {
  thach_tam: {
    name: "Thạch Tâm", sect: "thieu_lam", style: "Đứng mũi chịu sào, đánh càng lâu càng lợi.",
    skill: { name: "Chuông Đồng Hộ Thể", about: "Vận công che cho cả đội.", mods: { giam: 0.035 } },
    passives: [{ name: "Thân Đá", about: "Khó bị đánh lui.", mods: { thu: 0.04 } }, { name: "Tâm Lặng", about: "Gặp đòn hiểm không rối.", mods: { giam: 0.025 } }],
  },
  moc_an: {
    name: "Mộc An", sect: "thieu_lam", style: "Giữ người, hợp dẹp trại dài ngày.",
    skill: { name: "Trà Thiền Hồi Khí", about: "Giúp cả đội lấy lại sức giữa trận.", mods: { mau: 0.035 } },
    passives: [{ name: "Gốc Rễ Bền", about: "Dẻo dai hơn người thường.", mods: { mau: 0.04 } }, { name: "Hơi Thở Dài", about: "Nội lực đầy nhanh hơn.", mods: { noiLuc: 0.2 } }],
  },
  duong_lac_vu: {
    name: "Đường Lạc Vũ", sect: "duong_mon", style: "Dồn sát thương vào một đòn lớn.",
    skill: { name: "Mưa Kim Rơi", about: "Phóng thêm một trận mưa ám khí.", mods: { tuyetKy: 0.28 } },
    passives: [{ name: "Tay Không Run", about: "Ra đòn chắc và chuẩn.", mods: { cong: 0.035 } }, { name: "Kim Tẩm Dược", about: "Tuyệt kỹ ngấm đau hơn.", mods: { tuyetKy: 0.2 } }],
  },
  duong_tieu_mach: {
    name: "Đường Tiểu Mạch", sect: "duong_mon", style: "Nhanh tay, tung tuyệt kỹ liên tục.",
    skill: { name: "Khói Mù Giăng Lối", about: "Tung khói, quân địch đánh trượt nhiều hơn.", mods: { giam: 0.03 } },
    passives: [{ name: "Túi Đồ Nghề", about: "Nội lực đầy nhanh hơn.", mods: { noiLuc: 0.22 } }, { name: "Mắt Lanh", about: "Tìm ra chỗ hở.", mods: { cong: 0.035 } }],
  },
  bach_lo: {
    name: "Bạch Lộ", sect: "con_lon", style: "Đi nhanh nhất, hợp chặn đường và rút lui.",
    skill: { name: "Cánh Cò Lướt Tuyết", about: "Lướt vào đánh thêm một đòn rồi tản ra.", mods: { tuyetKy: 0.25 } },
    passives: [{ name: "Chân Không Dấu", about: "Cả đội đi nhanh hơn.", mods: { toc: 0.12 } }, { name: "Đón Gió", about: "Mượn đà mà đánh.", mods: { cong: 0.04 } }],
  },
  han_phong: {
    name: "Hàn Phong", sect: "con_lon", style: "Phá thế thủ, mở đường cho cả đội.",
    skill: { name: "Gió Buốt Ngàn Non", about: "Đánh thêm một đòn lạnh thấu xương.", mods: { tuyetKy: 0.25 } },
    passives: [{ name: "Lưỡi Băng", about: "Đòn nào cũng sắc.", mods: { cong: 0.04 } }, { name: "Áo Tuyết", about: "Hơi lạnh cản bớt đòn đánh.", mods: { thu: 0.03 } }],
  },
  a_tuu: {
    name: "Lữ khách A Tửu", sect: null, style: "Dễ dùng, hợp với mọi đạo quân.",
    skill: { name: "Say Quyền Vô Định", about: "Đánh loạn thêm một hồi, không ai đoán được.", mods: { tuyetKy: 0.22 } },
    passives: [{ name: "Hơi Men", about: "Càng say đánh càng mạnh.", mods: { cong: 0.035 } }, { name: "Đi Mãi Quen Chân", about: "Đi nhanh hơn và bền sức hơn.", mods: { toc: 0.05, mau: 0.02 } }],
  },
  to_diep: {
    name: "Nữ y Tô Diệp", sect: null, style: "Theo đội cứu người, trận nào cũng đỡ hao.",
    skill: { name: "Kim Châm Độ Mệnh", about: "Châm cứu ngay giữa trận, kéo người ngã đứng dậy.", mods: { mau: 0.04 } },
    passives: [{ name: "Thuốc Lá Rừng", about: "Cả đội khỏe hơn.", mods: { mau: 0.035 } }, { name: "Băng Bó Sẵn", about: "Vết thương nhẹ đi.", mods: { giam: 0.02 } }],
  },
};
export const HERO_IDS = Object.keys(HEROES) as HeroId[];

export const HERO_MAX_LEVEL = 30;
/** Người đồng hành cho đủ tuyệt kỹ, còn bị động thì chỉ chừng này. */
export const COMPANION_SHARE = 0.5;
/** Cấp 1 có chừng này phần sức của cấp 30, rồi tăng đều. */
const FIRST_LEVEL = 0.4;

/** Hiệp khách đã mời về. kinhNghiem: phần đã có của cấp đang đứng. */
export interface OwnedHero {
  id: HeroId;
  cap: number;
  kinhNghiem: number;
}
/** Người ra trận, chỉ cần biết là ai và cấp mấy. */
export type Fielded = Pick<OwnedHero, "id" | "cap">;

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

const traitMods = (t: HeroTrait, k: number): Mods => {
  const out: Mods = { ...NO_MODS };
  for (const id in t.mods) out[id as keyof Mods] = t.mods[id as keyof Mods]! * k;
  return out;
};

/** Một tuyệt kỹ hay bị động ở cấp này cho bao nhiêu, dùng cho giao diện. */
export const traitAt = (t: HeroTrait, cap: number): Mods => traitMods(t, heroScale(cap));

/**
 * Phần cộng thêm của cả đạo quân: chủ tướng cho đủ, người đồng hành cho đủ tuyệt kỹ và một nửa bị động.
 * Một người không thể giữ cả hai vai: khi đó chỉ tính vai chủ tướng.
 */
export function heroMods(chuTuong: Fielded | null, dongHanh: Fielded | null): Mods {
  const of = (h: Fielded | null, share: number): Mods[] => {
    if (!h) return [];
    const { skill, passives } = HEROES[h.id], k = heroScale(h.cap);
    return [traitMods(skill, k), ...passives.map((p) => traitMods(p, k * share))];
  };
  return addMods(...of(chuTuong, 1), ...of(dongHanh?.id === chuTuong?.id ? null : dongHanh, COMPANION_SHARE));
}
