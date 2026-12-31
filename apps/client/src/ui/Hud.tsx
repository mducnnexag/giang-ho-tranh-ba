import { BUILDINGS, GUILD, HEROES, roleCan, type BuildingId, type ChatChannel, type Muster, type Point, type Stances } from "@giang-ho/core";
import type { ArmyView, ErrorCode, LuanView } from "@giang-ho/protocol";
import type { Game, Plan } from "../game/game";
import type { NetState } from "../net/net";
import type { ZoomLevel } from "../scene/camera";
import type { Place } from "../scene/labels";
import type { BenchResult, FrameStats, ViewState } from "../scene/world";
import { ArenaView, type ArenaViewProps } from "./ArenaView";
import { ArmyList } from "./ArmyList";
import type { Spot } from "./around";
import { Alarm, Card } from "./Card";
import { ChatBox } from "./ChatBox";
import { Dock, Settings } from "./Dock";
import { DuelDialog } from "./DuelDialog";
import { Events } from "./Events";
import { GuildPanel, type GuildActions, type GuildTab } from "./GuildPanel";
import { Join, SaveCode, type JoinProps } from "./Join";
import { MartialPanel, type MartialPanelProps } from "./MartialPanel";
import { Medal, QuestLine } from "./Medal";
import { MiniMap } from "./MiniMap";
import { MusterDialog } from "./Muster";
import { Reports } from "./Reports";
import { ResourceBar } from "./ResourceBar";
import { ScrollPanel } from "./ScrollPanel";
import { SectPanel, type SectActions, type SectTab } from "./SectPanel";
import { SeasonPanel, type SeasonPanelProps } from "./SeasonPanel";
import { targetName } from "./text";
import "./hud.css";

/** Một cách đi tới nơi đang chọn: đạo quân đang ở ngoài, hoặc đạo mới từ nhà. */
export interface Choice {
  slot: number;
  army: ArmyView | null;
  /** Quân sẽ đi nếu là đạo mới */
  muster: Muster | null;
  plan: Plan;
}
export type Panel = "bao_cao" | "chon_quan" | "mon_phai" | "bang" | "vo_hoc" | "mua" | "nam_bac" | "bi_kip" | "cai_dat" | null;

