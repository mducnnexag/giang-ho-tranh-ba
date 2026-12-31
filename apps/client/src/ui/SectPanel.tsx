import {
  BUILDINGS, BUILDING_IDS, CONFIG, ECONOMY, HEROES, HERO_IDS, HERO_MAX_LEVEL, MARTIAL, PRODUCER, RESOURCE_IDS, SECTS, TIERS, TIER_NAMES, TROOPS, TROOP_IDS,
  affordableIn, armyCapacity, armySlots, checkRecruit, checkTrain, checkHeal, checkUpgrade, countTroops, expToNext, healPlan, heroPrice, heroSeats, infirmaryBeds, isBigQuest, isQuestDone, isTierOpen,
  nextQuestDay, passivesAt, plannedLevel, questCredits, questGoal, questProgress, questReward, resourcesAt, spellAt, startsNow, storage, trainBatch, trainCost, trainTime, upgradeCost, upgradeNeeds, upgradeTime,
  woundedCount,
  type BuildingId, type Economy, type HeroId, type Resources, type Tier, type TroopId, type Troops,
} from "@giang-ho/core";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { SectMark } from "./Join";
import { Portrait } from "./Portrait";
import { ResIcon } from "./ResourceBar";
import { ECONOMY_ERRORS, RESOURCE_NAMES, economyAt, effectAt, modsText, num, questTalk, questTitle, span, spellText, useClock } from "./economy-text";
import "./panels.css";

export type SectTab = "cong_trinh" | "luyen_quan" | "y_quan" | "hiep_khach" | "ky_nhan";
/** Việc Kỳ Nhân giao mà phải làm ngoài bản đồ */
export type MapQuest = "hanh_quan" | "dep_trai" | "do_tham";

export interface SectActions {
  open: (tab: SectTab) => void;
  close: () => void;
  upgrade: (ct: BuildingId) => void;
  /** Hủy việc đang chờ, trả tài nguyên về kho tới sức chứa */
  cancel: (ct: BuildingId) => void;
  train: (he: TroopId, bac: Tier, soLuong: number) => void;
  heal: (soLuong: number) => void;
  recruit: (id: HeroId) => void;
  claim: () => void;
  swap: () => void;
  /** Đóng bảng và chỉ chỗ làm việc ngoài bản đồ, ví dụ bay tới trại sơn tặc gần nhất */
  toMap: (viec: MapQuest) => void;
  /** Mở bảng Võ học và Kinh mạch */
  martial: () => void;
}

export interface SectPanelProps {
  economy: Economy;
  /** Giờ máy chủ lúc vẽ. Đếm ngược tự chạy tiếp từ giờ này */
  now: number;
  tab: SectTab;
  /** Vừa mở bảng thì cuộn tới nhà này */
  look?: BuildingId | null;
  /** Đang gửi một lệnh: khóa mọi nút ra lệnh */
  sending: boolean;
  a: SectActions;
}

interface TabProps {
  e: Economy;
  now: number;
  sending: boolean;
  a: SectActions;
  /** Mở thẻ Công trình và cuộn tới nhà này */
  toBuild: (ct: BuildingId) => void;
}

const TABS: [SectTab, string][] = [["cong_trinh", "Công trình"], ["luyen_quan", "Luyện quân"], ["y_quan", "Y Quán"], ["hiep_khach", "Hiệp khách"], ["ky_nhan", "Kỳ Nhân"]];

// ---------------------------------------------------------------- Mảnh dùng chung

const Bar = ({ value, max, label }: { value: number; max: number; label: string }) => (
  <div class="bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}><i style={{ width: `${max ? Math.min(100, (100 * value) / max) : 0}%` }} /></div>
);

/** Việc đang chạy: tên, đếm ngược và thanh tiến độ. */
const Job = ({ name, t0, t1, now }: { name: string; t0: number; t1: number; now: number }) => (
  <div class="job">
    <p><strong>{name}</strong><span>còn {span(t1 - now)}</span></p>
    <Bar value={Math.max(0, now - t0)} max={t1 - t0} label={name} />
  </div>
);

