import type { Area, SectId } from "@giang-ho/core";
import type { ErrorCode, OrderMessage, ServerMessage } from "@giang-ho/protocol";
import { GUILD_TEXT } from "../ui/guild-text";
import { MARTIAL_TEXT } from "../ui/martial-text";

export type NetState =
  | { status: "demo" }
  | { status: "connecting" }
  | { status: "online"; latency: number | null; online: number }
  | { status: "lost"; retryIn: number }
  | { status: "outdated" }
  | { status: "locked" };

type Unsent<T> = T extends unknown ? Omit<T, "n"> : never;
/** Một lệnh trong game, chưa đánh số thứ tự */
export type Order = Unsent<OrderMessage>;

export interface NetEvents {
  state(s: NetState): void;
  /** Mọi tin về thế giới: chao, khuVuc, thayDoi, toi, baoCao... */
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
  /** Xin bảng mùa giải mới nhất */
  askSeason(): void;
  /** Đang mở màn chiến trường thì nhận từng giây của trận */
  watchArena(on: boolean): void;
  /** Mở trận Nam - Bắc ngay, chỉ có ở bản chơi thử */
  openArena?(): void;
}

const TEXT: Record<ErrorCode, string> = {
  ...GUILD_TEXT,
  sai_dinh_dang: "Máy chủ không hiểu lệnh này. Hãy tải lại trang.",
  sai_phien_ban: "Có bản mới. Hãy tải lại trang.",
  sai_ma: "Không có môn phái nào dùng mã này. Hãy kiểm tra lại từng ký tự.",
  sai_ma_moi: "Mã mời không đúng. Hãy hỏi lại người đã mời bạn.",
  chua_mo: "Máy chủ chưa đặt mã mời nên chưa nhận người mới.",
  chua_vao: "Bạn chưa vào game. Hãy tải lại trang.",
  qua_nhanh: "Bạn ra lệnh nhanh quá. Đợi một giây rồi thử lại.",
  qua_nhieu_tai_khoan: "Mạng này đã tạo hoặc thử quá nhiều lần hôm nay. Hãy quay lại vào ngày mai.",
  loi_may_chu: "Máy chủ gặp lỗi nên lệnh này chưa làm được. Hãy thử lại sau.",
  bi_khoa: "Môn phái này đang bị người quản trị khóa.",
  ten_khong_hop_le: "Tên cần 2 đến 16 ký tự, chỉ gồm chữ, số và dấu cách.",
  trung_ten: "Tên này đã có người dùng. Hãy chọn tên khác.",
  het_cho: "Thế giới đã đủ người. Chưa có chỗ cho môn phái mới.",
  khong_toi_duoc: "Không có đường tới chỗ đó.",
  da_o_do: "Quân đang ở ngay chỗ đó rồi.",
  khong_co_quan: "Đạo quân này đang ở tổng đàn.",
  dang_bai_tran: "Đạo quân này vừa thua trận, đang chạy về. Đợi về tới nhà rồi điều tiếp.",
  het_dao_quan: "Chưa có thêm đạo quân. Tổng Đàn cấp 4 và cấp 8 mở thêm.",
  so_quan_sai: "Số quân vượt sức chứa của một đạo quân.",
  khong_du_quan: "Ở nhà không đủ đệ tử. Hãy luyện thêm hoặc chờ quân về.",
  hiep_khach_ban: "Hiệp khách này đang đi cùng đạo quân khác.",
  dang_bi_cong: "Tổng đàn đang bị công, chưa cho quân ra ngoài được.",
  muc_tieu_mat: "Mục tiêu không còn ở đó nữa.",
  quan_minh: "Đây là người của mình.",
  dang_bao_ho: "Người này đang được bảo hộ, chưa đánh được.",
  vua_thoat: "Đạo quân này vừa thoát khỏi bạn, đợi vài giây mới chặn lại được.",
  ngoai_gio: "Tổng đàn, danh sơn và cửa ải chỉ đánh được từ 20:00 đến 22:00 giờ Việt Nam.",
  cung_bang: "Đây là người cùng bang, không đánh được.",
  dang_giu_noi: "Quân này đang giữ danh sơn hoặc cửa ải. Muốn đánh thì đánh vào nơi đó, từ 20:00 đến 22:00.",
  dang_giu_tran: "Nơi đang giữ bị đánh. Xong trận mới điều quân đi được.",
  du_quan_giu: "Đã có đủ 5 đạo quân giữ nơi này.",
  dao_quan_ban: "Đạo quân này đang ở ngoài hoặc đang đi hội quân.",
  khong_co_nguoi_nay: "Không có ai tên như vậy.",
  la_may: "Môn phái này do máy điều khiển, không vào bang.",
  hoi_quan_dang_danh: "Hội quân đang đánh. Xong trận quân của bạn sẽ tự về.",
  khong_duoi_kip: "Không đuổi kịp đạo quân này.",
  phai_khong_co_bay: "Chỉ Đường Môn mới biết đặt bẫy.",
  het_bay: "Đã đặt đủ 3 bẫy. Đợi bẫy cũ hết hạn.",
  bay_dang_nap: "Bẫy vừa nổ đang được lắp lại. Mỗi cái mất 10 phút.",
  bay_qua_xa: "Chỉ đặt được bẫy gần tổng đàn hoặc ngay chỗ quân mình đang đứng.",
  bay_qua_gan: "Không đặt được bẫy sát tổng đàn người khác.",
  het_tham_tu: "Hai thám tử đang đi cả rồi. Đợi họ về.",
  khong_hop_le: "Lệnh này không hợp lệ.",
  thieu_tai_nguyen: "Chưa đủ tài nguyên.",
  cap_toi_da: "Đã đạt cấp cao nhất.",
  thieu_dieu_kien: "Chưa đủ điều kiện nâng cấp.",
  hang_cho_day: "Thợ đang bận và hàng chờ đã đầy.",
  khong_co_viec_xay: "Không có việc xây này trong hàng chờ.",
  bac_chua_mo: "Bậc đệ tử này chưa mở. Hãy nâng Luyện Võ Trường.",
  dang_luyen: "Đang luyện một tốp khác. Đợi xong rồi luyện tiếp.",
  qua_dong: "Mỗi lần không luyện được đông như vậy.",
  khong_co_thuong_binh: "Không có ai cần chữa.",
  dang_chua: "Đang chữa một tốp khác. Đợi xong rồi chữa tiếp.",
  da_co_hiep_khach: "Hiệp khách này đã theo bạn rồi.",
  tuu_quan_day: "Tửu Quán hết chỗ. Hãy nâng Tửu Quán.",
  thieu_danh_vong: "Chưa đủ Danh Vọng.",
  viec_chua_xong: "Việc này chưa xong.",
  het_luot_viec: "Hôm nay Kỳ Nhân hết việc. Mai quay lại nhé.",
  tuan_dau: "Tuần này chưa được công tổng đàn người khác.",
  danh_son_chua_mo: "Danh sơn và cửa ải tuần này chưa mở. Xem lịch ở bảng Mùa giải.",
  vung_dong: "Vùng trong đang đóng cửa ải. Xem lịch mở ở bảng Mùa giải.",
  chua_toi_tuan: "Chưa tới lúc. Từ tuần 3 mới chọn Chính hay Tà.",
  da_chon_phe: "Bạn đã chọn phe rồi. Muốn đổi thì phải phản phái.",
  chua_chon_phe: "Bạn chưa theo phe nào.",
  theo_bang: "Người trong bang theo phe của bang. Hãy hỏi bang chủ.",
  het_luot_phan_phai: "Mỗi mùa chỉ được phản phái một lần.",
  khong_phai_minh_chu: "Chỉ Võ Lâm Minh Chủ mới được chọn luật mùa sau.",
  luat_khong_hop_le: "Luật này không chọn được. Mỗi mùa phải khác mùa trước.",
  het_han: "Luật mùa sau đã chốt rồi.",
  khong_co: "Bạn chưa có thứ này.",
  khong_trong_tran: "Bạn không ở trong trận nào.",
  lenh_sai: "Không ra lệnh này được.",
  dang_trong_tran: "Bạn đang ở trong trận rồi.",
  da_dang_ky: "Bạn đã đăng ký trận tới rồi.",
  hiep_khach_di_vang: "Hiệp khách này đang đi cùng quân ở ngoài. Về tới nhà mới đổi được võ học.",
  ...MARTIAL_TEXT,
};
export const errorText = (e: ErrorCode): string => TEXT[e];
