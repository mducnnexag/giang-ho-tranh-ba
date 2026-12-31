import {
  BUILDINGS, BUILDING_IDS, CONFIG, ECONOMY, HEROES, HERO_IDS, HERO_MAX_LEVEL, MARTIAL, PRODUCER, RESOURCE_IDS, SECTS, TIERS, TIER_NAMES, TROOPS, TROOP_IDS,
  affordableIn, armyCapacity, armySlots, checkRecruit, checkTrain, checkHeal, checkUpgrade, countTroops, expToNext, healPlan, heroPrice, heroSeats, infirmaryBeds, isBigQuest, isQuestDone, isTierOpen,
  nextQuestDay, outputAt, passivesAt, plannedLevel, questCredits, questGoal, questProgress, questReward, resourcesAt, spellAt, startsNow, storage, trainBatch, trainCost, trainTime, upgradeCost, upgradeNeeds, upgradeTime,
  woundedCount,
  type BuildingId, type Economy, type HeroId, type Tier, type TroopId,
} from "@giang-ho/core";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Bang, De, HE, Keo, Mat, Res, ResRow, SectMark, Thanh, type The } from "./Bang";
import { Icon } from "./Icon";
import { ECONOMY_ERRORS, RESOURCE_NAMES, economyAt, effectAt, modsText, num, percent, questTalk, questTitle, span, spellText, useClock } from "./economy-text";
import { sum } from "./text";
import { clock } from "./time";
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
  /** Vừa mở bảng thì chọn sẵn nhà này */
  look?: BuildingId | null;
  /** Đang gửi một lệnh: khóa mọi nút ra lệnh */
  sending: boolean;
  a: SectActions;
  /** Nhờ cả bang giúp xây. Chưa vào bang thì để trống */
  help?: { asked: readonly BuildingId[]; ask: (ct: BuildingId) => void };
}

interface TabProps {
  e: Economy;
  now: number;
  sending: boolean;
  a: SectActions;
  help?: SectPanelProps["help"];
  /** Mở thẻ Công trình và chọn nhà này */
  toBuild: (ct: BuildingId) => void;
}

/** Đếm ngược: dưới một giờ thì chạy từng giây, lâu hơn thì nói bằng chữ. */
const left = (ms: number) => (ms < 3_600_000 ? clock(ms) : span(ms));

/** Việc đang chạy: vệt nước lam, thanh tiến độ và đếm ngược. */
const Job = ({ name, t0, t1, now }: { name: string; t0: number; t1: number; now: number }) => (
  <div class="viec"><Thanh value={Math.max(0, now - t0)} max={t1 - t0} nhan={name} /><time>{left(t1 - now)}</time></div>
);

// ---------------------------------------------------------------- Công trình

/** Nên nâng gì trước: theo việc Kỳ Nhân, không thì thứ Tổng Đàn đang cần. */
function advice(e: Economy): BuildingId {
  const q = e.viec.dang;
  return q.loai === "khoi_cong" && !isQuestDone(e) ? q.ct : (upgradeNeeds(e, "tong_dan")[0]?.ct ?? "tong_dan");
}

interface Step { nut?: string; nhan?: string; lam?: () => void; kim?: boolean; ly?: ComponentChildren; cho?: number }

