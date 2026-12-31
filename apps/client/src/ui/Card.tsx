import { BASE_ID, CONFIG, HEROES, MAP, MARTIAL, NIGHT, NO_MODS, POST_ID, RALLY, SECTS, SITE, SITE_BONUS, TIER_NAMES, TROOP_IDS, TROOPS, arrivalTime, attackProblem, banditReward, campTroops, countTroops, forecast, guardsAt, inWarHours, kindOf, nextWarStart, scrollExposed, siteInfo, troopsOf, type Part, type Tiers, type TroopId } from "@giang-ho/core";
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Game } from "../game/game";
import type { Place } from "../scene/labels";
import { FLAT, around, type Box, type Side } from "./around";
import type { Choice, HudActions, HudState } from "./Hud";
import { Disc, HE, Icon } from "./Icon";
import { SectMark } from "./Join";
import { armyText, counterText, duration, num, range, region, sum, where } from "./text";
import { clock } from "./time";

const RING = { outer: "Vùng ngoài", inner: "Vùng trong", center: "Trung tâm" } as const;

/** Nơi này nằm sau những cửa ải chưa mở. */
function shut(g: Game, p: Place): boolean {
  const at = p.type === "ground" ? p : p.type === "camp" ? g.camps.get(p.id) : p.type === "base" ? g.bases.get(p.id) : p.type === "site" ? MAP.sites.find((k) => k.id === p.id) : undefined;
  return !!at && g.closed(at.x, at.z);
}

/** Vì sao chưa đánh được thứ này. null = đánh được */
export function barred(g: Game, p: Place, now: number): string | null {
  if (shut(g, p)) return "Vùng này đang đóng cửa ải. Xem lịch mở ở bảng Mùa giải.";
  if (p.type === "site" || p.type === "pass") {
    const h = g.sites[p.id], mine = g.guild.bang?.id ?? null;
    if (h && mine !== null && h.guild === mine) return g.guardsOf(p.id).length < SITE.maxGuards ? null : `Đã có đủ ${SITE.maxGuards} đạo quân giữ nơi này.`;
    if (g.season && !g.season.pha.co.danhSon) return "Danh sơn và cửa ải tuần này chưa mở. Xem lịch ở bảng Mùa giải.";
    switch (attackProblem(g.sites, p.id, mine, now)) {
      case null: return null;
      case "chua_co_bang": return "Vào một bang rồi mới chiếm được nơi này.";
      case "dang_mien_chien": return `Vừa đổi chủ, còn ${duration(h!.shield - now)} nữa mới đánh được.`;
      default: return `Chỉ chiếm được từ 20:00 đến 22:00. Còn ${duration(nextWarStart(now) - now)}.`;
    }
  }
  if (p.type === "base" && g.isMate(p.id)) return "Người cùng bang, không đánh được.";
  if (p.type === "base" && g.scroll && scrollExposed(g.scroll.sach, p.id, now)) return null;
  if (p.type === "base" && g.season && !g.season.pha.co.danhTongDan) return "Tuần này chưa được công tổng đàn người khác.";
  const shield = p.type === "base" ? g.bases.get(p.id)?.bao ?? 0 : 0;
  if (p.type === "base" && shield > now) return `Đang được bảo hộ, còn ${duration(shield - now)}.`;
  if (p.type === "base" && !inWarHours(now)) return `Chỉ công được tổng đàn từ 20:00 đến 22:00. Còn ${duration(nextWarStart(now) - now)}.`;
  return null;
}

/** Người này đang bị truy nã. */
function Bounty({ g, id, now }: { g: Game; id: number; now: number }) {
  const b = g.wanted(id);
  return b ? <p class="bounty">{b.toi ? `Bạn đang bị truy nã. Ai hạ được bạn thì nhận ${num(b.thuong)} Danh Vọng, còn ${duration(b.den - now)}.` : g.isMate(id) ? "Đang bị truy nã. Người cùng bang không lĩnh thưởng được." : `Đang bị truy nã. Hạ được thì nhận ${num(b.thuong)} Danh Vọng.`}</p> : null;
}

/** Quân của một lựa chọn, dạng để đánh thử. */
function partOf(g: Game, c: Choice): { part: Part; he: TroopId } | null {
  const e = g.me?.eco, a = c.army;
  if (!e || !g.me) return null;
  const he = a?.he ?? c.muster!.he, quan: Tiers = a?.quan ?? c.muster!.quan, ids = a ? ([a.tuong, a.dong ?? null] as const) : c.muster!.tuong;
  return { part: { sect: g.me.sect, quan: troopsOf(he, quan), ...g.power(ids) }, he };
}

