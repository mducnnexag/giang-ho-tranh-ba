import { SCROLL_BOOKS, type ScrollEvent } from "@giang-ho/core";
import type { ServerMessage } from "@giang-ho/protocol";
import { timeOf, where } from "./text";

/** Một câu báo chuyện vừa xảy ra với bí kíp. bad = chuyện xấu cho người xem. Không có gì đáng báo thì trả về null. */
export function scrollNews(m: ServerMessage & { t: "biKip" }, me: number): { text: string; bad: boolean } | null {
  const last = m.moi.at(-1);
  return last ? { text: line(last, (id) => (id === null ? "" : id === me ? "Bạn" : (m.ten[id] ?? "Một môn phái")), me), bad: last.type === "mat" && last.from === me } : null;
}

function line(e: ScrollEvent, name: (id: number | null) => string, me: number): string {
  switch (e.type) {
    case "hien": return `Bí kíp đã xuất hiện ở ${where(...e.place)}!`;
    case "nhat": return e.unit.owner === me ? "Bạn đã nhặt được bí kíp. Mau rút quân về tổng đàn!" : `${name(e.unit.owner)} đã nhặt được bí kíp!`;
    case "mat": return e.unit ? `${name(e.unit.owner)} đã đoạt bí kíp từ tay ${e.from === me ? "bạn" : name(e.from)}!` : `${name(e.from)} đánh rơi bí kíp ở ${where(...e.place)}!`;
    case "ve_nha": return `${name(e.owner)} đã đưa bí kíp về tổng đàn.`;
    case "tam_dung": return `Hết giờ tranh đoạt. ${name(e.owner)} giữ bí kíp tới tối mai.`;
    case "ve_trung_tam": return `${e.why === "du_diem" ? `${name(e.from)} giữ mãi mà không luyện thành. ` : ""}Bí kíp đã trở lại vùng trung tâm, ${timeOf(e.when)} lại xuất hiện.`;
    case "hoc_duoc": return `${name(e.owner)} đã lĩnh hội ${SCROLL_BOOKS[e.book]!.name}!`;
  }
}
