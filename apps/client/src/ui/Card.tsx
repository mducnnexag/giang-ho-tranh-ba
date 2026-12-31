import { CONFIG, HEROES, MAP, MARTIAL, NO_MODS, SECTS, TIER_NAMES, TROOPS, TROOP_IDS, banditReward, campTroops, countTroops, forecast, inWarHours, nextWarStart, scrollExposed, troopsOf, type Part, type Tiers, type TroopId } from "@giang-ho/core";
import type { ComponentChildren } from "preact";
import type { Game } from "../game/game";
import type { Place } from "../scene/labels";
import type { Choice, HudActions, HudState } from "./Hud";
import { armyText, counterText, duration, num, range, region, sum, timeOf, where } from "./text";

const RING = { outer: "Vùng ngoài", inner: "Vùng trong", center: "Trung tâm" } as const;

/** Vì sao chưa đánh được thứ này. null = đánh được */
function barred(g: Game, p: Place, now: number): string | null {
  const at = p.type === "ground" ? p : p.type === "camp" ? g.camps.get(p.id) : p.type === "site" ? MAP.sites.find((k) => k.id === p.id) : undefined;
  if (at && g.closed(at.x, at.z)) return "Vùng này đang đóng cửa ải. Xem lịch mở ở bảng Mùa giải.";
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
  return b ? <p class="bounty">{b.toi ? `Bạn đang bị truy nã. Ai hạ được bạn thì nhận ${num(b.thuong)} Danh Vọng, còn ${duration(b.den - now)}.` : `Đang bị truy nã. Hạ được thì nhận ${num(b.thuong)} Danh Vọng.`}</p> : null;
}

/** Quân của một lựa chọn, dạng để đánh thử. */
function partOf(g: Game, c: Choice): { part: Part; he: TroopId } | null {
  const e = g.me?.eco, a = c.army;
  if (!e || !g.me) return null;
  const he = a?.he ?? c.muster!.he, quan: Tiers = a?.quan ?? c.muster!.quan, ids = a ? ([a.tuong, a.dong ?? null] as const) : c.muster!.tuong;
  return { part: { sect: g.me.sect, quan: troopsOf(he, quan), ...g.power(ids) }, he };
}

function verb(p: Place, out: boolean): string {
  switch (p.type) {
    case "camp": return "Dẹp trại này";
    case "army": return "Chặn đánh";
    case "base": return "Công tổng đàn";
    default: return out ? "Đổi hướng tới đây" : "Điều quân tới đây";
  }
}

