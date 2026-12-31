import { NIGHT } from "@giang-ho/core";
import type { HudActions, HudState } from "./Hud";
import { Icon } from "./Icon";
import { duration } from "./text";
import { clock } from "./time";

/** Chỉ một đơn vị cho gọn. Dưới một giờ mới đếm từng giây. */
const left = (ms: number): string => (ms >= 86_400_000 ? `${Math.floor(ms / 86_400_000)} ngày` : ms >= 3_600_000 ? `${Math.floor(ms / 3_600_000)} giờ` : clock(ms));

interface EventProps { ten: string; name: string; note: string; say: string; live?: boolean; onClick: () => void }
const Event = ({ ten, name, note, say, live, onClick }: EventProps) => (
  <button type="button" class={`mon${live ? " gap" : ""}`} aria-label={`${name}, ${say}`} onClick={onClick}>
    {live && <span class="quang" />}<Icon ten={ten} co={28} />{note}
  </button>
);

/** Hàng sự kiện dưới dải tài nguyên. Đang diễn ra thì có hào quang và chữ vàng. */
export function Events({ s, a }: { s: HudState; a: HudActions }) {
  const g = s.game, book = g.scrollSoon(s.now) ? g.scroll!.sach : null, n = g.night, v = g.arenaNow(s.now), t = v?.tran, m = g.season;
  const soon = n && (n.phase !== "cho" || n.start - s.now < 86_400_000), end = n ? n.start + (n.phase === "dien" ? NIGHT.lengthMs : 0) - s.now : 0;
  return (
    <div class="su-kien troi lui" role="group" aria-label="Sự kiện">
      {book && <Event ten="sk-bi-kip" name="Bí kíp" live={book.phase !== "cho"} note={left(book.when - s.now)} say={book.phase === "cho" ? `còn ${duration(book.when - s.now)} nữa thì ra` : "đang diễn ra"} onClick={a.openScroll} />}
      {soon && <Event ten="sk-dao-kinh" name="Đạo Kinh Đêm" live={n.phase === "dien"} note={left(end)} say={n.phase === "dien" ? `đang diễn ra, còn ${duration(end)}` : `còn ${duration(end)} nữa thì mở`} onClick={a.openNight} />}
      {v && <Event ten="sk-nam-bac" name="Nam - Bắc" live={!!t} note={left((t ? t.het : v.tiep) - s.now)} say={t ? `${t.toi ? "bạn đang trong trận, " : ""}còn ${duration(t.het - s.now)}` : `còn ${duration(v.tiep - s.now)} nữa thì mở`} onClick={a.openArena} />}
      {m && <Event ten="sk-mua-giai" name="Mùa giải" note={m.pha.tuan ? `Tuần ${m.pha.tuan}` : "Nghỉ"} say={m.pha.tuan ? `tuần ${m.pha.tuan}` : "đang nghỉ giữa hai mùa"} onClick={a.openSeason} />}
    </div>
  );
}