function verb(g: Game, p: Place, out: boolean, why: string | null): string {
  if (!why && (p.type === "site" || p.type === "pass")) return g.sites[p.id]?.guild === g.guild.bang?.id ? "Vào giữ" : "Chiếm nơi này";
  switch (p.type) {
    case "camp": return "Dẹp trại này";
    case "army": return "Chặn đánh";
    case "base": return why ? (out ? "Đổi hướng tới đây" : "Điều quân tới đây") : "Công tổng đàn";
    default: return out ? "Đổi hướng tới đây" : "Điều quân tới đây";
  }
}

/** Một nút tròn quanh mục tiêu: hình, chữ ngắn dưới nút, và phần nói rõ cho trình đọc màn hình. */
interface Act { ten: string; chu: string; noi: string; big?: boolean; off?: boolean; go: () => void }

/** Báo trước: đang được bảo hộ mà ra lệnh này thì hết. */
function PeaceNote({ g, now, place }: { g: Game; now: number; place: Place }) {
  if (!g.me || Math.max(g.me.bao, g.me.moi) <= now || place.type === "camp" || place.type === "ground") return null;
  return <p class="do peace">Bạn đang được bảo hộ, {place.type === "site" || place.type === "pass" ? "đưa quân tới đây" : "đánh người khác"} là hết.</p>;
}

const LOOKS: Record<string, [ten: string, chu: string]> = {
  "Chiếm nơi này": ["hd-danh", "Chiếm"], "Vào giữ": ["hd-giu", "Vào giữ"], "Dẹp trại này": ["hd-danh", "Đánh"], "Chặn đánh": ["hd-danh", "Đánh"], "Công tổng đàn": ["hd-danh", "Đánh"],
  "Đổi hướng tới đây": ["hd-dieu-quan", "Đổi hướng"], "Điều quân tới đây": ["hd-dieu-quan", "Điều quân"],
};
const men = (c: Choice): number => sum(c.army ? c.army.quan! : c.muster!.quan);

/** Ra lệnh cho nơi đang chọn: nút chính cho cách đi đề nghị, các cách khác nằm trong phần chi tiết. */
function orders(s: HudState, a: HudActions, place: Place): { acts: Act[]; note: ComponentChildren; more: ComponentChildren; time: ComponentChildren } {
  const g = s.game, none = { acts: [], note: null, more: null, time: null };
  if (!g.me) return none;
  const why = barred(g, place, s.now), thief = place.type === "base" && g.canSteal(place.id);
  // Danh sơn và nhà người cùng bang thì chưa đánh được vẫn cứ kéo quân tới đứng gần
  const visit = place.type === "site" || place.type === "pass" || (place.type === "base" && g.isMate(place.id)), note = why && <p class="nhat">{why}</p>;
  if (why && (shut(g, place) || (!visit && !thief))) return { ...none, note };
  const first = s.choices[0];
  if (!first) return { ...none, note: <>{note}<p class="do">{s.nobody ?? "Quân đang ở đó rồi, hoặc không có đường tới."}</p></> };
  const fresh = s.choices.some((c) => !c.army), many = g.myArmies(s.now).length + (fresh ? 1 : 0) > 1, go = !why || visit, acts: Act[] = [], cost = (c: Choice) => `${num(men(c))} người, mất ${duration(c.plan.ms)}`;
  if (go) {
    const name = verb(g, place, !!first.army, why), [ten, chu] = LOOKS[name]!;
    acts.push({ ten, chu, noi: `${name}, ${cost(first)}`, big: ten === "hd-danh", go: () => a.send(first) });
  }
  if (thief) acts.push({ ten: "hd-lay-sach", chu: "Lấy sách", noi: `Lấy tàn quyển, mất ${duration(first.plan.ms)} để tới nơi`, go: () => a.steal(first) });
  return {
    acts,
    note: <>{note}{(thief || !why) && <PeaceNote g={g} now={s.now} place={place} />}{thief && <p>Lấy sách: đứng chờ {NIGHT.grabMs / 1000} giây rồi mang về.</p>}</>,
    more: go && (
      <div class="cach-khac">
        {s.choices.slice(1).map((c) => <button type="button" key={c.slot} class="nut" disabled={s.sending} onClick={() => a.send(c)}>{c.army ? `Đạo ${c.slot + 1} tới` : "Cử đạo mới"}<small>{cost(c)}</small></button>)}
        {fresh && <button type="button" class="nut" onClick={a.openMuster}>Chọn quân kỹ hơn</button>}
      </div>
    ),
    time: <p class="hang nhat"><Icon ten="tt-di" co={16} />{many ? `${first.army ? `Đạo ${first.slot + 1}` : "Đạo mới"}, ` : ""}{place.type === "ground" || why ? `${num(men(first))} người, ` : ""}{duration(first.plan.ms)}</p>,
  };
}

