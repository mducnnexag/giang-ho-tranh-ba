import type { Fighter, Mods, Tiers, Troops } from "./combat";
import type { SectId, TroopId } from "./config";
import type { DuelNote } from "./duel";
import type { Economy } from "./economy";
import type { HeroId } from "./heroes";
import type { Fragments, MartialState } from "./martial";
import type { MeridianState } from "./meridians";
import type { Point } from "./path";

/**
 * Mã của mọi thứ đánh được nằm chung một dãy số, để lệnh "đánh" chỉ cần một con số.
 * Đạo quân = mã người x 8 + thứ tự. Tổng đàn, trại, danh sơn và cửa ải có dãy riêng.
 */
export const BASE_ID = 10_000, CAMP_ID = 20_000, POST_ID = 30_000;
export const MAX_SLOTS = 8;
export type TargetKind = "quan" | "nha" | "trai" | "diem";
export const kindOf = (id: number): TargetKind => (id < BASE_ID ? "quan" : id < CAMP_ID ? "nha" : id < POST_ID ? "trai" : "diem");

export interface Player {
  id: number;
  name: string;
  sect: SectId;
  base: Point;
  /** Bản băm mã khôi phục. Không bao giờ gửi cho ai */
  key: string;
  created: number;
  eco: Economy;
  /** Tổng đàn được bảo hộ tới giờ này */
  bao: number;
  /** Bảo hộ người mới: tới giờ này không ai đánh được quân lẫn nhà, trừ khi tự đi đánh người khác trước */
  moi: number;
  /** Số trại đã dẹp trong ngày, để thưởng giảm dần */
  trai: [ngay: number, dem: number];
  /** Ngày gần nhất nhặt được mảnh võ học ở danh sơn */
  son?: number;
  /** Mỗi bẫy vừa nổ một mục: tới giờ đó mới đặt được cái thay thế */
  nap?: number[];
  /** Tài nguyên bị cướp trong ngày mà chưa tới mức được khiên */
  mat?: [ngay: number, so: number];
  /** Bẫy của người khác đã do thám ra */
  thay: number[];
  /** Võ học và kinh mạch */
  vo: MartialState;
  mach: MeridianState;
}

/** di = đang đi (tới một điểm, hoặc đuổi theo mục tiêu), dung = đóng quân, danh = đang đánh, ve = đang về tổng đàn. */
export type ArmyState = "di" | "dung" | "danh" | "ve";

/** Phần quân của một người trong đạo quân. Quân thường có một phần, quân hội có tới năm. */
export interface ArmyPart {
  owner: number;
  sect: SectId;
  /** Đạo quân số mấy của người đó, để biết trả về đâu */
  slot: number;
  he: TroopId;
  quan: Tiers;
  /** Chủ tướng và người đồng hành */
  tuong: [HeroId | null, HeroId | null];
  mods: Mods;
  /** Chủ tướng ghép võ học trái tính, dễ tẩu hỏa nhập ma */
  tauHoa?: boolean;
}

export interface Enemy {
  id: number;
  ten: string;
  phai: SectId | null;
  cap?: number;
  n0: number;
  n: number;
}

/** Sổ tay của một bên trong lúc đánh, để viết báo cáo. */
export interface Ledger {
  tu: number;
  loai: ReportKind;
  doi: Enemy[];
  thuong?: Loot;
  mat?: Loot;
  /** Hội quân chia phần thưởng theo các số này. Bỏ trống là theo số quân góp */
  chia?: number[];
  /** Lời ghi thêm trong báo cáo */
  chu?: string;
  /** Trận của Đạo Kinh Đêm: quân chỉ bị thương nhẹ */
  nhe?: boolean;
  /** Luận võ trong trận này: chưa có gì, null = đã mời, còn lại là kết quả. Mỗi trận tối đa một lần */
  luan?: DuelNote | null;
  /** Mảnh võ học từng người nhặt được */
  manh?: [player: number, Fragments][];
}

export interface Loot { luong: number; go: number; sat: number; danhVong?: number; kinhNghiem?: number }

/** Đánh xong thì làm gì: về nhà, đi tiếp tới một điểm, đuổi tiếp mục tiêu cũ, hay đứng lại. */
export type Next = "ve" | { dich: Point } | { muc: number } | { nui: number } | null;

export interface Army {
  id: number;
  owner: number;
  slot: number;
  state: ArmyState;
  path: Point[];
  t0: number;
  speed: number;
  /** phan[0] là người dẫn quân */
  phan: ArmyPart[];
  /** Đang đuổi hoặc đang đánh ai. Đứng yên mà có mã danh sơn, cửa ải thì là đang giữ nơi đó */
  muc: number | null;
  f: Fighter | null;
  so: Ledger | null;
  tiep: Next;
  /** Dính bẫy, đi chậm tới giờ này. 0 = không */
  cham: number;
  /** Vừa thoát trận: tới giờ này chưa đánh lại được, nhưng chỉ với đúng những người vừa thoát khỏi */
  mien: number;
  thoat?: [nguoi: number, den: number][];
  /** Bại trận, đang chạy về. Không ai đánh, không nhận lệnh */
  thua: boolean;
  /** Phần cộng tốc độ của chuyến này nhờ đi qua cửa ải bang đang giữ */
  nhanh?: number;
  /** Đang đi lấy tàn quyển trong Đạo Kinh Đêm, không phải đi đánh. Tới nơi thì đứng chờ */
  lay?: boolean;
  /** Đang bị đuổi: trước giờ này thì kẻ đuổi chưa tính lại đường. cho = đã đổi hướng thêm nên tới giờ đó phải tính bù */
  ne?: { luc: number; cho: boolean };
}

/** Bên đứng yên trong một trận: trại sơn tặc, tổng đàn, danh sơn. Chỉ có trong lúc đang đánh. */
export interface Stand {
  id: number;
  f: Fighter;
  muc: number | null;
  so: Ledger;
  quan: Troops;
}

export interface Camp {
  id: number;
  cap: number;
  x: number;
  z: number;
  /** Bị dẹp bao nhiêu lần rồi */
  lan: number;
  /** Có mặt từ giờ này. Vừa bị dẹp thì một lúc sau mới mọc lại ở chỗ khác */
  tu: number;
}

export interface Trap {
  id: number;
  owner: number;
  x: number;
  z: number;
  /** Đặt lúc nào, hết hạn lúc nào */
  tu: number;
  het: number;
}

export interface Scout {
  id: number;
  owner: number;
  /** Do thám một mục tiêu, hoặc một điểm trên bản đồ */
  muc: number | null;
  dich: Point;
  tu: number;
  den: number;
}

export type ReportKind = "dep_trai" | "giao_tranh" | "cong" | "thu" | "danh_son" | "do_tham" | "bay" | "su_kien";

export interface Report {
  id: number;
  luc: number;
  loai: ReportKind;
  o: Point;
  /** true = thắng, false = thua, null = không phân thắng bại */
  thang: boolean | null;
  /** Phần mình: quân lúc vào trận, còn lại, nhẹ, trọng thương, chết */
  ta?: { n0: number; con: number; nhe: number; nang: number; chet: number; giay: number };
  doi?: Enemy[];
  thuong?: Loot;
  mat?: Loot;
  luan?: DuelNote;
  manh?: Fragments;
  /** Kết quả do thám */
  tham?: { ten: string; phai: SectId | null; cap?: number; quan: Troops | null; bay: number; taiNguyen?: Loot };
  chu?: string;
}
