/** Lũy thừa bằng phép nhân liên tiếp, để trình duyệt và máy chủ ra đúng một số tới chữ số cuối. */
export function grow(base: number, times: number): number {
  let x = 1;
  for (let i = 0; i < times; i++) x *= base;
  return x;
}

/** Mọi con số của phần phát triển: công trình, tài nguyên, luyện quân, chữa thương, việc Kỳ Nhân. */
export const ECONOMY = {
  start: {
    resources: { luong: 800, go: 800, sat: 500 },
    /** Đệ tử Ngoại môn thuộc hệ của phái mình */
    troops: 600,
    /** 10 việc hướng dẫn, cộng 10 việc của ngày đầu */
    quests: 20,
  },
  build: {
    maxLevel: 10,
    /** Số thợ xây, và số việc xếp hàng chờ */
    builders: 2,
    queue: 2,
    /** Lên cấp L tốn: cost x hệ số công trình x costGrowth^(L-2) */
    cost: 120,
    costGrowth: 1.78,
    /** Sắt bằng chừng này số Lương */
    iron: 0.6,
    /** Lên cấp L mất: minutes x hệ số công trình x timeGrowth^(L-2) phút */
    minutes: 1.2,
    timeGrowth: 2.4,
  },
  produce: {
    /** Nhà sản xuất cấp L cho perHour x growth^(L-1) mỗi giờ */
    perHour: 180,
    growth: 1.42,
    /** Kho chứa bằng chừng này giờ sản lượng, cộng thêm một phần cố định */
    storageHours: 14,
    storageBase: 3000,
    /** Phần kho cất kín, kẻ địch phá được tổng đàn cũng không lấy được */
    safeShare: 0.25,
  },
  army: {
    /** Tổng Đàn đạt các cấp này thì có thêm một đạo quân */
    slotLevels: [1, 4, 8],
    /** Sức chứa một đạo quân = cấp Tổng Đàn x chừng này */
    perLevel: 600,
  },
  train: {
    /** Một lần luyện được nhiều nhất cấp Luyện Võ Trường x chừng này */
    batchPerLevel: 200,
    /** Mỗi cấp Luyện Võ Trường từ cấp 2 bớt chừng này thời gian */
    fasterPerLevel: 0.05,
  },
  heal: {
    /** Chỗ nằm = cấp Y Quán x chừng này */
    bedsPerLevel: 300,
    /** So với luyện mới */
    cost: 0.2,
    time: 0.3,
    fasterPerLevel: 0.05,
  },
  hero: {
    /** Danh Vọng để mời người thứ 1, 2, 3... */
    prices: [100, 200, 300, 400, 500, 600, 700, 800],
    /** Tửu Quán cấp 1, 2, 3... giữ được bao nhiêu hiệp khách */
    seats: [1, 2, 3, 4, 4, 5, 5, 6, 7, 8],
    /** Mỗi cấp Tàng Kinh Các từ cấp 2 cho thêm chừng này kinh nghiệm */
    studyPerLevel: 0.05,
  },
  quest: {
    perDay: 10,
    /** Cộng dồn tối đa, nên nghỉ 2 ngày không mất gì */
    maxStored: 30,
    /** Ngày mới tính theo giờ Việt Nam */
    timezoneHours: 7,
    /** Cứ chừng này việc thì có thưởng lớn */
    bigEvery: 10,
    /** Thưởng mỗi việc = chừng này giờ sản lượng ở cấp bằng cấp Tổng Đàn */
    rewardHours: 0.35,
    fame: 10,
    exp: 20,
    /** Thưởng lớn cho thêm chừng này lần thưởng thường */
    bigTimes: 5,
    bigFame: 100,
  },
} as const;

export type BuildingId = "tong_dan" | "nong_trang" | "lam_truong" | "mo_sat" | "luyen_vo" | "y_quan" | "tang_kinh" | "tuu_quan";

/** weight: hệ số giá và thời gian xây. */
export const BUILDINGS: Record<BuildingId, { name: string; use: string; weight: number }> = {
  tong_dan: { name: "Tổng Đàn", use: "Mở cấp cho công trình khác, thêm quân và đạo quân.", weight: 1.6 },
  nong_trang: { name: "Nông Trang", use: "Làm ra Lương.", weight: 0.7 },
  lam_truong: { name: "Lâm Trường", use: "Làm ra Gỗ.", weight: 0.7 },
  mo_sat: { name: "Mỏ Sắt", use: "Làm ra Sắt.", weight: 0.7 },
  luyen_vo: { name: "Luyện Võ Trường", use: "Luyện đệ tử nhanh hơn, đông hơn, mở bậc cao hơn.", weight: 1 },
  y_quan: { name: "Y Quán", use: "Chỗ nằm cho đệ tử trọng thương.", weight: 1 },
  tang_kinh: { name: "Tàng Kinh Các", use: "Hiệp khách học nhanh hơn.", weight: 1 },
  tuu_quan: { name: "Tửu Quán", use: "Giữ được nhiều hiệp khách hơn.", weight: 1 },
};
export const BUILDING_IDS = Object.keys(BUILDINGS) as BuildingId[];

/** Tổng Đàn chỉ lên cấp khi các nhà này đã bằng cấp Tổng Đàn hiện tại. */
export const HALL_NEEDS: readonly BuildingId[] = ["luyen_vo", "tang_kinh", "nong_trang"];

