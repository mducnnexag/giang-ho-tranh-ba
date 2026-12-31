import type { World } from "./world";

export { World } from "./world";

export interface Env {
  WORLD: DurableObjectNamespace<World>;
  ASSETS: Fetcher;
  /** Mã mời chung của máy chủ. Chưa đặt thì không ai lập phái mới được */
  MA_MOI?: string;
  /** Bao nhiêu giây ghi xuống ổ đĩa một lần. Mặc định 15 */
  NHIP_LUU?: string;
  /** Số tài khoản mới tối đa mỗi IP mỗi ngày. Mặc định 5 */
  GIOI_HAN_IP?: string;
}

/** Cửa vào. Chỉ có 10 mili giây CPU mỗi yêu cầu nên chỉ kiểm tra rồi chuyển tiếp. */
export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/ws") return env.ASSETS.fetch(request);
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Cần kết nối WebSocket", { status: 426 });
    }
    // Trang web khác không được mượn trình duyệt người chơi để nối vào
    const origin = request.headers.get("Origin");
    if (origin && (!URL.canParse(origin) || new URL(origin).host !== url.host)) {
      return new Response("Sai nguồn gốc", { status: 403 });
    }
    // Cả game chỉ có đúng một thế giới: gói miễn phí không đủ cho cái thứ hai
    const id = env.WORLD.idFromName("the-gioi-1");
    return env.WORLD.get(id, { locationHint: "apac" }).fetch(request);
  },
} satisfies ExportedHandler<Env>;
