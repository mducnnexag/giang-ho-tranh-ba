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
  },
} as const;

export type TroopId = "quyen" | "khinh" | "am";

/** Ba hệ quân. Công, thủ, máu thêm ở giai đoạn 3. */
export const TROOPS: Record<TroopId, { name: string; speed: number }> = {
  quyen: { name: "Quyền cước", speed: 1 },
  khinh: { name: "Khinh công", speed: 1.2 },
  am: { name: "Ám khí", speed: 1 },
};

export const SECT_IDS = ["thieu_lam", "duong_mon", "con_lon"] as const;
export type SectId = (typeof SECT_IDS)[number];

export interface Sect {
  name: string;
  /** Lối chơi, một câu */
  style: string;
  troop: TroopId;
  /** Đi thẳng qua núi và sông, không cần cửa ải */
  crossesMountains: boolean;
  /** Màu cờ, màu áo */
  color: number;
}

export const SECTS: Record<SectId, Sect> = {
  thieu_lam: { name: "Thiếu Lâm", style: "Chịu đòn. Càng mất quân càng khó hạ.", troop: "quyen", crossesMountains: false, color: 0xd9812e },
  duong_mon: { name: "Đường Môn", style: "Đặt bẫy, phóng ám khí từ xa.", troop: "am", crossesMountains: false, color: 0x5b4a94 },
  con_lon: { name: "Côn Lôn", style: "Nhanh, vượt núi không cần cửa ải.", troop: "khinh", crossesMountains: true, color: 0x3f93b8 },
};

export const marchSpeed = (sect: SectId): number => CONFIG.march.speed * TROOPS[SECTS[sect].troop].speed;
