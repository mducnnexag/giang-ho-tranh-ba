import { DUEL, SECTS, STANCES, STANCE_IDS, type DuelView, type HeroId, type SectId, type StanceId, type Stances } from "@giang-ho/core";
import { useEffect, useState } from "preact/hooks";
import { Bang, HE, Thanh } from "./Bang";
import { Icon } from "./Icon";
import { plus } from "./martial-text";
import "./panels.css";
import "./martial.css";

export interface DuelDialogProps {
  /** Từ duelView: bên đầu là mình */
  view: DuelView;
  tenDich: string;
  /** Giờ máy chủ. Hộp thoại tự đếm giây */
  now: () => number;
  busy: boolean;
  /** Đạo quân của mỗi bên, để vẽ chân dung người dẫn đầu. Ngoài tầm nhìn thì không có */
  quan?: (id: number) => { tuong: HeroId | null; sect: SectId } | undefined;
  onPick: (the: Stances) => void;
  onClose: () => void;
}

/** Hình của ba thế: vuông, tròn, tam giác. */
const Shape = ({ the, co }: { the: StanceId; co: number }) => (
  <svg viewBox="0 0 24 24" width={co} height={co} aria-hidden="true">
    {the === "cuong" ? <rect x="4" y="4" width="16" height="16" rx="1.5" /> : the === "nhu" ? <circle cx="12" cy="12" r="9" /> : <path d="M12 3 21.5 20.5h-19z" />}
  </svg>
);
const Dish = ({ the, on, so }: { the: StanceId | null; on?: boolean; so?: number }) => <span class={`dia${on ? " co-the-vo" : ""}${the ? "" : " cho"}`}>{the ? <Shape the={the} co={26} /> : <b aria-hidden="true">{so}</b>}</span>;

/** Một bên đấu: chân dung tướng dẫn đầu, không có tướng thì là hình hệ quân. Hai mặt quay vào nhau. */
function Face({ q, ten, lop, may }: { q: { tuong: HeroId | null; sect: SectId } | undefined; ten: string; lop: string; may?: boolean }) {
  return (
    <div class={`mat-dau ${lop}`}>
      <span class="cd"><span class="mat">{q?.tuong ? <img src={`${import.meta.env.BASE_URL}portraits/${q.tuong}.png`} alt="" width={92} height={92} /> : <Icon ten={q ? HE[SECTS[q.sect].troop] : "menu-hiep-khach"} co={56} />}</span><i class="vong" /></span>
      <b>{ten}</b>{may && <small class="nhat">máy chọn thay</small>}
    </div>
  );
}

const WORD = { 1: "Thắng", 0: "Hòa", [-1]: "Thua" } as const;

