import {
  KIND_NAMES, MARTIAL, MARTIALS, MARTIAL_IDS, MARTIAL_TIERS, MERIDIANS, MERIDIAN_IDS, NATURE_NAMES, SECTS, SLOT_KINDS, acupoints, branchMax, learnError, martialEffect, martialHolder,
  meridianEffect, meridianPoints, nextFreeReset, previewSlots, slotsOf, usedPoints,
  type MartialId, type MartialKind, type MartialNature, type MartialSlots, type MartialState, type MeridianId, type MeridianState, type Mods, type SectId, type SlotIndex,
} from "@giang-ho/core";
import { useState } from "preact/hooks";
import { SectMark } from "./Join";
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
const KINDS: readonly MartialKind[] = ["noi", "chieu", "khinh"];
const sectName = (s: SectId | null) => (s ? SECTS[s].name : "Tự do");

export const Nature = ({ tinh }: { tinh: MartialNature }) => <span class={`tinh ${tinh}`}>{NATURE_NAMES[tinh]}</span>;

/** Bảng phần cộng, có phần cộng cũ thì ghi rõ thay đổi. */
function ModTable({ mods, cu }: { mods: Mods; cu?: Mods }) {
  const rows = MOD_ORDER.filter((k) => mods[k] || cu?.[k]);
  if (!rows.length) return <p class="note">Chưa có phần cộng nào.</p>;
  return (
    <dl class="mods">
      {rows.map((k) => {
        const lech = cu ? mods[k] - cu[k] : 0, doi = Math.abs(lech) > 1e-9;
        return (
          <div key={k} class={doi ? (lech > 0 ? "up" : "down") : ""}>
            <dt>{MOD_NAMES[k]}</dt>
            <dd>{doi && cu![k] !== 0 && <s>{plus(cu![k])}</s>} {plus(mods[k])}{doi && <i>{lech > 0 ? " tăng" : " giảm"}</i>}</dd>
          </div>
        );
      })}
    </dl>
  );
}

function Effects({ slots, cu }: { slots: MartialSlots; cu?: MartialSlots }) {
  const e = martialEffect(slots);
  return (
    <>
      {e.ghiChu.map((g) => <p key={g} class={`ghi${g.startsWith("Tẩu hỏa") ? " nguy" : ""}`} role={g.startsWith("Tẩu hỏa") ? "alert" : undefined}>{g}</p>)}
      <ModTable mods={e.mods} cu={cu && martialEffect(cu).mods} />
    </>
  );
}

const MODES = { hoc: "Võ học", mach: "Kinh mạch" } as const;

/** Võ học và kinh mạch. Chạm một lần để xem trước, bấm nút ở khung bên cạnh mới thật sự làm. */
export function MartialPanel(p: MartialPanelProps) {
  const [mode, setMode] = useState<keyof typeof MODES>("hoc");
  return (
    <section class="vo" aria-label={MODES[mode]}>
      <header>
        <div class="tabs" role="group" aria-label="Chọn trang">
          {(Object.keys(MODES) as (keyof typeof MODES)[]).map((m) => <button type="button" key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>{MODES[m]}</button>)}
        </div>
        <button type="button" class="close" aria-label="Đóng" onClick={p.onClose}>×</button>
      </header>
      {mode === "hoc" ? <Arts {...p} /> : <Meridians {...p} />}
    </section>
  );
}