export interface HudState {
  net: NetState;
  game: Game;
  /** Giờ máy chủ lúc vẽ giao diện */
  now: number;
  view: ViewState | null;
  stats: FrameStats | null;
  measuring: boolean;
  bench: BenchResult | null;
  picked: Place | null;
  /** Ai đi được tới chỗ đang chọn, cách đầu tiên là cách đề nghị */
  choices: Choice[];
  /** Vì sao không ai đi được */
  nobody: string | null;
  panel: Panel;
  tab: SectTab;
  /** Bảng bang hội mở ở thẻ nào */
  guildTab: GuildTab;
  /** Công trình cần chỉ chỗ khi mở bảng Tổng đàn */
  look: BuildingId | null;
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
  /** Nơi này đang ở đâu trên màn hình */
  spot: (p: Place) => Spot | null;
  /** Cuộn bản đồ xuống cho nơi này thò ra dưới tấm thẻ đang cao tới y = need */
  uncover: (p: Place, need: number) => void;
  /** Gọi step sau mỗi khung hình bản đồ. Trả về hàm để thôi gọi */
  follow: (step: () => void) => () => void;
  openSettings: () => void;
  /** Chạm ô nhắc việc: xong thì nhận thưởng, chưa xong thì tới đúng chỗ làm */
  doQuest: () => void;
  measure: () => void;
  join: JoinProps["onJoin"];
  login: (code: string) => Promise<ErrorCode | null>;
  goHome: () => void;
  goArmy: (id: number) => void;
  goTo: (p: Place) => void;
  goPoint: (o: Point) => void;
  send: (c: Choice, m?: Muster) => void;
  recall: (slot: number) => void;
  /** Đi lấy tàn quyển thay vì đánh */
  steal: (c: Choice) => void;
  /** Mở hội quân tới chỗ đang chọn */
  gather: (minutes: number) => void;
  invite: (player: number) => void;
  openGuild: () => void;
  openScroll: () => void;
  openNight: () => void;
  guild: GuildActions;
  say: (channel: ChatChannel, text: string) => Promise<string | null>;
  scout: () => void;
  trap: () => void;
  openMuster: () => void;
  openReports: () => void;
  openSect: (tab: SectTab) => void;
  openMartial: () => void;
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

/** Số việc trong bang đang chờ mình: đơn xin, việc giúp được, hội quân chưa góp, lời mời. */
function guildTodo(s: HudState): number {
  const g = s.game, me = g.me?.id, { bang, nho, hoi } = g.guild;
  if (!bang) return g.guilds.filter((b) => b.invited).length;
  const role = bang.members.find((m) => m.id === me)?.role;
  return (role && roleCan(role, "duyet") ? bang.requests.length : 0) + nho.filter((h) => h.end > s.now && h.player !== me && !h.by.includes(me!) && h.by.length < GUILD.help.max).length + hoi.filter((r) => !r.members.some((m) => m.id === me)).length;
}

function Guild({ s, a }: { s: HudState; a: HudActions }) {
  const g = s.game, me = g.me!, online = new Set(g.guild.online);
  if (!g.night) return null;
  return (
    <GuildPanel now={s.now} me={me.id} guild={g.guild.bang} list={g.guilds} help={g.guild.nho} rallies={g.guild.hoi} sites={g.sites} sitesOpen={g.season?.pha.co.danhSon ?? true} night={g.night} tab={s.guildTab} freeSlots={g.freeSlots(s.now)} safe={Math.max(me.bao, me.moi)} on={a.guild}
      player={(id) => { const p = g.people.get(id); return p ? { name: p[1], sect: p[2], base: [p[3], p[4]], online: online.has(id) } : null; }}
      jobs={me.eco.xay.map((j) => ({ viec: j.ct, total: j.t1 - j.t0, end: j.t1 }))} jobName={(v) => BUILDINGS[v as BuildingId]?.name ?? v}
      targetName={(muc) => { const t = targetName(g, muc) ?? "mục tiêu"; return t[0]!.toLocaleUpperCase("vi") + t.slice(1); }} />
  );
}

function Martial({ s, a }: { s: HudState; a: HudActions }) {
  const { eco, vo, mach } = s.game.me!, out = s.game.busyHeroes();
  const heroes = eco.hiepKhach.map(({ id }) => ({ id, ten: HEROES[id].name, phai: HEROES[id].sect, vang: out.has(id) }));
  return <MartialPanel heroes={heroes} vo={vo} mach={mach} capTongDan={eco.cap.tong_dan} capTangKinh={eco.cap.tang_kinh} now={s.now} busy={s.sending} {...a.martial} />;
}

const placeKey = (p: Place): string => (p.type === "ground" ? `${p.x},${p.z}` : `${p.type}${p.id}`);

export function Hud({ s, a }: { s: HudState; a: HudActions }) {
  const me = s.game.me;
  const joining = !me && s.view !== null;
  const busy = joining || !!s.showCode;
  const fresh = s.choices.find((c) => !c.army), target = !busy && !s.panel ? s.picked : null, scroll = s.game.scroll;
  return (
    <>
      {/* Mở bảng lớn thì chỉ còn dải tài nguyên. Đang chọn mục tiêu thì việc, sự kiện và trò chuyện lui đi. Chỉ giấu chứ không gỡ, để còn nhớ đã đọc tới đâu */}
      <div class={`tp man-chinh${busy || s.panel || s.luan ? " co-bang" : target ? " co-muc-tieu" : ""}${busy ? " dang-vao" : ""}`}>
        <Medal s={s} a={a} />
        {me && !busy && <ResourceBar economy={me.eco} now={s.now} />}
        {me && !busy && <QuestLine s={s} a={a} />}
        {me && !busy && <Events s={s} a={a} />}
        {me && !busy && <ArmyList s={s} a={a} />}
        {!busy && <MiniMap s={s} a={a} />}
        {me && s.game.chat && <div class="chat-slot lui" hidden={busy}><ChatBox me={me.id} lines={s.game.chat} hasGuild={!!s.game.guild.bang} onOpen={() => a.pick(null)} onSay={a.say} /></div>}
        {me && !busy && <Dock s={s} a={a} todo={guildTodo(s)} shut={!!target} />}
        {me && !busy && <Alarm s={s} a={a} />}
        {target && <Card key={placeKey(target)} s={s} a={a} place={target} />}
      </div>
      {me && !busy && s.panel === "mon_phai" && <SectPanel economy={me.eco} now={s.now} tab={s.tab} look={s.look} sending={s.sending} a={a.sect} help={s.game.guild.bang ? { asked: s.game.guild.nho.filter((h) => h.player === me.id && h.end > s.now).map((h) => h.viec as BuildingId), ask: a.guild.askHelp } : undefined} />}
      {me && !busy && s.panel === "vo_hoc" && <Martial s={s} a={a} />}
      {me && !busy && s.panel === "bang" && <Guild s={s} a={a} />}
      {me && !busy && s.panel === "bi_kip" && scroll && (
        <ScrollPanel scroll={scroll.sach} now={s.now} me={me.id} side={scroll.toi} nameOf={(id) => s.game.scrollName(id)} sideName={(id) => scroll.phe[id] ?? ""} at={s.game.scrollAt(s.now)} onGo={a.goPoint} onClose={a.closePanel} />
      )}
      {!busy && s.panel === "bao_cao" && <Reports list={s.game.reports} readUpTo={s.game.readUpTo} now={s.now} onClose={a.closePanel} onGo={a.goPoint} />}
      {!busy && s.panel === "chon_quan" && fresh && <MusterDialog g={s.game} now={s.now} verb="Xuất quân" onGo={(m) => a.send(fresh, m)} onClose={a.closePanel} />}
      {me && !busy && s.panel === "mua" && s.game.season && <SeasonPanel view={s.game.season} now={s.now} busy={s.sending} {...a.season} onClose={a.closePanel} />}
      {me && !busy && s.panel === "nam_bac" && s.game.arena && <ArenaView view={s.game.arenaNow(s.now)!} now={s.now} busy={s.sending} {...a.arena} onClose={a.closePanel} />}
      {me && !busy && s.panel === "cai_dat" && <Settings s={s} a={a} />}
      {joining && !(s.hasCode && s.net.status !== "online") && (
        <Join demo={s.net.status === "demo"} ready={s.net.status === "online" || s.net.status === "demo"} invite={s.invite} onJoin={a.join} onLogin={a.login} />
      )}
      {me && s.showCode && <SaveCode code={s.showCode.code} first={s.showCode.first} onDone={a.closeCode} />}
      {me && !busy && s.luan && <DuelDialog key={`${s.luan.view.ben[0].id}-${s.luan.view.han}`} view={s.luan.view} tenDich={s.luan.ten} now={a.serverNow} busy={s.sending} quan={(id) => s.game.armies.get(id)} onPick={a.pickStances} onClose={a.closeDuel} />}
      {s.toast && <p class={`toast tp troi${s.toast.bad ? " bad" : ""}`} role="alert" key={s.toast.text}><span class="dai" /><span class="chi" />{s.toast.bad && <b class="bao" aria-hidden="true">!</b>}{s.toast.text}</p>}
    </>
  );
}
