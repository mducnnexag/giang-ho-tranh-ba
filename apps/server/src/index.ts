import { adminDoor, isAdminPath } from "./admin";
import type { World } from "./world";

export { World } from "./world";

export interface Env {
  WORLD: DurableObjectNamespace<World>;
  ASSETS: Fetcher;
  /** Mã mời chung của máy chủ. Chưa đặt thì không ai lập phái mới được */
  MA_MOI?: string;
  /** Khóa trang quản trị /quan-tri, ít nhất 16 ký tự, không dấu. Chưa đặt thì trang đó không tồn tại */
  KHOA_QUAN_TRI?: string;
  /** Bao nhiêu giây ghi xuống ổ đĩa một lần. Mặc định 15 */
  NHIP_LUU?: string;
  /** Số tài khoản mới tối đa mỗi IP mỗi ngày. Mặc định 5 */
  GIOI_HAN_IP?: string;
  /** Tua nhanh mùa giải để thử: 672 là 4 tuần nén còn 1 giờ, 0 là mở hết ngay. Mặc định 1 */
  MUA_TOC_DO?: string;
  /** Người mới được bảo hộ bao nhiêu giờ. Mặc định 24. Đặt 0 khi chơi thử với bạn bè */
  BAO_HO_GIO?: string;
  /** Đặt 0 để tắt mười môn phái máy */
  BOT?: string;
  /** Đặt 1 để chơi thử bí kíp: sách hiện sau vài giây và khung tranh đoạt mở cả ngày. Không dùng trên máy chủ thật */
  BI_KIP_NGAY?: string;
}

/** Cửa vào. Chỉ có 10 mili giây CPU mỗi yêu cầu nên chỉ kiểm tra rồi chuyển tiếp. */
export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    // Cả game chỉ có đúng một thế giới: gói miễn phí không đủ cho cái thứ hai
    const world = () => env.WORLD.get(env.WORLD.idFromName("the-gioi-1"), { locationHint: "apac" });
    if (isAdminPath(url.pathname)) return adminDoor(request, env.KHOA_QUAN_TRI) ?? world().fetch(request);
    if (url.pathname !== "/ws") return env.ASSETS.fetch(request);
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Cần kết nối WebSocket", { status: 426 });
    }
    // Trang web khác không được mượn trình duyệt người chơi để nối vào
    const origin = request.headers.get("Origin");
    if (origin && (!URL.canParse(origin) || new URL(origin).host !== url.host)) {
      return new Response("Sai nguồn gốc", { status: 403 });
    }
    return world().fetch(request);
  },
} satisfies ExportedHandler<Env>;
