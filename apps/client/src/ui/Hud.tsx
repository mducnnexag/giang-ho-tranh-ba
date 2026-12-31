import { HEROES, arrivalTime, type Muster, type Point, type Stances } from "@giang-ho/core";
import type { ArmyView, ErrorCode, LuanView } from "@giang-ho/protocol";
import type { Game, Plan } from "../game/game";
import type { NetState } from "../net/net";
import type { ZoomLevel } from "../scene/camera";
import type { Place } from "../scene/labels";
import type { BenchResult, FrameStats, ViewState } from "../scene/world";
import { ArenaView, type ArenaViewProps } from "./ArenaView";
import { Alarm, Card } from "./Card";
import { DuelDialog } from "./DuelDialog";
import { Join, SaveCode, SectMark, type JoinProps } from "./Join";
import { MartialPanel, type MartialPanelProps } from "./MartialPanel";
import { MusterDialog } from "./Muster";
import { Reports } from "./Reports";
import { ResourceBar } from "./ResourceBar";
import { ScrollPanel } from "./ScrollPanel";
import { QuestPill, SectPanel, type SectActions, type SectTab } from "./SectPanel";
import { SeasonPanel, type SeasonPanelProps } from "./SeasonPanel";
import { SoundSettings } from "./SoundSettings";
import { duration, num, timeOf } from "./text";
import { clock } from "./time";

/** Một cách đi tới nơi đang chọn: đạo quân đang ở ngoài, hoặc đạo mới từ nhà. */
export interface Choice {
  slot: number;
  army: ArmyView | null;
  /** Quân sẽ đi nếu là đạo mới */
  muster: Muster | null;
  plan: Plan;
}
export type Panel = "bao_cao" | "chon_quan" | "mon_phai" | "vo_hoc" | "mua" | "nam_bac" | null;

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
  /** Ai đi được tới chỗ đang chọn, cách đầu tiên là cách đề nghị */
  choices: Choice[];
  /** Vì sao không ai đi được */
  nobody: string | null;
  panel: Panel;
  tab: SectTab;
  sending: boolean;
  toast: { text: string; bad: boolean } | null;
  /** Đang hiện mã khôi phục: first = bắt buộc lưu trước khi chơi */
  showCode: { code: string; first: boolean } | null;
  invite: string;
  hasCode: boolean;
  /** Lần luận võ đang hiện trên màn hình */
  luan: LuanView | null;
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
  goArmy: (id: number) => void;
  goTo: (p: Place) => void;
  goPoint: (o: Point) => void;
  send: (c: Choice, m?: Muster) => void;
  recall: (slot: number) => void;
  scout: () => void;
  trap: () => void;
  openMuster: () => void;
  openReports: () => void;
  openSect: (tab: SectTab) => void;
  sect: SectActions;
  openSeason: () => void;
  season: Pick<SeasonPanelProps, "onSide" | "onDefect" | "onRule" | "onWear" | "onFind">;
  openArena: () => void;
  arena: Pick<ArenaViewProps, "onJoin" | "onLeave" | "onOrder" | "onStage" | "onOpenNow">;
  martial: Pick<MartialPanelProps, "onLearn" | "onEquip" | "onUnequip" | "onAddPoints" | "onResetPoints" | "onClose">;
  pickStances: (the: Stances) => void;
  closeDuel: () => void;
  serverNow: () => number;
  closePanel: () => void;
  openCode: () => void;
  closeCode: () => void;
}

const LEVELS: [ZoomLevel, string][] = [["near", "Gần"], ["mid", "Vừa"], ["far", "Xa"]];

