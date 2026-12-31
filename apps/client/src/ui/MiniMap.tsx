import { MAP } from "@giang-ho/core";
import type { ZoomLevel } from "../scene/camera";
import type { HudActions, HudState } from "./Hud";

const LEVELS: [ZoomLevel, string][] = [["near", "Gần"], ["mid", "Vừa"], ["far", "Xa"]];
/** Chấm trên hình tròn. Nơi sát góc bản đồ thì ép vào trong vành. */
function dot(x: number, z: number, r: number): { cx: number; cy: number; r: number } {
  const u = (x / MAP.size - 0.5) * 40, v = (z / MAP.size - 0.5) * 40, k = Math.min(1, 16.5 / Math.max(1, Math.hypot(u, v)));
  return { cx: 22 + u * k, cy: 22 + v * k, r };
}

/** Góc trái dưới: bản đồ nhỏ đổi gần với xa, tên nơi đang nhìn. Máy tính có thêm hàng nút mức phóng. */
export function MiniMap({ s, a }: { s: HudState; a: HudActions }) {
  const v = s.view, me = s.game.me, near = v?.level === "near", away = !!me && !!v && Math.hypot(me.base[0] - v.x, me.base[1] - v.z) > 30;
  return (
    <>
      <div class="zoom" role="group" aria-label="Mức phóng">
        <button type="button" class="flip" aria-label={near ? "Toàn cảnh" : "Lại gần"} onClick={() => a.zoomTo(near ? "far" : "near")}>
          <span class="ban-do-nho" />
          <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true">
            <circle class="nen-vong" cx="22" cy="22" r="20" /><circle class="vien" cx="22" cy="22" r="20.5" />
            {v && <circle class="nhin" {...dot(v.x, v.z, 4.5)} />}{me && <circle class="nha-minh" {...dot(me.base[0], me.base[1], 3)} />}
          </svg>
        </button>
        <span class="muc-phong troi">
          <button type="button" aria-label="Thu nhỏ" onClick={() => a.zoomBy(1.65)}>−</button>
          {LEVELS.map(([l, name]) => <button type="button" key={l} aria-pressed={v?.level === l} onClick={() => a.zoomTo(l)}>{name}</button>)}
          <button type="button" aria-label="Phóng to" onClick={() => a.zoomBy(0.6)}>+</button>
        </span>
      </div>
      {v && (me ? (
        <button type="button" class="where troi" aria-label={`Đang xem ${v.region ?? "núi sông hiểm trở"} ${v.x}, ${v.z}. Về tổng đàn`} onClick={a.goHome}>{v.region ?? "Núi sông hiểm trở"} {v.x}, {v.z}{away && <b>Về nhà</b>}</button>
      ) : <p class="where troi">{v.region ?? "Núi sông hiểm trở"} {v.x}, {v.z}</p>)}
    </>
  );
}
