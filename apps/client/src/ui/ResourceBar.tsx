import { RESOURCE_IDS, production, resourcesAt, storage, type Economy, type Resources } from "@giang-ho/core";
import type { JSX } from "preact";
import { RESOURCE_NAMES, economyAt, num, useClock } from "./economy-text";
import "./panels.css";

const PATHS: Record<keyof Resources | "danhVong", JSX.Element> = {
  luong: <><path d="M4 10c0-4 3-6.5 6-6.5S16 6 16 10z" fill="#f4e3b0" stroke="#8a6414" stroke-width="1.3" /><path d="M2.5 10h15c0 4-3 6.8-7.5 6.8S2.5 14 2.5 10z" fill="#a8741a" /></>,
  go: <><rect x="6" y="3.5" width="12" height="7" rx="3.5" fill="#7a5230" /><rect x="2" y="9.5" width="13" height="7.5" rx="3.75" fill="#94663c" /><circle cx="5.8" cy="13.2" r="3.6" fill="#e3c08c" /><circle cx="5.8" cy="13.2" r="1.5" fill="none" stroke="#94663c" stroke-width="1.1" /></>,
  sat: <><path d="M5.5 6h9l3.5 9.5H2z" fill="#66757c" /><path d="M5.5 6h9l-1.6 3.2H7.1z" fill="#a9b8bd" /></>,
  danhVong: <><path d="M4 2.5v15" stroke="#5b2a1c" stroke-width="1.8" stroke-linecap="round" /><path d="M5 3.5h11.5l-3 4 3 4H5z" fill="#a92b20" /></>,
};
export const ResIcon = ({ id }: { id: keyof typeof PATHS }) => <svg class="res-icon" viewBox="0 0 20 20" aria-hidden="true">{PATHS[id]}</svg>;

export interface ResourceBarProps {
  economy: Economy;
  /** Giờ máy chủ lúc vẽ. Số tự chạy tiếp từ giờ này */
  now: number;
}

/** Thanh tài nguyên trên cùng. Đặt trước .top và .side trong #hud, hai khối đó sẽ tự lùi xuống khi màn hình hẹp. */
export function ResourceBar({ economy, now }: ResourceBarProps) {
  const at = useClock(now), e = economyAt(economy, at);
  const have = resourcesAt(e, at), rate = production(e), room = storage(e);
  return (
    <dl class="resbar" aria-label="Tài nguyên">
      {RESOURCE_IDS.map((id) => {
        const full = have[id] >= room[id];
        return (
          <div key={id} class={full ? "full" : undefined}>
            <dt><ResIcon id={id} /><span class="sr">{RESOURCE_NAMES[id]}</span></dt>
            <dd>{num(have[id])}<small>{full ? "đầy kho" : `+${num(rate[id])}/giờ`}</small></dd>
          </div>
        );
      })}
      <div>
        <dt><ResIcon id="danhVong" /><span class="sr">Danh Vọng</span></dt>
        <dd>{num(e.danhVong)}<small>danh vọng</small></dd>
      </div>
    </dl>
  );
}