/** Mở được hội quân tới đây không: trại, tổng đàn, danh sơn. Tới giờ đi mới phải đánh được, nên rủ nhau trước 20:00 vẫn được. */
function canGather(s: HudState, place: Place): boolean {
  const g = s.game;
  if (!g.guild.bang || (place.type !== "camp" && place.type !== "base" && place.type !== "site" && place.type !== "pass")) return false;
  if (place.type === "base" ? g.isMate(place.id) || place.id === g.me?.id : place.type !== "camp" && g.sites[place.id]?.guild === g.guild.bang.id) return false;
  return !(barred(g, place, s.now) && barred(g, place, s.now + 600_000));
}

function scout(s: HudState, a: HudActions): Act {
  const busy = s.game.me ? s.game.me.tham.length >= CONFIG.scout.max : true;
  return { ten: "hd-do-tham", chu: "Do thám", noi: busy ? "Do thám. Thám tử đang đi cả" : "Do thám", off: busy, go: a.scout };
}

/** So quân hai bên bằng một thanh: ta màu lam, địch màu vàng. */
function Versus({ ta, dich, text = num(dich) }: { ta: number; dich: number; text?: string }) {
  const k = Math.max(12, Math.min(88, (100 * ta) / Math.max(1, ta + dich)));
  return (
    <>
      <p class="hang hai-dau so"><span><span class="nhat">Ta</span> {num(ta)}</span><span>{text} <span class="nhat">địch</span></span></p>
      <div class="thanh" aria-hidden="true"><i class="kim" style={{ left: `${k}%`, right: 0 }} /><i style={{ width: `${k}%` }} /></div>
    </>
  );
}
const loss = (con: number): string => (con > 0.99 ? "gần như không mất quân" : `mất khoảng ${Math.round((1 - con) * 100)}%`);
const Guess = ({ good, children }: { good: boolean; children: ComponentChildren }) => <p class={`doan${good ? "" : " do"}`}><span class="sr">Dự đoán: </span>{children}</p>;

function CampBody({ s, id }: { s: HudState; id: number }) {
  const g = s.game, c = g.camps.get(id)!, quan = campTroops(c), he = TROOP_IDS.find((h) => quan[h].some(Boolean))!, r = banditReward(c.cap), n = countTroops(quan);
  const mine = s.choices[0] && partOf(g, s.choices[0]), f = mine && forecast(mine.part, { sect: null, quan, mods: NO_MODS }), fear = TROOP_IDS.find((h) => TROOPS[h].beats === he)!, beat = TROOPS[he].beats;
  return (
    <>
      {mine ? <Versus ta={men(s.choices[0]!)} dich={n} /> : <p class="so">{num(n)} tên</p>}
      {f && <Guess good={f.thang}>{f.thang ? `${f.con > 0.75 ? "Thắng dễ" : f.con > 0.4 ? "Thắng" : "Thắng sát nút"}, ${loss(f.con)}` : "Thua, hãy luyện thêm quân"}</Guess>}
      <p class="hang hai-dau"><span class="hang"><Icon ten={HE[he]} co={20} />{TROOPS[he].name}</span><span class="hang nhat">sợ<Icon ten={HE[fear]} co={20} chu={TROOPS[fear].name} />thắng<Icon ten={HE[beat]} co={20} chu={TROOPS[beat].name} /></span></p>
      <p class="hang hai-dau">{([["res-luong", r.luong, "Lương"], ["res-go", r.go, "Gỗ"], ["res-sat", r.sat, "Sắt"], ["res-danh-vong", r.danhVong, "Danh Vọng"]] as const).map(([ten, v, chu]) => <span class="hang" key={ten}><Icon ten={ten} co={20} chu={chu} />{num(v)}</span>)}</p>
    </>
  );
}
/** Điều phần trên chưa nói: quân trại thuộc bậc nào, cử hệ nào thì có lợi. */
function CampMore({ s, id }: { s: HudState; id: number }) {
  const g = s.game, c = g.camps.get(id)!, quan = campTroops(c), he = TROOP_IDS.find((h) => quan[h].some(Boolean))!, fear = TROOP_IDS.find((h) => TROOPS[h].beats === he)!, mine = s.choices[0] && partOf(g, s.choices[0]);
  const tiers = TIER_NAMES.map((t, i) => (quan[he][i] ? `${num(quan[he][i]!)} ${t}` : "")).filter(Boolean);
  return (
    <>
      <p>{tiers.length > 1 ? `Có ${tiers.join(", ")}.` : `Toàn đệ tử ${TIER_NAMES[quan[he].findIndex(Boolean)]}.`}</p>
      {mine && <p>{counterText(mine.he, he) || "Hai bên không khắc nhau."}{mine.he !== fear && ` Cùng số quân thì ${TROOPS[fear].name} lợi hơn.`}</p>}
      {c.cap >= MARTIAL.campLevel && <p>Có thể nhặt được mảnh võ học.</p>}
    </>
  );
}

