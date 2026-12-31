import { SECTS, TROOPS, type HeroId, type SectId, type TroopId } from "@giang-ho/core";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "./Icon";
import { num } from "./text";
import "./skin/kit.css";
import "./skin/bang.css";

/** Khung và các mảnh dùng chung của mọi bảng lớn. Không có màu, không có ảnh ở đây: tất cả nằm trong skin/. */

export interface The<T extends string> {
  id: T;
  ten: string;
  icon: string;
  /** Số việc đang chờ, hoặc true để chỉ hiện một chấm */
  bao?: number | boolean;
}

export interface BangProps<T extends string> {
  /** Tên trên dải lụa */
  ten: string;
  /** Tên cho trình đọc màn hình, mặc định như trên dải lụa */
  nhan?: string;
  /** Lớp riêng của bảng */
  lop: string;
  vai?: "dialog";
  /** Không có thì không đóng được: người chơi phải làm xong việc trong bảng */
  onClose?: () => void;
  dongTen?: string;
  the?: readonly The<T>[];
  dang?: T;
  onThe?: (t: T) => void;
  /** Các thẻ là role="tab" thay vì nút thường */
  tab?: boolean;
  /** Chữ nhỏ cạnh tên, ví dụ số người */
  phu?: ComponentChildren;
  children: ComponentChildren;
}

/** Bảng giấy ngà: tên trên dải lụa, thẻ bên trái (màn dọc thì nằm trên), nút đóng ở góc. Chạm ra ngoài hoặc bấm Esc thì đóng. */
export function Bang<T extends string>({ ten, nhan = ten, lop, vai, onClose, dongTen = "Đóng", the, dang, onThe, tab, phu, children }: BangProps<T>) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") close.current?.(); };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, []);
  return (
    <div class="tp khung">
      <div class="man" onClick={onClose} />
      <section class={`bang ${lop}${the ? " co-the" : ""}`} role={vai} aria-label={nhan}>
        <i class="may canh" aria-hidden="true" />
        <header><h2 class={`ten${ten.length > 18 ? " dai-chu" : ""}`}>{ten}</h2>{phu && <p class="phu">{phu}</p>}</header>
        {the && (
          <nav aria-label="Các thẻ" role={tab ? "tablist" : undefined}>
            {the.map((t) => (
              <button type="button" key={t.id} class={`the-bai${dang === t.id ? " chon" : ""}`} onClick={() => onThe?.(t.id)} {...(tab ? { role: "tab", "aria-selected": dang === t.id } : { "aria-current": dang === t.id ? "page" as const : undefined })}>
                <Icon ten={t.icon} co={28} /><span>{t.ten}</span>
                {!!t.bao && <b class={`bao${t.bao === true ? " cham-bao" : ""}`}>{t.bao === true ? <span class="sr">, có việc làm được</span> : <>{t.bao}<span class="sr"> việc mới</span></>}</b>}
              </button>
            ))}
          </nav>
        )}
        {/* key theo thẻ: đổi thẻ thì cuộn lại từ đầu */}
        <div class="long" key={dang}>{children}</div>
        {onClose && <button type="button" class="dong cham close" aria-label={dongTen} onClick={onClose} />}
      </section>
    </div>
  );
}

const RES = { luong: ["res-luong", "Lương"], go: ["res-go", "Gỗ"], sat: ["res-sat", "Sắt"], danhVong: ["res-danh-vong", "Danh Vọng"] } as const;
export type ResId = keyof typeof RES;

/** Icon tài nguyên cộng số. Thiếu thì tô son và ghi còn thiếu bao nhiêu. */
export const Res = ({ id, n, thieu = 0, dau = "" }: { id: ResId; n: number; thieu?: number; dau?: string }) => (
  <span class={`res${thieu > 0 ? " thieu" : ""}`}><Icon ten={RES[id][0]} co={20} /><b>{dau}{num(n)}</b><span class="sr"> {RES[id][1]}</span>{thieu > 0 && <small>thiếu {num(thieu)}</small>}</span>
);