/** Bậc đệ tử: 0 = Ngoại môn, 1 = Nội môn, 2 = Chân truyền. Tên ở TIER_NAMES. */
export type Tier = 0 | 1 | 2;
interface TierInfo {
  /** Cấp Luyện Võ Trường cần có */
  unlock: number;
  /** Giá và số giây luyện cho một đệ tử. Hệ nào cũng như nhau */
  cost: { luong: number; go: number; sat: number };
  seconds: number;
}
export const TIERS: Readonly<Record<Tier, TierInfo>> = [
  { unlock: 1, cost: { luong: 8, go: 4, sat: 6 }, seconds: 4 },
  { unlock: 4, cost: { luong: 14, go: 7, sat: 10 }, seconds: 7 },
  { unlock: 8, cost: { luong: 24, go: 12, sat: 18 }, seconds: 12 },
];

/**
 * Việc Kỳ Nhân giao. khoi_cong và chieu_mo nhìn vào trạng thái hiện tại, nên làm trước rồi vẫn tính.
 * Các việc còn lại đếm từ lúc nhận.
 */
export type Quest =
  | { loai: "khoi_cong"; ct: BuildingId; cap: number }
  | { loai: "chieu_mo"; can: number }
  | { loai: "dep_trai"; cap: number; can: number }
  | { loai: "luyen" | "xay" | "do_tham" | "hanh_quan"; can: number };

export interface Tutorial {
  viec: Quest;
  /** Kỳ Nhân nói gì khi giao việc */
  loi: string;
  thuong: { luong: number; go: number; sat: number };
  danhVong: number;
}

/** Mười việc đầu là hướng dẫn. Việc nào cũng làm được ngay khi việc trước vừa xong. */
export const TUTORIAL: readonly Tutorial[] = [
  { viec: { loai: "khoi_cong", ct: "tong_dan", cap: 2 }, loi: "Tổng Đàn là gốc của môn phái. Nâng Tổng Đàn trước, các nhà khác mới lên cấp được.", thuong: { luong: 100, go: 100, sat: 60 }, danhVong: 15 },
  { viec: { loai: "hanh_quan", can: 1 }, loi: "Trong lúc thợ xây, hãy cho đệ tử ra ngoài. Chạm một chỗ trên bản đồ rồi điều quân tới.", thuong: { luong: 100, go: 100, sat: 60 }, danhVong: 15 },
  { viec: { loai: "dep_trai", cap: 1, can: 1 }, loi: "Sơn tặc đang quấy nhiễu dân lành. Tìm một trại gần Tổng Đàn rồi đem quân tới dẹp.", thuong: { luong: 150, go: 150, sat: 100 }, danhVong: 15 },
  { viec: { loai: "luyen", can: 30 }, loi: "Đánh nhau thì có người bị thương. Luyện thêm đệ tử để quân lúc nào cũng đông.", thuong: { luong: 200, go: 100, sat: 150 }, danhVong: 15 },
  { viec: { loai: "khoi_cong", ct: "nong_trang", cap: 2 }, loi: "Người đông thì tốn cơm. Nâng Nông Trang để có thêm Lương mỗi giờ.", thuong: { luong: 120, go: 120, sat: 80 }, danhVong: 15 },
  { viec: { loai: "khoi_cong", ct: "luyen_vo", cap: 2 }, loi: "Luyện Võ Trường càng cao thì luyện càng nhanh, mỗi lần càng đông.", thuong: { luong: 150, go: 150, sat: 90 }, danhVong: 15 },
  { viec: { loai: "khoi_cong", ct: "tang_kinh", cap: 2 }, loi: "Có sách thì hiệp khách học nhanh hơn. Tổng Đàn cấp 3 cũng cần Tàng Kinh Các cấp 2.", thuong: { luong: 200, go: 200, sat: 120 }, danhVong: 15 },
  { viec: { loai: "chieu_mo", can: 1 }, loi: "Bạn đã có chút Danh Vọng. Mời một hiệp khách về làm chủ tướng cho đạo quân.", thuong: { luong: 200, go: 200, sat: 120 }, danhVong: 15 },
  { viec: { loai: "khoi_cong", ct: "tong_dan", cap: 3 }, loi: "Đủ điều kiện rồi. Nâng Tổng Đàn lên cấp 3, mỗi đạo quân sẽ đông hơn hẳn.", thuong: { luong: 250, go: 250, sat: 150 }, danhVong: 15 },
  { viec: { loai: "dep_trai", cap: 2, can: 2 }, loi: "Trại cấp cao thì thưởng hậu hơn. Cho hiệp khách dẫn quân đi, họ sẽ lên cấp.", thuong: { luong: 300, go: 300, sat: 200 }, danhVong: 15 },
];

/** Việc hằng ngày sau phần hướng dẫn. from, to: khoảng cấp Tổng Đàn được giao. weight: giao thường xuyên tới đâu. */
export const DAILY: readonly { loai: "dep_trai" | "luyen" | "xay" | "do_tham" | "hanh_quan"; weight: number; from: number; to: number }[] = [
  { loai: "dep_trai", weight: 4, from: 1, to: 10 },
  { loai: "luyen", weight: 2, from: 1, to: 10 },
  // Từ cấp 7 một công trình xây mất nhiều giờ, giao việc này sẽ kẹt cả ngày
  { loai: "xay", weight: 2, from: 1, to: 6 },
  { loai: "do_tham", weight: 1, from: 3, to: 10 },
  { loai: "hanh_quan", weight: 1, from: 1, to: 10 },
];

/** Thưởng khi dẹp trại sơn tặc cấp 1-10. Mô phỏng tiến độ dùng bảng này. */
export const banditReward = (cap: number) => {
  const base = 100 * grow(1.42, cap - 1);
  return { luong: Math.round(base), go: Math.round(base), sat: Math.round(base * 0.6), danhVong: 1 + Math.floor(cap / 3), kinhNghiem: 20 + 10 * cap };
};