/** Giá. Thứ nào thiếu thì tô đỏ và ghi rõ thiếu bao nhiêu. */
function Cost({ cost, have }: { cost: Resources; have: Resources }) {
  return (
    <ul class="cost">
      {RESOURCE_IDS.filter((id) => cost[id] > 0).map((id) => {
        const lack = Math.ceil(cost[id] - have[id]);
        return <li key={id} class={lack > 0 ? "lack" : undefined}><ResIcon id={id} /><span class="sr">{RESOURCE_NAMES[id]}</span>{num(cost[id])}{lack > 0 && <small>thiếu {num(lack)}</small>}</li>;
      })}
    </ul>
  );
}

const troopLines = (q: Troops) => TROOP_IDS.flatMap((he) => ([2, 1, 0] as Tier[]).filter((b) => q[he][b] > 0).map((b) => ({ he, b, n: q[he][b] })));
const TroopList = ({ q }: { q: Troops }) => (
  <ul class="troops">{troopLines(q).map(({ he, b, n }) => <li key={he + b}><strong>{num(n)}</strong> {TROOPS[he].name} <span>{TIER_NAMES[b]}</span></li>)}</ul>
);

/** Kéo để chọn số lượng. */
const Amount = ({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (n: number) => void }) => (
  <div class="amount">
    <label>{label}<output>{num(value)}</output>
      <input type="range" min={Math.min(1, max)} max={Math.max(1, max)} step={1} value={value} disabled={max < 2} onInput={(ev) => onChange(Number(ev.currentTarget.value))} />
    </label>
    <button type="button" class="ghost" disabled={max < 1 || value === max} onClick={() => onChange(max)}>Tối đa</button>
  </div>
);

// ---------------------------------------------------------------- Kỳ Nhân

/** Việc này làm ở thẻ nào, hay ở ngoài bản đồ. */
export function questPlace(e: Economy): { tab: SectTab; look?: BuildingId } | { map: MapQuest } {
  const q = e.viec.dang;
  switch (q.loai) {
    case "khoi_cong": case "xay": return { tab: "cong_trinh", look: advice(e) };
    case "luyen": return { tab: "luyen_quan" };
    case "chieu_mo": return { tab: "hiep_khach" };
    default: return { map: q.loai };
  }
}

function QuestButton({ e, now, sending, a, toBuild }: TabProps) {
  if (isQuestDone(e)) {
    const wait = questCredits(e, now) <= 0;
    return <button type="button" class="solid" disabled={sending || wait} onClick={a.claim}>{wait ? `Hết lượt, nhận sau ${span(nextQuestDay(now) - now)}` : "Nhận thưởng"}</button>;
  }
  const place = questPlace(e);
  const go = () => { if ("map" in place) a.toMap(place.map); else if (place.look) toBuild(place.look); else a.open(place.tab); };
  return <button type="button" class="ghost" onClick={go}>{"map" in place ? "Ra bản đồ" : "Chỉ chỗ"}</button>;
}

const questCount = (e: Economy) => { const goal = questGoal(e.viec.dang); return goal > 1 ? ` (${num(questProgress(e))}/${num(goal)})` : ""; };

/** Dải nhắc việc ở đầu mỗi thẻ, để lúc nào cũng thấy bước tiếp theo. */
const QuestStrip = (p: TabProps) => (
  <div class={`strip${isQuestDone(p.e) ? " done" : ""}`}>
    <p><small>{isQuestDone(p.e) ? "Xong việc Kỳ Nhân giao" : "Việc Kỳ Nhân giao"}</small>{questTitle(p.e.viec.dang)}{questCount(p.e)}</p>
    <QuestButton {...p} />
  </div>
);