function netText(n: NetState): string {
  switch (n.status) {
    case "demo": return "Chơi thử với máy";
    case "connecting": return "Đang nối máy chủ…";
    case "online": return `${n.online} người online${n.latency === null ? "" : `, trễ ${n.latency} ms`}`;
    case "lost": return `Mất kết nối, thử lại sau ${n.retryIn} giây`;
    case "outdated": return "Có bản mới, hãy tải lại trang";
    case "locked": return "Tài khoản này đã bị khóa. Hãy liên hệ chủ máy chủ";
  }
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
          <dt>Tam giác</dt><dd>{num(st.triangles)} / 300.000</dd>
          <dt>Độ nét</dt><dd>×{st.pixelRatio.toFixed(2)}</dd>
        </dl>
      )}
      <button type="button" class="solid" disabled={s.measuring} onClick={a.measure}>{s.measuring ? "Đang đo, xin đừng chạm…" : "Đo máy này (10 giây)"}</button>
      {b && !s.measuring && (
        <p class={ok ? "good" : "bad"} role="status">
          {ok ? "Đạt" : "Chưa đạt"}: trung bình {Math.round(b.fps)} khung hình/giây, lúc chậm nhất {Math.round(b.low)}. Nhiều nhất {b.calls} lệnh vẽ và {num(b.triangles)} tam giác, độ nét ×{b.pixelRatio.toFixed(2)}.
        </p>
      )}
    </section>
  );
}

function ArmyPills({ s, a }: { s: HudState; a: HudActions }) {
  const list = s.game.myArmies(s.now), many = list.length > 1;
  if (!list.length) return <button type="button" class="pill army" onClick={a.goHome}>Đạo quân<small>Đang ở tổng đàn</small></button>;
  return (
    <>
      {list.map((q) => {
        const left = arrivalTime(q) - s.now, con = s.game.battles.get(q.id)?.[2];
        const state = q.state === "danh" ? `Đang đánh${con === undefined ? "" : `, còn ${Math.round(con * 100)}%`}` : q.state === "dung" || left <= 0 ? "Đang đóng quân" : `${q.state === "ve" ? (q.thua ? "Đang chạy về" : "Đang về") : "Đang đi"}, ${duration(left)}`;
        return <button type="button" key={q.id} class={`pill army${q.state === "danh" ? " fighting" : ""}`} onClick={() => a.goArmy(q.id)}>{many ? `Đạo ${q.slot + 1}` : "Đạo quân"}<small>{state}</small></button>;
      })}
    </>
  );
}

/** Hai nút mùa giải: tuần này là tuần gì, và trận Nam - Bắc tới đâu rồi. */
function SeasonPills({ s, a }: { s: HudState; a: HudActions }) {
  const m = s.game.season, v = s.game.arenaNow(s.now), t = v?.tran;
  return (
    <div class="season-pills">
      {m && <button type="button" class="pill army" onClick={a.openSeason}>Mùa giải<small>{m.pha.tuan ? `Tuần ${m.pha.tuan}` : "Nghỉ giữa mùa"}</small></button>}
      {v && <button type="button" class={`pill army${t?.toi ? " fighting" : ""}`} onClick={a.openArena}>Nam - Bắc<small>{t ? `${t.toi ? "Vào trận" : "Đang đánh"}, ${clock(t.het - s.now)}` : `${v.dangKy ? "Đã ghi tên" : "Mở lúc"} ${timeOf(v.tiep)}`}</small></button>}
    </div>
  );
}

function Martial({ s, a }: { s: HudState; a: HudActions }) {
  const { eco, vo, mach } = s.game.me!, out = s.game.busyHeroes();
  const heroes = eco.hiepKhach.map(({ id }) => ({ id, ten: HEROES[id].name, phai: HEROES[id].sect, vang: out.has(id) }));
  return <MartialPanel heroes={heroes} vo={vo} mach={mach} capTongDan={eco.cap.tong_dan} capTangKinh={eco.cap.tang_kinh} now={s.now} busy={s.sending} {...a.martial} />;
}

