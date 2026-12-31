import type { Mods, Tiers } from "./combat";
import { DAY_MS } from "./hours";
import type { Ring } from "./map";

const MINUTE = 60_000;

/** Mọi con số của giai đoạn bang hội: bang, chat, danh sơn và cửa ải, Đạo Kinh Đêm, hội quân. */
export const GUILD = {
  maxMembers: 25,
  maxDeputies: 3,
  /** Bang chủ vắng chừng này thì tự chuyển chức */
  leaderAwayMs: 7 * DAY_MS,
  /** Ghi lại lúc gặp gần nhất thưa thớt thôi, để đỡ tốn lượt ghi */
  seenEveryMs: 10 * MINUTE,
  /** Kho bang chia đều lúc 22:00, sau khi tranh danh sơn xong. Ai vào bang đủ một ngày mới có phần */
  payHour: 22,
  payStayMs: DAY_MS,
  help: {
    rate: 0.01,
    minMs: MINUTE,
    max: 10,
  },
} as const;

export const CHAT = {
  keep: 50,
  /** Mọi kênh bang cộng lại giữ chừng này câu. Cả phần chat nằm trong một dòng lưu trữ, phải luôn dưới 1 MB */
  keepAll: 1000,
  maxChars: 200,
  /** 200 chữ tiếng Việt có dấu nặng nhất vẫn vừa. Chỉ chặn tin toàn biểu tượng */
  maxBytes: 600,
  /** Tối đa `burst` tin trong `burstMs` */
  burst: 5,
  burstMs: 20_000,
  /** Nói lại y nguyên câu vừa nói trong khoảng này thì bị chặn */
  repeatMs: 60_000,
} as const;

export const SITE = {
  /** Miễn chiến sau khi đổi chủ. Ngắn, để một tối tranh qua tranh lại được nhiều lần */
  shieldMs: 15 * MINUTE,
  /** Mức thu, phần trăm */
  minRate: 5,
  maxRate: 15,
  /** Thu nhẹ thì dân trong vùng giúp giữ núi: quân giữ danh sơn được cộng thủ tối đa chừng này, thu cao nhất thì mất hết */
  guardBonus: 0.05,
  /** Tổng thưởng của mọi danh sơn trên một chỉ số không quá mức này */
  bonusCap: 0.12,
  /** Cửa ải không khóa ai. Người của bang giữ cửa đi đường qua đó thì nhanh hơn, qua nhiều cửa cũng chỉ tính một lần */
  passSpeed: 0.1,
  /** Đường đi cách giữa cửa chưa tới chừng này là có đi qua cửa */
  passReach: 3.5,
  /** Tầm nhìn quanh nơi đang giữ, tính bằng ô */
  passSight: 24,
  siteSight: 18,
  /** Nhiều nhất chừng này đạo quân cùng giữ một nơi, bằng số đạo của một hội quân */
  maxGuards: 5,
  /** Quân đứng cách giữa danh sơn, giữa cửa ải chừng này */
  standOff: { danh_son: 4.2, cua_ai: 2 },
  /** Lính gác trung lập, số quân của MỖI hệ theo 3 bậc. Đủ ba hệ nên không phái nào được lợi */
  guards: {
    pass: { outer: [200, 150, 0], inner: [0, 500, 100], center: [0, 700, 500] },
    site: { outer: [0, 500, 100], inner: [0, 700, 300], center: [0, 700, 2000] },
  } satisfies Record<"pass" | "site", Record<Ring, Tiers>>,
} as const;

/** Thưởng riêng của từng danh sơn cho cả bang. `sanLuong` là phần cộng cho sản lượng mọi nhà. */
export const SITE_BONUS: Record<number, { mods: Partial<Mods>; sanLuong?: number; text: string }> = {
  201: { mods: { cong: 0.03, thu: 0.03 }, text: "Công và thủ +3%" },
  202: { mods: { cong: 0.05 }, text: "Công +5%" },
  203: { mods: { mau: 0.05 }, text: "Máu +5%" },
  204: { mods: {}, sanLuong: 0.08, text: "Sản lượng Lương, Gỗ, Sắt +8%" },
  205: { mods: { toc: 0.06 }, text: "Hành quân nhanh hơn 6%" },
  206: { mods: { tuyetKy: 0.1 }, text: "Sát thương tuyệt kỹ +10%" },
  207: { mods: { noiLuc: 0.08 }, text: "Tích nội lực nhanh hơn 8%" },
};

export const NIGHT = {
  /** Thứ ba, thứ năm, thứ bảy. 0 = chủ nhật */
  weekdays: [2, 4, 6],
  hour: 21,
  lengthMs: 30 * MINUTE,
  announceMs: 60 * MINUTE,
  /** Bang ít người hơn mức này không bị chọn */
  minMembers: 3,
  /** Từ chừng này bang đủ điều kiện mới chọn 2 mục tiêu, ít hơn thì chọn 1 để còn có người đi trộm */
  minForTwo: 3,
  grabMs: 20_000,
  /** Sách rơi giữa đường mà không ai nhặt thì tự về giá */
  dropMs: 3 * MINUTE,
  points: { home: 10, beat: 3, recover: 5, keep: 5 },
  /** Hạ cùng một người chỉ tính chừng này lần, để không nuôi điểm cho nhau */
  beatPerThief: 3,
  /** Danh Vọng = điểm, tối đa chừng này mỗi đêm */
  maxFame: 40,
} as const;

export const RALLY = {
  maxArmies: 5,
  /** Các mức chờ tập kết cho chọn, phút */
  waits: [3, 5, 10],
} as const;
