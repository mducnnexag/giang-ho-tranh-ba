import { DUEL, STANCES, STANCE_IDS, type DuelView, type StanceId, type Stances } from "@giang-ho/core";
import { useEffect, useState } from "preact/hooks";
import { Bang, Thanh } from "./Bang";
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
  onPick: (the: Stances) => void;
  onClose: () => void;
}

/** Hình của ba thế: vuông, tròn, tam giác. */
const Shape = ({ the, co }: { the: StanceId; co: number }) => (
  <svg viewBox="0 0 24 24" width={co} height={co} aria-hidden="true">
    {the === "cuong" ? <rect x="4" y="4" width="16" height="16" rx="1.5" /> : the === "nhu" ? <circle cx="12" cy="12" r="9" /> : <path d="M12 3 21.5 20.5h-19z" />}
  </svg>
);
const Dish = ({ the, on }: { the: StanceId | null; on?: boolean }) => <span class={`dia${on ? " co-the-vo" : ""}${the ? "" : " cho"}`}>{the && <Shape the={the} co={26} />}</span>;

const WORD = { 1: "Thắng", 0: "Hòa", [-1]: "Thua" } as const;

export function DuelDialog({ view, tenDich, now, busy, onPick, onClose }: DuelDialogProps) {
  const [chon, setChon] = useState<(StanceId | null)[]>([null, null, null]);
  const [, redraw] = useState(0);
  const { ben: [toi, dich], ket } = view, thach = view.thach === toi.id;
  useEffect(() => {
    if (ket) return;
    const t = setInterval(() => redraw((x) => x + 1), 200);
    return () => clearInterval(t);
  }, [!ket]);

  if (ket) return <Result view={view} tenDich={tenDich} onClose={onClose} />;
  const con = Math.max(0, Math.min(DUEL.pickMs, view.han - now())), chot = toi.the !== null, the = toi.the ?? chon, du = chon.every((t) => t !== null), giay = Math.ceil(con / 1000);
  const put = (t: StanceId) => { const i = chon.indexOf(null); if (i >= 0) setChon(chon.map((c, k) => (k === i ? t : c))); };
  return (
    <Bang ten="Luận võ" nhan={`Luận võ với ${tenDich}`} lop="luan vua" dongTen="Bỏ qua" phu={<>với <b>{tenDich}</b></>} onClose={onClose}>
      <div class="luan-vo">
        <div class="dem-gio"><Thanh value={con / 1000} max={DUEL.pickMs / 1000} nhan="Thời gian chọn" kim /><b class={`so-to${con < 5000 ? " sap-het" : ""}`} role="timer">{giay}<span class="sr"> giây</span></b></div>
        {!chot && <p class="canh-giua">{thach ? "Quân bạn yếu hơn nên được thách đấu. Không thách cũng được." : `Quân ${tenDich} được thách đấu. Hãy chọn sẵn thế để đón.`}</p>}
        <div class="hai-ben">
          <ol class="hiep3" aria-label="Ba thế của bạn">
            {the.map((t, i) => (
              <li key={i}>
                <button type="button" disabled={chot || !t} aria-label={t ? `Hiệp ${i + 1}: ${STANCES[t].ten}${chot ? "" : ", chạm để bỏ"}` : `Hiệp ${i + 1}: chưa chọn`} onClick={() => setChon(chon.map((c, k) => (k === i ? null : c)))}>
                  <Dish the={t} on={!!t} /><b>{t ? STANCES[t].ten : ""}</b><small class="nhat">Hiệp {i + 1}</small>
                </button>
              </li>
            ))}
          </ol>
          {!chot && (
            <div class="ba" role="group" aria-label="Chọn thế">
              {STANCE_IDS.map((t) => (
                <button type="button" key={t} disabled={du} onClick={() => put(t)}>
                  <Dish the={t} /><b>{STANCES[t].ten}</b><small class="khac hang nhat">thắng <Shape the={STANCES[t].khac} co={13} /><span class="sr">{STANCES[STANCES[t].khac].ten}</span></small>
                </button>
              ))}
            </div>
          )}
        </div>
        {chot ? <p class="to canh-giua" role="status">{dich.daChon ? "Sắp có kết quả…" : `Đang chờ ${tenDich} chọn`}</p> : <button type="button" class="nut giua" disabled={!du || busy} onClick={() => onPick(chon as Stances)}>{du ? "Chốt ba thế" : `Chọn thêm ${chon.filter((c) => !c).length} thế`}</button>}
        <p class="nhat canh-giua nho-chu">{chot ? (thach ? "Hết giờ thì hệ thống chọn thay." : "Họ không thách thì thôi.") : <>Thắng nhiều hiệp hơn thì được {plus(DUEL.attack)} công tới hết trận.{!thach && " Không chọn thì hệ thống chọn thay."}</>}</p>
      </div>
    </Bang>
  );
}

/** Lật từng hiệp một. Ai tắt chuyển động trong máy thì thấy hết ngay. */
function Result({ view: { ben: [toi, dich], ket }, tenDich, onClose }: { view: DuelView; tenDich: string; onClose: () => void }) {
  const thang = ket!.thang === toi.id, hoa = ket!.thang === null;
  return (
    <Bang ten="Luận võ" nhan="Kết quả luận võ" lop="luan vua ket-luan" onClose={onClose}>
      <div class="luan-vo">
        <div class="doi-mat"><p><b>Bạn</b>{toi.may && <small class="nhat">hệ thống chọn thay</small>}</p><p><b>{tenDich}</b>{dich.may && <small class="nhat">hệ thống chọn thay</small>}</p></div>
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