/** Các nút ra lệnh cho nơi đang chọn: đội nào đi, mất bao lâu. */
function Orders({ s, a, place }: { s: HudState; a: HudActions; place: Place }) {
  const g = s.game;
  if (!g.me) return null;
  const why = barred(g, place, s.now);
  if (why) return <p class="note">{why}</p>;
  if (!s.choices.length) return <p class="bad">{s.nobody ?? "Quân đang ở đó rồi, hoặc không có đường tới."}</p>;
  const many = g.myArmies(s.now).length + (s.choices.some((c) => !c.army) ? 1 : 0) > 1;
  return (
    <div class="orders">
      {s.choices.map((c, i) => {
        const men = c.army ? sum(c.army.quan!) : sum(c.muster!.quan);
        return (
          <button type="button" key={c.slot} class={i ? "ghost" : "solid"} disabled={s.sending} onClick={() => a.send(c)}>
            {i ? (c.army ? `Đạo ${c.slot + 1} tới` : "Cử đạo mới") : verb(place, !!c.army)}
            <small>{many ? `${c.army ? `Đạo ${c.slot + 1}` : "Đạo mới"}, ` : ""}{num(men)} người, mất {duration(c.plan.ms)}</small>
          </button>
        );
      })}
      {s.choices.some((c) => !c.army) && <button type="button" class="link" onClick={a.openMuster}>Chọn quân kỹ hơn</button>}
    </div>
  );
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
    body = <p>Nối {link(p.links[0])} với {link(p.links[1])}.</p>;
  } else if (place.type === "site") {
    const k = MAP.sites.find((q) => q.id === place.id)!;
    title = k.name;
    kind = "Danh sơn";
    body = <p>Nằm trong {link(k.region)}.</p>;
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
        {safe > s.now && <p>Đang được bảo hộ, còn {duration(safe - s.now)}. Tự đi đánh người khác thì hết bảo hộ.</p>}
        <button type="button" class="solid" onClick={() => a.openSect("cong_trinh")}>Vào tổng đàn</button>
        {s.hasCode && <button type="button" class="link" onClick={a.openCode}>Xem mã khôi phục</button>}
      </>
    ) : <><p>Ở {where(b.x, b.z)}.</p>{g.me && <ScoutButton s={s} a={a} />}</>;
  } else if (place.type === "army") {
    const q = g.armies.get(place.id);
    if (!q || g.isHome(q, s.now)) return null;
    const mine = q.owner === g.me?.id;
    who = q.owner;
    title = mine ? (g.myArmies(s.now).length > 1 ? `Đạo ${q.slot + 1} của bạn` : "Quân của bạn") : `Quân ${q.name}`;
    kind = `Phái ${SECTS[q.sect].name}, ${TROOPS[q.he].name}`;
    go = !mine && !q.thua;
    body = (
      <>
        <p>{armyText(g, q, s.now)}.</p>
        {q.quan ? <p>{TIER_NAMES.map((t, i) => q.quan![i] ? `${num(q.quan![i]!)} ${t}` : "").filter(Boolean).join(", ")}{q.tuong && `. Do ${HEROES[q.tuong].name} dẫn đầu`}.</p>
          : <p>Khoảng {range(q.khoang!)} người{q.tuong && `, do ${HEROES[q.tuong].name} dẫn đầu`}.</p>}
        {mine && !q.thua && q.state !== "ve" && <p class="note">Chạm vào bản đồ, trại hoặc quân địch để ra lệnh tiếp.</p>}
        {mine && q.state !== "ve" && <button type="button" class="solid" disabled={s.sending} onClick={() => a.recall(q.slot)}>Rút quân về tổng đàn</button>}
      </>
    );
  } else {
    if (!g.me) return null;
    const book = g.scroll?.sach.place, here = !!book && Math.hypot(book[0] - place.x, book[1] - place.z) < 0.5;
    title = here ? "Bí kíp" : where(place.x, place.z);
    kind = here ? `Ở ${where(place.x, place.z)}. Tới nơi rồi đứng yên thì nhặt được` : `Điểm đến ${Math.round(place.x)}, ${Math.round(place.z)}`;
    const left = SECTS[g.me.sect].traps - g.traps.filter((b) => b.cuaToi && b.het > s.now).length;
    body = SECTS[g.me.sect].traps > 0 && <button type="button" class="ghost" disabled={s.sending || left <= 0} onClick={a.trap}>{left > 0 ? `Đặt bẫy ở đây (còn ${left})` : "Đã đặt hết bẫy"}</button>;
  }
  return (
    <section class="card" aria-label={title}>
      <header><h2>{title}</h2><button type="button" class="close" aria-label="Đóng" onClick={() => a.pick(null)}>×</button></header>
      <p class="kind">{kind}</p>
      {who !== null && <Bounty g={g} id={who} now={s.now} />}
      {body}
      {go && <Orders s={s} a={a} place={place} />}
    </section>
  );
}

/** Dòng cảnh báo khi có người kéo quân tới đánh mình. */
export function Alarm({ s, a }: { s: HudState; a: HudActions }) {
  const list = s.game.incoming();
  if (!list.length) return null;
  const q = list[0]!;
  return <button type="button" class="alarm" onClick={() => a.goTo({ type: "army", id: q.id })}>{list.length > 1 ? `${list.length} đạo quân` : `Quân ${q.name}`} {q.state === "danh" ? "đang đánh bạn" : "đang tới đánh bạn"}<small>Bấm để xem, lúc {timeOf(s.now)}</small></button>;
}
