import { RESOURCE_IDS, production, resourcesAt, storage, type Economy } from "@giang-ho/core";
import { useEffect, useRef, useState } from "preact/hooks";
import { RESOURCE_NAMES, economyAt, num, short, useClock } from "./economy-text";
import { Icon } from "./Icon";
import { RES_ICON, calm, waiting, type ResId } from "./reward";

export const ResIcon = ({ id }: { id: ResId }) => <Icon ten={RES_ICON[id]} co={20} />;

export interface ResourceBarProps {
  economy: Economy;
  /** Giờ máy chủ lúc vẽ. Số tự chạy tiếp từ giờ này */
  now: number;
}

/** Số nhảy quá `gap` thì đếm lên trong nửa giây, có thưởng đang bay tới thì đợi nó chạm ô. Chảy dần theo sản lượng thì cứ thế mà hiện. */
function useCount(id: ResId, n: number, gap: number): number {
  const [shown, set] = useState(n), at = useRef(n), jump = Math.abs(n - at.current) > gap;
  useEffect(() => {
    if (!jump || calm()) { at.current = n; set(n); return; }
    const from = at.current;
    let t0 = 0, frame = requestAnimationFrame(function step(t) {
      if (waiting(id)) { frame = requestAnimationFrame(step); return; }
      const k = Math.min(1, (t - (t0 ||= t)) / 500);
      at.current = from + (n - from) * (1 - (1 - k) ** 3);
      set(at.current);
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [Math.floor(n)]);
  return jump ? shown : n;
}

function Amount({ id, have, room }: { id: ResId; have: number; room: number }) {
  const n = useCount(id, have, room ? 20 : 0), k = room ? have / room : 0, near = k >= 0.9;
  return (
    <div class={`tn${near ? " gap" : ""}`} data-tn={id}>
      <dt><Icon ten={RES_ICON[id]} co={20} /><span class="sr">{id === "danhVong" ? "Danh Vọng" : RESOURCE_NAMES[id]}</span></dt>
      <dd>{short(n)}{near && <><i style={{ "--n": Math.min(1, k) }} /><span class="sr">{k >= 1 ? ", kho đã đầy" : ", kho sắp đầy"}</span></>}</dd>
    </div>
  );
}

/** Dải tài nguyên mỏng ở góc phải trên. Chạm thì hiện số đầy đủ, sản lượng và sức chứa. */
export function ResourceBar({ economy, now }: ResourceBarProps) {
  const [open, setOpen] = useState(false), at = useClock(now), e = economyAt(economy, at);
  const have = resourcesAt(e, at), rate = production(e), room = storage(e);
  return (
    <div class="tai-nguyen troi">
      <span class="dai" /><span class="chi" />
      <dl aria-label="Tài nguyên">
        {RESOURCE_IDS.map((id) => <Amount key={id} id={id} have={have[id]} room={room[id]} />)}
        <Amount id="danhVong" have={e.danhVong} room={0} />
      </dl>
      <button type="button" aria-label="Sản lượng và sức chứa" aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <div class="the res-more" onClick={() => setOpen(false)}>
          {RESOURCE_IDS.map((id) => (
            <p key={id} class={have[id] >= room[id] ? "do" : ""}>
              <Icon ten={RES_ICON[id]} co={20} /><b>{num(have[id])}</b><span class="nhat">/ {num(room[id])}</span><span>{have[id] >= room[id] ? "đầy kho" : `+${num(rate[id])} mỗi giờ`}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
