import type { Mods } from "./combat";

/** Mọi con số của mùa giải và chiến trường Nam - Bắc. Thời gian trong mùa tính bằng "giờ mùa", chia cho tốc độ tua ra giờ thật. */
const HOUR = 3_600_000, DAY = 24 * HOUR;

export const SEASON = {
  week: 7 * DAY,
  weeks: 4,
  /** Tốc độ tua để thử: 4 tuần nén còn 1 giờ */
  fast: 672,
  /** Người chưa chọn Chính hay Tà sau chừng này kể từ đầu tuần 3 thì hệ thống chọn thay */
  pickSide: DAY,
  /** Trận luận kiếm: 20:00 tới 22:00 ngày cuối, nếu mùa bắt đầu lúc nửa đêm */
  finalOpen: 27 * DAY + 20 * HOUR,
  finalClose: 27 * DAY + 22 * HOUR,
  /** Hết mùa thì nghỉ một ngày. Minh Chủ phải chọn luật trước hạn này */
  pickRule: 28 * DAY + 20 * HOUR,
  rest: DAY,
  /** Quá số lần mỗi ngày thì việc chỉ còn đáng chừng này */
  tired: 0.25,
  /** Quá chừng này lần hạn mức thì hôm đó không còn điểm và danh tiếng nữa */
  spent: 2,
  /** Mỗi việc với cùng một đối thủ chỉ tính chừng này lần một ngày, để không nuôi điểm cho nhau */
  sameFoe: 3,
  /** Danh tiếng nghiêng tối đa về mỗi bên */
  lean: 100,
  /** Danh tiếng cần có để mở kỹ năng thứ 1, 2, 3 */
  skillAt: [0, 25, 60],
  defect: { times: 1, points: 0.2, lock: DAY },
  bounty: {
    /** Cướp chừng này lần trong khoảng thời gian này thì bị treo thưởng */
    raids: 3,
    window: DAY,
    /** Lệnh hết hạn sau lần cướp cuối chừng này */
    expire: DAY,
    /** Danh Vọng: mức đầu, thêm cho mỗi lần cướp nữa, tối đa */
    base: 60,
    more: 30,
    max: 300,
    /** Hạ lại đúng người đã hạ trong mùa thì chỉ còn chừng này */
    again: 0.5,
    /** Mỗi người nhận tối đa chừng này Danh Vọng truy nã một ngày */
    daily: 300,
    lean: 6,
  },
  /** Điểm mùa tối thiểu để được ghi danh */
  joined: 50,
  catchUp: { max: 3, gap: 4 },
} as const;

export const SIDE_IDS = ["chinh", "ta"] as const;
export type SideId = (typeof SIDE_IDS)[number];

export interface SideSkill {
  name: string;
  /** Một câu cho người chơi đọc */
  about: string;
  mods: Partial<Mods>;
  /** Phần quân trọng thương chuyển thành bị thương nhẹ sau trận: khi thắng, khi thua */
  heal: [win: number, lose: number];
}

/** Hai bên có 3 bậc kỹ năng mạnh ngang nhau: bậc nào cũng có mô phỏng trong bài kiểm thử. */
export const SIDES: Record<SideId, { name: string; about: string; color: number; skills: [SideSkill, SideSkill, SideSkill] }> = {
  chinh: {
    name: "Chính", about: "Cứu người, dẹp trại. Lì đòn và ít tổn thất.", color: 0x2f6f8f,
    skills: [
      { name: "Hộ Đạo", about: "Thủ +5%", mods: { thu: 0.05 }, heal: [0, 0] },
      { name: "Chính Khí", about: "Máu +3%", mods: { mau: 0.03 }, heal: [0, 0] },
      { name: "Hồi Xuân", about: "Trận nào cũng bớt 15% trọng thương", mods: {}, heal: [0.15, 0.15] },
    ],
  },
  ta: {
    name: "Tà", about: "Cướp của, đánh nhanh. Thắng thì lợi lớn.", color: 0x8a2f4f,
    skills: [
      { name: "Cuồng Sát", about: "Công +5%", mods: { cong: 0.05 }, heal: [0, 0] },
      { name: "Nghịch Mạch", about: "Nội lực tích nhanh hơn 20%", mods: { noiLuc: 0.2 }, heal: [0, 0] },
      { name: "Đoạt Khí", about: "Thắng trận thì bớt một nửa trọng thương", mods: {}, heal: [0.5, 0] },
    ],
  },
};

export interface SeasonDeedInfo {
  name: string;
  /** Điểm mùa mỗi đơn vị */
  points: number;
  /** Danh tiếng: dương về Chính, âm về Tà */
  lean: number;
  /** Số lần mỗi ngày được tính đủ */
  daily: number;
  /** Cỡ việc lớn nhất, ví dụ cấp trại 1-10 */
  max: number;
}

