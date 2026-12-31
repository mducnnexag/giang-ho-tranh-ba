import type { TroopId } from "@giang-ho/core";

const FILES = import.meta.glob<string>("./skin/icon/*.webp", { eager: true, query: "?url", import: "default" });
/** Chưa có hình riêng thì mượn hình gần nghĩa nhất. Thêm tệp đúng tên là tự dùng tệp đó. */
const STAND_IN: Record<string, string> = { "hd-ve-nha": "menu-tong-dan", "hd-chon-quan": "menu-hiep-khach" };
const found = (ten: string): string => (FILES[`./skin/icon/${ten}.webp`] ? ten : STAND_IN[ten] ?? ten);

export const iconUrl = (ten: string): string | undefined => FILES[`./skin/icon/${found(ten)}.webp`];
/** Hình này đã có sẵn đĩa tròn phía sau. */
export const hasDisc = (ten: string): boolean => /^(hd|tt)-/.test(found(ten));

/** Tên icon theo tools/art/ui/QUY-TAC-ICON.md, ví dụ "res-luong". Cỡ chỉ được là một trong các cỡ ở đó. */
export function Icon({ ten, co, chu = "" }: { ten: string; co: 16 | 20 | 28 | 32 | 56 | 112; chu?: string }) {
  const src = iconUrl(ten);
  // Thiếu hình thì chừa chỗ trống, không để trình duyệt vẽ ô ảnh vỡ
  return src ? <img class={`i${co}`} src={src} width={co} height={co} alt={chu} draggable={false} /> : <span class={`i${co}`} />;
}

/** Hình của ba hệ quân. Khinh công cầm kiếm nên dùng hình thanh kiếm. */
export const HE: Record<TroopId, string> = { quyen: "he-quyen", khinh: "he-kiem", am: "he-am" };

/** Nút tròn đồng: đĩa 44, riêng nút Đánh là 56. */
export function Disc({ ten, big }: { ten: string; big?: boolean }) {
  const src = iconUrl(ten);
  return <span class={`tron${hasDisc(ten) ? ` hanh${big ? " chinh" : ""}` : ""}`}>{src && <img src={src} alt="" draggable={false} />}</span>;
}
