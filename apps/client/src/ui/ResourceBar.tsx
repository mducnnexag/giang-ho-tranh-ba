import { RESOURCE_IDS, production, resourcesAt, storage, type Economy, type Resources } from "@giang-ho/core";
import { useEffect, useRef, useState } from "preact/hooks";
import { RESOURCE_NAMES, economyAt, num, short, useClock } from "./economy-text";
import { Icon } from "./Icon";

type ResId = keyof Resources | "danhVong";
const ICONS: Record<ResId, string> = { luong: "res-luong", go: "res-go", sat: "res-sat", danhVong: "res-danh-vong" };
export const ResIcon = ({ id }: { id: ResId }) => <Icon ten={ICONS[id]} co={20} />;

export interface ResourceBarProps {
  economy: Economy;
  /** Giờ máy chủ lúc vẽ. Số tự chạy tiếp từ giờ này */
  now: number;
}

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Số nhảy vọt thì đếm lên trong nửa giây, còn chảy dần theo sản lượng thì cứ thế mà hiện. */
function useCount(n: number): number {
  const [shown, set] = useState(n), at = useRef(n), jump = Math.abs(n - at.current) > Math.max(5, at.current * 0.01);
  useEffect(() => {
    if (!jump || calm()) { at.current = n; set(n); return; }
    const from = at.current, t0 = performance.now();
    let id = requestAnimationFrame(function step(t) {
      const k = Math.min(1, Math.max(0, t - t0) / 500);
      at.current = from + (n - from) * (1 - (1 - k) ** 3);
      set(at.current);
      if (k < 1) id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [Math.floor(n)]);
  return jump ? shown : n;
}

function Amount({ id, have, room }: { id: ResId; have: number; room: number }) {
  const n = useCount(have), k = room ? have / room : 0, near = k >= 0.9;
  return (
    <div class={`tn${near ? " gap" : ""}`}>
      <dt><Icon ten={ICONS[id]} co={20} /><span class="sr">{id === "danhVong" ? "Danh Vọng" : RESOURCE_NAMES[id]}</span></dt>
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
              <Icon ten={ICONS[id]} co={20} /><b>{num(have[id])}</b><span class="nhat">/ {num(room[id])}</span><span>{have[id] >= room[id] ? "đầy kho" : `+${num(rate[id])} mỗi giờ`}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