/** Danh sơn hoặc cửa ải: ai giữ, được gì, còn bao nhiêu quân giữ. */
function SiteBody({ s, id }: { s: HudState; id: number }) {
  const g = s.game, h = g.sites[id], bonus = SITE_BONUS[id];
  if (!h) return null;
  const holder = g.guildInfo(h.guild), ours = h.guild !== null && h.guild === g.guild.bang?.id, guards = g.guardsOf(id);
  const npc = guardsAt(g.sites, id, s.now), mine = npc && !barred(g, { type: "site", id }, s.now) && s.choices[0] && partOf(g, s.choices[0]);
  const f = mine && forecast(mine.part, { sect: null, quan: npc, mods: NO_MODS }, 2), many = guards.reduce<[number, number]>(([lo, hi], q) => (q.quan ? [lo + sum(q.quan), hi + sum(q.quan)] : [lo + q.khoang![0], hi + q.khoang![1]]), [0, 0]);
  return (
    <>
      <p class={ours ? "minh" : ""}>{holder ? (ours ? "Bang bạn đang giữ" : `Bang ${holder.name} đang giữ`) : "Lính gác trung lập"}{holder && h.shield > s.now && `, miễn chiến ${duration(h.shield - s.now)}`}.</p>
      {mine ? <Versus ta={men(s.choices[0]!)} dich={countTroops(npc)} /> : <p>{npc ? `${num(countTroops(npc))} lính gác.` : guards.length ? `${guards.length}/${SITE.maxGuards} đạo quân giữ, ${many[0] === many[1] ? num(many[0]) : `khoảng ${range(many)}`} người.` : "Chưa có đạo quân nào ở lại giữ."}</p>}
      {f && <Guess good={f.thang}>{f.thang ? `Thắng, ${loss(f.con)}` : "Đi một mình thì thua"}</Guess>}
      <p>{bonus ? <>Giữ được: <strong>{bonus.text}</strong>.</> : "Giữ được thì đi qua đây nhanh hơn 10%."}</p>
    </>
  );
}
function SiteMore({ s, id }: { s: HudState; id: number }) {
  const h = s.game.sites[id], npc = h && guardsAt(s.game.sites, id, s.now);
  return h ? <p>{npc && "Lính gác có đủ cả ba hệ. Quân ít thì nên rủ bang hội quân. "}{SITE_BONUS[id] ? `Bang giữ nơi này thu thêm ${h.rate}% từ các trại trong vùng.` : "Không ai bị chặn đường qua đây."}</p> : null;
}

/** Người này chưa có bang và mình có quyền thì mời được. */
function Invite({ s, a, id }: { s: HudState; a: HudActions; id: number }) {
  const g = s.game;
  if (g.guildId(id) !== null || !g.can("duyet")) return null;
  const asked = g.guild.bang!.invites.some((i) => i.id === id);
  return <button type="button" class="nut" disabled={asked || s.sending} onClick={() => a.invite(id)}>{asked ? "Đã mời vào bang" : "Mời vào bang"}</button>;
}

