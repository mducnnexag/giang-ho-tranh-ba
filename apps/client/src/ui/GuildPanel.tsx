import {
  CONFIG, GUILD, GUILD_ROLES, NIGHT, RALLY, ROLE_NAMES, SITE, SITE_BONUS, SITE_LIST, inWarHours, kindOf, nextWarEnd, nextWarStart, nightEnd, rallyLeader, roleCan, roleRank, vnTime,
  type Guild, type GuildBrief, type GuildHaul, type GuildMember, type GuildRole, type HelpJob, type NightView, type Point, type Rally, type SectId, type SitesState,
} from "@giang-ho/core";
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { duration } from "./text";
import { SectMark } from "./Join";
import "./guild.css";

export interface GuildPanelProps {
  /** Giờ máy chủ */
  now: number;
  me: number;
  /** Thông tin một người chơi, null nếu chưa biết. Có `base` thì người đi trộm sách xem được tổng đàn trên bản đồ */
  player: (id: number) => { name: string; sect: SectId; online: boolean; base?: Point } | null;
  /** Bang của mình. null = chưa vào bang nào */
  guild: Guild | null;
  /** Mọi bang, từ guildList */
  list: readonly GuildBrief[];
  /** Việc đang nhờ giúp trong bang */
  help: readonly HelpJob[];
  /** Việc xây của mình, để nhờ giúp */
  jobs: readonly { viec: string; total: number; end: number }[];
  jobName: (viec: string) => string;
  /** Đội hội quân của bang */
  rallies: readonly Rally[];
  targetName: (muc: number) => string;
  /** Đạo quân của mình đang rảnh ở nhà, để góp vào hội quân */
  freeSlots: readonly number[];
  /** Mình được bảo hộ tới giờ này. 0 = không */
  safe: number;
  sites: SitesState;
  /** Tuần này của mùa giải đã mở tranh danh sơn chưa */
  sitesOpen: boolean;
  night: NightView;
  on: GuildActions;
}

/** Những việc trả về Promise cho biết câu lỗi để hiện cạnh ô nhập, null = xong. Việc còn lại thì báo lỗi bằng thông báo chung. */
export interface GuildActions {
  close: () => void;
  create: (name: string, tag: string) => Promise<string | null>;
  requestJoin: (guild: number) => void;
  cancelRequest: (guild: number) => void;
  answerInvite: (guild: number, accept: boolean) => void;
  answerRequest: (player: number, accept: boolean) => void;
  invite: (name: string) => Promise<string | null>;
  setRole: (player: number, role: GuildRole) => void;
  transfer: (player: number) => void;
  kick: (player: number) => void;
  leave: () => void;
  disband: () => void;
  askHelp: (viec: string) => void;
  helpAll: () => void;
  joinRally: (rally: number, slot: number) => void;
  leaveRally: (rally: number) => void;
  cancelRally: (rally: number) => void;
  setRate: (site: number, rate: number) => void;
  /** Đưa bản đồ tới một chỗ */
  goTo: (x: number, z: number) => void;
}

type P = GuildPanelProps;
const nf = new Intl.NumberFormat("vi-VN");
const DAYS = ["chủ nhật", "thứ hai", "thứ ba", "thứ tư", "thứ năm", "thứ sáu", "thứ bảy"];
const two = (n: number) => String(n).padStart(2, "0");
const clock = (t: number) => { const v = vnTime(t); return `${two(v.hour)}:${two(v.minute)}`; };
const nameOf = (p: P, id: number) => p.player(id)?.name ?? `Người chơi ${id}`;
const guildName = (p: P, id: number) => p.list.find((g) => g.id === id)?.name ?? "Bang đã tan";
const haul = (h: GuildHaul) => `${nf.format(h.luong)} Lương, ${nf.format(h.go)} Gỗ, ${nf.format(h.sat)} Sắt`;

function lastSeen(ms: number): string {
  const h = Math.floor(ms / 3_600_000);
  return h >= 24 ? `${Math.floor(h / 24)} ngày trước` : h >= 1 ? `${h} giờ trước` : "Vừa chơi xong";
}

