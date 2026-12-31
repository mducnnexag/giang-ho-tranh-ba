import { BASE_ID, CONFIG, HEROES, MAP, MARTIAL, NIGHT, NO_MODS, POST_ID, SECTS, SITE, SITE_BONUS, TIER_NAMES, TROOP_IDS, TROOPS, attackProblem, banditReward, campTroops, countTroops, forecast, guardsAt, inWarHours, kindOf, nextWarStart, scrollExposed, siteInfo, troopsOf, type Part, type Tiers, type TroopId } from "@giang-ho/core";
import type { ComponentChildren } from "preact";
import type { Game } from "../game/game";
import type { Place } from "../scene/labels";
import { RallyStart } from "./GuildPanel";
import type { Choice, HudActions, HudState } from "./Hud";
import { Portrait } from "./Portrait";
import { armyText, counterText, duration, num, range, region, sum, timeOf, where } from "./text";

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

/** Báo trước: đang được bảo hộ mà ra lệnh này thì hết. */
function PeaceNote({ g, now, place }: { g: Game; now: number; place: Place }) {
  if (!g.me || Math.max(g.me.bao, g.me.moi) <= now || place.type === "camp" || place.type === "ground") return null;
  return <p class="bad peace">{place.type === "site" || place.type === "pass" ? "Đưa quân tới đây" : "Đánh người khác"} là hết bảo hộ.</p>;
}

/** Các nút ra lệnh cho nơi đang chọn: đội nào đi, mất bao lâu. */
function Orders({ s, a, place }: { s: HudState; a: HudActions; place: Place }) {
  const g = s.game;
  if (!g.me) return null;
  const why = barred(g, place, s.now), thief = place.type === "base" && g.canSteal(place.id);
  // Danh sơn và nhà người cùng bang thì chưa đánh được vẫn cứ kéo quân tới đứng gần
  const visit = place.type === "site" || place.type === "pass" || (place.type === "base" && g.isMate(place.id)), note = why && <p class="note">{why}</p>;
  if (why && (shut(g, place) || (!visit && !thief))) return note || null;
  if (!s.choices.length) return <>{note}<p class="bad">{s.nobody ?? "Quân đang ở đó rồi, hoặc không có đường tới."}</p></>;
  const many = g.myArmies(s.now).length + (s.choices.some((c) => !c.army) ? 1 : 0) > 1;
  return (
    <div class="orders">
      {note}
      {(thief || !why) && <PeaceNote g={g} now={s.now} place={place} />}
      {thief && <button type="button" class="solid book" disabled={s.sending} onClick={() => a.steal(s.choices[0]!)}>Lấy tàn quyển<small>Đứng chờ {NIGHT.grabMs / 1000} giây rồi mang về, mất {duration(s.choices[0]!.plan.ms)} để tới nơi</small></button>}
      {(!why || visit) && s.choices.map((c, i) => {
        const men = c.army ? sum(c.army.quan!) : sum(c.muster!.quan);
        return (
          <button type="button" key={c.slot} class={i || thief ? "ghost" : "solid"} disabled={s.sending} onClick={() => a.send(c)}>
            {i ? (c.army ? `Đạo ${c.slot + 1} tới` : "Cử đạo mới") : verb(g, place, !!c.army, why)}
            <small>{many ? `${c.army ? `Đạo ${c.slot + 1}` : "Đạo mới"}, ` : ""}{num(men)} người, mất {duration(c.plan.ms)}</small>
          </button>
        );
      })}
      {(!why || visit) && s.choices.some((c) => !c.army) && <button type="button" class="link" onClick={a.openMuster}>Chọn quân kỹ hơn</button>}
    </div>
  );
}

/** Mở hội quân: trại, tổng đàn, danh sơn. Tới giờ đi mới phải đánh được, nên rủ nhau trước 20:00 vẫn được. */
function Gather({ s, a, place }: { s: HudState; a: HudActions; place: Place }) {
  const g = s.game;
  if (!g.guild.bang || (place.type !== "camp" && place.type !== "base" && place.type !== "site" && place.type !== "pass")) return null;
  if (place.type === "base" ? g.isMate(place.id) : place.type !== "camp" && g.sites[place.id]?.guild === g.guild.bang.id) return null;
  if (barred(g, place, s.now) && barred(g, place, s.now + 600_000)) return null;
  return <>{barred(g, place, s.now) && <PeaceNote g={g} now={s.now} place={place} />}<RallyStart disabled={s.sending || !g.freeSlots(s.now).length} onStart={a.gather} /></>;
}

