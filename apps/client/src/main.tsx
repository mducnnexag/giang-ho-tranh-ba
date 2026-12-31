// Phông: bộ latin phải đứng TRƯỚC, tiếng Việt đứng sau. Bộ khai báo sau được ưu tiên, mà bộ latin nhận luôn các dấu rời.
// Đảo lại thì trình duyệt tách "ả" thành "a" và dấu hỏi, dấu lệch sang chữ bên cạnh ("Trúc Hải" thành "Trúc Haỉ"). Bài e2e/phong.spec.ts canh việc này.
import "@fontsource/alegreya-sans/latin-700.css";
import "@fontsource/alegreya-sans/vietnamese-700.css";
import "@fontsource/alegreya-sans/latin-800.css";
import "@fontsource/alegreya-sans/vietnamese-800.css";
import "@fontsource/philosopher/latin-700.css";
import "@fontsource/philosopher/vietnamese-700.css";
import "./ui/skin/kit.css";
import "./style.css";
import { autoMuster, BASE_ID, CONFIG, HEROES, isQuestDone, MARTIALS, POST_ID, questCredits, questReward, RESOURCE_IDS, resourcesAt, SITE, SITE_LIST, storage, type HeroId, type Point, type Report } from "@giang-ho/core";
import type { ErrorCode, LuanView } from "@giang-ho/protocol";
import { render } from "preact";
import { Cues } from "./audio/cues";
import { sound } from "./audio/sound";
import { account, newCode } from "./game/account";
import { Game } from "./game/game";
import { Connection } from "./net/connection";
import { DemoNet } from "./net/demo";
import { errorText, type Net, type NetEvents, type Order } from "./net/net";
import type { Place } from "./scene/labels";
import { World } from "./scene/world";
import { barred } from "./ui/Card";
import { Hud, type Choice, type HudActions, type HudState } from "./ui/Hud";
import { scrollNews } from "./ui/scroll-news";
import { questTalk } from "./ui/economy-text";
import { fly, hold, middle, release, type Gain } from "./ui/reward";
import { questPlace } from "./ui/SectPanel";
import { duration } from "./ui/text";

const DEMO = import.meta.env.VITE_OFFLINE === "1";
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const game = new Game();
let world: World;
let cues: Cues;
let net: Net | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
/** Vừa vào game thì bay camera về tổng đàn đúng một lần */
let landed = false;

/** Link mời có dạng https://địa-chỉ/#moi=MÃ. Phần sau dấu # không gửi lên máy chủ. */
const invite = new URLSearchParams(location.hash.slice(1)).get("moi") ?? "";

const state: HudState = {
  net: DEMO ? { status: "demo" } : { status: "connecting" },
  game, now: Date.now(), view: null, stats: null, measuring: false, bench: null,
  picked: null, choices: [], nobody: null, panel: null, tab: "cong_trinh", guildTab: "nguoi", look: null, sending: false, toast: null, showCode: null, invite, hasCode: !DEMO && !!account.code, luan: null,
};
const set = (patch: Partial<HudState>) => {
  if (patch.panel !== undefined && (patch.panel === "nam_bac") !== (state.panel === "nam_bac")) net?.watchArena(patch.panel === "nam_bac");
  Object.assign(state, patch, { now: net?.now() ?? Date.now() });
  render(<Hud s={{ ...state }} a={actions} />, $("hud"));
};

function toast(text: string, bad = false): void {
  clearTimeout(toastTimer);
  set({ toast: { text, bad } });
  toastTimer = setTimeout(() => set({ toast: null }), bad ? 5000 : 3000);
}

/** Tin lớn trong giang hồ có khi tới cùng lúc: hiện lần lượt, không cái nào đè cái nào. */
const rumors: string[] = [];
function rumor(text: string): void {
  if (rumors.push(text) > 1) return;
  const next = () => {
    toast(rumors[0]!);
    setTimeout(() => { rumors.shift(); if (rumors.length) next(); }, 3200);
  };
  next();
}