/** Bước tiếp theo của một công trình: nút gì, và nếu chưa làm được thì vì sao. */
function step({ e, now, a, toBuild }: TabProps, ct: BuildingId): Step {
  const cap = plannedLevel(e, ct) + 1, bad = checkUpgrade(e, ct, now), nhan = `Nâng lên cấp ${cap}: ${BUILDINGS[ct].name}`;
  if (bad === "cap_toi_da") return { ly: <span class="nhat">Cấp cao nhất</span> };
  if (bad === "thieu_dieu_kien") {
    const need = upgradeNeeds(e, ct)[0]!, name = BUILDINGS[need.ct].name;
    return { nut: "Đi nâng", nhan: `Cần ${name} cấp ${need.cap}, đi nâng`, lam: () => toBuild(need.ct), kim: true, ly: <>Cần {name} {need.cap}</> };
  }
  if (bad === "hang_cho_day") return { nut: "Nâng", nhan, ly: "Thợ bận" };
  if (bad === "thieu_tai_nguyen") {
    const cost = upgradeCost(ct, cap), have = resourcesAt(e, now), wait = affordableIn(e, cost, now), id = RESOURCE_IDS.find((r) => (wait === null ? cost[r] > storage(e)[r] : cost[r] > have[r]))!;
    if (wait === null) return { nut: "Nâng kho", nhan: `Kho ${RESOURCE_NAMES[id]} quá nhỏ, nâng ${BUILDINGS[PRODUCER[id]].name}`, lam: () => toBuild(PRODUCER[id]), kim: true, ly: <><Icon ten={`res-${id}`} co={20} />Kho {RESOURCE_NAMES[id]} nhỏ</> };
    return { nut: "Nâng", nhan, ly: <><Icon ten={`res-${id}`} co={20} />Thiếu {RESOURCE_NAMES[id]}</>, cho: wait };
  }
  return { nut: startsNow(e, ct) ? "Nâng" : "Xếp chờ", nhan: startsNow(e, ct) ? nhan : `Xếp chờ, ${nhan[0]!.toLowerCase()}${nhan.slice(1)}`, lam: () => a.upgrade(ct) };
}

const StepButton = ({ s, sending, goi }: { s: Step; sending: boolean; goi?: boolean }) =>
  s.nut ? <button type="button" class={`nut${s.kim ? " kim" : ""}${goi && s.lam ? " goi" : ""}`} aria-label={s.nhan} disabled={!s.lam || sending} onClick={s.lam}>{s.nut}</button> : null;

/** Đang chờ thợ tới cấp nào. Lệnh hủy luôn bỏ việc cấp cao nhất của nhà đó. */
const queued = (e: Economy, ct: BuildingId) => e.cho.find((j) => j.ct === ct && j.cap === plannedLevel(e, ct));

const HelpButton = ({ p, ct }: { p: TabProps; ct: BuildingId }) => {
  if (!p.help) return null;
  const asked = p.help.asked.includes(ct);
  return <button type="button" class="nut kim" disabled={asked || p.sending} aria-label={asked ? undefined : `Nhờ giúp xây ${BUILDINGS[ct].name}`} onClick={() => p.help!.ask(ct)}>{asked ? "Đang nhờ" : "Nhờ giúp"}</button>;
};

/** Lên cấp thì được thêm gì, chỉ bằng số. */
function Gain({ e, ct, cap }: { e: Economy; ct: BuildingId; cap: number }) {
  const at = (n: number): Economy => ({ ...e, cap: { ...e.cap, [ct]: n } }), now = e.cap[ct];
  const res = RESOURCE_IDS.find((id) => PRODUCER[id] === ct);
  const [f, unit]: [(n: number) => string, string] = res ? [(n) => num(outputAt(n)), "mỗi giờ"]
    : ct === "tong_dan" ? [(n) => num(armyCapacity(at(n))), "quân mỗi đạo"]
    : ct === "luyen_vo" ? [(n) => num(trainBatch(at(n))), "người mỗi đợt"]
    : ct === "y_quan" ? [(n) => num(infirmaryBeds(at(n))), "chỗ nằm"]
    : ct === "tang_kinh" ? [(n) => `+${percent(ECONOMY.hero.studyPerLevel * (n - 1))}`, "kinh nghiệm"]
    : [(n) => String(heroSeats(at(n))), "chỗ hiệp khách"];
  const [x, y] = [f(now), f(cap)];
  return <p class="loi">{res && <Icon ten={`res-${res}`} co={20} />}<b>{x}</b>{x !== y && <><i class="mui phai" /><b class="tot">{y}</b></>}<span class="nhat">{unit}</span></p>;
}

