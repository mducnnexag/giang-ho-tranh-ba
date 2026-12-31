import "@fontsource/be-vietnam-pro/vietnamese-400.css";
import "@fontsource/be-vietnam-pro/latin-400.css";
import "@fontsource/be-vietnam-pro/vietnamese-600.css";
import "@fontsource/be-vietnam-pro/latin-600.css";
import "@fontsource/charm/vietnamese-700.css";
import "@fontsource/charm/latin-700.css";
import "./style.css";
import { CONFIG, MAP, type Point } from "@giang-ho/core";
import type { ErrorCode } from "@giang-ho/protocol";
import { render } from "preact";
import { account, newCode } from "./game/account";
import { Game } from "./game/game";
import { Connection } from "./net/connection";
import { DemoNet } from "./net/demo";
import { errorText, type Net, type NetEvents, type Order } from "./net/net";
import type { Place } from "./scene/labels";
import { World } from "./scene/world";
import { Hud, duration, type HudActions, type HudState } from "./ui/Hud";

const DEMO = import.meta.env.VITE_OFFLINE === "1";
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const game = new Game();
let world: World;
let net: Net | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
/** Vừa vào game thì bay camera về tổng đàn đúng một lần */
let landed = false;

/** Link mời có dạng https://địa-chỉ/#moi=MÃ. Phần sau dấu # không gửi lên máy chủ. */
const invite = new URLSearchParams(location.hash.slice(1)).get("moi") ?? "";

const state: HudState = {
  net: DEMO ? { status: "demo" } : { status: "connecting" },
  game, now: Date.now(), view: null, stats: null, showStats: false, measuring: false, bench: null,
  picked: null, plan: null, sending: false, toast: null, showCode: null, invite, hasCode: !DEMO && !!account.code,
};
const set = (patch: Partial<HudState>) => {
  Object.assign(state, patch, { now: net?.now() ?? Date.now() });
  render(<Hud s={{ ...state }} a={actions} />, $("hud"));
};

function toast(text: string, bad = false): void {
  clearTimeout(toastTimer);
  set({ toast: { text, bad } });
  toastTimer = setTimeout(() => set({ toast: null }), bad ? 5000 : 3000);
}

/** Nơi quân sẽ tới nếu chọn địa điểm này, và dừng cách tâm bao xa. */
function destination(p: Place | null): { at: Point; gap: number } | null {
  switch (p?.type) {
    case "ground": return { at: [p.x, p.z], gap: 0 };
    case "pass": { const k = MAP.passes.find((q) => q.id === p.id)!; return { at: [k.x, k.z], gap: 0 }; }
    case "site": { const k = MAP.sites.find((q) => q.id === p.id)!; return { at: [k.x, k.z], gap: 4.2 }; }
    case "base": { const b = game.bases.get(p.id); return b && b.id !== game.me?.id ? { at: [b.x, b.z], gap: CONFIG.base.stop } : null; }
    default: return null;
  }
}

function replan(): void {
  const d = destination(state.picked);
  const plan = d && net ? game.plan(d.at, d.gap, net.now()) : null;
  world.preview(plan);
  set({ plan });
}

async function order(o: Order, done: string): Promise<void> {
  if (!net || state.sending) return;
  set({ sending: true });
  const e = await net.order(o);
  set({ sending: false });
  if (e) return toast(errorText(e), true);
  world.pick(null);
  toast(done);
}

const actions: HudActions = {
  zoomTo: (l) => world.rig.goTo(l),
  zoomBy: (f) => world.rig.zoomBy(f),
  pick: (p) => world.pick(p),
  toggleStats: () => set({ showStats: !state.showStats }),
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
  goArmy: () => {
    const a = game.myArmies(net!.now())[0], at = a && world.armyPosition(a.id);
    if (!a || !at) return actions.goHome();
    world.pick({ type: "army", id: a.id });
    world.rig.goTo("near", at.x, at.z);
  },
  march: () => {
    if (state.plan) void order({ t: "hanhQuan", doi: 0, dich: state.plan.to }, `Quân lên đường, ${duration(state.plan.ms)} nữa tới nơi.`);
  },
  recall: () => void order({ t: "rutQuan", doi: 0 }, "Đang rút quân về tổng đàn."),
  openCode: () => account.code && set({ showCode: { code: account.code, first: false } }),
  closeCode: () => {
    account.saved = true;
    set({ showCode: null });
  },
};

const events: NetEvents = {
  state: (s) => set({ net: s }),
  message: (m) => {
    game.apply(m);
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
  world = new World($<HTMLCanvasElement>("scene"), $("labels"));
  world.onView = (view) => set({ view });
  world.onStats = (stats) => { state.stats = stats; if (state.showStats) set({}); };
  world.onPick = (picked) => {
    set({ picked });
    world.select(picked?.type === "army" ? picked.id : null);
    replan();
  };
  world.onArea = (a) => net?.look(a);
  await world.load();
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
    if (++tick % 4 === 0 && destination(state.picked)) replan(); else set({});
  }, 500);
  if (import.meta.env.DEV || new URLSearchParams(location.hash.slice(1)).has("do")) Object.assign(window, { world, game, net, now: () => net!.now() });
}

start().catch((e: unknown) => {
  console.error(e);
  const el = $("loading");
  el.classList.add("error");
  el.textContent = `Không mở được bản đồ. ${e instanceof Error ? e.message : ""} Thử tải lại trang hoặc dùng trình duyệt mới hơn.`;
});