/** Nơi quân sẽ tới nếu chọn địa điểm này, dừng cách tâm bao xa, và mã mục tiêu nếu là tới để đánh hoặc để giữ. */
function destination(p: Place | null): { at: Point; gap: number; muc?: number } | null {
  switch (p?.type) {
    case "ground": return { at: [p.x, p.z], gap: 0 };
    case "pass": case "site": {
      const k = SITE_LIST.find((q) => q.id === p.id)!;
      return { at: [k.x, k.z], gap: SITE.standOff[k.kind], ...(net && !barred(game, p, net.now()) && { muc: POST_ID + p.id }) };
    }
    case "camp": { const c = game.camps.get(p.id); return c ? { at: [c.x, c.z], gap: CONFIG.combat.reach, muc: c.id } : null; }
    case "base": { const b = game.bases.get(p.id); return b && b.id !== game.me?.id ? { at: [b.x, b.z], gap: CONFIG.base.stop, ...(!game.isMate(b.id) && { muc: BASE_ID + b.id }) } : null; }
    case "army": {
      const a = game.armies.get(p.id), at = a && game.slotOf(a) === null && !game.isMate(a.owner) && !a.thua ? world.armyPosition(a.id) : null;
      return a && at ? { at: [at.x, at.z], gap: CONFIG.combat.reach, muc: a.id } : null;
    }
    default: return null;
  }
}

/** Bảng Võ học mở từ đâu thì đóng lại về đó. null = từ bản đồ */
let martialFrom: "mon_phai" | null = null;

/** Đạo quân người chơi vừa chọn: lệnh tiếp theo ưu tiên đạo này. */
let lead: number | null = null;

/** Ai đi được tới chỗ đang chọn và mất bao lâu. */
function replan(): void {
  const d = destination(state.picked), choices: Choice[] = [];
  let nobody: string | null = null;
  if (d && net && game.me) {
    const now = net.now(), out = game.myArmies(now).filter((a) => game.canOrder(a)), slot = game.freeSlot(now), e = game.economy(now)!;
    const add = (slot: number, army: Choice["army"], muster: Choice["muster"]) => {
      const plan = game.plan(d.at, d.gap, now, army ?? undefined, muster ?? undefined);
      if (plan) choices.push({ slot, army, muster, plan });
    };
    const first = out.find((a) => a.id === lead);
    if (first) add(first.slot, first, null);
    if (slot !== null) {
      const busy = game.busyHeroes(), m = autoMuster(e, (id) => busy.has(id));
      if (m.quan.some(Boolean)) add(slot, null, m); else nobody = "Tổng đàn hết quân. Hãy luyện thêm hoặc chờ quân về.";
    }
    for (const a of out) if (a !== first) add(a.slot, a, null);
  }
  world.preview(choices[0]?.plan ?? null);
  set({ choices, nobody });
}

/** Lệnh trong tổng đàn: giữ nguyên bảng đang mở, chỉ báo khi có lỗi. */
async function manage(o: Order, done?: string): Promise<boolean> {
  if (!net || state.sending) return false;
  set({ sending: true });
  const e = await net.order(o);
  set({ sending: false });
  if (e) toast(errorText(e), true); else if (done) toast(done);
  return !e;
}

/** Phần thưởng thật sự vào được kho. Loại nào đầy kho rồi thì không nhận thêm, nên cũng không bay. */
function fits(gain: Gain): Gain {
  const now = net!.now(), e = game.economy(now)!, have = resourcesAt(e, now), room = storage(e);
  return { ...Object.fromEntries(RESOURCE_IDS.filter((id) => have[id] < room[id]).map((id) => [id, gain[id]])), danhVong: gain.danhVong };
}

/** Báo cáo có thưởng vừa tới: thưởng bay từ chỗ đánh, hoặc từ nút Bang hội nếu là kho bang chia. */
function pay(r: Report): void {
  const at = (r.loai === "su_kien" && middle(".dock .mon img[src*='bang-hoi']")) || world.edge(...r.o);
  if (r.thuong) fly(r.thuong, at);
}