/** Nút nhắc việc cho màn hình bản đồ. */
export function QuestPill({ economy, now, onOpen }: { economy: Economy; now: number; onOpen: () => void }) {
  const e = economyAt(economy, useClock(now)), done = isQuestDone(e);
  return <button type="button" class={`pill quest-pill${done ? " done" : ""}`} onClick={onOpen}>{questTitle(e.viec.dang)}<small>{done ? "Xong rồi, chạm để nhận thưởng" : `Việc Kỳ Nhân giao${questCount(e)}`}</small></button>;
}

function QuestTab(p: TabProps) {
  const { e, now, sending, a } = p, q = e.viec.dang, r = questReward(e), every = ECONOMY.quest.bigEvery;
  const credits = questCredits(e, now), done = e.viec.xong % every, room = storage(e), have = resourcesAt(e, now);
  const spill = RESOURCE_IDS.some((id) => have[id] + r[id] > room[id]);
  return (
    <>
      <blockquote>{questTalk(e)}</blockquote>
      <div class="box quest">
        <h3>{questTitle(q)}</h3>
        <Bar value={questProgress(e)} max={questGoal(q)} label="Tiến độ" />
        <p class="note">{isQuestDone(e) ? "Đã xong." : questGoal(q) > 1 ? `Đã làm ${num(questProgress(e))} trên ${num(questGoal(q))}.` : "Chưa xong."}</p>
        <p class="gain">{isBigQuest(e) ? "Thưởng lớn" : "Thưởng"}:
          {RESOURCE_IDS.map((id) => <span key={id}><ResIcon id={id} /><span class="sr">{RESOURCE_NAMES[id]}</span>{num(r[id])}</span>)}
          <span><ResIcon id="danhVong" /><span class="sr">Danh Vọng</span>{num(r.danhVong)}</span>
          {isBigQuest(e) && <span>{MARTIAL.fragments.ky_nhan} mảnh võ học</span>}
        </p>
        {spill && isQuestDone(e) && <p class="bad">Kho sắp đầy. Hãy tiêu bớt rồi nhận, phần dư sẽ mất.</p>}
        <QuestButton {...p} />
      </div>
      <div class="box">
        <ol class="dots" aria-label={`Đã xong ${done} trên ${every} việc`}>{Array.from({ length: every }, (_, i) => <li key={i} class={i < done ? "on" : undefined} />)}</ol>
        <p>{every - done === 1 ? "Việc này có thưởng lớn." : `Còn ${every - done} việc nữa là có thưởng lớn.`}</p>
        <p class="note">Còn {credits} lượt việc. Thêm {ECONOMY.quest.perDay} lượt sau {span(nextQuestDay(now) - now)}, để dành được tới {ECONOMY.quest.maxStored} lượt.</p>
      </div>
      {!isQuestDone(e) && credits > 0 && <button type="button" class="link tall" disabled={sending} onClick={a.swap}>Đổi việc khác, mất 1 lượt</button>}
    </>
  );
}

// ---------------------------------------------------------------- Công trình

/** Nhà sản xuất thì con số đã nói hết, không cần câu giải thích */
const producers = Object.values(PRODUCER);

/** Nên nâng gì trước: theo việc Kỳ Nhân, không thì thứ Tổng Đàn đang cần. */
function advice(e: Economy): BuildingId {
  const q = e.viec.dang;
  return q.loai === "khoi_cong" && !isQuestDone(e) ? q.ct : (upgradeNeeds(e, "tong_dan")[0]?.ct ?? "tong_dan");
}

