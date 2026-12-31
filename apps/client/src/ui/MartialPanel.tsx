import {
  MARTIAL, MARTIALS, MARTIAL_IDS, MARTIAL_TIERS, MERIDIANS, MERIDIAN_IDS, NATURE_NAMES, SECTS, SLOT_KINDS, acupoints, branchMax, learnError, martialEffect, martialHolder,
  meridianEffect, meridianPoints, nextFreeReset, previewSlots, slotsOf, usedPoints,
  type HeroId, type MartialId, type MartialKind, type MartialNature, type MartialSlots, type MartialState, type MeridianId, type MeridianState, type Mods, type SectId, type SlotIndex,
} from "@giang-ho/core";
import { useState } from "preact/hooks";
import { Bang, De, Mat, Thanh } from "./Bang";
import { Icon } from "./Icon";
import "./panels.css";
import "./martial.css";
import { MOD_NAMES, MOD_ORDER, modsText, plus } from "./martial-text";

export interface PanelHero {
  id: string;
  ten: string;
  phai: SectId | null;
  /** Đang đi cùng quân ở ngoài: xem được, nhưng về tới nhà mới đổi được võ học */
  vang?: boolean;
}

export interface MartialPanelProps {
  /** Hiệp khách đã mời về */
  heroes: readonly PanelHero[];
  vo: MartialState;
  mach: MeridianState;
  capTongDan: number;
  capTangKinh: number;
  /** Giờ máy chủ */
  now: number;
  /** Đang chờ máy chủ trả lời lệnh trước */
  busy: boolean;
  onLearn: (id: MartialId) => void;
  onEquip: (hero: string, o: SlotIndex, id: MartialId) => void;
  onUnequip: (hero: string, o: SlotIndex) => void;
  onAddPoints: (nhanh: MeridianId, so: number) => void;
  onResetPoints: () => void;
  onClose: () => void;
}

const SLOT_NAMES = ["Nội công", "Chiêu một", "Chiêu hai", "Khinh công"] as const;
const SLOTS: readonly SlotIndex[] = [0, 1, 2, 3];
const ICONS: Record<MartialKind, string> = { noi: "vh-noi-cong", chieu: "vh-chieu-thuc", khinh: "vh-khinh-cong" };
const sectName = (s: SectId | null) => (s ? SECTS[s].name : "Tự do");

const Nature = ({ tinh }: { tinh: MartialNature }) => <span class={`tinh ${tinh}`}><i aria-hidden="true">{NATURE_NAMES[tinh][0]}</i>{NATURE_NAMES[tinh]}</span>;

/** Phần cộng. Có bản cũ thì chỉ ghi chỗ thay đổi: cũ rồi tới mới. */
function Plus({ mods, cu }: { mods: Mods; cu?: Mods }) {
  const rows = MOD_ORDER.filter((k) => (cu ? Math.abs(mods[k] - cu[k]) > 1e-9 : mods[k]));
  if (!rows.length) return <p class="nhat">{cu ? "Phần cộng không đổi" : "Chưa có phần cộng nào"}</p>;
  return (
    <ul class="phan-cong">
      {rows.map((k) => {
        const giam = !!cu && mods[k] < cu[k];
        return <li key={k}><span class="nhat">{MOD_NAMES[k]}</span>{cu && <><span>{cu[k] ? plus(cu[k]) : "0%"}</span><i class="mui phai" aria-hidden="true" /></>}<b class={giam ? "thieu" : "tot"}>{plus(mods[k])}</b>{cu && <span class="sr">{giam ? " giảm" : " tăng"}</span>}</li>;
      })}
    </ul>
  );
}

function Effects({ slots, cu }: { slots: MartialSlots; cu?: MartialSlots }) {
  const e = martialEffect(slots);
  return (
    <>
      <Plus mods={e.mods} cu={cu && martialEffect(cu).mods} />
      {e.ghiChu.map((g) => { const nguy = g.startsWith("Tẩu hỏa"); return <p key={g} class={`nho-chu ${nguy ? "thieu" : "nhat"}`} role={nguy ? "alert" : undefined}>{g}</p>; })}
    </>
  );
}

const MODES = [{ id: "hoc", ten: "Võ học", icon: "menu-vo-hoc" }, { id: "mach", ten: "Kinh mạch", icon: "vh-noi-cong" }] as const;