/** Nhận thưởng Kỳ Nhân: bay từ nút vừa bấm. Số trên thanh tài nguyên đợi icon tới nơi. */
async function claim(): Promise<void> {
  const gain = fits(questReward(game.economy(net!.now())!)), at = middle(".sect-panel .nut.goi", ".viec img");
  hold();
  if ((await manage({ t: "nhanThuong" }, "Đã nhận thưởng.")) && at) fly(gain, at); else release();
}

/** Gửi lệnh, trả về câu lỗi để hiện ngay chỗ nhập. */
async function ask(o: Order): Promise<string | null> {
  const e = net ? await net.order(o) : "chua_vao";
  return e && errorText(e);
}

const duelKey = (l: LuanView) => `${l.view.ben[0].id}-${l.view.han}`;
/** Những lần luận võ người chơi đã đóng lại, không tự bật nữa */
const closedDuels = new Set<string>();

/** Có lời mời luận võ thì tự bật, hết hiệu lực thì tự tắt. Kết quả thì để yên tới khi người chơi đóng. */
function syncDuel(): void {
  const cur = state.luan, next = cur && game.luan.find((l) => duelKey(l) === duelKey(cur));
  if (next) state.luan = next;
  else if (cur && !cur.view.ket) {
    state.luan = null;
    if (cur.view.ben[0].daChon) toast(`Luận võ với ${cur.ten} không diễn ra.`);
  }
  state.luan ??= game.luan.find((l) => !l.view.ket && !closedDuels.has(duelKey(l))) ?? null;
}

async function order(o: Order, done: string, keep = false): Promise<void> {
  if (!net || state.sending) return;
  set({ sending: true });
  const e = await net.order(o);
  set({ sending: false });
  if (e) return toast(errorText(e), true);
  if (keep) replan(); else world.pick(null);
  toast(done);
}