export function Hud({ s, a }: { s: HudState; a: HudActions }) {
  const me = s.game.me;
  const joining = !me && s.view !== null;
  const busy = joining || !!s.showCode;
  const unread = s.game.reports.filter((r) => r.id > s.game.readUpTo).length, fresh = s.choices.find((c) => !c.army);
  return (
    <>
      {me && !busy && <ResourceBar economy={me.eco} now={s.now} />}
      <div class={`top${busy ? " behind" : ""}`}>
        <h1>{me ? <><SectMark sect={me.sect} />{me.name}</> : "Giang Hồ Tranh Bá"}</h1>
        <p class={`net ${s.net.status}`} role="status">{netText(s.net)}</p>
      </div>
      {!busy && (
        <div class={`side${s.showStats ? " open" : ""}`}>
          <button type="button" class="pill" onClick={() => a.openSect("cong_trinh")}>Tổng đàn</button>
          <ArmyPills s={s} a={a} />
          <button type="button" class="pill" onClick={a.openReports}>Báo cáo{unread > 0 && <b class="badge" aria-label={`${unread} báo cáo mới`}>{unread}</b>}</button>
          {me && <SeasonPills s={s} a={a} />}
          <SoundSettings />
          <button type="button" class="pill perf-toggle" aria-pressed={s.showStats} onClick={a.toggleStats}>Hiệu năng</button>
          {s.showStats && <Perf s={s} a={a} />}
        </div>
      )}
      {me && !busy && !s.panel && !s.picked && !s.showStats && <div class="quest-slot"><QuestPill economy={me.eco} now={s.now} onOpen={() => a.openSect("ky_nhan")} /></div>}
      {me && !busy && s.panel === "mon_phai" && <SectPanel economy={me.eco} now={s.now} tab={s.tab} sending={s.sending} a={a.sect} />}
      {me && !busy && s.panel === "vo_hoc" && <Martial s={s} a={a} />}
      {!busy && <Alarm s={s} a={a} />}
      {me && !busy && !s.panel && s.game.scroll && s.game.scrollSoon(s.now) && (
        <ScrollPanel scroll={s.game.scroll.sach} now={s.now} me={me.id} side={s.game.scroll.toi} nameOf={(id) => s.game.scrollName(id)} sideName={(id) => s.game.scroll!.phe[id] ?? ""} at={s.game.scrollAt(s.now)} onGo={a.goPoint} />
      )}
      {!busy && s.picked && !s.panel && <Card s={s} a={a} place={s.picked} />}
      {!busy && s.panel === "bao_cao" && <Reports list={s.game.reports} readUpTo={s.game.readUpTo} now={s.now} onClose={a.closePanel} onGo={a.goPoint} />}
      {!busy && s.panel === "chon_quan" && fresh && <MusterDialog g={s.game} now={s.now} verb="Xuất quân" onGo={(m) => a.send(fresh, m)} onClose={a.closePanel} />}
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
      {me && !busy && s.panel === "mua" && s.game.season && <SeasonPanel view={s.game.season} now={s.now} busy={s.sending} {...a.season} onClose={a.closePanel} />}
      {me && !busy && s.panel === "nam_bac" && s.game.arena && <ArenaView view={s.game.arenaNow(s.now)!} now={s.now} busy={s.sending} {...a.arena} onClose={a.closePanel} />}
      {joining && !(s.hasCode && s.net.status !== "online") && (
        <Join demo={s.net.status === "demo"} ready={s.net.status === "online" || s.net.status === "demo"} invite={s.invite} onJoin={a.join} onLogin={a.login} />
      )}
      {me && s.showCode && <SaveCode code={s.showCode.code} first={s.showCode.first} onDone={a.closeCode} />}
      {me && !busy && s.luan && <DuelDialog key={`${s.luan.view.ben[0].id}-${s.luan.view.han}`} view={s.luan.view} tenDich={s.luan.ten} now={a.serverNow} busy={s.sending} onPick={a.pickStances} onClose={a.closeDuel} />}
      {s.toast && <p class={`toast${s.toast.bad ? " bad" : ""}`} role="alert">{s.toast.text}</p>}
    </>
  );
}