/** Việc của từng người. Điểm cộng cho cả người và bang. */
export const SEASON_DEEDS = {
  dep_trai: { name: "Dẹp trại sơn tặc", points: 1, lean: 0.5, daily: 20, max: 10 },
  cuu_vien: { name: "Cứu viện", points: 6, lean: 4, daily: 10, max: 1 },
  cuop: { name: "Cướp tổng đàn", points: 8, lean: -5, daily: 10, max: 1 },
  thua_cong: { name: "Công tổng đàn không thành", points: 1, lean: -2, daily: 5, max: 1 },
  thu_thang: { name: "Giữ được tổng đàn", points: 8, lean: 2, daily: 10, max: 1 },
  ha_quan: { name: "Thắng quân người khác", points: 5, lean: 0, daily: 20, max: 1 },
  bi_kip: { name: "Mang bí kíp về", points: 30, lean: 0, daily: 4, max: 1 },
  nam_bac: { name: "Chiến trường Nam - Bắc", points: 8, lean: 0, daily: 3, max: 2 },
  phat_trien: { name: "Tổng đàn lên cấp", points: 3, lean: 0, daily: 10, max: 10 },
} as const satisfies Record<string, SeasonDeedInfo>;
export type DeedId = keyof typeof SEASON_DEEDS;

/** Việc của cả bang, chỉ cộng cho bang. Đơn vị là lần, hoặc giờ giữ. */
export const SEASON_GUILD_DEEDS = {
  chiem_danh_son: { name: "Chiếm danh sơn", points: 30, max: 1 },
  giu_danh_son: { name: "Giữ danh sơn", points: 10, max: 24 },
  giu_cua_ai: { name: "Giữ cửa ải trung tâm", points: 5, max: 24 },
  hoc_bi_kip: { name: "Luyện thành bí kíp", points: 150, max: 1 },
} as const;
export type GuildDeedId = keyof typeof SEASON_GUILD_DEEDS;

/** Những gì một luật mùa đổi được. Realm đọc thẳng các số này, 1 = như thường. */
export interface SeasonRuleValues {
  hanhQuan: number;
  soBiKip: number;
  sanLuong: number;
  /** Tỷ lệ chết so với bình thường. Phần giảm đi thành trọng thương */
  tyLeChet: number;
  cuop: number;
  thuongTruyNa: number;
  soTrai: number;
  kinhNghiem: number;
  giaHiepKhach: number;
  tocLuyen: number;
  /** Tuần mở vùng trong, bí kíp và danh sơn */
  tuanMo: number;
}
export const NORMAL_RULES: Readonly<SeasonRuleValues> = Object.freeze({ hanhQuan: 1, soBiKip: 1, sanLuong: 1, tyLeChet: 1, cuop: 1, thuongTruyNa: 1, soTrai: 1, kinhNghiem: 1, giaHiepKhach: 1, tocLuyen: 1, tuanMo: 2 });

export const SEASON_RULES = {
  song_thu: { name: "Song Thư Xuất Thế", about: "Giữ bí kíp được điểm nhanh gấp đôi.", set: { soBiKip: 2 } },
  than_hanh: { name: "Thần Hành", about: "Mọi đạo quân đi nhanh hơn 20%.", set: { hanhQuan: 1.2 } },
  phong_nien: { name: "Phong Niên", about: "Lương, gỗ, sắt ra nhiều hơn 30%.", set: { sanLuong: 1.3 } },
  nghia_chien: { name: "Nghĩa Chiến", about: "Không ai chết trận, chỉ bị trọng thương.", set: { tyLeChet: 0 } },
  loan_the: { name: "Loạn Thế", about: "Cướp được thêm 30%, tiền thưởng truy nã gấp đôi.", set: { cuop: 1.3, thuongTruyNa: 2 } },
  luc_lam: { name: "Lục Lâm Nổi Dậy", about: "Trại sơn tặc nhiều gấp rưỡi, hiệp khách lên cấp nhanh gấp rưỡi.", set: { soTrai: 1.5, kinhNghiem: 1.5 } },
  khai_quan: { name: "Khai Quan Sớm", about: "Vùng trong, bí kíp và danh sơn mở ngay từ tuần 1.", set: { tuanMo: 1 } },
  cau_hien: { name: "Cầu Hiền", about: "Chiêu mộ hiệp khách rẻ hơn 40%, luyện quân nhanh hơn 25%.", set: { giaHiepKhach: 0.6, tocLuyen: 1.25 } },
} as const satisfies Record<string, { name: string; about: string; set: Partial<SeasonRuleValues> }>;
export type SeasonRuleId = keyof typeof SEASON_RULES;
export const SEASON_RULE_IDS = Object.keys(SEASON_RULES) as SeasonRuleId[];