function BuildButton({ e, now, sending, a, ct, show }: TabProps & { ct: BuildingId; show: (ct: BuildingId) => void }) {
  const cap = plannedLevel(e, ct) + 1, bad = checkUpgrade(e, ct, now), cost = upgradeCost(ct, Math.min(cap, ECONOMY.build.maxLevel));
  if (bad === "cap_toi_da") return <p class="note end">Đã đạt cấp cao nhất.</p>;
  if (bad === "thieu_dieu_kien") {
    const need = upgradeNeeds(e, ct)[0]!;
    return <button type="button" class="ghost" onClick={() => show(need.ct)}>Cần {BUILDINGS[need.ct].name} cấp {need.cap}</button>;
  }
  if (bad === "hang_cho_day") return <button type="button" class="solid" disabled>Thợ bận, hàng chờ đã đầy</button>;
  if (bad === "thieu_tai_nguyen") {
    const wait = affordableIn(e, cost, now);
    if (wait !== null) return <button type="button" class="solid" disabled>Đủ tài nguyên sau {span(wait)}</button>;
    const small = RESOURCE_IDS.find((id) => cost[id] > storage(e)[id])!;
    return <button type="button" class="ghost" onClick={() => show(PRODUCER[small])}>Kho {RESOURCE_NAMES[small]} quá nhỏ, nâng {BUILDINGS[PRODUCER[small]].name}</button>;
  }
  return (
    <button type="button" class="solid" disabled={sending} onClick={() => a.upgrade(ct)}>
      {startsNow(e, ct) ? `Nâng lên cấp ${cap}` : `Xếp chờ lên cấp ${cap}`}<small>{span(upgradeTime(ct, cap, e.tocXay))}</small>
    </button>
  );
}

