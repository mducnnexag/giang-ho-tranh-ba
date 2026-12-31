import type { Area, Point, SectId } from "@giang-ho/core";
import type { ErrorCode, ServerMessage } from "@giang-ho/protocol";

export type NetState =
  | { status: "demo" }
  | { status: "connecting" }
  | { status: "online"; latency: number | null; online: number }
  | { status: "lost"; retryIn: number }
  | { status: "outdated" };

export type Order = { t: "hanhQuan"; doi: 0; dich: Point } | { t: "rutQuan"; doi: 0 };

export interface NetEvents {
  state(s: NetState): void;
  /** chao, khuVuc, thayDoi */
  message(m: ServerMessage): void;
}

/** Đường nối tới thế giới: máy chủ thật, hoặc bản giả lập chạy ngay trong trình duyệt. */
export interface Net {
  /** Giờ máy chủ */
  now(): number;
  /** null = xong, còn lại là mã lỗi */
  join(ten: string, phai: SectId, maMoi: string, ma: string): Promise<ErrorCode | null>;
  login(ma: string): Promise<ErrorCode | null>;
  order(o: Order): Promise<ErrorCode | null>;
  /** Báo vùng đang nhìn, để chỉ nhận dữ liệu trong vùng đó */
  look(area: Area): void;
}

const TEXT: Record<ErrorCode, string> = {
  sai_dinh_dang: "Máy chủ không hiểu lệnh này. Hãy tải lại trang.",
  sai_phien_ban: "Có bản mới. Hãy tải lại trang.",
  sai_ma: "Không có môn phái nào dùng mã này. Hãy kiểm tra lại từng ký tự.",
  sai_ma_moi: "Mã mời không đúng. Hãy hỏi lại người đã mời bạn.",
  chua_mo: "Máy chủ chưa đặt mã mời nên chưa nhận người mới.",
  chua_vao: "Bạn chưa vào game. Hãy tải lại trang.",
  qua_nhanh: "Bạn ra lệnh nhanh quá. Đợi một giây rồi thử lại.",
  qua_nhieu_tai_khoan: "Mạng này đã tạo hoặc thử quá nhiều lần hôm nay. Hãy quay lại vào ngày mai.",
  ten_khong_hop_le: "Tên cần 2 đến 16 ký tự, chỉ gồm chữ, số và dấu cách.",
  trung_ten: "Tên này đã có người dùng. Hãy chọn tên khác.",
  het_cho: "Thế giới đã đủ người. Chưa có chỗ cho môn phái mới.",
  khong_toi_duoc: "Không có đường tới chỗ đó.",
  da_o_do: "Quân đang ở ngay chỗ đó rồi.",
  khong_co_quan: "Đạo quân này đang ở tổng đàn.",
};
export const errorText = (e: ErrorCode): string => TEXT[e];
