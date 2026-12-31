import { useState } from "preact/hooks";
import type { ZoomLevel } from "../scene/camera";
import { Bang } from "./Bang";
import type { HudActions, HudState } from "./Hud";
import { Icon } from "./Icon";
import { SoundSettings } from "./SoundSettings";
import { num } from "./text";

interface ItemProps { name: string; ten: string; onClick: () => void; count?: number; countName?: string; tabIndex: number }
const Item = (p: ItemProps) => (
  <button type="button" class="mon" tabIndex={p.tabIndex} onClick={p.onClick}>
    <Icon ten={p.ten} co={32} />{p.name}{!!p.count && <b class="bao" aria-label={`, ${p.count} ${p.countName}`}>{p.count}</b>}
  </button>
);

const KEY = "menu-gap";
const remembered = (): boolean => { try { return localStorage.getItem(KEY) !== "1"; } catch { return true; } };

/** Menu ở góc phải dưới. Nút chong chóng mở hoặc gập, và nhớ lựa chọn. shut = đang chọn mục tiêu nên gập tạm. */
export function Dock({ s, a, todo, shut }: { s: HudState; a: HudActions; todo: number; shut: boolean }) {
  const [open, setOpen] = useState(remembered), [peek, setPeek] = useState(false);
  const g = s.game, unread = g.reports.filter((r) => r.id > g.readUpTo).length, total = todo + unread, shown = shut ? peek : open, tabIndex = shown ? 0 : -1;
  if (!shut && peek) setPeek(false);
  const flip = () => {
    if (shut) return setPeek(!peek);
    try { localStorage.setItem(KEY, open ? "1" : "0"); } catch { /* trình duyệt cấm lưu thì thôi */ }
    setOpen(!open);
  };
  return (
    <nav class={`dock menu troi${shown ? "" : " gap-lai"}`} aria-label="Các bảng">
      <div>
        <Item name="Tổng đàn" ten="menu-tong-dan" tabIndex={tabIndex} onClick={() => a.openSect("cong_trinh")} />
        <Item name="Hiệp khách" ten="menu-hiep-khach" tabIndex={tabIndex} onClick={() => a.openSect("hiep_khach")} />
        <Item name="Võ học" ten="menu-vo-hoc" tabIndex={tabIndex} onClick={a.openMartial} />
        <Item name="Bang hội" ten="menu-bang-hoi" tabIndex={tabIndex} onClick={a.openGuild} count={todo} countName="việc đang chờ" />
        <Item name="Báo cáo" ten="menu-bao-cao" tabIndex={tabIndex} onClick={a.openReports} count={unread} countName="báo cáo mới" />
      </div>
      <button type="button" class="tron" aria-label={shown ? "Gập menu" : `Mở menu${total ? `, ${total} việc mới` : ""}`} aria-expanded={shown} onClick={flip}>
        <span class="chong-chong" />{!shown && total > 0 && <b class="bao" aria-hidden="true">{total}</b>}
      </button>
    </nav>
  );
}

function Perf({ s, a }: { s: HudState; a: HudActions }) {
  const st = s.stats, b = s.bench, ok = b && b.fps >= 30;
  return (
    <div class="perf">
      <div class="dau-muc"><h3 class="vua-chu">Hiệu năng</h3><button type="button" class="nut" disabled={s.measuring} onClick={a.measure}>{s.measuring ? "Đang đo" : "Đo máy này"}</button></div>
      {s.measuring && <p class="nhat" role="status">Đo trong 10 giây, xin đừng chạm.</p>}
      {st && (
        <dl>
          <dt>Khung hình</dt><dd>{Math.round(st.fps)}/giây</dd>
          <dt>Lệnh vẽ</dt><dd>{st.calls} / 150</dd>
          <dt>Tam giác</dt><dd>{num(st.triangles)} / 300.000</dd>
          <dt>Độ nét</dt><dd>×{st.pixelRatio.toFixed(2)}</dd>
        </dl>
      )}
      {b && !s.measuring && (
        <p class={ok ? "" : "do"} role="status">
          {ok ? "Đạt" : "Chưa đạt"}: trung bình {Math.round(b.fps)} khung hình/giây, lúc chậm nhất {Math.round(b.low)}. Nhiều nhất {b.calls} lệnh vẽ và {num(b.triangles)} tam giác, độ nét ×{b.pixelRatio.toFixed(2)}.
        </p>
      )}
    </div>
  );
}

const LEVELS: [ZoomLevel, string][] = [["near", "Gần"], ["mid", "Vừa"], ["far", "Xa"]];

export function Settings({ s, a }: { s: HudState; a: HudActions }) {
  return (
    <Bang ten="Cài đặt" lop="settings nho gon" onClose={a.closePanel}>
      <div class="cuon">
        <SoundSettings />
        <div class="dau-muc">
          <h3 class="vua-chu">Mức phóng</h3>
          <div class="hang" role="group" aria-label="Mức phóng bản đồ">{LEVELS.map(([l, name]) => <button type="button" key={l} class="co" aria-pressed={s.view?.level === l} onClick={() => a.zoomTo(l)}>{name}</button>)}</div>
        </div>
        <Perf s={s} a={a} />
        {s.hasCode && (
          <div>
            <div class="dau-muc"><h3 class="vua-chu">Tài khoản</h3><button type="button" class="nut" onClick={a.openCode}>Xem mã khôi phục</button></div>
            <p class="nhat">Mất mã này là mất môn phái, không ai lấy lại giúp được.</p>
          </div>
        )}
      </div>
    </Bang>
  );
}