const ScoutButton = ({ s, a }: { s: HudState; a: HudActions }) => {
  const busy = s.game.me ? s.game.me.tham.length >= CONFIG.scout.max : true;
  return <button type="button" class="ghost" disabled={s.sending || busy} onClick={a.scout}>{busy ? "Thám tử đang đi cả" : "Do thám"}</button>;
};

function CampBody({ s, id }: { s: HudState; id: number }) {
  const g = s.game, c = g.camps.get(id)!, quan = campTroops(c), he = TROOP_IDS.find((h) => quan[h].some(Boolean))!, r = banditReward(c.cap);
  const mine = s.choices[0] && partOf(g, s.choices[0]), f = mine && forecast(mine.part, { sect: null, quan, mods: NO_MODS });
  return (
    <>
      <p>{num(countTroops(quan))} tên, đánh bằng {TROOPS[he].name}. {mine && counterText(mine.he, he)}</p>
      <p>Thưởng: {num(r.luong)} Lương, {num(r.go)} Gỗ, {num(r.sat)} Sắt, {num(r.danhVong)} Danh Vọng.{c.cap >= MARTIAL.campLevel && " Có thể nhặt được mảnh võ học."}</p>
      {f && <p class={f.thang ? "good" : "bad"}>{f.thang ? (f.con > 0.75 ? "Dự đoán: thắng dễ" : f.con > 0.4 ? "Dự đoán: thắng" : "Dự đoán: thắng sát nút") : "Dự đoán: thua. Hãy luyện thêm quân"}{f.thang && `, khoảng ${Math.round((1 - f.con) * 100)}% quân bị thương`}.</p>}
    </>
  );
}

/** Danh sơn hoặc cửa ải: ai giữ, được gì, còn bao nhiêu quân giữ. */
function SiteBody({ s, id }: { s: HudState; id: number }) {
  const g = s.game, h = g.sites[id], bonus = SITE_BONUS[id];
  if (!h) return null;
  const holder = g.guildInfo(h.guild), ours = h.guild !== null && h.guild === g.guild.bang?.id, guards = g.guardsOf(id);
  const npc = guardsAt(g.sites, id, s.now), mine = npc && !barred(g, { type: "site", id }, s.now) && s.choices[0] && partOf(g, s.choices[0]);
  const f = mine && forecast(mine.part, { sect: null, quan: npc, mods: NO_MODS }, 2), men = guards.reduce<[number, number]>(([lo, hi], q) => (q.quan ? [lo + sum(q.quan), hi + sum(q.quan)] : [lo + q.khoang![0], hi + q.khoang![1]]), [0, 0]);
  return (
    <>
      <p class={ours ? "good" : ""}>{holder ? (ours ? "Bang bạn đang giữ" : `Bang ${holder.name} đang giữ`) : "Lính gác trung lập"}{holder && h.shield > s.now && `, miễn chiến ${duration(h.shield - s.now)}`}.</p>
      <p>{npc ? `${num(countTroops(npc))} lính gác, đủ cả ba hệ.` : guards.length ? `${guards.length}/${SITE.maxGuards} đạo quân giữ, ${men[0] === men[1] ? num(men[0]) : `khoảng ${range(men)}`} người.` : "Chưa có đạo quân nào ở lại giữ."}</p>
      <p>{bonus ? <>Bang giữ được: <strong>{bonus.text}</strong>, thu {h.rate}% từ các trại trong vùng.</> : "Bang giữ được thì đi qua đây nhanh hơn 10%. Không ai bị chặn đường."}</p>
      {f && <p class={f.thang ? "good" : "bad"}>{f.thang ? `Dự đoán: thắng, còn khoảng ${Math.round(f.con * 100)}% quân đứng được` : "Dự đoán: đi một mình thì thua. Hãy rủ bang hội quân"}.</p>}
    </>
  );
}

/** Người này ở bang nào, và mời họ nếu mình có quyền. */
function GuildLine({ s, a, id }: { s: HudState; a: HudActions; id: number }) {
  const g = s.game, b = g.guildInfo(g.guildId(id));
  if (b) return <p>Bang {b.name}{g.isMate(id) && <strong class="good">, cùng bang với bạn</strong>}.</p>;
  if (!g.can("duyet") || g.guildId(id) !== null) return null;
  const asked = g.guild.bang!.invites.some((i) => i.id === id);
  return <button type="button" class="ghost" disabled={asked || s.sending} onClick={() => a.invite(id)}>{asked ? "Đã mời vào bang" : "Mời vào bang"}</button>;
}