/** Tên nơi đang chọn, dòng loại, phần ngắn, phần dài và các việc làm được. go = điều quân tới được. */
interface Info { title: string; badge?: ComponentChildren; kind: ComponentChildren; body?: ComponentChildren; more?: ComponentChildren; acts?: Act[]; go?: boolean; who?: number }

/** null = nơi này không còn nữa. */
function describe(s: HudState, a: HudActions, place: Place): Info | null {
  const g = s.game, link = (id: number) => <button type="button" class="link" onClick={() => a.pick({ type: "region", id })}>{region(id).name}</button>;
  const ours = (id: number) => g.guild.bang && g.sites[id]?.guild === g.guild.bang.id;
  switch (place.type) {
    case "region": {
      const r = region(place.id), passes = MAP.passes.filter((p) => p.links.includes(r.id)), sites = MAP.sites.filter((k) => k.region === r.id), lv = CONFIG.camp.levels[r.ring];
      return {
        title: r.name, kind: RING[r.ring],
        body: <><p>{sites.length ? `Danh sơn: ${sites.map((k) => k.name).join(", ")}.` : "Không có danh sơn."}</p><p>Sơn tặc cấp {Math.min(...lv)} đến {Math.max(...lv)}.</p></>,
        more: <><p>{passes.length} cửa ải: {passes.map((p) => p.name).join(", ")}.</p>{!sites.length && <p>Đây là nơi môn phái mới lập tổng đàn.</p>}</>,
      };
    }
    case "pass": {
      const p = MAP.passes.find((k) => k.id === place.id)!;
      return { title: p.name, badge: <span class="cap ai cua" />, kind: <>{p.type === "gate" ? "Cửa ải" : "Cửa ải trên cầu"}, nối {link(p.links[0])} với {link(p.links[1])}</>, body: <SiteBody s={s} id={p.id} />, more: <SiteMore s={s} id={p.id} />, acts: g.guild.bang && !ours(p.id) ? [scout(s, a)] : [], go: true };
    }
    case "site": {
      const k = MAP.sites.find((q) => q.id === place.id)!;
      return { title: k.name, badge: <span class="cap ai son" />, kind: <>Danh sơn ở {link(k.region)}</>, body: <SiteBody s={s} id={k.id} />, more: <SiteMore s={s} id={k.id} />, acts: g.guild.bang && !ours(k.id) ? [scout(s, a)] : [], go: true };
    }
    case "camp": {
      const c = g.camps.get(place.id);
      if (!c || c.tu > s.now) return null;
      return { title: "Trại sơn tặc", badge: <span class="cap trai">{c.cap}</span>, kind: null, body: <CampBody s={s} id={c.id} />, more: <CampMore s={s} id={c.id} />, acts: g.me ? [scout(s, a)] : [], go: true };
    }
    case "base": {
      const b = g.bases.get(place.id);
      if (!b) return null;
      const mine = b.id === g.me?.id, mate = g.isMate(b.id), safe = g.me ? Math.max(g.me.bao, g.me.moi) : 0, guild = g.guildInfo(g.guildId(b.id));
      const badge = <span class={`cap${mine ? "" : mate ? " bang-hoi" : " dich"}`}>{b.cap}</span>, phai = `phái ${SECTS[b.sect].name}`;
      if (mine) return {
        title: b.name, badge, kind: `Tổng đàn của bạn, ${phai}`, who: b.id,
        body: safe > s.now && <p>Đang được bảo hộ, còn {duration(safe - s.now)}.</p>,
        more: (safe > s.now || s.hasCode) && <>{safe > s.now && <p>Tự đi đánh người khác, hay tới danh sơn và cửa ải, thì hết bảo hộ.</p>}{s.hasCode && <button type="button" class="nut" onClick={a.openCode}>Xem mã khôi phục</button>}</>,
        acts: [{ ten: "hd-ve-nha", chu: "Vào nhà", noi: "Vào tổng đàn", go: () => a.openSect("cong_trinh") }],
      };
      return {
        title: b.name, badge, kind: `Tổng đàn, ${phai}`, who: b.id, go: true,
        body: <>{guild && <p>Bang {guild.name}{mate && <strong class="minh">, cùng bang với bạn</strong>}.</p>}{g.night?.phase === "dien" && g.night.books.some((k) => k.id === b.id && k.at === "gia") && <p class="minh">Trên giá còn một tàn quyển.</p>}</>,
        more: <><p>Ở {where(b.x, b.z)}.{!mate && " Muốn biết trong nhà có bao nhiêu quân thì cho người do thám."}</p>{g.me && !mate && <Invite s={s} a={a} id={b.id} />}</>,
        acts: g.me && !mate ? [scout(s, a)] : [],
      };
    }
    case "army": {
      const q = g.armies.get(place.id);
      if (!q || g.isHome(q, s.now)) return null;
      const slot = g.slotOf(q), mine = q.owner === g.me?.id, led = slot !== null && !mine, tag = g.guildInfo(g.guildId(q.owner)), first = s.choices[0];
      const guarding = q.muc !== null && kindOf(q.muc) === "diem" && g.guardsOf(q.muc - POST_ID).includes(q), go = slot === null && !q.thua && !g.isMate(q.owner) && !guarding, acts: Act[] = [];
      if (led && q.state !== "danh" && q.state !== "ve") acts.push({ ten: "hd-rut-quan", chu: "Rút quân", noi: "Rút phần quân của bạn", go: () => a.recall(slot) });
      if (mine && q.state !== "ve") acts.push({ ten: "hd-rut-quan", chu: "Rút quân", noi: "Rút quân về tổng đàn", go: () => a.recall(q.slot) });
      return {
        title: q.doi ? `Hội quân của ${mine ? "bạn" : q.name}` : mine ? (g.myArmies(s.now).length > 1 ? `Đạo ${q.slot + 1} của bạn` : "Quân của bạn") : `Quân ${q.name}`,
        badge: <Icon ten={HE[q.he]} co={16} />, kind: `${tag && !mine ? `Bang ${tag.name}, phái` : "Phái"} ${SECTS[q.sect].name}, ${TROOPS[q.he].name}`, who: q.owner, go, acts,
        body: (
          <>
            {go && first && q.khoang ? <Versus ta={men(first)} dich={(q.khoang[0] + q.khoang[1]) / 2} text={range(q.khoang)} /> : <p class="so">{q.quan ? `${num(sum(q.quan))} người` : `Khoảng ${range(q.khoang!)} người`}</p>}
            <p>{armyText(g, q, s.now)}.</p>
            {g.hasBook(q.id) && <p class="minh">Đang mang một tàn quyển{mine ? ". Về tới nhà thì ghi điểm" : g.isMate(q.owner) ? "" : ". Hạ được thì sách rơi lại"}.</p>}
            {guarding && slot === null && !g.isMate(q.owner) && <p class="nhat">Quân đang giữ {siteInfo(q.muc! - POST_ID)!.name}. Muốn đánh thì đánh vào nơi đó.</p>}
          </>
        ),
        more: (
          <>
            {q.quan && <p>{TIER_NAMES.map((t, i) => q.quan![i] ? `${num(q.quan![i]!)} ${t}` : "").filter(Boolean).join(", ")}.</p>}
            <p>{q.tuong ? `Do ${HEROES[q.tuong].name} dẫn đầu.` : "Không có hiệp khách dẫn đầu."}</p>
            {q.doi && <p>Có phần của {q.doi.map(([id]) => (id === g.me?.id ? "bạn" : g.people.get(id)?.[1] ?? "người khác")).join(", ")}.</p>}
            {led && <p class="nhat">Quân của bạn đi theo chủ xướng, đánh xong sẽ tự về. Chủ xướng đi nơi khác thì quân của bạn cũng tự về.</p>}
            {mine && !q.thua && q.state !== "ve" && <p class="nhat">Chạm vào bản đồ, trại hoặc quân địch để ra lệnh tiếp.</p>}
          </>
        ),
      };
    }
    case "ground": {
      if (!g.me) return null;
      const book = g.scroll?.sach.place, here = !!book && Math.hypot(book[0] - place.x, book[1] - place.z) < 0.5, spot = where(place.x, place.z), traps = SECTS[g.me.sect].traps;
      const nap = g.me.nap.filter((den) => den > s.now), left = Math.max(0, traps - g.traps.filter((b) => b.cuaToi && b.het > s.now).length - nap.length), next = nap.length ? duration(Math.min(...nap) - s.now) : "";
      return {
        title: here ? "Bí kíp" : spot[0]!.toLocaleUpperCase("vi") + spot.slice(1), kind: here ? `Ở ${spot}. Tới nơi rồi đứng yên thì nhặt được` : `Điểm đến ${Math.round(place.x)}, ${Math.round(place.z)}`, go: true,
        body: traps > 0 && left <= 0 && <p class="nhat">{next ? `Đang lắp lại bẫy, còn ${next}.` : "Đã đặt hết bẫy."}</p>,
        more: traps > 0 && <p class="nhat">{left > 0 && next ? `Đang lắp lại ${nap.length} bẫy, còn ${next}. ` : ""}Bẫy đặt xong {CONFIG.trap.armMs / 1000} giây sau mới có hiệu lực.</p>,
        acts: traps > 0 ? [{ ten: "hd-dat-bay", chu: `Bẫy (${left})`, noi: `Đặt bẫy ở đây, còn ${left}`, off: left <= 0, go: a.trap }] : [],
      };
    }
  }
}

