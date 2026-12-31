import { HEROES, arrivalTime } from "@giang-ho/core";
import type { ArmyView } from "@giang-ho/protocol";
import type { HudActions, HudState } from "./Hud";
import { Icon } from "./Icon";
import { SectMark } from "./Join";
import { duration, targetName } from "./text";
import { clock } from "./time";

/** Đạo quân đang làm gì: hình, chữ dưới chân dung, câu đầy đủ, và phần quân còn đứng được. */
function doing(s: HudState, q: ArmyView): { ten: string; note: string; say: string; hp: number } {
  const left = arrivalTime(q) - s.now, con = s.game.battles.get(q.id)?.[2] ?? 1;
  if (q.state === "danh") return { ten: "tt-danh", note: `${Math.round(con * 100)}%`, say: `Đang đánh, còn ${Math.round(con * 100)}%`, hp: con };
  if (q.lay) return { ten: "tt-giu", note: clock(q.lay - s.now), say: `Đang lấy sách, ${duration(q.lay - s.now)}`, hp: 1 };
  if (q.state === "dung" && q.muc !== null) return { ten: "tt-giu", note: "Giữ", say: `Đang giữ ${targetName(s.game, q.muc) ?? "ải"}`, hp: 1 };
  if (q.state === "dung" || left <= 0) return { ten: "tt-giu", note: "Đóng", say: "Đang đóng quân", hp: 1 };
  return q.state === "ve" ? { ten: "tt-ve", note: clock(left), say: `${q.thua ? "Đang chạy về" : "Đang về"}, ${duration(left)}`, hp: 1 } : { ten: "tt-di", note: clock(left), say: `Đang đi, ${duration(left)}`, hp: 1 };
}

/** Các đạo quân đang ở ngoài, xếp dọc mép phải. Vòng quanh chân dung là số quân còn lại. Không có đạo nào thì để trống. */
export function ArmyList({ s, a }: { s: HudState; a: HudActions }) {
  const list = s.game.myArmies(s.now), many = list.length > 1;
  return (
    <div class="armies">
      {list.map((q) => {
        const d = doing(s, q), name = q.doi ? "Hội quân" : many ? `Đạo ${q.slot + 1}` : "Đạo quân";
        return (
          <button type="button" key={q.id} class={`pill army quan troi${q.state === "danh" ? " fighting" : ""}`} onClick={() => a.goArmy(q.id)}>
            <span class="sr">{name}{q.tuong && `, ${HEROES[q.tuong].name} dẫn đầu`}. </span>
            <span class="vong">
              <span class="mat">{q.tuong ? <img src={`${import.meta.env.BASE_URL}portraits/${q.tuong}.png`} alt="" /> : <SectMark sect={q.sect} />}</span>
              <svg width="42" height="42" viewBox="0 0 42 42" fill="none" aria-hidden="true"><circle class="nen-vong" cx="21" cy="21" r="18.5" /><circle class="mau" cx="21" cy="21" r="18.5" pathLength="100" stroke-dasharray={`${Math.round(d.hp * 100)} 100`} transform="rotate(-90 21 21)" /><circle class="vien" cx="21" cy="21" r="20.3" /></svg>
              <Icon ten={d.ten} co={16} />
            </span>
            <small><span class="sr">{d.say}</span><span aria-hidden="true">{d.note}</span></small>
          </button>
        );
      })}
    </div>
  );
}