function Arts({ heroes, vo, capTangKinh, busy, onLearn, onEquip, onUnequip }: MartialPanelProps) {
  const [heroId, setHero] = useState(heroes[0]?.id);
  const [slot, setSlot] = useState<SlotIndex | null>(null);
  const [kind, setKind] = useState<MartialKind>("noi");
  const [item, setItem] = useState<MartialId | null>(null);
  const hero = heroes.find((h) => h.id === heroId) ?? heroes[0];
  if (!hero) return <p class="trong">Chưa có hiệp khách nào. Hãy mời một người ở Tửu Quán rồi quay lại đây.</p>;
  const slots = slotsOf(vo, hero.id);
  /** Món này thuộc ô nào: ô đang chứa nó, không thì ô đang chọn, không nữa thì ô trống đầu tiên đúng loại */
  const goal = (id: MartialId): SlotIndex => {
    const ok = SLOTS.filter((o) => SLOT_KINDS[o] === MARTIALS[id].loai);
    return ok.find((o) => slots[o] === id) ?? (slot !== null && ok.includes(slot) ? slot : ok.find((o) => !slots[o]) ?? ok[0]!);
  };
  const list = MARTIAL_IDS.filter((id) => MARTIALS[id].loai === kind).sort((a, b) => Number(vo.hoc.includes(b)) - Number(vo.hoc.includes(a)));
  const pickSlot = (o: SlotIndex) => {
    setSlot(o);
    setKind(SLOT_KINDS[o]);
    /* Đang xem một món chưa lắp thì giữ nguyên, chỉ đổi ô sẽ lắp */
    if (!item || MARTIALS[item].loai !== SLOT_KINDS[o] || slots.includes(item)) setItem(slots[o]);
  };
  const pickKind = (k: MartialKind) => { setKind(k); setSlot(null); setItem(null); };
  const away = (id: string) => !!heroes.find((h) => h.id === id)?.vang;
  const heroName = (id: string) => heroes.find((h) => h.id === id)?.ten ?? "Người khác";

  let side;
  if (item) {
    const m = MARTIALS[item], o = goal(item), sau = previewSlots(slots, o, item), giu = martialHolder(vo, item), bac = MARTIAL_TIERS[m.bac], loi = learnError(vo, item, capTangKinh), xau = martialEffect(sau).tauHoa;
    side = (
      <>
        <h3>{m.ten}</h3>
        <p class="tag"><Nature tinh={m.tinh} /> {sectName(m.phai)}, {bac.ten}</p>
        <p class="note">{!xau && m.moTa} <b>{modsText(m.mods)}.</b></p>
        {vo.hoc.includes(item) ? (
          giu && giu !== hero.id ? (
            <>
              <p>{heroName(giu)} đang dùng món này. Mỗi món chỉ một người dùng được.</p>
              <button type="button" class="ghost lam" disabled={busy || away(giu)} onClick={() => onUnequip(giu, vo.o[giu]!.indexOf(item) as SlotIndex)}>{away(giu) ? `Đợi ${heroName(giu)} về nhà` : `Tháo khỏi ${heroName(giu)}`}</button>
            </>
          ) : slots[o] === item ? (
            <>
              <Effects slots={slots} />
              <button type="button" class="ghost lam" disabled={busy || hero.vang} onClick={() => onUnequip(hero.id, o)}>{hero.vang ? `Đợi ${hero.ten} về nhà` : "Tháo ra"}</button>
            </>
          ) : (
            <>
              <h4>Nếu lắp vào ô {SLOT_NAMES[o].toLocaleLowerCase("vi")}{slots[o] && `, thay ${MARTIALS[slots[o]].ten}`}</h4>
              <Effects slots={sau} cu={slots} />
              <button type="button" class={`solid lam${xau ? " nguy" : ""}`} disabled={busy || hero.vang} onClick={() => onEquip(hero.id, o, item)}>{hero.vang ? `Đợi ${hero.ten} về nhà` : xau ? "Vẫn lắp, chấp nhận rủi ro" : slots[o] ? `Thay ${MARTIALS[slots[o]].ten}` : `Lắp cho ${hero.ten}`}</button>
            </>
          )
        ) : (
          <>
            <Fragments so={vo.manh[item] ?? 0} can={bac.manh} />
            <p class="note">{m.bac === 3 ? "Chỉ có trong bí kíp của mùa, dùng tới hết mùa." : `Mảnh rơi từ trại sơn tặc cấp ${m.bac === 1 ? MARTIAL.campLevel : MARTIAL.campLevelHigh} trở lên, danh sơn và thưởng lớn của Kỳ Nhân.`}</p>
            <h4>Nếu lắp vào ô {SLOT_NAMES[o].toLocaleLowerCase("vi")}</h4>
            <Effects slots={sau} cu={slots} />
            <button type="button" class="solid lam" disabled={busy || loi !== null} onClick={() => onLearn(item)}>{loi === "thieu_manh" ? `Còn thiếu ${bac.manh - (vo.manh[item] ?? 0)} mảnh` : loi === "tang_kinh_thap" ? `Cần Tàng Kinh Các cấp ${bac.tangKinh}` : "Học"}</button>
          </>
        )}
      </>
    );
  } else {
    side = (
      <>
        <h3>{hero.ten}</h3>
        {hero.vang && <p class="ghi">Đang đi cùng quân ở ngoài. Về tới nhà mới đổi được võ học.</p>}
        <p class="note">{slot === null ? "Chạm một món để xem trước hiệu quả." : `Ô ${SLOT_NAMES[slot].toLocaleLowerCase("vi")} đang trống. Hãy chọn một món trong kho.`}</p>
        <Effects slots={slots} />
      </>
    );
  }

  return (
    <div class="arts">
      <div class="nguoi" role="group" aria-label="Hiệp khách">
        {heroes.map((h) => (
          <button type="button" key={h.id} aria-pressed={h.id === hero.id} onClick={() => { setHero(h.id); setSlot(null); setItem(null); }}>
            {h.phai && <SectMark sect={h.phai} />}{h.ten}{h.vang && <small>đang đi</small>}
          </button>
        ))}
      </div>
      <div class="o4" role="group" aria-label={`Bốn ô của ${hero.ten}`}>
        {SLOTS.map((o) => {
          const id = slots[o], m = id && MARTIALS[id];
          return (
            <button type="button" key={o} class={m ? "" : "rong"} aria-pressed={item ? goal(item) === o : slot === o} onClick={() => pickSlot(o)}>
              <small>{SLOT_NAMES[o]}</small>
              <strong>{m ? m.ten : "Trống"}</strong>
              {m && <Nature tinh={m.tinh} />}
            </button>
          );
        })}
      </div>
      <div class="kho">
        <div class="loc" role="group" aria-label="Loại võ học">
          {KINDS.map((k) => <button type="button" key={k} aria-pressed={kind === k} onClick={() => pickKind(k)}>{KIND_NAMES[k]}</button>)}
        </div>
        <ul>
          {list.map((id) => {
            const m = MARTIALS[id], hoc = vo.hoc.includes(id), giu = martialHolder(vo, id), nguy = !slots.includes(id) && martialEffect(previewSlots(slots, goal(id), id)).tauHoa;
            return (
              <li key={id}>
                <button type="button" class={hoc ? "" : "chua"} aria-pressed={item === id} onClick={() => setItem(item === id ? null : id)}>
                  <strong>{m.ten}</strong>
                  <Nature tinh={m.tinh} />
                  <small>{modsText(m.mods)}</small>
                  <small class="tt">
                    {sectName(m.phai)}, {hoc ? (giu ? `${heroName(giu)} đang dùng` : "đã học") : `${vo.manh[id] ?? 0}/${MARTIAL_TIERS[m.bac].manh} mảnh`}
                    {nguy && <b>Tẩu hỏa nhập ma</b>}
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div class="xem" aria-live="polite">{side}</div>
    </div>
  );
}

const Fragments = ({ so, can }: { so: number; can: number }) => (
  <p class="manh"><progress value={so} max={can} aria-label="Số mảnh đã có" /> {so}/{can} mảnh</p>
);

/** Tâm năm huyệt trên hình, tính bằng phần trăm khung. Lên xuống so le như đường kinh mạch thật. */
const AT = [[12, 30], [31, 50], [50, 30], [69, 50], [88, 30]] as const;
const LINES = AT.slice(1).map(([x, y], i) => `M ${AT[i]![0]} ${AT[i]![1]} C ${AT[i]![0] + 10} ${AT[i]![1]}, ${x - 10} ${y}, ${x} ${y}`);

function Meridians({ mach, capTongDan, capTangKinh, now, busy, onAddPoints, onResetPoints }: MartialPanelProps) {
  const [pick, setPick] = useState<{ nhanh: MeridianId; i: number } | null>(null);
  const [sure, setSure] = useState(false);
  const tong = meridianPoints(capTongDan, capTangKinh), con = Math.max(0, tong - usedPoints(mach)), { mods, perks } = meridianEffect(mach);
  const cho = nextFreeReset(mach) - now, gio = Math.ceil(cho / 3_600_000);

  let side;
  if (pick) {
    const { nhanh, i } = pick, b = MERIDIANS[nhanh], h = acupoints(nhanh, mach[nhanh])[i]!, thieu = h.huyet.toiDa - h.diem, truoc = b.huyet[i - 1];
    side = (
      <>
        <h3>{h.huyet.ten}</h3>
        <p class="tag">Nhánh {b.ten}, {h.diem}/{h.huyet.toiDa} điểm</p>
        <p>Mỗi điểm: {modsText(h.huyet.mods).toLocaleLowerCase("vi")}.{h.huyet.perks?.chuaThuong ? ` Y Quán chữa nhanh hơn ${plus(h.huyet.perks.chuaThuong).slice(1)}.` : ""}{h.huyet.perks?.giamBay ? ` Trúng bẫy chỉ mất ${plus(1 - h.huyet.perks.giamBay).slice(1)} số quân thường mất.` : ""}</p>
        {!h.mo ? <p class="note">Hãy dồn đầy huyệt {truoc!.ten} để mở huyệt này.</p>
          : !thieu ? <p class="note">Huyệt này đã đầy.</p>
          : con < 1 ? <p class="note">Hết điểm. Nâng cấp Tổng Đàn hoặc Tàng Kinh Các để có thêm.</p>
          : (
            <div class="hai">
              <button type="button" class="solid" disabled={busy} onClick={() => onAddPoints(nhanh, 1)}>Dồn 1 điểm</button>
              {Math.min(con, thieu) > 1 && <button type="button" class="ghost" disabled={busy} onClick={() => onAddPoints(nhanh, Math.min(con, thieu))}>Dồn {Math.min(con, thieu)} điểm</button>}
            </div>
          )}
      </>
    );
  } else side = <><h3>Kinh mạch</h3><p class="note">Mỗi cấp Tổng Đàn và Tàng Kinh Các cho một điểm. Chạm một huyệt để xem và dồn điểm. Huyệt trước đầy thì huyệt sau mới mở.</p></>;

  return (
    <div class="mach">
      <div class="nhanh">
        <p class="diem"><b>{con}</b> điểm chưa dùng, đã có {tong} trên 20</p>
        {MERIDIAN_IDS.map((n) => {
          const full = branchMax(n), hs = acupoints(n, mach[n]);
          return (
            <div key={n} class={`mot ${n}`} role="group" aria-label={`Nhánh ${MERIDIANS[n].ten}`}>
              <h3>{MERIDIANS[n].ten} <small>{mach[n]}/{full}</small></h3>
              <div class="duong">
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  {LINES.map((d, i) => <path key={i} d={d} class={hs[i + 1]!.mo ? "thong" : ""} />)}
                </svg>
                {hs.map((h, i) => (
                  <button type="button" key={i} class={`huyet${h.mo ? "" : " khoa"}${h.diem === h.huyet.toiDa ? " day" : ""}`} style={{ left: `${AT[i]![0]}%`, top: `${AT[i]![1]}%` }} aria-pressed={pick?.nhanh === n && pick.i === i}
                    aria-label={`${h.huyet.ten}, ${h.diem} trên ${h.huyet.toiDa} điểm${h.mo ? "" : ", chưa mở"}`} onClick={() => { setPick({ nhanh: n, i }); setSure(false); }}>
                    <b>{h.diem}/{h.huyet.toiDa}</b>
                    <span>{h.huyet.ten}</span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <div class="xem" aria-live="polite">
        {side}
        <h4>Đang được</h4>
        <ModTable mods={mods} />
        {perks.chuaThuong > 0 && <p class="ghi">Y Quán chữa nhanh hơn {plus(perks.chuaThuong).slice(1)}.</p>}
        {perks.giamBay > 0 && <p class="ghi">Trúng bẫy chỉ mất {plus(1 - perks.giamBay).slice(1)} số quân thường mất.</p>}
        {usedPoints(mach) > 0 && (cho > 0
          ? <p class="note">Tẩy điểm được sau {gio >= 24 ? `${Math.floor(gio / 24)} ngày ${gio % 24} giờ` : `${gio} giờ`}.</p>
          : <button type="button" class="ghost" disabled={busy} onClick={() => { if (sure) { onResetPoints(); setPick(null); } setSure(!sure); }}>{sure ? "Chạm lần nữa để tẩy hết" : "Tẩy điểm miễn phí"}</button>)}
        {usedPoints(mach) > 0 && cho <= 0 && <p class="note">Lấy lại mọi điểm. Mỗi 7 ngày một lần.</p>}
      </div>
    </div>
  );
}