function MainBuild(p: TabProps & { ct: BuildingId }) {
  const { e, now, sending, a, ct } = p, s = step(p, ct), job = e.xay.find((j) => j.ct === ct), wait = queued(e, ct), cap = plannedLevel(e, ct) + 1, more = cap <= ECONOMY.build.maxLevel;
  const [read, setRead] = useState(false), q = e.viec.dang, wanted = q.loai === "khoi_cong" && q.ct === ct && !isQuestDone(e);
  return (
    <div class={`chinh${job ? " dang" : ""}`}>
      <button type="button" class="hinh-lon" aria-expanded={read} aria-label={`${BUILDINGS[ct].name} dùng làm gì`} onClick={() => setRead(!read)}>
        <De ten={`ct-${ct}`} co={112} /><span class="to hang"><span class="cap">{e.cap[ct]}</span>{BUILDINGS[ct].name}<i class={`mui${read ? " len" : ""}`} /></span>
      </button>
      {read ? <p class="doc">{BUILDINGS[ct].use} Hiện có {effectAt(e, ct, e.cap[ct])}.{more && ` Cấp ${cap}: ${effectAt(e, ct, cap)}.`}</p> : (
        <>
          {job && <div class="chay rong"><Job name={`${BUILDINGS[ct].name} lên cấp ${job.cap}`} t0={job.t0} t1={job.t1} now={now} /></div>}
          {wait && <p class="hang giua">Chờ thợ, cấp {wait.cap}<button type="button" class="chu-nut" disabled={sending} aria-label={`Hủy việc chờ ${BUILDINGS[ct].name}`} onClick={() => a.cancel(ct)}>Hủy</button></p>}
          {more && !job && !wait && <Gain e={e} ct={ct} cap={cap} />}
          {more && <ResRow gia={upgradeCost(ct, cap)} co={resourcesAt(e, now)} />}
          {s.cho !== undefined ? <p class="thieu">Đủ sau {span(s.cho)}</p> : more && s.lam && !s.kim ? <p class="nhat">{span(upgradeTime(ct, cap, e.tocXay))}</p> : s.ly && <p class="hang giua thieu">{s.ly}</p>}
        </>
      )}
      <div class="hang giua">{job && <HelpButton p={p} ct={ct} />}<StepButton s={s} sending={sending} goi={wanted} /></div>
    </div>
  );
}

/** Một nhà ở lưới bên phải. Chạm hình hay tên thì đưa nhà đó ra giữa. */
function SmallBuild(p: TabProps & { ct: BuildingId; onPick: () => void }) {
  const { e, now, sending, a, ct } = p, s = step(p, ct), job = e.xay.find((j) => j.ct === ct), wait = !job && queued(e, ct);
  return (
    <li class={job ? "chay" : ""} data-ct={ct}>
      <button type="button" class="hinh-nho" aria-label={`Xem ${BUILDINGS[ct].name}, cấp ${e.cap[ct]}`} onClick={p.onPick}><De ten={`ct-${ct}`} co={56} /></button>
      <div>
        <button type="button" class="ten-nha" tabIndex={-1} aria-hidden="true" onClick={p.onPick}><span class="cap">{e.cap[ct]}</span>{BUILDINGS[ct].name}</button>
        {job ? <Job name={`${BUILDINGS[ct].name} lên cấp ${job.cap}`} t0={job.t0} t1={job.t1} now={now} /> : wait ? <p class="nhat">Chờ thợ, cấp {wait.cap}</p> : s.ly && <p class={`hang${s.nut ? " thieu" : ""}`}>{s.ly}</p>}
        {job ? <HelpButton p={p} ct={ct} /> : wait ? <button type="button" class="nut kim" disabled={sending} aria-label={`Hủy việc chờ ${BUILDINGS[ct].name}`} onClick={() => a.cancel(ct)}>Hủy</button> : <StepButton s={s} sending={sending} />}
      </div>
    </li>
  );
}

const CREW = ["Hai thợ đều bận", "Một thợ đang rảnh", "Hai thợ đang rảnh"];

