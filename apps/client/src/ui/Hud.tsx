import { MAP, SECTS, arrivalTime } from "@giang-ho/core";
import type { ArmyView, ErrorCode } from "@giang-ho/protocol";
import type { Game, Plan } from "../game/game";
import type { NetState } from "../net/net";
import type { ZoomLevel } from "../scene/camera";
import type { Place } from "../scene/labels";
import { placeName, type BenchResult, type FrameStats, type ViewState } from "../scene/world";
import { Join, SaveCode, SectMark, type JoinProps } from "./Join";

export interface HudState {
  net: NetState;
  game: Game;
  /** Giờ máy chủ lúc vẽ giao diện */
  now: number;
  view: ViewState | null;
  stats: FrameStats | null;
  showStats: boolean;
  measuring: boolean;
  bench: BenchResult | null;
  picked: Place | null;
  /** Đường tới chỗ đang chọn. null = không tới được */
  plan: Plan | null;
  sending: boolean;
  toast: { text: string; bad: boolean } | null;
  /** Đang hiện mã khôi phục: first = bắt buộc lưu trước khi chơi */
  showCode: { code: string; first: boolean } | null;
  invite: string;
  hasCode: boolean;
}

export interface HudActions {
  zoomTo: (l: ZoomLevel) => void;
  zoomBy: (f: number) => void;
  pick: (p: Place | null) => void;
  toggleStats: () => void;
  measure: () => void;
  join: JoinProps["onJoin"];
  login: (code: string) => Promise<ErrorCode | null>;
  goHome: () => void;
  goArmy: () => void;
  march: () => void;
  recall: () => void;
  openCode: () => void;
  closeCode: () => void;
}

const LEVELS: [ZoomLevel, string][] = [["near", "Gần"], ["mid", "Vừa"], ["far", "Xa"]];
const RING = { outer: "Vùng ngoài", inner: "Vùng trong", center: "Trung tâm" } as const;
const nf = new Intl.NumberFormat("vi-VN");
const region = (id: number) => MAP.regions.find((r) => r.id === id)!;

function netText(n: NetState): string {
  switch (n.status) {
    case "demo": return "Chơi thử với máy";
    case "connecting": return "Đang nối máy chủ…";
    case "online": return `${n.online} người online${n.latency === null ? "" : `, trễ ${n.latency} ms`}`;
    case "lost": return `Mất kết nối, thử lại sau ${n.retryIn} giây`;
    case "outdated": return "Có bản mới, hãy tải lại trang";
  }
}

export function duration(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60);
  if (h) return `${h} giờ ${m % 60} phút`;
  if (m) return `${m} phút ${s % 60} giây`;
  return `${s} giây`;
}

const where = (x: number, z: number) => placeName(x, z) ?? "núi sông hiểm trở";

function armyText(a: ArmyView, now: number): string {
  const end = a.path.at(-1)!, left = arrivalTime(a) - now;
  if (a.state === "dung" || left <= 0) return `Đóng quân ở ${where(...end)}`;
  return a.state === "ve" ? `Đang về, còn ${duration(left)}` : `Đang tới ${where(...end)}, còn ${duration(left)}`;
}

function MarchTo({ s, a }: { s: HudState; a: HudActions }) {
  if (!s.game.me) return null;
  if (!s.plan) return <p class="bad">Quân đang ở đó rồi, hoặc không có đường tới.</p>;
  const out = s.game.myArmies(s.now)[0];
  return (
    <button type="button" class="solid" disabled={s.sending} onClick={a.march}>
      {out ? "Đổi hướng tới đây" : "Điều quân tới đây"}
      <small>Đi mất {duration(s.plan.ms)}</small>
    </button>
  );
}

function Card({ s, a, place }: { s: HudState; a: HudActions; place: Place }) {
  const link = (id: number) => <button type="button" class="link" onClick={() => a.pick({ type: "region", id })}>{region(id).name}</button>;
  let title: string, kind: string, body, go = true;
  if (place.type === "region") {
    const r = region(place.id);
    const passes = MAP.passes.filter((p) => p.links.includes(r.id));
    const sites = MAP.sites.filter((k) => k.region === r.id);
    title = r.name;
    kind = RING[r.ring];
    go = false;
    body = (
      <>
        <p>{passes.length} cửa ải: {passes.map((p) => p.name).join(", ")}.</p>
        <p>{sites.length ? `Danh sơn: ${sites.map((k) => k.name).join(", ")}.` : "Không có danh sơn. Đây là nơi môn phái mới lập tổng đàn."}</p>
      </>
    );
  } else if (place.type === "pass") {
    const p = MAP.passes.find((k) => k.id === place.id)!;
    title = p.name;
    kind = p.type === "gate" ? "Cửa ải" : "Cửa ải trên cầu";
    body = <p>Nối {link(p.links[0])} với {link(p.links[1])}.</p>;
  } else if (place.type === "site") {
    const k = MAP.sites.find((q) => q.id === place.id)!;
    title = k.name;
    kind = "Danh sơn";
    body = <p>Nằm trong {link(k.region)}. Sau này các bang hội sẽ tranh nhau nơi này.</p>;
  } else if (place.type === "base") {
    const b = s.game.bases.get(place.id);
    if (!b) return null;
    const mine = b.id === s.game.me?.id;
    title = b.name;
    kind = mine ? `Tổng đàn của bạn, phái ${SECTS[b.sect].name}` : `Tổng đàn phái ${SECTS[b.sect].name}`;
    go = !mine;
    body = mine
      ? s.hasCode && <button type="button" class="link" onClick={a.openCode}>Xem mã khôi phục</button>
      : <p>Ở {where(b.x, b.z)}. Quân của bạn sẽ dừng trước cổng.</p>;
  } else if (place.type === "army") {
    const q = s.game.armies.get(place.id);
    if (!q || s.game.isHome(q, s.now)) return null;
    const mine = q.owner === s.game.me?.id;
    title = mine ? "Quân của bạn" : `Quân ${q.name}`;
    kind = `Phái ${SECTS[q.sect].name}`;
    go = false;
    body = (
      <>
        <p>{armyText(q, s.now)}.</p>
        {mine && <p class="note">Chạm vào bản đồ để đổi hướng.</p>}
        {mine && q.state !== "ve" && <button type="button" class="solid" disabled={s.sending} onClick={a.recall}>Rút quân về tổng đàn</button>}
      </>
    );
  } else {
    title = where(place.x, place.z);
    kind = `Điểm đến ${Math.round(place.x)}, ${Math.round(place.z)}`;
    body = null;
    if (!s.game.me) return null;
  }
  return (
    <section class="card" aria-label={title}>
      <header><h2>{title}</h2><button type="button" class="close" aria-label="Đóng" onClick={() => a.pick(null)}>×</button></header>
      <p class="kind">{kind}</p>
      {body}
      {go && <MarchTo s={s} a={a} />}
    </section>
  );
}

