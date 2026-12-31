/** Mọi con số chỉnh được của luật chơi nằm ở đây. Các giai đoạn sau thêm dần. */
export const CONFIG = {
  map: {
    /** Cạnh thế giới, tính bằng ô */
    size: 256,
    regions: 10,
    passes: 15,
    sites: 7,
  },
  march: {
    /** Tốc độ cơ bản, ô mỗi giây */
    speed: 0.5,
    /** Gần hơn mức này thì coi như đã ở đó, không nhận lệnh đi */
    minDistance: 1,
    /** Chạm vào núi hay nước thì tìm chỗ đứng được gần nhất trong bán kính này */
    snapRadius: 8,
  },
  base: {
    /** Khoảng cách tối thiểu giữa hai tổng đàn, và tới cửa ải, danh sơn */
    spacing: 8,
    fromPass: 11,
    fromSite: 9,
    /** Bán kính quanh tổng đàn phải là đất trống */
    clearance: 4,
    /** Chạm trong bán kính này là chọn tổng đàn */
    radius: 3,
    /** Quân tới tổng đàn người khác thì dừng cách tâm chừng này, vừa đủ để đội hình không giẫm lên tường */
    stop: 4.8,
  },
  world: {
    maxPlayers: 200,
    /** Người mới được bảo hộ chừng này, trừ khi tự đi đánh người khác trước */
    newbieMs: 24 * 3_600_000,
  },
  combat: {
    /** Một nhịp trận đánh, mili giây */
    tickMs: 1000,
    pace: 0.2,
    advantage: 1.15,
    disadvantage: 0.9,
    /** Mỗi bậc đệ tử thêm chừng này công, thủ, máu */
    tierBonus: 0.2,
    /** Nội lực thêm mỗi nhịp, và mức đầy */
    rage: 30,
    rageFull: 1000,
    /** Mất tới mức này thì Kim Cang đạt tối đa */
    ironBodyFull: 0.5,
    /** Giảm sát thương từ hiệp khách, võ học gộp lại không quá mức này */
    maxReduction: 0.3,
    /** Tuyệt kỹ của sơn tặc và lính gác */
    banditSkill: 5,
    /** Tẩu hỏa nhập ma: khả năng xảy ra mỗi lần tung tuyệt kỹ, và phần quân tự mất, tính theo số quân lúc vào trận */
    backfire: { chance: 0.15, loss: 0.03 },
    /** Hai quân cách nhau chừng này là đánh được */
    reach: 2,
    /** Rút khỏi trận thì chừng này mili giây chưa ai chặn lại được */
    escapeMs: 15_000,
    /** Bên thua phải có từ chừng này quân lúc vào trận thì trận đó mới được tính công, tính truy nã. Ít người hơn mức này cũng không cướp nổi tổng đàn */
    realMen: 100,
    /** Góp ít hơn phần này của bên thắng thì có phần tài nguyên, nhưng không được tính công */
    realShare: 0.1,
    /** Tỷ lệ trọng thương và chết: dẹp sơn tặc, giao tranh giữa đường, công thủ. Còn lại là nhẹ, về ngay */
    wounds: [
      { nang: 0.2, chet: 0 },
      { nang: 0.4, chet: 0.05 },
      { nang: 0.45, chet: 0.1 },
    ],
  },
  trap: {
    lifeMs: 8 * 3_600_000,
    /** Đặt xong chừng này mới có hiệu lực */
    armMs: 30_000,
    /** Nổ rồi thì chừng này sau mới đặt lại được cái thay thế */
    reloadMs: 10 * 60_000,
    radius: 1.5,
    damage: 0.04,
    slow: 0.3,
    slowMs: 20_000,
    /** Đặt được trong tầm này quanh tổng đàn mình, hoặc quanh quân mình */
    fromBase: 25,
    fromArmy: 4,
    /** Không đặt sát cửa nhà người khác */
    fromOthers: 7,
  },
  scout: {
    /** Ô mỗi giây. Thám tử dùng khinh công, đi thẳng */
    speed: 2.5,
    /** Phát hiện bẫy trong bán kính này quanh nơi do thám */
    radius: 9,
    max: 2,
  },
  camp: {
    /** Số trại mỗi vùng, và cấp của từng trại */
    levels: {
      outer: [1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 5],
      inner: [4, 5, 5, 6, 6, 6, 7, 7, 8, 8],
      center: [7, 8, 8, 9, 9, 9, 10, 10],
    },
    respawnMs: 10 * 60_000,
    spacing: 7,
    /** Quân theo 3 bậc ở mỗi cấp 1-10 */
    troops: [
      [120, 0, 0], [260, 0, 0], [450, 0, 0], [500, 200, 0], [500, 550, 0],
      [300, 1200, 0], [0, 2000, 150], [0, 2000, 900], [0, 1500, 2300], [0, 1000, 4200],
    ],
    /** Từ trại thứ mấy trong ngày thì thưởng giảm, và còn bao nhiêu */
    fullPerDay: 20,
    afterThat: 0.3,
  },
  siege: {
    /** Bị phá thì mất tối đa chừng này phần tài nguyên ngoài kho */
    plunder: 0.25,
    shieldMs: 8 * 3_600_000,
    /** Có đủ quân giữ mà thua, hoặc trong ngày bị lấy từ chừng này sức chứa kho, thì mới tính là bị phá: được dời nhà và có khiên */
    realLoss: 0.1,
    /** Quân ở nhà phải từ chừng này phần của cả đội quân, kể cả đang ở ngoài, thì mới tính là có giữ nhà. Để khỏi ai chừa lại đúng 100 người rồi nhờ người quen vào phá */
    realGuard: 0.2,
    /** Bên công cách tâm tổng đàn chừng này là đánh được */
    reach: 5.5,
  },
  report: { keep: 20 },
} as const;

