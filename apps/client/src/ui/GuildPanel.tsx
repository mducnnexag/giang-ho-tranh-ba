import {
  CONFIG, GUILD, GUILD_ROLES, NIGHT, RALLY, ROLE_NAMES, SITE, SITE_BONUS, SITE_LIST, inWarHours, kindOf, nextWarEnd, nextWarStart, nightEnd, rallyLeader, roleCan, roleRank, vnTime,
  SECTS, type Guild, type GuildBrief, type GuildMember, type GuildRole, type HelpJob, type NightView, type Point, type Rally, type SectId, type SitesState,
} from "@giang-ho/core";
import { useState } from "preact/hooks";
import { Bang, De, Dong, HE, Hoi, ResRow, Thanh, type The } from "./Bang";
import { Icon } from "./Icon";
import { duration } from "./text";
import "./panels.css";
import "./guild.css";

export type GuildTab = "nguoi" | "giup" | "hoi" | "son" | "kinh";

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
  /** Thẻ mở đầu tiên */
  tab?: GuildTab;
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
const DAYS = ["chủ nhật", "thứ hai", "thứ ba", "thứ tư", "thứ năm", "thứ sáu", "thứ bảy"];
const two = (n: number) => String(n).padStart(2, "0");
const clock = (t: number) => { const v = vnTime(t); return `${two(v.hour)}:${two(v.minute)}`; };
const nameOf = (p: P, id: number) => p.player(id)?.name ?? `Người chơi ${id}`;
const guildName = (p: P, id: number) => p.list.find((g) => g.id === id)?.name ?? "Bang đã tan";
/** Dấu hệ của một người, 28 px */
const face = (p: P, id: number) => { const who = p.player(id); return who ? <Icon ten={HE[SECTS[who.sect].troop]} co={28} chu={SECTS[who.sect].name} /> : undefined; };
const lastSeen = (ms: number): string => { const h = Math.floor(ms / 3_600_000); return h >= 24 ? `${Math.floor(h / 24)} ngày` : h >= 1 ? `${h} giờ` : "vừa nghỉ"; };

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
    <form onSubmit={submit} class="chi-tiet lap-bang" aria-label="Lập bang">
      <De ten="menu-bang-hoi" co={56} />
      <h3 class="vua-chu">Lập bang mới</h3>
      <label class="dai-ten-nhap"><span class="sr">Tên bang</span><input value={name} placeholder="Tên bang" onInput={(e) => setName(e.currentTarget.value)} maxLength={24} autocomplete="off" required /></label>
      <label class="dai-ten-nhap ngan"><span class="sr">Tên tắt</span><input value={tag} placeholder="Tên tắt" onInput={(e) => setTag(e.currentTarget.value)} maxLength={6} autocomplete="off" autocapitalize="characters" required /></label>
      {error && <p class="thieu" role="alert">{error}</p>}
      <button type="submit" class="nut" disabled={busy}>{busy ? "Đang lập…" : "Lập bang"}</button>
    </form>
  );
}