/** Võ học và kinh mạch. Chạm một lần để xem trước, bấm nút mới thật sự làm. */
export function MartialPanel(p: MartialPanelProps) {
  const [mode, setMode] = useState<"hoc" | "mach">("hoc");
  return (
    <Bang ten={mode === "hoc" ? "Võ học" : "Kinh mạch"} lop="vo" the={MODES} dang={mode} onThe={setMode} onClose={p.onClose}>
      {mode === "hoc" ? <Arts {...p} /> : <Meridians {...p} />}
    </Bang>
  );
}

function Arts(p: MartialPanelProps) {
  const { heroes, vo } = p;
  const [heroId, setHero] = useState(heroes[0]?.id);
  const [slot, setSlot] = useState<SlotIndex | null>(null);
  const hero = heroes.find((h) => h.id === heroId) ?? heroes[0];
  if (!hero) return <div class="chua-co"><Icon ten="menu-hiep-khach" co={56} /><p class="to">Chưa có hiệp khách nào</p><p class="nhat">Mời một người ở Tửu Quán rồi quay lại đây.</p></div>;
  if (slot !== null) return <Store key={`${hero.id}${slot}`} {...p} hero={hero} slot={slot} onSlot={setSlot} />;
  const slots = slotsOf(vo, hero.id);
  return (
    <div class="bon">
      <div class="mat-hang" role="group" aria-label="Hiệp khách">
        {heroes.map((h) => <button type="button" key={h.id} aria-pressed={h.id === hero.id} aria-label={`${h.ten}${h.vang ? ", đang đi" : ""}`} onClick={() => setHero(h.id)}><Mat id={h.id as HeroId} mo={h.vang} /></button>)}
      </div>
      <p class="hang giua"><b class="to">{hero.ten}</b>{hero.vang && <span class="nhat">đang đi, về nhà mới đổi được</span>}</p>
      <div class="o4" role="group" aria-label={`Bốn ô của ${hero.ten}`}>
        {SLOTS.map((o) => {
          const id = slots[o], m = id && MARTIALS[id];
          return (
            <button type="button" key={o} class={m ? "" : "o-trong"} onClick={() => setSlot(o)}>
              <De ten={ICONS[SLOT_KINDS[o]!]} co={56} /><small class="nhat">{SLOT_NAMES[o]}</small>
              {m ? <><b>{m.ten}</b><Nature tinh={m.tinh} /></> : <span class="chu-nut">Chọn</span>}
            </button>
          );
        })}
      </div>
      <div class="tong"><Effects slots={slots} /></div>
    </div>
  );
}