export function Card({ s, a, place }: { s: HudState; a: HudActions; place: Place }) {
  const g = s.game, link = (id: number) => <button type="button" class="link" onClick={() => a.pick({ type: "region", id })}>{region(id).name}</button>;
  let title: string, kind: string, body: ComponentChildren, go = true, who: number | null = null;
  if (place.type === "region") {
    const r = region(place.id), passes = MAP.passes.filter((p) => p.links.includes(r.id)), sites = MAP.sites.filter((k) => k.region === r.id);
    title = r.name;
    kind = RING[r.ring];
    go = false;
    body = (
      <>
        <p>{passes.length} cửa ải: {passes.map((p) => p.name).join(", ")}.</p>
        <p>{sites.length ? `Danh sơn: ${sites.map((k) => k.name).join(", ")}.` : "Không có danh sơn. Đây là nơi môn phái mới lập tổng đàn."}</p>
        <p>Sơn tặc cấp {Math.min(...CONFIG.camp.levels[r.ring])} đến {Math.max(...CONFIG.camp.levels[r.ring])}.</p>
      </>
    );
  } else if (place.type === "pass") {
    const p = MAP.passes.find((k) => k.id === place.id)!;
    title = p.name;
    kind = p.type === "gate" ? "Cửa ải" : "Cửa ải trên cầu";
    body = <><p>Nối {link(p.links[0])} với {link(p.links[1])}.</p><SiteBody s={s} id={p.id} />{g.guild.bang && g.sites[p.id]?.guild !== g.guild.bang.id && <ScoutButton s={s} a={a} />}</>;
  } else if (place.type === "site") {
    const k = MAP.sites.find((q) => q.id === place.id)!;
    title = k.name;
    kind = "Danh sơn";
    body = <><p>Nằm trong {link(k.region)}.</p><SiteBody s={s} id={k.id} />{g.guild.bang && g.sites[k.id]?.guild !== g.guild.bang.id && <ScoutButton s={s} a={a} />}</>;
  } else if (place.type === "camp") {
    const c = g.camps.get(place.id);
    if (!c || c.tu > s.now) return null;
    title = `Trại cấp ${c.cap}`;
    kind = "Sơn tặc";
    body = <CampBody s={s} id={c.id} />;
  } else if (place.type === "base") {
    const b = g.bases.get(place.id);
    if (!b) return null;
    const mine = b.id === g.me?.id, safe = g.me ? Math.max(g.me.bao, g.me.moi) : 0;
    title = b.name;
    who = b.id;
    kind = `${mine ? "Tổng đàn của bạn" : "Tổng đàn"} cấp ${b.cap}, phái ${SECTS[b.sect].name}`;
    go = !mine;
    body = mine ? (
      <>
        {safe > s.now && <p>Đang được bảo hộ, còn {duration(safe - s.now)}. Tự đi đánh người khác, hay tới danh sơn và cửa ải, thì hết bảo hộ.</p>}
        <button type="button" class="solid" onClick={() => a.openSect("cong_trinh")}>Vào tổng đàn</button>
        {s.hasCode && <button type="button" class="link" onClick={a.openCode}>Xem mã khôi phục</button>}
      </>
    ) : <><p>Ở {where(b.x, b.z)}.</p>{g.night?.phase === "dien" && g.night.books.some((k) => k.id === b.id && k.at === "gia") && <p class="good">Trên giá còn một tàn quyển.</p>}{g.me && <><GuildLine s={s} a={a} id={b.id} />{!g.isMate(b.id) && <ScoutButton s={s} a={a} />}</>}</>;
  } else if (place.type === "army") {
    const q = g.armies.get(place.id);
    if (!q || g.isHome(q, s.now)) return null;
    const slot = g.slotOf(q), mine = q.owner === g.me?.id, led = slot !== null && !mine, tag = g.guildInfo(g.guildId(q.owner));
    who = q.owner;
    title = q.doi ? `Hội quân của ${mine ? "bạn" : q.name}` : mine ? (g.myArmies(s.now).length > 1 ? `Đạo ${q.slot + 1} của bạn` : "Quân của bạn") : `Quân ${q.name}`;
    kind = `${tag && !mine ? `Bang ${tag.name}, phái` : "Phái"} ${SECTS[q.sect].name}, ${TROOPS[q.he].name}`;
    const guarding = q.muc !== null && kindOf(q.muc) === "diem" && g.guardsOf(q.muc - POST_ID).includes(q);
    go = slot === null && !q.thua && !g.isMate(q.owner) && !guarding;
    body = (
      <>
        <p>{armyText(g, q, s.now)}.</p>
        <div class={q.tuong ? "with-portrait" : ""}>{q.tuong && <Portrait id={q.tuong} />}
        {q.quan ? <p>{TIER_NAMES.map((t, i) => q.quan![i] ? `${num(q.quan![i]!)} ${t}` : "").filter(Boolean).join(", ")}{q.tuong && `. Do ${HEROES[q.tuong].name} dẫn đầu`}.</p>
          : <p>Khoảng {range(q.khoang!)} người{q.tuong && `, do ${HEROES[q.tuong].name} dẫn đầu`}.</p>}</div>
        {g.hasBook(q.id) && <p class="good">Đang mang một tàn quyển{mine ? ". Về tới nhà thì ghi điểm" : g.isMate(q.owner) ? "" : ". Hạ được thì sách rơi lại"}.</p>}
        {q.doi && <p>Có phần của {q.doi.map(([id]) => (id === g.me?.id ? "bạn" : g.people.get(id)?.[1] ?? "người khác")).join(", ")}.</p>}
        {led && <p class="note">Quân của bạn đi theo chủ xướng, đánh xong sẽ tự về. Chủ xướng đi nơi khác thì quân của bạn cũng tự về.</p>}
        {led && q.state !== "danh" && q.state !== "ve" && <div class="orders"><button type="button" class="ghost" disabled={s.sending} onClick={() => a.recall(slot)}>Rút phần quân của bạn</button></div>}
        {guarding && slot === null && !g.isMate(q.owner) && <p class="note">Quân đang giữ {siteInfo(q.muc! - POST_ID)!.name}. Muốn đánh thì đánh vào nơi đó.</p>}
        {mine && !q.thua && q.state !== "ve" && <p class="note">Chạm vào bản đồ, trại hoặc quân địch để ra lệnh tiếp.</p>}
        {mine && q.state !== "ve" && <div class="orders"><button type="button" class="solid" disabled={s.sending} onClick={() => a.recall(q.slot)}>Rút quân về tổng đàn</button></div>}
      </>
    );
  } else {
    if (!g.me) return null;
    const book = g.scroll?.sach.place, here = !!book && Math.hypot(book[0] - place.x, book[1] - place.z) < 0.5;
    title = here ? "Bí kíp" : where(place.x, place.z);
    kind = here ? `Ở ${where(place.x, place.z)}. Tới nơi rồi đứng yên thì nhặt được` : `Điểm đến ${Math.round(place.x)}, ${Math.round(place.z)}`;
    const nap = g.me.nap.filter((den) => den > s.now), left = SECTS[g.me.sect].traps - g.traps.filter((b) => b.cuaToi && b.het > s.now).length - nap.length;
    body = SECTS[g.me.sect].traps > 0 && (
      <>
        <button type="button" class="ghost" disabled={s.sending || left <= 0} onClick={a.trap}>{left > 0 ? `Đặt bẫy ở đây (còn ${left})` : nap.length ? `Đang lắp lại bẫy, còn ${duration(Math.min(...nap) - s.now)}` : "Đã đặt hết bẫy"}</button>
        <p class="note under">{left > 0 && nap.length ? `Đang lắp lại ${nap.length} bẫy, còn ${duration(Math.min(...nap) - s.now)}.` : `Đặt xong ${CONFIG.trap.armMs / 1000} giây sau mới có hiệu lực.`}</p>
      </>
    );
  }
  return (
    <section class="card" aria-label={title}>
      <header><h2>{title}</h2><button type="button" class="close" aria-label="Đóng" onClick={() => a.pick(null)}>×</button></header>
      <p class="kind">{kind}</p>
      {who !== null && <Bounty g={g} id={who} now={s.now} />}
      {body}
      {go && <><Orders s={s} a={a} place={place} /><Gather s={s} a={a} place={place} /></>}
    </section>
  );
}

/** Dòng cảnh báo khi có người kéo quân tới đánh mình. */
export function Alarm({ s, a }: { s: HudState; a: HudActions }) {
  const list = s.game.incoming();
  if (!list.length) return null;
  const q = list[0]!, site = q.muc !== null && kindOf(q.muc) === "diem" ? siteInfo(q.muc - POST_ID)!.name : null;
  const theft = !site && q.muc === BASE_ID + s.game.me!.id && s.game.isTarget(s.game.me!.id);
  return <button type="button" class="alarm" onClick={() => a.goTo({ type: "army", id: q.id })}>{list.length > 1 ? `${list.length} đạo quân` : `Quân ${q.name}`} {site ? `${q.state === "danh" ? "đang đánh" : "đang tới đánh"} ${site}` : q.state === "danh" ? "đang đánh bạn" : theft ? "đang kéo tới tổng đàn bạn" : "đang tới đánh bạn"}<small>Bấm để xem, lúc {timeOf(s.now)}</small></button>;
}