function NoGuild({ p }: { p: P }) {
  const [find, setFind] = useState(""), [pick, setPick] = useState<number | "lap" | null>(null);
  const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase(), key = plain(find.trim());
  const shown = p.list.filter((g) => plain(g.name).includes(key) || plain(g.tag).includes(key)).sort((a, b) => Number(!!b.invited) - Number(!!a.invited) || Number(!!b.asked) - Number(!!a.asked));
  // Chưa chọn gì: có lời mời thì hiện lời mời, đang tìm thì hiện bang khớp nhất, không thì mời lập bang
  const g = pick === "lap" ? undefined : shown.find((k) => k.id === pick) ?? (key || shown[0]?.invited ? shown[0] : undefined);
  return (
    <div class="bao-cao">
      <div class="tim">
        <input value={find} onInput={(e) => { setFind(e.currentTarget.value); setPick(null); }} maxLength={16} autocomplete="off" aria-label="Tìm bang" placeholder="Tìm tên hoặc tên tắt" />
        {shown.length ? (
          <ul class="cuon">{shown.map((k) => <Dong key={k.id} icon="menu-bang-hoi" ten={k.name} phu={`${k.tag}, ${k.count}/${GUILD.maxMembers} người`} mo={k === g} onClick={() => setPick(k.id)} cuoi={k.invited ? <i class="bao cham-bao"><span class="sr">Đang mời bạn</span></i> : k.asked && "đã xin"} />)}</ul>
        ) : <p class="nhat canh-giua">{p.list.length ? "Không có bang nào khớp" : "Giang hồ chưa có bang nào"}</p>}
      </div>
      {!g ? <CreateForm p={p} /> : (
        <div class="chi-tiet">
          <De ten="menu-bang-hoi" co={56} />
          <h3 class="to">{g.name}</h3>
          <p class="nhat">Bang chủ {nameOf(p, g.leader)}</p>
          <p><b class="so-to">{g.count}</b> <span class="nhat">/ {GUILD.maxMembers} người</span></p>
          {g.invited ? (
            <><p class="tot">Đang mời bạn</p><div class="hang giua"><button type="button" class="nut" onClick={() => p.on.answerInvite(g.id, true)}>Vào bang</button><button type="button" class="nut kim" onClick={() => p.on.answerInvite(g.id, false)}>Từ chối</button></div></>
          ) : g.asked ? <><p class="tot">Đang chờ duyệt</p><button type="button" class="nut kim" onClick={() => p.on.cancelRequest(g.id)}>Rút đơn</button></>
            : <button type="button" class="nut" disabled={g.count >= GUILD.maxMembers} onClick={() => p.on.requestJoin(g.id)}>{g.count >= GUILD.maxMembers ? "Đã đủ người" : "Xin vào"}</button>}
          <button type="button" class="chu-nut" onClick={() => setPick("lap")}>Tự lập bang mới</button>
        </div>
      )}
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
    setNote({ text: bad ?? `Đã mời ${name.trim()}`, bad: !!bad });
    if (!bad) setName("");
  };
  return (
    <form class="moi" onSubmit={submit} aria-label="Mời người vào bang">
      <input value={name} onInput={(e) => setName(e.currentTarget.value)} maxLength={24} autocomplete="off" aria-label="Tên chưởng môn muốn mời" placeholder="Tên người muốn mời" />
      <button type="submit" class="nut hep" disabled={busy}>Mời</button>
      {note && <p class={note.bad ? "thieu" : "tot"} role="status">{note.text}</p>}
    </form>
  );
}