function Perf({ s, a }: { s: HudState; a: HudActions }) {
  const st = s.stats, b = s.bench;
  const ok = b && b.fps >= 30;
  return (
    <section class="perf" aria-label="Hiệu năng">
      {st && (
        <dl>
          <dt>Khung hình</dt><dd>{Math.round(st.fps)}/giây</dd>
          <dt>Lệnh vẽ</dt><dd>{st.calls} / 150</dd>
          <dt>Tam giác</dt><dd>{nf.format(st.triangles)} / 300.000</dd>
          <dt>Độ nét</dt><dd>×{st.pixelRatio.toFixed(2)}</dd>
        </dl>
      )}
      <button type="button" class="solid" disabled={s.measuring} onClick={a.measure}>{s.measuring ? "Đang đo, xin đừng chạm…" : "Đo máy này (10 giây)"}</button>
      {b && !s.measuring && (
        <p class={ok ? "good" : "bad"} role="status">
          {ok ? "Đạt" : "Chưa đạt"}: trung bình {Math.round(b.fps)} khung hình/giây, lúc chậm nhất {Math.round(b.low)}. Nhiều nhất {b.calls} lệnh vẽ và {nf.format(b.triangles)} tam giác, độ nét ×{b.pixelRatio.toFixed(2)}.
        </p>
      )}
    </section>
  );
}

function ArmyPill({ s, a }: { s: HudState; a: HudActions }) {
  const q = s.game.myArmies(s.now)[0];
  const left = q ? arrivalTime(q) - s.now : 0;
  const state = !q ? "Đang ở tổng đàn" : q.state === "dung" || left <= 0 ? "Đang đóng quân" : `${q.state === "ve" ? "Đang về" : "Đang đi"}, ${duration(left)}`;
  return <button type="button" class="pill army" onClick={a.goArmy}>Đạo quân<small>{state}</small></button>;
}

export function Hud({ s, a }: { s: HudState; a: HudActions }) {
  const me = s.game.me;
  const joining = !me && s.view !== null;
  const busy = joining || !!s.showCode;
  return (
    <>
      <div class={`top${busy ? " behind" : ""}`}>
        <h1>{me ? <><SectMark sect={me.sect} />{me.name}</> : "Giang Hồ Tranh Bá"}</h1>
        <p class={`net ${s.net.status}`} role="status">{netText(s.net)}</p>
      </div>
      {!busy && (
        <div class={`side${s.showStats ? " open" : ""}`}>
          <button type="button" class="pill" onClick={a.goHome}>Tổng đàn</button>
          <ArmyPill s={s} a={a} />
          <button type="button" class="pill perf-toggle" aria-pressed={s.showStats} onClick={a.toggleStats}>Hiệu năng</button>
          {s.showStats && <Perf s={s} a={a} />}
        </div>
      )}
      {!busy && s.picked && <Card s={s} a={a} place={s.picked} />}
      {!busy && s.view && <p class="where">{s.view.region ?? "Núi sông hiểm trở"} <span>{s.view.x}, {s.view.z}</span></p>}
      {!busy && (
        <div class="zoom" role="group" aria-label="Mức phóng">
          <button type="button" aria-label="Phóng to" onClick={() => a.zoomBy(0.6)}>+</button>
          {LEVELS.map(([l, name]) => (
            <button type="button" key={l} aria-pressed={s.view?.level === l} onClick={() => a.zoomTo(l)}>{name}</button>
          ))}
          <button type="button" aria-label="Thu nhỏ" onClick={() => a.zoomBy(1.65)}>−</button>
        </div>
      )}
      {joining && !(s.hasCode && s.net.status !== "online") && (
        <Join demo={s.net.status === "demo"} ready={s.net.status === "online" || s.net.status === "demo"} invite={s.invite} onJoin={a.join} onLogin={a.login} />
      )}
      {me && s.showCode && <SaveCode code={s.showCode.code} first={s.showCode.first} onDone={a.closeCode} />}
      {s.toast && <p class={`toast${s.toast.bad ? " bad" : ""}`} role="alert">{s.toast.text}</p>}
    </>
  );
}