function BuildTab(p: TabProps & { look: { ct: BuildingId } | null }) {
  const { e } = p, list = useRef<HTMLUListElement>(null), [end, setEnd] = useState(false);
  /** Nhà đầu là nhà đang chọn. Chọn nhà khác thì hai nhà đổi chỗ, các nhà còn lại đứng yên */
  const [order, setOrder] = useState<BuildingId[]>(() => {
    const first = p.look?.ct ?? advice(e), busy = (ct: BuildingId) => Number(plannedLevel(e, ct) > e.cap[ct]);
    return [first, ...BUILDING_IDS.filter((ct) => ct !== first).sort((x, y) => busy(y) - busy(x))];
  });
  const pick = (ct: BuildingId) => setOrder((o) => o.map((x) => (x === ct ? o[0]! : x === o[0] ? ct : x)));
  useEffect(() => { if (p.look) pick(p.look.ct); }, [p.look]);
  const idle = ECONOMY.build.builders - e.xay.length, q = { ...p, toBuild: pick };
  const turn = () => list.current!.scrollTo({ top: end ? 0 : list.current!.scrollHeight, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return (
    <div class="xay">
      <MainBuild key={order[0]} {...q} ct={order[0]!} />
      <ul class="nha-khac cuon" ref={list} onScroll={(ev) => { const l = ev.currentTarget; setEnd(l.scrollTop + l.clientHeight > l.scrollHeight - 20); }}>
        {order.slice(1).map((ct) => <SmallBuild key={ct} {...q} ct={ct} onPick={() => pick(ct)} />)}
      </ul>
      <p class="chan"><button type="button" class="chu-nut" onClick={turn}>{end ? "Lên trên" : "Nhà khác"}<i class={`mui${end ? " len" : ""}`} /></button><span class="hang">{[0, 1].map((i) => <i key={i} class={`bua${i < 2 - idle ? " ban" : ""}`} />)}{CREW[idle]}</span></p>
    </div>
  );
}

// ---------------------------------------------------------------- Luyện quân

function TrainTab({ e, now, sending, a }: TabProps) {
  const [he, setHe] = useState<TroopId>(SECTS[e.phai].troop), [tier, setBac] = useState<Tier>(0), [n, setN] = useState<number | null>(null);
  const bac = isTierOpen(e, tier) ? tier : 0, have = resourcesAt(e, now), one = trainCost(bac, 1), batch = trainBatch(e);
  const most = Math.min(batch, ...RESOURCE_IDS.map((id) => Math.floor(have[id] / one[id])));
  // Chưa chọn thì lấy vừa đủ việc Kỳ Nhân, hoặc 50 người
  const q = e.viec.dang, start = q.loai === "luyen" ? Math.max(1, q.can - e.viec.tienDo) : 50;
  const count = Math.max(1, Math.min(most, n ?? start)), cost = trainCost(bac, count), bad = checkTrain(e, he, bac, count, now), wait = affordableIn(e, cost, now), run = e.luyen;
  return (
    <div class="luyen">
      <div class="ba-mon" role="group" aria-label="Hệ quân">
        {TROOP_IDS.map((id) => (
          <button type="button" key={id} aria-pressed={he === id} onClick={() => setHe(id)}>
            <De ten={HE[id]} co={56} /><span class="co">{TROOPS[id].name}</span>
            <span class="hang nho-chu"><b>{num(sum(e.quan[id]))}</b><span class="nhat">người, khắc</span><Icon ten={HE[TROOPS[id].beats]} co={20} chu={TROOPS[TROOPS[id].beats].name} /></span>
          </button>
        ))}
      </div>
      <div class="bac-hang" role="group" aria-label="Bậc">
        {([0, 1, 2] as Tier[]).map((b) => {
          const open = isTierOpen(e, b);
          return <button type="button" key={b} class="co" aria-pressed={bac === b} disabled={!open} onClick={() => setBac(b)}>{TIER_NAMES[b]}<small>{open ? `${num(e.quan[he][b])} người` : `cần Võ Trường ${TIERS[b].unlock}`}</small></button>;
        })}
      </div>
      {run ? (
        <div class="chay dang-luyen">
          <De ten={HE[run.he]} co={56} /><div><p><b>{num(run.soLuong)} {TROOPS[run.he].name}</b> <span class="nhat">{TIER_NAMES[run.bac]}</span></p><Job name="Đang luyện" t0={run.t0} t1={run.t1} now={now} /></div>
        </div>
      ) : (
        <>
          <div class="so-hang"><output class="so-to">{num(count)}</output><Keo nhan="Số đệ tử" value={count} min={Math.min(1, most)} max={most} onChange={setN} /><span class="nhat">/ {num(batch)}</span></div>
          <div class="chot">
            <ResRow gia={cost} co={have} />
            <span class={bad ? "thieu" : "nhat"}>{!bad ? `${span(trainTime(e, bac, count))}${bac ? `, mạnh hơn ${bac * 100 * CONFIG.combat.tierBonus}%` : ""}` : bad === "thieu_tai_nguyen" && wait ? `Đủ sau ${span(wait)}` : ECONOMY_ERRORS[bad]}</span>
            <button type="button" class={`nut${q.loai === "luyen" && !isQuestDone(e) && !bad ? " goi" : ""}`} aria-label={`Luyện ${num(count)} đệ tử`} disabled={sending || !!bad} onClick={() => a.train(he, bac, count)}>Luyện {num(count)}</button>
          </div>
        </>
      )}
      <p class="nhat nho-chu canh-giua">{armySlots(e)} đạo quân, mỗi đạo {num(armyCapacity(e))} người</p>
    </div>
  );
}

// ---------------------------------------------------------------- Y Quán

function HealTab({ e, now, sending, a }: TabProps) {
  const [n, setN] = useState<number | null>(null);
  const waiting = countTroops(e.thuong), beds = infirmaryBeds(e), used = woundedCount(e), have = resourcesAt(e, now), run = e.chua;
  const count = Math.max(1, Math.min(waiting, n ?? waiting)), plan = healPlan(e, count), bad = checkHeal(e, count, now), wait = affordableIn(e, plan.gia, now);
  return (
    <div class="hai-cot">
      <div class="cot-hinh">
        <De ten="ct-y_quan" co={112} /><p class="to hang"><span class="cap">{e.cap.y_quan}</span>Y Quán</p>
        <div class="rong"><Thanh value={used} max={beds} nhan="Chỗ nằm" /></div><p><b>{num(used)}</b> <span class="nhat">trên {num(beds)} chỗ nằm</span></p>
      </div>
      <div class="cot-viec">
        {run && <div class="chay"><p class="canh-giua">Đang chữa <b>{num(countTroops(run.quan))}</b> người</p><Job name="Đang chữa" t0={run.t0} t1={run.t1} now={now} /></div>}
        {waiting > 0 ? (
          <>
            <ul class="thuong">{TROOP_IDS.filter((h) => sum(e.thuong[h])).map((h) => (
              <li key={h} class="hang"><Icon ten={HE[h]} co={28} chu={TROOPS[h].name} /><b class="so-to">{num(sum(e.thuong[h]))}</b><small class="nhat">{([0, 1, 2] as Tier[]).filter((b) => e.thuong[h][b]).map((b) => `${TIER_NAMES[b]} ${num(e.thuong[h][b])}`).join(", ")}</small></li>
            ))}</ul>
            {!run && <>
              <div class="so-hang"><output class="so-to">{num(count)}</output><Keo nhan="Số người chữa" value={count} min={1} max={waiting} onChange={setN} /><span class="nhat">/ {num(waiting)}</span></div>
              <ResRow gia={plan.gia} co={have} />
              <p class={`canh-giua ${bad ? "thieu" : "nhat"}`}>{!bad ? span(plan.ms) : bad === "thieu_tai_nguyen" && wait ? `Đủ sau ${span(wait)}` : ECONOMY_ERRORS[bad]}</p>
              <button type="button" class="nut giua" aria-label={`Chữa ${num(count)} người`} disabled={sending || !!bad} onClick={() => a.heal(count)}>Chữa {num(count)}</button>
            </>}
          </>
        ) : !run && <><p class="to canh-giua">Không ai bị thương</p><p class="nhat canh-giua">Trọng thương về nằm ở đây. Hết chỗ thì tự khỏi, không ai mất.</p></>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Hiệp khách

function Hero({ e, sending, a, id, toBuild }: TabProps & { id: HeroId }) {
  const h = HEROES[id], own = e.hiepKhach.find((x) => x.id === id), at = own ?? { id, cap: HERO_MAX_LEVEL }, bad = checkRecruit(e, id), price = heroPrice(e) ?? 0, [open, setOpen] = useState<number | null>(null);
  const traits: [string, string, string][] = [[h.skill.name, h.skill.about, spellText(spellAt(at))], ...passivesAt(at).map((m, i): [string, string, string] => [h.passives[i]!.name, h.passives[i]!.about, modsText(m)])];
  return (
    <div class="hiep">
      <div>
        <p class="to hang">{h.sect && <SectMark sect={h.sect} />}{h.name}</p>
        <p class="nhat">{h.sect ? SECTS[h.sect].name : "Khách tự do"}. {h.style}</p>
        {own ? <><div class="hang"><span class="cap">{own.cap}</span>{own.cap < HERO_MAX_LEVEL ? <><span class="rong"><Thanh value={own.kinhNghiem} max={expToNext(own.cap)} nhan="Kinh nghiệm" /></span><small class="nhat">{num(own.kinhNghiem)}/{num(expToNext(own.cap))}</small></> : "Cấp cao nhất"}</div>
          <button type="button" class="nut kim" aria-label="Lắp võ học cho hiệp khách" onClick={a.martial}>Lắp võ học</button></>
        : <><p class={`hang${bad === "thieu_danh_vong" ? " thieu" : ""}`}><Res id="danhVong" n={price} thieu={bad === "thieu_danh_vong" ? price - e.danhVong : 0} /></p>
          {bad === "tuu_quan_day" ? <button type="button" class="nut kim" aria-label="Tửu Quán hết chỗ, nâng thêm" onClick={() => toBuild("tuu_quan")}>Nâng Tửu Quán</button>
            : <button type="button" class="nut" aria-label={`Mời ${h.name} về môn phái`} disabled={sending || !!bad} onClick={() => a.recruit(id)}>Mời</button>}</>}
      </div>
      <ul class="tai">
        {traits.map(([name, about, gain], i) => (
          <li key={name}><button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}><b>{name}</b>{i === 0 && <small class="nhat"> tuyệt kỹ</small>}<span>{open === i ? about : gain[0]!.toUpperCase() + gain.slice(1)}</span></button></li>
        ))}
        {!own && <li class="nhat nho-chu">Số ở cấp {HERO_MAX_LEVEL}. Cấp 1 bằng 40%.</li>}
      </ul>
    </div>
  );
}

function HeroTab(p: TabProps) {
  const { e } = p, own = e.hiepKhach.map((h) => h.id), rest = HERO_IDS.filter((id) => !own.includes(id)).sort((x, y) => Number(HEROES[y].sect === e.phai) - Number(HEROES[x].sect === e.phai));
  const all = [...own, ...rest], [pick, setPick] = useState<HeroId>(() => rest.find((id) => !checkRecruit(e, id)) ?? all[0]!);
  return (
    <div class="khach">
      <div class="mat-hang" role="group" aria-label="Hiệp khách">
        {all.map((id) => <button type="button" key={id} aria-pressed={id === pick} aria-label={`${HEROES[id].name}${own.includes(id) ? "" : ", chưa mời"}`} onClick={() => setPick(id)}><Mat id={id} cap={e.hiepKhach.find((h) => h.id === id)?.cap} mo={!own.includes(id)} /></button>)}
      </div>
      <Hero key={pick} {...p} id={pick} />
      <p class="chan"><span class="nhat">{own.length}/{heroSeats(e)} chỗ ở Tửu Quán</span><span class="hang nhat">Đang có <Res id="danhVong" n={e.danhVong} /></span></p>
    </div>
  );
}

// ---------------------------------------------------------------- Kỳ Nhân

/** Nút nhắc việc của màn chính cũ. Bỏ khi màn chính mới đã gộp. */
export function QuestPill({ economy, now, onOpen }: { economy: Economy; now: number; onOpen: () => void }) {
  const e = economyAt(economy, useClock(now));
  return <button type="button" class="pill" onClick={onOpen}>{questTitle(e.viec.dang)}</button>;
}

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

function QuestTab({ e, now, sending, a, toBuild }: TabProps) {
  const q = e.viec.dang, r = questReward(e), every = ECONOMY.quest.bigEvery, credits = questCredits(e, now), done = e.viec.xong % every, room = storage(e), have = resourcesAt(e, now), ready = isQuestDone(e);
  const spill = ready && RESOURCE_IDS.some((id) => have[id] + r[id] > room[id]), place = questPlace(e), next = span(nextQuestDay(now) - now);
  const go = () => { if ("map" in place) a.toMap(place.map); else if (place.look) toBuild(place.look); else a.open(place.tab); };
  return (
    <div class="hai-cot">
      <div class="cot-hinh">
        <De ten="sk-ky-nhan" co={112} />
        <ol class="cham-hang" aria-label={`Đã xong ${done} trên ${every} việc`}>{Array.from({ length: every }, (_, i) => <li key={i} class={i < done ? "on" : i === every - 1 ? "lon" : ""} />)}</ol>
        <p class="nhat">{every - done === 1 ? "Việc này có thưởng lớn" : `Còn ${every - done} việc tới thưởng lớn`}</p>
        <p class="nhat nho-chu">{credits} lượt, thêm {ECONOMY.quest.perDay} sau {next}</p>
      </div>
      <div class="cot-viec">
        <h3 class="to canh-giua">{questTitle(q)}</h3>
        <p class="nhat canh-giua">{questTalk(e)}</p>
        <div class="so-hang"><span class="rong"><Thanh value={questProgress(e)} max={questGoal(q)} nhan="Tiến độ" kim={ready} /></span>{ready ? <i class="dau-dung" role="img" aria-label="Đã xong" /> : <b>{num(questProgress(e))}/{num(questGoal(q))}</b>}</div>
        <ResRow gia={{ ...r }} dau="+" />
        {isBigQuest(e) && <p class="hang giua"><Icon ten="menu-vo-hoc" co={20} />{MARTIAL.fragments.ky_nhan} mảnh võ học</p>}
        {spill && <p class="thieu canh-giua">Kho sắp đầy, phần dư sẽ mất</p>}
        <div class="hang giua">
          {ready ? <button type="button" class="nut goi" disabled={sending || credits <= 0} onClick={a.claim}>{credits <= 0 ? `Hết lượt, đợi ${next}` : "Nhận thưởng"}</button>
            : <button type="button" class="nut" onClick={go}>{"map" in place ? "Ra bản đồ" : "Chỉ chỗ"}</button>}
          {!ready && credits > 0 && <button type="button" class="chu-nut" disabled={sending} aria-label="Đổi việc khác, mất 1 lượt" onClick={a.swap}>Đổi việc, mất 1 lượt</button>}
        </div>
      </div>
    </div>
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

const TABS: [SectTab, string, string][] = [["cong_trinh", "Công trình", "ct-tong_dan"], ["luyen_quan", "Luyện quân", "ct-luyen_vo"], ["y_quan", "Y Quán", "ct-y_quan"], ["hiep_khach", "Hiệp khách", "menu-hiep-khach"], ["ky_nhan", "Kỳ Nhân", "sk-ky-nhan"]];
const PAGES = { cong_trinh: BuildTab, luyen_quan: TrainTab, y_quan: HealTab, hiep_khach: HeroTab, ky_nhan: QuestTab } as const;

export function SectPanel({ economy, now: drawn, tab, look: first, sending, a, help }: SectPanelProps) {
  const now = useClock(drawn), e = economyAt(economy, now);
  /** Nhà cần chọn khi vào thẻ Công trình. Mỗi lần là một vật mới, nên bấm lại vẫn chọn */
  const [look, setLook] = useState<{ ct: BuildingId } | null>(first ? { ct: first } : null);
  useEffect(() => { if (first) setLook({ ct: first }); }, [first]);
  const Page = PAGES[tab], the: The<SectTab | "vo_hoc">[] = [...TABS.map(([id, ten, icon]) => ({ id, ten, icon, bao: tab !== id && hot(e, now, id) })), { id: "vo_hoc", ten: "Võ học", icon: "menu-vo-hoc" }];
  return (
    <Bang ten="Tổng đàn" lop="sect-panel" onClose={a.close} the={the} dang={tab} onThe={(t) => { if (t === "vo_hoc") return a.martial(); setLook(null); a.open(t); }}>
      <Page e={e} now={now} sending={sending} a={a} help={help} look={look} toBuild={(ct) => { setLook({ ct }); a.open("cong_trinh"); }} />
    </Bang>
  );
}