function Members({ p, g, mine }: { p: P; g: Guild; mine: GuildMember }) {
  const [pick, setPick] = useState<number | null>(null);
  const online = (m: GuildMember) => m.id === p.me || !!p.player(m.id)?.online;
  const list = [...g.members].sort((a, b) => roleRank(b.role) - roleRank(a.role) || Number(online(b)) - Number(online(a)) || b.seen - a.seen);
  const officer = roleCan(mine.role, "duyet"), asks = officer ? g.requests : [], last = g.members.length === 1;
  const ask = asks.find((r) => r.id === pick) ?? (pick === null ? asks[0] : undefined), m = ask ? undefined : list.find((k) => k.id === pick) ?? mine;
  const manage = m && roleCan(mine.role, "chuc") && roleRank(m.role) < roleRank(mine.role);
  return (
    <div class="bao-cao">
      <ul class="cuon">
        {asks.map((r) => <Dong key={`x${r.id}`} icon={face(p, r.id)} ten={nameOf(p, r.id)} phu="xin vào bang" mo={r === ask} onClick={() => setPick(r.id)} cuoi={<i class="bao cham-bao"><span class="sr">Mới</span></i>} />)}
        {list.map((k) => <Dong key={k.id} icon={face(p, k.id)} ten={`${nameOf(p, k.id)}${k.id === p.me ? " (bạn)" : ""}`} phu={ROLE_NAMES[k.role]} mo={k === m} onClick={() => setPick(k.id)} cuoi={online(k) ? <i class="cham-lam"><span class="sr">Đang chơi</span></i> : lastSeen(p.now - k.seen)} />)}
      </ul>
      {ask ? (
        <div class="chi-tiet">
          <h3 class="to">{nameOf(p, ask.id)}</h3>
          <p class="nhat">{p.player(ask.id) ? `${SECTS[p.player(ask.id)!.sect].name}, xin vào bang` : "Xin vào bang"}</p>
          <div class="hang giua"><button type="button" class="nut" onClick={() => p.on.answerRequest(ask.id, true)}>Nhận</button><button type="button" class="nut kim" onClick={() => p.on.answerRequest(ask.id, false)}>Từ chối</button></div>
        </div>
      ) : m && (
        <div class="chi-tiet cuon" key={m.id}>
          <h3 class="to">{nameOf(p, m.id)}</h3>
          <p class="nhat">{[p.player(m.id) && SECTS[p.player(m.id)!.sect].name, ROLE_NAMES[m.role].toLocaleLowerCase("vi"), online(m) ? "đang chơi" : `nghỉ ${lastSeen(p.now - m.seen)}`].filter(Boolean).join(", ")}</p>
          {m === mine && officer && g.members.length < GUILD.maxMembers && <InviteForm p={p} />}
          {manage && <div class="hang giua">{GUILD_ROLES.filter((r) => r !== m.role && roleRank(r) < roleRank(mine.role)).reverse().map((r) => <button type="button" key={r} class="nut kim hep" onClick={() => p.on.setRole(m.id, r)}>{roleRank(r) > roleRank(m.role) ? "Lên" : "Xuống"} {ROLE_NAMES[r].toLocaleLowerCase("vi")}</button>)}</div>}
          <div class="hang giua">
            {manage && roleCan(mine.role, "nhuong") && <Hoi label="Nhường chức bang chủ" ask={`Nhường chức bang chủ cho ${nameOf(p, m.id)}?`} yes="Nhường" onYes={() => p.on.transfer(m.id)} />}
            {manage && <Hoi label="Đuổi khỏi bang" ask={`Đuổi ${nameOf(p, m.id)} khỏi bang?`} yes="Đuổi" onYes={() => p.on.kick(m.id)} />}
            {m === mine && <Hoi label="Rời bang" yes="Rời" onYes={p.on.leave} ask={last ? "Bạn là người cuối cùng. Rời thì bang tan, kho bang mất theo." : mine.role === "bang_chu" ? "Rời bang? Người chức cao nhất còn chơi sẽ lên làm bang chủ." : "Rời bang? Muốn quay lại thì phải xin vào từ đầu."} />}
            {m === mine && roleCan(mine.role, "giai_tan") && !last && <Hoi label="Giải tán bang" yes="Giải tán" onYes={p.on.disband} ask="Giải tán bang? Danh sơn và kho bang mất theo." />}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Giúp nhau ---------- */

function Help({ p }: { p: P }) {
  const live = p.help.filter((h) => h.end > p.now), mine = live.filter((h) => h.player === p.me);
  const others = live.filter((h) => h.player !== p.me), can = others.filter((h) => !h.by.includes(p.me) && h.by.length < GUILD.help.max);
  return (
    <div class="bao-cao">
      <div class="cua-toi" role="group" aria-label="Việc của bạn">
        {!p.jobs.length && <><De ten="ct-tong_dan" co={56} /><p class="nhat">Bạn không có việc xây nào</p></>}
        {p.jobs.map((j) => {
          const h = mine.find((k) => k.viec === j.viec);
          return (
            <div key={j.viec} class="viec-xay">
              <De ten={`ct-${j.viec}`} co={56} />
              <div class="viec"><b>{p.jobName(j.viec)}</b><Thanh value={j.total - (j.end - p.now)} max={j.total} nhan="Đã xong" /><time>còn {duration(j.end - p.now)}</time></div>
              {h ? <p class="tot">Đang nhờ <b>{h.by.length}/{GUILD.help.max}</b></p> : <button type="button" class="nut hep" onClick={() => p.on.askHelp(j.viec)}>Nhờ giúp</button>}
            </div>
          );
        })}
      </div>
      <div class="cua-ban" role="group" aria-label="Việc của anh em">
        {others.length ? <ul class="cuon">{others.map((h) => (
          <li key={h.id} class="dong-tin co-cuoi"><Icon ten={`ct-${h.viec}`} co={28} /><span><b>{nameOf(p, h.player)}</b><small>{p.jobName(h.viec)}, {duration(h.end - p.now)}</small></span><span class="cuoi">{h.by.includes(p.me) ? <i class="dau-dung" role="img" aria-label="Đã giúp" /> : `${h.by.length}/${GUILD.help.max}`}</span></li>
        ))}</ul> : <p class="nhat canh-giua">Anh em chưa nhờ việc nào</p>}
        <button type="button" class={`nut${can.length ? " goi" : ""}`} disabled={!can.length} title="Mỗi lượt bớt 1% thời gian, ít nhất 1 phút" onClick={p.on.helpAll}>{can.length ? `Giúp tất cả (${can.length} việc)` : "Chưa có việc cần giúp"}</button>
      </div>
    </div>
  );
}

/* ---------- Hội quân ---------- */

function Rallies({ p }: { p: P }) {
  const [pick, setPick] = useState<number | null>(null), slot = p.freeSlots[0], r = p.rallies.find((k) => k.id === pick) ?? p.rallies[0];
  if (!r) return <div class="chua-co"><Icon ten="hd-hoi-quan" co={56} /><p class="to">Chưa ai mở hội quân</p><p class="nhat">Chạm một mục tiêu trên bản đồ, chọn thời gian tập kết để gom quân cùng đánh.</p></div>;
  const boss = rallyLeader(r), inIt = r.members.some((m) => m.id === p.me);
  return (
    <div class="bao-cao">
      <ul class="cuon">{p.rallies.map((k) => <Dong key={k.id} icon="hd-hoi-quan" ten={p.targetName(k.muc)} phu={`xuất phát sau ${duration(k.depart - p.now)}`} mo={k === r} onClick={() => setPick(k.id)} cuoi={`${k.members.length}/${RALLY.maxArmies}`} />)}</ul>
      <div class="chi-tiet cuon">
        <h3 class="to">{p.targetName(r.muc)}</h3>
        <p class="nhat">{nameOf(p, boss)} mở, xuất phát sau <b>{duration(r.depart - p.now)}</b></p>
        <ul class="ghe" aria-label={`${r.members.length} trên ${RALLY.maxArmies} đạo quân`}>
          {Array.from({ length: RALLY.maxArmies }, (_, i) => r.members[i]).map((m, i) => <li key={i} class={m ? "" : "nhat"}><span>{m && face(p, m.id)}</span><small>{m ? nameOf(p, m.id) : "trống"}</small></li>)}
        </ul>
        {p.safe > p.now && kindOf(r.muc) !== "trai" && <p class="thieu nho-chu">{inIt ? "Lên đường là bạn hết bảo hộ. Muốn giữ thì rút quân trước." : "Góp quân thì lúc lên đường bạn hết bảo hộ."}</p>}
        {boss === p.me ? <button type="button" class="nut kim" onClick={() => p.on.cancelRally(r.id)}>Hủy</button>
          : inIt ? <button type="button" class="nut kim" onClick={() => p.on.leaveRally(r.id)}>Rút quân</button>
          : <button type="button" class="nut son" disabled={slot === undefined} onClick={() => p.on.joinRally(r.id, slot!)}>{slot === undefined ? "Hết quân rảnh" : "Góp quân"}</button>}
        <p class="nhat nho-chu">Góp từ {CONFIG.combat.realShare * 100}% quân trở lên mới được tính công</p>
      </div>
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

const MOUNTAINS = SITE_LIST.filter((s) => s.kind === "danh_son");

function Sites({ p, g, mine }: { p: P; g: Guild; mine: GuildMember }) {
  const owner = (id: number) => p.sites[id]?.guild ?? null, passes = SITE_LIST.filter((s) => s.kind === "cua_ai" && owner(s.id) === g.id);
  const [pick, setPick] = useState(() => (MOUNTAINS.find((s) => owner(s.id) === g.id) ?? MOUNTAINS[0]!).id), [ai, setAi] = useState(false);
  const open = p.sitesOpen && inWarHours(p.now), s = MOUNTAINS.find((k) => k.id === pick)!, h = p.sites[s.id], ours = h?.guild === g.id;
  const status = (id: number) => { const o = owner(id); return o === null ? "lính gác trung lập" : o === g.id ? "bang ta đang giữ" : `${guildName(p, o)} giữ`; };
  return (
    <div class="son-mon">
      <div class="bao-cao">
        <ul class="cuon">
          {MOUNTAINS.map((k) => <Dong key={k.id} icon={owner(k.id) === g.id ? "tt-giu" : "hd-giu"} lop={owner(k.id) === g.id ? "" : "chua"} ten={k.name} phu={status(k.id)} mo={!ai && k === s} onClick={() => { setAi(false); setPick(k.id); }} cuoi={p.sites[k.id] && p.sites[k.id]!.shield > p.now ? <Icon ten="tt-khien" co={20} chu="Miễn chiến" /> : null} />)}
          <Dong icon="sk-nam-bac" ten="Cửa ải" phu={passes.length ? `đang giữ ${passes.length}` : "chưa giữ cửa nào"} mo={ai} onClick={() => setAi(true)} />
        </ul>
        {ai ? (
          <div class="chi-tiet"><h3 class="to">Cửa ải</h3><p>{passes.length ? passes.map((k) => k.name).join(", ") : "Bang chưa giữ cửa nào"}</p><p class="nhat">Người của bang giữ cửa đi qua đó nhanh hơn 10%. Cửa ải không chặn đường ai.</p></div>
        ) : (
          <div class="chi-tiet cuon">
            <h3 class="to">{s.name}</h3>
            <p class="tot">{SITE_BONUS[s.id]!.text}</p>
            <p class="nhat hoa-dau">{status(s.id)}{h && h.shield > p.now && `, miễn chiến ${duration(h.shield - p.now)}`}</p>
            {ours && (
              <div class="muc-thu" title="Thu càng nhẹ, quân giữ càng được thêm thủ">
                {boss(mine) && <button type="button" class="tron-nut" aria-label="Giảm mức thu" disabled={h.rate <= SITE.minRate} onClick={() => p.on.setRate(s.id, h.rate - 1)}>−</button>}
                <p>Mức thu <b class="so-to">{h.rate}%</b><small class="nhat">thu nhẹ thì thủ mạnh hơn</small></p>
                {boss(mine) && <button type="button" class="tron-nut" aria-label="Tăng mức thu" disabled={h.rate >= SITE.maxRate} onClick={() => p.on.setRate(s.id, h.rate + 1)}>+</button>}
              </div>
            )}
            <button type="button" class="nut kim" aria-label={`Xem ${s.name} trên bản đồ`} onClick={() => p.on.goTo(s.x, s.z)}>Xem</button>
          </div>
        )}
      </div>
      <div class="chan">
        <div class="hang"><span class="nhat">Kho bang</span><ResRow gia={g.kho} />{!g.kho.luong && !g.kho.go && !g.kho.sat && <span>trống</span>}<span class="nhat">chia lúc {GUILD.payHour}:00</span></div>
        <p class={open ? "thieu" : "nhat"}>{!p.sitesOpen ? "Tuần này chưa tranh danh sơn" : open ? `Đang tranh, còn ${duration(nextWarEnd(p.now) - p.now)}` : `Mở tranh sau ${duration(nextWarStart(p.now) - p.now)}`}</p>
      </div>
    </div>
  );
}
const boss = (m: GuildMember) => roleCan(m.role, "muc_thu");

/* ---------- Đạo Kinh Đêm ---------- */

const BOOK_TEXT = { gia: "còn trên giá", mang: "đang bị mang đi", roi: "rơi giữa đường", mat: "đã mất" } as const;

function Night({ p, g }: { p: P; g: Guild | null }) {
  const n = p.night, target = !!g && n.targets.includes(g.id), left = duration((n.phase === "dien" ? nightEnd(n) : n.start) - p.now), pts = n.points[p.me] ?? 0;
  const [pick, setPick] = useState<string | null>(null), [view, setView] = useState<"luat" | "qua">("luat");
  if (n.phase === "dien") {
    const books = [...n.books].sort((a, b) => Number(b.at === "roi" || b.at === "mang") - Number(a.at === "roi" || a.at === "mang") || a.guild - b.guild || a.id - b.id);
    const b = books.find((k) => String(k.id) === pick) ?? books[0], spot: Point | undefined = b && (b.fallen ? [b.fallen.x, b.fallen.z] : b.at === "gia" ? p.player(b.id)?.base : undefined);
    const state = (k: typeof books[number]) => (k.at === "mang" ? `${nameOf(p, k.owner!)} đang mang` : BOOK_TEXT[k.at]);
    return (
      <div class="son-mon">
        <div class="bao-cao">
          <ul class="cuon">{books.map((k) => <Dong key={k.id} icon="sk-dao-kinh" lop={k.at === "mat" ? "chua" : ""} ten={`Sách nhà ${nameOf(p, k.id)}`} phu={state(k)} mo={k === b} onClick={() => setPick(String(k.id))} cuoi={(k.at === "roi" || k.at === "mang") && <i class="bao cham-bao" />} />)}</ul>
          {b && (
            <div class="chi-tiet">
              <h3 class="to">Sách nhà {nameOf(p, b.id)}</h3>
              <p class="nhat">{guildName(p, b.guild)}</p><p class={`hoa-dau ${b.at === "gia" ? "tot" : "thieu"}`}>{state(b)}</p>
              {spot && <button type="button" class="nut" aria-label={`Xem chỗ của sách nhà ${nameOf(p, b.id)}`} onClick={() => p.on.goTo(...spot)}>Xem</button>}
              <p class="nhat nho-chu">{target ? "Hạ kẻ trộm, nhặt sách rơi để đưa về giá" : `Đem quân tới, chờ ${NIGHT.grabMs / 1000} giây rồi mang sách về nhà`}</p>
            </div>
          )}
        </div>
        <div class="chan"><p>Bạn có <b class="so-to">{pts}</b> điểm</p><p class="thieu">Còn {left}</p></div>
      </div>
    );
  }
  const last = n.last;
  return (
    <div class="hai-cot dao-kinh">
      <div class="cot-hinh"><De ten="sk-dao-kinh" co={112} /><p class="to">{clock(n.start)} {n.phase === "bao" ? "tối nay" : DAYS[vnTime(n.start).weekday]}</p><p class={n.phase === "bao" ? "thieu" : "nhat"}>còn {left}</p></div>
      <div class="cot-viec canh-giua">
        {last && <div class="bac-hang"><button type="button" class="co" aria-pressed={view === "luat"} onClick={() => setView("luat")}>Cách chơi</button><button type="button" class="co" aria-pressed={view === "qua"} onClick={() => setView("qua")}>Đêm vừa rồi</button></div>}
        {last && view === "qua" ? (
          <>
            <p class="nhat">{last.targets.map((t) => `${guildName(p, t.guild)} mất ${t.lost}/${t.total} quyển`).join(", ")}</p>
            <ol class="hang-nhat">{last.scores.slice(0, 5).map((s, i) => <li key={s.player}><span class="cap">{i + 1}</span><b>{nameOf(p, s.player)}</b><span class="nhat">{s.points} điểm</span><ResRow gia={{ danhVong: s.fame }} dau="+" /></li>)}</ol>
          </>
        ) : (
          <>
            {n.phase === "bao" ? <p><span class="nhat">Mục tiêu</span> <b>{n.targets.map((id) => guildName(p, id)).join(" và ")}</b>{target && <span class="thieu khoi">Bang bạn bị chọn, hãy giữ sách</span>}</p>
              : <p>Hai bang bị chọn. Người ngoài tới lấy sách rồi mang về nhà.</p>}
            <ul class="diem-so">{([["home", "mang sách về"], ["recover", "nhặt về giá"], ["keep", "giữ được sách"], ["beat", "hạ kẻ trộm"]] as const).map(([k, text]) => <li key={k}><b class="so-to">{NIGHT.points[k]}</b><small>{text}</small></li>)}</ul>
            <p class="hang giua nhat">Mỗi điểm đổi 1 <Icon ten="res-danh-vong" co={20} chu="Danh Vọng" /> tối đa {NIGHT.maxFame} mỗi đêm. Quân chỉ bị nhẹ.</p>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- Khung chung ---------- */

const TABS: readonly The<GuildTab>[] = [{ id: "nguoi", ten: "Thành viên", icon: "menu-bang-hoi" }, { id: "giup", ten: "Giúp nhau", icon: "hd-dieu-quan" }, { id: "hoi", ten: "Hội quân", icon: "hd-hoi-quan" }, { id: "son", ten: "Danh sơn", icon: "hd-giu" }, { id: "kinh", ten: "Đạo Kinh", icon: "sk-dao-kinh" }];

export function GuildPanel(p: GuildPanelProps) {
  const [tab, setTab] = useState<GuildTab>(p.tab ?? "nguoi");
  const g = p.guild, mine = g?.members.find((m) => m.id === p.me), at = g || tab === "kinh" ? tab : "nguoi";
  const count: Partial<Record<GuildTab, number>> = g && mine ? {
    nguoi: roleCan(mine.role, "duyet") ? g.requests.length : 0,
    giup: p.help.filter((h) => h.end > p.now && h.player !== p.me && !h.by.includes(p.me) && h.by.length < GUILD.help.max).length,
    hoi: p.rallies.filter((r) => !r.members.some((m) => m.id === p.me)).length,
  } : { nguoi: p.list.filter((b) => b.invited).length };
  const the = TABS.filter((t) => g || t.id === "nguoi" || t.id === "kinh").map((t) => ({ ...t, ten: !g && t.id === "nguoi" ? "Tìm bang" : t.ten, bao: count[t.id] }));
  return (
    <Bang ten={g?.name ?? "Bang hội"} nhan={g ? `Bang ${g.name}` : "Bang hội"} lop="guild" the={the} dang={at} onThe={setTab} onClose={p.on.close} phu={g && `${g.tag}, ${g.members.length}/${GUILD.maxMembers} người`}>
      {!g || !mine
        ? at === "kinh" ? <Night p={p} g={null} /> : <NoGuild p={p} />
        : at === "nguoi" ? <Members p={p} g={g} mine={mine} />
        : at === "giup" ? <Help p={p} />
        : at === "hoi" ? <Rallies p={p} />
        : at === "son" ? <Sites p={p} g={g} mine={mine} />
        : <Night p={p} g={g} />}
    </Bang>
  );
}