const actions: HudActions = {
  zoomTo: (l) => world.rig.goTo(l),
  zoomBy: (f) => world.rig.zoomBy(f),
  pick: (p) => world.pick(p),
  spot: (p) => world.spot(p),
  uncover: (p, need) => world.center(p, need),
  follow: (step) => {
    world.onFrame = step;
    return () => { if (world.onFrame === step) world.onFrame = () => {}; };
  },
  measure: async () => {
    world.pick(null);
    set({ measuring: true, bench: null });
    set({ bench: await world.measure(), measuring: false });
  },
  join: async (name, sect, maMoi) => {
    // Ghi mã trước khi gửi: lỡ rớt mạng đúng lúc này thì vẫn vào lại được
    const code = account.code ?? newCode();
    if (!DEMO) account.code = code;
    const e = await net!.join(name, sect, maMoi, code);
    if (e && !DEMO) account.code = null;
    else if (!DEMO) set({ showCode: { code, first: true }, hasCode: true });
    return e;
  },
  login: async (code): Promise<ErrorCode | null> => {
    const e = await net!.login(code);
    if (!e) {
      account.code = code;
      account.saved = true;
      set({ hasCode: true });
    }
    return e;
  },
  goHome: () => {
    const b = game.me!.base;
    world.pick({ type: "base", id: game.me!.id });
    world.rig.goTo("near", b[0], b[1]);
  },
  goArmy: (id) => {
    const at = world.armyPosition(id);
    if (!at) return actions.goHome();
    world.pick({ type: "army", id });
    world.rig.goTo("near", at.x, at.z);
  },
  goTo: (p) => (p.type === "army" ? actions.goArmy(p.id) : world.pick(p)),
  goPoint: (o) => {
    set({ panel: null });
    world.pick(null);
    world.rig.goTo("near", ...o);
  },
  send: (c, m) => {
    const d = destination(state.picked);
    if (!d) return;
    set({ panel: null });
    void order({ t: "hanhQuan", doi: c.slot, dich: d.muc === undefined ? c.plan.to : { muc: d.muc }, ...(c.army ? {} : { quan: m ?? c.muster! }) }, `Quân lên đường, ${duration(c.plan.ms)} nữa tới nơi.`);
    sound.play("xuatQuan");
  },
  steal: (c) => {
    const d = destination(state.picked);
    if (d?.muc !== undefined) void order({ t: "hanhQuan", doi: c.slot, dich: { muc: d.muc, lay: true }, ...(c.army ? {} : { quan: c.muster! }) }, "Quân lên đường lấy tàn quyển. Tới nơi phải đứng chờ 20 giây.");
  },
  gather: (phut) => {
    const p = state.picked, doi = game.freeSlot(net!.now()), muc = p?.type === "camp" ? p.id : p?.type === "base" ? BASE_ID + p.id : p?.type === "site" || p?.type === "pass" ? POST_ID + p.id : null;
    if (muc !== null && doi !== null) void order({ t: "hoiQuan", doi, muc, phut }, `Đã mở hội quân. ${phut} phút nữa quân tự lên đường, đủ 5 đạo thì đi ngay.`);
  },
  invite: (id) => void manage({ t: "moiVao", ten: game.people.get(id)![1] }, "Đã mời vào bang."),
  openGuild: () => {
    world.pick(null);
    set({ panel: "bang", guildTab: "nguoi" });
  },
  openScroll: () => {
    world.pick(null);
    set({ panel: "bi_kip" });
  },
  openNight: () => {
    actions.openGuild();
    set({ guildTab: "kinh" });
  },
  say: (kenh, chu) => ask({ t: "noi", kenh, chu }),
  guild: {
    close: () => set({ panel: null }),
    create: (ten, tat) => ask({ t: "lapBang", ten, tat }),
    invite: (ten) => ask({ t: "moiVao", ten }),
    requestJoin: (bang) => void manage({ t: "xinBang", bang }, "Đã gửi đơn. Người có quyền trong bang sẽ duyệt."),
    cancelRequest: (bang) => void manage({ t: "huyXin", bang }),
    answerInvite: (bang, nhan) => void manage({ t: "traLoiMoi", bang, nhan }),
    answerRequest: (ai, nhan) => void manage({ t: "duyetDon", ai, nhan }),
    setRole: (ai, chuc) => void manage({ t: "datChuc", ai, chuc }),
    transfer: (ai) => void manage({ t: "nhuongChuc", ai }),
    kick: (ai) => void manage({ t: "duoi", ai }),
    leave: () => void manage({ t: "roiBang" }, "Đã rời bang."),
    disband: () => void manage({ t: "tanBang" }, "Bang đã giải tán."),
    askHelp: (ct) => void manage({ t: "nhoGiup", ct }, "Đã nhờ cả bang giúp."),
    helpAll: () => void manage({ t: "giup", viec: null }, "Đã giúp anh em."),
    joinRally: (id, doi) => void manage({ t: "gopQuan", id, doi }, "Đã góp quân. Tới giờ quân tự lên đường."),
    leaveRally: (id) => void manage({ t: "rutHoi", id }, "Đã rút quân khỏi hội quân."),
    cancelRally: (id) => void manage({ t: "rutHoi", id }, "Đã hủy hội quân."),
    setRate: (diem, phan) => void manage({ t: "mucThu", diem, phan }),
    goTo: (x, z) => {
      set({ panel: null });
      world.rig.goTo("near", x, z);
      const k = SITE_LIST.find((q) => q.x === x && q.z === z), b = [...game.people.values()].find((q) => q[3] === x && q[4] === z);
      world.pick(k ? { type: k.kind === "danh_son" ? "site" : "pass", id: k.id } : b ? { type: "base", id: b[0] } : { type: "ground", x, z });
    },
  },
  recall: (slot) => void order({ t: "rutQuan", doi: slot }, "Đang rút quân về tổng đàn."),
  scout: () => {
    const d = destination(state.picked);
    if (d) void order({ t: "doTham", dich: d.muc === undefined ? d.at : { muc: d.muc } }, "Thám tử lên đường. Kết quả sẽ có trong Báo cáo.", true);
  },
  trap: () => {
    const d = destination(state.picked);
    if (d) void order({ t: "datBay", dich: d.at }, `Đã đặt bẫy, ${CONFIG.trap.armMs / 1000} giây nữa có hiệu lực. Chỉ mình bạn thấy.`);
  },
  openMuster: () => set({ panel: "chon_quan" }),
  openReports: () => set({ panel: state.panel === "bao_cao" ? null : "bao_cao" }),
  openSect: (tab) => {
    world.pick(null);
    set({ panel: "mon_phai", tab, look: null });
  },
  openMartial: () => {
    world.pick(null);
    martialFrom = null;
    set({ panel: "vo_hoc" });
  },
  openSettings: () => {
    if (state.panel === "cai_dat") return set({ panel: null });
    world.pick(null);
    set({ panel: "cai_dat" });
  },
  doQuest: () => {
    const now = net!.now(), e = game.economy(now)!;
    if (isQuestDone(e)) return questCredits(e, now) > 0 ? actions.sect.claim() : actions.openSect("ky_nhan");
    const to = questPlace(e);
    if ("map" in to) {
      toast(questTalk(e));
      return actions.sect.toMap(to.map);
    }
    actions.openSect(to.tab);
    set({ look: to.look ?? null });
  },
  sect: {
    open: (tab) => set({ tab }),
    close: () => set({ panel: null }),
    upgrade: (ct) => void manage({ t: "xay", ct }),
    cancel: (ct) => void manage({ t: "huyXay", ct }, "Đã hủy. Tài nguyên trả về kho, kho đầy thì không nhận thêm."),
    train: (he, bac, so) => void manage({ t: "luyen", he, bac, so }),
    heal: (so) => void manage({ t: "chua", so }),
    recruit: (id) => void manage({ t: "chieuMo", id }, `${HEROES[id].name} đã theo bạn.`),
    claim: () => void claim(),
    swap: () => void manage({ t: "doiViec" }),
    martial: () => {
      martialFrom = "mon_phai";
      set({ panel: "vo_hoc" });
    },
    toMap: (viec) => {
      set({ panel: null });
      const [x, z] = game.me!.base, now = net!.now();
      if (viec === "hanh_quan") return world.rig.goTo("near", x, z + 12);
      const near = [...game.camps.values()].filter((c) => c.tu <= now).sort((a, b) => a.cap - b.cap || Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      if (!near) return world.rig.goTo("mid", x, z);
      world.rig.goTo("near", near.x, near.z);
      world.pick({ type: "camp", id: near.id });
    },
  },
  openSeason: () => {
    world.pick(null);
    net!.askSeason();
    set({ panel: "mua" });
  },
  season: {
    onSide: (phe) => void manage({ t: "chonPhe", phe }),
    onDefect: () => void manage({ t: "phanPhai" }),
    onRule: (luat) => void manage({ t: "chonLuat", luat }),
    onWear: (o) => void manage({ t: "deoDanhHieu", ...o }),
    onFind: (id) => {
      const at = game.wantedAt.get(id);
      if (!at) return;
      set({ panel: null });
      world.rig.goTo("near", ...at);
      world.pick({ type: "base", id });
    },
  },
  openArena: () => {
    world.pick(null);
    set({ panel: "nam_bac" });
  },
  arena: {
    onJoin: (he) => void manage({ t: "namBac", viec: { loai: "vao", he } }, game.arena?.tran ? "Đã vào trận." : "Đã ghi tên."),
    onLeave: () => void manage({ t: "namBac", viec: { loai: "roi" } }),
    // Lệnh trong trận gửi dồn dập, không khóa nút chờ trả lời
    onOrder: (viec) => void net!.order({ t: "namBac", viec }).then((e) => e && toast(errorText(e), true)),
    onStage: (on) => (on ? world.pause() : world.resume()),
    ...(DEMO && { onOpenNow: (he) => void net!.order({ t: "namBac", viec: { loai: "vao", he } }).then(() => net!.openArena!()) }),
  },
  martial: {
    onLearn: (id) => void manage({ t: "hocVo", id }, `Đã học ${MARTIALS[id].ten}.`),
    onEquip: (hk, o, id) => void manage({ t: "lapVo", hk, o, id }, `${HEROES[hk as HeroId].name} đã luyện ${MARTIALS[id].ten}.`),
    onUnequip: (hk, o) => void manage({ t: "thaoVo", hk, o }),
    onAddPoints: (nhanh, so) => void manage({ t: "kinhMach", nhanh, so }),
    onResetPoints: () => void manage({ t: "tayTuy" }, "Đã tẩy hết điểm kinh mạch."),
    onClose: () => set({ panel: martialFrom }),
  },
  pickStances: (the) => void manage({ t: "chonThe", doi: state.luan!.doi, the }),
  closeDuel: () => {
    closedDuels.add(duelKey(state.luan!));
    state.luan = null;
    syncDuel();
    set({});
  },
  serverNow: () => net?.now() ?? Date.now(),
  closePanel: () => {
    if (state.panel === "bao_cao") game.readUpTo = game.reports[0]?.id ?? 0;
    set({ panel: null });
  },
  openCode: () => account.code && set({ showCode: { code: account.code, first: false } }),
  closeCode: () => {
    account.saved = true;
    set({ showCode: null });
  },
};

const events: NetEvents = {
  state: (s) => set({ net: s }),
  message: (m) => {
    // Báo cáo cũ gửi lại lúc vào game thì không tính là vừa nhận
    const paid = m.t === "baoCao" && landed ? m.bao.filter((r) => r.thuong && net!.now() - r.luc < 8000 && !game.reports.some((k) => k.id === r.id)) : [];
    game.apply(m);
    paid.forEach(pay);
    if (net) cues.hear(m, net.now());
    if (m.t === "luanVo" || m.t === "chao") syncDuel();
    if (m.t === "bao") return rumor(m.noiDung);
    if (m.t === "biKip" && game.me) {
      const news = scrollNews(m, game.me.id);
      if (news) toast(news.text, news.bad);
    }
    if (m.t === "chao" && !m.toi && state.hasCode) set({ hasCode: false });
    if (game.me && !landed) {
      landed = true;
      world.rig.goTo("near", ...game.me.base);
      if (!DEMO && !account.saved && account.code) state.showCode = { code: account.code, first: true };
    }
    if (state.picked) replan(); else set({});
  },
};

async function start(): Promise<void> {
  sound.init();
  world = new World($<HTMLCanvasElement>("scene"), $("labels"));
  world.onView = (view) => set({ view });
  world.onStats = (stats) => { state.stats = stats; if (state.panel === "cai_dat") set({}); };
  world.onPick = (picked) => {
    if (picked && state.panel) actions.closePanel();
    set({ picked });
    world.select(picked?.type === "army" ? picked.id : null);
    if (picked?.type === "army" && game.armies.get(picked.id)?.owner === game.me?.id) lead = picked.id;
    replan();
  };
  world.onArea = (a) => net?.look(a);
  await world.load();
  cues = new Cues(game, world);
  world.connect(game, () => net?.now() ?? Date.now());
  set({});
  world.start();
  $("loading").remove();
  document.body.dataset.ready = "1";
  net = DEMO ? new DemoNet(events) : new Connection(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`, account.code, events);
  // Đồng hồ đếm ngược, và tính lại đường đi vì quân vẫn đang di chuyển
  let tick = 0;
  setInterval(() => {
    if (!game.me) return;
    cues.tick(net!.now());
    if (state.panel === "mua" && tick % 20 === 0) net!.askSeason();
    if (++tick % 4 === 0 && destination(state.picked)) replan(); else set({});
  }, 500);
  if (import.meta.env.DEV || new URLSearchParams(location.hash.slice(1)).has("do")) Object.assign(window, { world, game, net, fly, now: () => net!.now() });
}

start().catch((e: unknown) => {
  console.error(e);
  const el = $("loading");
  el.classList.add("error");
  el.textContent = `Không mở được bản đồ. ${e instanceof Error ? e.message : ""} Thử tải lại trang hoặc dùng trình duyệt mới hơn.`;
});