/** Trang phục chỉ đổi màu áo, không thêm sức mạnh. */
export const COSTUMES = {
  long_bao: { name: "Long bào Minh Chủ", robe: 0xd9a520, trim: 0x8f1d14 },
  kim_y: { name: "Kim y", robe: 0xe3c25a, trim: 0x4a3a1a },
  ngan_y: { name: "Ngân y", robe: 0xc9d2d6, trim: 0x33515c },
  dong_phuc: { name: "Bang phục đệ nhất", robe: 0x1f6a5a, trim: 0xf0e2b0 },
  bach_y: { name: "Bạch y đại hiệp", robe: 0xf2f0e6, trim: 0x2f6f8f },
  hac_y: { name: "Hắc y ma đầu", robe: 0x2a2430, trim: 0xa6325a },
  quan_phuc: { name: "Quan phục bổ khoái", robe: 0x34466b, trim: 0xd2553a },
  chien_bao: { name: "Chiến bào Nam - Bắc", robe: 0x9c3b2a, trim: 0x2b5f8a },
} as const;
export type CostumeId = keyof typeof COSTUMES;

/** Danh hiệu cuối mùa, xếp từ quý nhất. */
export const SEASON_TITLES = {
  minh_chu: { name: "Võ Lâm Minh Chủ", about: "Thắng trận luận kiếm", costume: "long_bao" },
  de_nhat: { name: "Thiên Hạ Đệ Nhất", about: "Điểm mùa cao nhất", costume: "kim_y" },
  cao_thu: { name: "Thập Đại Cao Thủ", about: "Hạng 2 tới 10 điểm mùa", costume: "ngan_y" },
  bang_nhat: { name: "Đệ Nhất Bang", about: "Thuộc bang có điểm mùa cao nhất", costume: "dong_phuc" },
  dai_hiep: { name: "Đại Hiệp", about: "Danh tiếng Chính cao nhất", costume: "bach_y" },
  ma_dau: { name: "Ma Đầu", about: "Danh tiếng Tà cao nhất", costume: "hac_y" },
  than_bo: { name: "Thần Bổ", about: "Hạ nhiều người bị truy nã nhất", costume: "quan_phuc" },
  chien_than: { name: "Nam Bắc Chiến Thần", about: "Nhiều điểm chiến trường nhất", costume: "chien_bao" },
  giang_ho: { name: "Giang Hồ Khách", about: "Đi trọn một mùa", costume: null },
} as const satisfies Record<string, { name: string; about: string; costume: CostumeId | null }>;
export type TitleId = keyof typeof SEASON_TITLES;

/** Chiến trường Nam - Bắc. Nam đóng ở cạnh dưới sân (z lớn), Bắc ở cạnh trên. */
export const ARENA = {
  size: 96,
  minutes: 20,
  /** Số đạo quân mỗi phe */
  team: 10,
  /** Mỗi đạo quân mượn chừng này đệ tử Ngoại môn, không phái, không cộng thêm gì */
  troops: 1000,
  /** Ô mỗi giây, nhân với tốc độ của hệ */
  speed: 1,
  /** Đang giao tranh thì đi chậm lại */
  engaged: 0.5,
  /** Tầm đánh */
  range: 7.5,
  /** Vòng chiếm cứ điểm, và chỗ đứng quanh cột cờ */
  capture: 6,
  stand: 2.9,
  /** Một đạo quân đứng một mình mất chừng này giây để chiếm, nhiều hơn thì nhanh tới ba lần */
  captureSeconds: 12,
  captureMax: 3,
  /** Bot không dồn quá chừng này đạo quân bạn vào một cứ điểm */
  crowd: 3.5,
  respawn: 20,
  /** Đứng gần doanh trại nhà thì hồi quân */
  healRange: 7,
  heal: 30,
  killPoints: 15,
  /** Không ra lệnh lâu quá thì máy điều quân thay: khi đang rảnh, khi đang có lệnh */
  idle: 30,
  idleBusy: 150,
  /** Giờ mở trận mỗi ngày, phút tính từ 0:00 giờ Việt Nam. Tránh khung bí kíp 20:00-22:00 */
  schedule: [12 * 60 + 15, 19 * 60 + 15, 22 * 60 + 15],
  /** Còn ít hơn chừng này giây thì không nhận người vào giữa trận nữa */
  lateJoin: 300,
  /** Danh Vọng */
  reward: { win: 60, draw: 45, lose: 35, kill: 3, maxKills: 10, best: 15, /** Vào muộn hơn nửa trận, hoặc ra lệnh ít hơn chừng này lần thì chỉ được một nửa */ orders: 3 },
  bases: [[48, 89], [48, 7]],
  points: [
    { name: "Trung Đài", x: 48, z: 48, points: 2 },
    { name: "Tây Đình", x: 16, z: 48, points: 1 },
    { name: "Đông Đình", x: 80, z: 48, points: 1 },
    { name: "Nam Trại", x: 48, z: 69, points: 1 },
    { name: "Bắc Trại", x: 48, z: 27, points: 1 },
  ],
} as const;

export const ARENA_SIDES = [
  { name: "Nam", color: 0xc23b22 },
  { name: "Bắc", color: 0x2b6cb0 },
] as const;
