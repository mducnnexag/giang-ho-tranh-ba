import type { ComponentChildren, JSX } from "preact";
import type { HudActions, HudState, Panel } from "./Hud";
import { SoundSettings } from "./SoundSettings";
import { num, timeOf } from "./text";
import { clock } from "./time";
import "./hud.css";

const icon = (d: JSX.Element) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{d}</svg>;
const ICONS = {
  tongDan: icon(<><path d="M2.5 11.5C6 11 9 8.5 12 4.5c3 4 6 6.5 9.5 7" /><path d="M5.5 11.5V20h13v-8.5" /><path d="M9.5 20v-5h5v5" /></>),
  bang: icon(<><circle cx="8.5" cy="8" r="3.2" /><path d="M2.5 19.5c0-3.6 2.6-5.8 6-5.8s6 2.2 6 5.8" /><path d="M15.5 5.2a3.2 3.2 0 0 1 0 5.9M17.8 14.2c2.3.7 3.7 2.6 3.7 5.3" /></>),
  mua: icon(<><path d="M20 14.5A8.3 8.3 0 0 1 9.5 4 8.3 8.3 0 1 0 20 14.5z" /><path d="M16.5 4.5v4M14.5 6.5h4" /></>),
  namBac: icon(<><path d="M4 4l11.5 11.5M20 4L8.5 15.5" /><path d="M13 18l5-5M11 18l-5-5M17 17l3 3M7 17l-3 3" /></>),
  baoCao: icon(<><path d="M6.5 3.5h12v14a3 3 0 0 1-3 3h-10a2.5 2.5 0 0 1-2.5-2.5V17h9v1a2.5 2.5 0 0 0 2.5 2.5" /><path d="M6.5 17V3.5M10 8h5M10 12h5" /></>),
  caiDat: icon(<><path d="M4 7h8M17 7h3M4 17h3M12 17h8" /><circle cx="14.5" cy="7" r="2.5" /><circle cx="9.5" cy="17" r="2.5" /></>),
};

interface ItemProps { name: string; icon: JSX.Element; on: boolean; onClick: () => void; count?: number; countName?: string; note?: string; hot?: boolean }
const Item = (p: ItemProps) => (
  <button type="button" class={p.hot ? "hot-now" : ""} aria-pressed={p.on} onClick={p.onClick}>
    {p.icon}<span>{p.name}</span>
    {p.note && <small>{p.note}</small>}
    {!!p.count && <b class="badge" aria-label={`${p.count} ${p.countName}`}>{p.count}</b>}
  </button>
);

/** Thanh nút chính ở đáy màn hình. Mọi bảng đều mở từ đây. */
export function Dock({ s, a, children }: { s: HudState; a: HudActions; children?: ComponentChildren }) {
  const g = s.game, m = g.season, v = g.arenaNow(s.now), t = v?.tran, is = (p: Panel) => s.panel === p;
  const unread = g.reports.filter((r) => r.id > g.readUpTo).length;
  return (
    <nav class="dock" aria-label="Các bảng">
      <Item name="Tổng đàn" icon={ICONS.tongDan} on={is("mon_phai")} onClick={() => a.openSect("cong_trinh")} />
      {children}
      {m && <Item name="Mùa giải" icon={ICONS.mua} on={is("mua")} onClick={a.openSeason} note={m.pha.tuan ? `Tuần ${m.pha.tuan}` : "Nghỉ"} />}
      {v && <Item name="Nam - Bắc" icon={ICONS.namBac} on={is("nam_bac")} hot={!!t?.toi} onClick={a.openArena} note={t ? clock(t.het - s.now) : timeOf(v.tiep)} />}
      <Item name="Báo cáo" icon={ICONS.baoCao} on={is("bao_cao")} onClick={a.openReports} count={unread} countName="báo cáo mới" />
      <Item name="Cài đặt" icon={ICONS.caiDat} on={is("cai_dat")} onClick={a.openSettings} />
    </nav>
  );
}
export const GuildItem = ({ s, a, todo }: { s: HudState; a: { openGuild: () => void }; todo: number }) =>
  <Item name="Bang hội" icon={ICONS.bang} on={(s.panel as string) === "bang"} onClick={a.openGuild} count={todo} countName="việc đang chờ" />;

function Perf({ s, a }: { s: HudState; a: HudActions }) {
  const st = s.stats, b = s.bench, ok = b && b.fps >= 30;
  return (
    <div class="perf">
      <h3>Hiệu năng</h3>
      {st && (
        <dl>
          <dt>Khung hình</dt><dd>{Math.round(st.fps)}/giây</dd>
          <dt>Lệnh vẽ</dt><dd>{st.calls} / 150</dd>
          <dt>Tam giác</dt><dd>{num(st.triangles)} / 300.000</dd>
          <dt>Độ nét</dt><dd>×{st.pixelRatio.toFixed(2)}</dd>
        </dl>
      )}
      <button type="button" class="ghost" disabled={s.measuring} onClick={a.measure}>{s.measuring ? "Đang đo, xin đừng chạm…" : "Đo máy này (10 giây)"}</button>
      {b && !s.measuring && (
        <p class={ok ? "good" : "bad"} role="status">
          {ok ? "Đạt" : "Chưa đạt"}: trung bình {Math.round(b.fps)} khung hình/giây, lúc chậm nhất {Math.round(b.low)}. Nhiều nhất {b.calls} lệnh vẽ và {num(b.triangles)} tam giác, độ nét ×{b.pixelRatio.toFixed(2)}.
        </p>
      )}
    </div>
  );
}

export function Settings({ s, a }: { s: HudState; a: HudActions }) {
  return (
    <section class="settings" aria-label="Cài đặt">
      <header><h2>Cài đặt</h2><button type="button" class="close" aria-label="Đóng" onClick={a.closePanel}>×</button></header>
      <SoundSettings />
      <Perf s={s} a={a} />
      {s.hasCode && (
        <div>
          <h3>Tài khoản</h3>
          <button type="button" class="ghost" onClick={a.openCode}>Xem mã khôi phục</button>
          <p class="note">Mất mã này là mất môn phái, không ai lấy lại giúp được.</p>
        </div>
      )}
    </section>
  );
}