function BuildTab(p: TabProps & { look: { ct: BuildingId } | null }) {
  const { e, now, sending, a } = p, have = resourcesAt(e, now), best = advice(e), list = useRef<HTMLUListElement>(null);
  const [lit, setLit] = useState<BuildingId | null>(null);
  const show = (ct: BuildingId) => {
    setLit(ct);
    list.current?.querySelector(`[data-ct="${ct}"]`)?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  // Việc nên làm đã đổi thì thôi đánh dấu chỗ cũ
  useEffect(() => setLit(null), [best]);
  useEffect(() => { if (p.look) show(p.look.ct); }, [p.look]);
  const idle = ECONOMY.build.builders - e.xay.length;
  return (
    <>
      {idle === 2 && !e.cho.length ? <p class="note crew">Hai thợ đang rảnh. Hãy chọn công trình để nâng.</p> : <div class="box">
        {e.xay.map((j) => <Job key={j.ct} name={`${BUILDINGS[j.ct].name} lên cấp ${j.cap}`} t0={j.t0} t1={j.t1} now={now} />)}
        {idle > 0 && <p class="note">Một thợ đang rảnh.</p>}
        {e.cho.map((j) => (
          <div key={j.ct + j.cap} class="wait">
            <p><small>{idle ? "Đợi công trình khác xong" : "Đợi thợ rảnh"}</small>{BUILDINGS[j.ct].name} lên cấp {j.cap}</p>
            {/* Lệnh hủy luôn bỏ việc cấp cao nhất của công trình đó */}
            {j.cap === plannedLevel(e, j.ct) && <button type="button" class="ghost" disabled={sending} onClick={() => a.cancel(j.ct)}>Hủy</button>}
          </div>
        ))}
      </div>}
      <ul class="builds" ref={list}>
        {BUILDING_IDS.map((ct) => {
          const cap = plannedLevel(e, ct) + 1, more = cap <= ECONOMY.build.maxLevel, busy = cap - 1 > e.cap[ct];
          return (
            <li key={ct} data-ct={ct} class={`box${ct === lit || (!lit && ct === best) ? " lit" : ""}`}>
              <h3>{BUILDINGS[ct].name}<span>cấp {e.cap[ct]}{busy && `, đang lên ${cap - 1}`}</span></h3>
              {!producers.includes(ct) && <p class="use">{BUILDINGS[ct].use}</p>}
              <p class="effect">Hiện có: {effectAt(e, ct, e.cap[ct])}.{more && <><br />Cấp {cap}: {effectAt(e, ct, cap)}.</>}</p>
              {more && <Cost cost={upgradeCost(ct, cap)} have={have} />}
              <BuildButton {...p} ct={ct} show={show} />
            </li>
          );
        })}
      </ul>
    </>
  );
}

// ---------------------------------------------------------------- Luyện quân

function TrainTab({ e, now, sending, a }: TabProps) {
  const [he, setHe] = useState<TroopId>(SECTS[e.phai].troop);
  const [tier, setBac] = useState<Tier>(0);
  const [n, setN] = useState<number | null>(null);
  const bac = isTierOpen(e, tier) ? tier : 0, have = resourcesAt(e, now), one = trainCost(bac, 1);
  const most = Math.min(trainBatch(e), ...RESOURCE_IDS.map((id) => Math.floor(have[id] / one[id])));
  // Chưa chọn thì lấy vừa đủ việc Kỳ Nhân, hoặc 50 người
  const q = e.viec.dang, start = q.loai === "luyen" ? Math.max(1, q.can - e.viec.tienDo) : 50;
  const count = Math.max(1, Math.min(most, n ?? start)), cost = trainCost(bac, count), bad = checkTrain(e, he, bac, count, now), wait = affordableIn(e, cost, now);
  const home = countTroops(e.quan);
  return (
    <>
      <div class="box">
        <h3>Quân ở nhà<span>{num(home)} người</span></h3>
        {home ? <TroopList q={e.quan} /> : <p class="note">Tổng đàn đang trống. Hãy luyện thêm đệ tử hoặc gọi quân về.</p>}
        <p class="note">Bạn có {armySlots(e)} đạo quân, mỗi đạo chở được {num(armyCapacity(e))} người.</p>
      </div>
      {e.luyen ? (
        <div class="box">
          <Job name={`Luyện ${num(e.luyen.soLuong)} ${TROOPS[e.luyen.he].name}, ${TIER_NAMES[e.luyen.bac]}`} t0={e.luyen.t0} t1={e.luyen.t1} now={now} />
          <p class="note">Luyện xong đợt này mới luyện tiếp được.</p>
        </div>
      ) : (
        <div class="box form">
          <fieldset>
            <legend>Hệ</legend>
            {TROOP_IDS.map((id) => (
              <label key={id} class="choice"><input type="radio" name="he" checked={he === id} onChange={() => setHe(id)} /><strong>{TROOPS[id].name}</strong><span>Khắc {TROOPS[TROOPS[id].beats].name}</span></label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Bậc</legend>
            {([0, 1, 2] as Tier[]).map((b) => {
              const open = isTierOpen(e, b);
              return <label key={b} class={`choice${open ? "" : " shut"}`}><input type="radio" name="bac" checked={bac === b} disabled={!open} onChange={() => setBac(b)} /><strong>{TIER_NAMES[b]}</strong><span>{open ? (b ? `Công, thủ, máu +${b * 100 * CONFIG.combat.tierBonus}%` : "Rẻ và nhanh") : `Cần Luyện Võ Trường cấp ${TIERS[b].unlock}`}</span></label>;
            })}
          </fieldset>
          <Amount label="Số đệ tử" value={count} max={most} onChange={setN} />
          <Cost cost={cost} have={have} />
          <button type="button" class="solid" disabled={sending || !!bad} onClick={() => a.train(he, bac, count)}>
            {!bad ? `Luyện ${num(count)} đệ tử` : bad === "thieu_tai_nguyen" && wait ? `Đủ tài nguyên sau ${span(wait)}` : ECONOMY_ERRORS[bad]}<small>{span(trainTime(e, bac, count))}</small>
          </button>
          <p class="note">Mỗi đợt nhiều nhất {num(trainBatch(e))} người. Nâng Luyện Võ Trường để luyện đông hơn và nhanh hơn.</p>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Y Quán

function HealTab({ e, now, sending, a }: TabProps) {
  const [n, setN] = useState<number | null>(null);
  const waiting = countTroops(e.thuong), beds = infirmaryBeds(e), used = woundedCount(e), have = resourcesAt(e, now);
  const count = Math.max(1, Math.min(waiting, n ?? waiting)), plan = healPlan(e, count), bad = checkHeal(e, count, now), wait = affordableIn(e, plan.gia, now);
  return (
    <>
      <div class="box">
        <h3>Chỗ nằm<span>{num(used)} trên {num(beds)}</span></h3>
        <Bar value={used} max={beds} label="Chỗ nằm" />
        {waiting > 0 && <TroopList q={e.thuong} />}
        <p class="note">Hết chỗ nằm thì người bị thương tự hồi phục và về nhà ngay, không ai mất.</p>
      </div>
      {e.chua && <div class="box"><Job name={`Đang chữa ${num(countTroops(e.chua.quan))} người`} t0={e.chua.t0} t1={e.chua.t1} now={now} /></div>}
      {!waiting && !e.chua && <p class="empty">Không có ai bị thương. Quân đánh trận về, ai trọng thương sẽ nằm ở đây chờ chữa.</p>}
      {waiting > 0 && !e.chua && (
        <div class="box form">
          <Amount label="Số người chữa" value={count} max={waiting} onChange={setN} />
          <Cost cost={plan.gia} have={have} />
          <button type="button" class="solid" disabled={sending || !!bad} onClick={() => a.heal(count)}>
            {!bad ? `Chữa ${num(count)} người` : bad === "thieu_tai_nguyen" && wait ? `Đủ tài nguyên sau ${span(wait)}` : ECONOMY_ERRORS[bad]}<small>{span(plan.ms)}</small>
          </button>
          <p class="note">Chữa rẻ và nhanh hơn luyện mới. Bậc cao được chữa trước.</p>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Hiệp khách

function HeroCard({ e, sending, a, id, toBuild }: TabProps & { id: HeroId }) {
  const h = HEROES[id], own = e.hiepKhach.find((x) => x.id === id), at = own ?? { id, cap: HERO_MAX_LEVEL }, bad = checkRecruit(e, id), price = heroPrice(e) ?? 0;
  const traits: [string, string, string][] = [[h.skill.name, h.skill.about, spellText(spellAt(at))], ...passivesAt(at).map((m, i): [string, string, string] => [h.passives[i]!.name, h.passives[i]!.about, modsText(m)])];
  return (
    <li class="box hero">
      <div class="with-portrait"><Portrait id={id} /><div>
      <h3>{h.sect ? <SectMark sect={h.sect} /> : <span class="mark free" aria-hidden="true">K</span>}{h.name}<span>{own ? `cấp ${own.cap}` : h.sect ? SECTS[h.sect].name : "Khách tự do"}</span></h3>
      <p class="use">{h.style}</p>
      </div></div>
      {own && own.cap < HERO_MAX_LEVEL && <><Bar value={own.kinhNghiem} max={expToNext(own.cap)} label="Kinh nghiệm" /><p class="note">Còn {num(expToNext(own.cap) - own.kinhNghiem)} kinh nghiệm nữa lên cấp {own.cap + 1}. Dẫn quân dẹp trại để lên cấp.</p></>}
      <dl>{traits.map(([name, about, gain], i) => <div key={name}><dt>{name}<small>{i ? "bị động" : "tuyệt kỹ"}</small></dt><dd>{about} <b>{gain[0]!.toUpperCase() + gain.slice(1)}.</b></dd></div>)}</dl>
      {!own && (bad === "tuu_quan_day"
        ? <button type="button" class="ghost" onClick={() => toBuild("tuu_quan")}>Tửu Quán hết chỗ, nâng thêm</button>
        : <button type="button" class="solid" disabled={sending || !!bad} onClick={() => a.recruit(id)}>{bad ? `Thiếu ${num(price - e.danhVong)} Danh Vọng` : "Mời về môn phái"}<small>Giá {num(price)} Danh Vọng</small></button>)}
    </li>
  );
}

function HeroTab(p: TabProps) {
  const { e } = p, own = e.hiepKhach.map((h) => h.id), rest = HERO_IDS.filter((id) => !own.includes(id)).sort((x, y) => Number(HEROES[y].sect === e.phai) - Number(HEROES[x].sect === e.phai));
  return (
    <>
      <div class="box">
        <h3>Hiệp khách<span>{own.length} trên {heroSeats(e)} chỗ</span></h3>
        <p class="note">Bạn có {num(e.danhVong)} Danh Vọng, kiếm thêm bằng việc Kỳ Nhân và dẹp trại. Người mời sau đắt hơn người mời trước.</p>
        {own.length > 0 && <button type="button" class="ghost" onClick={p.a.martial}>Lắp võ học cho hiệp khách</button>}
      </div>
      {own.length > 0 && <ul class="heroes">{own.map((id) => <HeroCard key={id} {...p} id={id} />)}</ul>}
      {rest.length > 0 && <><p class="note">Chưa mời. Sức mạnh ghi ở cấp 30, cấp 1 có 40% chừng đó.</p><ul class="heroes">{rest.map((id) => <HeroCard key={id} {...p} id={id} />)}</ul></>}
    </>
  );
}

// ---------------------------------------------------------------- Cả bảng

/** Thẻ nào đang có việc làm được ngay. */
function hot(e: Economy, now: number, tab: SectTab): boolean {
  switch (tab) {
    case "cong_trinh": return e.xay.length < ECONOMY.build.builders && BUILDING_IDS.some((ct) => startsNow(e, ct) && !checkUpgrade(e, ct, now));
    case "luyen_quan": return false;
    case "y_quan": return !e.chua && countTroops(e.thuong) > 0;
    case "hiep_khach": return HERO_IDS.some((id) => !checkRecruit(e, id));
    case "ky_nhan": return isQuestDone(e) && questCredits(e, now) > 0;
  }
}

export function SectPanel({ economy, now: drawn, tab, look: first, sending, a }: SectPanelProps) {
  const now = useClock(drawn), e = economyAt(economy, now);
  /** Nhà cần cuộn tới khi vào thẻ Công trình. Mỗi lần là một vật mới, nên bấm lại vẫn cuộn */
  const [look, setLook] = useState<{ ct: BuildingId } | null>(first ? { ct: first } : null);
  const p: TabProps = { e, now, sending, a, toBuild: (ct) => { setLook({ ct }); a.open("cong_trinh"); } };
  const content = (): ComponentChildren => {
    switch (tab) {
      case "cong_trinh": return <BuildTab {...p} look={look} />;
      case "luyen_quan": return <TrainTab {...p} />;
      case "y_quan": return <HealTab {...p} />;
      case "hiep_khach": return <HeroTab {...p} />;
      case "ky_nhan": return <QuestTab {...p} />;
    }
  };
  return (
    <section class="sect-panel" aria-label="Tổng đàn">
      <nav aria-label="Các thẻ">
        {TABS.map(([id, name]) => <button type="button" key={id} aria-current={tab === id ? "page" : undefined} onClick={() => { setLook(null); a.open(id); }}>{name}{hot(e, now, id) && <i class="hot"><span class="sr">, có việc làm được</span></i>}</button>)}
        <button type="button" onClick={a.martial}>Võ học</button>
        <button type="button" class="close" aria-label="Đóng" onClick={a.close}>×</button>
      </nav>
      {/* key theo thẻ: đổi thẻ thì cuộn lại từ đầu */}
      <div class="panel-body" key={tab}>
        {tab !== "ky_nhan" && <QuestStrip {...p} />}
        {content()}
      </div>
    </section>
  );
}