/** Kho võ học cho một ô: danh sách bên trái, xem trước và nút bên phải. */
function Store({ hero, slot: o, onSlot, heroes, vo, capTangKinh, busy, onLearn, onEquip, onUnequip }: MartialPanelProps & { hero: PanelHero; slot: SlotIndex; onSlot: (o: SlotIndex | null) => void }) {
  const slots = slotsOf(vo, hero.id), rank = (id: MartialId) => (slots[o] === id ? 0 : vo.hoc.includes(id) ? (martialHolder(vo, id) ? 2 : 1) : vo.manh[id] ? 3 : 4);
  const [list] = useState(() => MARTIAL_IDS.filter((id) => MARTIALS[id].loai === SLOT_KINDS[o]).sort((a, b) => rank(a) - rank(b)));
  const [item, setItem] = useState<MartialId>(slots[o] ?? list[0]!);
  const name = (id: string) => heroes.find((h) => h.id === id)?.ten ?? "Người khác", away = (id: string) => !!heroes.find((h) => h.id === id)?.vang;
  const m = MARTIALS[item], bac = MARTIAL_TIERS[m.bac], hoc = vo.hoc.includes(item), giu = martialHolder(vo, item), so = vo.manh[item] ?? 0, loi = learnError(vo, item, capTangKinh);
  const sau = previewSlots(slots, o, item), xau = martialEffect(sau).tauHoa, other = giu && giu !== hero.id ? giu : null;
  /** Món đang ở ô khác của chính người này thì hai ô đổi chỗ cho nhau */
  const at = (id: MartialId) => SLOT_NAMES[slots.indexOf(id)]!.toLocaleLowerCase("vi"), swap = giu === hero.id && slots[o] !== item;
  return (
    <div class="kho">
      <div class="bac-hang">
        <button type="button" class="chu-nut" aria-label={`Quay lại ${hero.ten}`} onClick={() => onSlot(null)}><i class="mui trai" aria-hidden="true" />{hero.ten}</button>
        {SLOTS.map((k) => <button type="button" key={k} class="co" aria-pressed={k === o} onClick={() => onSlot(k)}>{SLOT_NAMES[k]}</button>)}
      </div>
      <ul class="cuon">
        {list.map((id) => {
          const k = MARTIALS[id], co = vo.hoc.includes(id), ai = martialHolder(vo, id), nguy = !slots.includes(id) && martialEffect(previewSlots(slots, o, id)).tauHoa;
          return (
            <li key={id}>
              <button type="button" class={`dong-tin${item === id ? " chon" : ""}${co ? "" : " chua"}`} aria-pressed={item === id} onClick={() => setItem(id)}>
                <Icon ten={ICONS[k.loai]} co={28} />
                <span><b>{k.ten}</b><small>{co ? (ai === hero.id ? (slots[o] === id ? "đang lắp" : `đang ở ${at(id)}`) : ai ? `${name(ai)} đang dùng` : "đã học") : `${vo.manh[id] ?? 0}/${MARTIAL_TIERS[k.bac].manh} mảnh`}{nguy && ", tẩu hỏa"}</small></span>
                <Nature tinh={k.tinh} />
              </button>
            </li>
          );
        })}
      </ul>
      <div class="xem cuon" aria-live="polite">
        <h3 class="vua-chu">{m.ten}</h3>
        <p class="nhat">{sectName(m.phai)}, {bac.ten.toLocaleLowerCase("vi")}</p>
        {!hoc && (
          <>
            <div class="tien-do manh"><Thanh value={so} max={bac.manh} nhan="Số mảnh đã có" /><span>{so}/{bac.manh} mảnh</span></div>
            <p class="nhat nho-chu">{m.bac === 3 ? "Chỉ có trong bí kíp của mùa, dùng tới hết mùa." : `Rơi từ trại cấp ${m.bac === 1 ? MARTIAL.campLevel : MARTIAL.campLevelHigh} trở lên, danh sơn, Kỳ Nhân.`}</p>
          </>
        )}
        {swap && <p class="nhat">Đang ở {at(item)}{slots[o] ? ", hai ô đổi chỗ" : ""}</p>}
        {other ? <p>{name(other)} đang dùng. Mỗi món một người.</p> : slots[o] === item ? <Plus mods={martialEffect(slots).mods} /> : <Effects slots={sau} cu={slots} />}
        {!hoc ? <button type="button" class="nut" disabled={busy || loi !== null} onClick={() => onLearn(item)}>{loi === "thieu_manh" ? `Còn thiếu ${bac.manh - so} mảnh` : loi === "tang_kinh_thap" ? `Cần Tàng Kinh Các ${bac.tangKinh}` : "Học"}</button>
          : other ? <button type="button" class="nut kim" disabled={busy || away(other)} onClick={() => onUnequip(other, vo.o[other]!.indexOf(item) as SlotIndex)}>{away(other) ? `Đợi ${name(other)} về nhà` : `Tháo khỏi ${name(other)}`}</button>
          : slots[o] === item ? <button type="button" class="nut kim" disabled={busy || hero.vang} onClick={() => onUnequip(hero.id, o)}>{hero.vang ? `Đợi ${hero.ten} về nhà` : "Tháo ra"}</button>
          : <button type="button" class={`nut${xau ? " son" : ""}`} disabled={busy || hero.vang} onClick={() => onEquip(hero.id, o, item)}>{hero.vang ? `Đợi ${hero.ten} về nhà` : xau ? "Vẫn lắp" : swap ? "Chuyển sang đây" : slots[o] ? "Thay vào" : "Lắp"}</button>}
      </div>
    </div>
  );
}

/** Tâm năm huyệt trên hình, tính bằng phần trăm khung. Lên xuống so le như đường kinh mạch thật. */
const AT = [[10, 30], [30, 62], [50, 30], [70, 62], [90, 30]] as const;
const LINES = AT.slice(1).map(([x, y], i) => `M ${AT[i]![0]} ${AT[i]![1]} C ${AT[i]![0] + 10} ${AT[i]![1]}, ${x - 10} ${y}, ${x} ${y}`);