export const TROOP_IDS = ["quyen", "khinh", "am"] as const;
export type TroopId = (typeof TROOP_IDS)[number];

/** Ba hệ quân, khắc nhau thành vòng. */
export const TROOPS: Record<TroopId, { name: string; beats: TroopId; attack: number; defense: number; health: number; speed: number }> = {
  quyen: { name: "Quyền cước", beats: "khinh", attack: 100, defense: 110, health: 105, speed: 1 },
  khinh: { name: "Khinh công", beats: "am", attack: 108, defense: 100, health: 100, speed: 1.2 },
  am: { name: "Ám khí", beats: "quyen", attack: 112, defense: 97, health: 98, speed: 1 },
};
export const TIER_NAMES = ["Ngoại môn", "Nội môn", "Chân truyền"] as const;

export const SECT_IDS = ["thieu_lam", "duong_mon", "con_lon"] as const;
export type SectId = (typeof SECT_IDS)[number];

export interface Sect {
  name: string;
  /** Lối chơi, một câu */
  style: string;
  troop: TroopId;
  /** Đi thẳng qua núi và sông, không cần cửa ải */
  crossesMountains: boolean;
  /** Kim Cang: càng mất quân càng ít nhận sát thương, đây là mức giảm tối đa */
  ironBody: number;
  /** Số bẫy đặt được cùng lúc */
  traps: number;
  /** Sức chứa quân so với bình thường */
  capacity: number;
  /** Tuyệt kỹ, power tính bằng số nhịp đánh thường */
  skill: { name: string; power: number };
  /** Màu cờ, màu áo */
  color: number;
}

export const SECTS: Record<SectId, Sect> = {
  thieu_lam: { name: "Thiếu Lâm", style: "Chịu đòn. Càng mất quân càng khó hạ.", troop: "quyen", crossesMountains: false, ironBody: 0.12, traps: 0, capacity: 1, skill: { name: "Kim Cang Phục Hổ", power: 4.5 }, color: 0xd9812e },
  duong_mon: { name: "Đường Môn", style: "Đặt bẫy, phóng ám khí từ xa.", troop: "am", crossesMountains: false, ironBody: 0, traps: 3, capacity: 1, skill: { name: "Mãn Thiên Hoa Vũ", power: 6 }, color: 0x5b4a94 },
  con_lon: { name: "Côn Lôn", style: "Nhanh, vượt núi không cần cửa ải.", troop: "khinh", crossesMountains: true, ironBody: 0, traps: 0, capacity: 0.92, skill: { name: "Phi Tuyết Liên Hoàn", power: 5.5 }, color: 0x3f93b8 },
};

export const marchSpeed = (he: TroopId): number => CONFIG.march.speed * TROOPS[he].speed;
