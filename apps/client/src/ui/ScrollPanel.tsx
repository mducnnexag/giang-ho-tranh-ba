import { SCROLL, SCROLL_BOOKS, inWarHours, nextWarEnd, scrollPoints, type Point, type ScrollView } from "@giang-ho/core";
import { Bang, De, Thanh } from "./Bang";
import { useClock } from "./economy-text";
import { duration, num, timeOf, where } from "./text";
import { appoint } from "./time";
import "./panels.css";
import "./scroll.css";

export interface ScrollPanelProps {
  scroll: ScrollView;
  /** Giờ máy chủ lúc vẽ. Đồng hồ tự chạy tiếp từ giờ này */
  now: number;
  /** Mã người xem, và phe tính điểm của họ (mã mình, hoặc mã bang) */
  me: number;
  side: number;
  nameOf: (player: number) => string;
  sideName: (side: number) => string;
  /** Sách đang ở đâu: chỗ nằm, đạo quân đang mang, hay tổng đàn đang giữ. null nếu máy chưa biết */
  at: Point | null;
  /** Đưa máy quay tới chỗ có sách */
  onGo: (at: Point) => void;
  onClose?: () => void;
}

const slow = `${SCROLL.slow * 100}%`, strong = `${SCROLL.attack * 100}%`;

/** Ba câu: chuyện gì đang xảy ra, chi tiết, và người xem nên làm gì. */
function story({ scroll: s, me, side, nameOf, at }: ScrollPanelProps, t: number): [title: string, detail: string, tip: string] {
  const mine = s.owner === me, mate = !mine && s.side === side, who = s.owner === null ? "" : mine ? "Bạn" : nameOf(s.owner), place = at ? where(...at) : "đâu đó", left = duration(s.when - t);
  switch (s.phase) {
    case "cho":
      return [`Bí kíp ra lúc ${appoint(s.when, t)}`, `ở ${place}, còn ${left}`, `Đem quân tới đó chờ sẵn. Đứng yên cạnh sách ${SCROLL.grabMs / 1000} giây thì nhặt được.`];
    case "dat":
      return [`Bí kíp ${s.fallen ? "rơi " : ""}ở ${place}`, s.grab ? `${s.grab.owner === me ? "Bạn" : nameOf(s.grab.owner)} nhặt xong sau ${duration(s.grab.done - t)}` : `chưa ai nhặt, còn ${left}`,
        s.grab?.owner === me ? "Đứng yên tại chỗ. Đi đâu hay đánh nhau thì phải đếm lại từ đầu." : `Đứng yên cạnh sách ${(s.fallen ? SCROLL.fallenGrabMs : SCROLL.grabMs) / 1000} giây thì nhặt được. Có người đang đứng nhặt thì đánh họ trước.`];
    case "mang":
      return [`${who} đang mang bí kíp`, `ở ${place}, còn ${left}`, mine
        ? `Đưa sách về tổng đàn trước ${timeOf(s.when)}, không thì sách về lại trung tâm. Bạn đi chậm ${slow}, công tăng ${strong}, và ai cũng thấy bạn ở đâu.`
        : mate ? `Người cùng bang đang mang sách. Đem quân theo che cho họ tới ${timeOf(s.when)}.` : `Đánh thắng đạo quân này thì sách về tay bạn. Họ đi chậm ${slow}, nhưng công tăng ${strong}.`];
    case "giu": {
      const open = inWarHours(t), points = `${scrollPoints(s, s.side!, t)}/${s.goal} điểm`;
      return [`${who} đang giữ bí kíp`, open ? `${points}, còn giữ được ${duration(SCROLL.maxKeepMs - s.kept - Math.max(0, t - s.since))}` : `${points}, được bảo hộ tới ${timeOf(s.since)}`, mine
        ? (open ? "Mỗi phút giữ được 1 điểm. Giữ quân ở nhà, vì lúc này ai cũng công được tổng đàn bạn." : `Từ ${timeOf(s.since)} lại tính điểm, và ai cũng công được tổng đàn bạn. Nhớ cho quân về nhà trước.`)
        : mate ? (open ? "Mỗi phút cả bang được 1 điểm. Cho quân tới giúp giữ, vì lúc này ai cũng công được tổng đàn đó." : `Từ ${timeOf(s.since)} lại tính điểm cho cả bang.`) : (open ? `Phá được tổng đàn này trước ${timeOf(nextWarEnd(t))} thì sách về tay bạn.` : `Từ ${timeOf(s.since)} mới công được tổng đàn này.`)];
    }
  }
}

/** Bảng bí kíp: sách đang ở đâu, nên làm gì, và phe nào sắp đủ điểm. */
export function ScrollPanel(p: ScrollPanelProps) {
  const t = useClock(p.now), { scroll: s, side, at } = p, book = SCROLL_BOOKS[s.book]!;
  const [title, detail, tip] = story(p, t);
  const all = [...new Set([...Object.keys(s.points).map(Number), ...(s.side === null ? [] : [s.side])])].map((id) => ({ id, n: scrollPoints(s, id, t) })).filter((x) => x.n > 0 || x.id === s.side).sort((a, b) => b.n - a.n || a.id - b.id);
  const rows = all.slice(0, 3), mine = all.find((x) => x.id === side), known = SCROLL_BOOKS.filter((_, i) => s.learned.some((l) => (l.side === side || l.side === -p.me) && l.book === i));
  if (mine && !rows.includes(mine)) rows.push(mine);
  return (
    <Bang ten="Bí kíp" lop="scroll-status vua" onClose={p.onClose}>
      <div class="hai-cot">
        <div class="cot-hinh">
          <De ten="sk-bi-kip" co={112} />
          <h3 class="to">{book.name}</h3>
          <p class="tot"><b>{book.text}</b></p>
          <p class="nhat nho-chu">{known.includes(book) ? "Bạn đã học quyển này. Giữ sách để người khác không học được." : `${side > 0 ? "Bang nào" : "Ai"} đủ ${num(s.goal)} điểm trước thì học được, tới hết mùa.${side < 0 ? " Vào bang thì cả bang góp chung điểm." : ""}`}</p>
        </div>
        <div class="cot-viec sach">
          <div class="scroll-head canh-giua"><h3 class="to">{title}</h3><p class="nhat">{detail}</p></div>
          {rows.length > 0 && (
            <ol>
              {rows.map((r) => (
                <li key={r.id} class={r.id === side ? "minh" : ""}>
                  <span class="cap">{all.indexOf(r) + 1}</span><b>{r.id === side ? (side > 0 ? "Bang bạn" : "Bạn") : p.sideName(r.id)}</b><Thanh value={Math.min(r.n, s.goal)} max={s.goal} nhan="Điểm" kim={r.id === side} /><b>{num(r.n)}</b>
                </li>
              ))}
            </ol>
          )}
          <p class="canh-giua">{tip}</p>
          {at && <button type="button" class="nut giua" onClick={() => { p.onClose?.(); p.onGo(at); }}>Xem trên bản đồ</button>}
          {known.length > 0 && <p class="nhat canh-giua nho-chu">Đã học: {known.map((b) => b.name).join(", ")}</p>}
        </div>
      </div>
    </Bang>
  );
}