export function DuelDialog({ view, tenDich, now, busy, quan, onPick, onClose }: DuelDialogProps) {
  const [chon, setChon] = useState<(StanceId | null)[]>([null, null, null]);
  const [, redraw] = useState(0);
  const { ben: [toi, dich], ket } = view, thach = view.thach === toi.id;
  useEffect(() => {
    if (ket) return;
    const t = setInterval(() => redraw((x) => x + 1), 200);
    return () => clearInterval(t);
  }, [!ket]);

  if (ket) return <Result view={view} tenDich={tenDich} quan={quan} onClose={onClose} />;
  const con = Math.max(0, Math.min(DUEL.pickMs, view.han - now())), chot = toi.the !== null, the = toi.the ?? chon, du = chon.every((t) => t !== null), giay = Math.ceil(con / 1000);
  const put = (t: StanceId) => { const i = chon.indexOf(null); if (i >= 0) setChon(chon.map((c, k) => (k === i ? t : c))); };
  return (
    <Bang ten="Luận võ" nhan={`Luận võ với ${tenDich}`} lop="luan vua" dongTen="Bỏ qua" onClose={onClose}>
      <div class="luan-vo">
        <Face q={quan?.(toi.id)} ten="Bạn" lop="ta-day" />
        <Face q={quan?.(dich.id)} ten={tenDich} lop="dich-kia" />
        <div class="dem-gio"><Thanh value={con / 1000} max={DUEL.pickMs / 1000} nhan="Thời gian chọn" kim /><b class={`so-to${con < 5000 ? " sap-het" : ""}`} role="timer">{giay}<span class="sr"> giây</span></b></div>
        {!chot && <p class="canh-giua">{thach ? "Quân bạn yếu hơn nên được thách đấu" : `Quân ${tenDich} được thách đấu, hãy chọn sẵn thế`}</p>}
        <div class="ba-hiep">
          <Thanh value={Math.max(0, the.filter((t) => t).length - 1)} max={2} nhan="Số hiệp đã chọn" />
          <ol class="hiep3" aria-label="Ba thế của bạn">
            {the.map((t, i) => (
              <li key={i}>
                <button type="button" disabled={chot || !t} aria-label={t ? `Hiệp ${i + 1}: ${STANCES[t].ten}${chot ? "" : ", chạm để bỏ"}` : `Hiệp ${i + 1}: chưa chọn`} onClick={() => setChon(chon.map((c, k) => (k === i ? null : c)))}>
                  <Dish the={t} on={!!t} so={i + 1} /><small class={t ? "" : "nhat"}>{t ? STANCES[t].ten : `Hiệp ${i + 1}`}</small>
                </button>
              </li>
            ))}
          </ol>
        </div>
        {!chot && (
            <div class="ba" role="group" aria-label="Chọn thế">
              {STANCE_IDS.map((t) => (
                <button type="button" key={t} disabled={du} onClick={() => put(t)}>
                  <Dish the={t} /><b>{STANCES[t].ten}</b><small class="khac hang nhat">thắng <Shape the={STANCES[t].khac} co={13} /><span class="sr">{STANCES[STANCES[t].khac].ten}</span></small>
                </button>
              ))}
            </div>
        )}
        {chot ? <p class="to canh-giua" role="status">{dich.daChon ? "Sắp có kết quả…" : `Đang chờ ${tenDich} chọn`}</p> : <button type="button" class="nut giua" disabled={!du || busy} onClick={() => onPick(chon as Stances)}>{du ? "Chốt ba thế" : `Chọn thêm ${chon.filter((c) => !c).length} thế`}</button>}
        <p class="nhat canh-giua nho-chu ghi-chu">{chot ? (thach ? "Hết giờ thì hệ thống chọn thay." : "Họ không thách thì thôi.") : <>Thắng nhiều hiệp hơn thì được {plus(DUEL.attack)} công tới hết trận. {thach ? "Không thách cũng được." : "Không chọn thì hệ thống chọn thay."}</>}</p>
      </div>
    </Bang>
  );
}

/** Lật từng hiệp một. Ai tắt chuyển động trong máy thì thấy hết ngay. */
function Result({ view: { ben: [toi, dich], ket }, tenDich, quan, onClose }: Pick<DuelDialogProps, "view" | "tenDich" | "quan" | "onClose">) {
  const thang = ket!.thang === toi.id, hoa = ket!.thang === null;
  return (
    <Bang ten="Luận võ" nhan="Kết quả luận võ" lop="luan vua ket-luan" onClose={onClose}>
      <div class="luan-vo">
        <Face q={quan?.(toi.id)} ten="Bạn" lop={`ta-day${thang ? " nhat-tran" : hoa ? "" : " kem"}`} may={toi.may} />
        <Face q={quan?.(dich.id)} ten={tenDich} lop={`dich-kia${thang ? " kem" : hoa ? "" : " nhat-tran"}`} may={dich.may} />
        <span class="giao-dau" aria-hidden="true"><Icon ten="hd-danh" co={56} /></span>
        <ol class="tran">
          {ket!.hiep.map((h, i) => {
            const a = toi.the![i]!, b = dich.the![i]!;
            return (
              <li key={i} class={h > 0 ? "thang" : h < 0 ? "thua" : "hoa"} style={{ "--i": i }}>
                <span class={`trai${h < 0 ? " kem" : ""}`}><b>{STANCES[a].ten}</b><Dish the={a} on={h >= 0} /></span>
                <em>{WORD[h]}</em>
                <span class={`phai${h > 0 ? " kem" : ""}`}><Dish the={b} on={h <= 0} /><b>{STANCES[b].ten}</b></span>
              </li>
            );
          })}
        </ol>
        <div class={`chung canh-giua ${thang ? "thang" : hoa ? "hoa" : "thua"}`} role="status">
          <p class="to">{thang ? "Bạn thắng" : hoa ? "Hòa" : `${tenDich} thắng`} {Math.max(...ket!.diem)}-{Math.min(...ket!.diem)}</p>
          <p class="nhat">{thang ? `Quân bạn ${plus(DUEL.attack)} công tới hết trận` : hoa ? "Không ai được thưởng" : `Quân ${tenDich} ${plus(DUEL.attack)} công tới hết trận`}</p>
        </div>
        <button type="button" class="nut giua" onClick={onClose}>Xem trận đánh</button>
      </div>
    </Bang>
  );
}