const boxes = (root: DOMRect, list: string): Box[] => [...document.querySelectorAll(list)].map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => ({ x: r.x - root.x, y: r.y - root.y, w: r.width, h: r.height }));
/** Phần hình tràn ra ngoài khung thẻ: hai đuôi dải tên, nút đóng. Nút Chi tiết nằm dưới góc phải, mở ra rồi thì thành nút Thu gọn trong thẻ. Cầm dọc thì nút này đứng cùng hàng với các nút khác. */
const OUT = { left: 16, top: 20, right: 24, bottom: 12, detail: 82 };

/** Thẻ giấy nhỏ và các nút tròn quanh nơi đang chọn. Bám theo mục tiêu mỗi khung hình, không bao giờ ra khỏi màn hình. */
export function Card({ s, a, place }: { s: HudState; a: HudActions; place: Place }) {
  const [more, setMore] = useState(false), [wait, setWait] = useState(false), root = useRef<HTMLDivElement>(null);
  const info = describe(s, a, place), g = s.game, tall = matchMedia("(max-width: 560px)").matches;
  useLayoutEffect(() => {
    let side: Side | null = null, avoid: Box[] = [], n = 0;
    const step = () => {
      const el = root.current, t = a.spot(place), card = el?.querySelector<HTMLElement>(".card"), ring = el?.querySelector<HTMLElement>(".vong-nut"), mark = el?.querySelector<HTMLElement>(".vong-chon");
      if (!el || !t || !card) return;
      const r = el.getBoundingClientRect(), low = card.querySelector(".chi-tiet") && !card.classList.contains("mo") ? OUT.detail : OUT.bottom;
      if (n++ % 15 === 0) avoid = boxes(r, ".man-chinh :is(.top, .tai-nguyen dl, .armies button, .flip, .muc-phong button, .where, .dock > .tron, .alarm)");
      const p = around({ x: t.x - r.x, y: t.y - r.y, r: t.r, top: t.top - r.y }, { x: 0, y: 0, w: r.width, h: r.height }, { w: card.offsetWidth + OUT.left + OUT.right, h: card.offsetHeight + OUT.top + low }, { w: ring?.offsetWidth ?? 0, h: ring?.offsetHeight ?? 0 }, avoid, side);
      side = p.side;
      card.style.transform = `translate(${Math.round(p.card.x + OUT.left)}px,${Math.round(p.card.y + OUT.top)}px)`;
      if (ring) ring.style.transform = `translate(${Math.round(p.ring.x)}px,${Math.round(p.ring.y)}px)`;
      if (mark) mark.style.transform = `translate(${t.x - r.x - 56}px,${t.y - r.y - 56 * FLAT}px) scale(${t.r / 56})`;
    };
    step();
    return a.follow(step);
  }, []);
  // Cầm dọc mà mở chi tiết thì thẻ dài ra, che mất mục tiêu: cuộn bản đồ đúng phần bị che
  useLayoutEffect(() => {
    const card = root.current?.querySelector<HTMLElement>(".card"), top = document.querySelector(".man-chinh .top");
    if (more && tall && card) a.uncover(place, (top?.getBoundingClientRect().bottom ?? 0) + OUT.top + card.offsetHeight + OUT.bottom + 14);
  }, [more]);
  if (!info) return null;
  const o = info.go ? orders(s, a, place) : null, main = o?.acts ?? [], join = canGather(s, place), free = g.freeSlots(s.now).length > 0, asking = wait && join;
  const long = info.more || o?.more ? <>{info.more}{o?.more}</> : null;
  const acts: Act[] = [...(info.acts ?? []), ...main, ...(join ? [{ ten: "hd-hoi-quan", chu: "Hội quân", noi: free ? "Hội quân, chọn thời gian tập kết" : "Hội quân. Không còn đạo quân nào rảnh", off: !free, go: () => setWait(true) }] : [])];
  if (acts.length < 3 && main.length && s.choices.some((c) => !c.army)) acts.push({ ten: "hd-chon-quan", chu: "Chọn quân", noi: "Chọn quân", go: a.openMuster });
  const detail = long && <button type="button" class={tall ? "hd chi-tiet" : more ? "chu-nut thu-gon" : "hd chi-tiet troi"} aria-expanded={more} onClick={() => setMore(!more)}>{(tall || !more) && <Disc ten="hd-chi-tiet" />}{more ? "Thu gọn" : "Chi tiết"}</button>;
  return (
    <div class="muc-tieu" ref={root}>
      {place.type !== "region" && <span class="vong-chon" />}
      {asking ? (
        <div class="vong-nut troi" role="group" aria-label="Mở hội quân, chờ tập kết" key="cho">
          {RALLY.waits.map((m) => <button type="button" key={m} class="hd" aria-label={`${m} phút`} disabled={s.sending || !free} onClick={() => { setWait(false); a.gather(m); }}><span class="tron so-phut">{m}</span>phút</button>)}
          <button type="button" class="hd" onClick={() => setWait(false)}><Disc ten="hd-rut-quan" />Thôi</button>
        </div>
      ) : (acts.length > 0 || (tall && detail)) && (
        <div class="vong-nut troi" role="group" aria-label="Việc làm được" key="viec">
          {acts.map((k) => (
            <button type="button" key={k.chu} class={`hd${k.big ? " to" : ""}`} aria-label={k.noi.startsWith(k.chu) ? k.noi : `${k.chu}. ${k.noi}`} disabled={k.off || s.sending} onClick={k.go}><Disc ten={k.ten} big={k.big} />{k.chu}</button>
          ))}
          {tall && detail}
        </div>
      )}
      <section class={`card the${more ? " mo" : ""}`} aria-label={info.title}>
        <header class="ten nho">{info.badge}<h2>{info.title}</h2></header>
        <button type="button" class="dong-the" aria-label="Đóng" onClick={() => a.pick(null)}><span class="nut-x" /></button>
        <div class="than">
          {info.kind && <p class="kind nhat">{info.kind}</p>}
          {info.who !== undefined && <Bounty g={g} id={info.who} now={s.now} />}
          {info.body}
          {asking ? <p>Chờ bang tới góp quân bao lâu thì đi?</p> : o?.note}
          {o?.time}
          {more && long}
        </div>
        {!tall && detail}
      </section>
    </div>
  );
}