/** Các tài nguyên khác 0, một hàng. */
export const ResRow = ({ gia, co, dau }: { gia: Partial<Record<ResId, number>>; co?: Partial<Record<ResId, number>>; dau?: string }) => (
  <p class="res-hang">{(Object.keys(RES) as ResId[]).filter((id) => gia[id]).map((id) => <Res key={id} id={id} n={gia[id]!} dau={dau} thieu={co ? Math.ceil(gia[id]! - (co[id] ?? 0)) : 0} />)}</p>
);

/** Thanh tiến độ. */
export const Thanh = ({ value, max, nhan, kim }: { value: number; max: number; nhan: string; kim?: boolean }) => (
  <span class="thanh" role="progressbar" aria-label={nhan} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>{value > 0 && <i class={kim ? "kim" : ""} style={{ width: `max(14px, ${max ? Math.min(100, (100 * value) / max) : 0}%)` }} />}</span>
);

/** Hình đứng trên đám mây. */
export const De = ({ ten, co, chu }: { ten: string; co: 56 | 112; chu?: string }) => <span class={`de de${co}`}><Icon ten={ten} co={co} chu={chu} /></span>;

/** Một dòng trong danh sách bên trái. Dòng đang mở mang cờ lam. */
export const Dong = ({ icon, ten, phu, cuoi, mo, lop, onClick }: { icon?: string | ComponentChildren; ten: ComponentChildren; phu?: ComponentChildren; cuoi?: ComponentChildren; mo: boolean; lop?: string; onClick: () => void }) => (
  <li>
    <button type="button" class={`dong-tin co-cuoi${mo ? " chon" : ""}${lop ? ` ${lop}` : ""}`} aria-pressed={mo} onClick={onClick}>
      {typeof icon === "string" ? <Icon ten={icon} co={28} /> : icon ?? <i />}
      <span><b>{ten}</b>{phu && <small>{phu}</small>}</span>
      <span class="cuoi">{cuoi}</span>
    </button>
  </li>
);

/** Việc khó hoàn lại thì hỏi thêm một lần. */
export function Hoi({ label, ask, yes, onYes }: { label: string; ask: string; yes: string; onYes: () => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" class="chu-nut" onClick={() => setOpen(true)}>{label}</button>;
  return (
    <div class="hoi" role="group" aria-label={ask}>
      <p>{ask}</p>
      <div class="hang giua">
        <button type="button" class="nut" onClick={() => { setOpen(false); onYes(); }}>{yes}</button>
        <button type="button" class="nut kim" onClick={() => setOpen(false)}>Thôi</button>
      </div>
    </div>
  );
}

/** Kéo để chọn số lượng. */
export const Keo = ({ nhan, value, max, min = 0, buoc = 1, khoa, onChange, onXong }: { nhan: string; value: number; max: number; min?: number; buoc?: number; khoa?: boolean; onChange: (n: number) => void; onXong?: () => void }) => (
  <label class="keo" style={{ "--n": max > min ? (value - min) / (max - min) : value > 0 ? 1 : 0 }}>
    <span class="sr">{nhan}</span><i />
    <input type="range" min={min} max={Math.max(min, max)} step={buoc} value={value} disabled={khoa || max <= min} onInput={(e) => onChange(Number(e.currentTarget.value))} onChange={onXong} />
  </label>
);

export const HE: Record<TroopId, string> = { quyen: "he-quyen", khinh: "he-kiem", am: "he-am" };
/** Dấu của phái là hệ quân của phái đó. */
export const SectMark = ({ sect }: { sect: SectId }) => <Icon ten={HE[SECTS[sect].troop]} co={20} chu={SECTS[sect].name} />;
export const troopName = (he: TroopId): string => TROOPS[he].name;

/** Mặt hiệp khách trong vòng vàng, có hạt cấp. */
export const Mat = ({ id, cap, mo }: { id: HeroId | null; cap?: number; mo?: boolean }) => (
  <span class={`cd${mo ? " mo" : ""}${id ? "" : " trong"}`} aria-hidden="true">
    <span class="mat">{id && <img src={`${import.meta.env.BASE_URL}portraits/${id}.png`} alt="" width={46} height={46} loading="lazy" decoding="async" />}</span>
    <i class="vong" />{cap !== undefined && <span class="cap">{cap}</span>}
  </span>
);