function Meridians({ mach, capTongDan, capTangKinh, now, busy, onAddPoints, onResetPoints }: MartialPanelProps) {
  const [n, setBranch] = useState<MeridianId>(MERIDIAN_IDS[0]!);
  const [pick, setPick] = useState<number | null>(null);
  const [sure, setSure] = useState(false);
  const tong = meridianPoints(capTongDan, capTangKinh), con = Math.max(0, tong - usedPoints(mach)), { mods, perks } = meridianEffect(mach);
  const cho = nextFreeReset(mach) - now, gio = Math.ceil(cho / 3_600_000), hs = acupoints(n, mach[n]);
  // Chưa chọn thì chỉ vào huyệt đang dồn dở
  const next = hs.findIndex((h) => h.diem < h.huyet.toiDa), i = pick ?? (next < 0 ? hs.length - 1 : next), h = hs[i]!, thieu = h.huyet.toiDa - h.diem, lot = Math.min(con, thieu);
  return (
    <div class="mach">
      <div class="bac-hang" role="group" aria-label="Nhánh kinh mạch">
        {MERIDIAN_IDS.map((k) => <button type="button" key={k} class="co" aria-pressed={k === n} onClick={() => { setBranch(k); setPick(null); setSure(false); }}>{MERIDIANS[k].ten} <small>{mach[k]}/{branchMax(k)}</small></button>)}
      </div>
      <div class={`mot ${n}`} role="group" aria-label={`Nhánh ${MERIDIANS[n].ten}`}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{LINES.map((d, k) => <path key={k} d={d} class={hs[k + 1]!.mo ? "thong" : ""} />)}</svg>
        {hs.map((x, k) => (
          <button type="button" key={k} class={`huyet${x.mo ? "" : " khoa"}${x.diem === x.huyet.toiDa ? " day" : ""}`} style={{ left: `${AT[k]![0]}%`, top: `${AT[k]![1]}%` }} aria-pressed={i === k}
            aria-label={`${x.huyet.ten}, ${x.diem} trên ${x.huyet.toiDa} điểm${x.mo ? "" : ", chưa mở"}`} onClick={() => { setPick(k); setSure(false); }}>
            <b>{x.diem}/{x.huyet.toiDa}</b><span>{x.huyet.ten}</span>
          </button>
        ))}
      </div>
      <div class="don" aria-live="polite">
        <div>
          <h3 class="vua-chu">{h.huyet.ten}</h3>
          <p>Mỗi điểm {modsText(h.huyet.mods).toLocaleLowerCase("vi")}</p>
          {h.huyet.perks?.chuaThuong && <p class="nho-chu nhat">Y Quán chữa nhanh hơn {plus(h.huyet.perks.chuaThuong).slice(1)}</p>}
          {h.huyet.perks?.giamBay && <p class="nho-chu nhat">Trúng bẫy chỉ mất {plus(1 - h.huyet.perks.giamBay).slice(1)} số quân thường mất</p>}
        </div>
        {!h.mo ? <p class="nhat">Dồn đầy {hs[i - 1]!.huyet.ten} trước</p> : !thieu ? <p class="tot">Đã đầy</p> : !lot ? <p class="nhat">Nâng Tổng Đàn hoặc Tàng Kinh Các để thêm điểm</p> : (
          <div class="hang giua">
            <button type="button" class="nut" disabled={busy} onClick={() => onAddPoints(n, 1)}>Dồn 1 điểm</button>
            {lot > 1 && <button type="button" class="nut kim" disabled={busy} onClick={() => onAddPoints(n, lot)}>Dồn {lot} điểm</button>}
          </div>
        )}
      </div>
      <div class="tong">
        <Plus mods={mods} />
        {(perks.chuaThuong > 0 || perks.giamBay > 0) && <p class="nho-chu nhat">{[perks.chuaThuong > 0 && `Chữa nhanh hơn ${plus(perks.chuaThuong).slice(1)}`, perks.giamBay > 0 && `Trúng bẫy chỉ mất ${plus(1 - perks.giamBay).slice(1)}`].filter(Boolean).join(". ")}</p>}
      </div>
      <div class="chan">
        <p class="diem"><b class="so-to">{con}</b> điểm chưa dùng</p>
        {usedPoints(mach) > 0 && (cho > 0
          ? <span class="nhat">Tẩy điểm sau {gio >= 24 ? `${Math.floor(gio / 24)} ngày ${gio % 24} giờ` : `${gio} giờ`}</span>
          : <div class="hang">{!sure && <small class="nhat">7 ngày một lần</small>}<button type="button" class={`chu-nut${sure ? " son" : ""}`} disabled={busy} onClick={() => { if (sure) { onResetPoints(); setPick(null); } setSure(!sure); }}>{sure ? "Chạm lần nữa để tẩy hết" : "Tẩy điểm"}</button></div>)}
      </div>
    </div>
  );
}
