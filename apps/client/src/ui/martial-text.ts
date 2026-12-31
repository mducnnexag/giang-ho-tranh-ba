import type { DuelError, MartialError, MeridianError, Mods } from "@giang-ho/core";

/** Lời báo lỗi của võ học, kinh mạch và luận võ. */
export const MARTIAL_TEXT: Record<MartialError | MeridianError | DuelError, string> = {
  khong_co_mon: "Không có món võ học này.",
  da_hoc: "Bạn đã học món này rồi.",
  thieu_manh: "Chưa đủ mảnh để học.",
  tang_kinh_thap: "Tàng Kinh Các chưa đủ cấp để học món này.",
  chua_hoc: "Bạn chưa học món này.",
  khong_co_hiep_khach: "Bạn chưa mời hiệp khách này.",
  sai_o: "Không có ô này.",
  sai_loai: "Món này không lắp được vào ô đó.",
  dang_lap_noi_khac: "Hiệp khách khác đang dùng món này. Hãy tháo ra trước.",
  o_trong: "Ô này đang trống.",
  sai_nhanh: "Không có nhánh kinh mạch này.",
  sai_so_diem: "Số điểm không hợp lệ.",
  nhanh_day: "Nhánh này không nhận thêm chừng đó điểm.",
  het_diem: "Không đủ điểm kinh mạch.",
  chua_dung_diem: "Chưa dồn điểm nào nên không cần tẩy.",
  chua_toi_han_tay: "Mỗi 7 ngày mới tẩy điểm được một lần.",
  tu_thach_minh: "Không thể tự thách đấu mình.",
  khong_yeu_hon: "Chỉ bên yếu hơn mới được thách đấu.",
  khong_trong_luan_vo: "Bạn không ở trong lần luận võ này.",
  sai_the: "Hãy chọn đủ ba thế.",
  da_chon: "Bạn đã chốt ba thế rồi.",
  het_gio: "Hết giờ, hệ thống đã chọn thay.",
};

export const MOD_NAMES: Record<keyof Mods, string> = { cong: "Công", thu: "Thủ", mau: "Máu", giam: "Giảm sát thương", noiLuc: "Nội lực", tuyetKy: "Tuyệt kỹ", toc: "Tốc độ đi" };
export const MOD_ORDER = Object.keys(MOD_NAMES) as (keyof Mods)[];

/** 0.045 thành "+4,5%" */
export const plus = (x: number): string => `${x < 0 ? "−" : "+"}${Math.abs(Math.round(x * 1000) / 10).toString().replace(".", ",")}%`;
/** "Công +3%, nội lực +10%" */
export const modsText = (m: Readonly<Partial<Mods>>): string => {
  const s = MOD_ORDER.filter((k) => m[k]).map((k) => `${MOD_NAMES[k].toLocaleLowerCase("vi")} ${plus(m[k]!)}`).join(", ");
  return s.charAt(0).toLocaleUpperCase("vi") + s.slice(1);
};