/** Việc khó hoàn lại thì hỏi thêm một lần. */
function Confirm({ label, ask, yes, onYes }: { label: string; ask: string; yes: string; onYes: () => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" class="ghost danger" onClick={() => setOpen(true)}>{label}</button>;
  return (
    <div class="ask" role="group" aria-label={ask}>
      <p>{ask}</p>
      <div class="row">
        <button type="button" class="ghost danger" onClick={() => { setOpen(false); onYes(); }}>{yes}</button>
        <button type="button" class="ghost" onClick={() => setOpen(false)}>Thôi</button>
      </div>
    </div>
  );
}

function PersonMark({ p, id }: { p: P; id: number }) {
  const who = p.player(id);
  return who ? <SectMark sect={who.sect} /> : <span class="mark unknown" aria-hidden="true">?</span>;
}

/* ---------- Chưa có bang ---------- */

function CreateForm({ p }: { p: P }) {
  const [name, setName] = useState(""), [tag, setTag] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const submit = async (e: Event) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(await p.on.create(name, tag));
    setBusy(false);
  };
  return (
    <form onSubmit={submit} class="make" aria-label="Lập bang">
      <h3>Lập bang mới</h3>
      <div class="two">
        <label>Tên bang<input value={name} onInput={(e) => setName(e.currentTarget.value)} maxLength={24} autocomplete="off" required /></label>
        <label>Tên tắt<input class="tag-in" value={tag} onInput={(e) => setTag(e.currentTarget.value)} maxLength={6} autocomplete="off" autocapitalize="characters" required /></label>
      </div>
      {error && <p class="bad" role="alert">{error}</p>}
      <button type="submit" class="solid" disabled={busy}>{busy ? "Đang lập…" : "Lập bang"}</button>
    </form>
  );
}

function NoGuild({ p }: { p: P }) {
  const [find, setFind] = useState("");
  const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
  const key = plain(find.trim()), invited = p.list.filter((g) => g.invited);
  const shown = p.list.filter((g) => !g.invited && (plain(g.name).includes(key) || plain(g.tag).includes(key)));
  const row = (g: GuildBrief, act: ComponentChildren) => (
    <li key={g.id} class="line">
      <span class="tag">{g.tag}</span>
      <span class="who"><strong>{g.name}</strong><small>Bang chủ {nameOf(p, g.leader)}, {g.count}/{GUILD.maxMembers} người</small></span>
      {act}
    </li>
  );
  return (
    <div class="body">
      {invited.length > 0 && (
        <>
          <h3>Đang mời bạn</h3>
          <ul>{invited.map((g) => row(g, <>
            <button type="button" class="small" onClick={() => p.on.answerInvite(g.id, false)}>Từ chối</button>
            <button type="button" class="small main" onClick={() => p.on.answerInvite(g.id, true)}>Vào bang</button>
          </>))}</ul>
        </>
      )}
      <div class="find">
        <h3 id="tim-bang">Tìm bang</h3>
        <input value={find} onInput={(e) => setFind(e.currentTarget.value)} maxLength={16} autocomplete="off" aria-labelledby="tim-bang" placeholder="Tên hoặc tên tắt" />
      </div>
      {shown.length === 0 && <p class="note">{p.list.length === 0 ? "Giang hồ chưa có bang nào. Bạn hãy là người đầu tiên." : "Không có bang nào khớp."}</p>}
      <ul>{shown.map((g) => row(g, g.asked
        ? <button type="button" class="small" onClick={() => p.on.cancelRequest(g.id)}>Rút đơn</button>
        : <button type="button" class="small main" disabled={g.count >= GUILD.maxMembers} onClick={() => p.on.requestJoin(g.id)}>{g.count >= GUILD.maxMembers ? "Đã đủ người" : "Xin vào"}</button>))}</ul>
      <CreateForm p={p} />
    </div>
  );
}

/* ---------- Thành viên ---------- */

