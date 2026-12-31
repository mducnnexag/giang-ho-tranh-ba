import { DUEL, STANCES, STANCE_IDS, type DuelView, type StanceId, type Stances } from "@giang-ho/core";
import { useEffect, useState } from "preact/hooks";
import "./martial.css";
import { plus } from "./martial-text";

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

/** Vuông là cứng, tròn là mềm, tam giác là lắt léo: nhìn hình cũng phân biệt được, không cần màu. */
function Shape({ the }: { the: StanceId }) {
  return (
    <svg class={`the ${the}`} viewBox="0 0 24 24" aria-hidden="true">
      {the === "cuong" ? <rect x="4" y="4" width="16" height="16" /> : the === "nhu" ? <circle cx="12" cy="12" r="9" /> : <path d="M12 3 22 21H2z" />}
    </svg>
  );
}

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
  const con = Math.max(0, Math.min(DUEL.pickMs, view.han - now())), chot = toi.the !== null, the = toi.the ?? chon, du = chon.every((t) => t !== null);
  const put = (t: StanceId) => { const i = chon.indexOf(null); if (i >= 0) setChon(chon.map((c, k) => (k === i ? t : c))); };
  return (
    <section class="join luan" aria-label={`Luận võ với ${tenDich}`}>
      <header>
        <h2>Luận võ với {tenDich}</h2>
        <p class={`gio${con < 5000 ? " gap" : ""}`} role="timer">{Math.ceil(con / 1000)} giây</p>
        <button type="button" class="close" aria-label="Bỏ qua" onClick={onClose}>×</button>
      </header>
      {!chot && <p>{thach ? "Quân bạn yếu hơn nên được thách đấu. Chốt ba thế là thách." : `Quân ${tenDich} yếu hơn nên được thách đấu. Hãy chọn sẵn ba thế để đón.`}</p>}
      <div class="cat" aria-hidden="true"><i style={{ transform: `scaleX(${con / DUEL.pickMs})` }} /></div>
      <ol class="hiep3">
        {the.map((t, i) => (
          <li key={i}>
            <button type="button" class={t ? "co" : ""} disabled={chot || !t} aria-label={t ? `Hiệp ${i + 1}: ${STANCES[t].ten}${chot ? "" : ", chạm để bỏ"}` : `Hiệp ${i + 1}: chưa chọn`} onClick={() => setChon(chon.map((c, k) => (k === i ? null : c)))}>
              <small>Hiệp {i + 1}</small>
              {t ? <><Shape the={t} /><strong>{STANCES[t].ten}</strong></> : <strong class="cho">Chưa chọn</strong>}
            </button>
          </li>
        ))}
      </ol>
      {chot ? <p role="status">Đã chốt. {dich.daChon ? "Sắp có kết quả…" : thach ? `Đang chờ ${tenDich} chọn. Hết giờ thì hệ thống chọn thay.` : `Đang chờ ${tenDich}. Họ không thách thì thôi.`}</p> : (
        <>
          <div class="ba" role="group" aria-label="Chọn thế">
            {STANCE_IDS.map((t) => (
              <button type="button" key={t} disabled={du} onClick={() => put(t)}>
                <Shape the={t} /><strong>{STANCES[t].ten}</strong><small>thắng {STANCES[STANCES[t].khac].ten}</small>
              </button>
            ))}
          </div>
          <button type="button" class="solid" disabled={!du || busy} onClick={() => onPick(chon as Stances)}>{du ? "Chốt ba thế" : `Chọn thêm ${chon.filter((c) => !c).length} thế`}</button>
          <p class="note">Ai thắng nhiều hiệp hơn thì được {plus(DUEL.attack)} công tới hết trận. Trận vẫn đang đánh, {thach ? "không thách cũng không sao." : "không chọn thì hệ thống chọn thay."}</p>
        </>
      )}
    </section>
  );
}

/** Lật từng hiệp một. Ai tắt chuyển động trong máy thì thấy hết ngay. */
function Result({ view: { ben: [toi, dich], ket }, tenDich, onClose }: { view: DuelView; tenDich: string; onClose: () => void }) {
  const thang = ket!.thang === toi.id, hoa = ket!.thang === null;
  return (
    <section class="join luan ket" aria-label="Kết quả luận võ">
      <header><h2>Luận võ với {tenDich}</h2></header>
      <div class="ten"><b>Bạn{toi.may && <small>hệ thống chọn thay</small>}</b><b>{tenDich}{dich.may && <small>hệ thống chọn thay</small>}</b></div>
      <ol class="tran">
        {ket!.hiep.map((h, i) => {
          const a = toi.the![i]!, b = dich.the![i]!;
          return (
            <li key={i} class={h > 0 ? "thang" : h < 0 ? "thua" : "hoa"} style={{ "--i": i }}>
              <span class="trai"><strong>{STANCES[a].ten}</strong><Shape the={a} /></span>
              <em>{WORD[h]}</em>
              <span class="phai"><Shape the={b} /><strong>{STANCES[b].ten}</strong></span>
            </li>
          );
        })}
      </ol>
      <p class={`chung ${thang ? "thang" : hoa ? "hoa" : "thua"}`} role="status">
        <strong>{thang ? "Bạn thắng" : hoa ? "Hòa" : `${tenDich} thắng`} {Math.max(...ket!.diem)}-{Math.min(...ket!.diem)}</strong>
        {thang ? `Quân bạn ${plus(DUEL.attack)} công tới hết trận.` : hoa ? "Không ai được thưởng." : `Quân ${tenDich} ${plus(DUEL.attack)} công tới hết trận.`}
      </p>
      <button type="button" class="solid" onClick={onClose}>Xem trận đánh</button>
    </section>
  );
}