/** Dòng cảnh báo khi có người kéo quân tới đánh mình. */
export function Alarm({ s, a }: { s: HudState; a: HudActions }) {
  const list = s.game.incoming().sort((p, q) => arrivalTime(p) - arrivalTime(q));
  if (!list.length) return null;
  const q = list[0]!, site = q.muc !== null && kindOf(q.muc) === "diem" ? siteInfo(q.muc - POST_ID)!.name : null;
  const theft = !site && q.muc === BASE_ID + s.game.me!.id && s.game.isTarget(s.game.me!.id);
  const left = arrivalTime(q) - s.now, what = site ? `${q.state === "danh" ? "đang đánh" : "đang tới đánh"} ${site}` : q.state === "danh" ? "đang đánh bạn" : theft ? "đang kéo tới tổng đàn bạn" : "đang tới đánh bạn";
  return (
    <>
      <span class="bao-dong" aria-hidden="true" />
      <button type="button" class="alarm" onClick={() => a.goTo({ type: "army", id: q.id })}>
        <span class="cd"><span class="mat">{q.tuong ? <img src={`${import.meta.env.BASE_URL}portraits/${q.tuong}.png`} alt="" /> : <SectMark sect={q.sect} />}</span><span class="vong" /></span>
        <strong>{list.length > 1 ? `${list.length} đạo quân` : `Quân ${q.name}`}</strong>{" "}
        <span class="hang"><Icon ten="hd-danh" co={20} />{what}{q.state !== "danh" && left > 0 && `, còn ${clock(left)}`}</span>
      </button>
    </>
  );
}