function InviteForm({ p }: { p: P }) {
  const [name, setName] = useState(""), [busy, setBusy] = useState(false), [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const submit = async (e: Event) => {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    const bad = await p.on.invite(name.trim());
    setBusy(false);
    setNote({ text: bad ?? `Đã mời ${name.trim()}.`, bad: !!bad });
    if (!bad) setName("");
  };
  return (
    <form class="inline" onSubmit={submit} aria-label="Mời người vào bang">
      <input value={name} onInput={(e) => setName(e.currentTarget.value)} maxLength={24} autocomplete="off" aria-label="Tên chưởng môn muốn mời" placeholder="Tên chưởng môn" />
      <button type="submit" class="small main" disabled={busy}>Mời</button>
      {note && <p class={note.bad ? "bad" : "note"} role="status">{note.text}</p>}
    </form>
  );
}

function MemberRow({ p, m, mine }: { p: P; m: GuildMember; mine: GuildMember }) {
  const [open, setOpen] = useState(false);
  const manage = roleCan(mine.role, "chuc") && roleRank(m.role) < roleRank(mine.role), online = m.id === p.me || p.player(m.id)?.online;
  const face = (
    <>
      <PersonMark p={p} id={m.id} />
      <span class="who"><strong>{nameOf(p, m.id)}{m.id === p.me && " (bạn)"}</strong><small>{ROLE_NAMES[m.role]}</small></span>
      <span class={`seen${online ? " on" : ""}`}>{online ? "Đang chơi" : lastSeen(p.now - m.seen)}</span>
    </>
  );
  if (!manage) return <li class="line">{face}</li>;
  return (
    <li>
      <button type="button" class="line" aria-expanded={open} onClick={() => setOpen(!open)}>{face}</button>
      {open && (
        <div class="acts">
          <div class="row">
            {GUILD_ROLES.filter((r) => r !== m.role && roleRank(r) < roleRank(mine.role)).reverse().map((r) => (
              <button type="button" key={r} class="ghost" onClick={() => { setOpen(false); p.on.setRole(m.id, r); }}>
                {roleRank(r) > roleRank(m.role) ? "Lên" : "Xuống"} {ROLE_NAMES[r].toLowerCase()}
              </button>
            ))}
          </div>
          <div class="row">
            {roleCan(mine.role, "nhuong") && <Confirm label="Nhường chức bang chủ" ask={`Nhường chức bang chủ cho ${nameOf(p, m.id)}?`} yes="Nhường" onYes={() => p.on.transfer(m.id)} />}
            <Confirm label="Đuổi khỏi bang" ask={`Đuổi ${nameOf(p, m.id)} khỏi bang?`} yes="Đuổi" onYes={() => p.on.kick(m.id)} />
          </div>
        </div>
      )}
    </li>
  );
}

function Members({ p, g, mine }: { p: P; g: Guild; mine: GuildMember }) {
  const online = (m: GuildMember) => Number(m.id === p.me || !!p.player(m.id)?.online);
  const list = [...g.members].sort((a, b) => roleRank(b.role) - roleRank(a.role) || online(b) - online(a) || b.seen - a.seen);
  const officer = roleCan(mine.role, "duyet"), last = g.members.length === 1;
  return (
    <div class="body">
      {officer && g.requests.length > 0 && (
        <>
          <h3>Đang xin vào</h3>
          <ul>{g.requests.map((r) => (
            <li key={r.id} class="line">
              <PersonMark p={p} id={r.id} />
              <span class="who"><strong>{nameOf(p, r.id)}</strong></span>
              <button type="button" class="small" onClick={() => p.on.answerRequest(r.id, false)}>Từ chối</button>
              <button type="button" class="small main" onClick={() => p.on.answerRequest(r.id, true)}>Nhận</button>
            </li>
          ))}</ul>
        </>
      )}
      {officer && g.members.length < GUILD.maxMembers && <InviteForm p={p} />}
      <ul>{list.map((m) => <MemberRow key={m.id} p={p} m={m} mine={mine} />)}</ul>
      <div class="row foot">
        <Confirm label="Rời bang" yes="Rời" onYes={p.on.leave}
          ask={last ? "Bạn là người cuối cùng. Rời thì bang tan, kho bang mất theo." : mine.role === "bang_chu" ? "Rời bang? Người chức cao nhất còn chơi sẽ lên làm bang chủ." : "Rời bang? Muốn quay lại thì phải xin vào từ đầu."} />
        {roleCan(mine.role, "giai_tan") && !last && <Confirm label="Giải tán bang" yes="Giải tán" onYes={p.on.disband} ask="Giải tán bang? Mọi người mất bang, danh sơn và kho bang mất theo." />}
      </div>
    </div>
  );
}

/* ---------- Giúp nhau ---------- */

function Help({ p }: { p: P }) {
  const live = p.help.filter((h) => h.end > p.now), mine = live.filter((h) => h.player === p.me);
  const others = live.filter((h) => h.player !== p.me), can = others.filter((h) => !h.by.includes(p.me) && h.by.length < GUILD.help.max);
  return (
    <div class="body">
      <button type="button" class="solid" disabled={!can.length} onClick={p.on.helpAll}>
        {can.length ? `Giúp tất cả (${can.length} việc)` : "Chưa có việc nào cần bạn giúp"}
        {can.length > 0 && <small>Mỗi lượt bớt 1% thời gian, ít nhất 1 phút</small>}
      </button>
      <h3>Việc của bạn</h3>
      {p.jobs.length === 0 && <p class="note">Bạn không có việc xây nào đang làm.</p>}
      <ul>{p.jobs.map((j) => {
        const h = mine.find((k) => k.viec === j.viec);
        return (
          <li key={j.viec} class="line">
            <span class="who"><strong>{p.jobName(j.viec)}</strong><small>Còn {duration(j.end - p.now)}{h && `, đã được giúp ${h.by.length}/${GUILD.help.max} lượt`}</small></span>
            {h ? <span class="seen on">Đang nhờ</span> : <button type="button" class="small main" onClick={() => p.on.askHelp(j.viec)}>Nhờ giúp</button>}
          </li>
        );
      })}</ul>
      {others.length > 0 && <h3>Việc của anh em</h3>}
      <ul>{others.map((h) => (
        <li key={h.id} class="line">
          <PersonMark p={p} id={h.player} />
          <span class="who"><strong>{p.jobName(h.viec)}</strong><small>{nameOf(p, h.player)}, còn {duration(h.end - p.now)}</small></span>
          <span class={`seen${h.by.includes(p.me) ? " on" : ""}`}>{h.by.includes(p.me) ? "Đã giúp" : `${h.by.length}/${GUILD.help.max} lượt`}</span>
        </li>
      ))}</ul>
    </div>
  );
}

/* ---------- Hội quân ---------- */

function Rallies({ p }: { p: P }) {
  const slot = p.freeSlots[0];
  return (
    <div class="body">
      {p.rallies.length === 0 && <p class="note">Chưa ai mở hội quân. Chạm một mục tiêu trên bản đồ rồi chọn thời gian tập kết để gom quân cùng đánh.</p>}
      {p.rallies.length > 0 && <p class="note">Góp từ {CONFIG.combat.realShare * 100}% quân trở lên mới được tính công. Đang đi mà muốn rút thì chạm đạo hội quân trên bản đồ.</p>}
      <ul>{p.rallies.map((r) => {
        const boss = rallyLeader(r), inIt = r.members.some((m) => m.id === p.me);
        return (
          <li key={r.id} class="block">
            <div class="line">
              <span class="who"><strong>{p.targetName(r.muc)}</strong><small>{nameOf(p, boss)} mở, xuất phát sau {duration(r.depart - p.now)}</small></span>
              {boss === p.me ? <button type="button" class="small" onClick={() => p.on.cancelRally(r.id)}>Hủy</button>
                : inIt ? <button type="button" class="small" onClick={() => p.on.leaveRally(r.id)}>Rút quân</button>
                : <button type="button" class="small main" disabled={slot === undefined} onClick={() => p.on.joinRally(r.id, slot!)}>{slot === undefined ? "Hết quân rảnh" : "Góp quân"}</button>}
            </div>
            <p class="seats" aria-label={`${r.members.length} trên ${RALLY.maxArmies} đạo quân`}>
              {Array.from({ length: RALLY.maxArmies }, (_, i) => r.members[i]).map((m, i) => (
                <span key={i} class={m ? "seat full" : "seat"}>{m ? nameOf(p, m.id) : "Còn trống"}</span>
              ))}
            </p>
            {p.safe > p.now && kindOf(r.muc) !== "trai" && <p class="bad warn">Hội quân này đi đánh {kindOf(r.muc) === "diem" ? "danh sơn, cửa ải" : "người chơi"}. {inIt ? "Lên đường là bạn hết bảo hộ. Muốn giữ thì rút quân trước." : "Góp quân thì lúc lên đường bạn hết bảo hộ."}</p>}
          </li>
        );
      })}</ul>
    </div>
  );
}

/** Ba nút mở hội quân, để đặt trong thẻ mục tiêu trên bản đồ. */
export function RallyStart({ disabled, onStart }: { disabled: boolean; onStart: (minutes: number) => void }) {
  return (
    <div class="rally-start" role="group" aria-label="Mở hội quân">
      <p class="note">Hội quân, chờ tập kết:</p>
      <div class="row">{RALLY.waits.map((m) => <button type="button" key={m} class="ghost" disabled={disabled} onClick={() => onStart(m)}>{m} phút</button>)}</div>
    </div>
  );
}

/* ---------- Danh sơn ---------- */

function Sites({ p, g, mine }: { p: P; g: Guild; mine: GuildMember }) {
  const open = p.sitesOpen && inWarHours(p.now), boss = roleCan(mine.role, "muc_thu");
  const status = (id: number) => {
    const h = p.sites[id];
    return !h || h.guild === null ? "Lính gác trung lập" : h.guild === g.id ? "Bang ta đang giữ" : `${guildName(p, h.guild)} đang giữ`;
  };
  const passes = SITE_LIST.filter((s) => s.kind === "cua_ai" && p.sites[s.id]?.guild === g.id);
  return (
    <div class="body">
      <p class={`banner${open ? " live" : ""}`}>{!p.sitesOpen ? "Tuần này chưa tranh danh sơn. Xem lịch ở bảng Mùa giải." : open ? `Đang tranh đoạt, còn ${duration(nextWarEnd(p.now) - p.now)}` : `Mở tranh đoạt lúc 20:00, còn ${duration(nextWarStart(p.now) - p.now)}`}</p>
      <p><strong>Kho bang:</strong> {haul(g.kho)}. <span class="note">Chia đều lúc {GUILD.payHour}:00 cho người đã ở trong bang đủ một ngày.</span></p>
      <ul>{SITE_LIST.filter((s) => s.kind === "danh_son").map((s) => {
        const h = p.sites[s.id], ours = h?.guild === g.id;
        return (
          <li key={s.id} class={ours ? "block ours" : "block"}>
            <div class="line">
              <span class="who"><strong>{s.name}</strong><small>{SITE_BONUS[s.id]!.text}</small><small class={ours ? "good" : ""}>{status(s.id)}{h && h.shield > p.now && `, miễn chiến ${duration(h.shield - p.now)}`}</small></span>
              <button type="button" class="small" aria-label={`Xem ${s.name} trên bản đồ`} onClick={() => p.on.goTo(s.x, s.z)}>Xem</button>
            </div>
            {ours && (
              <div class="rate">
                <span>Mức thu {h.rate}%<small>Thu càng nhẹ, quân giữ càng được thêm thủ</small></span>
                {boss && <>
                  <button type="button" class="small" aria-label="Giảm mức thu" disabled={h.rate <= SITE.minRate} onClick={() => p.on.setRate(s.id, h.rate - 1)}>−</button>
                  <button type="button" class="small" aria-label="Tăng mức thu" disabled={h.rate >= SITE.maxRate} onClick={() => p.on.setRate(s.id, h.rate + 1)}>+</button>
                </>}
              </div>
            )}
          </li>
        );
      })}</ul>
      <p><strong>Cửa ải đang giữ:</strong> {passes.length ? passes.map((s) => s.name).join(", ") : "chưa có"}. <span class="note">Cửa ải không chặn đường ai. Người của bang giữ cửa đi qua đó nhanh hơn 10%.</span></p>
    </div>
  );
}

/* ---------- Đạo Kinh Đêm ---------- */

const BOOK_TEXT = { gia: "Còn trên giá", mang: "Đang bị mang đi", roi: "Rơi giữa đường", mat: "Đã mất" } as const;

function Night({ p, g }: { p: P; g: Guild | null }) {
  const n = p.night, target = !!g && n.targets.includes(g.id), left = duration((n.phase === "dien" ? nightEnd(n) : n.start) - p.now);
  const books = [...n.books].sort((a, b) => Number(b.at === "roi" || b.at === "mang") - Number(a.at === "roi" || a.at === "mang") || a.guild - b.guild || a.id - b.id);
  const pts = n.points[p.me];
  return (
    <div class="body">
      <p class={`banner${n.phase === "dien" ? " live" : ""}`}>
        {n.phase === "dien" ? `Đang diễn ra, còn ${left}` : n.phase === "bao" ? `Mở màn lúc ${clock(n.start)}, còn ${left}` : `Đêm kế tiếp: ${clock(n.start)} ${DAYS[vnTime(n.start).weekday]}, còn ${left}`}
      </p>
      {n.phase === "cho"
        ? <p>Ba tối mỗi tuần, hai bang bị chọn làm mục tiêu. Người ngoài đem quân tới tổng đàn của họ, chờ {NIGHT.grabMs / 1000} giây để lấy tàn quyển rồi mang về nhà. Mục tiêu được công bố trước 1 giờ.</p>
        : <p><strong>Mục tiêu:</strong> {n.targets.map((id) => guildName(p, id)).join(" và ")}. {target
          ? "Bang bạn bị chọn: hãy hạ kẻ trộm, rồi nhặt sách rơi để đưa về giá."
          : "Hãy đem quân tới tổng đàn của họ lấy tàn quyển, rồi mang về nhà."}</p>}
      <p class="note">Quân trong sự kiện chỉ bị thương nhẹ. Mang sách về {NIGHT.points.home} điểm, hạ kẻ trộm {NIGHT.points.beat}, nhặt sách về giá {NIGHT.points.recover}, giữ được sách {NIGHT.points.keep}. Mỗi điểm đổi một Danh Vọng, tối đa {NIGHT.maxFame} mỗi đêm.</p>
      {n.phase === "dien" && (
        <>
          {pts !== undefined && <p><strong>Bạn đang có {pts} điểm.</strong></p>}
          <ul>{books.map((b) => {
            const spot: Point | undefined = b.fallen ? [b.fallen.x, b.fallen.z] : b.at === "gia" ? p.player(b.id)?.base : undefined;
            return <li key={b.id} class="line">
              <PersonMark p={p} id={b.id} />
              <span class="who"><strong>Sách nhà {nameOf(p, b.id)}</strong><small>{guildName(p, b.guild)}</small></span>
              <span class={`seen${b.at === "gia" ? " on" : b.at === "mat" ? "" : " live"}`}>{b.at === "mang" ? `${nameOf(p, b.owner!)} đang mang` : BOOK_TEXT[b.at]}</span>
              {spot && <button type="button" class="small" aria-label={`Xem chỗ của sách nhà ${nameOf(p, b.id)}`} onClick={() => p.on.goTo(...spot)}>Xem</button>}
            </li>;
          })}</ul>
        </>
      )}
      {n.last && n.phase !== "dien" && (
        <>
          <h3>Đêm vừa rồi</h3>
          <p>{n.last.targets.map((t) => `${guildName(p, t.guild)} mất ${t.lost}/${t.total} quyển`).join(", ")}.</p>
          <ol>{n.last.scores.slice(0, 5).map((s, i) => (
            <li key={s.player} class="line">
              <span class="rank">{i + 1}</span>
              <span class="who"><strong>{nameOf(p, s.player)}</strong></span>
              <span class="seen">{s.points} điểm, {s.fame} Danh Vọng</span>
            </li>
          ))}</ol>
        </>
      )}
    </div>
  );
}

/* ---------- Khung chung ---------- */

type Tab = "nguoi" | "giup" | "hoi" | "son" | "kinh";
const TABS: [Tab, string][] = [["nguoi", "Thành viên"], ["giup", "Giúp nhau"], ["hoi", "Hội quân"], ["son", "Danh sơn"], ["kinh", "Đạo Kinh"]];

export function GuildPanel(p: GuildPanelProps) {
  const [tab, setTab] = useState<Tab>("nguoi");
  const g = p.guild, mine = g?.members.find((m) => m.id === p.me);
  const tabs = g ? TABS : TABS.filter(([t]) => t === "nguoi" || t === "kinh");
  const at = tabs.some(([t]) => t === tab) ? tab : "nguoi";
  const count: Partial<Record<Tab, number>> = g && mine ? {
    nguoi: roleCan(mine.role, "duyet") ? g.requests.length : 0,
    giup: p.help.filter((h) => h.end > p.now && h.player !== p.me && !h.by.includes(p.me) && h.by.length < GUILD.help.max).length,
    hoi: p.rallies.filter((r) => !r.members.some((m) => m.id === p.me)).length,
  } : { nguoi: p.list.filter((b) => b.invited).length };
  return (
    <section class="guild" aria-label={g ? `Bang ${g.name}` : "Bang hội"}>
      <header>
        {g && <span class="tag">{g.tag}</span>}
        <h2>{g?.name ?? "Bang hội"}</h2>
        {g && <span class="note">{g.members.length}/{GUILD.maxMembers} người</span>}
        <button type="button" class="close" aria-label="Đóng" onClick={p.on.close}>×</button>
      </header>
      <div class="tabs" role="group" aria-label="Mục">
        {tabs.map(([t, label]) => (
          <button type="button" key={t} aria-pressed={at === t} onClick={() => setTab(t)}>
            {!g && t === "nguoi" ? "Tìm bang" : label}
            {!!count[t] && <b class="dot" aria-label={`${count[t]} việc mới`}>{count[t]}</b>}
          </button>
        ))}
      </div>
      {!g || !mine
        ? at === "kinh" ? <Night p={p} g={null} /> : <NoGuild p={p} />
        : at === "nguoi" ? <Members p={p} g={g} mine={mine} />
        : at === "giup" ? <Help p={p} />
        : at === "hoi" ? <Rallies p={p} />
        : at === "son" ? <Sites p={p} g={g} mine={mine} />
        : <Night p={p} g={g} />}
    </section>
  );
}
