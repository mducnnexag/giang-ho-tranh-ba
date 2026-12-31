import { NO_MODS, addMods, type Mods, type Spell } from "./combat";
import type { SectId } from "./config";

export type HeroId = "thach_tam" | "moc_an" | "duong_lac_vu" | "duong_tieu_mach" | "bach_lo" | "han_phong" | "a_tuu" | "to_diep";

/** Tuyệt kỹ, tung cùng lúc với tuyệt kỹ của phái. Số ghi ở đây là của cấp 30. */
export interface HeroSkill extends Spell {
  name: string;
  about: string;
}
/** Bị động. `mods` là mức ở cấp 30. */
export interface HeroPassive {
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
  skill: HeroSkill;
  passives: readonly [HeroPassive, HeroPassive];
}

const skill = (name: string, about: string, s: Partial<Spell>): HeroSkill => ({ name, about, danh: 0, hoi: 0, minh: {}, dich: {}, giay: 0, ...s });

/** Tên tạm, tự đặt. Tra trùng lại trước khi công bố. */
export const HEROES: Record<HeroId, HeroInfo> = {
  thach_tam: {
    name: "Thạch Tâm", sect: "thieu_lam", style: "Đứng mũi chịu sào, đánh càng lâu càng lợi.",
    skill: skill("Chuông Đồng Hộ Thể", "Đánh một đòn, rồi vận công che cho cả đội.", { danh: 0.8, minh: { giam: 0.09 }, giay: 10 }),
    passives: [{ name: "Thân Đá", about: "Khó bị đánh lui.", mods: { thu: 0.04 } }, { name: "Tâm Lặng", about: "Gặp đòn hiểm không rối.", mods: { giam: 0.025 } }],
  },
  moc_an: {
    name: "Mộc An", sect: "thieu_lam", style: "Giữ người, hợp dẹp trại dài ngày.",
    skill: skill("Trà Thiền Hồi Khí", "Kéo người vừa ngã trở lại đội hình.", { hoi: 0.035 }),
    passives: [{ name: "Gốc Rễ Bền", about: "Dẻo dai hơn người thường.", mods: { mau: 0.045 } }, { name: "Hơi Thở Dài", about: "Nội lực đầy nhanh hơn.", mods: { noiLuc: 0.18 } }],
  },
  duong_lac_vu: {
    name: "Đường Lạc Vũ", sect: "duong_mon", style: "Dồn sát thương vào một đòn lớn.",
    skill: skill("Mưa Kim Rơi", "Phóng một trận mưa ám khí.", { danh: 2.2 }),
    passives: [{ name: "Tay Không Run", about: "Ra đòn chắc và chuẩn.", mods: { cong: 0.035 } }, { name: "Kim Tẩm Dược", about: "Tuyệt kỹ của phái ngấm đau hơn.", mods: { tuyetKy: 0.6 } }],
  },
  duong_tieu_mach: {
    name: "Đường Tiểu Mạch", sect: "duong_mon", style: "Quấy rối, làm quân địch đánh trượt.",
    skill: skill("Khói Mù Giăng Lối", "Tung khói, quân địch đánh yếu đi.", { danh: 0.5, dich: { cong: -0.1 }, giay: 10 }),
    passives: [{ name: "Túi Đồ Nghề", about: "Nội lực đầy nhanh hơn.", mods: { noiLuc: 0.18 } }, { name: "Mắt Lanh", about: "Tìm ra chỗ hở.", mods: { cong: 0.035 } }],
  },
  bach_lo: {
    name: "Bạch Lộ", sect: "con_lon", style: "Đi nhanh nhất, hợp chặn đường và rút lui.",
    skill: skill("Cánh Cò Lướt Tuyết", "Lướt vào đánh một đòn rồi tản ra.", { danh: 1.1, minh: { giam: 0.06 }, giay: 8 }),
    passives: [{ name: "Chân Không Dấu", about: "Cả đội đi nhanh hơn.", mods: { toc: 0.12 } }, { name: "Đón Gió", about: "Mượn đà mà đánh.", mods: { cong: 0.045 } }],
  },
  han_phong: {
    name: "Hàn Phong", sect: "con_lon", style: "Phá thế thủ, mở đường cho cả đội.",
    skill: skill("Gió Buốt Ngàn Non", "Đánh một đòn, quân địch thủ kém đi.", { danh: 0.8, dich: { thu: -0.07 }, giay: 10 }),
    passives: [{ name: "Lưỡi Băng", about: "Đòn nào cũng sắc.", mods: { cong: 0.04 } }, { name: "Áo Tuyết", about: "Hơi lạnh cản bớt đòn đánh.", mods: { thu: 0.03 } }],
  },
  a_tuu: {
    name: "Lữ khách A Tửu", sect: null, style: "Dễ dùng, hợp với mọi đạo quân.",
    skill: skill("Say Quyền Vô Định", "Đánh loạn một hồi, không ai đoán được.", { danh: 1.9 }),
    passives: [{ name: "Hơi Men", about: "Càng say đánh càng mạnh.", mods: { cong: 0.04 } }, { name: "Đi Mãi Quen Chân", about: "Đi nhanh hơn và bền sức hơn.", mods: { toc: 0.05, mau: 0.02 } }],
  },
  to_diep: {
    name: "Nữ y Tô Diệp", sect: null, style: "Theo đội cứu người, trận nào cũng đỡ hao.",
    skill: skill("Kim Châm Độ Mệnh", "Châm cứu ngay giữa trận, kéo người ngã đứng dậy.", { hoi: 0.045 }),
    passives: [{ name: "Thuốc Lá Rừng", about: "Cả đội khỏe hơn.", mods: { mau: 0.04 } }, { name: "Băng Bó Sẵn", about: "Vết thương nhẹ đi.", mods: { giam: 0.025 } }],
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
export const expToNext = (cap: number): number => cap * (40 + 4 * cap);

/** Cộng kinh nghiệm, lên cấp nếu đủ. Tới cấp 30 thì phần dư bỏ đi. */
export function addExp(h: OwnedHero, amount: number): void {
  h.kinhNghiem += amount;
  while (h.cap < HERO_MAX_LEVEL && h.kinhNghiem >= expToNext(h.cap)) h.kinhNghiem -= expToNext(h.cap++);
  if (h.cap >= HERO_MAX_LEVEL) h.kinhNghiem = 0;
}

const scaled = (m: Readonly<Partial<Mods>>, k: number): Partial<Mods> => {
  const out: Partial<Mods> = {};
  for (const id in m) out[id as keyof Mods] = m[id as keyof Mods]! * k;
  return out;
};

/** Hai bị động ở cấp này. `share`: phần được hưởng. */
export const passivesAt = (h: Fielded, share = 1): Mods[] => HEROES[h.id].passives.map((p) => ({ ...NO_MODS, ...scaled(p.mods, heroScale(h.cap) * share) }));

/** Tuyệt kỹ ở cấp này. */
export function spellAt(h: Fielded): Spell {
  const { danh, hoi, minh, dich, giay } = HEROES[h.id].skill, k = heroScale(h.cap);
  return { danh: danh * k, hoi: hoi * k, minh: scaled(minh, k), dich: scaled(dich, k), giay };
}

/** Một người không giữ được cả hai vai: khi đó chỉ tính vai chủ tướng. */
const companion = (chuTuong: Fielded | null, dongHanh: Fielded | null) => (dongHanh?.id === chuTuong?.id ? null : dongHanh);

/** Bị động của cả đạo quân: chủ tướng cho đủ, người đồng hành cho một nửa. */
export function heroMods(chuTuong: Fielded | null, dongHanh: Fielded | null): Mods {
  const aide = companion(chuTuong, dongHanh);
  return addMods(...(chuTuong ? passivesAt(chuTuong) : []), ...(aide ? passivesAt(aide, COMPANION_SHARE) : []));
}

/** Tuyệt kỹ của cả hai người, ai cũng cho đủ. */
export const heroSpells = (chuTuong: Fielded | null, dongHanh: Fielded | null): Spell[] =>
  [chuTuong, companion(chuTuong, dongHanh)].filter((h) => h !== null).map(spellAt);
